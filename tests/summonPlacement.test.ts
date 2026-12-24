import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import { rawZones } from "../src/data/zoneData";
import {
  DEFAULT_SUMMON_RANGE,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createGridMap,
  createZoneCatalog,
  getValidSummonTiles,
  positionsEqual,
  shapeConstructInSession,
  type Combatant,
  type GameSessionState,
  type Position,
  type ZoneNpc,
  type ZoneProp,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const zoneCatalog = createZoneCatalog(rawZones);
const baseZone = Object.values(zoneCatalog)[0];

function buildTestSession(options: {
  readonly width?: number;
  readonly height?: number;
  readonly walls?: readonly (readonly [number, number])[];
  readonly playerPos?: Position;
  readonly playerHp?: number;
  readonly extraUnits?: readonly Combatant[];
  readonly npcs?: readonly ZoneNpc[];
  readonly props?: readonly ZoneProp[];
}): GameSessionState {
  const width = options.width ?? 9;
  const height = options.height ?? 9;
  const playerPos = options.playerPos ?? { x: 4, y: 4 };
  const base = createGameSession(baseZone, factionCatalog, { seed: 77 });
  const basePlayer = base.combat.units.find((u) => u.isPlayer === true)!;
  const player: Combatant = {
    ...basePlayer,
    position: playerPos,
    hp: options.playerHp ?? basePlayer.hp,
  };
  const grid = createGridMap(
    width,
    height,
    (options.walls ?? []).map(([x, y]) => ({ x, y }))
  );
  const fog = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 2 as const)
  );
  return {
    ...base,
    mode: "combat",
    fog,
    npcs: options.npcs ?? [],
    props: options.props ?? [],
    selectedUnitId: player.id,
    combat: {
      ...base.combat,
      activeSide: "player",
      grid,
      units: [player, ...(options.extraUnits ?? [])],
    },
  };
}

function makeUnit(
  id: string,
  position: Position,
  faction: "player" | "enemy" = "enemy",
  hp = 20
): Combatant {
  return {
    id,
    name: id,
    faction,
    position,
    hp,
    maxHp: 20,
    currentAp: 6,
    maxAp: 6,
    attack: { type: "melee", damage: "1d4", range: 1, apCost: 3 },
  };
}

describe("targeted construct summon placement", () => {
  it("returns all 24 open tiles within default Chebyshev range 2 and respects custom ranges", () => {
    const session = buildTestSession({});
    const tiles = getValidSummonTiles(session);
    expect(DEFAULT_SUMMON_RANGE).toBe(2);
    expect(tiles).toHaveLength(24);
    expect(tiles.some((t) => positionsEqual(t, { x: 4, y: 4 }))).toBe(false);
    expect(tiles.some((t) => positionsEqual(t, { x: 2, y: 2 }))).toBe(true);
    expect(tiles.some((t) => positionsEqual(t, { x: 6, y: 6 }))).toBe(true);

    expect(getValidSummonTiles(session, 1)).toHaveLength(8);
    expect(getValidSummonTiles(session, 0)).toEqual([]);
    expect(getValidSummonTiles(session, -1)).toEqual([]);
    expect(getValidSummonTiles(session, Number.NaN)).toEqual([]);
  });

  it("clips valid summon tiles cleanly at map boundaries and returns empty when player is defeated", () => {
    const corner = buildTestSession({ playerPos: { x: 0, y: 0 } });
    const cornerTiles = getValidSummonTiles(corner);
    expect(cornerTiles).toHaveLength(8);
    for (const tile of cornerTiles) {
      expect(tile.x).toBeGreaterThanOrEqual(0);
      expect(tile.y).toBeGreaterThanOrEqual(0);
      expect(Math.max(tile.x, tile.y)).toBeLessThanOrEqual(2);
    }

    const dead = buildTestSession({ playerHp: 0 });
    expect(getValidSummonTiles(dead)).toEqual([]);
  });

  it("excludes living units, NPCs, and solid props while allowing corpses", () => {
    const session = buildTestSession({
      extraUnits: [
        makeUnit("guard_alive", { x: 5, y: 4 }, "enemy", 20),
        makeUnit("ally_alive", { x: 3, y: 4 }, "player", 20),
        makeUnit("guard_dead", { x: 4, y: 5 }, "enemy", 0),
      ],
      npcs: [
        {
          id: "npc_1",
          name: "Merchant",
          title: "Quartermaster",
          position: { x: 4, y: 3 },
          dialogueId: "veylan_intro",
        },
      ],
      props: [
        { id: "brazier_1", type: "brazier", position: { x: 5, y: 5 } },
        { id: "pedestal_1", type: "vial_pedestal", position: { x: 3, y: 3 } },
        { id: "chest_1", type: "chest", position: { x: 3, y: 5 } },
        { id: "door_1", type: "doorway", position: { x: 5, y: 3 } },
      ],
    });

    const keys = new Set(getValidSummonTiles(session).map((t) => `${t.x},${t.y}`));
    expect(keys.has("5,4")).toBe(false);
    expect(keys.has("3,4")).toBe(false);
    expect(keys.has("4,3")).toBe(false);
    expect(keys.has("5,5")).toBe(false);
    expect(keys.has("3,3")).toBe(false);
    expect(keys.has("3,5")).toBe(false);
    // Dead enemy tile and non-blocking doorway prop remain selectable
    expect(keys.has("4,5")).toBe(true);
    expect(keys.has("5,3")).toBe(true);
  });

  it("excludes wall tiles and walkable tiles blocked behind solid walls (no LoS)", () => {
    const session = buildTestSession({
      walls: [
        [5, 3],
        [5, 4],
        [5, 5],
      ],
    });

    const keys = new Set(getValidSummonTiles(session).map((t) => `${t.x},${t.y}`));
    expect(keys.has("5,4")).toBe(false);
    expect(keys.has("5,3")).toBe(false);
    expect(keys.has("5,5")).toBe(false);
    // Behind the wall at x=6 is walkable but has no LoS from (4,4)
    expect(keys.has("6,4")).toBe(false);
    expect(keys.has("6,3")).toBe(false);
    expect(keys.has("6,5")).toBe(false);
    // Open side remains summonable
    expect(keys.has("2,4")).toBe(true);
  });

  it("spawns construct at explicit valid targetTile and preserves Soul-Breath accounting", () => {
    const session = buildTestSession({});
    const beforeBreath = session.combat.bindingState.currentSoulBreath;
    const cost = constructCatalog.clay_hound.bindingCost;
    const target = { x: 6, y: 2 };

    const res = shapeConstructInSession(
      session,
      constructCatalog,
      "clay_hound",
      undefined,
      undefined,
      target
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const spawned = res.session.combat.units.find((u) => u.id === res.unitId);
    expect(spawned?.position).toEqual(target);
    expect(res.session.selectedUnitId).toBe(res.unitId);
    expect(res.session.combat.bindingState.currentSoulBreath).toBe(
      beforeBreath - cost
    );
    expect(res.session.factions.flags.first_construct_shaped).toBe(true);
  });

  it("rejects occupied, out-of-range, wall/no-LoS, out-of-bounds, and fractional targetTiles without spending Soul-Breath", () => {
    const session = buildTestSession({
      walls: [
        [5, 3],
        [5, 4],
        [5, 5],
      ],
      extraUnits: [makeUnit("blocker", { x: 3, y: 4 }, "enemy", 20)],
    });
    const beforeBreath = session.combat.bindingState.currentSoulBreath;
    const beforeCount = session.combat.units.length;

    const badTargets: readonly Position[] = [
      { x: 4, y: 4 }, // player's own tile
      { x: 3, y: 4 }, // occupied
      { x: 1, y: 4 }, // distance 3 (out of range)
      { x: 5, y: 4 }, // wall tile
      { x: 6, y: 4 }, // behind wall (no LoS)
      { x: -1, y: 4 }, // out of bounds
      { x: 4.5, y: 4 }, // non-integer
    ];

    for (const bad of badTargets) {
      const res = shapeConstructInSession(
        session,
        constructCatalog,
        "clay_hound",
        undefined,
        undefined,
        bad
      );
      expect(res.ok, `expected rejection for (${bad.x},${bad.y})`).toBe(false);
      if (res.ok) continue;
      expect(res.error.code).toBe("INVALID_SPAWN_TILE");
    }

    expect(session.combat.bindingState.currentSoulBreath).toBe(beforeBreath);
    expect(session.combat.units).toHaveLength(beforeCount);
  });

  it("preserves backward-compatible auto-spawn when targetTile is omitted", () => {
    const session = buildTestSession({});
    const res = shapeConstructInSession(session, constructCatalog, "clay_hound");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const spawned = res.session.combat.units.find((u) => u.id === res.unitId);
    expect(spawned).toBeDefined();
    expect(spawned?.position).not.toEqual({ x: 4, y: 4 });
    expect(
      Math.max(
        Math.abs(spawned!.position.x - 4),
        Math.abs(spawned!.position.y - 4)
      )
    ).toBeLessThanOrEqual(1);

    const boxed = buildTestSession({
      walls: [
        [3, 4],
        [5, 4],
        [4, 3],
        [4, 5],
      ],
    });
    const failed = shapeConstructInSession(boxed, constructCatalog, "clay_hound");
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.code).toBe("NO_SPAWN_TILE");
    }
  });
});
