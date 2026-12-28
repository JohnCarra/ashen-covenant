import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawItems from "../data/items.json";
import rawSkills from "../data/skills.json";
import rawAshfallOutpost from "../data/zones/ashfall_outpost.json";
import rawAshGateCamp from "../data/zones/ash_gate_camp.json";
import rawAshenCauseway from "../data/zones/ashen_causeway.json";
import rawCinderwoodRuins from "../data/zones/cinderwood_ruins.json";
import rawZoneIndex from "../data/zones/index.json";
import rawManifest from "../public/assets/manifest.json";
import { createItemCatalog, ZoneDefinitionSchema } from "../src/core";
import {
  ACTOR_ATTACK_SPRITE_KEYS,
  ART_OVERHAUL_ASSET_KEYS,
  BIOME_TREE_POOLS,
  BOSS_SPRITE_KEYS,
  CREATURE_SPRITE_KEYS,
  ELDER_NPC_SPRITE_KEY,
  FIRE_BURST_VFX_KEY,
  FLOOR_TILE_KEYS,
  NPC_SPRITE_KEYS,
  OPTIONAL_FLOOR_TILE_KEYS,
  OPTIONAL_PROP_TILE_KEYS,
  OUTDOOR_TERRAIN_TILE_KEYS,
  OUTDOOR_TREE_PROP_KEYS,
  PROP_TILE_KEYS,
  TOWN_PROP_KEYS,
  WALL_TILE_KEYS,
  getAssetPath,
  getCreatureSpriteKey,
  getFloorTileKey,
  getNpcSpriteOverrideKey,
  getOutdoorTreeAssetKey,
  getPropAssetKey,
  getSkillIconKey,
  getTownPropAssetKey,
  getVfxAssetKey,
  isFloorTileAssetKey,
  resolveOutdoorTreeVariant,
  selectWallDrawSpecs,
  shouldFlipExitArchway,
  shouldFlipOutdoorTree,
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
import {
  ALL_ITEM_ICON_KEYS,
  getEmptySlotIconPath,
  getItemIconPath,
  resolveItemIconKey,
} from "../src/ui/itemIcons";
import { WORLD_MAP_IMAGE_KEY } from "../src/ui/worldMap";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(TEST_DIR, "../public/assets");

const manifest = rawManifest as Readonly<
  Record<string, { readonly width: number; readonly height: number }>
>;

interface DecodedPngRgba {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Minimal pure-Node PNG decoder for 8-bit RGBA PNGs so Vitest can audit pixel
 * transparency directly on disk without native image dependencies.
 */
function decodePngRgba(filePath: string): DecodedPngRgba {
  const raw = fs.readFileSync(filePath);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (raw[i] !== sig[i]) {
      throw new Error(`Invalid PNG signature in ${filePath}`);
    }
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Uint8Array[] = [];
  let totalIdatLen = 0;
  let offset = 8;
  while (offset + 8 <= raw.byteLength) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      raw[offset + 4],
      raw[offset + 5],
      raw[offset + 6],
      raw[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (type === "IHDR") {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = raw[dataStart + 8];
      colorType = raw[dataStart + 9];
    } else if (type === "IDAT") {
      const chunk = raw.subarray(dataStart, dataEnd);
      idatChunks.push(chunk);
      totalIdatLen += chunk.byteLength;
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }
  if (bitDepth !== 8 || colorType !== 6) {
    throw new Error(
      `Expected 8-bit RGBA PNG in ${filePath}, got bitDepth=${bitDepth} colorType=${colorType}`
    );
  }
  const combinedIdat = new Uint8Array(totalIdatLen);
  let pos = 0;
  for (const chunk of idatChunks) {
    combinedIdat.set(chunk, pos);
    pos += chunk.byteLength;
  }
  const inflated = inflateSync(combinedIdat);
  const bpp = 4;
  const stride = width * bpp;
  const out = new Uint8Array(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let i = 0; i < stride; i++) {
      const byte = inflated[srcRow + i];
      const left = i >= bpp ? out[dstRow + i - bpp] : 0;
      const up = y > 0 ? out[dstRow - stride + i] : 0;
      const upLeft = y > 0 && i >= bpp ? out[dstRow - stride + i - bpp] : 0;
      let val = byte;
      if (filter === 1) val = (byte + left) & 0xff;
      else if (filter === 2) val = (byte + up) & 0xff;
      else if (filter === 3) val = (byte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paethPredictor(left, up, upLeft)) & 0xff;
      out[dstRow + i] = val;
    }
  }
  return { width, height, data: out };
}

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

    // All 20 dedicated enemy, construct, creature, boss, town guard, and faction unit attack poses exist & wire cleanly
    expect(Object.keys(ACTOR_ATTACK_SPRITE_KEYS)).toHaveLength(20);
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
    const isStandardTownSprite = (id: string | undefined): id is string =>
      typeof id === "string" && Object.hasOwn(NPC_SPRITE_KEYS, id);

    const outpostStandardSprites = rawAshfallOutpost.npcs
      .map((n) => n.spriteId)
      .filter(isStandardTownSprite);
    expect(new Set(outpostStandardSprites).size).toBe(outpostStandardSprites.length);

    const campStandardSprites = rawAshGateCamp.npcs
      .map((n) => n.spriteId)
      .filter(isStandardTownSprite);
    expect(new Set(campStandardSprites).size).toBe(campStandardSprites.length);

    const combinedNpcSprites = new Set([...outpostStandardSprites, ...campStandardSprites]);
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

  it("verifies all 4 outdoor terrain tiles and 4 transparency-fixed tree PNGs exist on disk, match manifest, and contain zero opaque white interior holes", () => {
    expect(getFloorTileKey("grass", false)).toBe(OUTDOOR_TERRAIN_TILE_KEYS.grass);
    expect(getFloorTileKey("dirt_road", false)).toBe(OUTDOOR_TERRAIN_TILE_KEYS.dirt_road);
    expect(OPTIONAL_FLOOR_TILE_KEYS.grass).toBe("tiles/grass.png");
    expect(OPTIONAL_FLOOR_TILE_KEYS.dirt_road).toBe("tiles/dirt_road.png");
    expect(OPTIONAL_PROP_TILE_KEYS.timber_wall).toBe("tiles/timber_wall.png");
    expect(OPTIONAL_PROP_TILE_KEYS.ruined_wall).toBe("tiles/ruined_wall.png");
    expect(WALL_TILE_KEYS.timberWall).toBe("tiles/timber_wall.png");
    expect(WALL_TILE_KEYS.ruinedWall).toBe("tiles/ruined_wall.png");
    expect(isFloorTileAssetKey("tiles/grass.png")).toBe(true);
    expect(isFloorTileAssetKey("tiles/dirt_road.png")).toBe(true);
    expect(isFloorTileAssetKey("tiles/timber_wall.png")).toBe(false);

    // Outdoor floor tiles match existing 64x37 cobblestone/flagstone diamond footprint
    for (const floorKey of [OUTDOOR_TERRAIN_TILE_KEYS.grass, OUTDOOR_TERRAIN_TILE_KEYS.dirt_road]) {
      const entry = manifest[floorKey];
      expect(entry, `missing manifest entry for ${floorKey}`).toEqual({
        width: 64,
        height: 37,
      });
      const decoded = decodePngRgba(path.join(PUBLIC_ASSETS_DIR, floorKey));
      expect({ width: decoded.width, height: decoded.height }).toEqual(entry);
      // Center of the 64x32 diamond must be fully opaque (no transparent padding holes)
      const centerIdx = (16 * decoded.width + 32) * 4;
      expect(decoded.data[centerIdx + 3]).toBe(255);
    }

    // Outdoor wall blocks exist on disk with valid isometric dimensions in manifest
    for (const wallKey of [OUTDOOR_TERRAIN_TILE_KEYS.timber_wall, OUTDOOR_TERRAIN_TILE_KEYS.ruined_wall]) {
      const entry = manifest[wallKey];
      expect(entry, `missing manifest entry for ${wallKey}`).toBeDefined();
      expect(entry.width).toBeGreaterThanOrEqual(64);
      expect(entry.height).toBeGreaterThanOrEqual(64);
      const decoded = decodePngRgba(path.join(PUBLIC_ASSETS_DIR, wallKey));
      expect({ width: decoded.width, height: decoded.height }).toEqual(entry);
    }

    // All 4 tree props exist at 96x96 with clean alpha and ZERO opaque near-white pockets
    expect(Object.keys(OUTDOOR_TREE_PROP_KEYS)).toHaveLength(4);
    for (const [variant, key] of Object.entries(OUTDOOR_TREE_PROP_KEYS)) {
      expect(manifest[key], `missing manifest entry for ${key}`).toEqual({
        width: 96,
        height: 96,
      });
      const decoded = decodePngRgba(path.join(PUBLIC_ASSETS_DIR, key));
      expect(decoded.width).toBe(96);
      expect(decoded.height).toBe(96);

      // Corners must be transparent
      expect(decoded.data[3], `${variant} top-left corner should be transparent`).toBe(0);
      expect(
        decoded.data[(decoded.width - 1) * 4 + 3],
        `${variant} top-right corner should be transparent`
      ).toBe(0);

      let opaquePixels = 0;
      let opaqueWhite245 = 0;
      let opaqueNearWhitePocket = 0;
      for (let i = 0; i < decoded.data.length; i += 4) {
        const r = decoded.data[i];
        const g = decoded.data[i + 1];
        const b = decoded.data[i + 2];
        const a = decoded.data[i + 3];
        if (a > 20) {
          opaquePixels++;
          if (r >= 245 && g >= 245 && b >= 245) {
            opaqueWhite245++;
          }
          const minC = Math.min(r, g, b);
          const maxC = Math.max(r, g, b);
          if (minC >= 225 && maxC - minC <= 22) {
            opaqueNearWhitePocket++;
          }
        }
      }
      expect(opaquePixels, `${variant} should contain visible foliage/trunk pixels`).toBeGreaterThan(500);
      expect(
        opaqueWhite245,
        `${variant} must contain ZERO opaque near-white (>= 245) interior pixels`
      ).toBe(0);
      expect(
        opaqueNearWhitePocket,
        `${variant} must contain ZERO trapped near-white background pockets`
      ).toBe(0);
    }
  });

  it("resolves outdoor tree variants deterministically by biome and coordinate with visual variety across all 4 outdoor zones", () => {
    const outdoorZones = [
      { id: "ashfall_outpost", data: rawAshfallOutpost },
      { id: "ashen_causeway", data: rawAshenCauseway },
      { id: "ash_gate_camp", data: rawAshGateCamp },
      { id: "cinderwood_ruins", data: rawCinderwoodRuins },
    ] as const;

    for (const { id, data } of outdoorZones) {
      const allowedPool = new Set(BIOME_TREE_POOLS[id]);
      expect(allowedPool.size).toBeGreaterThanOrEqual(2);

      const trees = data.props.filter((p) => p.type === "ash_tree");
      expect(trees.length).toBeGreaterThanOrEqual(4);

      const resolvedInZone = new Set<string>();
      for (const tree of trees) {
        const v1 = resolveOutdoorTreeVariant(id, tree.position.x, tree.position.y);
        const v2 = resolveOutdoorTreeVariant(id, tree.position.x, tree.position.y);
        expect(v1).toBe(v2);
        expect(allowedPool.has(v1)).toBe(true);
        expect(getOutdoorTreeAssetKey(id, tree.position.x, tree.position.y)).toBe(
          OUTDOOR_TREE_PROP_KEYS[v1]
        );
        expect(manifest[getOutdoorTreeAssetKey(id, tree.position.x, tree.position.y)]).toEqual({
          width: 96,
          height: 96,
        });
        expect(shouldFlipOutdoorTree(id, tree.position.x, tree.position.y)).toBe(
          shouldFlipOutdoorTree(id, tree.position.x, tree.position.y)
        );
        resolvedInZone.add(v1);
      }

      // Every outdoor zone must render at least 2 distinct tree silhouettes automatically
      expect(
        resolvedInZone.size,
        `${id} should display multiple tree variants across its ${trees.length} trees (got: ${[...resolvedInZone].join(", ")})`
      ).toBeGreaterThanOrEqual(2);
    }

    // Fallback for unlisted/future zone IDs stays deterministic and valid
    const fallbackVariant = resolveOutdoorTreeVariant("unknown_wilderness", 7, 11);
    expect(Object.hasOwn(OUTDOOR_TREE_PROP_KEYS, fallbackVariant)).toBe(true);
    expect(resolveOutdoorTreeVariant("unknown_wilderness", 7, 11)).toBe(fallbackVariant);
  });

  it("verifies zero trapped flat pure-white background pockets remain across props, sprites, creatures, npcs, and baked anim strips while keeping shaded pixel art intact", () => {
    const isPureWhiteBg = (
      data: Uint8Array,
      idx: number
    ): boolean => {
      const a = data[idx + 3];
      if (a < 200) return false;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);
      return minC >= 244 && maxC - minC <= 10;
    };

    const isEmissiveBorder = (data: Uint8Array, idx: number): boolean => {
      const a = data[idx + 3];
      if (a < 120) return false;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      return maxC >= 180 && maxC - minC >= 24;
    };

    const countTrappedWhitePockets = (png: DecodedPngRgba): number[] => {
      const { width: w, height: h, data } = png;
      const seen = new Uint8Array(w * h);
      const trappedSizes: number[] = [];

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const pos = y * w + x;
          if (seen[pos] || !isPureWhiteBg(data, pos * 4)) continue;

          const comp: number[] = [];
          const queue: number[] = [pos];
          seen[pos] = 1;
          for (let qHead = 0; qHead < queue.length; qHead++) {
            const cur = queue[qHead];
            comp.push(cur);
            const cx = cur % w;
            const cy = (cur - cx) / w;
            const neighbors: Array<[number, number]> = [
              [cx + 1, cy],
              [cx - 1, cy],
              [cx, cy + 1],
              [cx, cy - 1],
            ];
            for (const [nx, ny] of neighbors) {
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const npos = ny * w + nx;
              if (!seen[npos] && isPureWhiteBg(data, npos * 4)) {
                seen[npos] = 1;
                queue.push(npos);
              }
            }
          }

          if (comp.length < 3) continue;

          const compSet = new Set(comp);
          let borderTotal = 0;
          let borderEmissive = 0;
          for (const cur of comp) {
            const cx = cur % w;
            const cy = (cur - cx) / w;
            const neighbors: Array<[number, number]> = [
              [cx + 1, cy],
              [cx - 1, cy],
              [cx, cy + 1],
              [cx, cy - 1],
            ];
            for (const [nx, ny] of neighbors) {
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const npos = ny * w + nx;
              if (compSet.has(npos)) continue;
              borderTotal++;
              if (isEmissiveBorder(data, npos * 4)) {
                borderEmissive++;
              }
            }
          }

          if (borderTotal > 0 && borderEmissive / borderTotal >= 0.4) {
            continue;
          }
          trappedSizes.push(comp.length);
        }
      }

      return trappedSizes;
    };

    const countOpaquePixels = (png: DecodedPngRgba): number => {
      let count = 0;
      for (let i = 3; i < png.data.length; i += 4) {
        if (png.data[i] >= 200) count++;
      }
      return count;
    };

    const scanDirs = [
      "props",
      "sprites",
      "sprites/anim",
      "creatures",
      "npcs",
    ] as const;

    let totalAudited = 0;
    for (const relDir of scanDirs) {
      const fullDir = path.join(PUBLIC_ASSETS_DIR, relDir);
      const pngFiles = fs
        .readdirSync(fullDir)
        .filter((name) => name.endsWith(".png"))
        .sort();

      for (const fileName of pngFiles) {
        totalAudited++;
        const decoded = decodePngRgba(path.join(fullDir, fileName));
        const pockets = countTrappedWhitePockets(decoded);
        expect(
          pockets,
          `${relDir}/${fileName} still has trapped pure-white background pocket(s): ${pockets.join(", ")}`
        ).toEqual([]);
      }
    }
    expect(totalAudited).toBeGreaterThanOrEqual(80);

    // Key sprites & props retain intact shaded pixel art (awning stripes, skull masks, flame cores)
    const marketStall = decodePngRgba(
      path.join(PUBLIC_ASSETS_DIR, "props/market_stall.png")
    );
    expect(countOpaquePixels(marketStall)).toBeGreaterThanOrEqual(4000);
    // Verified under-awning interior gaps are transparent
    expect(marketStall.data[(50 * marketStall.width + 44) * 4 + 3]).toBe(0);
    expect(marketStall.data[(54 * marketStall.width + 23) * 4 + 3]).toBe(0);

    const outlandsRaider = decodePngRgba(
      path.join(PUBLIC_ASSETS_DIR, "creatures/outlands_raider.png")
    );
    expect(countOpaquePixels(outlandsRaider)).toBeGreaterThanOrEqual(2600);
    // Verified crossbow limb/string gap is transparent
    expect(outlandsRaider.data[(39 * outlandsRaider.width + 64) * 4 + 3]).toBe(0);
    expect(outlandsRaider.data[(50 * outlandsRaider.width + 53) * 4 + 3]).toBe(0);

    for (const hexerKey of [
      "sprites/ash_hexer_front_left.png",
      "sprites/ash_hexer_front_right.png",
      "sprites/ash_hexer_back_left.png",
      "sprites/ash_hexer_attack.png",
    ]) {
      const hexer = decodePngRgba(path.join(PUBLIC_ASSETS_DIR, hexerKey));
      expect(
        countOpaquePixels(hexer),
        `${hexerKey} skull mask and cloak pixels must remain intact`
      ).toBeGreaterThanOrEqual(2400);
    }

    const lanternWisp = decodePngRgba(
      path.join(PUBLIC_ASSETS_DIR, "sprites/lantern_wisp.png")
    );
    expect(countOpaquePixels(lanternWisp)).toBeGreaterThanOrEqual(2100);
  });

  it("verifies illustrated overworld map JPEG, all 12 sliced item icons, and full data/items.json icon coverage", () => {
    // 1. Overworld map JPEG exists on disk, has valid JPEG SOI header, 16:9 ratio, and is in manifest
    const mapEntry = manifest[WORLD_MAP_IMAGE_KEY];
    expect(mapEntry, `missing manifest entry for ${WORLD_MAP_IMAGE_KEY}`).toBeDefined();
    expect(mapEntry.width).toBeGreaterThanOrEqual(1200);
    expect(mapEntry.width).toBeLessThanOrEqual(1600);
    expect(Math.abs(mapEntry.width / mapEntry.height - 16 / 9)).toBeLessThan(0.05);

    const mapDiskPath = path.join(PUBLIC_ASSETS_DIR, WORLD_MAP_IMAGE_KEY);
    expect(fs.existsSync(mapDiskPath), `missing map on disk: ${mapDiskPath}`).toBe(true);
    const mapHeader = Array.from(fs.readFileSync(mapDiskPath).subarray(0, 3));
    expect(mapHeader, "ashen_marches.jpg must be a valid JPEG").toEqual([0xff, 0xd8, 0xff]);

    // 2. All 12 sliced 64x64 transparent item icons exist on disk and in manifest
    expect(ALL_ITEM_ICON_KEYS).toHaveLength(12);
    for (const iconKey of ALL_ITEM_ICON_KEYS) {
      expect(manifest[iconKey], `missing manifest entry for ${iconKey}`).toEqual({
        width: 64,
        height: 64,
      });
      const iconPath = path.join(PUBLIC_ASSETS_DIR, iconKey);
      expect(fs.existsSync(iconPath), `missing icon on disk: ${iconPath}`).toBe(true);
      const decoded = decodePngRgba(iconPath);
      expect(decoded.width).toBe(64);
      expect(decoded.height).toBe(64);
      // Outer corners must be transparent
      expect(decoded.data[3], `${iconKey} top-left corner must be transparent`).toBe(0);
      expect(
        decoded.data[(decoded.width - 1) * 4 + 3],
        `${iconKey} top-right corner must be transparent`
      ).toBe(0);
    }

    // 3. Every item in data/items.json resolves to an existing sliced icon asset
    const itemCatalog = createItemCatalog(rawItems);
    const allItems = Object.values(itemCatalog);
    expect(allItems.length).toBeGreaterThanOrEqual(20);
    for (const item of allItems) {
      const key = resolveItemIconKey(item);
      expect(manifest[key], `item "${item.id}" resolved to missing manifest key ${key}`).toBeDefined();
      expect(fs.existsSync(path.join(PUBLIC_ASSETS_DIR, key))).toBe(true);
      expect(getItemIconPath(item)).toBe(getAssetPath(key));
    }

    // Empty paper-doll slot silhouette icons resolve cleanly
    for (const slot of ["weapon", "armor", "relic"] as const) {
      const rel = getEmptySlotIconPath(slot).replace(/^\.\/assets\//, "");
      expect(manifest[rel]).toBeDefined();
      expect(fs.existsSync(path.join(PUBLIC_ASSETS_DIR, rel))).toBe(true);
    }
  });
});
