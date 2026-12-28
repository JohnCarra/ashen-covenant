import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ZoneDefinitionSchema, createZoneCatalog } from "../src/core";
import {
  TERRAIN_TILESET_NAME,
  TiledImportError,
  convertTiledMapToZone,
  importTiledFile,
  parseTiledJson,
  registerZoneInIndex,
} from "../scripts/import-tiled.mjs";

/** 0.20.0 Importer Integration Gate for scripts/import-tiled.mjs. */

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TEST_DIR, "..");
const ALCOVE_TMJ = path.join(ROOT, "maps/smugglers_alcove.tmj");
const ALCOVE_ZONE = path.join(ROOT, "data/zones/smugglers_alcove.json");
const alcoveTiled = parseTiledJson(fs.readFileSync(ALCOVE_TMJ, "utf8"));

// GIDs with firstgid 1 (see maps/README.md)
const FLOOR = 1;
const COBBLE = 2;
const WALL = 6;
const BRAZIER = 7;

type Obj = Record<string, unknown>;
const TH = 32;
const at = (x: number, y: number) => ({ x: (x + 0.5) * TH, y: (y + 0.5) * TH });
const prop = (name: string, value: unknown, type = typeof value === "number" ? "int" : "string") => ({ name, type, value });

function spawnObjects(): Obj[] {
  return [
    { id: 1, name: "player_start", type: "player_start", ...at(1, 1) },
    { id: 2, name: "exit", type: "exit", ...at(3, 3) },
  ];
}

function enemyObject(overrides: Obj = {}): Obj {
  return {
    id: 10,
    name: "Test Brigand",
    type: "enemy",
    ...at(3, 1),
    properties: [
      prop("id", "test_brigand"),
      prop("hp", 12),
      prop("maxAp", 5),
      prop("attackType", "melee"),
      prop("attackDamage", "1d6"),
      prop("attackRange", 1),
    ],
    ...overrides,
  };
}

/** Minimal valid 5x5 isometric map: border walls, one brazier, one enemy, one chest. */
function makeMap(mutate?: (map: any) => void): any {
  const w = 5;
  const h = 5;
  const ground: number[] = [];
  const walls: number[] = [];
  const props: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      ground.push(x === 2 && y === 2 ? COBBLE : FLOOR);
      walls.push(border ? WALL : 0);
      props.push(x === 2 && y === 3 ? BRAZIER : 0);
    }
  }
  const map = {
    orientation: "isometric",
    infinite: false,
    width: w,
    height: h,
    tilewidth: 64,
    tileheight: TH,
    properties: [prop("name", "Test Room"), prop("theme", "historic_daylight")],
    tilesets: [{ firstgid: 1, name: TERRAIN_TILESET_NAME, tilecount: 9 }],
    layers: [
      { type: "tilelayer", name: "ground", width: w, height: h, data: ground },
      { type: "tilelayer", name: "walls", width: w, height: h, data: walls },
      { type: "tilelayer", name: "props", width: w, height: h, data: props },
      { type: "objectgroup", name: "spawns", objects: spawnObjects() },
      { type: "objectgroup", name: "enemies", objects: [enemyObject()] },
      {
        type: "objectgroup",
        name: "chests",
        objects: [
          {
            id: 20,
            name: "Test Cache",
            type: "chest",
            ...at(1, 3),
            properties: [prop("id", "test_cache"), prop("gold", 5), prop("loot", "crimson_draught:2, aether_vial")],
          },
        ],
      },
    ],
  };
  mutate?.(map);
  return map;
}

const layer = (map: any, name: string) => map.layers.find((l: any) => l.name === name);
const convert = (map: unknown, zoneId = "test_room") => convertTiledMapToZone(map, { zoneId });

describe("convertTiledMapToZone — maps/smugglers_alcove.tmj", () => {
  const zone = convertTiledMapToZone(alcoveTiled, { zoneId: "smugglers_alcove" });

  it("produces a Zod-valid zone that the catalog accepts", () => {
    expect(ZoneDefinitionSchema.safeParse(zone).success).toBe(true);
    expect(() => createZoneCatalog([zone])).not.toThrow();
  });

  it("matches the source map dimensions, metadata, and entities", () => {
    expect(zone.id).toBe("smugglers_alcove");
    expect(zone.name).toBe("The Smuggler's Alcove");
    expect(zone.theme).toBe("foundry_interior");
    expect([zone.width, zone.height]).toEqual([14, 14]);
    expect(zone.enemies.map((e) => e.id)).toEqual(["alcove_cutthroat", "alcove_crossbowman"]);
    expect(zone.props.filter((p) => p.type === "chest").map((p) => p.id)).toEqual([
      "alcove_west_stash",
      "alcove_contraband_strongbox",
    ]);
    expect(zone.props.filter((p) => p.type !== "chest").length).toBeGreaterThanOrEqual(3);
    expect(zone.playerStart).toEqual({ x: 7, y: 11 });
    expect(zone.exitTile).toEqual({ x: 7, y: 13 });
    expect(zone.doors.map((d) => d.id)).toEqual([
      "alcove_west_portcullis",
      "alcove_east_lockdoor",
    ]);
    expect(zone.levers.map((l) => l.id)).toEqual(["alcove_gate_lever"]);
    expect(zone.traps.map((t) => t.id)).toEqual([
      "alcove_cinder_mine",
      "alcove_snare_wire",
    ]);
    expect(zone.forges.map((f) => f.id)).toEqual(["alcove_field_forge"]);
    expect(zone.enemies[0].aggroRadius).toBe(4);
    expect(zone.enemies[0].patrolRoute?.length).toBeGreaterThanOrEqual(2);
    expect(zone.enemies[1].aggroRadius).toBe(5);
    expect(zone.enemies[1].patrolRoute?.length).toBeGreaterThanOrEqual(2);
  });

  it("is byte-for-byte in sync with the committed data/zones/smugglers_alcove.json", () => {
    const committed = fs.readFileSync(ALCOVE_ZONE, "utf8").replace(/\r\n/g, "\n");
    expect(committed).toBe(`${JSON.stringify(zone, null, 2)}\n`);
  });
});

describe("convertTiledMapToZone — Chapter 3 Daylight Outlands .tmj maps", () => {
  it.each([
    ["ashfall_outpost", "Ashfall Outpost", true],
    ["ashen_causeway", "The Ashen Causeway", false],
    ["cinderwood_ruins", "Cinderwood Ruins", false],
  ] as const)(
    "converts maps/%s.tmj cleanly and stays byte-for-byte in sync with data/zones/%s.json",
    (zoneId, expectedName, expectedIsTown) => {
      const tmjPath = path.join(ROOT, "maps", `${zoneId}.tmj`);
      const jsonPath = path.join(ROOT, "data/zones", `${zoneId}.json`);
      const converted = convertTiledMapToZone(
        parseTiledJson(fs.readFileSync(tmjPath, "utf8")),
        { zoneId }
      );
      expect(ZoneDefinitionSchema.safeParse(converted).success).toBe(true);
      expect(() => createZoneCatalog([converted])).not.toThrow();
      expect(converted.name).toBe(expectedName);
      expect(converted.isTown).toBe(expectedIsTown);
      expect(converted.lighting).toBe("daylight");
      expect(converted.exits?.length ?? 0).toBeGreaterThanOrEqual(2);
      expect(Object.keys(converted.spawns ?? {}).length).toBeGreaterThanOrEqual(2);

      const committed = fs.readFileSync(jsonPath, "utf8").replace(/\r\n/g, "\n");
      expect(committed).toBe(`${JSON.stringify(converted, null, 2)}\n`);
    }
  );

  it("parses daylight/town tiles, isTown/lighting, named spawns, multi-exits, owned chests, and trainer NPCs", () => {
    const zone = convert(
      makeMap((map) => {
        map.tilesets[0].tilecount = 19;
        map.properties.push(
          prop("isTown", true, "bool"),
          prop("lighting", "daylight")
        );
        // Paint grass (GID 10), dirt_road (GID 11), ruined_wall (GID 12), timber_wall (GID 13),
        // ash_tree (GID 14), boulder (GID 15), market_stall (GID 16), bonfire (GID 17),
        // supply_crates (GID 18), town_gate (GID 19)
        layer(map, "ground").data[6] = 10; // (1,1) grass
        layer(map, "ground").data[7] = 11; // (2,1) dirt_road
        layer(map, "walls").data[0] = 12; // (0,0) ruined_wall
        layer(map, "walls").data[1] = 13; // (1,0) timber_wall
        layer(map, "props").data[11] = 14; // (1,2) ash_tree
        layer(map, "props").data[12] = 15; // (2,2) boulder
        layer(map, "props").data[13] = 16; // (3,2) market_stall
        layer(map, "props").data[7] = 17; // (2,1) bonfire
        layer(map, "props").data[16] = 18; // (1,3) supply_crates
        layer(map, "props").data[18] = 19; // (3,3) town_gate
        layer(map, "spawns").objects.push({
          id: 90,
          name: "from_north",
          type: "spawn",
          ...at(2, 1),
          properties: [prop("id", "from_north")],
        });
        layer(map, "chests").objects[0].properties.push(
          prop("isOwned", true, "bool"),
          prop("ownerFaction", "silver_ledger")
        );
        map.layers.push(
          {
            type: "objectgroup",
            name: "exits",
            objects: [
              {
                id: 91,
                name: "North Road",
                type: "exit",
                ...at(3, 3),
                properties: [
                  prop("id", "north_exit"),
                  prop("targetZoneId", "ashen_causeway"),
                  prop("targetSpawnId", "from_ashfall"),
                ],
              },
            ],
          },
          {
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 92,
                name: "Trainer Mira",
                type: "npc",
                ...at(2, 3),
                properties: [
                  prop("id", "trainer_mira"),
                  prop("title", "Skill Trainer"),
                  prop("dialogueId", "ashfall_trainer_torin"),
                  prop(
                    "trainerSkills",
                    JSON.stringify([
                      {
                        skillId: "mechanics",
                        label: "Mechanics",
                        description: "Bonus to locks & traps.",
                        costPerRank: 50,
                        maxRank: 3,
                      },
                    ])
                  ),
                ],
              },
            ],
          }
        );
      })
    );

    expect(zone.isTown).toBe(true);
    expect(zone.lighting).toBe("daylight");
    expect(zone.surfaces).toContainEqual({ x: 1, y: 1, surface: "grass" });
    expect(zone.surfaces).toContainEqual({ x: 2, y: 1, surface: "dirt_road" });
    expect(zone.props.map((p) => p.type)).toEqual(
      expect.arrayContaining([
        "ruined_wall",
        "timber_wall",
        "ash_tree",
        "boulder",
        "market_stall",
        "bonfire",
        "supply_crates",
        "town_gate",
      ])
    );
    expect(zone.spawns).toEqual({ from_north: { x: 2, y: 1 } });
    expect(zone.exits).toEqual([
      {
        id: "north_exit",
        name: "North Road",
        x: 3,
        y: 3,
        targetZoneId: "ashen_causeway",
        targetSpawnId: "from_ashfall",
      },
    ]);
    const chest = zone.props.find((p) => p.type === "chest")!;
    expect(chest.isOwned).toBe(true);
    expect(chest.ownerFaction).toBe("silver_ledger");
    expect(zone.npcs[0].trainer?.skills[0].skillId).toBe("mechanics");
  });

  it("rejects invalid lighting, malformed trainerSkills, duplicate named spawns, and wall-placed exits", () => {
    expect(() =>
      convert(
        makeMap((map) => {
          map.properties.push(prop("lighting", "midnight_neon"));
        })
      )
    ).toThrow(/Invalid lighting/);

    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 95,
                name: "Bad Trainer",
                type: "npc",
                ...at(2, 2),
                properties: [
                  prop("id", "bad_trainer"),
                  prop("title", "Trainer"),
                  prop("dialogueId", "ashfall_trainer_torin"),
                  prop("trainerSkills", "{not json"),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/invalid trainerSkills JSON/);

    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "exits",
            objects: [
              {
                id: 96,
                name: "Wall Exit",
                type: "exit",
                ...at(0, 2),
                properties: [
                  prop("id", "wall_exit"),
                  prop("targetZoneId", "ashfall_outpost"),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/placed on a wall/);
  });

  it("parses NPC role, spriteId, townRoutine, pauseTurns, wanderRadius, and barks and rejects invalid values", () => {
    const zone = convert(
      makeMap((map) => {
        map.layers.push({
          type: "objectgroup",
          name: "npcs",
          objects: [
            {
              id: 201,
              name: "Town Smith",
              type: "npc",
              ...at(2, 1),
              properties: [
                prop("id", "npc_smith"),
                prop("title", "Blacksmith"),
                prop("dialogueId", "ashfall_smith_brann"),
                prop("role", "blacksmith"),
                prop("spriteId", "smith_custom"),
                prop("townRoutine", "2,1;3,1"),
                prop("pauseTurns", 2),
                prop("wanderRadius", 0),
                prop("barks", "Strike true!|Hot coals today."),
              ],
            },
            {
              id: 202,
              name: "Town Villager",
              type: "npc",
              ...at(2, 2),
              properties: [
                prop("id", "npc_villager"),
                prop("title", "Townsfolk"),
                prop("dialogueId", "ashfall_townsfolk_mira"),
                prop("role", "townsfolk"),
                prop("wanderRadius", 2),
                prop("barks", "Clear skies."),
              ],
            },
          ],
        });
      })
    );

    expect(zone.npcs).toEqual([
      {
        id: "npc_smith",
        name: "Town Smith",
        title: "Blacksmith",
        position: { x: 2, y: 1 },
        dialogueId: "ashfall_smith_brann",
        role: "blacksmith",
        spriteId: "smith_custom",
        townRoutine: {
          waypoints: [
            { x: 2, y: 1 },
            { x: 3, y: 1 },
          ],
          pauseTurns: 2,
        },
        wanderRadius: 0,
        barks: ["Strike true!", "Hot coals today."],
      },
      {
        id: "npc_villager",
        name: "Town Villager",
        title: "Townsfolk",
        position: { x: 2, y: 2 },
        dialogueId: "ashfall_townsfolk_mira",
        role: "townsfolk",
        wanderRadius: 2,
        barks: ["Clear skies."],
      },
    ]);

    // Invalid role
    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 203,
                name: "Bad Role",
                type: "npc",
                ...at(2, 1),
                properties: [
                  prop("id", "bad_role"),
                  prop("title", "Unknown"),
                  prop("dialogueId", "ashfall_smith_brann"),
                  prop("role", "pirate"),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/invalid role "pirate"/);

    // townRoutine waypoint placed on wall
    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 204,
                name: "Wall Routine",
                type: "npc",
                ...at(2, 1),
                properties: [
                  prop("id", "wall_routine"),
                  prop("title", "Guard"),
                  prop("dialogueId", "ashfall_guard_watch"),
                  prop("townRoutine", "2,1;0,0"),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/townRoutine waypoint.*placed on a wall/);

    // pauseTurns without townRoutine
    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 205,
                name: "Orphan Pause",
                type: "npc",
                ...at(2, 1),
                properties: [
                  prop("id", "orphan_pause"),
                  prop("title", "Guard"),
                  prop("dialogueId", "ashfall_guard_watch"),
                  prop("pauseTurns", 2),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/requires "townRoutine"/);

    // Negative wanderRadius
    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 206,
                name: "Bad Wander",
                type: "npc",
                ...at(2, 1),
                properties: [
                  prop("id", "bad_wander"),
                  prop("title", "Villager"),
                  prop("dialogueId", "ashfall_townsfolk_mira"),
                  prop("wanderRadius", -1),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/wanderRadius/);

    // Empty barks
    expect(() =>
      convert(
        makeMap((map) => {
          map.layers.push({
            type: "objectgroup",
            name: "npcs",
            objects: [
              {
                id: 207,
                name: "Empty Barks",
                type: "npc",
                ...at(2, 1),
                properties: [
                  prop("id", "empty_barks"),
                  prop("title", "Villager"),
                  prop("dialogueId", "ashfall_townsfolk_mira"),
                  prop("barks", " | | "),
                ],
              },
            ],
          });
        })
      )
    ).toThrow(/barks/);
  });

  it("keeps maps/ash_gate_camp.tmj in exact parity with data/zones/ash_gate_camp.json", () => {
    const rawTmj = parseTiledJson(
      fs.readFileSync(path.resolve(ROOT, "maps/ash_gate_camp.tmj"), "utf8")
    );
    const imported = convertTiledMapToZone(rawTmj, { zoneId: "ash_gate_camp" });
    const committed = JSON.parse(
      fs.readFileSync(path.resolve(ROOT, "data/zones/ash_gate_camp.json"), "utf8")
    );
    expect(imported).toEqual(committed);
    expect(imported.isTown).toBe(true);
    expect(imported.lighting).toBe("twilight");
    expect(imported.controllingFactionId).toBe("ashbound");
    expect(imported.npcs.length).toBeGreaterThanOrEqual(9);
  });
});

describe("convertTiledMapToZone — mapping rules", () => {
  it("converts tile layers and object layers with defaults applied", () => {
    const zone = convert(makeMap());
    expect(zone.name).toBe("Test Room");
    expect(zone.theme).toBe("historic_daylight");
    expect(zone.walls).toHaveLength(16); // 5x5 border ring
    expect(zone.surfaces).toEqual([{ x: 2, y: 2, surface: "cobblestone" }]);
    expect(zone.props).toContainEqual({ id: "test_room_brazier_2_3", type: "brazier", position: { x: 2, y: 3 } });
    expect(zone.props).toContainEqual({
      id: "test_cache",
      type: "chest",
      position: { x: 1, y: 3 },
      flagId: "chest_opened_test_cache",
      label: "Test Cache",
      gold: 5,
      loot: [
        { itemId: "crimson_draught", quantity: 2 },
        { itemId: "aether_vial", quantity: 1 },
      ],
    });
    expect(zone.playerStart).toEqual({ x: 1, y: 1 });
    expect(zone.exitTile).toEqual({ x: 3, y: 3 });
    const [enemy] = zone.enemies;
    expect(enemy.maxHp).toBe(12);
    expect(enemy.initiative).toBe(5);
    expect(enemy.attack.apCost).toBe(5);
  });

  it("parses doors, levers, and traps object layers with defaults and explicit properties", () => {
    const zone = convert(
      makeMap((map) => {
        map.layers.push(
          {
            type: "objectgroup",
            name: "doors",
            objects: [
              {
                id: 30,
                name: "Iron Portcullis",
                type: "door",
                ...at(2, 1),
                properties: [
                  prop("id", "gate_1"),
                  prop("locked", true, "bool"),
                  prop("lockDifficulty", 0),
                  prop("linkedLeverId", "lever_1"),
                ],
              },
              {
                id: 31,
                name: "Oak Side Door",
                type: "door",
                ...at(3, 2),
                properties: [prop("id", "door_2"), prop("lockDifficulty", 2), prop("locked", true, "bool")],
              },
            ],
          },
          {
            type: "objectgroup",
            name: "levers",
            objects: [
              {
                id: 32,
                name: "Gate Lever",
                type: "lever",
                ...at(1, 2),
                properties: [prop("id", "lever_1"), prop("targetDoorId", "gate_1")],
              },
            ],
          },
          {
            type: "objectgroup",
            name: "traps",
            objects: [
              {
                id: 33,
                name: "Cinder Mine",
                type: "trap",
                ...at(2, 2),
                properties: [
                  prop("id", "trap_1"),
                  prop("disarmDifficulty", 2),
                  prop("detectDifficulty", 1),
                  prop("damage", 14),
                  prop("effect", "burn"),
                ],
              },
            ],
          }
        );
      })
    );

    expect(zone.doors).toEqual([
      {
        id: "gate_1",
        name: "Iron Portcullis",
        x: 2,
        y: 1,
        locked: true,
        lockDifficulty: 0,
        linkedLeverId: "lever_1",
        isOpen: false,
      },
      {
        id: "door_2",
        name: "Oak Side Door",
        x: 3,
        y: 2,
        locked: true,
        lockDifficulty: 2,
        isOpen: false,
      },
    ]);
    expect(zone.levers).toEqual([
      {
        id: "lever_1",
        name: "Gate Lever",
        x: 1,
        y: 2,
        targetDoorId: "gate_1",
        pulled: false,
      },
    ]);
    expect(zone.traps).toEqual([
      {
        id: "trap_1",
        name: "Cinder Mine",
        x: 2,
        y: 2,
        armed: true,
        detected: false,
        disarmDifficulty: 2,
        detectDifficulty: 1,
        damage: 14,
        effect: "burn",
      },
    ]);
  });

  it("masks Tiled flip flags off GIDs", () => {
    const zone = convert(
      makeMap((map) => {
        layer(map, "ground").data[12] = (COBBLE | 0x80000000) >>> 0;
      })
    );
    expect(zone.surfaces).toEqual([{ x: 2, y: 2, surface: "cobblestone" }]);
  });

  it("lets options override map properties", () => {
    const zone = convertTiledMapToZone(makeMap(), {
      zoneId: "override_room",
      name: "Override",
      description: "Desc",
      theme: "foundry_interior",
    });
    expect([zone.id, zone.name, zone.description, zone.theme]).toEqual([
      "override_room",
      "Override",
      "Desc",
      "foundry_interior",
    ]);
  });
});

describe("convertTiledMapToZone — malformed input rejection", () => {
  const rejects = (mutate: (map: any) => void, pattern: RegExp, zoneId = "test_room") => {
    const map = makeMap(mutate);
    expect(() => convert(map, zoneId)).toThrow(TiledImportError);
    expect(() => convert(map, zoneId)).toThrow(pattern);
  };

  it("rejects a missing player spawn", () => {
    rejects((map) => {
      layer(map, "spawns").objects = [spawnObjects()[1]];
    }, /Missing player spawn/);
  });

  it("rejects a missing exit and a missing spawns layer", () => {
    rejects((map) => {
      layer(map, "spawns").objects = [spawnObjects()[0]];
    }, /Missing exit/);
    rejects((map) => {
      map.layers = map.layers.filter((l: any) => l.name !== "spawns");
    }, /Missing required object layer "spawns"/);
  });

  it("rejects unknown tile GIDs and unsupported tilesets", () => {
    rejects((map) => {
      layer(map, "ground").data[6] = 42;
    }, /unknown tile GID 42/);
    rejects((map) => {
      map.tilesets.push({ firstgid: 100, name: "foreign_tiles" });
      layer(map, "ground").data[6] = 100;
    }, /unsupported tileset "foreign_tiles"/);
  });

  it("rejects out-of-bounds entities", () => {
    rejects((map) => {
      layer(map, "enemies").objects = [enemyObject({ ...at(9, 1) })];
    }, /out of bounds/);
    rejects((map) => {
      layer(map, "spawns").objects[0] = { ...spawnObjects()[0], x: -40, y: 16 };
    }, /out of bounds/);
  });

  it("rejects non-isometric, infinite, base64, and size-mismatched maps", () => {
    rejects((map) => {
      map.orientation = "orthogonal";
    }, /isometric/);
    rejects((map) => {
      map.infinite = true;
    }, /Infinite/);
    rejects((map) => {
      const ground = layer(map, "ground");
      ground.encoding = "base64";
      ground.data = "AAAA";
    }, /Invalid Tiled map/);
    rejects((map) => {
      layer(map, "walls").data.pop();
    }, /has 24 tiles; expected 25/);
  });

  it("rejects tiles on the wrong layer and unknown layers", () => {
    rejects((map) => {
      layer(map, "ground").data[6] = WALL;
    }, /belongs on the "walls" layer/);
    rejects((map) => {
      map.layers.push({ type: "tilelayer", name: "decals", width: 5, height: 5, data: new Array(25).fill(0) });
    }, /Unknown tile layer "decals"/);
    rejects((map) => {
      map.layers.push({ type: "objectgroup", name: "triggers", objects: [] });
    }, /Unknown object layer "triggers"/);
  });

  it("rejects entities on walls, duplicate ids, unknown properties, and bad loot", () => {
    rejects((map) => {
      layer(map, "enemies").objects = [enemyObject({ ...at(0, 2) })];
    }, /placed on a wall/);
    rejects((map) => {
      layer(map, "enemies").objects = [enemyObject(), enemyObject({ id: 11, ...at(2, 1) })];
    }, /Duplicate entity id "test_brigand"/);
    rejects((map) => {
      const enemy = enemyObject();
      (enemy.properties as unknown[]).push(prop("hitpoints", 3));
      layer(map, "enemies").objects = [enemy];
    }, /unknown property "hitpoints"/);
    rejects((map) => {
      layer(map, "chests").objects[0].properties = [prop("id", "c"), prop("loot", "two potions!")];
    }, /invalid loot entry/);
  });

  it("rejects missing required enemy stats and schema violations", () => {
    rejects((map) => {
      layer(map, "enemies").objects = [
        enemyObject({ properties: [prop("id", "x"), prop("maxAp", 5), prop("attackType", "melee"), prop("attackDamage", "1d4"), prop("attackRange", 1)] }),
      ];
    }, /missing required number property "hp"/);
    rejects((map) => {
      layer(map, "enemies").objects = [
        enemyObject({
          properties: [prop("id", "x"), prop("hp", 0), prop("maxAp", 5), prop("attackType", "melee"), prop("attackDamage", "1d4"), prop("attackRange", 1)],
        }),
      ];
    }, /failed schema validation/);
  });

  it("rejects invalid zone ids and themes", () => {
    expect(() => convert(makeMap(), "Bad Zone")).toThrow(/Invalid zoneId/);
    rejects((map) => {
      map.properties = [prop("theme", "neon_city")];
    }, /Invalid theme/);
  });

  it("rejects invalid JSON text", () => {
    expect(() => parseTiledJson("{ not json")).toThrow(/not valid JSON/);
    expect(parseTiledJson("\uFEFF{\"a\":1}")).toEqual({ a: 1 });
  });

  it("rejects malformed doors, levers, and traps (bad links, wall placement, duplicates, bad effect)", () => {
    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "levers",
        objects: [
          {
            id: 40,
            name: "Bad Lever",
            ...at(1, 2),
            properties: [prop("id", "l1"), prop("targetDoorId", "missing_door")],
          },
        ],
      });
    }, /unknown targetDoorId "missing_door"/);

    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "doors",
        objects: [
          {
            id: 41,
            name: "Orphan Gate",
            ...at(2, 1),
            properties: [prop("id", "d1"), prop("linkedLeverId", "missing_lever")],
          },
        ],
      });
    }, /unknown linkedLeverId "missing_lever"/);

    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "doors",
        objects: [
          {
            id: 42,
            name: "Wall Door",
            ...at(0, 2),
            properties: [prop("id", "d_wall")],
          },
        ],
      });
    }, /placed on a wall/);

    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "traps",
        objects: [
          {
            id: 43,
            name: "Bad Effect Trap",
            ...at(2, 2),
            properties: [prop("id", "t1"), prop("effect", "freeze")],
          },
        ],
      });
    }, /invalid trap effect "freeze"/);

    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "traps",
        objects: [
          { id: 44, name: "Trap A", ...at(2, 2), properties: [prop("id", "dup_trap")] },
          { id: 45, name: "Trap B", ...at(2, 1), properties: [prop("id", "dup_trap")] },
        ],
      });
    }, /Duplicate trap id "dup_trap"/);
  });

  it("parses forges object layers and enemy aggroRadius/patrolRoute/status properties and rejects malformed inputs", () => {
    const valid = convert(
      makeMap((map) => {
        const enemy = layer(map, "enemies").objects[0];
        enemy.properties.push(
          prop("aggroRadius", 4),
          prop("patrolRoute", "3,1;3,2;2,2"),
          prop("attackStatusKind", "acid"),
          prop("attackStatusDuration", 2),
          prop("attackStatusDamage", 4),
          prop("attackStatusArmorReduction", 2),
          prop("attackStatusChance", 100)
        );
        map.layers.push({
          type: "objectgroup",
          name: "forges",
          objects: [
            {
              id: 50,
              name: "Test Anvil",
              ...at(1, 2),
              properties: [prop("id", "test_anvil")],
            },
          ],
        });
      })
    );
    expect(valid.forges).toEqual([
      { id: "test_anvil", name: "Test Anvil", x: 1, y: 2 },
    ]);
    expect(valid.enemies[0].aggroRadius).toBe(4);
    expect(valid.enemies[0].patrolRoute).toEqual([
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 2, y: 2 },
    ]);
    expect(valid.enemies[0].attack.statusEffect).toEqual({
      kind: "acid",
      durationRounds: 2,
      damagePerTurn: 4,
      armorReduction: 2,
      chance: 100,
    });

    // Rejects wall patrol waypoint, malformed patrolRoute, non-positive aggroRadius, duplicate/wall forges, bad status kind
    rejects((map) => {
      layer(map, "enemies").objects[0].properties.push(prop("patrolRoute", "0,0;2,2"));
    }, /placed on a wall/);
    rejects((map) => {
      layer(map, "enemies").objects[0].properties.push(prop("patrolRoute", "not_coords"));
    }, /invalid patrolRoute waypoint/);
    rejects((map) => {
      layer(map, "enemies").objects[0].properties.push(prop("aggroRadius", 0));
    }, /aggroRadius.*>= 1/);
    rejects((map) => {
      layer(map, "enemies").objects[0].properties.push(prop("attackStatusKind", "frozen"));
    }, /invalid attackStatusKind/);
    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "forges",
        objects: [
          { id: 51, name: "Wall Forge", ...at(0, 2), properties: [prop("id", "wall_forge")] },
        ],
      });
    }, /placed on a wall/);
    rejects((map) => {
      map.layers.push({
        type: "objectgroup",
        name: "forges",
        objects: [
          { id: 52, name: "Forge A", ...at(1, 2), properties: [prop("id", "dup_forge")] },
          { id: 53, name: "Forge B", ...at(2, 1), properties: [prop("id", "dup_forge")] },
        ],
      });
    }, /Duplicate forge id "dup_forge"/);
  });
});

describe("registerZoneInIndex & importTiledFile", () => {
  const tempDirs: string[] = [];
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("appends new zones once and preserves order", () => {
    expect(registerZoneInIndex({ zones: ["a"] }, "b")).toEqual({ zones: ["a", "b"] });
    expect(registerZoneInIndex({ zones: ["a", "b"] }, "a")).toEqual({ zones: ["a", "b"] });
    expect(() => registerZoneInIndex({}, "a")).toThrow(/zones/);
  });

  it("writes a UTF-8 no-BOM zone file and registers it in a temp project", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "ashen-tiled-"));
    tempDirs.push(rootDir);
    fs.mkdirSync(path.join(rootDir, "data/zones"), { recursive: true });
    fs.writeFileSync(path.join(rootDir, "data/zones/index.json"), JSON.stringify({ zones: ["foundry_cellar"] }));
    const inputPath = path.join(rootDir, "room.tmj");
    fs.writeFileSync(inputPath, JSON.stringify(makeMap()));

    const dry = importTiledFile(inputPath, "temp_room", { rootDir, dryRun: true });
    expect(dry.zone.id).toBe("temp_room");
    expect(fs.existsSync(dry.zonePath)).toBe(false);

    const { zonePath, indexPath } = importTiledFile(inputPath, "temp_room", { rootDir });
    const bytes = fs.readFileSync(zonePath);
    expect(bytes[0]).not.toBe(0xef);
    expect(ZoneDefinitionSchema.parse(JSON.parse(bytes.toString("utf8"))).id).toBe("temp_room");
    expect(JSON.parse(fs.readFileSync(indexPath, "utf8"))).toEqual({ zones: ["foundry_cellar", "temp_room"] });
    expect(() => importTiledFile(path.join(rootDir, "room.txt"), "temp_room", { rootDir })).toThrow(/\.tmj or \.json/);
  });
});
