import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawItems from "../data/items.json";
import rawWorldMap from "../data/worldMap.json";
import {
  ZONE_INDEX_FILE_NAME,
  ZoneDefinitionSchema,
  ZoneIndexSchema,
  assembleZoneList,
  createZoneCatalog,
  getZoneFileName,
  toZoneFileName,
  type ZoneDefinition,
} from "../src/core";
import { rawZones, zoneIds } from "../src/data/zoneData";

/**
 * 0.20.0 Map Regression Gate — loads EVERY zone registered in data/zones/ straight from disk
 * (independent of the bundler loader) and proves each one is valid, in bounds, uniquely
 * identified, and fully reachable from the player spawn.
 */

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ZONES_DIR = path.resolve(TEST_DIR, "../data/zones");

function readJsonNoBom(filePath: string): unknown {
  const buffer = fs.readFileSync(filePath);
  expect(
    buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf,
    `${path.basename(filePath)} must be UTF-8 without BOM`
  ).toBe(false);
  return JSON.parse(buffer.toString("utf8"));
}

const diskIndex = ZoneIndexSchema.parse(readJsonNoBom(path.join(ZONES_DIR, ZONE_INDEX_FILE_NAME)));
const diskZones: ZoneDefinition[] = diskIndex.zones.map((zoneId) =>
  ZoneDefinitionSchema.parse(readJsonNoBom(path.join(ZONES_DIR, getZoneFileName(zoneId))))
);

type Pos = { readonly x: number; readonly y: number };
const key = (pos: Pos) => `${pos.x},${pos.y}`;
const ORTHOGONAL: readonly Pos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function inBounds(zone: ZoneDefinition, pos: Pos): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < zone.width && pos.y < zone.height;
}

/**
 * Unlock-aware 4-directional BFS flood-fill from playerStart.
 * Closed doors block traversal until either:
 *  - a reachable lever (adjacent or same tile) unlocks its targetDoorId, OR
 *  - a reachable non-lever-only door (unlocked, keyed, or Mechanics-pickable) is reached from an adjacent tile.
 */
function unlockAwareFloodFill(zone: ZoneDefinition): Set<string> {
  const walls = new Set(zone.walls.map(key));
  const doorByPos = new Map(zone.doors.map((d) => [key(d), d]));
  const openDoorIds = new Set(zone.doors.filter((d) => d.isOpen).map((d) => d.id));

  let reached = new Set<string>();
  let progress = true;

  while (progress) {
    progress = false;
    reached = new Set<string>([key(zone.playerStart)]);
    const queue: Pos[] = [zone.playerStart];
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];
      for (const dir of ORTHOGONAL) {
        const next = { x: current.x + dir.x, y: current.y + dir.y };
        const nextKey = key(next);
        if (!inBounds(zone, next) || walls.has(nextKey) || reached.has(nextKey)) continue;
        const door = doorByPos.get(nextKey);
        if (door && !openDoorIds.has(door.id)) continue;
        reached.add(nextKey);
        queue.push(next);
      }
    }

    // Pull any reachable lever to unlock its linked door
    for (const lever of zone.levers) {
      if (openDoorIds.has(lever.targetDoorId)) continue;
      if (isInteractable(reached, lever)) {
        openDoorIds.add(lever.targetDoorId);
        progress = true;
      }
    }

    // Open any reachable non-lever-only door (unlocked, key-locked, or Mechanics-pickable)
    for (const door of zone.doors) {
      if (openDoorIds.has(door.id)) continue;
      const isPureLeverGate =
        door.locked && Boolean(door.linkedLeverId) && door.lockDifficulty <= 0;
      if (isPureLeverGate) continue;
      if (isInteractable(reached, door)) {
        openDoorIds.add(door.id);
        progress = true;
      }
    }
  }

  return reached;
}

/** Props are interacted with from an adjacent tile (main.ts walkPlayerToAdjacent). */
function isInteractable(reached: Set<string>, pos: Pos): boolean {
  return (
    reached.has(key(pos)) ||
    ORTHOGONAL.some((dir) => reached.has(key({ x: pos.x + dir.x, y: pos.y + dir.y })))
  );
}

describe("data/zones/ manifest & loader parity", () => {
  it("registers every zone file exactly once and nothing else", () => {
    const files = fs
      .readdirSync(ZONES_DIR)
      .filter((name) => name.endsWith(".json") && name !== ZONE_INDEX_FILE_NAME)
      .sort();
    expect([...diskIndex.zones].map(getZoneFileName).sort()).toEqual(files);
    expect(new Set(diskIndex.zones).size).toBe(diskIndex.zones.length);
    expect(fs.existsSync(path.resolve(TEST_DIR, "../data/zones.json"))).toBe(false);
  });

  it("bundler loader (import.meta.glob) yields the same zones in manifest order", () => {
    expect(zoneIds).toEqual(diskIndex.zones);
    expect(rawZones.map((zone) => ZoneDefinitionSchema.parse(zone))).toEqual(diskZones);
  });

  it("builds a catalog containing every registered zone", () => {
    const catalog = createZoneCatalog(rawZones);
    expect(Object.keys(catalog)).toEqual(diskIndex.zones);
    expect(Object.keys(catalog).length).toBeGreaterThanOrEqual(9);
  });

  it("every multi-exit targetZoneId and targetSpawnId exists and is walkable across all zones", () => {
    const byId = new Map(diskZones.map((zone) => [zone.id, zone]));
    for (const zone of diskZones) {
      const seenExitIds = new Set<string>();
      for (const exit of zone.exits ?? []) {
        expect(seenExitIds.has(exit.id), `duplicate exit id ${exit.id} in ${zone.id}`).toBe(false);
        seenExitIds.add(exit.id);

        const targetZone = byId.get(exit.targetZoneId);
        expect(
          targetZone,
          `exit "${exit.id}" in ${zone.id} targets missing zone "${exit.targetZoneId}"`
        ).toBeDefined();
        if (!targetZone) continue;

        const targetWalls = new Set(targetZone.walls.map(key));
        const arrivalPos = exit.targetSpawnId
          ? targetZone.spawns?.[exit.targetSpawnId]
          : targetZone.playerStart;
        expect(
          arrivalPos,
          `exit "${exit.id}" in ${zone.id} references missing targetSpawnId "${exit.targetSpawnId}" in ${targetZone.id}`
        ).toBeDefined();
        if (arrivalPos) {
          expect(inBounds(targetZone, arrivalPos)).toBe(true);
          expect(
            targetWalls.has(key(arrivalPos)),
            `arrival spawn for exit "${exit.id}" in ${targetZone.id} is on a wall`
          ).toBe(false);
        }
      }
    }
  });

  it("every zone is a world-map node and every world-map node has a zone", () => {
    const nodeIds = rawWorldMap.nodes.map((node) => node.id).sort();
    expect([...diskIndex.zones].sort()).toEqual(nodeIds);
  });
});

describe("cross-zone uniqueness", () => {
  it("has no duplicate zone, entity, prop, chest flag, or interactable ids across ALL zones", () => {
    const zoneIdSet = new Set<string>();
    const entityIds = new Map<string, string>();
    const propIds = new Map<string, string>();
    const chestFlags = new Map<string, string>();
    const doorIds = new Map<string, string>();
    const leverIds = new Map<string, string>();
    const trapIds = new Map<string, string>();
    const forgeIds = new Map<string, string>();
    for (const zone of diskZones) {
      expect(zoneIdSet.has(zone.id), `duplicate zone id ${zone.id}`).toBe(false);
      zoneIdSet.add(zone.id);
      for (const unit of [...zone.npcs, ...zone.enemies]) {
        expect(entityIds.get(unit.id), `entity id "${unit.id}" reused in ${zone.id}`).toBeUndefined();
        entityIds.set(unit.id, zone.id);
      }
      for (const prop of zone.props) {
        expect(propIds.get(prop.id), `prop id "${prop.id}" reused in ${zone.id}`).toBeUndefined();
        propIds.set(prop.id, zone.id);
        if (prop.type === "chest" && prop.flagId) {
          expect(chestFlags.get(prop.flagId), `chest flag "${prop.flagId}" reused`).toBeUndefined();
          chestFlags.set(prop.flagId, zone.id);
        }
      }
      for (const door of zone.doors) {
        expect(doorIds.get(door.id), `door id "${door.id}" reused in ${zone.id}`).toBeUndefined();
        doorIds.set(door.id, zone.id);
      }
      for (const lever of zone.levers) {
        expect(leverIds.get(lever.id), `lever id "${lever.id}" reused in ${zone.id}`).toBeUndefined();
        leverIds.set(lever.id, zone.id);
      }
      for (const trap of zone.traps) {
        expect(trapIds.get(trap.id), `trap id "${trap.id}" reused in ${zone.id}`).toBeUndefined();
        trapIds.set(trap.id, zone.id);
      }
      for (const forge of zone.forges) {
        expect(forgeIds.get(forge.id), `forge id "${forge.id}" reused in ${zone.id}`).toBeUndefined();
        forgeIds.set(forge.id, zone.id);
      }
    }
  });
});

describe.each(diskZones.map((zone) => [zone.id, zone] as const))("zone %s", (_id, zone) => {
  const walls = new Set(zone.walls.map(key));
  const reached = unlockAwareFloodFill(zone);

  it("passes Zod validation and createZoneCatalog semantic checks", () => {
    expect(ZoneDefinitionSchema.safeParse(zone).success).toBe(true);
    expect(() => createZoneCatalog([zone])).not.toThrow();
  });

  it("has a walkable, in-bounds player spawn and exit", () => {
    expect(inBounds(zone, zone.playerStart)).toBe(true);
    expect(walls.has(key(zone.playerStart))).toBe(false);
    expect(inBounds(zone, zone.exitTile)).toBe(true);
    expect(walls.has(key(zone.exitTile))).toBe(false);
  });

  it("keeps every wall, surface, prop, NPC, enemy, patrol waypoint, door, lever, trap, and forge in bounds and walkable", () => {
    const positions: Pos[] = [
      ...zone.walls,
      ...zone.surfaces,
      ...zone.props.map((prop) => prop.position),
      ...zone.npcs.map((npc) => npc.position),
      ...zone.enemies.map((enemy) => enemy.position),
      ...zone.enemies.flatMap((enemy) => enemy.patrolRoute ?? []),
      ...zone.npcs.flatMap((npc) => npc.townRoutine?.waypoints ?? []),
      ...(zone.interiorTiles ?? []),
      ...zone.doors,
      ...zone.levers,
      ...zone.traps,
      ...zone.forges,
    ];
    for (const pos of positions) {
      expect(inBounds(zone, pos), `(${pos.x}, ${pos.y}) out of ${zone.width}x${zone.height}`).toBe(true);
    }
    for (const door of zone.doors) {
      expect(walls.has(key(door)), `door ${door.id} placed on wall`).toBe(false);
    }
    for (const lever of zone.levers) {
      expect(walls.has(key(lever)), `lever ${lever.id} placed on wall`).toBe(false);
    }
    for (const trap of zone.traps) {
      expect(walls.has(key(trap)), `trap ${trap.id} placed on wall`).toBe(false);
    }
    for (const forge of zone.forges) {
      expect(walls.has(key(forge)), `forge ${forge.id} placed on wall`).toBe(false);
    }
    for (const enemy of zone.enemies) {
      for (const wp of enemy.patrolRoute ?? []) {
        expect(
          walls.has(key(wp)),
          `enemy ${enemy.id} patrol waypoint (${wp.x}, ${wp.y}) placed on wall`
        ).toBe(false);
      }
    }
    for (const npc of zone.npcs) {
      for (const wp of npc.townRoutine?.waypoints ?? []) {
        expect(
          walls.has(key(wp)),
          `NPC ${npc.id} townRoutine waypoint (${wp.x}, ${wp.y}) placed on wall`
        ).toBe(false);
      }
    }
  });

  it("validates unique door/lever/trap/forge ids and lever-to-door reference integrity", () => {
    const doorIds = new Set(zone.doors.map((d) => d.id));
    expect(doorIds.size).toBe(zone.doors.length);
    const leverIds = new Set(zone.levers.map((l) => l.id));
    expect(leverIds.size).toBe(zone.levers.length);
    const trapIds = new Set(zone.traps.map((t) => t.id));
    expect(trapIds.size).toBe(zone.traps.length);
    const forgeIds = new Set(zone.forges.map((f) => f.id));
    expect(forgeIds.size).toBe(zone.forges.length);

    for (const lever of zone.levers) {
      expect(doorIds.has(lever.targetDoorId), `lever ${lever.id} targets missing door ${lever.targetDoorId}`).toBe(true);
    }
    for (const door of zone.doors) {
      if (door.linkedLeverId) {
        expect(leverIds.has(door.linkedLeverId), `door ${door.id} links missing lever ${door.linkedLeverId}`).toBe(true);
      }
    }
  });

  it("has no duplicate entity or prop ids and no stacked units", () => {
    const unitIds = [...zone.npcs, ...zone.enemies].map((unit) => unit.id);
    expect(new Set(unitIds).size).toBe(unitIds.length);
    expect(unitIds).not.toContain("player");
    const propIds = zone.props.map((prop) => prop.id);
    expect(new Set(propIds).size).toBe(propIds.length);
    const occupied = [zone.playerStart, ...zone.npcs.map((n) => n.position), ...zone.enemies.map((e) => e.position)].map(key);
    expect(new Set(occupied).size).toBe(occupied.length);
  });

  it("BFS flood-fill from spawn reaches the exit, every named exit, every named spawn, every NPC, and every enemy", () => {
    expect(reached.has(key(zone.exitTile)), "exit unreachable").toBe(true);
    for (const exit of zone.exits ?? []) {
      expect(inBounds(zone, exit), `exit ${exit.id} out of bounds`).toBe(true);
      expect(walls.has(key(exit)), `exit ${exit.id} placed on wall`).toBe(false);
      expect(reached.has(key(exit)), `exit ${exit.id} is unreachable`).toBe(true);
    }
    for (const [spawnId, spawnPos] of Object.entries(zone.spawns ?? {})) {
      expect(inBounds(zone, spawnPos), `spawn ${spawnId} out of bounds`).toBe(true);
      expect(walls.has(key(spawnPos)), `spawn ${spawnId} placed on wall`).toBe(false);
      expect(reached.has(key(spawnPos)), `spawn ${spawnId} is unreachable`).toBe(true);
    }
    for (const npc of zone.npcs) {
      expect(reached.has(key(npc.position)), `NPC ${npc.id} is trapped`).toBe(true);
      for (const wp of npc.townRoutine?.waypoints ?? []) {
        expect(
          reached.has(key(wp)),
          `NPC ${npc.id} townRoutine waypoint (${wp.x}, ${wp.y}) is unreachable`
        ).toBe(true);
      }
    }
    for (const enemy of zone.enemies) {
      expect(reached.has(key(enemy.position)), `enemy ${enemy.id} is trapped`).toBe(true);
    }
  });

  it("every chest, Forbidden Vial pedestal, lever, door, and forge can be reached via unlock-aware BFS", () => {
    for (const prop of zone.props.filter((p) => p.type === "chest" || p.type === "vial_pedestal")) {
      expect(isInteractable(reached, prop.position), `${prop.type} ${prop.id} is unreachable`).toBe(true);
    }
    for (const lever of zone.levers) {
      expect(isInteractable(reached, lever), `lever ${lever.id} is unreachable`).toBe(true);
    }
    for (const door of zone.doors) {
      expect(isInteractable(reached, door), `door ${door.id} is unreachable`).toBe(true);
    }
    for (const forge of zone.forges) {
      expect(isInteractable(reached, forge), `forge ${forge.id} is unreachable`).toBe(true);
    }
  });

  it("references only existing dialogue trees, items, and key items", () => {
    const dialogueIds = new Set((rawDialogue as Array<{ id: string }>).map((tree) => tree.id));
    const itemIds = new Set((rawItems as Array<{ id: string }>).map((item) => item.id));
    for (const npc of zone.npcs) {
      expect(dialogueIds.has(npc.dialogueId), `missing dialogue ${npc.dialogueId}`).toBe(true);
    }
    for (const prop of zone.props) {
      for (const entry of prop.loot ?? []) {
        expect(itemIds.has(entry.itemId), `missing item ${entry.itemId}`).toBe(true);
      }
    }
    for (const door of zone.doors) {
      if (door.keyItemId) {
        expect(itemIds.has(door.keyItemId), `door ${door.id} references missing key ${door.keyItemId}`).toBe(true);
      }
    }
  });

  it("never places a town_gate prop floating detached in open space", () => {
    const portalPositions: Pos[] = [
      zone.exitTile,
      ...(zone.exits ?? []).map((exit) => ({ x: exit.x, y: exit.y })),
    ];
    for (const prop of zone.props) {
      if (prop.type !== "town_gate") continue;
      const { x, y } = prop.position;
      const wallN = walls.has(key({ x, y: y - 1 }));
      const wallS = walls.has(key({ x, y: y + 1 }));
      const wallW = walls.has(key({ x: x - 1, y }));
      const wallE = walls.has(key({ x: x + 1, y }));
      const flankedByWalls = (wallN && wallS) || (wallW && wallE);
      const nearPortal = portalPositions.some(
        (portal) => Math.abs(portal.x - x) + Math.abs(portal.y - y) <= 1
      );
      expect(
        flankedByWalls || nearPortal,
        `${zone.id}: town_gate prop "${prop.id}" at (${x}, ${y}) floats detached in open space (must sit inside a 1-tile wall opening flanked on opposite axes or adjacent to an exit portal)`
      ).toBe(true);
    }
  });
});

describe("flood-fill regression detector", () => {
  it("flags an enemy sealed behind walls", () => {
    const sealed = ZoneDefinitionSchema.parse({
      id: "sealed",
      name: "Sealed",
      description: "",
      width: 5,
      height: 5,
      walls: [
        { x: 2, y: 0 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
        { x: 2, y: 3 },
        { x: 2, y: 4 },
      ],
      playerStart: { x: 0, y: 0 },
      exitTile: { x: 0, y: 4 },
      enemies: [
        {
          id: "trapped",
          name: "Trapped Warden",
          position: { x: 4, y: 2 },
          hp: 5,
          maxHp: 5,
          maxAp: 4,
          attack: { type: "melee", damage: "1d4", range: 1 },
        },
      ],
    });
    const reached = unlockAwareFloodFill(sealed);
    expect(reached.has(key(sealed.exitTile))).toBe(true);
    expect(reached.has(key(sealed.enemies[0].position))).toBe(false);
  });

  it("flags a softlocked zone whose lever is trapped behind the very gate it unlocks", () => {
    const softlocked = ZoneDefinitionSchema.parse({
      id: "softlocked_gate",
      name: "Softlocked Gate",
      description: "",
      width: 5,
      height: 5,
      walls: [
        { x: 2, y: 0 },
        { x: 2, y: 1 },
        { x: 2, y: 3 },
        { x: 2, y: 4 },
      ],
      playerStart: { x: 0, y: 2 },
      exitTile: { x: 4, y: 2 },
      doors: [
        {
          id: "locked_gate",
          name: "Locked Gate",
          x: 2,
          y: 2,
          locked: true,
          lockDifficulty: 0,
          linkedLeverId: "trapped_lever",
          isOpen: false,
        },
      ],
      levers: [
        {
          id: "trapped_lever",
          name: "Trapped Lever",
          x: 3,
          y: 2,
          targetDoorId: "locked_gate",
          pulled: false,
        },
      ],
    });
    const reached = unlockAwareFloodFill(softlocked);
    expect(reached.has(key(softlocked.exitTile))).toBe(false);
    expect(isInteractable(reached, softlocked.levers[0])).toBe(false);
  });
});

describe("assembleZoneList (pure registry)", () => {
  const zoneA = { id: "zone_a" };
  const zoneB = { id: "zone_b" };

  it("returns zones in manifest order and ignores index.json", () => {
    const result = assembleZoneList(
      { zones: ["zone_b", "zone_a"] },
      { "zone_a.json": zoneA, "zone_b.json": zoneB, "index.json": { zones: [] } }
    );
    expect(result).toEqual([zoneB, zoneA]);
  });

  it("rejects duplicate manifest ids", () => {
    expect(() =>
      assembleZoneList({ zones: ["zone_a", "zone_a"] }, { "zone_a.json": zoneA })
    ).toThrow(/Duplicate zone id "zone_a"/);
  });

  it("rejects manifest entries with no file", () => {
    expect(() => assembleZoneList({ zones: ["zone_a", "zone_b"] }, { "zone_a.json": zoneA })).toThrow(
      /zone_b\.json is missing/
    );
  });

  it("rejects files whose id does not match their file name", () => {
    expect(() => assembleZoneList({ zones: ["zone_a"] }, { "zone_a.json": zoneB })).toThrow(
      /declares id "zone_b"/
    );
    expect(() => assembleZoneList({ zones: ["zone_a"] }, { "zone_a.json": null })).toThrow(/declares id/);
  });

  it("rejects orphan zone files not registered in the manifest", () => {
    expect(() =>
      assembleZoneList({ zones: ["zone_a"] }, { "zone_a.json": zoneA, "zone_b.json": zoneB })
    ).toThrow(/Orphan zone file data\/zones\/zone_b\.json/);
  });

  it("rejects malformed manifests (empty, blank, or non-snake_case ids)", () => {
    expect(() => assembleZoneList({ zones: [] }, {})).toThrow();
    expect(() => assembleZoneList({}, {})).toThrow();
    expect(() => assembleZoneList({ zones: ["   "] }, {})).toThrow();
    expect(() => assembleZoneList({ zones: ["Bad-Zone"] }, {})).toThrow();
  });

  it("normalizes glob keys and paths to bare file names", () => {
    expect(toZoneFileName("../../data/zones/foundry_cellar.json")).toBe("foundry_cellar.json");
    expect(toZoneFileName("C:\\repo\\data\\zones\\wardens_gate.json")).toBe("wardens_gate.json");
    expect(toZoneFileName("plain.json")).toBe("plain.json");
    expect(getZoneFileName("smugglers_alcove")).toBe("smugglers_alcove.json");
  });
});

describe("0.36.0 scaled towns, outdoor combat zones & safe arrival buffers", () => {
  const byId = new Map(diskZones.map((zone) => [zone.id, zone]));

  it("verifies scaled dimensions (>= 30x30) for expanded frontier towns and outdoor combat zones", () => {
    const expectedMinSizes: ReadonlyArray<readonly [string, number, number]> = [
      ["ash_gate_camp", 30, 30],
      ["ashfall_outpost", 40, 40],
      ["foundry_courtyard", 36, 36],
      ["ashen_causeway", 40, 40],
    ];

    for (const [zoneId, minW, minH] of expectedMinSizes) {
      const zone = byId.get(zoneId);
      expect(zone, `missing zone ${zoneId}`).toBeDefined();
      if (!zone) continue;
      expect(zone.width, `${zoneId} width`).toBeGreaterThanOrEqual(minW);
      expect(zone.height, `${zoneId} height`).toBeGreaterThanOrEqual(minH);
    }
  });

  it("enforces safe aggro-free arrival buffers (>= 7 tiles outside aggroRadius & patrol loops) on expanded outdoor combat zones", () => {
    const DEFAULT_VISION_RADIUS = 7;
    const MIN_SAFE_BUFFER = 7;

    for (const zoneId of ["foundry_courtyard", "ashen_causeway"] as const) {
      const zone = byId.get(zoneId);
      expect(zone, `missing zone ${zoneId}`).toBeDefined();
      if (!zone) continue;

      const entrySpawns: Array<{ label: string; pos: Pos }> = [
        { label: "playerStart", pos: zone.playerStart },
        ...Object.entries(zone.spawns ?? {}).map(([label, pos]) => ({ label, pos })),
      ];
      expect(zone.enemies.length).toBeGreaterThan(0);

      for (const spawn of entrySpawns) {
        for (const enemy of zone.enemies) {
          const aggro = enemy.aggroRadius ?? DEFAULT_VISION_RADIUS;
          const minRequiredDist = aggro + MIN_SAFE_BUFFER;
          const checkPoints: Pos[] = [enemy.position, ...(enemy.patrolRoute ?? [])];
          for (const pt of checkPoints) {
            const dist = Math.hypot(pt.x - spawn.pos.x, pt.y - spawn.pos.y);
            expect(
              dist,
              `${zoneId}: enemy ${enemy.id} point (${pt.x},${pt.y}) is too close to entry spawn "${spawn.label}" (${spawn.pos.x},${spawn.pos.y}) — dist=${dist.toFixed(2)}, need >= ${minRequiredDist} (aggro ${aggro} + ${MIN_SAFE_BUFFER})`
            ).toBeGreaterThanOrEqual(minRequiredDist);
          }
        }
      }
    }
  });
});
