import rawAnimationRegistry from "../../data/animations.json";
import type { SurfaceType } from "../core/session";
import type { SkillVfx } from "../core/skills";

export const ASSETS_BASE_PATH = "./assets";
export const MANIFEST_PATH = "./assets/manifest.json";
export const FIRE_BURST_VFX_KEY = "vfx/vfx_fire_burst.png";

export interface AssetManifestEntry {
  readonly width: number;
  readonly height: number;
}

export type AssetManifest = Readonly<Record<string, AssetManifestEntry>>;

export interface WallNeighbors {
  readonly n: boolean; // (x, y - 1) -> screen NE (up-right)
  readonly s: boolean; // (x, y + 1) -> screen SW (down-left)
  readonly w: boolean; // (x - 1, y) -> screen NW (up-left)
  readonly e: boolean; // (x + 1, y) -> screen SE (down-right)
  readonly seFloor?: boolean; // (x + 1, y + 1) is open floor (concave corner check)
}

export interface WallDrawSpec {
  readonly key: string;
  readonly flipX: boolean;
}

export const FLOOR_TILE_KEYS = {
  cobblestone: "tiles/floor_cobble.png",
  flagstone: "tiles/floor_flagstone.png",
  ash: "tiles/floor_ash.png",
  water: "tiles/floor_water.png",
  doorway: "tiles/floor_doorway.png",
  grass: "tiles/grass.png",
  dirt_road: "tiles/dirt_road.png",
} as const;

export const WALL_TILE_KEYS = {
  straight: "tiles/wall_straight.png",
  cornerOuter: "tiles/wall_corner_outer.png",
  cornerInner: "tiles/wall_corner_inner.png",
  cross: "tiles/wall_cross.png",
  timberWall: "tiles/timber_wall.png",
  ruinedWall: "tiles/ruined_wall.png",
} as const;

export const OUTDOOR_TERRAIN_TILE_KEYS = {
  grass: "tiles/grass.png",
  dirt_road: "tiles/dirt_road.png",
  timber_wall: "tiles/timber_wall.png",
  ruined_wall: "tiles/ruined_wall.png",
} as const;

export const OUTDOOR_TREE_PROP_KEYS = {
  ash_tree: "props/ash_tree.png",
  pine_tree: "props/pine_tree.png",
  oak_tree: "props/oak_tree.png",
  cinder_snag: "props/cinder_snag.png",
} as const;

export type OutdoorTreeVariant = keyof typeof OUTDOOR_TREE_PROP_KEYS;

export const BIOME_TREE_POOLS: Readonly<Record<string, readonly OutdoorTreeVariant[]>> = {
  ashfall_outpost: ["oak_tree", "pine_tree", "ash_tree", "oak_tree", "pine_tree"],
  ashen_causeway: ["oak_tree", "pine_tree", "ash_tree", "oak_tree", "pine_tree"],
  ash_gate_camp: ["ash_tree", "pine_tree", "cinder_snag", "ash_tree", "pine_tree"],
  cinderwood_ruins: ["cinder_snag", "ash_tree", "cinder_snag", "ash_tree", "cinder_snag"],
};

const DEFAULT_OUTDOOR_TREE_POOL: readonly OutdoorTreeVariant[] = [
  "ash_tree",
  "pine_tree",
  "oak_tree",
  "cinder_snag",
];

function hashZoneTile(zoneId: string, x: number, y: number, salt: number): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < zoneId.length; i++) {
    h ^= zoneId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= Math.imul(x | 0, 374761393) >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  h ^= Math.imul(y | 0, 668265263) >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Deterministically selects an outdoor tree species for a given `(zoneId, x, y)`
 * coordinate using biome-weighted pools so outdoor maps exhibit natural canopy
 * variety without requiring `.tmj` re-authoring.
 */
export function resolveOutdoorTreeVariant(
  zoneId: string,
  x: number,
  y: number
): OutdoorTreeVariant {
  const pool = BIOME_TREE_POOLS[zoneId] ?? DEFAULT_OUTDOOR_TREE_POOL;
  return pool[hashZoneTile(zoneId, x, y, 0x51a7) % pool.length];
}

export function getOutdoorTreeAssetKey(
  zoneId: string,
  x: number,
  y: number
): string {
  return OUTDOOR_TREE_PROP_KEYS[resolveOutdoorTreeVariant(zoneId, x, y)];
}

export function shouldFlipOutdoorTree(
  zoneId: string,
  x: number,
  y: number
): boolean {
  return (hashZoneTile(zoneId, x, y, 0x9e37) & 1) === 1;
}

export const PROP_TILE_KEYS = {
  pillar: "tiles/prop_pillar.png",
  brazier: "tiles/prop_brazier.png",
  vialGlowing: "tiles/prop_vial_glowing.png",
  vialDrained: "tiles/prop_vial_drained.png",
  exitArchway: "tiles/prop_exit_archway.png",
} as const;

export const BOSS_SPRITE_KEYS = {
  varek: "sprites/gate_captain_varek.png",
  ashGolem: "sprites/ash_golem.png",
  archWardenMalakor: "sprites/arch_warden_malakor.png",
} as const;

export const ELDER_NPC_SPRITE_KEY = "sprites/magister_veylan.png";

export const NPC_SPRITE_KEYS = {
  blacksmith: "npcs/blacksmith.png",
  merchant: "npcs/merchant.png",
  trainer: "npcs/trainer.png",
  guard: "npcs/guard.png",
  envoy: "npcs/envoy.png",
  artisan: "npcs/artisan.png",
  alchemist: "npcs/alchemist.png",
  guard_captain: "npcs/guard_captain.png",
  townsfolk: "npcs/townsfolk.png",
  townsfolk_2: "npcs/townsfolk_2.png",
} as const;

export type NpcSpriteKey = keyof typeof NPC_SPRITE_KEYS;

export function isKnownNpcSpriteId(spriteId: string): spriteId is NpcSpriteKey {
  return Object.hasOwn(NPC_SPRITE_KEYS, spriteId);
}

export const TOWN_PROP_KEYS = {
  forge: "props/forge.png",
  market_stall: "props/market_stall.png",
  bonfire: "props/bonfire.png",
  ash_tree: "props/ash_tree.png",
  boulder: "props/boulder.png",
  supply_crates: "props/supply_crates.png",
  town_gate: "props/town_gate.png",
} as const;

export type TownPropKey = keyof typeof TOWN_PROP_KEYS;

export const CREATURE_SPRITE_KEYS = {
  obsidian_sentinel: "creatures/obsidian_sentinel.png",
  cinder_weaver: "creatures/cinder_weaver.png",
  ash_stalker: "creatures/ash_stalker.png",
  outlands_raider: "creatures/outlands_raider.png",
  bile_crawler: "creatures/bile_crawler.png",
} as const;

export type CreatureSpriteKey = keyof typeof CREATURE_SPRITE_KEYS;

export const FACTION_GUARD_SPRITE_KEYS = {
  faction_guard_order: "sprites/faction_guard_order.png",
  faction_guard_frontier: "sprites/faction_guard_frontier.png",
  faction_guard_rebel: "sprites/faction_guard_rebel.png",
} as const;

export type FactionGuardSpriteKey = keyof typeof FACTION_GUARD_SPRITE_KEYS;

export const FACTION_CONSTRUCT_SPRITE_KEYS = {
  forge_warden_automaton: "creatures/forge_warden_automaton.png",
  hearth_ward_mastiff: "creatures/hearth_ward_mastiff.png",
  pyre_reaver: "creatures/pyre_reaver.png",
} as const;

export type FactionConstructSpriteKey = keyof typeof FACTION_CONSTRUCT_SPRITE_KEYS;

export const FACTION_BANNER_PROP_KEYS = {
  faction_banner_order: "props/faction_banner_order.png",
  faction_banner_frontier: "props/faction_banner_frontier.png",
  faction_banner_rebel: "props/faction_banner_rebel.png",
} as const;

export type FactionBannerPropKey = keyof typeof FACTION_BANNER_PROP_KEYS;

export const ACTOR_ATTACK_SPRITE_KEYS = {
  iron_warden: "sprites/guard_iron_warden_attack.png",
  vigil_arbalest: "sprites/guard_vigil_arbalest_attack.png",
  outlands_raider: "sprites/outlands_raider_attack.png",
  gate_captain_varek: "sprites/gate_captain_varek_attack.png",
  arch_warden_malakor: "sprites/arch_warden_malakor_attack.png",
  clay_hound: "sprites/clay_hound_attack.png",
  lantern_wisp: "sprites/lantern_wisp_attack.png",
  ironback_boar: "sprites/ironback_boar_attack.png",
  ash_golem: "sprites/ash_golem_attack.png",
  obsidian_sentinel: "sprites/obsidian_sentinel_attack.png",
  cinder_weaver: "sprites/cinder_weaver_attack.png",
  ash_stalker: "sprites/ash_stalker_attack.png",
  bile_crawler: "sprites/bile_crawler_attack.png",
  town_guard: "sprites/town_guard_attack.png",
  faction_guard_order: "sprites/faction_guard_order_attack.png",
  faction_guard_frontier: "sprites/faction_guard_frontier_attack.png",
  faction_guard_rebel: "sprites/faction_guard_rebel_attack.png",
  forge_warden_automaton: "creatures/forge_warden_automaton_attack.png",
  hearth_ward_mastiff: "creatures/hearth_ward_mastiff_attack.png",
  pyre_reaver: "creatures/pyre_reaver_attack.png",
} as const;

export type ActorAttackSpriteKey = keyof typeof ACTOR_ATTACK_SPRITE_KEYS;

export const FACTION_ATTACK_SPRITE_KEYS = {
  faction_guard_order: ACTOR_ATTACK_SPRITE_KEYS.faction_guard_order,
  faction_guard_frontier: ACTOR_ATTACK_SPRITE_KEYS.faction_guard_frontier,
  faction_guard_rebel: ACTOR_ATTACK_SPRITE_KEYS.faction_guard_rebel,
  forge_warden_automaton: ACTOR_ATTACK_SPRITE_KEYS.forge_warden_automaton,
  hearth_ward_mastiff: ACTOR_ATTACK_SPRITE_KEYS.hearth_ward_mastiff,
  pyre_reaver: ACTOR_ATTACK_SPRITE_KEYS.pyre_reaver,
} as const;

export const FACTION_ASSET_KEYS: readonly string[] = [
  ...Object.values(FACTION_GUARD_SPRITE_KEYS),
  ...Object.values(FACTION_CONSTRUCT_SPRITE_KEYS),
  ...Object.values(FACTION_BANNER_PROP_KEYS),
  ...Object.values(FACTION_ATTACK_SPRITE_KEYS),
];

export function getFactionBannerAssetKey(factionId: string): string {
  if (factionId === "iron_covenant") return FACTION_BANNER_PROP_KEYS.faction_banner_order;
  if (factionId === "free_artificers") return FACTION_BANNER_PROP_KEYS.faction_banner_frontier;
  if (factionId === "ashbound") return FACTION_BANNER_PROP_KEYS.faction_banner_rebel;
  return FACTION_BANNER_PROP_KEYS.faction_banner_order;
}

export function getActorAttackSpriteKey(actor: ActorAttackSpriteKey): string {
  return ACTOR_ATTACK_SPRITE_KEYS[actor];
}

export const ART_OVERHAUL_ASSET_KEYS: readonly string[] = [
  ...Object.values(NPC_SPRITE_KEYS),
  ...Object.values(TOWN_PROP_KEYS),
  ...Object.values(CREATURE_SPRITE_KEYS),
];

const SKILL_ICON_KEYS: Readonly<Record<string, string>> = {
  melee_strike: "icons/icon_melee_strike.png",
  cinder_bolt: "icons/icon_cinder_bolt.png",
  mend_construct: "icons/icon_mend_construct.png",
  shatter_hex: "icons/icon_shatter_hex.png",
  war_ward: "icons/icon_war_ward.png",
  blight_dart: "icons/icon_blight_dart.png",
  vanguard_lunge: "icons/icon_melee_strike.png",
};

const VFX_ASSET_KEYS: Readonly<Record<SkillVfx, string | null>> = {
  melee: null,
  ember_bolt: "vfx/vfx_cinder_bolt.png",
  heal_shimmer: "vfx/vfx_mend_construct.png",
  arcane_pulse: "vfx/vfx_shatter_hex.png",
  ward_shield: "vfx/vfx_war_ward.png",
  blight_dart: "vfx/vfx_blight_dart.png",
};

const WALL_STRAIGHT_NS: readonly WallDrawSpec[] = [
  { key: WALL_TILE_KEYS.straight, flipX: false },
];
const WALL_STRAIGHT_WE: readonly WallDrawSpec[] = [
  { key: WALL_TILE_KEYS.straight, flipX: true },
];
const WALL_CORNER_OUTER: readonly WallDrawSpec[] = [
  { key: WALL_TILE_KEYS.cornerOuter, flipX: false },
];
const WALL_CORNER_INNER: readonly WallDrawSpec[] = [
  { key: WALL_TILE_KEYS.cornerInner, flipX: false },
];
const WALL_CROSS: readonly WallDrawSpec[] = [
  { key: WALL_TILE_KEYS.cross, flipX: false },
];
const WALL_DUAL_STRAIGHT: readonly WallDrawSpec[] = [
  { key: WALL_TILE_KEYS.straight, flipX: false },
  { key: WALL_TILE_KEYS.straight, flipX: true },
];

export function getAssetPath(key: string): string {
  const normalized = key.replace(/^\/+/, "").replace(/^\.\//, "");
  return `${ASSETS_BASE_PATH}/${normalized}`;
}

export const OPTIONAL_FLOOR_TILE_KEYS: Readonly<Record<string, string>> = {
  grass: OUTDOOR_TERRAIN_TILE_KEYS.grass,
  dirt_road: OUTDOOR_TERRAIN_TILE_KEYS.dirt_road,
};

export const OPTIONAL_PROP_TILE_KEYS: Readonly<Record<string, string>> = {
  ruined_wall: OUTDOOR_TERRAIN_TILE_KEYS.ruined_wall,
  timber_wall: OUTDOOR_TERRAIN_TILE_KEYS.timber_wall,
  forge: TOWN_PROP_KEYS.forge,
  market_stall: TOWN_PROP_KEYS.market_stall,
  bonfire: TOWN_PROP_KEYS.bonfire,
  ash_tree: TOWN_PROP_KEYS.ash_tree,
  pine_tree: OUTDOOR_TREE_PROP_KEYS.pine_tree,
  oak_tree: OUTDOOR_TREE_PROP_KEYS.oak_tree,
  cinder_snag: OUTDOOR_TREE_PROP_KEYS.cinder_snag,
  boulder: TOWN_PROP_KEYS.boulder,
  supply_crates: TOWN_PROP_KEYS.supply_crates,
  town_gate: TOWN_PROP_KEYS.town_gate,
  faction_banner_order: FACTION_BANNER_PROP_KEYS.faction_banner_order,
  faction_banner_frontier: FACTION_BANNER_PROP_KEYS.faction_banner_frontier,
  faction_banner_rebel: FACTION_BANNER_PROP_KEYS.faction_banner_rebel,
};

const FLOOR_ASSET_KEY_SET: ReadonlySet<string> = new Set([
  ...Object.values(FLOOR_TILE_KEYS),
  ...Object.values(OPTIONAL_FLOOR_TILE_KEYS),
]);

export function isFloorTileAssetKey(key: string): boolean {
  return key.startsWith("tiles/floor_") || FLOOR_ASSET_KEY_SET.has(key);
}

export function getTownPropAssetKey(propType: TownPropKey): string {
  return TOWN_PROP_KEYS[propType];
}

export function getCreatureSpriteKey(creature: CreatureSpriteKey): string {
  return CREATURE_SPRITE_KEYS[creature];
}

export function getFloorTileKey(
  surface: SurfaceType,
  isDoorway: boolean
): string {
  if (isDoorway) return FLOOR_TILE_KEYS.doorway;
  if (Object.hasOwn(FLOOR_TILE_KEYS, surface)) {
    return FLOOR_TILE_KEYS[surface as keyof typeof FLOOR_TILE_KEYS];
  }
  return OPTIONAL_FLOOR_TILE_KEYS[surface] ?? FLOOR_TILE_KEYS.cobblestone;
}

export function getPropAssetKey(
  propType: "pillar" | "brazier" | "vial_pedestal" | "exit_archway",
  drained = false
): string {
  if (propType === "pillar") return PROP_TILE_KEYS.pillar;
  if (propType === "brazier") return PROP_TILE_KEYS.brazier;
  if (propType === "exit_archway") return PROP_TILE_KEYS.exitArchway;
  return drained ? PROP_TILE_KEYS.vialDrained : PROP_TILE_KEYS.vialGlowing;
}

export function getSkillIconKey(skillId: string, vfx?: SkillVfx): string | null {
  const direct = SKILL_ICON_KEYS[skillId];
  if (direct) return direct;
  if (skillId.startsWith("primary_")) {
    return vfx === "ember_bolt"
      ? SKILL_ICON_KEYS.cinder_bolt
      : SKILL_ICON_KEYS.melee_strike;
  }
  return null;
}

export function getVfxAssetKey(vfx: SkillVfx): string | null {
  return VFX_ASSET_KEYS[vfx] ?? null;
}

export function shouldFlipExitArchway(neighbors: {
  readonly n: boolean;
  readonly s: boolean;
  readonly w: boolean;
  readonly e: boolean;
}): boolean {
  // prop_exit_archway.png natively spans NW-SE (matching north/south walls).
  // Flip horizontally when framed by N/S wall tiles along the SW-NE axis.
  return (neighbors.n || neighbors.s) && !neighbors.w && !neighbors.e;
}

/**
 * Selects isometric wall tile draw specs from cardinal wall neighbors.
 * - `wall_straight.png` runs SW-NE unflipped (matches N/S neighbors along y).
 * - `wall_straight.png` flipped horizontally runs NW-SE (matches W/E neighbors along x).
 * - `wall_corner_outer.png` and `wall_corner_inner.png` connect SW+SE arms natively.
 * - `wall_cross.png` bridges 3- and 4-way intersections seamlessly.
 */
export function selectWallDrawSpecs(
  neighbors: WallNeighbors
): readonly WallDrawSpec[] {
  const { n, s, w, e, seFloor } = neighbors;
  const count = (n ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);

  if (count >= 3) {
    return WALL_CROSS;
  }

  if (count === 2) {
    if (n && s) return WALL_STRAIGHT_NS;
    if (w && e) return WALL_STRAIGHT_WE;
    if (s && e) {
      return seFloor ? WALL_CORNER_INNER : WALL_CORNER_OUTER;
    }
    // Other 2-way corners (N+W, N+E, S+W) pair perpendicular straight segments
    // so both arms align accurately with neighboring masonry walls.
    return WALL_DUAL_STRAIGHT;
  }

  if (count === 1) {
    return n || s ? WALL_STRAIGHT_NS : WALL_STRAIGHT_WE;
  }

  return WALL_CROSS;
}

const loadedImages = new Map<string, HTMLImageElement>();
const failedKeys = new Set<string>();
const pendingDynamicKeys = new Set<string>();
const manifestEntries = new Map<string, AssetManifestEntry>();
const listeners = new Set<() => void>();

export function getNpcSpriteOverrideKey(spriteId: string): string {
  const clean = spriteId.trim().replace(/^\/+/, "").replace(/\.png$/i, "");
  return `npcs/${clean}.png`;
}

/**
 * Checks for an optional drop-in PNG override at `public/assets/npcs/<spriteId>.png`.
 * Returns the loaded image if ready, or kicks off a one-time lazy browser load
 * and returns `null` so procedural role sprites render seamlessly as fallback.
 */
export function requestNpcSpriteOverride(
  spriteId: string | undefined
): HTMLImageElement | null {
  if (!spriteId || spriteId.trim().length === 0) {
    return null;
  }
  const key = getNpcSpriteOverrideKey(spriteId);
  const existing = getAsset(key);
  if (existing) {
    return existing;
  }
  if (
    failedKeys.has(key) ||
    pendingDynamicKeys.has(key) ||
    typeof Image === "undefined"
  ) {
    return null;
  }
  pendingDynamicKeys.add(key);
  void loadSingleImage(key).finally(() => {
    pendingDynamicKeys.delete(key);
    if (getAsset(key)) {
      notifyListeners();
    }
  });
  return null;
}

let preloadPromise: Promise<void> | null = null;
let assetsFinishedLoading = false;
let assetLoadVersion = 0;
let floorAssetVersion = 0;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeAssetUpdates(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAsset(key: string): HTMLImageElement | null {
  const img = loadedImages.get(key);
  if (!img || !img.complete || img.naturalWidth <= 0) {
    return null;
  }
  return img;
}

export function getAssetDimensions(key: string): AssetManifestEntry | null {
  return manifestEntries.get(key) ?? null;
}

export function getAssetLoadVersion(): number {
  return assetLoadVersion;
}

export function getFloorAssetVersion(): number {
  return floorAssetVersion;
}

export function areAssetsLoaded(): boolean {
  return assetsFinishedLoading;
}

export function isAssetFailed(key: string): boolean {
  return failedKeys.has(key);
}

function loadSingleImage(key: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";

    const finishOk = (): void => {
      loadedImages.set(key, img);
      failedKeys.delete(key);
      assetLoadVersion++;
      if (isFloorTileAssetKey(key)) {
        floorAssetVersion++;
      }
      resolve();
    };

    const finishErr = (): void => {
      failedKeys.add(key);
      resolve();
    };

    img.onload = finishOk;
    img.onerror = finishErr;
    img.src = getAssetPath(key);
  });
}

export function startAssetPreload(onUpdate?: () => void): Promise<void> {
  if (onUpdate) {
    listeners.add(onUpdate);
  }
  if (preloadPromise) {
    return preloadPromise;
  }

  if (typeof fetch === "undefined" || typeof Image === "undefined") {
    assetsFinishedLoading = true;
    preloadPromise = Promise.resolve();
    return preloadPromise;
  }

  preloadPromise = (async () => {
    try {
      const response = await fetch(MANIFEST_PATH);
      if (!response.ok) {
        assetsFinishedLoading = true;
        notifyListeners();
        return;
      }

      const manifest = (await response.json()) as Record<string, unknown>;
      const keySet = new Set<string>();
      for (const [key, entry] of Object.entries(manifest)) {
        if (
          entry &&
          typeof entry === "object" &&
          "width" in entry &&
          "height" in entry &&
          typeof (entry as { width: unknown }).width === "number" &&
          typeof (entry as { height: unknown }).height === "number"
        ) {
          manifestEntries.set(key, {
            width: (entry as { width: number }).width,
            height: (entry as { height: number }).height,
          });
        }
        keySet.add(key);
      }
      // Guarantee all 22 overhaul NPC, prop, and creature PNGs, 14 attack poses,
      // and 0.35.0 outdoor terrain/tree PNGs are always preloaded.
      for (const key of ART_OVERHAUL_ASSET_KEYS) {
        keySet.add(key);
      }
      for (const key of Object.values(OUTDOOR_TERRAIN_TILE_KEYS)) {
        keySet.add(key);
      }
      for (const key of Object.values(OUTDOOR_TREE_PROP_KEYS)) {
        keySet.add(key);
      }
      for (const key of Object.values(ACTOR_ATTACK_SPRITE_KEYS)) {
        keySet.add(key);
      }
      for (const key of FACTION_ASSET_KEYS) {
        keySet.add(key);
      }
      // Guarantee all baked 2D animation strips referenced in data/animations.json are preloaded.
      const animEntities = (
        rawAnimationRegistry as {
          readonly entities?: Record<
            string,
            { readonly states?: Record<string, { readonly sheet?: string }> }
          >;
        }
      )?.entities;
      if (animEntities) {
        for (const entry of Object.values(animEntities)) {
          if (!entry?.states) continue;
          for (const clip of Object.values(entry.states)) {
            if (typeof clip?.sheet === "string" && clip.sheet.startsWith("assets/")) {
              keySet.add(clip.sheet.slice("assets/".length));
            }
          }
        }
      }
      const keys = [...keySet];

      // Kick off all loads concurrently; trigger a batch UI refresh when floor tiles
      // and when the full manifest finish so HUD portraits/icons swap in seamlessly.
      const floorKeys = keys.filter(isFloorTileAssetKey);
      const floorPromise = Promise.all(floorKeys.map(loadSingleImage));
      const otherKeys = keys.filter((k) => !isFloorTileAssetKey(k));
      const otherPromise = Promise.all(otherKeys.map(loadSingleImage));

      await floorPromise;
      notifyListeners();

      await otherPromise;
      assetsFinishedLoading = true;
      notifyListeners();
    } catch {
      assetsFinishedLoading = true;
      notifyListeners();
    }
  })();

  return preloadPromise;
}
