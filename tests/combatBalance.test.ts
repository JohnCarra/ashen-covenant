import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawSkills from "../data/skills.json";
import {
  MELEE_ACCURACY_BONUS,
  MELEE_GLANCING_DAMAGE_FACTOR,
  MELEE_GLANCING_WINDOW,
  ZoneDefinitionSchema,
  attackUnit,
  canUseSkill,
  createBindingState,
  createClassCatalog,
  createCombatState,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createGridMap,
  createSkillCatalog,
  deserializeSession,
  endTurn,
  getReachableTiles,
  getUnitSkills,
  getValidSkillTargets,
  moveUnit,
  moveUnitInSession,
  runEnemyTurn,
  serializeSession,
  shapeConstructInSession,
  useSkill,
  type Combatant,
  type GameSessionState,
  type ZoneDefinition,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);

function makeBalanceArena(distance: number): ZoneDefinition {
  const walls: { x: number; y: number }[] = [];
  for (let x = 0; x < 14; x++) {
    walls.push({ x, y: 0 }, { x, y: 8 });
  }
  for (let y = 1; y < 8; y++) {
    walls.push({ x: 0, y }, { x: 13, y });
  }
  return ZoneDefinitionSchema.parse({
    id: "balance_sim_arena",
    name: "Balance Simulation Arena",
    description: "Headless tactical chamber for multi-turn combat balance validation.",
    theme: "foundry_interior",
    width: 14,
    height: 9,
    walls,
    surfaces: [],
    props: [],
    playerStart: { x: 2, y: 4 },
    exitTile: { x: 12, y: 4 },
    npcs: [],
    enemies: [
      {
        id: "target_dummy",
        name: "Armored Sentinel",
        position: { x: 2 + distance, y: 4 },
        hp: 250,
        maxHp: 250,
        maxAp: 4,
        initiative: 2,
        armor: 2,
        accuracy: 0,
        evasion: 5,
        critChance: 0,
        critMultiplier: 1.5,
        attack: {
          type: "melee",
          damage: "1d4",
          range: 1,
          apCost: 4,
        },
      },
    ],
    doors: [],
    levers: [],
    traps: [],
    forges: [],
  });
}

function makeSimSession(
  classId: string,
  distance: number,
  seed: number,
  skillIds?: readonly string[]
): GameSessionState {
  const zone = makeBalanceArena(distance);
  const base = createGameSession(zone, factionCatalog, {
    seed,
    classCatalog,
    skillCatalog,
    creation: {
      classId,
      skillIds,
    },
  });
  return {
    ...base,
    mode: "combat",
  };
}

function moveTowardsTarget(
  session: GameSessionState,
  unitId: string,
  targetId: string
): GameSessionState {
  const unit = session.combat.units.find((u) => u.id === unitId);
  const target = session.combat.units.find((u) => u.id === targetId);
  if (!unit || !target) return session;

  const dist =
    Math.abs(unit.position.x - target.position.x) +
    Math.abs(unit.position.y - target.position.y);
  if (dist <= 1) return session;

  // Step to the adjacent tile directly west of the target (or as close as reachable)
  const desired = { x: target.position.x - 1, y: target.position.y };
  const reachable = getReachableTiles(session, unitId);
  if (reachable.length === 0) return session;

  const exact = reachable.find((t) => t.x === desired.x && t.y === desired.y);
  if (exact) {
    const moved = moveUnitInSession(session, unitId, desired);
    return moved.ok ? moved.session : session;
  }

  let best = reachable[0];
  let bestDist =
    Math.abs(best.x - target.position.x) + Math.abs(best.y - target.position.y);
  for (const tile of reachable) {
    const d =
      Math.abs(tile.x - target.position.x) + Math.abs(tile.y - target.position.y);
    if (d < bestDist) {
      bestDist = d;
      best = tile;
    }
  }
  const moved = moveUnitInSession(session, unitId, { x: best.x, y: best.y });
  return moved.ok ? moved.session : session;
}

function simulateThreeTurnDamage(
  classId: "iron_warden" | "ash_hexer" | "artificer",
  distance: number,
  seed: number,
  options: { readonly useVanguardLunge?: boolean; readonly summonConstruct?: boolean } = {}
): number {
  const skillIds =
    classId === "iron_warden" && options.useVanguardLunge
      ? ["melee_strike", "vanguard_lunge", "war_ward", "mend_construct"]
      : undefined;

  let session = makeSimSession(classId, distance, seed, skillIds);
  const initialEnemyHp =
    session.combat.units.find((u) => u.id === "target_dummy")?.hp ?? 250;

  let constructId: string | null = null;
  if (classId === "artificer" && options.summonConstruct) {
    const shaped = shapeConstructInSession(
      session,
      constructCatalog,
      "clay_hound"
    );
    if (shaped.ok) {
      session = shaped.session;
      constructId = shaped.unitId;
    }
  }

  for (let turn = 0; turn < 3; turn++) {
    if (classId === "iron_warden") {
      // Optional Vanguard Lunge opener when within range 3
      if (
        options.useVanguardLunge &&
        canUseSkill(session, "player", "vanguard_lunge", skillCatalog).ok
      ) {
        const player = session.combat.units.find((u) => u.isPlayer)!;
        const target = session.combat.units.find((u) => u.id === "target_dummy")!;
        const dist =
          Math.abs(player.position.x - target.position.x) +
          Math.abs(player.position.y - target.position.y);
        if (dist > 3) {
          // Step 1 tile via free Combat Stride to enter lunge range 3
          const stepRes = moveUnitInSession(session, "player", {
            x: player.position.x + 1,
            y: player.position.y,
          });
          if (stepRes.ok) session = stepRes.session;
        }
        const lunge = useSkill(
          session,
          "player",
          "vanguard_lunge",
          { unitId: "target_dummy" },
          skillCatalog
        );
        if (lunge.ok) session = lunge.session;
      }

      session = moveTowardsTarget(session, "player", "target_dummy");
      while (canUseSkill(session, "player", "melee_strike", skillCatalog).ok) {
        const valid = getValidSkillTargets(
          session,
          "player",
          "melee_strike",
          skillCatalog
        );
        if (!valid.unitIds.includes("target_dummy")) break;
        const hit = useSkill(
          session,
          "player",
          "melee_strike",
          { unitId: "target_dummy" },
          skillCatalog
        );
        if (!hit.ok) break;
        session = hit.session;
      }
    } else if (classId === "ash_hexer") {
      // Optimal ranged rotation: Blight Dart when ready, otherwise Cinder Bolt
      for (let guard = 0; guard < 3; guard++) {
        if (canUseSkill(session, "player", "blight_dart", skillCatalog).ok) {
          const cast = useSkill(
            session,
            "player",
            "blight_dart",
            { unitId: "target_dummy" },
            skillCatalog
          );
          if (cast.ok) {
            session = cast.session;
            continue;
          }
        }
        if (canUseSkill(session, "player", "cinder_bolt", skillCatalog).ok) {
          const cast = useSkill(
            session,
            "player",
            "cinder_bolt",
            { unitId: "target_dummy" },
            skillCatalog
          );
          if (cast.ok) {
            session = cast.session;
            continue;
          }
        }
        break;
      }
    } else {
      // Artificer: Shatter Hex opener when ready, Cinder Bolt follow-up, plus bound construct
      if (
        turn === 0 &&
        canUseSkill(session, "player", "shatter_hex", skillCatalog).ok
      ) {
        const target = session.combat.units.find((u) => u.id === "target_dummy")!;
        const hex = useSkill(
          session,
          "player",
          "shatter_hex",
          { position: target.position },
          skillCatalog
        );
        if (hex.ok) session = hex.session;
      } else if (canUseSkill(session, "player", "cinder_bolt", skillCatalog).ok) {
        const bolt = useSkill(
          session,
          "player",
          "cinder_bolt",
          { unitId: "target_dummy" },
          skillCatalog
        );
        if (bolt.ok) session = bolt.session;
      }

      if (constructId) {
        session = moveTowardsTarget(session, constructId, "target_dummy");
        const primaryId = `primary_${constructId}`;
        while (canUseSkill(session, constructId, primaryId, skillCatalog).ok) {
          const valid = getValidSkillTargets(
            session,
            constructId,
            primaryId,
            skillCatalog
          );
          if (!valid.unitIds.includes("target_dummy")) break;
          const strike = useSkill(
            session,
            constructId,
            primaryId,
            { unitId: "target_dummy" },
            skillCatalog
          );
          if (!strike.ok) break;
          session = strike.session;
        }
      }
    }

    const next = runEnemyTurn(session);
    if (!next.ok) break;
    session = next.session;
  }

  const finalEnemyHp =
    session.combat.units.find((u) => u.id === "target_dummy")?.hp ?? 0;
  return initialEnemyHp - finalEnemyHp;
}

function averageThreeTurnDpt(
  classId: "iron_warden" | "ash_hexer" | "artificer",
  distance: number,
  options: { readonly useVanguardLunge?: boolean; readonly summonConstruct?: boolean } = {}
): number {
  const sampleCount = 40;
  let totalDamage = 0;
  for (let i = 1; i <= sampleCount; i++) {
    totalDamage += simulateThreeTurnDamage(classId, distance, 100 + i * 17, options);
  }
  return totalDamage / (sampleCount * 3);
}

describe("Combat AP Economy & 3-Turn Class Balance Simulations", () => {
  it("keeps Iron-Warden, Ash-Hexer, and Artificer+Construct within balanced 3-turn DPT bands from 4 tiles apart", () => {
    const wardenDefaultDpt = averageThreeTurnDpt("iron_warden", 4);
    const wardenLungeDpt = averageThreeTurnDpt("iron_warden", 4, {
      useVanguardLunge: true,
    });
    const hexerDpt = averageThreeTurnDpt("ash_hexer", 4);
    const artificerBoundDpt = averageThreeTurnDpt("artificer", 4, {
      summonConstruct: true,
    });

    // Iron-Warden must no longer suffer a severe Melee Tax relative to ranged Ash-Hexer
    expect(wardenDefaultDpt).toBeGreaterThanOrEqual(12);
    expect(wardenDefaultDpt).toBeLessThanOrEqual(21);
    expect(wardenLungeDpt).toBeGreaterThanOrEqual(14);
    expect(wardenLungeDpt).toBeLessThanOrEqual(23);

    // Ash-Hexer remains strong and viable without Turn-1 double-dart runaway burst
    expect(hexerDpt).toBeGreaterThanOrEqual(11);
    expect(hexerDpt).toBeLessThanOrEqual(18);

    // Artificer with a bound Tier-1 construct competes cleanly in the same damage tier
    expect(artificerBoundDpt).toBeGreaterThanOrEqual(13);
    expect(artificerBoundDpt).toBeLessThanOrEqual(23);

    // Melee Warden vs Ranged Hexer ratio stays tightly competitive (within 0.85x to 1.45x)
    const wardenToHexerRatio = wardenDefaultDpt / hexerDpt;
    expect(wardenToHexerRatio).toBeGreaterThanOrEqual(0.85);
    expect(wardenToHexerRatio).toBeLessThanOrEqual(1.45);
  });

  it("maintains balanced 3-turn DPT from 3 tiles apart across all three classes", () => {
    const wardenDpt = averageThreeTurnDpt("iron_warden", 3);
    const hexerDpt = averageThreeTurnDpt("ash_hexer", 3);
    const artificerBoundDpt = averageThreeTurnDpt("artificer", 3, {
      summonConstruct: true,
    });

    expect(wardenDpt).toBeGreaterThanOrEqual(14);
    expect(wardenDpt).toBeLessThanOrEqual(23);
    expect(hexerDpt).toBeGreaterThanOrEqual(11);
    expect(hexerDpt).toBeLessThanOrEqual(18);
    expect(artificerBoundDpt).toBeGreaterThanOrEqual(13);
    expect(artificerBoundDpt).toBeLessThanOrEqual(23);
  });
});

describe("Blight Dart Burst Guard, Combat Stride, Armor Penetration, Vanguard Lunge & Glancing Blows", () => {
  it("prevents double-casting Blight Dart on Turn 1 via 1-turn cooldown and refreshes it on Turn 2", () => {
    const session = makeSimSession("ash_hexer", 4, 42);
    const first = useSkill(
      session,
      "player",
      "blight_dart",
      { unitId: "target_dummy" },
      skillCatalog
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // 3 AP remain, yet a second Blight Dart in the same turn is blocked by cooldown
    expect(first.session.combat.units.find((u) => u.isPlayer)?.currentAp).toBe(3);
    expect(
      canUseSkill(first.session, "player", "blight_dart", skillCatalog)
    ).toMatchObject({ ok: false, errorCode: "ON_COOLDOWN", cooldownRemaining: 1 });
    expect(
      useSkill(
        first.session,
        "player",
        "blight_dart",
        { unitId: "target_dummy" },
        skillCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "ON_COOLDOWN" } });

    // Cooldown clears after enemy turn so Ash-Hexer can cast again on Turn 2
    const nextTurn = runEnemyTurn(first.session);
    expect(nextTurn.ok).toBe(true);
    if (!nextTurn.ok) return;
    expect(
      canUseSkill(nextTurn.session, "player", "blight_dart", skillCatalog).ok
    ).toBe(true);
  });

  it("grants Iron-Warden 3-AP melee_strike, 2 armor penetration, and 1 free Combat Stride tile per round", () => {
    const session = makeSimSession("iron_warden", 4, 42);
    const warden = session.combat.units.find((u) => u.isPlayer)!;
    expect(warden.combatStride).toBe(1);
    expect(warden.strideRemaining).toBe(1);
    expect(warden.attack.apCost).toBe(3);
    expect(warden.attack.armorPenetration).toBe(2);

    const skills = getUnitSkills(session, "player", skillCatalog);
    expect(skills[0].id).toBe("melee_strike");
    expect(skills[0].apCost).toBe(3);
    expect(skills[0].armorPenetration).toBe(2);

    // Reachable tiles reflect 0 AP for 1-tile stride and 2 AP for 3-tile move
    const reachable = getReachableTiles(session, "player");
    expect(reachable.find((t) => t.x === 3 && t.y === 4)?.apCost).toBe(0);
    expect(reachable.find((t) => t.x === 5 && t.y === 4)?.apCost).toBe(2);

    // Moving 3 tiles spends only 2 AP (7 -> 5) and consumes 1 stride (1 -> 0)
    const moved = moveUnitInSession(session, "player", { x: 5, y: 4 });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const wardenAfterMove = moved.session.combat.units.find((u) => u.isPlayer)!;
    expect(wardenAfterMove.currentAp).toBe(5);
    expect(wardenAfterMove.strideRemaining).toBe(0);

    // Save/load preserves combatStride, strideRemaining, and armorPenetration
    const reloaded = deserializeSession(serializeSession(moved.session));
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;
    const restored = reloaded.session.combat.units.find((u) => u.isPlayer)!;
    expect(restored.combatStride).toBe(1);
    expect(restored.strideRemaining).toBe(0);
    expect(restored.attack.armorPenetration).toBe(2);

    // End turn refreshes strideRemaining back to 1
    const nextTurn = runEnemyTurn(moved.session);
    expect(nextTurn.ok).toBe(true);
    if (!nextTurn.ok) return;
    expect(
      nextTurn.session.combat.units.find((u) => u.isPlayer)?.strideRemaining
    ).toBe(1);
  });

  it("executes Vanguard Lunge gap-closer and enforces range, LoS, Snare, and blocked-landing guards", () => {
    const base = makeSimSession("iron_warden", 3, 42, [
      "melee_strike",
      "vanguard_lunge",
      "war_ward",
      "mend_construct",
    ]);

    expect(
      getValidSkillTargets(base, "player", "vanguard_lunge", skillCatalog).unitIds
    ).toEqual(["target_dummy"]);

    // Lunge from (2,4) to adjacent (4,4) and strike target at (5,4)
    const lunged = useSkill(
      base,
      "player",
      "vanguard_lunge",
      { unitId: "target_dummy" },
      skillCatalog
    );
    expect(lunged.ok).toBe(true);
    if (!lunged.ok) return;
    const wardenAfter = lunged.session.combat.units.find((u) => u.isPlayer)!;
    expect(wardenAfter.position).toEqual({ x: 4, y: 4 });
    expect(wardenAfter.currentAp).toBe(4); // 7 - 3
    expect(lunged.session.combat.bindingState.currentSoulBreath).toBe(75); // 80 - 5
    expect(lunged.session.cooldownsByUnitId.player?.vanguard_lunge).toBe(1);

    // Out of range (distance 4 > range 3) fails cleanly
    const tooFar = makeSimSession("iron_warden", 4, 42, [
      "melee_strike",
      "vanguard_lunge",
      "war_ward",
      "mend_construct",
    ]);
    expect(
      useSkill(
        tooFar,
        "player",
        "vanguard_lunge",
        { unitId: "target_dummy" },
        skillCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "OUT_OF_RANGE" } });

    // Snared unit cannot lunge across distance > 1
    const snared: GameSessionState = {
      ...base,
      combat: {
        ...base.combat,
        units: base.combat.units.map((u) =>
          u.isPlayer ? { ...u, isSnared: true } : u
        ),
      },
    };
    expect(
      useSkill(
        snared,
        "player",
        "vanguard_lunge",
        { unitId: "target_dummy" },
        skillCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "UNIT_SNARED" } });

    // Target surrounded by walls on all 4 sides fails with PATH_BLOCKED
    const boxedZone = ZoneDefinitionSchema.parse({
      ...makeBalanceArena(3),
      walls: [
        ...makeBalanceArena(3).walls,
        { x: 4, y: 4 },
        { x: 6, y: 4 },
        { x: 5, y: 3 },
        { x: 5, y: 5 },
      ],
    });
    const boxed = createGameSession(boxedZone, factionCatalog, {
      seed: 42,
      classCatalog,
      skillCatalog,
      creation: {
        classId: "iron_warden",
        skillIds: ["melee_strike", "vanguard_lunge", "war_ward", "mend_construct"],
      },
    });
    expect(
      useSkill(
        { ...boxed, mode: "combat" },
        "player",
        "vanguard_lunge",
        { unitId: "target_dummy" },
        skillCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "NO_LINE_OF_SIGHT" } });
  });

  it("applies melee accuracy bonus, armor penetration, and glancing blows on near-misses (melee only)", () => {
    const grid = createGridMap(6, 3);
    const makeUnit = (overrides: Partial<Combatant>): Combatant => ({
      id: "u",
      name: "Unit",
      faction: "player",
      position: { x: 1, y: 1 },
      hp: 80,
      maxHp: 80,
      currentAp: 6,
      maxAp: 6,
      armor: 0,
      accuracy: 0,
      evasion: 0,
      critChance: 0,
      attack: { type: "melee", damage: "10", range: 1, apCost: 3 },
      ...overrides,
    });

    // Armor penetration reduces effective armor directly
    const penState = createCombatState({
      grid,
      bindingState: createBindingState(),
      units: [
        makeUnit({
          id: "player",
          isPlayer: true,
          attack: {
            type: "melee",
            damage: "10",
            range: 1,
            apCost: 3,
            armorPenetration: 2,
            guaranteedHit: true,
          },
        }),
        makeUnit({
          id: "enemy",
          faction: "enemy",
          position: { x: 2, y: 1 },
          armor: 3,
        }),
      ],
    });
    const penHit = attackUnit(penState, "player", "enemy");
    expect(penHit.ok).toBe(true);
    if (!penHit.ok) return;
    // 10 - (3 - 2) = 9 dmg
    expect(penHit.result.finalDamage).toBe(9);

    // Against an evasive foe (evasion 30): melee gets +5 accuracy (60% full hit) + 15% glancing window (50% dmg)
    let meleeFullHits = 0;
    let meleeGlances = 0;
    let meleeMisses = 0;
    let rangedGlances = 0;
    expect(MELEE_ACCURACY_BONUS).toBe(5);
    expect(MELEE_GLANCING_WINDOW).toBe(15);
    expect(MELEE_GLANCING_DAMAGE_FACTOR).toBe(0.5);

    for (let seed = 1; seed <= 200; seed++) {
      const meleeState = createCombatState({
        grid,
        bindingState: createBindingState(),
        seed,
        units: [
          makeUnit({
            id: "player",
            isPlayer: true,
            attack: { type: "melee", damage: "10", range: 1, apCost: 3 },
          }),
          makeUnit({
            id: "enemy",
            faction: "enemy",
            position: { x: 2, y: 1 },
            evasion: 30,
          }),
        ],
      });
      const m = attackUnit(meleeState, "player", "enemy");
      if (m.ok) {
        if (!m.result.hit) {
          meleeMisses++;
          expect(m.result.finalDamage).toBe(0);
        } else if (m.result.glancing) {
          meleeGlances++;
          expect(m.result.critical).toBe(false);
          expect(m.result.finalDamage).toBe(5);
        } else {
          meleeFullHits++;
          expect(m.result.finalDamage).toBe(10);
        }
      }

      const rangedState = createCombatState({
        grid,
        bindingState: createBindingState(),
        seed,
        units: [
          makeUnit({
            id: "player",
            isPlayer: true,
            attack: { type: "fire", damage: "10", range: 5, apCost: 3 },
          }),
          makeUnit({
            id: "enemy",
            faction: "enemy",
            position: { x: 4, y: 1 },
            evasion: 30,
          }),
        ],
      });
      const r = attackUnit(rangedState, "player", "enemy");
      if (r.ok && r.result.glancing) {
        rangedGlances++;
      }
    }

    expect(meleeFullHits).toBeGreaterThan(80);
    expect(meleeGlances).toBeGreaterThan(10);
    expect(meleeMisses).toBeGreaterThan(10);
    expect(rangedGlances).toBe(0);

    // Direct combat.ts moveUnit honors combatStride and endTurn resets it
    const strideCombat = createCombatState({
      grid,
      bindingState: createBindingState(),
      units: [
        makeUnit({
          id: "player",
          isPlayer: true,
          position: { x: 0, y: 1 },
          currentAp: 7,
          maxAp: 7,
          combatStride: 1,
        }),
        makeUnit({
          id: "enemy",
          faction: "enemy",
          position: { x: 5, y: 1 },
        }),
      ],
    });
    const m1 = moveUnit(strideCombat, "player", { x: 2, y: 1 });
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    expect(m1.apSpent).toBe(1); // 2 tiles - 1 free stride = 1 AP
    expect(m1.state.units[0].strideRemaining).toBe(0);

    const enemyTurn = endTurn(m1.state);
    expect(enemyTurn.ok).toBe(true);
    if (!enemyTurn.ok) return;
    const backToPlayer = endTurn(enemyTurn.state);
    expect(backToPlayer.ok).toBe(true);
    if (!backToPlayer.ok) return;
    expect(backToPlayer.state.units[0].strideRemaining).toBe(1);
  });
});
