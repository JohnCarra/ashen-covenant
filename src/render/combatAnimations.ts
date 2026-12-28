import type {
  CombatVisualActionKind,
  CombatVisualEvent,
  CombatVisualVfxKey,
  FacingDirection,
  Position,
} from "../core";
import { FIRE_BURST_VFX_KEY, getVfxAssetKey } from "./assetLoader";
import { gridToWorld } from "./isoProjection";
import { inferFigureKind, type FigureKind } from "./sprites";

export type ActorAnimPose = "idle" | "attack" | "cast" | "hit" | "dead";

export type CombatBeatPhase =
  | "pending"
  | "windup"
  | "action"
  | "impact"
  | "recover"
  | "done";

export type WeaponChoreographyProfile =
  | "thrust"
  | "crossbow"
  | "cleave"
  | "hammer"
  | "bite"
  | "spell";

export type ProjectileStyle =
  | "ember_bolt"
  | "crossbow_bolt"
  | "lantern_bolt"
  | "blight_dart"
  | "arcane_orb";

export type ImpactStyle =
  | "metallic_sparks"
  | "thrust_pierce"
  | "bolt_impact"
  | "claw_slash"
  | "spectral_burst"
  | "dust_impact"
  | "hammer_slam"
  | "ash_shockwave"
  | "boss_cleave"
  | "boss_arcane_ash"
  | "fire_burst"
  | "arcane_pulse"
  | "blight_burst"
  | "heal_shimmer"
  | "ward_shield"
  | "summon_ring"
  | "melee_slash";

export type CombatAudioTriggerKind =
  | "swing"
  | "launch"
  | "cast"
  | "impact"
  | "crit"
  | "miss"
  | "heal"
  | "buff"
  | "summon"
  | "death";

export interface CombatAudioCue {
  readonly kind: CombatAudioTriggerKind;
  readonly vfx: CombatVisualVfxKey;
  readonly actorKind: FigureKind;
  readonly skillKey: string;
  readonly profile: WeaponChoreographyProfile;
  readonly targetIds?: readonly string[];
  readonly glancingHit?: boolean;
}

export type CombatResolvedSoundId =
  | "melee_swing"
  | "melee_hit"
  | "crossbow_fire"
  | "crossbow_hit"
  | "crossbow_armor_hit"
  | "crit_hit"
  | "spell_fire"
  | "spell_arcane"
  | "status_acid"
  | "heal"
  | "shape"
  | "actor_death"
  | "ui_click";

/**
 * Maps a timeline-synchronized combat audio cue (fired strictly on launch vs
 * projectile/melee arrival) into the exact semantic SFX cue ID.
 * Crossbow bolts use dry latch/string release (`crossbow_fire`) on launch and
 * dry piercing thud (`crossbow_hit`) or crisp deflect (`crossbow_armor_hit`)
 * strictly on bolt arrival — never ringing sword clangs or hollow wood knocks.
 */
export function resolveCombatAudioSoundId(
  cue: CombatAudioCue,
  options: { readonly targetArmor?: number } = {}
): CombatResolvedSoundId {
  const isCrossbow =
    cue.profile === "crossbow" ||
    cue.actorKind === "vigil_arbalest" ||
    cue.actorKind === "outlands_raider" ||
    cue.actorKind === "faction_guard_frontier";
  const targetArmor = options.targetArmor ?? 0;

  switch (cue.kind) {
    case "swing":
      return "melee_swing";
    case "launch":
      if (isCrossbow) {
        return "crossbow_fire";
      }
      if (cue.vfx === "ember_bolt") {
        return "spell_fire";
      }
      return "spell_arcane";
    case "cast":
      if (cue.vfx === "heal_shimmer") {
        return "heal";
      }
      if (cue.vfx === "ember_bolt") {
        return "spell_fire";
      }
      return "spell_arcane";
    case "impact":
      if (isCrossbow) {
        return cue.glancingHit || targetArmor >= 3
          ? "crossbow_armor_hit"
          : "crossbow_hit";
      }
      if (cue.vfx === "ember_bolt") {
        return "spell_fire";
      }
      if (cue.vfx === "blight_dart") {
        return "status_acid";
      }
      if (cue.vfx === "arcane_pulse" || cue.profile === "spell") {
        return "spell_arcane";
      }
      return "melee_hit";
    case "crit":
      if (isCrossbow) {
        return "crossbow_hit";
      }
      return "crit_hit";
    case "miss":
      if (isCrossbow) {
        return "crossbow_armor_hit";
      }
      return "ui_click";
    case "heal":
      return "heal";
    case "buff":
      return "spell_arcane";
    case "summon":
      return "shape";
    case "death":
      return "actor_death";
  }
}

export interface ArchetypeCombatCue {
  readonly archetype: FigureKind;
  readonly choreographyProfile: WeaponChoreographyProfile;
  readonly label: string;
  readonly windupMs: number;
  readonly actionMs: number;
  readonly impactMs: number;
  readonly recoverMs: number;
  readonly pullbackPx: number;
  readonly windupLiftPx: number;
  readonly lungePx: number;
  readonly lungeLiftPx: number;
  readonly telegraphColor: string;
  readonly telegraphGlow: boolean;
  readonly projectileStyle: ProjectileStyle | null;
  readonly projectileSpriteKey: string | null;
  readonly impactStyle: ImpactStyle;
  readonly impactSpriteKey: string | null;
  readonly accentSpriteKey: string | null;
  readonly particleColor: string;
  readonly particleSecondaryColor: string;
  readonly particleCount: number;
  readonly shakeTrauma: number;
}

export interface ActorAnimOverride {
  readonly pose: ActorAnimPose;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly alpha: number;
  readonly hitFlashAlpha: number;
  readonly hitFlashColor: string;
  readonly telegraphAlpha: number;
  readonly telegraphColor: string;
  readonly summonProgress: number | null;
}

export interface ActiveProjectile {
  readonly id: number;
  readonly style: ProjectileStyle;
  readonly spriteKey: string | null;
  readonly fromGx: number;
  readonly fromGy: number;
  readonly toGx: number;
  readonly toGy: number;
  readonly currentGx: number;
  readonly currentGy: number;
  readonly progress: number;
  readonly muzzleOffsetPx: number;
  readonly arcHeightPx: number;
  readonly angleRad: number;
  readonly color: string;
  readonly trailColor: string;
  readonly startedAtMs: number;
  readonly durationMs: number;
}

export interface ActiveVfxBurst {
  readonly id: number;
  readonly style: ImpactStyle;
  readonly spriteKey: string | null;
  readonly accentSpriteKey: string | null;
  readonly gx: number;
  readonly gy: number;
  readonly fromGx: number;
  readonly fromGy: number;
  readonly aoeRadius: number;
  readonly color: string;
  readonly secondaryColor: string;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly progress: number;
}

export type CombatSweepStyle =
  | "slash_arc"
  | "thrust_streak"
  | "bowstring_puff"
  | "slam_arc"
  | "bite_lunge"
  | "spell_smear";

export interface ActiveCombatSweep {
  readonly id: number;
  readonly style: CombatSweepStyle;
  readonly fromGx: number;
  readonly fromGy: number;
  readonly toGx: number;
  readonly toGy: number;
  readonly angleRad: number;
  readonly color: string;
  readonly secondaryColor: string;
  readonly radiusPx: number;
  readonly isHeavy: boolean;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly progress: number;
}

export interface ActiveAshParticle {
  active: boolean;
  gx: number;
  gy: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  swayPhase: number;
  swayAmp: number;
  size: number;
  color: string;
  isEmber: boolean;
  ageMs: number;
  lifetimeMs: number;
  alpha: number;
}

export interface ActiveParticle {
  readonly id: number;
  readonly gx: number;
  readonly gy: number;
  readonly ox: number;
  readonly oy: number;
  readonly vx: number;
  readonly vy: number;
  readonly gravity: number;
  readonly size: number;
  readonly color: string;
  readonly ageMs: number;
  readonly lifetimeMs: number;
  readonly alpha: number;
}

export type FloatingPopupKind =
  | "damage"
  | "crit"
  | "heal"
  | "miss"
  | "status"
  | "system";

export interface FloatingCombatPopup {
  readonly id: number;
  readonly kind: FloatingPopupKind;
  readonly text: string;
  readonly gx: number;
  readonly gy: number;
  readonly jitterPx: number;
  readonly risePx: number;
  readonly color: string;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly progress: number;
  readonly alpha: number;
  readonly scale: number;
}

export interface ActiveHitFlash {
  readonly id: number;
  readonly unitId: string;
  readonly color: string;
  readonly recoilDx: number;
  readonly recoilDy: number;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly progress: number;
}

export interface SummonMaterialization {
  readonly id: number;
  readonly unitId: string;
  readonly gx: number;
  readonly gy: number;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly progress: number;
}

export interface DeathFadeEffect {
  readonly id: number;
  readonly unitId: string;
  readonly name: string;
  readonly kind: FigureKind;
  readonly facing: FacingDirection;
  readonly gx: number;
  readonly gy: number;
  readonly staggerDirX: number;
  readonly staggerDirY: number;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly progress: number;
  readonly dissolveProgress: number;
  readonly alpha: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

export interface CameraShakeState {
  readonly trauma: number;
  readonly decayPerSec: number;
  readonly maxOffsetPx: number;
  readonly phase: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface CombatAnimBeat {
  readonly id: number;
  readonly event: CombatVisualEvent;
  readonly actorKind: FigureKind;
  readonly cue: ArchetypeCombatCue;
  readonly facingByUnitId: Readonly<Record<string, FacingDirection>>;
  readonly playerClassId: string;
  readonly lockInput: boolean;
  phase: CombatBeatPhase;
  startedAtMs: number;
  actionTriggered: boolean;
  impactTriggered: boolean;
}

export interface CombatAnimationTimeline {
  beats: CombatAnimBeat[];
  projectiles: ActiveProjectile[];
  vfxBursts: ActiveVfxBurst[];
  sweeps: ActiveCombatSweep[];
  particles: ActiveParticle[];
  ashParticles: ActiveAshParticle[];
  ashParticleCursor: number;
  popups: FloatingCombatPopup[];
  hitFlashes: ActiveHitFlash[];
  summons: SummonMaterialization[];
  deathFades: DeathFadeEffect[];
  cameraShake: CameraShakeState;
  actorOverrides: Map<string, ActorAnimOverride>;
  pendingHpByUnitId: Map<string, number>;
  hitStopRemainingMs: number;
  hitStopTriggeredCount: number;
  effectsReduced: boolean;
  inputLocked: boolean;
  inputLockedSinceMs: number | null;
  maxInputLockMs: number;
  maxQueuedBeats: number;
  watchdogTrippedCount: number;
  nextId: number;
  popupJitterCounter: number;
}

export interface CreateTimelineOptions {
  readonly maxInputLockMs?: number;
  readonly maxQueuedBeats?: number;
  readonly shakeDecayPerSec?: number;
  readonly maxShakeOffsetPx?: number;
}

export interface EnqueueCombatEventOptions {
  readonly nowMs: number;
  readonly playerClassId?: string;
  readonly facingByUnitId?: Readonly<Record<string, FacingDirection>>;
  readonly lockInput?: boolean;
}

export const DEFAULT_MAX_INPUT_LOCK_MS = 4500;
export const DEFAULT_MAX_QUEUED_BEATS = 16;
export const DEFAULT_SHAKE_DECAY_PER_SEC = 2.6;
export const DEFAULT_MAX_SHAKE_OFFSET_PX = 9;
export const SUMMON_MATERIALIZE_MS = 520;
export const DEATH_FADE_MS = 520;
export const HIT_FLASH_MS = 230;
export const HIT_STOP_MIN_MS = 45;
export const HIT_STOP_MELEE_MS = 48;
export const HIT_STOP_HEAVY_MS = 54;
export const HIT_STOP_CRIT_MS = 60;
export const HIT_STOP_MAX_MS = 60;
export const MAX_ASH_DISSOLVE_PARTICLES = 96;

export interface HitStopOptions {
  readonly isMelee: boolean;
  readonly isCrit: boolean;
  readonly isHeavy?: boolean;
  readonly isCrossbow?: boolean;
  readonly effectsReduced?: boolean;
}

/**
 * Computes a clamped 45-60ms hit-stop freeze duration for solid melee, crossbow,
 * or critical hits, returning 0ms under `Effects: Reduced` or non-impacting swings.
 */
export function computeHitStopDurationMs(options: HitStopOptions): number {
  if (options.effectsReduced) {
    return 0;
  }
  if (options.isCrit) {
    const raw =
      options.isMelee || options.isHeavy || options.isCrossbow
        ? HIT_STOP_CRIT_MS
        : HIT_STOP_MIN_MS;
    return Math.max(0, Math.min(HIT_STOP_MAX_MS, raw));
  }
  if (options.isMelee) {
    const raw = options.isHeavy ? HIT_STOP_HEAVY_MS : HIT_STOP_MELEE_MS;
    return Math.max(0, Math.min(HIT_STOP_MAX_MS, raw));
  }
  if (options.isCrossbow) {
    return HIT_STOP_MIN_MS;
  }
  return 0;
}

export function isHitStopActive(timeline: CombatAnimationTimeline): boolean {
  return timeline.hitStopRemainingMs > 0.01;
}

export function setCombatEffectsReduced(
  timeline: CombatAnimationTimeline,
  reduced: boolean
): void {
  timeline.effectsReduced = reduced;
  if (reduced) {
    timeline.hitStopRemainingMs = 0;
    for (let i = 0; i < timeline.ashParticles.length; i++) {
      timeline.ashParticles[i].active = false;
      timeline.ashParticles[i].alpha = 0;
    }
  }
}

const VFX_SHATTER_HEX_KEY = "vfx/vfx_shatter_hex.png";
const VFX_CINDER_BOLT_KEY = "vfx/vfx_cinder_bolt.png";
const VFX_MEND_KEY = "vfx/vfx_mend_construct.png";
const VFX_WARD_KEY = "vfx/vfx_war_ward.png";
const VFX_BLIGHT_KEY = "vfx/vfx_blight_dart.png";

const POPUP_JITTER_PATTERN = [0, -14, 14, -22, 22, -8, 8] as const;

export const ARCHETYPE_COMBAT_CUES: Readonly<Record<FigureKind, ArchetypeCombatCue>> = {
  artificer: {
    archetype: "artificer",
    choreographyProfile: "spell",
    label: "Artificer Strike",
    windupMs: 70,
    actionMs: 115,
    impactMs: 65,
    recoverMs: 135,
    pullbackPx: 6,
    windupLiftPx: -2,
    lungePx: 18,
    lungeLiftPx: -2,
    telegraphColor: "#78e8e0",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "melee_slash",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ffdf99",
    particleSecondaryColor: "#74e8e0",
    particleCount: 8,
    shakeTrauma: 0.14,
  },
  player_iron_warden: {
    archetype: "player_iron_warden",
    choreographyProfile: "cleave",
    label: "Warden Steel Cleave",
    windupMs: 80,
    actionMs: 110,
    impactMs: 70,
    recoverMs: 140,
    pullbackPx: 8,
    windupLiftPx: 1,
    lungePx: 22,
    lungeLiftPx: 0,
    telegraphColor: "#c8dcf2",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "metallic_sparks",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#f2f7ff",
    particleSecondaryColor: "#ffc278",
    particleCount: 11,
    shakeTrauma: 0.24,
  },
  ash_hexer: {
    archetype: "ash_hexer",
    choreographyProfile: "spell",
    label: "Hexer Arcane Lash",
    windupMs: 75,
    actionMs: 115,
    impactMs: 65,
    recoverMs: 135,
    pullbackPx: 6,
    windupLiftPx: -3,
    lungePx: 17,
    lungeLiftPx: -2,
    telegraphColor: "#d684ff",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "arcane_pulse",
    impactSpriteKey: VFX_SHATTER_HEX_KEY,
    accentSpriteKey: null,
    particleColor: "#e5a3ff",
    particleSecondaryColor: "#ff9e5e",
    particleCount: 10,
    shakeTrauma: 0.18,
  },
  iron_warden: {
    archetype: "iron_warden",
    choreographyProfile: "thrust",
    label: "Iron Warden Halberd Thrust",
    windupMs: 85,
    actionMs: 95,
    impactMs: 65,
    recoverMs: 130,
    pullbackPx: 7,
    windupLiftPx: 1,
    lungePx: 22,
    lungeLiftPx: 0,
    telegraphColor: "#c9d9eb",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "thrust_pierce",
    impactSpriteKey: null,
    accentSpriteKey: VFX_WARD_KEY,
    particleColor: "#eef6ff",
    particleSecondaryColor: "#ffbe66",
    particleCount: 11,
    shakeTrauma: 0.2,
  },
  vigil_arbalest: {
    archetype: "vigil_arbalest",
    choreographyProfile: "crossbow",
    label: "Vigil Arbalest Crossbow Volley",
    windupMs: 110,
    actionMs: 150,
    impactMs: 60,
    recoverMs: 125,
    pullbackPx: 3,
    windupLiftPx: 0,
    lungePx: -9,
    lungeLiftPx: 0,
    telegraphColor: "#f5d47a",
    telegraphGlow: true,
    projectileStyle: "crossbow_bolt",
    projectileSpriteKey: null,
    impactStyle: "bolt_impact",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ffe8a6",
    particleSecondaryColor: "#d99248",
    particleCount: 9,
    shakeTrauma: 0.14,
  },
  clay_hound: {
    archetype: "clay_hound",
    choreographyProfile: "bite",
    label: "Clay Hound Pounce",
    windupMs: 80,
    actionMs: 95,
    impactMs: 70,
    recoverMs: 120,
    pullbackPx: 8,
    windupLiftPx: 3,
    lungePx: 24,
    lungeLiftPx: -7,
    telegraphColor: "#e6a465",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "claw_slash",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ffd89c",
    particleSecondaryColor: "#b87a4b",
    particleCount: 10,
    shakeTrauma: 0.18,
  },
  lantern_wisp: {
    archetype: "lantern_wisp",
    choreographyProfile: "spell",
    label: "Lantern Wisp Arcane Bolt",
    windupMs: 100,
    actionMs: 165,
    impactMs: 65,
    recoverMs: 130,
    pullbackPx: 4,
    windupLiftPx: -5,
    lungePx: -6,
    lungeLiftPx: -3,
    telegraphColor: "#74f7ee",
    telegraphGlow: true,
    projectileStyle: "lantern_bolt",
    projectileSpriteKey: VFX_CINDER_BOLT_KEY,
    impactStyle: "spectral_burst",
    impactSpriteKey: VFX_SHATTER_HEX_KEY,
    accentSpriteKey: null,
    particleColor: "#8efcf4",
    particleSecondaryColor: "#ffe28a",
    particleCount: 12,
    shakeTrauma: 0.16,
  },
  ironback_boar: {
    archetype: "ironback_boar",
    choreographyProfile: "bite",
    label: "Ironback Boar Gore Charge",
    windupMs: 110,
    actionMs: 115,
    impactMs: 75,
    recoverMs: 145,
    pullbackPx: 11,
    windupLiftPx: 2,
    lungePx: 26,
    lungeLiftPx: -2,
    telegraphColor: "#d9b98c",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "dust_impact",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ded0ba",
    particleSecondaryColor: "#9c8870",
    particleCount: 14,
    shakeTrauma: 0.34,
  },
  ash_golem: {
    archetype: "ash_golem",
    choreographyProfile: "hammer",
    label: "Ash Golem Molten Slam",
    windupMs: 135,
    actionMs: 120,
    impactMs: 85,
    recoverMs: 165,
    pullbackPx: 9,
    windupLiftPx: -6,
    lungePx: 22,
    lungeLiftPx: 4,
    telegraphColor: "#ff7e29",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "ash_shockwave",
    impactSpriteKey: FIRE_BURST_VFX_KEY,
    accentSpriteKey: null,
    particleColor: "#ff923b",
    particleSecondaryColor: "#9e8f85",
    particleCount: 18,
    shakeTrauma: 0.52,
  },
  obsidian_sentinel: {
    archetype: "obsidian_sentinel",
    choreographyProfile: "hammer",
    label: "Obsidian Sentinel Seismic Slam",
    windupMs: 135,
    actionMs: 120,
    impactMs: 90,
    recoverMs: 170,
    pullbackPx: 10,
    windupLiftPx: -7,
    lungePx: 24,
    lungeLiftPx: 4,
    telegraphColor: "#6bf4ff",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "ash_shockwave",
    impactSpriteKey: VFX_SHATTER_HEX_KEY,
    accentSpriteKey: VFX_WARD_KEY,
    particleColor: "#6bf4ff",
    particleSecondaryColor: "#9aa8ff",
    particleCount: 20,
    shakeTrauma: 0.58,
  },
  cinder_weaver: {
    archetype: "cinder_weaver",
    choreographyProfile: "spell",
    label: "Cinder Weaver Fire Bolt",
    windupMs: 95,
    actionMs: 165,
    impactMs: 70,
    recoverMs: 135,
    pullbackPx: 5,
    windupLiftPx: -5,
    lungePx: -7,
    lungeLiftPx: -3,
    telegraphColor: "#ff9642",
    telegraphGlow: true,
    projectileStyle: "ember_bolt",
    projectileSpriteKey: VFX_CINDER_BOLT_KEY,
    impactStyle: "fire_burst",
    impactSpriteKey: FIRE_BURST_VFX_KEY,
    accentSpriteKey: null,
    particleColor: "#ff9c42",
    particleSecondaryColor: "#ffe494",
    particleCount: 16,
    shakeTrauma: 0.24,
  },
  ash_stalker: {
    archetype: "ash_stalker",
    choreographyProfile: "bite",
    label: "Ash Stalker Pounce",
    windupMs: 85,
    actionMs: 100,
    impactMs: 70,
    recoverMs: 130,
    pullbackPx: 8,
    windupLiftPx: 2,
    lungePx: 24,
    lungeLiftPx: -6,
    telegraphColor: "#ff9b42",
    telegraphGlow: false,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "claw_slash",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ffae52",
    particleSecondaryColor: "#7a6f66",
    particleCount: 13,
    shakeTrauma: 0.24,
  },
  outlands_raider: {
    archetype: "outlands_raider",
    choreographyProfile: "crossbow",
    label: "Outlands Raider Crossbow Shot",
    windupMs: 110,
    actionMs: 150,
    impactMs: 60,
    recoverMs: 130,
    pullbackPx: 3,
    windupLiftPx: 0,
    lungePx: -9,
    lungeLiftPx: 0,
    telegraphColor: "#f2c15a",
    telegraphGlow: true,
    projectileStyle: "crossbow_bolt",
    projectileSpriteKey: null,
    impactStyle: "bolt_impact",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ffd98c",
    particleSecondaryColor: "#9aa5b4",
    particleCount: 10,
    shakeTrauma: 0.16,
  },
  bile_crawler: {
    archetype: "bile_crawler",
    choreographyProfile: "spell",
    label: "Bile Crawler Acid Spit",
    windupMs: 95,
    actionMs: 160,
    impactMs: 70,
    recoverMs: 135,
    pullbackPx: 6,
    windupLiftPx: -2,
    lungePx: -6,
    lungeLiftPx: -1,
    telegraphColor: "#8ef264",
    telegraphGlow: true,
    projectileStyle: "blight_dart",
    projectileSpriteKey: VFX_BLIGHT_KEY,
    impactStyle: "blight_burst",
    impactSpriteKey: VFX_BLIGHT_KEY,
    accentSpriteKey: null,
    particleColor: "#98ff72",
    particleSecondaryColor: "#4f8c34",
    particleCount: 15,
    shakeTrauma: 0.2,
  },
  gate_captain_varek: {
    archetype: "gate_captain_varek",
    choreographyProfile: "hammer",
    label: "Gate-Captain Varek Warhammer Slam",
    windupMs: 135,
    actionMs: 120,
    impactMs: 85,
    recoverMs: 165,
    pullbackPx: 10,
    windupLiftPx: -6,
    lungePx: 24,
    lungeLiftPx: 4,
    telegraphColor: "#ff6d4a",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "hammer_slam",
    impactSpriteKey: FIRE_BURST_VFX_KEY,
    accentSpriteKey: null,
    particleColor: "#ff9b5c",
    particleSecondaryColor: "#d6c8b6",
    particleCount: 20,
    shakeTrauma: 0.56,
  },
  arch_warden_malakor: {
    archetype: "arch_warden_malakor",
    choreographyProfile: "cleave",
    label: "Arch-Warden Malakor Flame Greatsword Cleave",
    windupMs: 135,
    actionMs: 130,
    impactMs: 90,
    recoverMs: 170,
    pullbackPx: 11,
    windupLiftPx: -4,
    lungePx: 26,
    lungeLiftPx: -2,
    telegraphColor: "#ff4422",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "boss_arcane_ash",
    impactSpriteKey: VFX_SHATTER_HEX_KEY,
    accentSpriteKey: FIRE_BURST_VFX_KEY,
    particleColor: "#ff6b26",
    particleSecondaryColor: "#ffd266",
    particleCount: 22,
    shakeTrauma: 0.62,
  },
  veylan: {
    archetype: "veylan",
    choreographyProfile: "spell",
    label: "Arcane Gesture",
    windupMs: 80,
    actionMs: 120,
    impactMs: 60,
    recoverMs: 120,
    pullbackPx: 4,
    windupLiftPx: -2,
    lungePx: 10,
    lungeLiftPx: 0,
    telegraphColor: "#e3bc5b",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "arcane_pulse",
    impactSpriteKey: VFX_SHATTER_HEX_KEY,
    accentSpriteKey: null,
    particleColor: "#ffe08a",
    particleSecondaryColor: "#c88bff",
    particleCount: 8,
    shakeTrauma: 0.12,
  },
  town_guard: {
    archetype: "town_guard",
    choreographyProfile: "thrust",
    label: "Town Guard Halberd Thrust",
    windupMs: 85,
    actionMs: 95,
    impactMs: 65,
    recoverMs: 125,
    pullbackPx: 6,
    windupLiftPx: 1,
    lungePx: 21,
    lungeLiftPx: 0,
    telegraphColor: "#d6e2ef",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "thrust_pierce",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#eef6ff",
    particleSecondaryColor: "#ffbe6b",
    particleCount: 10,
    shakeTrauma: 0.18,
  },
  faction_guard_order: {
    archetype: "faction_guard_order",
    choreographyProfile: "thrust",
    label: "Order Sentinel Halberd Thrust",
    windupMs: 85,
    actionMs: 95,
    impactMs: 65,
    recoverMs: 130,
    pullbackPx: 8,
    windupLiftPx: 1,
    lungePx: 23,
    lungeLiftPx: 0,
    telegraphColor: "#d9e6f4",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "thrust_pierce",
    impactSpriteKey: null,
    accentSpriteKey: VFX_WARD_KEY,
    particleColor: "#f0f7ff",
    particleSecondaryColor: "#d9b45b",
    particleCount: 12,
    shakeTrauma: 0.22,
  },
  faction_guard_frontier: {
    archetype: "faction_guard_frontier",
    choreographyProfile: "crossbow",
    label: "Frontier Ranger Crossbow Shot",
    windupMs: 110,
    actionMs: 150,
    impactMs: 60,
    recoverMs: 125,
    pullbackPx: 3,
    windupLiftPx: 0,
    lungePx: -9,
    lungeLiftPx: 0,
    telegraphColor: "#9ee2d4",
    telegraphGlow: true,
    projectileStyle: "crossbow_bolt",
    projectileSpriteKey: null,
    impactStyle: "bolt_impact",
    impactSpriteKey: null,
    accentSpriteKey: null,
    particleColor: "#ffe8a6",
    particleSecondaryColor: "#68b8d8",
    particleCount: 10,
    shakeTrauma: 0.15,
  },
  faction_guard_rebel: {
    archetype: "faction_guard_rebel",
    choreographyProfile: "cleave",
    label: "Ashbound Glaive Flame Cleave",
    windupMs: 90,
    actionMs: 115,
    impactMs: 75,
    recoverMs: 140,
    pullbackPx: 9,
    windupLiftPx: -2,
    lungePx: 24,
    lungeLiftPx: -1,
    telegraphColor: "#ff5a2a",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "boss_cleave",
    impactSpriteKey: FIRE_BURST_VFX_KEY,
    accentSpriteKey: null,
    particleColor: "#ff7236",
    particleSecondaryColor: "#ffd266",
    particleCount: 15,
    shakeTrauma: 0.28,
  },
  forge_warden_automaton: {
    archetype: "forge_warden_automaton",
    choreographyProfile: "hammer",
    label: "Forge-Warden Poleaxe Slam",
    windupMs: 135,
    actionMs: 120,
    impactMs: 85,
    recoverMs: 165,
    pullbackPx: 10,
    windupLiftPx: -7,
    lungePx: 24,
    lungeLiftPx: 4,
    telegraphColor: "#ff9a36",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "hammer_slam",
    impactSpriteKey: FIRE_BURST_VFX_KEY,
    accentSpriteKey: null,
    particleColor: "#ffaa44",
    particleSecondaryColor: "#d6c8b6",
    particleCount: 19,
    shakeTrauma: 0.54,
  },
  hearth_ward_mastiff: {
    archetype: "hearth_ward_mastiff",
    choreographyProfile: "bite",
    label: "Hearth-Ward Mastiff Ward Bite",
    windupMs: 75,
    actionMs: 95,
    impactMs: 70,
    recoverMs: 120,
    pullbackPx: 8,
    windupLiftPx: 3,
    lungePx: 25,
    lungeLiftPx: -7,
    telegraphColor: "#6bf4ff",
    telegraphGlow: true,
    projectileStyle: null,
    projectileSpriteKey: null,
    impactStyle: "spectral_burst",
    impactSpriteKey: VFX_WARD_KEY,
    accentSpriteKey: null,
    particleColor: "#74f7ff",
    particleSecondaryColor: "#d8fcff",
    particleCount: 14,
    shakeTrauma: 0.2,
  },
  pyre_reaver: {
    archetype: "pyre_reaver",
    choreographyProfile: "spell",
    label: "Pyre Reaver Ember Barrage",
    windupMs: 95,
    actionMs: 165,
    impactMs: 70,
    recoverMs: 135,
    pullbackPx: 5,
    windupLiftPx: -5,
    lungePx: -7,
    lungeLiftPx: -3,
    telegraphColor: "#ff7226",
    telegraphGlow: true,
    projectileStyle: "ember_bolt",
    projectileSpriteKey: VFX_CINDER_BOLT_KEY,
    impactStyle: "fire_burst",
    impactSpriteKey: FIRE_BURST_VFX_KEY,
    accentSpriteKey: null,
    particleColor: "#ff8c36",
    particleSecondaryColor: "#ffe494",
    particleCount: 16,
    shakeTrauma: 0.26,
  },
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Computes a normalized directional vector in isometric screen space (at zoom 1.0)
 * pointing from `from` tile toward `to` tile.
 */
export function computeIsometricDirection(
  from: Position,
  to: Position
): { readonly dx: number; readonly dy: number } {
  const wFrom = gridToWorld(from.x, from.y);
  const wTo = gridToWorld(to.x, to.y);
  const rx = wTo.wx - wFrom.wx;
  const ry = wTo.wy - wFrom.wy;
  const len = Math.hypot(rx, ry);
  if (len < 0.001) {
    return { dx: 0.8944, dy: 0.4472 };
  }
  return { dx: rx / len, dy: ry / len };
}

/**
 * Resolves the explicit weapon choreography profile (`thrust`, `crossbow`,
 * `cleave`, `hammer`, `bite`, `spell`) for an actor and combat event.
 */
export function resolveWeaponChoreographyProfile(
  kind: FigureKind,
  event?: Pick<CombatVisualEvent, "kind" | "vfx" | "skillKey">
): WeaponChoreographyProfile {
  if (event) {
    if (
      event.kind === "summon" ||
      event.kind === "status" ||
      event.vfx === "summon" ||
      event.vfx === "heal_shimmer" ||
      event.vfx === "ward_shield" ||
      event.vfx === "arcane_pulse" ||
      event.vfx === "blight_dart"
    ) {
      return "spell";
    }
    if (
      event.vfx === "ember_bolt" &&
      kind !== "vigil_arbalest" &&
      kind !== "outlands_raider" &&
      kind !== "faction_guard_frontier"
    ) {
      return "spell";
    }
    if (event.kind === "spell") {
      return "spell";
    }
    if (
      event.kind === "melee" &&
      (kind === "artificer" || kind === "ash_hexer")
    ) {
      return "cleave";
    }
  }
  return ARCHETYPE_COMBAT_CUES[kind].choreographyProfile;
}

/**
 * Resolves the actor's active sprite pose for the current combat beat phase.
 * Crossbow archers hold steady during aim-lock windup before snapping into
 * their `_attack` firing pose on release; melee, casters, and summoners swap
 * into `_attack` / `_cast` during active frames and return to `"idle"` on recover.
 */
export function resolveCombatActorPose(
  actorKind: FigureKind,
  eventKind: CombatVisualActionKind,
  phase: CombatBeatPhase
): ActorAnimPose {
  if (phase === "pending" || phase === "done" || phase === "recover") {
    return "idle";
  }
  const baseProfile = ARCHETYPE_COMBAT_CUES[actorKind].choreographyProfile;
  if (
    baseProfile === "crossbow" &&
    eventKind !== "spell" &&
    eventKind !== "summon" &&
    eventKind !== "status" &&
    phase === "windup"
  ) {
    return "idle";
  }
  const isCastAction =
    eventKind === "spell" ||
    eventKind === "summon" ||
    eventKind === "status" ||
    (baseProfile === "spell" &&
      (actorKind === "lantern_wisp" ||
        actorKind === "cinder_weaver" ||
        actorKind === "bile_crawler" ||
        actorKind === "pyre_reaver"));
  return isCastAction ? "cast" : "attack";
}

/**
 * Maps an actor archetype and combat event into a concrete timing, motion,
 * projectile, VFX sprite, particle, and shake cue profile.
 */
export function getArchetypeCombatCue(
  kind: FigureKind,
  event?: Pick<CombatVisualEvent, "kind" | "vfx" | "skillKey">
): ArchetypeCombatCue {
  const base = ARCHETYPE_COMBAT_CUES[kind];
  if (!event) {
    return base;
  }

  const profile = resolveWeaponChoreographyProfile(kind, event);

  if (event.kind === "summon" || event.vfx === "summon") {
    return {
      ...base,
      choreographyProfile: "spell",
      label: "Bind Construct",
      windupMs: 85,
      actionMs: 130,
      impactMs: 70,
      recoverMs: 140,
      pullbackPx: 4,
      windupLiftPx: -4,
      lungePx: -4,
      lungeLiftPx: -2,
      telegraphColor: "#6ee8e0",
      telegraphGlow: true,
      projectileStyle: null,
      projectileSpriteKey: null,
      impactStyle: "summon_ring",
      impactSpriteKey: VFX_MEND_KEY,
      accentSpriteKey: null,
      particleColor: "#78f5ed",
      particleSecondaryColor: "#ffd966",
      particleCount: 16,
      shakeTrauma: 0.16,
    };
  }

  if (
    event.vfx === "ember_bolt" &&
    kind !== "lantern_wisp" &&
    kind !== "vigil_arbalest" &&
    kind !== "outlands_raider" &&
    kind !== "faction_guard_frontier"
  ) {
    return {
      ...base,
      choreographyProfile: "spell",
      label: "Cinder Bolt",
      windupMs: 80,
      actionMs: 185,
      impactMs: 65,
      recoverMs: 120,
      pullbackPx: 5,
      windupLiftPx: -3,
      lungePx: -7,
      lungeLiftPx: -2,
      telegraphColor: "#ff9a42",
      telegraphGlow: true,
      projectileStyle: "ember_bolt",
      projectileSpriteKey: getVfxAssetKey("ember_bolt") ?? VFX_CINDER_BOLT_KEY,
      impactStyle: "fire_burst",
      impactSpriteKey: FIRE_BURST_VFX_KEY,
      accentSpriteKey: null,
      particleColor: "#ffaa47",
      particleSecondaryColor: "#fff0b3",
      particleCount: 14,
      shakeTrauma: 0.24,
    };
  }

  if (event.vfx === "blight_dart") {
    return {
      ...base,
      choreographyProfile: "spell",
      label: "Blight Dart",
      windupMs: 75,
      actionMs: 175,
      impactMs: 65,
      recoverMs: 120,
      pullbackPx: 5,
      windupLiftPx: -2,
      lungePx: -6,
      lungeLiftPx: -1,
      telegraphColor: "#98f078",
      telegraphGlow: true,
      projectileStyle: "blight_dart",
      projectileSpriteKey: null,
      impactStyle: "blight_burst",
      impactSpriteKey: getVfxAssetKey("blight_dart") ?? VFX_BLIGHT_KEY,
      accentSpriteKey: null,
      particleColor: "#a8f57e",
      particleSecondaryColor: "#58b84c",
      particleCount: 12,
      shakeTrauma: 0.16,
    };
  }

  if (event.vfx === "arcane_pulse") {
    return {
      ...base,
      choreographyProfile: "spell",
      label: "Arcane Pulse",
      windupMs: 95,
      actionMs: 135,
      impactMs: 80,
      recoverMs: 140,
      pullbackPx: 6,
      windupLiftPx: -4,
      lungePx: -5,
      lungeLiftPx: -3,
      telegraphColor: "#d684ff",
      telegraphGlow: true,
      projectileStyle: "arcane_orb",
      projectileSpriteKey: null,
      impactStyle: "arcane_pulse",
      impactSpriteKey: getVfxAssetKey("arcane_pulse") ?? VFX_SHATTER_HEX_KEY,
      accentSpriteKey: null,
      particleColor: "#dfa1ff",
      particleSecondaryColor: "#ffe09a",
      particleCount: 18,
      shakeTrauma: 0.34,
    };
  }

  if (event.vfx === "heal_shimmer") {
    return {
      ...base,
      choreographyProfile: "spell",
      label: "Mend Shimmer",
      windupMs: 75,
      actionMs: 110,
      impactMs: 75,
      recoverMs: 125,
      pullbackPx: 3,
      windupLiftPx: -4,
      lungePx: -3,
      lungeLiftPx: -2,
      telegraphColor: "#7dff9e",
      telegraphGlow: true,
      projectileStyle: null,
      projectileSpriteKey: null,
      impactStyle: "heal_shimmer",
      impactSpriteKey: getVfxAssetKey("heal_shimmer") ?? VFX_MEND_KEY,
      accentSpriteKey: null,
      particleColor: "#8cffad",
      particleSecondaryColor: "#e6ffe8",
      particleCount: 12,
      shakeTrauma: 0,
    };
  }

  if (event.vfx === "ward_shield") {
    return {
      ...base,
      choreographyProfile: "spell",
      label: "War-Ward",
      windupMs: 75,
      actionMs: 110,
      impactMs: 75,
      recoverMs: 125,
      pullbackPx: 4,
      windupLiftPx: -3,
      lungePx: -3,
      lungeLiftPx: 0,
      telegraphColor: "#7fd6ff",
      telegraphGlow: true,
      projectileStyle: null,
      projectileSpriteKey: null,
      impactStyle: "ward_shield",
      impactSpriteKey: getVfxAssetKey("ward_shield") ?? VFX_WARD_KEY,
      accentSpriteKey: null,
      particleColor: "#8edbff",
      particleSecondaryColor: "#e0f7ff",
      particleCount: 12,
      shakeTrauma: 0.08,
    };
  }

  return profile === base.choreographyProfile
    ? base
    : { ...base, choreographyProfile: profile };
}

function createAshParticlePool(): ActiveAshParticle[] {
  const pool: ActiveAshParticle[] = [];
  for (let i = 0; i < MAX_ASH_DISSOLVE_PARTICLES; i++) {
    pool.push({
      active: false,
      gx: 0,
      gy: 0,
      ox: 0,
      oy: 0,
      vx: 0,
      vy: 0,
      swayPhase: 0,
      swayAmp: 0,
      size: 2.5,
      color: "#c7bfb6",
      isEmber: false,
      ageMs: 0,
      lifetimeMs: 600,
      alpha: 0,
    });
  }
  return pool;
}

export function createCombatAnimationTimeline(
  options: CreateTimelineOptions = {}
): CombatAnimationTimeline {
  return {
    beats: [],
    projectiles: [],
    vfxBursts: [],
    sweeps: [],
    particles: [],
    ashParticles: createAshParticlePool(),
    ashParticleCursor: 0,
    popups: [],
    hitFlashes: [],
    summons: [],
    deathFades: [],
    cameraShake: {
      trauma: 0,
      decayPerSec: options.shakeDecayPerSec ?? DEFAULT_SHAKE_DECAY_PER_SEC,
      maxOffsetPx: options.maxShakeOffsetPx ?? DEFAULT_MAX_SHAKE_OFFSET_PX,
      phase: 0,
      offsetX: 0,
      offsetY: 0,
    },
    actorOverrides: new Map(),
    pendingHpByUnitId: new Map(),
    hitStopRemainingMs: 0,
    hitStopTriggeredCount: 0,
    effectsReduced: false,
    inputLocked: false,
    inputLockedSinceMs: null,
    maxInputLockMs: options.maxInputLockMs ?? DEFAULT_MAX_INPUT_LOCK_MS,
    maxQueuedBeats: options.maxQueuedBeats ?? DEFAULT_MAX_QUEUED_BEATS,
    watchdogTrippedCount: 0,
    nextId: 1,
    popupJitterCounter: 0,
  };
}

export function addCameraTrauma(
  timeline: CombatAnimationTimeline,
  amount: number
): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const nextTrauma = clamp01(timeline.cameraShake.trauma + amount);
  timeline.cameraShake = {
    ...timeline.cameraShake,
    trauma: nextTrauma,
  };
}

export function enqueueFloatingPopup(
  timeline: CombatAnimationTimeline,
  input: {
    readonly kind: FloatingPopupKind;
    readonly text: string;
    readonly gx: number;
    readonly gy: number;
    readonly color: string;
    readonly durationMs?: number;
  },
  nowMs: number
): FloatingCombatPopup {
  const jitter =
    POPUP_JITTER_PATTERN[
      timeline.popupJitterCounter % POPUP_JITTER_PATTERN.length
    ];
  timeline.popupJitterCounter++;
  const durationMs = input.durationMs ?? (input.kind === "crit" ? 1250 : 1050);
  const popup: FloatingCombatPopup = {
    id: timeline.nextId++,
    kind: input.kind,
    text: input.text,
    gx: input.gx,
    gy: input.gy,
    jitterPx: jitter,
    risePx: 0,
    color: input.color,
    startedAtMs: nowMs,
    durationMs,
    progress: 0,
    alpha: 1,
    scale: input.kind === "crit" ? 1.15 : 0.9,
  };
  timeline.popups.push(popup);
  return popup;
}

/**
 * Spawns a clean non-blocking burst + radial particle shower + floating label
 * for construct level-up celebrations or dissolve/re-absorb feedback.
 */
export function enqueueConstructBurst(
  timeline: CombatAnimationTimeline,
  input: {
    readonly kind: "level_up" | "dismiss";
    readonly gx: number;
    readonly gy: number;
    readonly label: string;
    readonly nowMs: number;
  }
): void {
  const isLevelUp = input.kind === "level_up";
  const color = isLevelUp ? "#ffd966" : "#78ece4";
  const secondaryColor = isLevelUp ? "#78ece4" : "#c79aff";

  timeline.vfxBursts.push({
    id: timeline.nextId++,
    style: isLevelUp ? "heal_shimmer" : "summon_ring",
    spriteKey: isLevelUp ? VFX_MEND_KEY : VFX_SHATTER_HEX_KEY,
    accentSpriteKey: null,
    gx: input.gx,
    gy: input.gy,
    fromGx: input.gx,
    fromGy: input.gy,
    aoeRadius: 0,
    color,
    secondaryColor,
    startedAtMs: input.nowMs,
    durationMs: isLevelUp ? 620 : 480,
    progress: 0,
  });

  const particleCount = isLevelUp ? 16 : 14;
  for (let i = 0; i < particleCount; i++) {
    const angle = (Math.PI * 2 * i) / particleCount;
    const speed = isLevelUp ? 28 + (i % 3) * 14 : 22 + (i % 3) * 10;
    timeline.particles.push({
      id: timeline.nextId++,
      gx: input.gx,
      gy: input.gy,
      ox: Math.cos(angle) * 6,
      oy: -18 + Math.sin(angle) * 4,
      vx: Math.cos(angle) * speed,
      vy: isLevelUp ? -42 - (i % 4) * 12 : -24 - (i % 3) * 10,
      gravity: isLevelUp ? 35 : -10,
      size: isLevelUp ? 3.4 : 2.8,
      color: i % 2 === 0 ? color : secondaryColor,
      ageMs: 0,
      lifetimeMs: isLevelUp ? 640 : 500,
      alpha: 1,
    });
  }

  enqueueFloatingPopup(
    timeline,
    {
      kind: isLevelUp ? "crit" : "system",
      text: input.label,
      gx: input.gx,
      gy: input.gy - 0.35,
      color,
      durationMs: isLevelUp ? 1900 : 1400,
    },
    input.nowMs
  );
}

function recordPendingTargetHp(
  timeline: CombatAnimationTimeline,
  event: CombatVisualEvent
): void {
  for (let i = 0; i < event.targets.length; i++) {
    const target = event.targets[i];
    if (!timeline.pendingHpByUnitId.has(target.targetId)) {
      timeline.pendingHpByUnitId.set(target.targetId, target.hpBefore);
    }
  }
}

export function enqueueCombatEvent(
  timeline: CombatAnimationTimeline,
  event: CombatVisualEvent,
  options: EnqueueCombatEventOptions
): CombatAnimBeat {
  const playerClassId = options.playerClassId ?? "artificer";
  const actorKind = inferFigureKind(event.actorName, {
    isPlayer: event.actorIsPlayer,
    playerClassId,
  });
  const cue = getArchetypeCombatCue(actorKind, event);
  const lockInput = options.lockInput ?? true;

  // Enforce hard queue cap so runaway sequences can never stall gameplay
  if (timeline.beats.length >= timeline.maxQueuedBeats) {
    flushCombatAnimations(timeline, options.nowMs);
  }

  recordPendingTargetHp(timeline, event);

  const beat: CombatAnimBeat = {
    id: timeline.nextId++,
    event,
    actorKind,
    cue,
    facingByUnitId: options.facingByUnitId ?? {},
    playerClassId,
    lockInput,
    phase: "pending",
    startedAtMs: options.nowMs,
    actionTriggered: false,
    impactTriggered: false,
  };

  timeline.beats.push(beat);
  if (lockInput) {
    timeline.inputLocked = true;
    if (timeline.inputLockedSinceMs === null) {
      timeline.inputLockedSinceMs = options.nowMs;
    }
  }

  // Start immediately if no earlier beat is still in its active window (windup/action/impact)
  startNextEligibleBeat(timeline, options.nowMs);
  return beat;
}

export function enqueueCombatEvents(
  timeline: CombatAnimationTimeline,
  events: readonly CombatVisualEvent[],
  options: EnqueueCombatEventOptions
): readonly CombatAnimBeat[] {
  const created: CombatAnimBeat[] = [];
  for (let i = 0; i < events.length; i++) {
    created.push(enqueueCombatEvent(timeline, events[i], options));
  }
  return created;
}

function hasActiveNonRecoveringBeat(timeline: CombatAnimationTimeline): boolean {
  for (let i = 0; i < timeline.beats.length; i++) {
    const phase = timeline.beats[i].phase;
    if (phase === "windup" || phase === "action" || phase === "impact") {
      return true;
    }
  }
  return false;
}

function startNextEligibleBeat(
  timeline: CombatAnimationTimeline,
  nowMs: number
): void {
  if (hasActiveNonRecoveringBeat(timeline)) {
    return;
  }
  for (let i = 0; i < timeline.beats.length; i++) {
    const beat = timeline.beats[i];
    if (beat.phase === "pending") {
      beat.phase = "windup";
      beat.startedAtMs = nowMs;
      return;
    }
  }
}

function spawnParticleBurst(
  timeline: CombatAnimationTimeline,
  gx: number,
  gy: number,
  count: number,
  primaryColor: string,
  secondaryColor: string,
  style: ImpactStyle
): void {
  const isRising =
    style === "heal_shimmer" ||
    style === "summon_ring" ||
    style === "ward_shield";
  const isHeavy =
    style === "ash_shockwave" ||
    style === "hammer_slam" ||
    style === "boss_cleave" ||
    style === "boss_arcane_ash" ||
    style === "dust_impact";

  for (let i = 0; i < count; i++) {
    // Deterministic radial distribution so unit tests and frames are reproducible
    const frac = count > 0 ? i / count : 0;
    const angle = frac * Math.PI * 2 + (timeline.nextId % 7) * 0.23;
    const speed = isRising
      ? 24 + (i % 3) * 14
      : (isHeavy ? 72 : 52) + (i % 4) * 18;
    const vx = Math.cos(angle) * speed * (isRising ? 0.55 : 1);
    const vy = isRising
      ? -(42 + (i % 4) * 16)
      : Math.sin(angle) * speed * 0.65 - (isHeavy ? 28 : 18);

    timeline.particles.push({
      id: timeline.nextId++,
      gx,
      gy,
      ox: Math.cos(angle) * (isRising ? 10 : 4),
      oy: isRising ? -8 : -26,
      vx,
      vy,
      gravity: isRising ? -24 : 155,
      size: (isHeavy ? 3.8 : 2.8) + (i % 3) * 0.9,
      color: i % 2 === 0 ? primaryColor : secondaryColor,
      ageMs: 0,
      lifetimeMs: (isHeavy ? 380 : 300) + (i % 4) * 45,
      alpha: 1,
    });
  }
}

const ASH_DISSOLVE_PALETTE = [
  "#ff8f3d",
  "#ffb866",
  "#c7bfb6",
  "#8c837c",
  "#5a534d",
] as const;

function spawnAshDissolveParticles(
  timeline: CombatAnimationTimeline,
  gx: number,
  gy: number,
  count = 18
): void {
  if (timeline.effectsReduced) {
    return;
  }
  const pool = timeline.ashParticles;
  if (pool.length === 0) return;
  for (let i = 0; i < count; i++) {
    const p = pool[timeline.ashParticleCursor];
    timeline.ashParticleCursor = (timeline.ashParticleCursor + 1) % pool.length;
    const colFrac = ((i * 7 + 3) % count) / Math.max(1, count) - 0.5;
    const rowFrac = (i % 6) / 5;
    const color = ASH_DISSOLVE_PALETTE[i % ASH_DISSOLVE_PALETTE.length];
    const isEmber = i % 5 === 0 || i % 5 === 1;

    p.active = true;
    p.gx = gx;
    p.gy = gy;
    p.ox = colFrac * 24;
    p.oy = -8 - rowFrac * 44;
    p.vx = colFrac * 18 + ((i % 3) - 1) * 5;
    p.vy = -(22 + (i % 5) * 9);
    p.swayPhase = i * 1.13;
    p.swayAmp = 5 + (i % 3) * 3;
    p.size = isEmber ? 2.4 + (i % 2) * 0.9 : 2.8 + (i % 3) * 0.8;
    p.color = color;
    p.isEmber = isEmber;
    p.ageMs = 0;
    p.lifetimeMs = 500 + (i % 5) * 65;
    p.alpha = isEmber ? 0.96 : 0.78;
  }
}

function triggerBeatAction(
  timeline: CombatAnimationTimeline,
  beat: CombatAnimBeat,
  nowMs: number,
  audioOut: CombatAudioCue[]
): void {
  if (beat.actionTriggered) return;
  beat.actionTriggered = true;

  const { event, cue, actorKind } = beat;
  const profile = cue.choreographyProfile;
  const dir = computeIsometricDirection(
    event.actorPosition,
    event.targetPosition
  );
  const angleRad = Math.atan2(dir.dy, dir.dx);

  if (event.kind === "summon" && event.summonedActor) {
    timeline.summons.push({
      id: timeline.nextId++,
      unitId: event.summonedActor.unitId,
      gx: event.summonedActor.position.x,
      gy: event.summonedActor.position.y,
      startedAtMs: nowMs,
      durationMs: SUMMON_MATERIALIZE_MS,
      progress: 0,
    });
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "spell_smear",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.summonedActor.position.x,
      toGy: event.summonedActor.position.y,
      angleRad,
      color: cue.telegraphColor,
      secondaryColor: cue.particleColor,
      radiusPx: 26,
      isHeavy: false,
      startedAtMs: nowMs,
      durationMs: Math.max(150, cue.actionMs + 45),
      progress: 0,
    });
    audioOut.push({
      kind: "summon",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
    });
    return;
  }

  if (profile === "crossbow" || cue.projectileStyle === "crossbow_bolt") {
    timeline.projectiles.push({
      id: timeline.nextId++,
      style: "crossbow_bolt",
      spriteKey: cue.projectileSpriteKey,
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      currentGx: event.actorPosition.x,
      currentGy: event.actorPosition.y,
      progress: 0,
      muzzleOffsetPx: 18,
      arcHeightPx: 3,
      angleRad,
      color: cue.particleColor,
      trailColor: cue.telegraphColor,
      startedAtMs: nowMs,
      durationMs: Math.max(60, cue.actionMs),
    });
    // Crisp bowstring snap puff right at crossbow muzzle offset
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "bowstring_puff",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: "#f8eed2",
      secondaryColor: cue.telegraphColor,
      radiusPx: 13,
      isHeavy: false,
      startedAtMs: nowMs,
      durationMs: 110,
      progress: 0,
    });
    audioOut.push({
      kind: "launch",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile: "crossbow",
    });
    return;
  }

  if (cue.projectileStyle) {
    const arcHeightPx = cue.projectileStyle === "blight_dart" ? 14 : 8;
    timeline.projectiles.push({
      id: timeline.nextId++,
      style: cue.projectileStyle,
      spriteKey: cue.projectileSpriteKey,
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      currentGx: event.actorPosition.x,
      currentGy: event.actorPosition.y,
      progress: 0,
      muzzleOffsetPx: 12,
      arcHeightPx,
      angleRad,
      color: cue.particleColor,
      trailColor: cue.telegraphColor,
      startedAtMs: nowMs,
      durationMs: Math.max(60, cue.actionMs),
    });
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "spell_smear",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: cue.telegraphColor,
      secondaryColor: cue.particleColor,
      radiusPx: 22,
      isHeavy: false,
      startedAtMs: nowMs,
      durationMs: Math.max(130, cue.actionMs),
      progress: 0,
    });
    audioOut.push({
      kind: "launch",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
    });
    return;
  }

  if (profile === "spell" || event.kind === "spell" || event.kind === "status") {
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "spell_smear",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: cue.telegraphColor,
      secondaryColor: cue.particleColor,
      radiusPx: 25,
      isHeavy: event.aoeRadius > 0,
      startedAtMs: nowMs,
      durationMs: Math.max(145, cue.actionMs + 45),
      progress: 0,
    });
    audioOut.push({
      kind: "cast",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile: "spell",
    });
    return;
  }

  if (profile === "thrust") {
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "thrust_streak",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: cue.particleColor,
      secondaryColor: cue.telegraphColor,
      radiusPx: 30,
      isHeavy: false,
      startedAtMs: nowMs,
      durationMs: Math.max(120, cue.actionMs + 40),
      progress: 0,
    });
  } else if (profile === "hammer") {
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "slam_arc",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: cue.particleColor,
      secondaryColor: cue.telegraphColor,
      radiusPx: 34,
      isHeavy: true,
      startedAtMs: nowMs,
      durationMs: Math.max(150, cue.actionMs + 55),
      progress: 0,
    });
  } else if (profile === "bite") {
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "bite_lunge",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: cue.particleColor,
      secondaryColor: cue.telegraphColor,
      radiusPx: 24,
      isHeavy: actorKind === "ironback_boar",
      startedAtMs: nowMs,
      durationMs: Math.max(125, cue.actionMs + 45),
      progress: 0,
    });
  } else {
    const isHeavySweep =
      actorKind === "arch_warden_malakor" ||
      actorKind === "player_iron_warden" ||
      actorKind === "faction_guard_rebel";
    timeline.sweeps.push({
      id: timeline.nextId++,
      style: "slash_arc",
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      toGx: event.targetPosition.x,
      toGy: event.targetPosition.y,
      angleRad,
      color: cue.particleColor,
      secondaryColor: cue.telegraphColor,
      radiusPx:
        actorKind === "arch_warden_malakor"
          ? 36
          : actorKind === "faction_guard_rebel"
            ? 32
            : isHeavySweep
              ? 30
              : 24,
      isHeavy: isHeavySweep,
      startedAtMs: nowMs,
      durationMs: Math.max(135, cue.actionMs + 50),
      progress: 0,
    });
  }
  audioOut.push({
    kind: "swing",
    vfx: event.vfx,
    actorKind,
    skillKey: event.skillKey,
    profile,
  });
}

function triggerBeatImpact(
  timeline: CombatAnimationTimeline,
  beat: CombatAnimBeat,
  nowMs: number,
  audioOut: CombatAudioCue[]
): void {
  if (beat.impactTriggered) return;
  beat.impactTriggered = true;

  const { event, cue, actorKind } = beat;
  const burstDuration =
    cue.impactStyle === "arcane_pulse" ||
    cue.impactStyle === "heal_shimmer" ||
    cue.impactStyle === "ward_shield" ||
    cue.impactStyle === "summon_ring"
      ? 460
      : cue.impactStyle === "boss_arcane_ash" ||
          cue.impactStyle === "boss_cleave" ||
          cue.impactStyle === "hammer_slam" ||
          cue.impactStyle === "ash_shockwave"
        ? 440
        : 320;

  if (event.kind === "summon" && event.summonedActor) {
    timeline.vfxBursts.push({
      id: timeline.nextId++,
      style: "summon_ring",
      spriteKey: cue.impactSpriteKey,
      accentSpriteKey: cue.accentSpriteKey,
      gx: event.summonedActor.position.x,
      gy: event.summonedActor.position.y,
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      aoeRadius: 0,
      color: cue.particleColor,
      secondaryColor: cue.particleSecondaryColor,
      startedAtMs: nowMs,
      durationMs: burstDuration,
      progress: 0,
    });
    spawnParticleBurst(
      timeline,
      event.summonedActor.position.x,
      event.summonedActor.position.y,
      cue.particleCount,
      cue.particleColor,
      cue.particleSecondaryColor,
      "summon_ring"
    );
    enqueueFloatingPopup(
      timeline,
      {
        kind: "status",
        text: "BOUND",
        gx: event.summonedActor.position.x,
        gy: event.summonedActor.position.y,
        color: "#6ee8e0",
        durationMs: 950,
      },
      nowMs
    );
    addCameraTrauma(timeline, cue.shakeTrauma);
    return;
  }

  // Primary VFX burst at target tile (always emitted for AoE/spells/heals, or on hit/swing)
  const anyHit = event.targets.some((t) => t.hit);
  const anyCrit = event.targets.some((t) => t.hit && t.critical);
  const anyHeal = event.targets.some((t) => t.heal > 0);
  const anyBuff = event.targets.some(
    (t) => t.damage === 0 && t.appliedStatuses.length > 0
  );
  const anyKilled = event.targets.some((t) => t.killed);

  if (anyHit || event.aoeRadius > 0 || event.kind === "spell" || event.kind === "status") {
    timeline.vfxBursts.push({
      id: timeline.nextId++,
      style: cue.impactStyle,
      spriteKey: cue.impactSpriteKey,
      accentSpriteKey: cue.accentSpriteKey,
      gx: event.targetPosition.x,
      gy: event.targetPosition.y,
      fromGx: event.actorPosition.x,
      fromGy: event.actorPosition.y,
      aoeRadius: event.aoeRadius,
      color: cue.particleColor,
      secondaryColor: cue.particleSecondaryColor,
      startedAtMs: nowMs,
      durationMs: burstDuration,
      progress: 0,
    });
    spawnParticleBurst(
      timeline,
      event.targetPosition.x,
      event.targetPosition.y,
      anyCrit ? Math.round(cue.particleCount * 1.4) : cue.particleCount,
      cue.particleColor,
      cue.particleSecondaryColor,
      cue.impactStyle
    );
  }

  const attackDir = computeIsometricDirection(
    event.actorPosition,
    event.targetPosition
  );

  for (let i = 0; i < event.targets.length; i++) {
    const target = event.targets[i];
    timeline.pendingHpByUnitId.set(target.targetId, target.hpAfter);

    if (event.kind === "status" || (target.damage === 0 && (target.heal > 0 || target.appliedStatuses.length > 0))) {
      if (event.vfx === "heal_shimmer") {
        enqueueFloatingPopup(
          timeline,
          {
            kind: "heal",
            text: target.heal > 0 ? `+${target.heal} HP` : "FULL",
            gx: target.targetPosition.x,
            gy: target.targetPosition.y,
            color: "#7dff9e",
            durationMs: 1200,
          },
          nowMs
        );
      }
      for (const status of target.appliedStatuses) {
        enqueueFloatingPopup(
          timeline,
          {
            kind: "status",
            text: status.toUpperCase(),
            gx: target.targetPosition.x,
            gy: target.targetPosition.y - 0.15,
            color: "#7fd6ff",
            durationMs: 1300,
          },
          nowMs
        );
      }
      continue;
    }

    if (!target.hit) {
      enqueueFloatingPopup(
        timeline,
        {
          kind: "miss",
          text: "MISS",
          gx: target.targetPosition.x,
          gy: target.targetPosition.y,
          color: "#c9c4b8",
          durationMs: 950,
        },
        nowMs
      );
      continue;
    }

    // Target hit-flash & directional knockback recoil
    const recoilStrength = target.critical ? 12 : 7;
    timeline.hitFlashes.push({
      id: timeline.nextId++,
      unitId: target.targetId,
      color: target.critical ? "#fff4cc" : "#ff665c",
      recoilDx: attackDir.dx * recoilStrength,
      recoilDy: attackDir.dy * recoilStrength,
      startedAtMs: nowMs,
      durationMs: target.critical ? HIT_FLASH_MS + 60 : HIT_FLASH_MS,
      progress: 0,
    });

    const isEnemyAttacker = event.actorFaction === "enemy";
    const dmgColor = target.critical
      ? "#ff9c4d"
      : isEnemyAttacker
        ? "#ff7878"
        : "#ffde7a";
    enqueueFloatingPopup(
      timeline,
      {
        kind: target.critical ? "crit" : "damage",
        text: target.critical ? `-${target.damage}!` : `-${target.damage}`,
        gx: target.targetPosition.x,
        gy: target.targetPosition.y,
        color: dmgColor,
        durationMs: target.critical ? 1280 : 1080,
      },
      nowMs
    );

    for (const status of target.appliedStatuses) {
      enqueueFloatingPopup(
        timeline,
        {
          kind: "status",
          text: status.toUpperCase(),
          gx: target.targetPosition.x,
          gy: target.targetPosition.y - 0.18,
          color: "#cf94ff",
          durationMs: 1350,
        },
        nowMs
      );
    }

    if (target.killed) {
      const targetIsPlayer = target.targetId === "player";
      const targetKind = inferFigureKind(target.targetName, {
        isPlayer: targetIsPlayer,
        playerClassId: beat.playerClassId,
      });
      const facing = beat.facingByUnitId[target.targetId] ?? "se";
      timeline.deathFades.push({
        id: timeline.nextId++,
        unitId: target.targetId,
        name: target.targetName,
        kind: targetKind,
        facing,
        gx: target.targetPosition.x,
        gy: target.targetPosition.y,
        staggerDirX: attackDir.dx,
        staggerDirY: attackDir.dy,
        startedAtMs: nowMs,
        durationMs: DEATH_FADE_MS,
        progress: 0,
        dissolveProgress: 0,
        alpha: 1,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
      });
      spawnAshDissolveParticles(
        timeline,
        target.targetPosition.x,
        target.targetPosition.y,
        18
      );
      if (!timeline.effectsReduced) {
        spawnParticleBurst(
          timeline,
          target.targetPosition.x,
          target.targetPosition.y,
          10,
          "#d8cfc4",
          "#ff8652",
          "dust_impact"
        );
      }
    }
  }

  // Hit-stop freeze frame (45-60ms on solid melee, crossbow arrival, or crit impact; skipped under Effects: Reduced)
  const heavyHit =
    cue.choreographyProfile === "hammer" ||
    event.targets.some((t) => t.hit && t.damage >= 14);
  if (anyHit) {
    const isMeleeImpact = event.kind === "melee" && !cue.projectileStyle;
    const isCrossbowImpact = cue.choreographyProfile === "crossbow";
    const hitStopMs = computeHitStopDurationMs({
      isMelee: isMeleeImpact,
      isCrit: anyCrit,
      isHeavy: heavyHit || anyKilled,
      isCrossbow: isCrossbowImpact,
      effectsReduced: timeline.effectsReduced,
    });
    if (hitStopMs > 0) {
      timeline.hitStopRemainingMs = Math.min(
        HIT_STOP_MAX_MS,
        Math.max(timeline.hitStopRemainingMs, hitStopMs)
      );
      timeline.hitStopTriggeredCount++;
    }
  }

  // Camera trauma scaled by archetype, crits, heavy hits, and boss strikes (dialed back under Effects: Reduced)
  const traumaScale = timeline.effectsReduced ? 0.25 : 1;
  if (anyHit) {
    const traumaBoost =
      (anyCrit ? 0.28 : 0) + (heavyHit ? 0.12 : 0) + (anyKilled ? 0.1 : 0);
    addCameraTrauma(timeline, (cue.shakeTrauma + traumaBoost) * traumaScale);
  } else if (cue.shakeTrauma > 0 && event.aoeRadius > 0) {
    addCameraTrauma(timeline, cue.shakeTrauma * 0.65 * traumaScale);
  }

  // Synchronized impact audio cues (strictly on projectile arrival for ranged/spell attacks)
  const profile = cue.choreographyProfile;
  const hitTargets = event.targets.filter((t) => t.hit);
  const targetIds = event.targets.map((t) => t.targetId);
  const glancingHit =
    hitTargets.length > 0 &&
    !anyCrit &&
    hitTargets.every((t) => t.damage <= 4);

  if (anyHeal) {
    audioOut.push({
      kind: "heal",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
      targetIds,
    });
  } else if (anyBuff) {
    audioOut.push({
      kind: "buff",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
      targetIds,
    });
  } else if (anyCrit) {
    audioOut.push({
      kind: "crit",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
      targetIds,
    });
  } else if (anyHit) {
    audioOut.push({
      kind: "impact",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
      targetIds,
      glancingHit,
    });
  } else if (event.targets.length > 0) {
    audioOut.push({
      kind: "miss",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
      targetIds,
    });
  }

  if (anyKilled) {
    audioOut.push({
      kind: "death",
      vfx: event.vfx,
      actorKind,
      skillKey: event.skillKey,
      profile,
      targetIds,
    });
  }
}

function updateInputLockState(
  timeline: CombatAnimationTimeline,
  nowMs: number
): void {
  const needsLock = timeline.beats.some(
    (b) =>
      b.lockInput &&
      (b.phase === "pending" ||
        b.phase === "windup" ||
        b.phase === "action" ||
        b.phase === "impact")
  );
  if (needsLock) {
    timeline.inputLocked = true;
    if (timeline.inputLockedSinceMs === null) {
      timeline.inputLockedSinceMs = nowMs;
    }
  } else {
    timeline.inputLocked = false;
    timeline.inputLockedSinceMs = null;
  }
}

function rebuildActorOverrides(
  timeline: CombatAnimationTimeline,
  nowMs: number
): void {
  timeline.actorOverrides.clear();

  const ensureMutable = (unitId: string): {
    pose: ActorAnimPose;
    offsetX: number;
    offsetY: number;
    scaleX: number;
    scaleY: number;
    alpha: number;
    hitFlashAlpha: number;
    hitFlashColor: string;
    telegraphAlpha: number;
    telegraphColor: string;
    summonProgress: number | null;
  } => {
    const existing = timeline.actorOverrides.get(unitId);
    if (existing) {
      return { ...existing };
    }
    return {
      pose: "idle",
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      hitFlashAlpha: 0,
      hitFlashColor: "#ff665c",
      telegraphAlpha: 0,
      telegraphColor: "#ffffff",
      summonProgress: null,
    };
  };

  // 1. Active beats (attacker windup / lunge / recoil / recover)
  for (let i = 0; i < timeline.beats.length; i++) {
    const beat = timeline.beats[i];
    if (beat.phase === "pending" || beat.phase === "done") continue;

    const { cue, event, actorKind } = beat;
    const elapsed = Math.max(0, nowMs - beat.startedAtMs);
    const dir = computeIsometricDirection(
      event.actorPosition,
      event.targetPosition
    );
    const state = ensureMutable(event.actorId);
    state.pose = resolveCombatActorPose(actorKind, event.kind, beat.phase);

    if (beat.phase === "windup") {
      const t = easeInOutQuad(elapsed / Math.max(1, cue.windupMs));
      state.offsetX += -dir.dx * cue.pullbackPx * t;
      state.offsetY += -dir.dy * cue.pullbackPx * t + cue.windupLiftPx * t;
      if (cue.windupLiftPx > 0) {
        // Crouch squash (e.g., Clay Hound, Ironback Boar, Iron Warden brace)
        state.scaleY = 1 - 0.08 * t;
        state.scaleX = 1 + 0.06 * t;
      } else if (cue.windupLiftPx < 0) {
        // Channel / raise stretch (e.g., Ash Golem, Malakor, Lantern Wisp)
        state.scaleY = 1 + 0.06 * t;
        state.scaleX = 1 - 0.03 * t;
      }
      if (cue.telegraphGlow) {
        state.telegraphAlpha = Math.sin(t * Math.PI) * 0.72 + 0.18 * t;
        state.telegraphColor = cue.telegraphColor;
      }
    } else if (beat.phase === "action") {
      const actionElapsed = elapsed - cue.windupMs;
      const rawT = clamp01(actionElapsed / Math.max(1, cue.actionMs));
      const t = easeOutCubic(rawT);
      if (cue.choreographyProfile === "crossbow") {
        // Crisp backward shoulder recoil snapping right at shot release, then settling
        const recoilKick = Math.sin(Math.min(1, rawT * 2.2) * Math.PI * 0.65);
        state.offsetX += dir.dx * cue.lungePx * recoilKick;
        state.offsetY += dir.dy * cue.lungePx * recoilKick;
        state.scaleX = 1 - recoilKick * 0.04;
        state.scaleY = 1 + recoilKick * 0.03;
      } else {
        const startX = -dir.dx * cue.pullbackPx;
        const startY = -dir.dy * cue.pullbackPx + cue.windupLiftPx;
        const endX = dir.dx * cue.lungePx;
        const endY = dir.dy * cue.lungePx + cue.lungeLiftPx;
        state.offsetX += startX + (endX - startX) * t;
        state.offsetY += startY + (endY - startY) * t;
        if (cue.choreographyProfile === "thrust") {
          const stretch = Math.sin(t * Math.PI) * 0.05;
          state.scaleX = 1 + stretch;
          state.scaleY = 1 - stretch * 0.35;
        } else if (cue.choreographyProfile === "hammer") {
          const smash = Math.pow(rawT, 2);
          state.scaleY = 1 + (1 - smash) * 0.06 - smash * 0.08;
          state.scaleX = 1 - (1 - smash) * 0.03 + smash * 0.06;
        } else if (cue.lungePx > 0) {
          const stretch = Math.sin(t * Math.PI) * 0.07;
          state.scaleX = 1 + stretch;
          state.scaleY = 1 - stretch * 0.5;
        }
      }
      if (cue.telegraphGlow) {
        state.telegraphAlpha = (1 - t) * 0.45;
        state.telegraphColor = cue.telegraphColor;
      }
    } else if (beat.phase === "impact") {
      state.offsetX += dir.dx * cue.lungePx;
      state.offsetY += dir.dy * cue.lungePx + cue.lungeLiftPx;
    } else if (beat.phase === "recover") {
      const recStart = cue.windupMs + cue.actionMs + cue.impactMs;
      const t = easeOutCubic((elapsed - recStart) / Math.max(1, cue.recoverMs));
      const rem = 1 - t;
      state.offsetX += dir.dx * cue.lungePx * rem;
      state.offsetY += (dir.dy * cue.lungePx + cue.lungeLiftPx) * rem;
    }

    timeline.actorOverrides.set(event.actorId, state);
  }

  // 2. Hit flashes & target knockback recoil (crisp white silhouette flash peak during initial impact/hit-stop)
  const hitStopFrozen = isHitStopActive(timeline);
  for (let i = 0; i < timeline.hitFlashes.length; i++) {
    const hf = timeline.hitFlashes[i];
    const state = ensureMutable(hf.unitId);
    const recoilCurve = hitStopFrozen
      ? 0.92
      : Math.sin(hf.progress * Math.PI);
    state.offsetX += hf.recoilDx * recoilCurve;
    state.offsetY += hf.recoilDy * recoilCurve;
    const isWhitePeak = hitStopFrozen || hf.progress < 0.42;
    const flashAlpha = isWhitePeak
      ? 0.96
      : Math.max(0, (1 - hf.progress) * 0.85);
    if (flashAlpha > state.hitFlashAlpha) {
      state.hitFlashAlpha = flashAlpha;
      state.hitFlashColor = isWhitePeak ? "#ffffff" : hf.color;
    }
    if (state.pose === "idle" && hf.progress < 0.65) {
      state.pose = "hit";
    }
    timeline.actorOverrides.set(hf.unitId, state);
  }

  // 3. Construct summon materialization fade-in & stretch settle
  for (let i = 0; i < timeline.summons.length; i++) {
    const s = timeline.summons[i];
    const state = ensureMutable(s.unitId);
    const eased = easeOutCubic(s.progress);
    state.alpha *= 0.15 + eased * 0.85;
    state.scaleX *= 0.72 + eased * 0.28;
    state.scaleY *= 1.24 - eased * 0.24;
    state.offsetY -= (1 - eased) * 10;
    state.summonProgress = s.progress;
    timeline.actorOverrides.set(s.unitId, state);
  }
}

/**
 * Advances all combat beats, projectiles, VFX bursts, particles, hit-flashes,
 * summons, death fades, floating popups, camera shake decay, and watchdog checks.
 * Returns any audio cues triggered on this step.
 */
export function advanceCombatAnimations(
  timeline: CombatAnimationTimeline,
  nowMs: number,
  dtMs: number
): CombatAudioCue[] {
  const safeDtMs = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) : 0;
  const audioCues: CombatAudioCue[] = [];

  // Advance clamped hit-stop freeze countdown (45-60ms solid impact freeze)
  const hitStopWasActive = timeline.hitStopRemainingMs > 0.01;
  if (hitStopWasActive && safeDtMs > 0) {
    timeline.hitStopRemainingMs = Math.max(
      0,
      timeline.hitStopRemainingMs - safeDtMs
    );
  }
  const particleDtMs = hitStopWasActive ? safeDtMs * 0.15 : safeDtMs;
  const dtSec = particleDtMs / 1000;

  // Hard watchdog fail-safe: input lock can NEVER deadlock combat
  if (
    timeline.inputLocked &&
    timeline.inputLockedSinceMs !== null &&
    nowMs - timeline.inputLockedSinceMs >= timeline.maxInputLockMs
  ) {
    timeline.watchdogTrippedCount++;
    audioCues.push(...flushCombatAnimations(timeline, nowMs));
  }

  // 1. Advance queued/active beats
  startNextEligibleBeat(timeline, nowMs);
  for (let i = 0; i < timeline.beats.length; i++) {
    const beat = timeline.beats[i];
    if (beat.phase === "pending" || beat.phase === "done") continue;

    const { cue } = beat;
    const elapsed = Math.max(0, nowMs - beat.startedAtMs);
    const actionEnd = cue.windupMs + cue.actionMs;
    const impactEnd = actionEnd + cue.impactMs;
    const totalEnd = impactEnd + cue.recoverMs;

    if (elapsed >= cue.windupMs && !beat.actionTriggered) {
      triggerBeatAction(timeline, beat, nowMs, audioCues);
    }
    if (elapsed >= actionEnd && !beat.impactTriggered) {
      triggerBeatImpact(timeline, beat, nowMs, audioCues);
    }

    if (elapsed < cue.windupMs) {
      beat.phase = "windup";
    } else if (elapsed < actionEnd) {
      beat.phase = "action";
    } else if (elapsed < impactEnd) {
      beat.phase = "impact";
    } else if (elapsed < totalEnd) {
      beat.phase = "recover";
    } else {
      beat.phase = "done";
    }
  }

  // Overlap tail recovery: once active beat enters "recover" or finishes, start next beat immediately!
  startNextEligibleBeat(timeline, nowMs);

  // Prune completed beats
  let writeBeat = 0;
  for (let i = 0; i < timeline.beats.length; i++) {
    if (timeline.beats[i].phase !== "done") {
      if (writeBeat !== i) timeline.beats[writeBeat] = timeline.beats[i];
      writeBeat++;
    }
  }
  timeline.beats.length = writeBeat;

  if (timeline.beats.length === 0) {
    timeline.pendingHpByUnitId.clear();
  }

  // 2. Advance projectiles
  let writeProj = 0;
  for (let i = 0; i < timeline.projectiles.length; i++) {
    const p = timeline.projectiles[i];
    const progress = (nowMs - p.startedAtMs) / Math.max(1, p.durationMs);
    if (progress <= 1) {
      const c = clamp01(progress);
      timeline.projectiles[writeProj++] = {
        ...p,
        progress: c,
        currentGx: p.fromGx + (p.toGx - p.fromGx) * c,
        currentGy: p.fromGy + (p.toGy - p.fromGy) * c,
      };
    }
  }
  timeline.projectiles.length = writeProj;

  // 3. Advance VFX bursts
  let writeBurst = 0;
  for (let i = 0; i < timeline.vfxBursts.length; i++) {
    const b = timeline.vfxBursts[i];
    const progress = (nowMs - b.startedAtMs) / Math.max(1, b.durationMs);
    if (progress <= 1) {
      timeline.vfxBursts[writeBurst++] = {
        ...b,
        progress: clamp01(progress),
      };
    }
  }
  timeline.vfxBursts.length = writeBurst;

  // 3.5. Advance directional slash-arc and spell-smear sweeps
  let writeSweep = 0;
  for (let i = 0; i < timeline.sweeps.length; i++) {
    const sw = timeline.sweeps[i];
    const progress = (nowMs - sw.startedAtMs) / Math.max(1, sw.durationMs);
    if (progress <= 1) {
      timeline.sweeps[writeSweep++] = {
        ...sw,
        progress: clamp01(progress),
      };
    }
  }
  timeline.sweeps.length = writeSweep;

  // 4. Advance procedural particles
  let writePart = 0;
  for (let i = 0; i < timeline.particles.length; i++) {
    const p = timeline.particles[i];
    const nextAge = p.ageMs + particleDtMs;
    if (nextAge < p.lifetimeMs) {
      const t = nextAge / Math.max(1, p.lifetimeMs);
      const nextVy = p.vy + p.gravity * dtSec;
      timeline.particles[writePart++] = {
        ...p,
        ox: p.ox + p.vx * dtSec,
        oy: p.oy + nextVy * dtSec,
        vy: nextVy,
        ageMs: nextAge,
        alpha: Math.max(0, 1 - t * t),
      };
    }
  }
  timeline.particles.length = writePart;

  // 4.5. Advance pooled rising ash/ember death dissolve particles in place
  for (let i = 0; i < timeline.ashParticles.length; i++) {
    const ap = timeline.ashParticles[i];
    if (!ap.active) continue;
    if (timeline.effectsReduced) {
      ap.active = false;
      ap.alpha = 0;
      continue;
    }
    ap.ageMs += particleDtMs;
    if (ap.ageMs >= ap.lifetimeMs) {
      ap.active = false;
      ap.alpha = 0;
      continue;
    }
    const t = ap.ageMs / Math.max(1, ap.lifetimeMs);
    const sway = Math.sin(t * Math.PI * 3 + ap.swayPhase) * ap.swayAmp;
    ap.ox += (ap.vx + sway) * dtSec;
    ap.oy += ap.vy * dtSec;
    ap.vy *= Math.max(0.2, 1 - dtSec * 0.65);
    ap.alpha = (ap.isEmber ? 0.96 : 0.78) * Math.max(0, 1 - t * t);
  }

  // 5. Advance hit-flashes
  let writeFlash = 0;
  for (let i = 0; i < timeline.hitFlashes.length; i++) {
    const hf = timeline.hitFlashes[i];
    const progress = (nowMs - hf.startedAtMs) / Math.max(1, hf.durationMs);
    if (progress <= 1) {
      timeline.hitFlashes[writeFlash++] = {
        ...hf,
        progress: clamp01(progress),
      };
    }
  }
  timeline.hitFlashes.length = writeFlash;

  // 6. Advance summon materializations
  let writeSummon = 0;
  for (let i = 0; i < timeline.summons.length; i++) {
    const s = timeline.summons[i];
    const progress = (nowMs - s.startedAtMs) / Math.max(1, s.durationMs);
    if (progress <= 1) {
      timeline.summons[writeSummon++] = {
        ...s,
        progress: clamp01(progress),
      };
    }
  }
  timeline.summons.length = writeSummon;

  // 7. Advance death stagger -> ash-dissolve collapses/fades
  let writeDeath = 0;
  for (let i = 0; i < timeline.deathFades.length; i++) {
    const d = timeline.deathFades[i];
    const progress = (nowMs - d.startedAtMs) / Math.max(1, d.durationMs);
    if (progress <= 1) {
      const c = clamp01(progress);
      if (timeline.effectsReduced) {
        // Simple crisp fade fallback under Effects: Reduced
        const eased = easeOutCubic(c);
        timeline.deathFades[writeDeath++] = {
          ...d,
          progress: c,
          dissolveProgress: c,
          alpha: Math.max(0, 1 - c),
          offsetX: 0,
          offsetY: eased * 10,
          scaleX: 1,
          scaleY: Math.max(0.65, 1 - eased * 0.35),
        };
      } else {
        // Brief stagger recoil (0..0.22) followed by ash-dissolve collapse (0.22..1.0)
        const staggerEnd = 0.22;
        const dissolve = c <= staggerEnd ? 0 : (c - staggerEnd) / (1 - staggerEnd);
        const easedDissolve = easeOutCubic(dissolve);
        const staggerPulse =
          c < staggerEnd ? Math.sin((c / staggerEnd) * Math.PI) : 0;
        const jitter = c < staggerEnd ? Math.sin(c * 90) * 1.8 : 0;
        timeline.deathFades[writeDeath++] = {
          ...d,
          progress: c,
          dissolveProgress: dissolve,
          alpha:
            c <= staggerEnd
              ? 1
              : Math.max(0, 1 - dissolve * dissolve),
          offsetX: d.staggerDirX * staggerPulse * 8 + jitter,
          offsetY: d.staggerDirY * staggerPulse * 4 + easedDissolve * 12,
          scaleX: 1 + easedDissolve * 0.14,
          scaleY: Math.max(0.45, 1 - easedDissolve * 0.44),
        };
      }
    }
  }
  timeline.deathFades.length = writeDeath;

  // 8. Advance floating popups
  let writePopup = 0;
  for (let i = 0; i < timeline.popups.length; i++) {
    const ft = timeline.popups[i];
    const age = nowMs - ft.startedAtMs;
    if (age >= 0 && age <= ft.durationMs) {
      const t = clamp01(age / Math.max(1, ft.durationMs));
      const baseScale = ft.kind === "crit" ? 1.18 : 1.0;
      const popScale =
        t < 0.14
          ? (0.82 + (t / 0.14) * 0.38) * baseScale
          : t < 0.28
            ? (1.2 - ((t - 0.14) / 0.14) * 0.2) * baseScale
            : baseScale;
      const alpha = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
      const risePx = easeOutCubic(t) * (ft.kind === "crit" ? 40 : 34);
      timeline.popups[writePopup++] = {
        ...ft,
        progress: t,
        risePx,
        alpha,
        scale: popScale,
      };
    }
  }
  timeline.popups.length = writePopup;

  // 9. Decay camera shake trauma (quadratic intensity -> smooth crisp micro-shake)
  const shake = timeline.cameraShake;
  if (shake.trauma > 0) {
    const nextTrauma = Math.max(0, shake.trauma - shake.decayPerSec * dtSec);
    const nextPhase = shake.phase + dtSec * 48;
    const intensity = nextTrauma * nextTrauma * shake.maxOffsetPx;
    timeline.cameraShake = {
      ...shake,
      trauma: nextTrauma,
      phase: nextPhase,
      offsetX:
        nextTrauma > 0.001
          ? Math.sin(nextPhase * 1.13) * intensity
          : 0,
      offsetY:
        nextTrauma > 0.001
          ? Math.cos(nextPhase * 1.47) * intensity * 0.72
          : 0,
    };
  } else if (shake.offsetX !== 0 || shake.offsetY !== 0) {
    timeline.cameraShake = {
      ...shake,
      offsetX: 0,
      offsetY: 0,
    };
  }

  // 10. Rebuild per-actor overrides & input lock
  rebuildActorOverrides(timeline, nowMs);
  updateInputLockState(timeline, nowMs);

  return audioCues;
}

/**
 * Immediately resolves any pending/un-impacted beats so damage popups and
 * target HP sync cleanly, unlocks input, and clears active beat queues.
 */
export function flushCombatAnimations(
  timeline: CombatAnimationTimeline,
  nowMs: number
): CombatAudioCue[] {
  const audioCues: CombatAudioCue[] = [];
  for (let i = 0; i < timeline.beats.length; i++) {
    const beat = timeline.beats[i];
    if (!beat.impactTriggered) {
      triggerBeatImpact(timeline, beat, nowMs, audioCues);
    }
    beat.phase = "done";
  }
  timeline.beats.length = 0;
  timeline.projectiles.length = 0;
  timeline.sweeps.length = 0;
  timeline.hitStopRemainingMs = 0;
  timeline.pendingHpByUnitId.clear();
  timeline.inputLocked = false;
  timeline.inputLockedSinceMs = null;
  rebuildActorOverrides(timeline, nowMs);
  return audioCues;
}

/**
 * Hard-clears all animations, particles, popups, death fades, summons, shake,
 * and input lock (called on zone travel, save/load, combat exit, or reset).
 */
export function clearCombatAnimations(timeline: CombatAnimationTimeline): void {
  timeline.beats.length = 0;
  timeline.projectiles.length = 0;
  timeline.vfxBursts.length = 0;
  timeline.sweeps.length = 0;
  timeline.particles.length = 0;
  for (let i = 0; i < timeline.ashParticles.length; i++) {
    timeline.ashParticles[i].active = false;
    timeline.ashParticles[i].alpha = 0;
  }
  timeline.ashParticleCursor = 0;
  timeline.popups.length = 0;
  timeline.hitFlashes.length = 0;
  timeline.summons.length = 0;
  timeline.deathFades.length = 0;
  timeline.actorOverrides.clear();
  timeline.pendingHpByUnitId.clear();
  timeline.hitStopRemainingMs = 0;
  timeline.inputLocked = false;
  timeline.inputLockedSinceMs = null;
  timeline.cameraShake = {
    ...timeline.cameraShake,
    trauma: 0,
    phase: 0,
    offsetX: 0,
    offsetY: 0,
  };
}
