import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawSkills from "../data/skills.json";
import { rawZones } from "../src/data/zoneData";
import {
  COMBAT_BREATH_REGEN,
  attackUnitInSession,
  canUseSkill,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createSkillCatalog,
  createZoneCatalog,
  deserializeSession,
  getEffectiveMaxSoulBreath,
  getUnitSkills,
  getValidSkillTargets,
  runEnemyTurn,
  serializeSession,
  shapeConstructInSession,
  stepUnitInExploration,
  toggleCombatMode,
  useSkill,
  type GameSessionState,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const zoneCatalog = createZoneCatalog(rawZones);
const foundry = zoneCatalog.foundry_cellar;

function placeUnit(
  session: GameSessionState,
  unitId: string,
  patch: Partial<GameSessionState["combat"]["units"][number]>
): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) =>
        u.id === unitId ? { ...u, ...patch } : u
      ),
    },
  };
}

function makeCombatArena(seed = 42): GameSessionState {
  const base = createGameSession(foundry, factionCatalog, { seed });
  const withCombat = {
    ...base,
    mode: "combat" as const,
  };
  // Place player and guard_1 in the open central hall (around y=15, x=14..18)
  // and tuck guard_2 & guard_3 far away unless a test repositions them.
  let s = placeUnit(withCombat, "player", {
    position: { x: 14, y: 14 },
    currentAp: 6,
    maxAp: 6,
    hp: 65,
    maxHp: 65,
    accuracy: 100,
    critChance: 0,
  });
  s = placeUnit(s, "guard_1", {
    position: { x: 15, y: 14 },
    hp: 50,
    maxHp: 50,
    armor: 0,
    evasion: 0,
  });
  s = placeUnit(s, "guard_2", {
    position: { x: 26, y: 20 },
    hp: 50,
    maxHp: 50,
    armor: 0,
    evasion: 0,
  });
  s = placeUnit(s, "guard_3", {
    position: { x: 27, y: 20 },
    hp: 50,
    maxHp: 50,
    armor: 0,
    evasion: 0,
  });
  return s;
}

describe("createSkillCatalog (Zod validation)", () => {
  it("loads and validates data/skills.json with all 4 player skills in slot order", () => {
    const start = createGameSession(foundry, factionCatalog);
    const skills = getUnitSkills(start, "player", skillCatalog);
    expect(skills.map((s) => s.id)).toEqual([
      "melee_strike",
      "cinder_bolt",
      "mend_construct",
      "shatter_hex",
    ]);
    expect(skills.map((s) => s.slot)).toEqual([1, 2, 3, 4]);
    expect(skillCatalog.shatter_hex.debuff).toEqual({
      id: "shattered",
      name: "Shattered",
      bonusDamageTaken: 3,
      durationRounds: 2,
    });
  });

  it("rejects duplicate ids, duplicate slots, bad dice formulas, missing healAmount, and invalid slot bounds", () => {
    const melee = rawSkills[0];
    expect(() => createSkillCatalog([melee, melee])).toThrow(
      /Duplicate skill id/
    );
    expect(() =>
      createSkillCatalog([melee, { ...melee, id: "melee_copy" }])
    ).toThrow(/Duplicate skill slot/);
    expect(() =>
      createSkillCatalog([{ ...melee, damage: "bad-dice" }])
    ).toThrow();
    expect(() =>
      createSkillCatalog([{ ...melee, slot: 0 }])
    ).toThrow();
    expect(() =>
      createSkillCatalog([{ ...melee, slot: 13 }])
    ).toThrow();
    expect(() =>
      createSkillCatalog([
        {
          ...rawSkills[2],
          healAmount: 0,
        },
      ])
    ).toThrow(/healAmount/);
    expect(() =>
      createSkillCatalog([
        {
          ...melee,
          damage: undefined,
        },
      ])
    ).toThrow(/damage/);
  });
});

describe("melee_strike, cinder_bolt, LoS, and Soul-Breath spending/regen", () => {
  it("enforces melee_strike range 1 and allows hitting adjacent enemy", () => {
    let s = makeCombatArena();
    s = placeUnit(s, "guard_1", { position: { x: 16, y: 14 } }); // dist 2

    expect(
      getValidSkillTargets(s, "player", "melee_strike", skillCatalog).unitIds
    ).toEqual([]);
    expect(
      useSkill(s, "player", "melee_strike", { unitId: "guard_1" }, skillCatalog)
    ).toMatchObject({ ok: false, error: { code: "OUT_OF_RANGE" } });

    s = placeUnit(s, "guard_1", { position: { x: 15, y: 14 } }); // dist 1
    expect(
      getValidSkillTargets(s, "player", "melee_strike", skillCatalog).unitIds
    ).toEqual(["guard_1"]);

    const res = useSkill(
      s,
      "player",
      "melee_strike",
      { unitId: "guard_1" },
      skillCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.effect.hits[0].hit).toBe(true);
    expect(res.effect.hits[0].finalDamage).toBeGreaterThanOrEqual(4);
    expect(res.effect.hits[0].finalDamage).toBeLessThanOrEqual(11);
    expect(res.session.combat.bindingState.currentSoulBreath).toBe(100);
    expect(res.session.combat.units.find((u) => u.isPlayer)?.currentAp).toBe(2);
  });

  it("enforces Cinder Bolt range 5 and line-of-sight behind walls", () => {
    // Wall sits along y=10 in foundry_cellar (between storeroom and hall) — use actual wall from grid
    const base = makeCombatArena();
    // Find a wall tile with open floor tiles 1 step west and 1 step east (or north/south)
    let from = { x: 0, y: 0 };
    let to = { x: 0, y: 0 };
    outer: for (let y = 1; y < foundry.height - 1; y++) {
      for (let x = 1; x < foundry.width - 1; x++) {
        if (
          base.combat.grid.tiles[y][x] === "wall" &&
          base.combat.grid.tiles[y][x - 1] === "floor" &&
          base.combat.grid.tiles[y][x + 1] === "floor"
        ) {
          from = { x: x - 1, y };
          to = { x: x + 1, y };
          break outer;
        }
      }
    }

    const blocked = placeUnit(
      placeUnit(base, "player", { position: from }),
      "guard_1",
      { position: to }
    );
    expect(
      getValidSkillTargets(blocked, "player", "cinder_bolt", skillCatalog)
        .unitIds
    ).not.toContain("guard_1");
    expect(
      useSkill(
        blocked,
        "player",
        "cinder_bolt",
        { unitId: "guard_1" },
        skillCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "NO_LINE_OF_SIGHT" } });

    // Clear line of sight at distance 5
    const clear = placeUnit(
      placeUnit(base, "player", { position: { x: 14, y: 14 } }),
      "guard_1",
      { position: { x: 19, y: 14 } }
    );
    expect(
      getValidSkillTargets(clear, "player", "cinder_bolt", skillCatalog).unitIds
    ).toEqual(["guard_1"]);

    const cast = useSkill(
      clear,
      "player",
      "cinder_bolt",
      { unitId: "guard_1" },
      skillCatalog
    );
    expect(cast.ok).toBe(true);
    if (!cast.ok) return;
    expect(cast.session.combat.bindingState.currentSoulBreath).toBe(92);
    expect(cast.effect.vfx).toBe("ember_bolt");
    expect(cast.effect.hits[0].finalDamage).toBeGreaterThanOrEqual(4);
    expect(cast.effect.hits[0].finalDamage).toBeLessThanOrEqual(14);
  });

  it("regenerates +8 Soul-Breath per combat turn clamped to max - locked, and fully restores in exploration", () => {
    const base = makeCombatArena();
    const shaped = shapeConstructInSession(
      base,
      constructCatalog,
      "clay_hound"
    ); // locks 25 SB => effective max 75
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    let s = placeUnit(shaped.session, "guard_1", { position: { x: 17, y: 14 } });
    s = placeUnit(s, "player", { position: { x: 14, y: 14 }, currentAp: 6 });
    expect(getEffectiveMaxSoulBreath(s.combat.bindingState)).toBe(75);
    expect(s.combat.bindingState.currentSoulBreath).toBe(75);

    // Spend 8 SB on Cinder Bolt -> 67
    const bolt = useSkill(
      s,
      "player",
      "cinder_bolt",
      { unitId: "guard_1" },
      skillCatalog
    );
    expect(bolt.ok).toBe(true);
    if (!bolt.ok) return;
    expect(bolt.session.combat.bindingState.currentSoulBreath).toBe(67);

    // End turn -> +8 SB => clamped to 75 (not 83 or 100!)
    const nextTurn = runEnemyTurn(bolt.session);
    expect(nextTurn.ok).toBe(true);
    if (!nextTurn.ok) return;
    expect(nextTurn.session.combat.bindingState.currentSoulBreath).toBe(75);

    // Spend 15 SB (shatter_hex) then 8 next check -> 60 -> +8 => 68
    const hex = useSkill(
      nextTurn.session,
      "player",
      "shatter_hex",
      { position: { x: 17, y: 14 } },
      skillCatalog
    );
    expect(hex.ok).toBe(true);
    if (!hex.ok) return;
    expect(hex.session.combat.bindingState.currentSoulBreath).toBe(60);

    const turn2 = runEnemyTurn(hex.session);
    expect(turn2.ok).toBe(true);
    if (!turn2.ok) return;
    expect(turn2.session.combat.bindingState.currentSoulBreath).toBe(
      60 + COMBAT_BREATH_REGEN
    );

    // Drop hostiles out of sight and return to exploration -> restores to max - locked (75)
    const secluded = placeUnit(
      placeUnit(
        placeUnit(turn2.session, "guard_1", { position: { x: 26, y: 21 } }),
        "guard_2",
        { position: { x: 27, y: 21 } }
      ),
      "guard_3",
      { position: { x: 28, y: 21 } }
    );
    const peace = toggleCombatMode(secluded, "exploration");
    expect(peace.ok).toBe(true);
    if (!peace.ok) return;
    expect(peace.session.combat.bindingState.currentSoulBreath).toBe(75);

    // Stepping in exploration also keeps breath at max - locked
    const stepped = stepUnitInExploration(
      {
        ...peace.session,
        combat: {
          ...peace.session.combat,
          bindingState: {
            ...peace.session.combat.bindingState,
            currentSoulBreath: 20,
          },
        },
      },
      "player",
      { x: 15, y: 14 }
    );
    expect(stepped.ok).toBe(true);
    if (!stepped.ok) return;
    expect(stepped.session.combat.bindingState.currentSoulBreath).toBe(75);
  });
});

describe("mend_construct healing and clamping", () => {
  it("heals self or allied construct for 18 HP clamped to maxHp and rejects enemies/out-of-range", () => {
    const base = makeCombatArena();
    const shaped = shapeConstructInSession(
      base,
      constructCatalog,
      "clay_hound"
    );
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    let s = placeUnit(shaped.session, "player", {
      hp: 55,
      maxHp: 65,
      currentAp: 6,
    });
    s = placeUnit(s, shaped.unitId, {
      position: { x: 15, y: 14 },
      hp: 10,
      maxHp: 40,
    });
    s = placeUnit(s, "guard_1", { position: { x: 16, y: 14 } });

    // Rejects enemy
    expect(
      useSkill(
        s,
        "player",
        "mend_construct",
        { unitId: "guard_1" },
        skillCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "INVALID_TARGET" } });

    // Heals wounded construct +18 (10 -> 28), spends 4 AP & 10 SB
    const healAlly = useSkill(
      s,
      "player",
      "mend_construct",
      { unitId: shaped.unitId },
      skillCatalog
    );
    expect(healAlly.ok).toBe(true);
    if (!healAlly.ok) return;
    expect(healAlly.effect.heal).toEqual({
      targetId: shaped.unitId,
      amount: 18,
      targetHpAfter: 28,
    });
    expect(
      healAlly.session.combat.units.find((u) => u.id === shaped.unitId)?.hp
    ).toBe(28);
    expect(healAlly.session.combat.bindingState.currentSoulBreath).toBe(65);

    // Self heal clamps 55 + 18 -> 65 (actual amount 10)
    const refreshed = placeUnit(healAlly.session, "player", { currentAp: 6 });
    const healSelf = useSkill(
      refreshed,
      "player",
      "mend_construct",
      { unitId: "player" },
      skillCatalog
    );
    expect(healSelf.ok).toBe(true);
    if (!healSelf.ok) return;
    expect(healSelf.effect.heal).toEqual({
      targetId: "player",
      amount: 10,
      targetHpAfter: 65,
    });
  });

  it("keeps Soul-Breath at max - locked when mending out of combat", () => {
    const start = placeUnit(
      createGameSession(foundry, factionCatalog),
      "player",
      { hp: 40, maxHp: 65 }
    );
    const healed = useSkill(
      start,
      "player",
      "mend_construct",
      { unitId: "player" },
      skillCatalog
    );
    expect(healed.ok).toBe(true);
    if (!healed.ok) return;
    expect(healed.session.mode).toBe("exploration");
    expect(healed.session.combat.units.find((u) => u.isPlayer)?.hp).toBe(58);
    expect(healed.session.combat.bindingState.currentSoulBreath).toBe(100);
  });
});

describe("shatter_hex 5-tile cross AoE, cooldown, and Shattered debuff", () => {
  it("hits hostiles only in Manhattan <= 1, skips distance 2 and allies, applies +3 dmg taken for 2 rounds, and enforces 2-turn cooldown", () => {
    const base = makeCombatArena(42);
    const shaped = shapeConstructInSession(
      base,
      constructCatalog,
      "clay_hound"
    );
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    // Center at (17, 14):
    //   guard_1 at (17, 14) -> dist 0 (HIT)
    //   guard_2 at (18, 14) -> dist 1 (HIT)
    //   clay_hound at (16, 14) -> dist 1 (ALLY -> SKIPPED!)
    //   guard_3 at (18, 15) -> dist 2 (OUT OF AOE -> SKIPPED!)
    let s = placeUnit(shaped.session, "player", {
      position: { x: 14, y: 14 },
      currentAp: 6,
    });
    s = placeUnit(s, shaped.unitId, { position: { x: 16, y: 14 }, hp: 40 });
    s = placeUnit(s, "guard_1", { position: { x: 17, y: 14 }, hp: 50 });
    s = placeUnit(s, "guard_2", { position: { x: 18, y: 14 }, hp: 50 });
    s = placeUnit(s, "guard_3", { position: { x: 18, y: 15 }, hp: 50 });

    const hex = useSkill(
      s,
      "player",
      "shatter_hex",
      { position: { x: 17, y: 14 } },
      skillCatalog
    );
    expect(hex.ok).toBe(true);
    if (!hex.ok) return;

    expect(hex.effect.hits.map((h) => h.targetId).sort()).toEqual([
      "guard_1",
      "guard_2",
    ]);
    expect([...hex.effect.debuffAppliedToIds].sort()).toEqual([
      "guard_1",
      "guard_2",
    ]);
    expect(
      hex.session.combat.units.find((u) => u.id === shaped.unitId)?.hp
    ).toBe(40); // ally unharmed
    expect(hex.session.combat.units.find((u) => u.id === "guard_3")?.hp).toBe(
      50
    ); // distance 2 unharmed
    expect(hex.session.cooldownsByUnitId.player?.shatter_hex).toBe(2);
    expect(
      hex.session.combat.units.find((u) => u.id === "guard_1")?.bonusDamageTaken
    ).toBe(3);

    // Verify +3 bonus damage amplification on follow-up attack (compare identical attack with vs without debuff)
    const cleanTarget = placeUnit(
      placeUnit(hex.session, "player", { currentAp: 6, position: { x: 16, y: 14 } }),
      "guard_1",
      { position: { x: 17, y: 14 }, hp: 50, armor: 0, evasion: 0, bonusDamageTaken: 0 }
    );
    const shatteredTarget = placeUnit(cleanTarget, "guard_1", {
      bonusDamageTaken: 3,
    });
    const withoutDebuff = attackUnitInSession(cleanTarget, "player", "guard_1");
    const withDebuff = attackUnitInSession(
      shatteredTarget,
      "player",
      "guard_1"
    );
    expect(withoutDebuff.ok && withDebuff.ok).toBe(true);
    if (!withoutDebuff.ok || !withDebuff.ok) return;
    const dmgNormal =
      50 -
      (withoutDebuff.session.combat.units.find((u) => u.id === "guard_1")?.hp ??
        50);
    const dmgShattered =
      50 -
      (withDebuff.session.combat.units.find((u) => u.id === "guard_1")?.hp ??
        50);
    expect(dmgShattered).toBe(dmgNormal + 3);

    // Still on cooldown in Round 1 and Round 2, ready again in Round 3; debuff expires in Round 3
    expect(
      canUseSkill(
        placeUnit(hex.session, "player", { currentAp: 6 }),
        "player",
        "shatter_hex",
        skillCatalog
      )
    ).toMatchObject({ ok: false, errorCode: "ON_COOLDOWN", cooldownRemaining: 2 });

    const round2 = runEnemyTurn(hex.session);
    expect(round2.ok).toBe(true);
    if (!round2.ok) return;
    expect(round2.session.cooldownsByUnitId.player?.shatter_hex).toBe(1);
    expect(round2.session.debuffsByUnitId.guard_1?.[0].remainingRounds).toBe(1);
    expect(
      round2.session.combat.units.find((u) => u.id === "guard_1")
        ?.bonusDamageTaken
    ).toBe(3);
    expect(
      canUseSkill(round2.session, "player", "shatter_hex", skillCatalog)
    ).toMatchObject({ ok: false, errorCode: "ON_COOLDOWN", cooldownRemaining: 1 });

    const round3 = runEnemyTurn(round2.session);
    expect(round3.ok).toBe(true);
    if (!round3.ok) return;
    expect(round3.session.cooldownsByUnitId.player?.shatter_hex).toBeUndefined();
    expect(round3.session.debuffsByUnitId.guard_1).toBeUndefined();
    expect(
      round3.session.combat.units.find((u) => u.id === "guard_1")
        ?.bonusDamageTaken
    ).toBe(0);
    expect(
      canUseSkill(round3.session, "player", "shatter_hex", skillCatalog).ok
    ).toBe(true);
  });
});

describe("construct slot-1 skill, resource rejections, immutability, and save/load", () => {
  it("exposes a construct's primary attack in slot 1 only", () => {
    const base = makeCombatArena();
    const wisp = shapeConstructInSession(
      base,
      constructCatalog,
      "lantern_wisp"
    );
    expect(wisp.ok).toBe(true);
    if (!wisp.ok) return;

    const skills = getUnitSkills(wisp.session, wisp.unitId, skillCatalog);
    expect(skills).toHaveLength(1);
    expect(skills[0].slot).toBe(1);
    expect(skills[0].damage).toBe("1d6+3");
    expect(skills[0].range).toBe(5);
    expect(skills[0].sbCost).toBe(0);

    const wispReady = placeUnit(
      placeUnit(wisp.session, wisp.unitId, {
        position: { x: 14, y: 14 },
        currentAp: 7,
        accuracy: 100,
      }),
      "guard_1",
      { position: { x: 19, y: 14 } }
    );
    const shot = useSkill(
      wispReady,
      wisp.unitId,
      skills[0].id,
      { unitId: "guard_1" },
      skillCatalog
    );
    expect(shot.ok).toBe(true);
  });

  it("rejects skills when AP or Soul-Breath is insufficient", () => {
    const base = makeCombatArena();
    const lowAp = placeUnit(base, "player", { currentAp: 3 });
    expect(
      canUseSkill(lowAp, "player", "melee_strike", skillCatalog)
    ).toMatchObject({ ok: false, errorCode: "INSUFFICIENT_AP" });
    expect(
      useSkill(lowAp, "player", "melee_strike", { unitId: "guard_1" }, skillCatalog)
    ).toMatchObject({ ok: false, error: { code: "INSUFFICIENT_AP" } });

    const lowSb: GameSessionState = {
      ...base,
      combat: {
        ...base.combat,
        bindingState: {
          ...base.combat.bindingState,
          currentSoulBreath: 5,
        },
      },
    };
    expect(
      canUseSkill(lowSb, "player", "cinder_bolt", skillCatalog)
    ).toMatchObject({ ok: false, errorCode: "INSUFFICIENT_SOUL_BREATH" });
    expect(
      useSkill(lowSb, "player", "cinder_bolt", { unitId: "guard_1" }, skillCatalog)
    ).toMatchObject({ ok: false, error: { code: "INSUFFICIENT_SOUL_BREATH" } });
  });

  it("persists cooldowns and Shattered debuffs across save/load and defaults legacy saves", () => {
    const base = makeCombatArena();
    const hex = useSkill(
      base,
      "player",
      "shatter_hex",
      { position: { x: 15, y: 14 } },
      skillCatalog
    );
    expect(hex.ok).toBe(true);
    if (!hex.ok) return;

    const json = serializeSession(hex.session);
    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.cooldownsByUnitId.player?.shatter_hex).toBe(2);
    expect(loaded.session.debuffsByUnitId.guard_1?.[0].id).toBe("shattered");
    expect(
      loaded.session.combat.units.find((u) => u.id === "guard_1")
        ?.bonusDamageTaken
    ).toBe(3);

    // Legacy save lacking cooldownsByUnitId / debuffsByUnitId loads cleanly
    const legacyObj = JSON.parse(json) as Record<string, unknown>;
    delete legacyObj.cooldownsByUnitId;
    delete legacyObj.debuffsByUnitId;
    const legacyLoaded = deserializeSession(JSON.stringify(legacyObj));
    expect(legacyLoaded.ok).toBe(true);
    if (!legacyLoaded.ok) return;
    expect(legacyLoaded.session.cooldownsByUnitId).toEqual({});
    expect(legacyLoaded.session.debuffsByUnitId).toEqual({});
    expect(
      legacyLoaded.session.combat.units.find((u) => u.id === "guard_1")
        ?.bonusDamageTaken
    ).toBe(0);
  });

  it("does not mutate the input session when casting a skill", () => {
    const base = makeCombatArena();
    const snapshot = structuredClone(base);
    const res = useSkill(
      base,
      "player",
      "shatter_hex",
      { position: { x: 15, y: 14 } },
      skillCatalog
    );
    expect(res.ok).toBe(true);
    expect(base).toEqual(snapshot);
  });
});
