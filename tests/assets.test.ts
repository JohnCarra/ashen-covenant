import { describe, expect, it } from "vitest";
import rawSkills from "../data/skills.json";
import rawManifest from "../public/assets/manifest.json";
import {
  BOSS_SPRITE_KEYS,
  FIRE_BURST_VFX_KEY,
  FLOOR_TILE_KEYS,
  PROP_TILE_KEYS,
  WALL_TILE_KEYS,
  getAssetPath,
  getFloorTileKey,
  getPropAssetKey,
  getSkillIconKey,
  getVfxAssetKey,
  selectWallDrawSpecs,
  shouldFlipExitArchway,
} from "../src/render/assetLoader";
import {
  BOSS_DRAW_HEIGHT,
  GOLEM_DRAW_HEIGHT,
  inferFigureKind,
  resolveEntitySprite,
  type FigureKind,
} from "../src/render/sprites";

const manifest = rawManifest as Readonly<
  Record<string, { readonly width: number; readonly height: number }>
>;

describe("custom assets manifest & render mapping", () => {
  it("normalizes asset keys to relative ./assets/ paths for GitHub Pages", () => {
    expect(getAssetPath("sprites/artificer_front_left.png")).toBe(
      "./assets/sprites/artificer_front_left.png"
    );
    expect(getAssetPath("/icons/icon_cinder_bolt.png")).toBe(
      "./assets/icons/icon_cinder_bolt.png"
    );
    expect(getAssetPath("./tiles/floor_cobble.png")).toBe(
      "./assets/tiles/floor_cobble.png"
    );
  });

  it("maps every floor, wall, and prop key to an existing manifest entry", () => {
    expect(getFloorTileKey("cobblestone", false)).toBe(FLOOR_TILE_KEYS.cobblestone);
    expect(getFloorTileKey("flagstone", false)).toBe(FLOOR_TILE_KEYS.flagstone);
    expect(getFloorTileKey("ash", false)).toBe(FLOOR_TILE_KEYS.ash);
    expect(getFloorTileKey("water", false)).toBe(FLOOR_TILE_KEYS.water);
    expect(getFloorTileKey("cobblestone", true)).toBe(FLOOR_TILE_KEYS.doorway);

    expect(getPropAssetKey("pillar")).toBe(PROP_TILE_KEYS.pillar);
    expect(getPropAssetKey("brazier")).toBe(PROP_TILE_KEYS.brazier);
    expect(getPropAssetKey("vial_pedestal", false)).toBe(PROP_TILE_KEYS.vialGlowing);
    expect(getPropAssetKey("vial_pedestal", true)).toBe(PROP_TILE_KEYS.vialDrained);
    expect(getPropAssetKey("exit_archway")).toBe(PROP_TILE_KEYS.exitArchway);

    const tileKeys = [
      ...Object.values(FLOOR_TILE_KEYS),
      ...Object.values(WALL_TILE_KEYS),
      ...Object.values(PROP_TILE_KEYS),
    ];
    for (const key of tileKeys) {
      expect(manifest[key], `missing manifest entry for ${key}`).toBeDefined();
    }
  });

  it("maps every data/skills.json skill to an existing 48x48 icon and VFX sprite", () => {
    for (const skill of rawSkills) {
      const iconKey = getSkillIconKey(skill.id);
      expect(iconKey, `missing icon key for skill ${skill.id}`).not.toBeNull();
      expect(manifest[iconKey!]).toEqual({ width: 48, height: 48 });

      const vfxKey = getVfxAssetKey(skill.vfx as Parameters<typeof getVfxAssetKey>[0]);
      if (skill.vfx === "melee") {
        expect(vfxKey).toBeNull();
      } else {
        expect(vfxKey).not.toBeNull();
        expect(manifest[vfxKey!]).toBeDefined();
      }
    }
    expect(manifest[FIRE_BURST_VFX_KEY]).toBeDefined();
    expect(getSkillIconKey("primary_construct_1", "melee")).toBe(
      "icons/icon_melee_strike.png"
    );
    expect(getSkillIconKey("primary_construct_2", "ember_bolt")).toBe(
      "icons/icon_cinder_bolt.png"
    );
    expect(getSkillIconKey("unknown_skill")).toBeNull();
  });

  it("selects wall tiles cleanly from cardinal neighbor adjacency", () => {
    // Straight SW-NE (N/S neighbors) and NW-SE (W/E neighbors flipped)
    expect(selectWallDrawSpecs({ n: true, s: true, w: false, e: false })).toEqual([
      { key: WALL_TILE_KEYS.straight, flipX: false },
    ]);
    expect(selectWallDrawSpecs({ n: false, s: false, w: true, e: true })).toEqual([
      { key: WALL_TILE_KEYS.straight, flipX: true },
    ]);

    // Single end caps align to their connected axis
    expect(selectWallDrawSpecs({ n: false, s: true, w: false, e: false })).toEqual([
      { key: WALL_TILE_KEYS.straight, flipX: false },
    ]);
    expect(selectWallDrawSpecs({ n: false, s: false, w: true, e: false })).toEqual([
      { key: WALL_TILE_KEYS.straight, flipX: true },
    ]);

    // Top corners pick outer vs inner corner variant based on diagonal open floor
    expect(
      selectWallDrawSpecs({ n: false, s: true, w: false, e: true, seFloor: false })
    ).toEqual([{ key: WALL_TILE_KEYS.cornerOuter, flipX: false }]);
    expect(
      selectWallDrawSpecs({ n: false, s: true, w: false, e: true, seFloor: true })
    ).toEqual([{ key: WALL_TILE_KEYS.cornerInner, flipX: false }]);

    // Opposite 2-way corners compose perpendicular straight walls
    expect(selectWallDrawSpecs({ n: true, s: false, w: true, e: false })).toEqual([
      { key: WALL_TILE_KEYS.straight, flipX: false },
      { key: WALL_TILE_KEYS.straight, flipX: true },
    ]);

    // 3-way, 4-way, and standalone walls use wall_cross
    expect(selectWallDrawSpecs({ n: true, s: true, w: true, e: false })).toEqual([
      { key: WALL_TILE_KEYS.cross, flipX: false },
    ]);
    expect(selectWallDrawSpecs({ n: true, s: true, w: true, e: true })).toEqual([
      { key: WALL_TILE_KEYS.cross, flipX: false },
    ]);
    expect(
      selectWallDrawSpecs({ n: false, s: false, w: false, e: false })
    ).toEqual([{ key: WALL_TILE_KEYS.cross, flipX: false }]);

    // Exit archway flips horizontally for east/west (SW-NE) walls like foundry_cellar (29, 15)
    expect(
      shouldFlipExitArchway({ n: true, s: true, w: false, e: false })
    ).toBe(true);
    // North/south (NW-SE) walls keep native archway orientation
    expect(
      shouldFlipExitArchway({ n: false, s: false, w: true, e: true })
    ).toBe(false);
  });

  it("maps every playable class, construct, NPC, and enemy pose to manifest PNGs", () => {
    expect(inferFigureKind("Gate Captain Varek")).toBe("gate_captain_varek");
    expect(inferFigureKind("Arch-Warden Malakor")).toBe("arch_warden_malakor");
    expect(inferFigureKind("Ash Golem")).toBe("ash_golem");
    expect(inferFigureKind("Magister Veylan", { isNpc: true })).toBe("veylan");
    expect(inferFigureKind("Hero", { isPlayer: true, playerClassId: "artificer" })).toBe(
      "artificer"
    );
    expect(inferFigureKind("Hero", { isPlayer: true, playerClassId: "iron_warden" })).toBe(
      "player_iron_warden"
    );
    expect(inferFigureKind("Hero", { isPlayer: true, playerClassId: "ash_hexer" })).toBe(
      "ash_hexer"
    );

    const allKinds: FigureKind[] = [
      "artificer",
      "player_iron_warden",
      "ash_hexer",
      "clay_hound",
      "lantern_wisp",
      "ironback_boar",
      "ash_golem",
      "veylan",
      "gate_captain_varek",
      "arch_warden_malakor",
      "iron_warden",
      "vigil_arbalest",
    ];
    for (const kind of allKinds) {
      for (const facing of ["nw", "ne", "sw", "se"] as const) {
        const idle = resolveEntitySprite(kind, facing, false);
        const acting = resolveEntitySprite(kind, facing, true);
        expect(manifest[idle.key], `missing idle sprite ${idle.key}`).toBeDefined();
        expect(manifest[acting.key], `missing acting sprite ${acting.key}`).toBeDefined();
      }
    }

    expect(manifest[BOSS_SPRITE_KEYS.ashGolem]).toEqual({ width: 128, height: 120 });
    expect(manifest[BOSS_SPRITE_KEYS.archWardenMalakor]).toEqual({
      width: 128,
      height: 120,
    });
    expect(resolveEntitySprite("ash_golem", "sw").drawHeight).toBe(GOLEM_DRAW_HEIGHT);
    expect(resolveEntitySprite("ash_golem", "se").flipX).toBe(true);
    expect(resolveEntitySprite("ash_golem", "sw").flipX).toBe(false);
    expect(resolveEntitySprite("arch_warden_malakor", "sw").drawHeight).toBe(
      BOSS_DRAW_HEIGHT
    );
    expect(resolveEntitySprite("arch_warden_malakor", "se").flipX).toBe(true);
    expect(resolveEntitySprite("arch_warden_malakor", "sw").flipX).toBe(false);

    // Playable back poses mirror horizontally between ne and nw
    for (const cls of ["artificer", "player_iron_warden", "ash_hexer"] as const) {
      const ne = resolveEntitySprite(cls, "ne", false);
      const nw = resolveEntitySprite(cls, "nw", false);
      expect(ne.key).toBe(nw.key);
      expect(ne.flipX).toBe(false);
      expect(nw.flipX).toBe(true);

      const act = resolveEntitySprite(cls, "se", true);
      expect(act.key).toMatch(/_(cast|attack)\.png$/);
    }

    // Enemies/constructs/NPCs flip horizontally based on facing
    expect(resolveEntitySprite("clay_hound", "sw").flipX).toBe(false);
    expect(resolveEntitySprite("clay_hound", "se").flipX).toBe(true);
    expect(resolveEntitySprite("vigil_arbalest", "se").flipX).toBe(false);
    expect(resolveEntitySprite("vigil_arbalest", "sw").flipX).toBe(true);
  });
});
