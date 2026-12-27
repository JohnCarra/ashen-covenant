import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawSkills from "../data/skills.json";
import rawAshfallOutpost from "../data/zones/ashfall_outpost.json";
import rawAshGateCamp from "../data/zones/ash_gate_camp.json";
import rawAshenCauseway from "../data/zones/ashen_causeway.json";
import rawCinderwoodRuins from "../data/zones/cinderwood_ruins.json";
import rawZoneIndex from "../data/zones/index.json";
import rawManifest from "../public/assets/manifest.json";
import { ZoneDefinitionSchema } from "../src/core";
import {
  ACTOR_ATTACK_SPRITE_KEYS,
  ART_OVERHAUL_ASSET_KEYS,
  BOSS_SPRITE_KEYS,
  CREATURE_SPRITE_KEYS,
  ELDER_NPC_SPRITE_KEY,
  FIRE_BURST_VFX_KEY,
  FLOOR_TILE_KEYS,
  NPC_SPRITE_KEYS,
  PROP_TILE_KEYS,
  TOWN_PROP_KEYS,
  WALL_TILE_KEYS,
  getAssetPath,
  getCreatureSpriteKey,
  getFloorTileKey,
  getNpcSpriteOverrideKey,
  getPropAssetKey,
  getSkillIconKey,
  getTownPropAssetKey,
  getVfxAssetKey,
  selectWallDrawSpecs,
  shouldFlipExitArchway,
} from "../src/render/assetLoader";
import { resolveCanvasNpcForRender } from "../src/render/canvasRenderer";
import {
  BOSS_DRAW_HEIGHT,
  CREATURE_BEAST_DRAW_HEIGHT,
  CREATURE_CASTER_DRAW_HEIGHT,
  CREATURE_HUMANOID_DRAW_HEIGHT,
  GOLEM_DRAW_HEIGHT,
  inferFigureKind,
  resolveEntitySprite,
  resolveNpcSpriteKey,
  type FigureKind,
} from "../src/render/sprites";
import {
  resolveSpeakerPortraitKey,
  resolveSpeakerPortraitPath,
} from "../src/ui/hud";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(TEST_DIR, "../public/assets");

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
      "obsidian_sentinel",
      "cinder_weaver",
      "ash_stalker",
      "outlands_raider",
      "bile_crawler",
      "veylan",
      "gate_captain_varek",
      "arch_warden_malakor",
      "iron_warden",
      "vigil_arbalest",
      "town_guard",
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

    // All 14 dedicated 0.34.0 enemy, construct, creature, boss, and town guard attack poses exist & wire cleanly
    expect(Object.keys(ACTOR_ATTACK_SPRITE_KEYS)).toHaveLength(14);
    expect(inferFigureKind("Town Guard")).toBe("town_guard");
    expect(inferFigureKind("Guard Garret")).toBe("town_guard");
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (const [actorKind, key] of Object.entries(ACTOR_ATTACK_SPRITE_KEYS)) {
      expect(manifest[key], `missing manifest entry for ${key}`).toBeDefined();
      const filePath = path.join(PUBLIC_ASSETS_DIR, key);
      expect(fs.existsSync(filePath), `missing PNG on disk: ${filePath}`).toBe(true);
      expect(Array.from(fs.readFileSync(filePath).subarray(0, 8))).toEqual(pngSig);
      expect(resolveEntitySprite(actorKind as FigureKind, "se", "attack").key).toBe(key);
    }
  });

  it("verifies all 22 art-overhaul PNGs exist on disk, match manifest dimensions, and resolve cleanly", () => {
    expect(Object.keys(NPC_SPRITE_KEYS)).toHaveLength(10);
    expect(Object.keys(TOWN_PROP_KEYS)).toHaveLength(7);
    expect(Object.keys(CREATURE_SPRITE_KEYS)).toHaveLength(5);
    expect(ART_OVERHAUL_ASSET_KEYS).toHaveLength(22);

    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

    for (const [id, key] of Object.entries(NPC_SPRITE_KEYS)) {
      expect(getNpcSpriteOverrideKey(id)).toBe(key);
      expect(getAssetPath(key)).toBe(`./assets/${key}`);
      expect(manifest[key], `missing manifest entry for ${key}`).toEqual({
        width: 64,
        height: 96,
      });
      const filePath = path.join(PUBLIC_ASSETS_DIR, key);
      expect(fs.existsSync(filePath), `missing PNG on disk: ${filePath}`).toBe(true);
      const header = Array.from(fs.readFileSync(filePath).subarray(0, 8));
      expect(header, `${key} is not a valid PNG`).toEqual(pngSignature);
    }

    for (const [propId, key] of Object.entries(TOWN_PROP_KEYS)) {
      expect(getTownPropAssetKey(propId as keyof typeof TOWN_PROP_KEYS)).toBe(key);
      expect(getAssetPath(key)).toBe(`./assets/${key}`);
      expect(manifest[key], `missing manifest entry for ${key}`).toEqual({
        width: 96,
        height: 96,
      });
      const filePath = path.join(PUBLIC_ASSETS_DIR, key);
      expect(fs.existsSync(filePath), `missing PNG on disk: ${filePath}`).toBe(true);
      const header = Array.from(fs.readFileSync(filePath).subarray(0, 8));
      expect(header, `${key} is not a valid PNG`).toEqual(pngSignature);
    }

    for (const [creatureId, key] of Object.entries(CREATURE_SPRITE_KEYS)) {
      expect(getCreatureSpriteKey(creatureId as keyof typeof CREATURE_SPRITE_KEYS)).toBe(key);
      expect(getAssetPath(key)).toBe(`./assets/${key}`);
      expect(manifest[key], `missing manifest entry for ${key}`).toEqual({
        width: 96,
        height: 96,
      });
      const filePath = path.join(PUBLIC_ASSETS_DIR, key);
      expect(fs.existsSync(filePath), `missing PNG on disk: ${filePath}`).toBe(true);
      const header = Array.from(fs.readFileSync(filePath).subarray(0, 8));
      expect(header, `${key} is not a valid PNG`).toEqual(pngSignature);
    }
  });

  it("assigns distinct NPC sprites per town using all 10 NPC PNGs and wires Chapter 3 creatures cleanly", () => {
    const outpostSprites = rawAshfallOutpost.npcs.map((n) => n.spriteId);
    expect(new Set(outpostSprites).size).toBe(outpostSprites.length);

    const campSprites = rawAshGateCamp.npcs.map((n) => n.spriteId);
    expect(new Set(campSprites).size).toBe(campSprites.length);

    const combinedNpcSprites = new Set([...outpostSprites, ...campSprites]);
    for (const id of Object.keys(NPC_SPRITE_KEYS)) {
      expect(
        combinedNpcSprites.has(id),
        `town NPC sprite "${id}" should be assigned across Ashfall Outpost / Ash-Gate Camp`
      ).toBe(true);
    }
    for (const spriteId of combinedNpcSprites) {
      expect(spriteId).toBeDefined();
      const key = getNpcSpriteOverrideKey(spriteId!);
      expect(manifest[key], `NPC spriteId "${spriteId}" missing from manifest`).toBeDefined();
      expect(fs.existsSync(path.join(PUBLIC_ASSETS_DIR, key))).toBe(true);
    }

    // Late-game constructs and Chapter 3 Outlands enemies resolve to their bespoke 96x96 PNGs
    expect(inferFigureKind("Obsidian Sentinel")).toBe("obsidian_sentinel");
    expect(inferFigureKind("Cinder Weaver")).toBe("cinder_weaver");
    expect(inferFigureKind("Ash Stalker")).toBe("ash_stalker");
    expect(inferFigureKind("Outlands Raider")).toBe("outlands_raider");
    expect(inferFigureKind("Bile Crawler")).toBe("bile_crawler");

    expect(resolveEntitySprite("obsidian_sentinel", "se").key).toBe(
      CREATURE_SPRITE_KEYS.obsidian_sentinel
    );
    expect(resolveEntitySprite("obsidian_sentinel", "se").drawHeight).toBe(GOLEM_DRAW_HEIGHT);
    expect(resolveEntitySprite("obsidian_sentinel", "se").flipX).toBe(false);
    expect(resolveEntitySprite("obsidian_sentinel", "sw").flipX).toBe(true);

    expect(resolveEntitySprite("cinder_weaver", "se").key).toBe(
      CREATURE_SPRITE_KEYS.cinder_weaver
    );
    expect(resolveEntitySprite("cinder_weaver", "se").drawHeight).toBe(
      CREATURE_CASTER_DRAW_HEIGHT
    );
    expect(resolveEntitySprite("ash_stalker", "se").drawHeight).toBe(
      CREATURE_BEAST_DRAW_HEIGHT
    );
    expect(resolveEntitySprite("outlands_raider", "se").drawHeight).toBe(
      CREATURE_HUMANOID_DRAW_HEIGHT
    );
    expect(resolveEntitySprite("bile_crawler", "se").drawHeight).toBe(
      CREATURE_BEAST_DRAW_HEIGHT
    );

    const outlandsEnemyKinds = new Set([
      ...rawAshenCauseway.enemies.map((e) => inferFigureKind(e.name)),
      ...rawCinderwoodRuins.enemies.map((e) => inferFigureKind(e.name)),
    ]);
    expect(outlandsEnemyKinds.has("ash_stalker")).toBe(true);
    expect(outlandsEnemyKinds.has("outlands_raider")).toBe(true);
    expect(outlandsEnemyKinds.has("bile_crawler")).toBe(true);
  });

  it("resolves every NPC across all zones to an existing PNG sprite and dialogue portrait on disk", () => {
    const zonesDir = path.resolve(TEST_DIR, "../data/zones");
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

    const assertValidAssetOnDisk = (assetKey: string, label: string): void => {
      expect(manifest[assetKey], `${label}: missing manifest entry for ${assetKey}`).toBeDefined();
      const filePath = path.join(PUBLIC_ASSETS_DIR, assetKey);
      expect(fs.existsSync(filePath), `${label}: missing PNG on disk at ${filePath}`).toBe(true);
      const header = Array.from(fs.readFileSync(filePath).subarray(0, 8));
      expect(header, `${label}: ${assetKey} is not a valid PNG`).toEqual(pngSignature);
    };

    let totalNpcsChecked = 0;
    for (const zoneId of rawZoneIndex.zones) {
      const zonePath = path.join(zonesDir, `${zoneId}.json`);
      const zone = ZoneDefinitionSchema.parse(JSON.parse(fs.readFileSync(zonePath, "utf8")));

      for (const npc of zone.npcs) {
        totalNpcsChecked++;
        expect(
          npc.spriteId && npc.spriteId.trim().length > 0,
          `${zoneId}/${npc.id} must declare a non-empty spriteId`
        ).toBe(true);

        const renderNpc = resolveCanvasNpcForRender(npc);
        const spriteKey = resolveNpcSpriteKey(renderNpc);
        assertValidAssetOnDisk(spriteKey, `${zoneId}/${npc.id} map sprite`);

        const speakerId = `${npc.id} ${npc.dialogueId}`;
        const portraitKey = resolveSpeakerPortraitKey({
          speakerId,
          speakerName: npc.name,
          npc,
        });
        assertValidAssetOnDisk(portraitKey, `${zoneId}/${npc.id} dialogue portrait`);
        expect(
          resolveSpeakerPortraitPath({
            speakerId,
            speakerName: npc.name,
            npc,
          })
        ).toBe(getAssetPath(portraitKey));
      }
    }

    // Sanity guard: every zone's NPCs were audited (town + non-town quest NPCs)
    expect(totalNpcsChecked).toBeGreaterThanOrEqual(17);

    // Every dialogue tree speaker (including non-NPC checkpoint dialogues) resolves to a real PNG
    for (const tree of rawDialogue) {
      for (const node of tree.nodes) {
        const key = resolveSpeakerPortraitKey({
          speakerId: tree.id,
          speakerName: node.speaker,
        });
        assertValidAssetOnDisk(key, `dialogue ${tree.id} speaker ${node.speaker}`);
      }
    }
  });

  it("enforces portrait priority order and pixel-art elder fallbacks for elder/unset NPCs", () => {
    const sampleNpc = {
      id: "camp_merchant_cora",
      name: "Quartermaster Cora",
      title: "Field Supply Merchant",
      position: { x: 1, y: 1 },
      dialogueId: "ash_gate_merchant_cora",
      role: "merchant" as const,
      spriteId: "alchemist",
    };

    // (a) Explicit custom portrait takes precedence
    expect(
      resolveSpeakerPortraitKey({
        speakerId: sampleNpc.id,
        speakerName: sampleNpc.name,
        npc: sampleNpc,
        customPortrait: "./assets/sprites/gate_captain_varek.png",
      })
    ).toBe("sprites/gate_captain_varek.png");

    // (b) NPC spriteId resolves to public/assets/npcs/<spriteId>.png
    expect(
      resolveSpeakerPortraitPath({
        speakerId: sampleNpc.id,
        speakerName: sampleNpc.name,
        npc: sampleNpc,
      })
    ).toBe("./assets/npcs/alchemist.png");

    // Role fallback when spriteId is unset (non-elder role -> npcs/<role>.png)
    const unsetMerchant = {
      id: "unconfigured_merchant",
      name: "Wandering Peddler",
      title: "Merchant",
      position: { x: 2, y: 2 },
      dialogueId: "test_dialog",
      role: "merchant" as const,
    };
    expect(resolveCanvasNpcForRender(unsetMerchant).spriteId).toBe("merchant");
    expect(resolveNpcSpriteKey(resolveCanvasNpcForRender(unsetMerchant))).toBe(
      NPC_SPRITE_KEYS.merchant
    );
    expect(
      resolveSpeakerPortraitKey({
        speakerId: unsetMerchant.id,
        speakerName: unsetMerchant.name,
        npc: unsetMerchant,
      })
    ).toBe(NPC_SPRITE_KEYS.merchant);

    // (c) Role "elder" or unset role + unset spriteId falls back to pixel-art elder PNG
    const unsetElder = {
      id: "nameless_elder",
      name: "Village Sage",
      title: "Elder",
      position: { x: 3, y: 3 },
      dialogueId: "test_elder",
      role: "elder" as const,
    };
    expect(resolveCanvasNpcForRender(unsetElder).spriteId).toBe("elder");
    expect(resolveNpcSpriteKey(resolveCanvasNpcForRender(unsetElder))).toBe(
      ELDER_NPC_SPRITE_KEY
    );
    expect(
      resolveSpeakerPortraitKey({
        speakerId: unsetElder.id,
        speakerName: unsetElder.name,
        npc: unsetElder,
      })
    ).toBe(ELDER_NPC_SPRITE_KEY);

    const completelyUnset = {
      id: "mystery_npc",
      name: "Cloaked Stranger",
      title: "Traveler",
      position: { x: 4, y: 4 },
      dialogueId: "test_mystery",
    };
    expect(resolveCanvasNpcForRender(completelyUnset).spriteId).toBe("elder");
    expect(resolveNpcSpriteKey(resolveCanvasNpcForRender(completelyUnset))).toBe(
      ELDER_NPC_SPRITE_KEY
    );
    expect(
      resolveSpeakerPortraitKey({
        speakerId: "unknown_id",
        speakerName: "Unknown Speaker",
      })
    ).toBe(ELDER_NPC_SPRITE_KEY);
  });
});
