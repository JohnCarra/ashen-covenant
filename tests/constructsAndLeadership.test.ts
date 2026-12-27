import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawConstructs from "../data/constructs.json";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawSkills from "../data/skills.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  BASE_LEADERSHIP_SKILL,
  CONSTRUCT_ATTACK_PER_LEVEL,
  CONSTRUCT_BASE_XP_TO_NEXT_LEVEL,
  CONSTRUCT_DEFENSE_PER_LEVEL,
  CONSTRUCT_HP_PER_LEVEL,
  CONSTRUCT_XP_STEP_PER_LEVEL,
  applyTownAutoRest,
  bindConstruct,
  calculateConstructXpShare,
  chooseDialogueOptionInSession,
  createBindingState,
  createClassCatalog,
  createConstructCatalog,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createSkillCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  dismissConstruct,
  evaluateDialogueChoices,
  getBoundConstruct,
  getConstructPrimarySkill,
  getConstructXpToNextLevel,
  getEffectiveMaxSoulBreath,
  getPlayerLeadership,
  getSessionDialogueSkills,
  getTrainedSkillRank,
  grantConstructXp,
  isWalkable,
  serializeSession,
  setMaxSoulBreath,
  shapeConstructInSession,
  spendAttributePoint,
  startDialogueInSession,
  toggleCombatMode,
  trainSkill,
  travelToZone,
  travelViaExit,
  useSkill,
  type GameSessionState,
} from "../src/core";
import { convertTiledMapToZone, parseTiledJson } from "../scripts/import-tiled.mjs";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TEST_DIR, "..");

const classCatalog = createClassCatalog(rawClasses);
const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const skillCatalog = createSkillCatalog(rawSkills);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function withPlayerStats(
  session: GameSessionState,
  overrides: {
    readonly level?: number;
    readonly gold?: number;
    readonly maxSoulBreath?: number;
    readonly unspentAttributePoints?: number;
    readonly leadership?: number;
    readonly position?: { readonly x: number; readonly y: number };
  }
): GameSessionState {
  let nextBinding = session.combat.bindingState;
  if (overrides.maxSoulBreath !== undefined) {
    const raised = setMaxSoulBreath(nextBinding, overrides.maxSoulBreath);
    if (raised.ok) {
      nextBinding = {
        ...raised.state,
        currentSoulBreath: getEffectiveMaxSoulBreath(raised.state),
      };
    }
  }
  const nextUnits = overrides.position
    ? session.combat.units.map((u) =>
        u.isPlayer ? { ...u, position: { ...overrides.position! } } : u
      )
    : session.combat.units;

  return {
    ...session,
    level: overrides.level ?? session.level,
    gold: overrides.gold ?? session.gold,
    unspentAttributePoints:
      overrides.unspentAttributePoints ?? session.unspentAttributePoints,
    skills:
      overrides.leadership !== undefined
        ? { ...session.skills, leadership: overrides.leadership }
        : session.skills,
    combat: {
      ...session.combat,
      bindingState: nextBinding,
      units: nextUnits,
    },
  };
}

describe("Construct Progression: XP Share, Multi-Level Scaling & Edge Cases", () => {
  it("levels up constructs deterministically across single and multi-level XP gains and heals to full", () => {
    const base = createBindingState({ maxSoulBreath: 200 });
    const bound = bindConstruct(base, constructCatalog, "clay_hound");
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const initial = bound.construct;
    expect(initial.level).toBe(1);
    expect(initial.xp).toBe(0);
    expect(initial.xpToNextLevel).toBe(CONSTRUCT_BASE_XP_TO_NEXT_LEVEL);
    expect(initial.maxHp).toBe(constructCatalog.clay_hound.maxHp);
    expect(initial.hp).toBe(constructCatalog.clay_hound.maxHp);
    expect(initial.attack).toBe(0);
    expect(initial.defense).toBe(0);

    // Damage construct first so we can verify full heal on level-up
    const woundedState = {
      ...bound.state,
      boundConstructs: bound.state.boundConstructs.map((c) => ({ ...c, hp: 10 })),
    };

    // Level 1 needs 60 XP, Level 2 needs 100 XP -> 185 XP yields Level 3 with 25 XP remainder
    const multi = grantConstructXp(woundedState, initial.instanceId, 185);
    expect(multi.ok).toBe(true);
    if (!multi.ok) return;

    expect(multi.leveledUp).toBe(true);
    expect(multi.levelsGained).toBe(2);
    expect(multi.construct.level).toBe(3);
    expect(multi.construct.xp).toBe(25);
    expect(multi.construct.xpToNextLevel).toBe(
      CONSTRUCT_BASE_XP_TO_NEXT_LEVEL + 2 * CONSTRUCT_XP_STEP_PER_LEVEL
    );
    expect(multi.construct.maxHp).toBe(
      initial.maxHp + 2 * CONSTRUCT_HP_PER_LEVEL
    );
    expect(multi.construct.hp).toBe(multi.construct.maxHp);
    expect(multi.construct.attack).toBe(2 * CONSTRUCT_ATTACK_PER_LEVEL);
    expect(multi.construct.defense).toBe(2 * CONSTRUCT_DEFENSE_PER_LEVEL);

    // Edge cases: zero XP no-op, negative/float XP, missing construct ID
    const zero = grantConstructXp(multi.state, initial.instanceId, 0);
    expect(zero.ok).toBe(true);
    if (zero.ok) {
      expect(zero.leveledUp).toBe(false);
      expect(zero.construct).toEqual(multi.construct);
    }
    expect(grantConstructXp(multi.state, initial.instanceId, -5)).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
    expect(grantConstructXp(multi.state, initial.instanceId, 12.5)).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
    expect(grantConstructXp(multi.state, "construct_999", 50)).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_NOT_FOUND" },
    });
  });

  it("shares combat XP with living bound constructs on kills, scales Combatant stats, and logs level-up", () => {
    const start = createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
      maxSoulBreath: 150,
    });
    const shaped = shapeConstructInSession(start, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    // Place player & hound adjacent to a weakened enemy with 1 HP; pre-seed hound near threshold
    const enemy = shaped.session.combat.units.find(
      (u) => u.faction === "enemy" && u.hp > 0
    )!;
    const hound = shaped.session.combat.units.find(
      (u) => u.id === shaped.unitId
    )!;

    // Pre-grant 50 XP so a single guard kill (45 XP -> 34 shared XP) triggers Level 2
    const seededBinding = grantConstructXp(
      shaped.session.combat.bindingState,
      shaped.unitId,
      50
    );
    expect(seededBinding.ok).toBe(true);
    if (!seededBinding.ok) return;

    const prepared: GameSessionState = {
      ...shaped.session,
      mode: "combat",
      combat: {
        ...shaped.session.combat,
        bindingState: seededBinding.state,
        units: shaped.session.combat.units.map((u) => {
          if (u.id === enemy.id) {
            return { ...u, hp: 1 };
          }
          if (u.isPlayer) {
            return {
              ...u,
              position: { x: enemy.position.x - 1, y: enemy.position.y },
              currentAp: u.maxAp,
              accuracy: 100,
            };
          }
          if (u.id === hound.id) {
            return { ...u, hp: 15 };
          }
          return u;
        }),
      },
    };

    const strike = useSkill(
      prepared,
      "player",
      "melee_strike",
      { unitId: enemy.id },
      skillCatalog,
      itemCatalog,
      questCatalog
    );
    expect(strike.ok).toBe(true);
    if (!strike.ok) return;

    const afterBound = getBoundConstruct(
      strike.session.combat.bindingState,
      shaped.unitId
    )!;
    const afterUnit = strike.session.combat.units.find(
      (u) => u.id === shaped.unitId
    )!;

    expect(afterBound.level).toBe(2);
    expect(afterBound.maxHp).toBe(
      constructCatalog.clay_hound.maxHp + CONSTRUCT_HP_PER_LEVEL
    );
    expect(afterBound.hp).toBe(afterBound.maxHp);
    expect(afterBound.attack).toBe(CONSTRUCT_ATTACK_PER_LEVEL);
    expect(afterBound.defense).toBe(CONSTRUCT_DEFENSE_PER_LEVEL);

    // Combatant mirrors scaled stats and full HP heal
    expect(afterUnit.maxHp).toBe(afterBound.maxHp);
    expect(afterUnit.hp).toBe(afterBound.maxHp);
    expect(afterUnit.bonusDamage).toBe(CONSTRUCT_ATTACK_PER_LEVEL);
    expect(afterUnit.armor).toBe(CONSTRUCT_DEFENSE_PER_LEVEL);
    expect(strike.constructLevelUps).toHaveLength(1);
    expect(
      strike.session.log.some((line) => line.includes("CONSTRUCT LEVEL UP!"))
    ).toBe(true);
    expect(calculateConstructXpShare(40)).toBe(30);
    expect(calculateConstructXpShare(0)).toBe(0);
  });
});

describe("Cross-Zone Construct Persistence, BFS Arrival Placement & Town Auto-Heal", () => {
  it("carries leveled constructs across multi-exit & World Map travel with collision-free BFS placement", () => {
    const townStart = withPlayerStats(
      createGameSession(zoneCatalog.ashfall_outpost, factionCatalog),
      { maxSoulBreath: 200 }
    );
    const s1 = shapeConstructInSession(townStart, constructCatalog, "clay_hound");
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    const s2 = shapeConstructInSession(s1.session, constructCatalog, "lantern_wisp");
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;

    // Level up the first construct before traveling
    const leveledBinding = grantConstructXp(
      s2.session.combat.bindingState,
      s1.unitId,
      70
    );
    expect(leveledBinding.ok).toBe(true);
    if (!leveledBinding.ok) return;
    const preTravel: GameSessionState = {
      ...s2.session,
      combat: {
        ...s2.session.combat,
        bindingState: leveledBinding.state,
        units: s2.session.combat.units.map((u) => {
          if (u.id === s1.unitId) {
            return {
              ...u,
              maxHp: leveledBinding.construct.maxHp,
              hp: 20, // wounded before leaving town
              bonusDamage: leveledBinding.construct.attack,
              armor: leveledBinding.construct.defense,
            };
          }
          if (u.id === s2.unitId) {
            return { ...u, hp: 10 };
          }
          return u;
        }),
      },
    };

    // Travel via multi-exit North Road from Ashfall Outpost to Ashen Causeway
    const toCauseway = travelViaExit(
      preTravel,
      "ashfall_north_gate",
      worldMap,
      zoneCatalog
    );
    expect(toCauseway.ok).toBe(true);
    if (!toCauseway.ok) return;
    expect(toCauseway.session.zoneId).toBe("ashen_causeway");

    const party = toCauseway.session.combat.units.filter(
      (u) => u.faction === "player" && u.hp > 0
    );
    expect(party).toHaveLength(3);

    // Verify BFS placement: all units on walkable, distinct tiles, not on NPCs/enemies/closed doors/solid props
    const occupiedKeys = new Set<string>();
    const npcKeys = new Set(
      toCauseway.session.npcs.map((n) => `${n.position.x},${n.position.y}`)
    );
    const enemyKeys = new Set(
      toCauseway.session.combat.units
        .filter((u) => u.faction === "enemy" && u.hp > 0)
        .map((e) => `${e.position.x},${e.position.y}`)
    );
    const closedDoorKeys = new Set(
      toCauseway.session.doors
        .filter((d) => !d.isOpen)
        .map((d) => `${d.x},${d.y}`)
    );

    for (const member of party) {
      const key = `${member.position.x},${member.position.y}`;
      expect(isWalkable(toCauseway.session.combat.grid, member.position)).toBe(
        true
      );
      expect(occupiedKeys.has(key)).toBe(false);
      expect(npcKeys.has(key)).toBe(false);
      expect(enemyKeys.has(key)).toBe(false);
      expect(closedDoorKeys.has(key)).toBe(false);
      occupiedKeys.add(key);
    }

    // Verify construct progression persisted intact across exit travel
    const carriedBound = getBoundConstruct(
      toCauseway.session.combat.bindingState,
      s1.unitId
    )!;
    expect(carriedBound.level).toBe(2);
    expect(carriedBound.xp).toBe(10);
    expect(carriedBound.hp).toBe(20); // viaExit does not rest in non-town zone

    // Now return via South exit into friendly Hub Town Ashfall Outpost -> auto-heals constructs to full!
    const backToTown = travelViaExit(
      toCauseway.session,
      "causeway_south_exit",
      worldMap,
      zoneCatalog
    );
    expect(backToTown.ok).toBe(true);
    if (!backToTown.ok) return;
    expect(backToTown.session.zoneId).toBe("ashfall_outpost");
    expect(backToTown.townRested).toBe(true);

    for (const unit of backToTown.session.combat.units.filter(
      (u) => u.faction === "player"
    )) {
      expect(unit.hp).toBe(unit.maxHp);
    }
    for (const bound of backToTown.session.combat.bindingState.boundConstructs) {
      expect(bound.hp).toBe(bound.maxHp);
    }

    // Also verify World Map travel preserves constructs & heals them
    const mapTravel = travelToZone(
      backToTown.session,
      "foundry_cellar",
      worldMap,
      zoneCatalog
    );
    expect(mapTravel.ok).toBe(true);
    if (!mapTravel.ok) return;
    expect(
      mapTravel.session.combat.bindingState.boundConstructs
    ).toHaveLength(2);
    expect(
      getBoundConstruct(mapTravel.session.combat.bindingState, s1.unitId)?.level
    ).toBe(2);
  });

  it("skips construct auto-heal when town is hostile", () => {
    const town = withPlayerStats(
      createGameSession(zoneCatalog.ashfall_outpost, factionCatalog),
      { maxSoulBreath: 150 }
    );
    const shaped = shapeConstructInSession(town, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    const hostileWounded: GameSessionState = {
      ...shaped.session,
      hostileTowns: ["ashfall_outpost"],
      combat: {
        ...shaped.session.combat,
        units: shaped.session.combat.units.map((u) =>
          u.id === shaped.unitId ? { ...u, hp: 12 } : u
        ),
      },
    };
    const res = applyTownAutoRest(hostileWounded);
    expect(res.rested).toBe(false);
    expect(
      res.session.combat.units.find((u) => u.id === shaped.unitId)?.hp
    ).toBe(12);
  });
});

describe("dismissConstruct (Re-absorb) & Late-Game Construct Tiers", () => {
  it("re-absorbs a construct, refunds locked Soul-Breath, cleans state, and rejects edge cases", () => {
    const start = withPlayerStats(
      createGameSession(zoneCatalog.foundry_cellar, factionCatalog),
      { maxSoulBreath: 120 }
    );
    const shaped = shapeConstructInSession(start, constructCatalog, "ironback_boar");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    expect(shaped.session.combat.bindingState.currentSoulBreath).toBe(70);
    expect(shaped.session.selectedUnitId).toBe(shaped.unitId);

    // Invalid & missing ID edge cases
    expect(dismissConstruct(shaped.session, "")).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_NOT_FOUND" },
    });
    expect(dismissConstruct(shaped.session, "   ")).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_NOT_FOUND" },
    });
    expect(dismissConstruct(shaped.session, "construct_999")).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_NOT_FOUND" },
    });

    // Rejects during enemy turn in combat
    const enemyTurnSession: GameSessionState = {
      ...shaped.session,
      mode: "combat",
      combat: { ...shaped.session.combat, activeSide: "enemy" },
    };
    expect(dismissConstruct(enemyTurnSession, shaped.unitId)).toMatchObject({
      ok: false,
      error: { code: "NOT_PLAYERS_TURN" },
    });

    // Rejects when player is defeated
    const deadPlayerSession: GameSessionState = {
      ...shaped.session,
      combat: {
        ...shaped.session.combat,
        units: shaped.session.combat.units.map((u) =>
          u.isPlayer ? { ...u, hp: 0 } : u
        ),
      },
    };
    expect(dismissConstruct(deadPlayerSession, shaped.unitId)).toMatchObject({
      ok: false,
      error: { code: "PLAYER_DEFEATED" },
    });

    // Valid re-absorb
    const dismissed = dismissConstruct(shaped.session, shaped.unitId);
    expect(dismissed.ok).toBe(true);
    if (!dismissed.ok) return;

    expect(dismissed.refunded).toBe(50);
    expect(dismissed.constructName).toBe("Ironback Boar");
    expect(dismissed.constructPosition).not.toBeNull();
    expect(dismissed.session.combat.bindingState.currentSoulBreath).toBe(120);
    expect(dismissed.session.combat.bindingState.boundConstructs).toHaveLength(0);
    expect(
      dismissed.session.combat.units.some((u) => u.id === shaped.unitId)
    ).toBe(false);
    expect(dismissed.session.selectedUnitId).toBe("player");
    expect(
      dismissed.session.log[dismissed.session.log.length - 1]
    ).toContain("Re-absorbed Ironback Boar (+50 Soul-Breath reclaimed)");
  });

  it("gates Obsidian Sentinel & Cinder Weaver at Level 3 and wires their status attacks", () => {
    const lv2 = withPlayerStats(
      createGameSession(zoneCatalog.foundry_cellar, factionCatalog),
      { level: 2, maxSoulBreath: 200 }
    );
    expect(
      shapeConstructInSession(lv2, constructCatalog, "obsidian_sentinel")
    ).toMatchObject({ ok: false, error: { code: "CONSTRUCT_LOCKED" } });
    expect(
      shapeConstructInSession(lv2, constructCatalog, "cinder_weaver")
    ).toMatchObject({ ok: false, error: { code: "CONSTRUCT_LOCKED" } });

    const lv3 = withPlayerStats(lv2, { level: 3, maxSoulBreath: 200 });
    const sentinel = shapeConstructInSession(
      lv3,
      constructCatalog,
      "obsidian_sentinel"
    );
    expect(sentinel.ok).toBe(true);
    if (!sentinel.ok) return;

    const weaver = shapeConstructInSession(
      sentinel.session,
      constructCatalog,
      "cinder_weaver"
    );
    expect(weaver.ok).toBe(true);
    if (!weaver.ok) return;

    const sentinelUnit = weaver.session.combat.units.find(
      (u) => u.id === sentinel.unitId
    )!;
    const weaverUnit = weaver.session.combat.units.find(
      (u) => u.id === weaver.unitId
    )!;

    expect(sentinelUnit.maxHp).toBe(145);
    expect(sentinelUnit.armor).toBe(5);
    expect(sentinelUnit.attack.statusEffect?.kind).toBe("stun");
    expect(getConstructPrimarySkill(sentinelUnit).name).toBe("Seismic Slam");

    expect(weaverUnit.maxHp).toBe(78);
    expect(weaverUnit.attack.range).toBe(5);
    expect(weaverUnit.attack.statusEffect?.kind).toBe("acid");
    const weaverSkill = getConstructPrimarySkill(weaverUnit);
    expect(weaverSkill.name).toBe("Caustic Bolt");
    expect(weaverSkill.debuff?.statusKind).toBe("acid");

    // Verify Cinder Weaver inflicts Acid via its primary skill in combat
    const enemy = weaver.session.combat.units.find(
      (u) => u.faction === "enemy" && u.hp > 0
    )!;
    const combatSetup: GameSessionState = {
      ...weaver.session,
      mode: "combat",
      combat: {
        ...weaver.session.combat,
        units: weaver.session.combat.units.map((u) => {
          if (u.id === weaverUnit.id) {
            return {
              ...u,
              position: { x: enemy.position.x - 2, y: enemy.position.y },
              accuracy: 100,
              currentAp: u.maxAp,
            };
          }
          if (u.id === enemy.id) {
            return { ...u, hp: 90, maxHp: 90 };
          }
          return u;
        }),
      },
    };
    const shot = useSkill(
      combatSetup,
      weaverUnit.id,
      weaverSkill.id,
      { unitId: enemy.id },
      skillCatalog
    );
    expect(shot.ok).toBe(true);
    if (!shot.ok) return;
    expect(
      shot.session.debuffsByUnitId[enemy.id]?.some((d) => d.statusKind === "acid")
    ).toBe(true);
  });
});

describe("Leadership Skill: Calculation, Training, Dialogue Gating & Peaceful Resolution", () => {
  it("computes Leadership from base + class + Guile + level scaling + trained ranks", () => {
    const artificer = createGameSession(
      zoneCatalog.ashfall_outpost,
      factionCatalog,
      {
        creation: { classId: "artificer" },
        classCatalog,
        skillCatalog,
      }
    );
    const warden = createGameSession(
      zoneCatalog.ashfall_outpost,
      factionCatalog,
      {
        creation: { classId: "iron_warden" },
        classCatalog,
        skillCatalog,
      }
    );
    const hexer = createGameSession(
      zoneCatalog.ashfall_outpost,
      factionCatalog,
      {
        creation: {
          classId: "ash_hexer",
          attributes: { vitality: 0, soulBreath: 0, power: 1, guile: 2 },
        },
        classCatalog,
        skillCatalog,
      }
    );

    expect(getPlayerLeadership(artificer)).toBe(BASE_LEADERSHIP_SKILL); // 1
    expect(getPlayerLeadership(warden)).toBe(BASE_LEADERSHIP_SKILL + 1); // 2
    expect(getPlayerLeadership(hexer)).toBe(BASE_LEADERSHIP_SKILL + 1 + 2); // 4

    // Spending Guile attribute point increases Leadership by +1
    const withPoint = withPlayerStats(artificer, { unspentAttributePoints: 1 });
    const spent = spendAttributePoint(withPoint, "guile");
    expect(spent.ok).toBe(true);
    if (!spent.ok) return;
    expect(getPlayerLeadership(spent.session)).toBe(2);

    // Level scaling: Level 3 grants +1, Level 5 grants +2
    expect(getPlayerLeadership(withPlayerStats(artificer, { level: 3 }))).toBe(2);
    expect(getPlayerLeadership(withPlayerStats(artificer, { level: 5 }))).toBe(3);
  });

  it("trains Leadership with Master Torin in Ashfall Outpost and stays synced with maps/ashfall_outpost.tmj", () => {
    // Verify Tiled source matches data/zones/ashfall_outpost.json for Torin's Leadership offer
    const rawTmj = parseTiledJson(
      fs.readFileSync(path.join(ROOT, "maps/ashfall_outpost.tmj"), "utf8")
    );
    const imported = convertTiledMapToZone(rawTmj, { zoneId: "ashfall_outpost" });
    const tmjTorin = imported.npcs.find((n: { id: string }) => n.id === "outpost_trainer_torin");
    expect(
      tmjTorin?.trainer?.skills.some(
        (s: { skillId: string }) => s.skillId === "leadership"
      )
    ).toBe(true);

    const baseOutpost = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const torinPos = baseOutpost.npcs.find((n) => n.id === "outpost_trainer_torin")!.position;
    const start = withPlayerStats(
      baseOutpost,
      { gold: 250, position: { x: torinPos.x, y: torinPos.y + 1 } }
    );
    const beforeLead = getPlayerLeadership(start);

    let s = start;
    for (let rank = 1; rank <= 3; rank++) {
      const trained = trainSkill(s, "outpost_trainer_torin", "leadership");
      expect(trained.ok).toBe(true);
      if (!trained.ok) return;
      expect(trained.newRank).toBe(rank);
      expect(trained.goldSpent).toBe(60);
      s = trained.session;
    }

    expect(getTrainedSkillRank(s, "leadership")).toBe(3);
    expect(getPlayerLeadership(s)).toBe(beforeLead + 3);
    expect(s.gold).toBe(70);

    // Rank 4 rejected
    expect(
      trainSkill(s, "outpost_trainer_torin", "leadership")
    ).toMatchObject({ ok: false, error: { code: "MAX_RANK_REACHED" } });
  });

  it("gates [Leadership X] dialogue choices, executes peaceful guard pacification, and rewards gold/XP across Chapters 1-3", () => {
    // Chapter 1: Magister Veylan [Leadership 2] peaceful guard stand-down
    const cellarLow = withPlayerStats(
      createGameSession(zoneCatalog.foundry_cellar, factionCatalog),
      { leadership: 1 }
    );
    const openLow = startDialogueInSession(
      cellarLow,
      "veylan",
      dialogueCatalog
    );
    expect(openLow.ok).toBe(true);
    if (!openLow.ok) return;

    const evalLow = evaluateDialogueChoices(
      dialogueCatalog.foundry_veylan,
      "veylan_intro",
      {
        factionState: openLow.session.factions,
        skills: getSessionDialogueSkills(openLow.session),
        rngState: openLow.session.combat.rngState,
      },
      factionCatalog
    );
    expect(evalLow.ok).toBe(true);
    if (!evalLow.ok) return;
    const standdownChoice = evalLow.choices.find(
      (c) => c.choice.id === "veylan_leadership_standdown"
    )!;
    expect(standdownChoice.available).toBe(false);
    expect(standdownChoice.leadershipRequirement).toEqual({
      required: 2,
      current: 1,
      met: false,
    });

    // Attempting locked Leadership choice fails cleanly
    expect(
      chooseDialogueOptionInSession(
        openLow.session,
        "veylan_leadership_standdown",
        dialogueCatalog,
        factionCatalog,
        questCatalog,
        itemCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "CHOICE_LOCKED" } });

    // Raise Leadership to 2 -> succeeds, pacifies cellar guards, awards XP, and completes escape_cellar quest
    const openReady = withPlayerStats(openLow.session, { leadership: 2 });
    const resolved = chooseDialogueOptionInSession(
      openReady,
      "veylan_leadership_standdown",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.leadershipSucceeded).toBe(true);
    expect(resolved.xpDelta).toBe(90);
    expect(resolved.session.factions.flags.foundry_guards_pacified).toBe(true);
    expect(resolved.session.zoneCleared).toBe(true);
    expect(
      resolved.session.combat.units.every(
        (u) => u.faction !== "enemy" || u.hp === 0
      )
    ).toBe(true);
    expect(resolved.session.completedQuestIds).toContain("escape_cellar");

    // Chapter 3: Envoy Kaelen [Leadership 4] Frontier Parley Charter grants 120 Gold, 80 XP & tri-faction standing
    const ashfall = withPlayerStats(
      createGameSession(zoneCatalog.ashfall_outpost, factionCatalog),
      { leadership: 4, gold: 50 }
    );
    const talkKaelen = startDialogueInSession(
      ashfall,
      "outpost_envoy_kaelen",
      dialogueCatalog
    );
    expect(talkKaelen.ok).toBe(true);
    if (!talkKaelen.ok) return;
    const kaelenRes = chooseDialogueOptionInSession(
      talkKaelen.session,
      "kaelen_leadership_outlands_writ",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(kaelenRes.ok).toBe(true);
    if (!kaelenRes.ok) return;
    expect(kaelenRes.leadershipSucceeded).toBe(true);
    expect(kaelenRes.goldDelta).toBe(120);
    expect(kaelenRes.xpDelta).toBe(80);
    expect(kaelenRes.session.gold).toBe(170);
    expect(kaelenRes.session.factions.flags.outlands_parley_writ).toBe(true);

    // Verify all 6 Leadership choices exist across Chapters 1-3 in data/dialogue.json
    const allLeadershipChoices = Object.values(dialogueCatalog).flatMap((tree) =>
      Object.values(tree.nodes).flatMap((node) =>
        node.choices.filter((c) => c.minLeadership !== undefined)
      )
    );
    expect(allLeadershipChoices.length).toBeGreaterThanOrEqual(6);
  });
});

describe("Persistence & Legacy Pre-0.24.0 Save Migration", () => {
  it("hydrates pre-0.24.0 saves missing construct progression fields and skills.leadership", () => {
    const start = withPlayerStats(
      createGameSession(zoneCatalog.foundry_cellar, factionCatalog),
      { maxSoulBreath: 120 }
    );
    const shaped = shapeConstructInSession(start, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    // Strip all 0.24.0 fields to simulate a pre-0.24.0 save payload
    const legacyObj = JSON.parse(serializeSession(shaped.session));
    legacyObj.combat.bindingState.boundConstructs =
      legacyObj.combat.bindingState.boundConstructs.map(
        (c: { instanceId: string; templateId: string; lockedCost: number }) => ({
          instanceId: c.instanceId,
          templateId: c.templateId,
          lockedCost: c.lockedCost,
        })
      );
    delete legacyObj.skills.leadership;

    const restored = deserializeSession(JSON.stringify(legacyObj));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    const hydratedConstruct =
      restored.session.combat.bindingState.boundConstructs[0];
    expect(hydratedConstruct.level).toBe(1);
    expect(hydratedConstruct.xp).toBe(0);
    expect(hydratedConstruct.xpToNextLevel).toBe(getConstructXpToNextLevel(1));
    expect(hydratedConstruct.maxHp).toBe(constructCatalog.clay_hound.maxHp);
    expect(hydratedConstruct.hp).toBe(constructCatalog.clay_hound.maxHp);
    expect(hydratedConstruct.attack).toBe(0);
    expect(hydratedConstruct.defense).toBe(0);
    expect(restored.session.skills.leadership).toBe(BASE_LEADERSHIP_SKILL);
    expect(getPlayerLeadership(restored.session)).toBe(BASE_LEADERSHIP_SKILL);
  });

  it("round-trips leveled constructs and trained Leadership ranks identically", () => {
    const baseTown = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const torinPos = baseTown.npcs.find((n) => n.id === "outpost_trainer_torin")!.position;
    const town = withPlayerStats(
      baseTown,
      { maxSoulBreath: 160, gold: 200, position: { x: torinPos.x, y: torinPos.y + 1 } }
    );
    const shaped = shapeConstructInSession(town, constructCatalog, "ironback_boar");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;
    const trained = trainSkill(
      shaped.session,
      "outpost_trainer_torin",
      "leadership"
    );
    expect(trained.ok).toBe(true);
    if (!trained.ok) return;

    const leveled = grantConstructXp(
      trained.session.combat.bindingState,
      shaped.unitId,
      85
    );
    expect(leveled.ok).toBe(true);
    if (!leveled.ok) return;

    const combatReady = toggleCombatMode({
      ...trained.session,
      combat: {
        ...trained.session.combat,
        bindingState: leveled.state,
        units: trained.session.combat.units.map((u) =>
          u.id === shaped.unitId
            ? {
                ...u,
                maxHp: leveled.construct.maxHp,
                hp: leveled.construct.hp,
                bonusDamage: leveled.construct.attack,
                armor: leveled.construct.defense,
              }
            : u
        ),
      },
    });
    expect(combatReady.ok).toBe(true);
    if (!combatReady.ok) return;

    const roundTripped = deserializeSession(
      serializeSession(combatReady.session)
    );
    expect(roundTripped.ok).toBe(true);
    if (!roundTripped.ok) return;

    const boundAfter = getBoundConstruct(
      roundTripped.session.combat.bindingState,
      shaped.unitId
    )!;
    expect(boundAfter.level).toBe(2);
    expect(boundAfter.xp).toBe(25);
    expect(boundAfter.attack).toBe(CONSTRUCT_ATTACK_PER_LEVEL);
    expect(boundAfter.defense).toBe(
      (constructCatalog.ironback_boar.armor ?? 0) + CONSTRUCT_DEFENSE_PER_LEVEL
    );
    expect(getTrainedSkillRank(roundTripped.session, "leadership")).toBe(1);
    expect(getPlayerLeadership(roundTripped.session)).toBe(
      getPlayerLeadership(combatReady.session)
    );
  });
});
