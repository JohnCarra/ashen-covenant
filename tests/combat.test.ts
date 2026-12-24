import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import {
  bindConstruct,
  createBindingState,
  createCombatState,
  createCombatantFromConstruct,
  createConstructCatalog,
  createGridMap,
  endTurn,
  getCombatOutcome,
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
  moveUnit,
  attackArea,
  attackUnit,
  type Combatant,
} from "../src/core";

const catalog = createConstructCatalog(rawConstructs);

function makePlayer(overrides: Partial<Combatant> = {}): Combatant {
  return {
    id: "player",
    name: "Artificer",
    faction: "player",
    isPlayer: true,
    position: { x: 0, y: 1 },
    hp: 50,
    maxHp: 50,
    currentAp: 6,
    maxAp: 6,
    initiative: 6,
    armor: 0,
    accuracy: 0,
    evasion: 0,
    critChance: 0,
    critMultiplier: 1.5,
    attack: {
      type: "melee",
      damage: "10",
      range: 1,
      apCost: 5,
      guaranteedHit: true,
    },
    ...overrides,
  };
}

function makeEnemy(overrides: Partial<Combatant> = {}): Combatant {
  return {
    id: "enemy_1",
    name: "Raider",
    faction: "enemy",
    position: { x: 4, y: 1 },
    hp: 30,
    maxHp: 30,
    currentAp: 5,
    maxAp: 5,
    initiative: 5,
    armor: 0,
    accuracy: 0,
    evasion: 0,
    critChance: 0,
    critMultiplier: 1.5,
    attack: {
      type: "melee",
      damage: "10",
      range: 1,
      apCost: 5,
      guaranteedHit: true,
    },
    ...overrides,
  };
}

describe("createCombatState and turn order", () => {
  it("picks opening side by average initiative with ties favoring player", () => {
    const grid = createGridMap(6, 3);
    const binding = createBindingState();

    const tied = createCombatState({
      grid,
      bindingState: binding,
      units: [
        makePlayer({ initiative: 5 }),
        makeEnemy({ initiative: 5 }),
      ],
    });
    expect(tied.startingSide).toBe("player");
    expect(tied.activeSide).toBe("player");

    const enemyFast = createCombatState({
      grid,
      bindingState: binding,
      units: [
        makePlayer({ initiative: 4 }),
        makeEnemy({ initiative: 8 }),
      ],
    });
    expect(enemyFast.startingSide).toBe("enemy");

    const forcedPlayer = createCombatState({
      grid,
      bindingState: binding,
      startingSide: "player",
      units: [
        makePlayer({ initiative: 4 }),
        makeEnemy({ initiative: 8 }),
      ],
    });
    expect(forcedPlayer.startingSide).toBe("player");
  });

  it("switches sides, increments round on wrap, and refreshes AP for living units only", () => {
    const grid = createGridMap(6, 3);
    const state = createCombatState({
      grid,
      bindingState: createBindingState(),
      units: [
        makePlayer({ currentAp: 1, maxAp: 6 }),
        makeEnemy({ currentAp: 0, maxAp: 5 }),
      ],
    });

    const t2 = endTurn(state);
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    expect(t2.state.activeSide).toBe("enemy");
    expect(t2.state.round).toBe(1);
    expect(t2.state.units.find((u) => u.id === "enemy_1")?.currentAp).toBe(5);

    const t3 = endTurn(t2.state);
    expect(t3.ok).toBe(true);
    if (!t3.ok) return;
    expect(t3.state.activeSide).toBe("player");
    expect(t3.state.round).toBe(2);
    expect(t3.state.units.find((u) => u.id === "player")?.currentAp).toBe(6);
  });

  it("rejects duplicate IDs, out-of-bounds, wall spawns, and overlapping living units", () => {
    const grid = createGridMap(5, 3, [{ x: 2, y: 0 }]);
    const binding = createBindingState();

    expect(() =>
      createCombatState({
        grid,
        bindingState: binding,
        units: [makePlayer({ id: "dup" }), makeEnemy({ id: "dup" })],
      })
    ).toThrow(RangeError);
    expect(() =>
      createCombatState({
        grid,
        bindingState: binding,
        units: [makePlayer({ position: { x: 9, y: 0 } })],
      })
    ).toThrow(RangeError);
    expect(() =>
      createCombatState({
        grid,
        bindingState: binding,
        units: [makePlayer({ position: { x: 2, y: 0 } })],
      })
    ).toThrow(RangeError);
    expect(() =>
      createCombatState({
        grid,
        bindingState: binding,
        units: [
          makePlayer({ position: { x: 1, y: 1 } }),
          makeEnemy({ position: { x: 1, y: 1 } }),
        ],
      })
    ).toThrow(RangeError);
  });
});

describe("movement and doorway blocking", () => {
  it("blocks movement through a doorway occupied by a single living construct", () => {
    const grid = createGridMap(5, 3, [
      { x: 2, y: 0 },
      { x: 2, y: 2 },
    ]);
    const bound = bindConstruct(createBindingState(), catalog, "ironback_boar");
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const boar = createCombatantFromConstruct({
      id: "boar",
      boundConstruct: bound.construct,
      template: catalog.ironback_boar,
      position: { x: 2, y: 1 },
    });

    const state = createCombatState({
      grid,
      bindingState: bound.state,
      startingSide: "enemy",
      units: [
        makePlayer({ position: { x: 0, y: 1 } }),
        boar,
        makeEnemy({ position: { x: 3, y: 1 }, maxAp: 5, currentAp: 5 }),
      ],
    });

    expect(moveUnit(state, "enemy_1", { x: 1, y: 1 })).toMatchObject({
      ok: false,
      error: { code: "PATH_BLOCKED" },
    });
    expect(moveUnit(state, "enemy_1", { x: 2, y: 1 })).toMatchObject({
      ok: false,
      error: { code: "TILE_BLOCKED" },
    });
  });

  it("allows moving through dead units and deducts exact BFS step AP", () => {
    const grid = createGridMap(5, 3, [
      { x: 2, y: 0 },
      { x: 2, y: 2 },
    ]);
    const state = createCombatState({
      grid,
      bindingState: createBindingState(),
      units: [
        makePlayer({ position: { x: 0, y: 1 }, currentAp: 5, maxAp: 5 }),
        makeEnemy({ id: "corpse", position: { x: 2, y: 1 }, hp: 0 }),
        makeEnemy({ id: "enemy_2", position: { x: 4, y: 2 } }),
      ],
    });

    const moved = moveUnit(state, "player", { x: 4, y: 1 });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.apSpent).toBe(4);
    expect(moved.state.units.find((u) => u.id === "player")?.currentAp).toBe(1);
    expect(
      moveUnit(moved.state, "player", { x: 2, y: 1 })
    ).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_AP" },
    });
  });
});

describe("attacks, AP, LoS, friendly fire, AoE, and combat math", () => {
  it("allows shooting past an ally meat shield and respects wall LoS vs ignoresWalls", () => {
    const grid = createGridMap(6, 3, [
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
    const bound = bindConstruct(createBindingState(), catalog, "lantern_wisp");
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const wisp = createCombatantFromConstruct({
      id: "wisp",
      boundConstruct: bound.construct,
      template: catalog.lantern_wisp,
      position: { x: 0, y: 1 },
    });
    const shield = makePlayer({
      id: "shield",
      isPlayer: false,
      position: { x: 1, y: 1 },
    });
    const enemyBehindAlly = makeEnemy({
      id: "enemy_open",
      position: { x: 4, y: 1 },
      hp: 40,
      maxHp: 40,
    });
    const enemyBehindWall = makeEnemy({
      id: "enemy_wall",
      position: { x: 4, y: 0 },
      hp: 40,
      maxHp: 40,
    });

    const state = createCombatState({
      grid,
      bindingState: bound.state,
      units: [
        makePlayer({ position: { x: 0, y: 2 } }),
        wisp,
        shield,
        enemyBehindAlly,
        enemyBehindWall,
      ],
    });

    // Ranged attack shoots right past ally meat shield, leaving 5 AP (8 - 3)
    const shot = attackUnit(state, "wisp", "enemy_open", {
      ...wisp.attack,
      guaranteedHit: true,
    });
    expect(shot.ok).toBe(true);
    if (!shot.ok) return;
    expect(shot.result.hit).toBe(true);
    expect(shot.state.units.find((u) => u.id === "wisp")?.currentAp).toBe(5);

    // Physical/normal ranged attack blocked by wall at (2, 0)
    expect(
      attackUnit(state, "wisp", "enemy_wall", {
        ...wisp.attack,
        guaranteedHit: true,
      })
    ).toMatchObject({
      ok: false,
      error: { code: "NO_LINE_OF_SIGHT" },
    });

    // Transcendent magic with ignoresWalls bypasses wall
    const magicShot = attackUnit(state, "wisp", "enemy_wall", {
      type: "magic",
      damage: "8",
      range: 5,
      apCost: 5,
      ignoresWalls: true,
      guaranteedHit: true,
    });
    expect(magicShot.ok).toBe(true);
  });

  it("applies ironback_boar 4 AP attack cost (leaving 4 AP out of 8) and still blocks over-budget moves", () => {
    const grid = createGridMap(4, 3);
    const bound = bindConstruct(createBindingState(), catalog, "ironback_boar");
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const boar = createCombatantFromConstruct({
      id: "boar",
      boundConstruct: bound.construct,
      template: catalog.ironback_boar,
      position: { x: 1, y: 1 },
    });

    const state = createCombatState({
      grid,
      bindingState: bound.state,
      units: [
        makePlayer({ position: { x: 0, y: 0 } }),
        boar,
        makeEnemy({ position: { x: 2, y: 1 }, hp: 50, maxHp: 50 }),
      ],
    });

    const hit = attackUnit(state, "boar", "enemy_1", {
      ...boar.attack,
      guaranteedHit: true,
    });
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.state.units.find((u) => u.id === "boar")?.currentAp).toBe(4);
    const hit2 = attackUnit(hit.state, "boar", "enemy_1", {
      ...boar.attack,
      guaranteedHit: true,
    });
    expect(hit2.ok).toBe(true);
    if (!hit2.ok) return;
    expect(hit2.state.units.find((u) => u.id === "boar")?.currentAp).toBe(0);
    expect(moveUnit(hit2.state, "boar", { x: 1, y: 0 })).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_AP" },
    });
  });

  it("applies crits, armor mitigation with minimum 1 damage, and deterministic misses", () => {
    const grid = createGridMap(4, 3);
    const baseState = createCombatState({
      grid,
      bindingState: createBindingState(),
      seed: 42,
      units: [
        makePlayer({
          position: { x: 0, y: 1 },
          critChance: 100,
          critMultiplier: 1.5,
          attack: {
            type: "melee",
            damage: "10",
            range: 1,
            apCost: 5,
            guaranteedHit: true,
          },
        }),
        makeEnemy({
          position: { x: 1, y: 1 },
          hp: 50,
          maxHp: 50,
          armor: 4,
        }),
      ],
    });

    const crit = attackUnit(baseState, "player", "enemy_1");
    expect(crit.ok).toBe(true);
    if (!crit.ok) return;
    expect(crit.result.critical).toBe(true);
    expect(crit.result.rawDamage).toBe(15);
    expect(crit.result.finalDamage).toBe(11);

    // Armor higher than damage still deals minimum 1 damage on hit
    const chipState = createCombatState({
      grid,
      bindingState: createBindingState(),
      units: [
        makePlayer({ position: { x: 0, y: 1 } }),
        makeEnemy({ position: { x: 1, y: 1 }, armor: 999 }),
      ],
    });
    const chip = attackUnit(chipState, "player", "enemy_1");
    expect(chip.ok).toBe(true);
    if (!chip.ok) return;
    expect(chip.result.finalDamage).toBe(1);

    // Very high evasion clamps hit chance to 5% (produces both misses and rare hits)
    let sawMiss = false;
    let sawHit = false;
    for (let seed = 1; seed <= 100 && !(sawMiss && sawHit); seed++) {
      const evasive = createCombatState({
        grid,
        bindingState: createBindingState(),
        seed,
        units: [
          makePlayer({
            position: { x: 0, y: 1 },
            accuracy: 0,
            attack: {
              type: "melee",
              damage: "10",
              range: 1,
              apCost: 5,
            },
          }),
          makeEnemy({ position: { x: 1, y: 1 }, evasion: 500 }),
        ],
      });
      const attempt = attackUnit(evasive, "player", "enemy_1");
      expect(attempt.ok).toBe(true);
      if (!attempt.ok) return;
      if (attempt.result.hit) {
        sawHit = true;
      } else {
        sawMiss = true;
        expect(attempt.result.finalDamage).toBe(0);
      }
    }
    expect(sawMiss).toBe(true);
    expect(sawHit).toBe(true);
  });

  it("blocks single-target friendly fire by default", () => {
    const grid = createGridMap(4, 3);
    const state = createCombatState({
      grid,
      bindingState: createBindingState(),
      units: [
        makePlayer({ position: { x: 0, y: 1 } }),
        makePlayer({ id: "ally", isPlayer: false, position: { x: 1, y: 1 } }),
        makeEnemy({ position: { x: 3, y: 1 } }),
      ],
    });

    expect(attackUnit(state, "player", "ally")).toMatchObject({
      ok: false,
      error: { code: "SAME_FACTION_TARGET" },
    });
  });

  it("AoE hits allies and enemies in radius and auto-releases Soul-Breath on construct death", () => {
    const grid = createGridMap(6, 3);
    const bound = bindConstruct(
      createBindingState({ maxSoulBreath: 100 }),
      catalog,
      "lantern_wisp"
    );
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const wisp = createCombatantFromConstruct({
      id: "wisp",
      boundConstruct: bound.construct,
      template: catalog.lantern_wisp,
      position: { x: 3, y: 1 },
    });

    const state = createCombatState({
      grid,
      bindingState: bound.state,
      units: [
        makePlayer({ position: { x: 0, y: 1 } }),
        wisp,
        makeEnemy({ position: { x: 4, y: 1 }, hp: 15, maxHp: 15 }),
      ],
    });

    expect(getReservedSoulBreath(state.bindingState)).toBe(30);
    expect(getEffectiveMaxSoulBreath(state.bindingState)).toBe(70);
    expect(state.bindingState.currentSoulBreath).toBe(70);

    const aoe = attackArea(state, "player", { x: 3, y: 1 }, 1, {
      type: "magic",
      damage: "30",
      range: 5,
      apCost: 5,
      guaranteedHit: true,
    });

    expect(aoe.ok).toBe(true);
    if (!aoe.ok) return;

    expect(aoe.results).toHaveLength(2);
    expect(aoe.results.find((r) => r.targetId === "wisp")?.killed).toBe(true);
    expect(
      aoe.results.find((r) => r.targetId === "wisp")?.releasedBoundInstanceId
    ).toBe("construct_1");
    expect(aoe.results.find((r) => r.targetId === "enemy_1")?.killed).toBe(true);

    // Soul-Breath unlocked back to 100 effective max, NOT auto-restored (stays 70)
    expect(getReservedSoulBreath(aoe.state.bindingState)).toBe(0);
    expect(getEffectiveMaxSoulBreath(aoe.state.bindingState)).toBe(100);
    expect(aoe.state.bindingState.currentSoulBreath).toBe(70);
    expect(aoe.outcome).toBe("victory");
  });

  it("auto-releases bound construct Soul-Breath on enemy single-target kill and detects defeat", () => {
    const grid = createGridMap(4, 3);
    const bound = bindConstruct(
      createBindingState({ maxSoulBreath: 100 }),
      catalog,
      "clay_hound"
    );
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const hound = createCombatantFromConstruct({
      id: "hound",
      boundConstruct: bound.construct,
      template: catalog.clay_hound,
      position: { x: 1, y: 1 },
    });

    const state = createCombatState({
      grid,
      bindingState: bound.state,
      startingSide: "enemy",
      units: [
        makePlayer({ position: { x: 0, y: 1 }, hp: 5, maxHp: 50 }),
        hound,
        makeEnemy({
          position: { x: 1, y: 0 },
          attack: {
            type: "melee",
            damage: "50",
            range: 2,
            apCost: 5,
            guaranteedHit: true,
          },
        }),
      ],
    });

    const killHound = attackUnit(state, "enemy_1", "hound");
    expect(killHound.ok).toBe(true);
    if (!killHound.ok) return;
    expect(killHound.result.killed).toBe(true);
    expect(getReservedSoulBreath(killHound.state.bindingState)).toBe(0);
    expect(getEffectiveMaxSoulBreath(killHound.state.bindingState)).toBe(100);
    expect(killHound.state.bindingState.currentSoulBreath).toBe(75);
    expect(killHound.outcome).toBe("ongoing");

    // Player dies even if another ally exists → defeat & COMBAT_ENDED
    const withSurvivor = createCombatState({
      grid,
      bindingState: killHound.state.bindingState,
      startingSide: "enemy",
      units: [
        makePlayer({ position: { x: 0, y: 1 }, hp: 5, maxHp: 50 }),
        makePlayer({ id: "ally", isPlayer: false, position: { x: 3, y: 2 } }),
        makeEnemy({
          position: { x: 1, y: 1 },
          attack: {
            type: "melee",
            damage: "50",
            range: 1,
            apCost: 5,
            guaranteedHit: true,
          },
        }),
      ],
    });

    const killPlayer = attackUnit(withSurvivor, "enemy_1", "player");
    expect(killPlayer.ok).toBe(true);
    if (!killPlayer.ok) return;
    expect(getCombatOutcome(killPlayer.state)).toBe("defeat");
    expect(endTurn(killPlayer.state)).toMatchObject({
      ok: false,
      error: { code: "COMBAT_ENDED" },
    });
  });

  it("preserves immutability and JSON round-trip serialization", () => {
    const grid = createGridMap(5, 3);
    const initial = createCombatState({
      grid,
      bindingState: createBindingState(),
      seed: 123,
      units: [
        makePlayer({ position: { x: 0, y: 1 } }),
        makeEnemy({ position: { x: 4, y: 1 } }),
      ],
    });
    const before = structuredClone(initial);

    const moved = moveUnit(initial, "player", { x: 2, y: 1 });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    expect(initial).toEqual(before);
    expect(JSON.parse(JSON.stringify(moved.state))).toEqual(moved.state);
  });
});
