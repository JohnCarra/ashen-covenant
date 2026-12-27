import { z } from "zod";
import type { Position } from "./grid";
import type { AshRelicDefinition } from "./relics";
import { getRelicResolution } from "./relics";
import type { GameSessionState } from "./session";

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const AmbientParticleStyleSchema = z.enum(["none", "ash", "embers", "dust"]);
export type AmbientParticleStyle = z.infer<typeof AmbientParticleStyleSchema>;

export const ZoneLightingPresetSchema = z.object({
  zoneId: z.string().trim().min(1, "zoneId must be a non-empty string"),
  ambientTint: z
    .string()
    .regex(HEX_COLOR_PATTERN, "ambientTint must be a #RRGGBB hex color"),
  darknessOpacity: z.number().min(0).max(0.9),
  playerLantern: z.boolean().default(true),
  playerLanternRadius: z.number().min(48).max(420).default(170),
  playerLanternColor: z
    .string()
    .regex(HEX_COLOR_PATTERN, "playerLanternColor must be a #RRGGBB hex color")
    .default("#ffcb84"),
  ambientParticles: AmbientParticleStyleSchema.default("none"),
  heatShimmer: z.boolean().default(false),
});

export const ZoneLightingListSchema = z.array(ZoneLightingPresetSchema).min(1);

export type ZoneLightingPreset = z.infer<typeof ZoneLightingPresetSchema>;

export interface LightingCatalog {
  readonly list: readonly ZoneLightingPreset[];
  readonly byZoneId: Readonly<Record<string, ZoneLightingPreset>>;
}

export const DEFAULT_LIGHTING_PRESET: ZoneLightingPreset = Object.freeze({
  zoneId: "_default",
  ambientTint: "#0c1222",
  darknessOpacity: 0.62,
  playerLantern: true,
  playerLanternRadius: 185,
  playerLanternColor: "#ffb866",
  ambientParticles: "ash",
  heatShimmer: false,
});

export function createLightingCatalog(
  rawLighting: unknown,
  knownZoneIds?: readonly string[]
): LightingCatalog {
  const parsed = ZoneLightingListSchema.parse(rawLighting);
  const byZoneId: Record<string, ZoneLightingPreset> = {};

  for (const preset of parsed) {
    if (Object.hasOwn(byZoneId, preset.zoneId)) {
      throw new Error(`Duplicate zone lighting preset for zone "${preset.zoneId}"`);
    }
    byZoneId[preset.zoneId] = Object.freeze({ ...preset });
  }

  if (knownZoneIds) {
    const knownSet = new Set(knownZoneIds);
    for (const zoneId of knownZoneIds) {
      if (!Object.hasOwn(byZoneId, zoneId)) {
        throw new Error(`Missing data/lighting.json preset for zone "${zoneId}"`);
      }
    }
    for (const preset of parsed) {
      if (!knownSet.has(preset.zoneId)) {
        throw new Error(
          `data/lighting.json preset references unknown zone "${preset.zoneId}"`
        );
      }
    }
  }

  return Object.freeze({
    list: Object.freeze(parsed.map((p) => byZoneId[p.zoneId])),
    byZoneId: Object.freeze(byZoneId),
  });
}

export function getZoneLightingPreset(
  catalog: LightingCatalog | undefined,
  zoneId: string
): ZoneLightingPreset {
  if (catalog && Object.hasOwn(catalog.byZoneId, zoneId)) {
    return catalog.byZoneId[zoneId];
  }
  return DEFAULT_LIGHTING_PRESET;
}

export type DynamicLightKind =
  | "brazier"
  | "bonfire"
  | "torch"
  | "lantern"
  | "forge"
  | "vial_pedestal"
  | "exit_beacon"
  | "player_lantern"
  | "ash_relic"
  | "construct_aura";

export interface DynamicLightSource {
  readonly id: string;
  readonly kind: DynamicLightKind;
  readonly gx: number;
  readonly gy: number;
  readonly liftPx: number;
  readonly radiusPx: number;
  readonly color: string;
  readonly intensity: number;
  readonly flickerAmp: number;
  readonly flickerSpeed: number;
  readonly phase: number;
}

/**
 * Deterministic multi-frequency flicker factor centered at 1.0, combining a slow
 * thermal breath, a primary flame wave, and a crisp high-frequency flutter so
 * braziers and torches feel organic without mechanical repetition.
 */
export function computeFlickerMultiplier(
  timeSeconds: number,
  phase: number,
  amplitude: number,
  speed: number
): number {
  if (!Number.isFinite(amplitude) || amplitude <= 0) {
    return 1;
  }
  const slowBreath = Math.sin(timeSeconds * speed * 0.53 + phase * 0.71) * 0.45;
  const primary = Math.sin(timeSeconds * speed + phase) * 0.38;
  const flutter = Math.sin(timeSeconds * speed * 2.37 + phase * 1.93) * 0.17;
  const normalized = slowBreath + primary + flutter;
  return Math.max(0.4, 1 + normalized * amplitude);
}

/**
 * Computes independent organic radius and intensity flicker multipliers for
 * firelight sources so flame pools breathe and shimmer naturally.
 */
export function computeOrganicFlameVariation(
  timeSeconds: number,
  phase: number,
  amplitude: number,
  speed: number
): { readonly radiusScale: number; readonly intensityScale: number } {
  const radiusScale = computeFlickerMultiplier(
    timeSeconds,
    phase,
    amplitude,
    speed * 0.92
  );
  const intensityScale = computeFlickerMultiplier(
    timeSeconds,
    phase + 1.47,
    amplitude * 1.15,
    speed * 1.18
  );
  return { radiusScale, intensityScale };
}

function classifyConstructLight(unitName: string): {
  readonly color: string;
  readonly radiusPx: number;
  readonly intensity: number;
} {
  const lower = unitName.toLowerCase();
  if (lower.includes("wisp") || lower.includes("lantern")) {
    return { color: "#74f7ee", radiusPx: 145, intensity: 0.92 };
  }
  if (lower.includes("golem")) {
    return { color: "#ff8e3c", radiusPx: 125, intensity: 0.78 };
  }
  if (lower.includes("obsidian") || lower.includes("sentinel")) {
    return { color: "#6bf4ff", radiusPx: 122, intensity: 0.78 };
  }
  if (lower.includes("cinder") || lower.includes("weaver")) {
    return { color: "#a6f26b", radiusPx: 122, intensity: 0.76 };
  }
  return { color: "#6ee8de", radiusPx: 108, intensity: 0.68 };
}

/**
 * Auto-binds point lights to existing Tiled props (braziers, bonfires, forges,
 * vials, lanterns/torches, Exit Gate beacons) and live entities (player lantern,
 * glowing Ash Relics, Soul-Breath construct auras) without any map re-authoring.
 */
export function collectZoneLightSources(
  session: GameSessionState,
  preset: ZoneLightingPreset,
  options: {
    readonly relics?: readonly AshRelicDefinition[];
    readonly unitRenderPos?: ReadonlyMap<string, Position>;
  } = {}
): DynamicLightSource[] {
  const lights: DynamicLightSource[] = [];

  // 1. Tiled props (braziers, bonfires, vials, and any torch/lantern prop IDs)
  for (let i = 0; i < session.props.length; i++) {
    const prop = session.props[i];
    const vis = session.fog[prop.position.y]?.[prop.position.x] ?? 0;
    if (vis === 0) continue;
    const visScale = vis === 2 ? 1 : 0.38;
    const phase = prop.position.x * 1.7 + prop.position.y * 1.13;
    const lowerId = prop.id.toLowerCase();

    if (prop.type === "brazier") {
      lights.push({
        id: `prop:${prop.id}`,
        kind: "brazier",
        gx: prop.position.x,
        gy: prop.position.y,
        liftPx: 30,
        radiusPx: 178,
        color: "#ff983c",
        intensity: 0.96 * visScale,
        flickerAmp: 0.12,
        flickerSpeed: 6.4,
        phase,
      });
    } else if (prop.type === "bonfire") {
      lights.push({
        id: `prop:${prop.id}`,
        kind: "bonfire",
        gx: prop.position.x,
        gy: prop.position.y,
        liftPx: 24,
        radiusPx: 245,
        color: "#ff8a30",
        intensity: 1.0 * visScale,
        flickerAmp: 0.14,
        flickerSpeed: 7.2,
        phase,
      });
    } else if (prop.type === "vial_pedestal") {
      const drained =
        prop.flagId !== undefined && session.factions.flags[prop.flagId] === true;
      if (!drained) {
        lights.push({
          id: `prop:${prop.id}`,
          kind: "vial_pedestal",
          gx: prop.position.x,
          gy: prop.position.y,
          liftPx: 30,
          radiusPx: 132,
          color: "#6cf2e8",
          intensity: 0.85 * visScale,
          flickerAmp: 0.08,
          flickerSpeed: 4.1,
          phase,
        });
      }
    } else if (lowerId.includes("torch") || lowerId.includes("lantern")) {
      lights.push({
        id: `prop:${prop.id}`,
        kind: lowerId.includes("lantern") ? "lantern" : "torch",
        gx: prop.position.x,
        gy: prop.position.y,
        liftPx: 28,
        radiusPx: 145,
        color: "#ffb45c",
        intensity: 0.86 * visScale,
        flickerAmp: 0.1,
        flickerSpeed: 5.8,
        phase,
      });
    }
  }

  // 2. Forges
  for (let i = 0; i < session.forges.length; i++) {
    const forge = session.forges[i];
    const vis = session.fog[forge.y]?.[forge.x] ?? 0;
    if (vis === 0) continue;
    const visScale = vis === 2 ? 1 : 0.38;
    lights.push({
      id: `forge:${forge.id}`,
      kind: "forge",
      gx: forge.x,
      gy: forge.y,
      liftPx: 28,
      radiusPx: 196,
      color: "#ff7828",
      intensity: 0.98 * visScale,
      flickerAmp: 0.12,
      flickerSpeed: 6.1,
      phase: forge.x * 1.4 + forge.y * 0.9,
    });
  }

  // 3. Exit Gate beacons (named exits + primary exitTile if distinct)
  const coveredExitKeys = new Set<string>();
  for (let i = 0; i < session.exits.length; i++) {
    const ex = session.exits[i];
    coveredExitKeys.add(`${ex.x},${ex.y}`);
    const vis = session.fog[ex.y]?.[ex.x] ?? 0;
    if (vis === 0) continue;
    const visScale = vis === 2 ? 1 : 0.45;
    lights.push({
      id: `exit:${ex.id}`,
      kind: "exit_beacon",
      gx: ex.x,
      gy: ex.y,
      liftPx: 28,
      radiusPx: 152,
      color: "#7ee8a4",
      intensity: 0.84 * visScale,
      flickerAmp: 0.06,
      flickerSpeed: 3.1,
      phase: ex.x + ex.y,
    });
  }
  const primaryExitKey = `${session.exitTile.x},${session.exitTile.y}`;
  if (
    !coveredExitKeys.has(primaryExitKey) &&
    (session.exits.length === 0 || !session.isTown)
  ) {
    const vis = session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0;
    if (vis > 0) {
      lights.push({
        id: "exit:primary",
        kind: "exit_beacon",
        gx: session.exitTile.x,
        gy: session.exitTile.y,
        liftPx: 28,
        radiusPx: 152,
        color: "#7ee8a4",
        intensity: 0.84 * (vis === 2 ? 1 : 0.45),
        flickerAmp: 0.06,
        flickerSpeed: 3.1,
        phase: session.exitTile.x + session.exitTile.y,
      });
    }
  }

  // 4. Glowing Ash Relics
  if (options.relics && options.relics.length > 0) {
    for (let i = 0; i < options.relics.length; i++) {
      const relic = options.relics[i];
      if (relic.zoneId !== session.zoneId) continue;
      const vis = session.fog[relic.position.y]?.[relic.position.x] ?? 0;
      if (vis === 0) continue;
      const status = getRelicResolution(session, relic.id);
      if (status === "absorbed") continue;
      const visScale = vis === 2 ? 1 : 0.4;
      const isSealed = status === "sealed";
      lights.push({
        id: `relic:${relic.id}`,
        kind: "ash_relic",
        gx: relic.position.x,
        gy: relic.position.y,
        liftPx: 28,
        radiusPx: isSealed ? 96 : 152,
        color: isSealed ? "#7de0a8" : "#d580ff",
        intensity: (isSealed ? 0.52 : 0.92) * visScale,
        flickerAmp: isSealed ? 0.04 : 0.1,
        flickerSpeed: isSealed ? 2.6 : 4.8,
        phase: relic.position.x * 2.1 + relic.position.y,
      });
    }
  }

  // 5. Live entities: Player lantern (in dark zones) & Soul-Breath construct auras
  for (let i = 0; i < session.combat.units.length; i++) {
    const unit = session.combat.units[i];
    if (unit.hp <= 0) continue;
    const renderPos = options.unitRenderPos?.get(unit.id) ?? unit.position;
    if (unit.isPlayer) {
      if (preset.playerLantern) {
        lights.push({
          id: `unit:player_lantern`,
          kind: "player_lantern",
          gx: renderPos.x,
          gy: renderPos.y,
          liftPx: 30,
          radiusPx: preset.playerLanternRadius,
          color: preset.playerLanternColor,
          intensity: 0.94,
          flickerAmp: 0.05,
          flickerSpeed: 4.4,
          phase: 0.4,
        });
      }
      continue;
    }

    if (unit.faction === "player") {
      const tileVis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
      if (tileVis === 0) continue;
      const aura = classifyConstructLight(unit.name);
      lights.push({
        id: `construct:${unit.id}`,
        kind: "construct_aura",
        gx: renderPos.x,
        gy: renderPos.y,
        liftPx: 28,
        radiusPx: aura.radiusPx,
        color: aura.color,
        intensity: aura.intensity,
        flickerAmp: 0.07,
        flickerSpeed: 4.0,
        phase: i * 1.9 + 0.7,
      });
    }
  }

  return lights;
}
