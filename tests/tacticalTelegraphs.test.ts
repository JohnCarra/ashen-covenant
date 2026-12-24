import { describe, expect, it } from "vitest";
import rawFactions from "../data/factions.json";
import rawSkills from "../data/skills.json";
import { rawZones } from "../src/data/zoneData";
import {
  createFactionCatalog,
  createGameSession,
  createGridMap,
  createSkillCatalog,
  createZoneCatalog,
  getSkillRangeTiles,
  getValidSkillTargets,
  manhattanDistance,
  type Combatant,
  type GameSessionState,
} from "../src/core";
import { isWallOccludingActor } from "../src/render/canvasRenderer";

const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const zoneCatalog = createZoneCatalog(rawZones);
const baseZone = Object.values(zoneCatalog)[0];

function buildTestSession(
  width: number,
  height: number,
  walls: readonly (readonly [number, number])[],
  units: readonly Combatant[]
): GameSessionState {
  const base = createGameSession(baseZone, factionCatalog, { seed: 42 });
  const grid = createGridMap(
    width,
    height,
    walls.map(([x, y]) => ({ x, y }))
  );
  const fog = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 2 as const)
  );
  return {
    ...base,
    mode: "combat",
    fog,
    selectedUnitId: units.find((u) => u.isPlayer)?.id ?? units[0]?.id ?? null,
    combat: {
      ...base.combat,
      activeSide: "player",
      grid,
      units,
    },
  };
}

function makeUnit(overrides: Partial<Combatant> & Pick<Combatant, "id" | "name" | "faction" | "position">): Combatant {
  return {
    hp: 30,
    maxHp: 30,
    currentAp: 10,
    maxAp: 10,
    attack: {
      range: 1,
      damage: "1d6+1",
      type: "physical",
      apCost: 3,
    },
    ...overrides,
  };
}

describe("getSkillRangeTiles", () => {
  it("returns melee range 1 diamond and marks only adjacent hostiles as valid targets", () => {
    const player = makeUnit({
      id: "player",
      name: "Shaper",
      faction: "player",
      isPlayer: true,
      position: { x: 4, y: 4 },
    });
    const enemyAdj = makeUnit({
      id: "enemy_adj",
      name: "Guard",
      faction: "enemy",
      position: { x: 5, y: 4 },
    });
    const enemyFar = makeUnit({
      id: "enemy_far",
      name: "Archer",
      faction: "enemy",
      position: { x: 6, y: 4 },
    });
    const allyAdj = makeUnit({
      id: "ally_adj",
      name: "Ash Hound",
      faction: "player",
      position: { x: 4, y: 5 },
    });
    const session = buildTestSession(
      10,
      10,
      [[3, 4]], // wall on west side excluded from walkable range tiles
      [player, enemyAdj, enemyFar, allyAdj]
    );

    const tiles = getSkillRangeTiles(session, "player", "melee_strike", skillCatalog);
    const byKey = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));

    expect(byKey.has("3,4")).toBe(false); // wall tile excluded
    expect(byKey.has("6,4")).toBe(false); // distance 2 excluded
    expect(tiles.length).toBe(4); // self + N(4,3) + E(5,4) + S(4,5)

    for (const tile of tiles) {
      expect(tile.inRange).toBe(true);
      expect(manhattanDistance(player.position, tile)).toBeLessThanOrEqual(1);
    }

    expect(byKey.get("5,4")?.isValidTarget).toBe(true);
    expect(byKey.get("4,5")?.isValidTarget).toBe(false);
    expect(byKey.get("4,4")?.isValidTarget).toBe(false);
    expect(byKey.get("4,3")?.isValidTarget).toBe(false);
  });

  it("returns ranged range 5 diamond and dims LoS-blocked tiles behind walls/pillars matching cast validation", () => {
    const player = makeUnit({
      id: "player",
      name: "Shaper",
      faction: "player",
      isPlayer: true,
      position: { x: 2, y: 5 },
    });
    const blockedEnemy = makeUnit({
      id: "enemy_blocked",
      name: "Arbalest",
      faction: "enemy",
      position: { x: 6, y: 5 },
    });
    const clearEnemy = makeUnit({
      id: "enemy_clear",
      name: "Warden",
      faction: "enemy",
      position: { x: 4, y: 3 },
    });
    const session = buildTestSession(
      12,
      12,
      [[4, 5]], // wall/pillar directly between player (2,5) and enemy (6,5)
      [player, blockedEnemy, clearEnemy]
    );

    const tiles = getSkillRangeTiles(session, "player", "cinder_bolt", skillCatalog);
    const byKey = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));

    expect(byKey.has("4,5")).toBe(false); // wall itself excluded
    expect(byKey.has("7,5")).toBe(true); // distance 5 included
    expect(byKey.has("8,5")).toBe(false); // distance 6 excluded

    // Behind wall at (4,5): inRange true, hasLineOfSight false, isValidTarget false
    expect(byKey.get("5,5")).toEqual({
      x: 5,
      y: 5,
      inRange: true,
      hasLineOfSight: false,
      isValidTarget: false,
    });
    expect(byKey.get("6,5")).toEqual({
      x: 6,
      y: 5,
      inRange: true,
      hasLineOfSight: false,
      isValidTarget: false,
    });

    // Clear enemy tile matches actual cast validation
    expect(byKey.get("4,3")).toEqual({
      x: 4,
      y: 3,
      inRange: true,
      hasLineOfSight: true,
      isValidTarget: true,
    });

    const castValid = getValidSkillTargets(session, "player", "cinder_bolt", skillCatalog);
    const validTargetKeys = tiles
      .filter((t) => t.isValidTarget)
      .map((t) => `${t.x},${t.y}`)
      .sort();
    const castValidKeys = castValid.tiles
      .map((t) => `${t.x},${t.y}`)
      .sort();
    expect(validTargetKeys).toEqual(castValidKeys);
  });

  it("ignores walls for skills with requiresLoS = false", () => {
    const customCatalog = {
      ...skillCatalog,
      pierce_hex: {
        ...skillCatalog.cinder_bolt,
        id: "pierce_hex",
        name: "Pierce Hex",
        slot: 9,
        requiresLoS: false,
        range: 4,
      },
    };
    const player = makeUnit({
      id: "player",
      name: "Shaper",
      faction: "player",
      isPlayer: true,
      position: { x: 2, y: 2 },
    });
    const enemy = makeUnit({
      id: "enemy_behind",
      name: "Guard",
      faction: "enemy",
      position: { x: 5, y: 2 },
    });
    const session = buildTestSession(10, 10, [[3, 2]], [player, enemy]);

    const tiles = getSkillRangeTiles(session, "player", "pierce_hex", customCatalog);
    const targetTile = tiles.find((t) => t.x === 5 && t.y === 2);
    expect(targetTile).toEqual({
      x: 5,
      y: 2,
      inRange: true,
      hasLineOfSight: true,
      isValidTarget: true,
    });
  });

  it("marks self and living allies in LoS (not enemies or dead allies) as valid targets for support skills", () => {
    const player = makeUnit({
      id: "player",
      name: "Shaper",
      faction: "player",
      isPlayer: true,
      position: { x: 3, y: 3 },
    });
    const allyClear = makeUnit({
      id: "ally_clear",
      name: "Iron Sentinel",
      faction: "player",
      position: { x: 4, y: 4 },
    });
    const allyDead = makeUnit({
      id: "ally_dead",
      name: "Fallen Hound",
      faction: "player",
      hp: 0,
      position: { x: 3, y: 4 },
    });
    const allyBlocked = makeUnit({
      id: "ally_blocked",
      name: "Shale Crawler",
      faction: "player",
      position: { x: 6, y: 3 },
    });
    const enemy = makeUnit({
      id: "enemy",
      name: "Guard",
      faction: "enemy",
      position: { x: 2, y: 3 },
    });
    const session = buildTestSession(
      10,
      10,
      [[4, 3]],
      [player, allyClear, allyDead, allyBlocked, enemy]
    );

    const tiles = getSkillRangeTiles(session, "player", "mend_construct", skillCatalog);
    const byKey = new Map(tiles.map((t) => [`${t.x},${t.y}`, t]));

    expect(byKey.get("3,3")?.isValidTarget).toBe(true); // self
    expect(byKey.get("4,4")?.isValidTarget).toBe(true); // living ally in LoS
    expect(byKey.get("3,4")?.isValidTarget).toBe(false); // dead ally
    expect(byKey.get("2,3")?.isValidTarget).toBe(false); // enemy
    // mend_construct in data/skills.json has requiresLoS: false, so walls do not block it
    expect(byKey.get("6,3")?.hasLineOfSight).toBe(true);
    expect(byKey.get("6,3")?.isValidTarget).toBe(true);

    // When a support skill requires LoS, allies behind walls are blocked
    const losSupportCatalog = {
      ...skillCatalog,
      mend_los: {
        ...skillCatalog.mend_construct,
        id: "mend_los",
        slot: 8,
        requiresLoS: true,
      },
    };
    const losTiles = getSkillRangeTiles(session, "player", "mend_los", losSupportCatalog);
    const losByKey = new Map(losTiles.map((t) => [`${t.x},${t.y}`, t]));
    expect(losByKey.get("6,3")?.hasLineOfSight).toBe(false);
    expect(losByKey.get("6,3")?.isValidTarget).toBe(false);
  });

  it("supports construct primary skills without requiring skillCatalog", () => {
    const construct = makeUnit({
      id: "c_1",
      name: "Ash Golem",
      faction: "player",
      isPlayer: false,
      position: { x: 0, y: 0 }, // corner clamping check
      attack: {
        range: 2,
        damage: "2d4",
        type: "fire",
        apCost: 4,
      },
    });
    const enemy = makeUnit({
      id: "e_1",
      name: "Guard",
      faction: "enemy",
      position: { x: 2, y: 0 },
    });
    const session = buildTestSession(6, 6, [], [construct, enemy]);

    const tiles = getSkillRangeTiles(session, "c_1", "primary_c_1");
    expect(tiles.every((t) => t.x >= 0 && t.y >= 0)).toBe(true);
    expect(tiles.find((t) => t.x === 2 && t.y === 0)?.isValidTarget).toBe(true);
  });

  it("returns empty array for missing caster, dead caster, unknown skill, or missing catalog", () => {
    const deadPlayer = makeUnit({
      id: "player",
      name: "Shaper",
      faction: "player",
      isPlayer: true,
      hp: 0,
      position: { x: 2, y: 2 },
    });
    const session = buildTestSession(6, 6, [], [deadPlayer]);

    expect(getSkillRangeTiles(session, "ghost", "cinder_bolt", skillCatalog)).toEqual([]);
    expect(getSkillRangeTiles(session, "player", "cinder_bolt", skillCatalog)).toEqual([]);

    const aliveSession = buildTestSession(
      6,
      6,
      [],
      [{ ...deadPlayer, hp: 30 }]
    );
    expect(getSkillRangeTiles(aliveSession, "player", "unknown_skill", skillCatalog)).toEqual([]);
    expect(getSkillRangeTiles(aliveSession, "player", "cinder_bolt")).toEqual([]);
  });
});

describe("isWallOccludingActor", () => {
  it("fades walls when a living visible actor stands behind them within 2 isometric tiles", () => {
    expect(isWallOccludingActor(5, 5, [{ x: 4, y: 4 }])).toBe(true);
    expect(isWallOccludingActor(5, 5, [{ x: 4, y: 5 }])).toBe(true);
    expect(isWallOccludingActor(5, 5, [{ x: 5, y: 4 }])).toBe(true);
    expect(isWallOccludingActor(5, 5, [{ x: 3, y: 3 }])).toBe(true);
    expect(isWallOccludingActor(5, 5, [{ x: 3, y: 4 }])).toBe(true);
    expect(isWallOccludingActor(5, 5, [{ x: 4, y: 3 }])).toBe(true);
    // Interpolated fractional position during walk
    expect(isWallOccludingActor(5, 5, [{ x: 3.6, y: 4.2 }])).toBe(true);
  });

  it("does not fade walls when actors stand in front, on the tile, or beyond 2 tiles", () => {
    expect(isWallOccludingActor(5, 5, [])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 5, y: 5 }])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 6, y: 5 }])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 5, y: 6 }])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 6, y: 6 }])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 2, y: 5 }])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 5, y: 2 }])).toBe(false);
    expect(isWallOccludingActor(5, 5, [{ x: 2, y: 2 }])).toBe(false);
  });

  it("respects actorCount when reading from a pooled actor array", () => {
    const pooled = [
      { x: 10, y: 10 },
      { x: 4, y: 4 },
    ];
    expect(isWallOccludingActor(5, 5, pooled, 1)).toBe(false);
    expect(isWallOccludingActor(5, 5, pooled, 2)).toBe(true);
  });
});
