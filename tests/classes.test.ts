import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawSkills from "../data/skills.json";
import { rawZones } from "../src/data/zoneData";
import {
  BASE_LORE_SKILL,
  BASE_PERSUASION_SKILL,
  COMBAT_BREATH_REGEN,
  MAX_CHARACTER_NAME_LENGTH,
  attackUnitInSession,
  computeCharacterStats,
  createClassCatalog,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createSkillCatalog,
  createZoneCatalog,
  deserializeSession,
  formatDiceAsRange,
  formatRangeLabel,
  getUnitSkillDamageBonus,
  getUnitSkills,
  runEnemyTurn,
  sanitizeCharacterName,
  serializeSession,
  shapeConstructInSession,
  unbindConstructInSession,
  useSkill,
  type GameSessionState,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);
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

function makeArena(
  classId: string,
  options: {
    readonly seed?: number;
    readonly name?: string;
    readonly attributes?: {
      readonly vitality: number;
      readonly soulBreath: number;
      readonly power: number;
      readonly guile: number;
    };
    readonly skillIds?: readonly string[];
  } = {}
): GameSessionState {
  const base = createGameSession(foundry, factionCatalog, {
    seed: options.seed ?? 42,
    classCatalog,
    skillCatalog,
    creation: {
      classId,
      name: options.name,
      attributes: options.attributes,
      skillIds: options.skillIds,
    },
  });
  let s: GameSessionState = { ...base, mode: "combat" };
  s = placeUnit(s, "player", {
    position: { x: 14, y: 14 },
    accuracy: 100,
    critChance: 0,
  });
  s = placeUnit(s, "guard_1", {
    position: { x: 15, y: 14 },
    hp: 60,
    maxHp: 60,
    armor: 0,
    evasion: 0,
    accuracy: 100,
    critChance: 0,
  });
  s = placeUnit(s, "guard_2", {
    position: { x: 26, y: 20 },
    hp: 60,
    maxHp: 60,
  });
  s = placeUnit(s, "guard_3", {
    position: { x: 27, y: 20 },
    hp: 60,
    maxHp: 60,
  });
  return s;
}

describe("formatDiceAsRange & formatRangeLabel", () => {
  it("formats standard dice formulas using en-dash ranges with optional flat bonuses", () => {
    expect(formatDiceAsRange("1d6+2")).toBe("3\u20138 Dmg");
    expect(formatDiceAsRange("2d6+4")).toBe("6\u201316 Dmg");
    expect(formatDiceAsRange("1d10+5")).toBe("6\u201315 Dmg");
    expect(formatDiceAsRange("1d8+4", 3)).toBe("8\u201315 Dmg");
    expect(formatDiceAsRange("1d8+3", 2)).toBe("6\u201313 Dmg");
  });

  it("handles flat numbers, single-value ranges, clamping, and invalid inputs", () => {
    expect(formatDiceAsRange("5")).toBe("5 Dmg");
    expect(formatDiceAsRange("5", 2)).toBe("7 Dmg");
    expect(formatDiceAsRange("1d1+4")).toBe("5 Dmg");
    expect(formatDiceAsRange("1d4-2")).toBe("0\u20132 Dmg");
    expect(formatDiceAsRange("1d4-5")).toBe("0 Dmg");
    expect(formatDiceAsRange("1d6+2", Number.NaN)).toBe("3\u20138 Dmg");
    expect(formatDiceAsRange("not-dice")).toBe("? Dmg");
    expect(formatDiceAsRange("0d6")).toBe("? Dmg");
  });

  it("formats melee and ranged distances cleanly", () => {
    expect(formatRangeLabel(0)).toBe("Melee");
    expect(formatRangeLabel(1)).toBe("Melee");
    expect(formatRangeLabel(3)).toBe("Range 3");
    expect(formatRangeLabel(5)).toBe("Range 5");
  });
});

describe("createClassCatalog (Zod validation)", () => {
  it("loads and validates data/classes.json with all three classes and valid default skills", () => {
    expect(Object.keys(classCatalog)).toEqual([
      "artificer",
      "iron_warden",
      "ash_hexer",
    ]);
    expect(classCatalog.artificer.maxSoulBreath).toBe(150);
    expect(classCatalog.iron_warden.maxHp).toBe(110);
    expect(classCatalog.ash_hexer.bonusSpellDamage).toBe(3);
  });

  it("rejects duplicate ids, bad meleeDamage, duplicate defaultSkills, wrong skill count, and unknown skill ids", () => {
    const first = rawClasses[0];
    expect(() => createClassCatalog([first, first])).toThrow(/Duplicate class id/);
    expect(() =>
      createClassCatalog([{ ...first, meleeDamage: "bad" }])
    ).toThrow();
    expect(() =>
      createClassCatalog([
        {
          ...first,
          defaultSkills: [
            "melee_strike",
            "melee_strike",
            "cinder_bolt",
            "mend_construct",
          ],
        },
      ])
    ).toThrow(/duplicates/);
    expect(() =>
      createClassCatalog([
        { ...first, defaultSkills: ["melee_strike", "cinder_bolt"] },
      ])
    ).toThrow();
    expect(() =>
      createClassCatalog(
        [
          {
            ...first,
            defaultSkills: [
              "melee_strike",
              "cinder_bolt",
              "mend_construct",
              "nonexistent_skill",
            ],
          },
        ],
        skillCatalog
      )
    ).toThrow(/unknown default skill/);
  });
});

describe("class stat presets & 3-point attribute allocation", () => {
  it("initializes Artificer, Iron-Warden, and Ash-Hexer presets accurately", () => {
    const artificer = makeArena("artificer");
    const artUnit = artificer.combat.units.find((u) => u.isPlayer)!;
    expect(artUnit.maxHp).toBe(75);
    expect(artificer.combat.bindingState.maxSoulBreath).toBe(150);
    expect(artUnit.maxAp).toBe(7);
    expect(artificer.combatBreathRegen).toBe(12);
    expect(artUnit.armor).toBe(0);
    expect(artUnit.bonusSpellDamage).toBe(0);
    expect(artificer.equippedSkillIds).toEqual([
      "melee_strike",
      "cinder_bolt",
      "mend_construct",
      "shatter_hex",
    ]);

    const warden = makeArena("iron_warden");
    const warUnit = warden.combat.units.find((u) => u.isPlayer)!;
    expect(warUnit.maxHp).toBe(110);
    expect(warden.combat.bindingState.maxSoulBreath).toBe(80);
    expect(warUnit.maxAp).toBe(7);
    expect(warden.combatBreathRegen).toBe(8);
    expect(warUnit.armor).toBe(2);
    expect(warUnit.attack.damage).toBe("1d10+5");
    expect(warden.equippedSkillIds).toEqual([
      "melee_strike",
      "war_ward",
      "cinder_bolt",
      "mend_construct",
    ]);
    // Iron-Warden's melee_strike slot reflects heavy 1d10+5 melee damage
    const wardenSkills = getUnitSkills(warden, "player", skillCatalog);
    expect(wardenSkills[0].damage).toBe("1d10+5");

    const hexer = makeArena("ash_hexer");
    const hexUnit = hexer.combat.units.find((u) => u.isPlayer)!;
    expect(hexUnit.maxHp).toBe(85);
    expect(hexer.combat.bindingState.maxSoulBreath).toBe(130);
    expect(hexUnit.maxAp).toBe(6);
    expect(hexer.combatBreathRegen).toBe(10);
    expect(hexUnit.bonusSpellDamage).toBe(3);
    expect(hexer.skills.persuasion).toBe(BASE_PERSUASION_SKILL + 2);
    expect(hexer.skills.lore).toBe(BASE_LORE_SKILL + 2);
    expect(hexer.equippedSkillIds).toEqual([
      "melee_strike",
      "cinder_bolt",
      "shatter_hex",
      "blight_dart",
    ]);
  });

  it("regenerates class-specific Soul-Breath per combat turn (+12 for Artificer, +10 for Ash-Hexer, +8 for Iron-Warden)", () => {
    const artificer = makeArena("artificer");
    const lowBreath: GameSessionState = {
      ...artificer,
      combat: {
        ...artificer.combat,
        bindingState: { ...artificer.combat.bindingState, currentSoulBreath: 50 },
      },
    };
    const nextArt = runEnemyTurn(lowBreath);
    expect(nextArt.ok).toBe(true);
    if (!nextArt.ok) return;
    expect(nextArt.session.combat.bindingState.currentSoulBreath).toBe(62);

    const hexer = makeArena("ash_hexer");
    const lowHex: GameSessionState = {
      ...hexer,
      combat: {
        ...hexer.combat,
        bindingState: { ...hexer.combat.bindingState, currentSoulBreath: 50 },
      },
    };
    const nextHex = runEnemyTurn(lowHex);
    expect(nextHex.ok).toBe(true);
    if (!nextHex.ok) return;
    expect(nextHex.session.combat.bindingState.currentSoulBreath).toBe(60);
  });

  it("enforces 3-point attribute allocation bounds and applies Vitality, Soul-Breath, Power, and Guile", () => {
    const computed = computeCharacterStats(classCatalog.artificer, {
      vitality: 1,
      soulBreath: 1,
      power: 0,
      guile: 1,
    });
    expect(computed.maxHp).toBe(90);
    expect(computed.maxSoulBreath).toBe(170);
    expect(computed.persuasion).toBe(BASE_PERSUASION_SKILL + 2);
    expect(computed.lore).toBe(BASE_LORE_SKILL + 2);
    expect(computed.pointsSpent).toBe(3);
    expect(computed.pointsRemaining).toBe(0);

    expect(() =>
      computeCharacterStats(classCatalog.artificer, {
        vitality: 2,
        soulBreath: 2,
        power: 0,
        guile: 0,
      })
    ).toThrow(/more than 3/);
    expect(() =>
      computeCharacterStats(classCatalog.artificer, {
        vitality: -1,
        soulBreath: 0,
        power: 0,
        guile: 0,
      })
    ).toThrow();
    expect(() =>
      computeCharacterStats(classCatalog.artificer, {
        vitality: 1.5,
        soulBreath: 0,
        power: 0,
        guile: 0,
      })
    ).toThrow();
  });

  it("validates custom 4-skill selection, rejects duplicates/invalid counts/unknowns, and sanitizes names", () => {
    const custom = makeArena("iron_warden", {
      name: "  Mara Ironhand  ",
      skillIds: ["blight_dart", "war_ward", "shatter_hex", "melee_strike"],
    });
    expect(custom.combat.units.find((u) => u.isPlayer)?.name).toBe(
      "Mara Ironhand"
    );
    const hotbar = getUnitSkills(custom, "player", skillCatalog);
    expect(hotbar.map((s) => s.id)).toEqual([
      "blight_dart",
      "war_ward",
      "shatter_hex",
      "melee_strike",
    ]);
    expect(hotbar.map((s) => s.slot)).toEqual([1, 2, 3, 4]);

    expect(sanitizeCharacterName("   ", "Iron-Warden")).toBe("Iron-Warden");
    expect(sanitizeCharacterName("A".repeat(50), "Artificer").length).toBe(
      MAX_CHARACTER_NAME_LENGTH
    );

    expect(() =>
      makeArena("artificer", { skillIds: ["melee_strike", "cinder_bolt"] })
    ).toThrow(/exactly 4/);
    expect(() =>
      makeArena("artificer", {
        skillIds: ["melee_strike", "melee_strike", "cinder_bolt", "war_ward"],
      })
    ).toThrow(/duplicates/);
    expect(() =>
      makeArena("artificer", {
        skillIds: ["melee_strike", "cinder_bolt", "war_ward", "bogus_skill"],
      })
    ).toThrow(/Unknown starting skill/);
    expect(() =>
      createGameSession(foundry, factionCatalog, {
        creation: { classId: "artificer" },
      })
    ).toThrow(/classCatalog is required/);
    expect(() =>
      createGameSession(foundry, factionCatalog, {
        classCatalog,
        creation: { classId: "unknown_class" },
      })
    ).toThrow(/Unknown playable class/);
  });
});

describe("War-Ward buff reduction, expiration, and cleanup", () => {
  it("reduces incoming damage by 3 stacked with natural armor, expires after 3 rounds, and cleans up on unbind", () => {
    const s = makeArena("iron_warden");
    // Unwarded baseline hit from guard_1 onto player (Iron-Warden has armor 2)
    const baseline = placeUnit(s, "guard_1", {
      attack: { type: "melee", damage: "10", range: 1, apCost: 4, guaranteedHit: true },
    });
    const enemyTurnBase: GameSessionState = {
      ...baseline,
      combat: { ...baseline.combat, activeSide: "enemy" },
    };
    const hitUnwarded = attackUnitInSession(enemyTurnBase, "guard_1", "player");
    expect(hitUnwarded.ok).toBe(true);
    if (!hitUnwarded.ok) return;
    const dmgUnwarded =
      110 - (hitUnwarded.session.combat.units.find((u) => u.isPlayer)?.hp ?? 110);
    expect(dmgUnwarded).toBe(8); // 10 - 2 natural armor

    // Reject casting War-Ward on an enemy
    expect(
      useSkill(s, "player", "war_ward", { unitId: "guard_1" }, skillCatalog)
    ).toMatchObject({ ok: false, error: { code: "INVALID_TARGET" } });

    // Cast War-Ward on self (3 AP, 10 Breath, 2-turn cooldown, -3 dmg for 3 rounds)
    const warded = useSkill(
      s,
      "player",
      "war_ward",
      { unitId: "player" },
      skillCatalog
    );
    expect(warded.ok).toBe(true);
    if (!warded.ok) return;
    expect(warded.effect.vfx).toBe("ward_shield");
    expect(warded.effect.buffAppliedToIds).toEqual(["player"]);
    expect(warded.session.combat.units.find((u) => u.isPlayer)?.bonusArmor).toBe(3);
    expect(warded.session.combat.units.find((u) => u.isPlayer)?.currentAp).toBe(4);
    expect(warded.session.combat.bindingState.currentSoulBreath).toBe(70);
    expect(warded.session.cooldownsByUnitId.player?.war_ward).toBe(2);
    expect(warded.session.buffsByUnitId.player?.[0].remainingRounds).toBe(3);

    // Same guaranteed 10-dmg hit deals 10 - (2 armor + 3 warded) = 5 dmg!
    const enemyTurnWarded: GameSessionState = {
      ...warded.session,
      combat: {
        ...warded.session.combat,
        activeSide: "enemy",
        units: warded.session.combat.units.map((u) =>
          u.id === "guard_1"
            ? {
                ...u,
                attack: {
                  type: "melee",
                  damage: "10",
                  range: 1,
                  apCost: 4,
                  guaranteedHit: true,
                },
              }
            : u
        ),
      },
    };
    const hitWarded = attackUnitInSession(enemyTurnWarded, "guard_1", "player");
    expect(hitWarded.ok).toBe(true);
    if (!hitWarded.ok) return;
    const dmgWarded =
      110 - (hitWarded.session.combat.units.find((u) => u.isPlayer)?.hp ?? 110);
    expect(dmgWarded).toBe(5);

    // Minimum damage clamps to 1 when armor + Warded exceeds raw damage
    const tinyHit: GameSessionState = {
      ...enemyTurnWarded,
      combat: {
        ...enemyTurnWarded.combat,
        units: enemyTurnWarded.combat.units.map((u) =>
          u.id === "guard_1"
            ? {
                ...u,
                attack: {
                  type: "melee",
                  damage: "2",
                  range: 1,
                  apCost: 4,
                  guaranteedHit: true,
                },
              }
            : u
        ),
      },
    };
    const clamped = attackUnitInSession(tinyHit, "guard_1", "player");
    expect(clamped.ok).toBe(true);
    if (!clamped.ok) return;
    expect(clamped.session.combat.units.find((u) => u.isPlayer)?.hp).toBe(109);

    // Advance 3 turns: Warded ticks 3 -> 2 -> 1 -> expired
    const r2 = runEnemyTurn(warded.session);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.session.buffsByUnitId.player?.[0].remainingRounds).toBe(2);
    expect(r2.session.cooldownsByUnitId.player?.war_ward).toBe(1);

    const r3 = runEnemyTurn(r2.session);
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    expect(r3.session.buffsByUnitId.player?.[0].remainingRounds).toBe(1);
    expect(r3.session.cooldownsByUnitId.player?.war_ward).toBeUndefined();

    const r4 = runEnemyTurn(r3.session);
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;
    expect(r4.session.buffsByUnitId.player).toBeUndefined();
    expect(r4.session.combat.units.find((u) => u.isPlayer)?.bonusArmor).toBe(0);

    // Unbinding a warded construct cleans up buffsByUnitId
    const shaped = shapeConstructInSession(s, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;
    const wardHound = useSkill(
      shaped.session,
      "player",
      "war_ward",
      { unitId: shaped.unitId },
      skillCatalog
    );
    expect(wardHound.ok).toBe(true);
    if (!wardHound.ok) return;
    expect(wardHound.session.buffsByUnitId[shaped.unitId]).toBeDefined();
    const unbound = unbindConstructInSession(wardHound.session, shaped.unitId);
    expect(unbound.ok).toBe(true);
    if (!unbound.ok) return;
    expect(unbound.session.buffsByUnitId[shaped.unitId]).toBeUndefined();
  });
});

describe("Blight Dart damage & Power/Spell bonuses", () => {
  it("deals 1d8+4 toxic damage (5–12) plus Ash-Hexer +3 spell bonus (8–15) and Power +2 per point", () => {
    const hexer = makeArena("ash_hexer", {
      attributes: { vitality: 0, soulBreath: 0, power: 2, guile: 0 },
    });
    const hexPlayer = hexer.combat.units.find((u) => u.isPlayer)!;
    // Spell bonus = 3 (class) + 4 (2 Power) = +7
    expect(
      getUnitSkillDamageBonus(hexPlayer, skillCatalog.blight_dart)
    ).toBe(7);
    // Physical melee bonus = 4 (2 Power only)
    expect(
      getUnitSkillDamageBonus(hexPlayer, skillCatalog.melee_strike)
    ).toBe(4);

    const spaced = placeUnit(hexer, "guard_1", {
      position: { x: 19, y: 14 }, // distance 5
      hp: 60,
      maxHp: 60,
      armor: 0,
    });
    const cast = useSkill(
      spaced,
      "player",
      "blight_dart",
      { unitId: "guard_1" },
      skillCatalog
    );
    expect(cast.ok).toBe(true);
    if (!cast.ok) return;
    expect(cast.effect.vfx).toBe("blight_dart");
    expect(cast.effect.hits[0].hit).toBe(true);
    // 1d8+4 (5..12) + 7 (3 class + 4 Power) = 12..19
    expect(cast.effect.hits[0].finalDamage).toBeGreaterThanOrEqual(12);
    expect(cast.effect.hits[0].finalDamage).toBeLessThanOrEqual(19);
    expect(cast.session.combat.units.find((u) => u.isPlayer)?.currentAp).toBe(3);
    expect(cast.session.combat.bindingState.currentSoulBreath).toBe(124);
  });
});

describe("save/load persistence for classes, attributes, custom skills, and buffs", () => {
  it("round-trips custom character state cleanly and falls back safely for legacy saves", () => {
    const start = makeArena("ash_hexer", {
      name: "Vespera",
      attributes: { vitality: 1, soulBreath: 1, power: 1, guile: 0 },
      skillIds: ["blight_dart", "war_ward", "cinder_bolt", "melee_strike"],
    });
    const warded = useSkill(
      start,
      "player",
      "war_ward",
      { unitId: "player" },
      skillCatalog
    );
    expect(warded.ok).toBe(true);
    if (!warded.ok) return;

    const json = serializeSession(warded.session);
    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.playerClassId).toBe("ash_hexer");
    expect(loaded.session.playerClassName).toBe("Ash-Hexer");
    expect(loaded.session.combatBreathRegen).toBe(10);
    expect(loaded.session.attributes).toEqual({
      vitality: 1,
      soulBreath: 1,
      power: 1,
      guile: 0,
    });
    expect(loaded.session.equippedSkillIds).toEqual([
      "blight_dart",
      "war_ward",
      "cinder_bolt",
      "melee_strike",
    ]);
    const p = loaded.session.combat.units.find((u) => u.isPlayer)!;
    expect(p.name).toBe("Vespera");
    expect(p.maxHp).toBe(100); // 85 + 15
    expect(loaded.session.combat.bindingState.maxSoulBreath).toBe(150); // 130 + 20
    expect(p.bonusDamage).toBe(2);
    expect(p.bonusSpellDamage).toBe(3);
    expect(getUnitSkillDamageBonus(p, skillCatalog.blight_dart)).toBe(5); // 3 class + 2 Power
    expect(p.bonusArmor).toBe(3); // Warded restored
    expect(loaded.session.buffsByUnitId.player?.[0].remainingRounds).toBe(3);

    // Strip 0.7.0 fields to simulate a legacy save
    const legacy = JSON.parse(json) as Record<string, unknown>;
    delete legacy.playerClassId;
    delete legacy.playerClassName;
    delete legacy.combatBreathRegen;
    delete legacy.attributes;
    delete legacy.equippedSkillIds;
    delete legacy.buffsByUnitId;
    const legacyLoaded = deserializeSession(JSON.stringify(legacy));
    expect(legacyLoaded.ok).toBe(true);
    if (!legacyLoaded.ok) return;
    expect(legacyLoaded.session.playerClassId).toBe("artificer");
    expect(legacyLoaded.session.combatBreathRegen).toBe(COMBAT_BREATH_REGEN);
    expect(legacyLoaded.session.buffsByUnitId).toEqual({});
    expect(
      legacyLoaded.session.combat.units.find((u) => u.isPlayer)?.bonusArmor
    ).toBe(0);
    expect(legacyLoaded.session.equippedSkillIds).toEqual([
      "melee_strike",
      "cinder_bolt",
      "mend_construct",
      "shatter_hex",
    ]);
  });

  it("does not mutate the input session when casting War-Ward", () => {
    const start = makeArena("iron_warden");
    const snapshot = structuredClone(start);
    const res = useSkill(
      start,
      "player",
      "war_ward",
      { unitId: "player" },
      skillCatalog
    );
    expect(res.ok).toBe(true);
    expect(start).toEqual(snapshot);
  });
});
