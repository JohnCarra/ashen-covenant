import { describe, expect, it } from "vitest";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  COMBAT_MASTERY_ACCURACY_PER_RANK,
  COMBAT_MASTERY_DAMAGE_PER_RANK,
  SHAPING_FOCUS_BREATH_PER_RANK,
  SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK,
  THEFT_FACTION_REP_PENALTY,
  applyTownAutoRest,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  describeExitTooltip,
  describeOwnedChestTooltip,
  describeTrainerTooltip,
  deserializeSession,
  findTheftWitnesses,
  getEffectiveMaxSoulBreath,
  getPlayerMechanics,
  getTrainedSkillRank,
  getTrainerSkillOffers,
  getWorldMapState,
  isCurrentTownFriendly,
  isTownHostile,
  isZoneCleared,
  openLootChest,
  serializeSession,
  spendSoulBreath,
  toggleCombatMode,
  trainSkill,
  travelViaExit,
  type GameSessionState,
  type ZoneDefinition,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function movePlayerTo(
  session: GameSessionState,
  x: number,
  y: number
): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) =>
        u.isPlayer ? { ...u, position: { x, y } } : u
      ),
    },
  };
}

function damageAndDrainPlayer(session: GameSessionState): GameSessionState {
  const spent = spendSoulBreath(session.combat.bindingState, 30);
  if (!spent.ok) {
    throw new Error("Expected Soul-Breath spend to succeed");
  }
  return {
    ...session,
    combat: {
      ...session.combat,
      bindingState: spent.state,
      units: session.combat.units.map((u) =>
        u.isPlayer ? { ...u, hp: Math.max(1, u.hp - 20) } : u
      ),
    },
  };
}

describe("Town Auto-Rest (src/core/towns.ts)", () => {
  it("restores HP and Soul-Breath in friendly Hub Towns and skips hostile or non-town zones", () => {
    const base = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    expect(base.isTown).toBe(true);
    expect(base.zoneLighting).toBe("daylight");
    expect(isCurrentTownFriendly(base)).toBe(true);

    const wounded = damageAndDrainPlayer(base);
    const rested = applyTownAutoRest(wounded);
    expect(rested.rested).toBe(true);
    const player = rested.session.combat.units.find((u) => u.isPlayer)!;
    expect(player.hp).toBe(player.maxHp);
    expect(rested.session.combat.bindingState.currentSoulBreath).toBe(
      getEffectiveMaxSoulBreath(rested.session.combat.bindingState)
    );
    expect(rested.session.log[rested.session.log.length - 1]).toContain(
      "Rested in Ashfall Outpost"
    );

    // Hostile town does NOT auto-rest
    const hostileTown: GameSessionState = {
      ...wounded,
      hostileTowns: ["ashfall_outpost"],
    };
    const noRestHostile = applyTownAutoRest(hostileTown);
    expect(noRestHostile.rested).toBe(false);
    expect(
      noRestHostile.session.combat.units.find((u) => u.isPlayer)!.hp
    ).toBeLessThan(player.maxHp);

    // Non-town daylight zone does NOT auto-rest
    const roadSession = damageAndDrainPlayer(
      createGameSession(zoneCatalog.ashen_causeway, factionCatalog)
    );
    expect(roadSession.isTown).toBe(false);
    const noRestRoad = applyTownAutoRest(roadSession);
    expect(noRestRoad.rested).toBe(false);
  });
});

describe("Owned Chests, LoS Witness Theft Check & Town Hostility", () => {
  it("loots Ashfall Outpost's backroom owned chest quietly unseen (no witnesses)", () => {
    const start = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const coffer = start.props.find((p) => p.id === "ashfall_backroom_coffer")!;
    expect(coffer.isOwned).toBe(true);
    expect(coffer.ownerFaction).toBe("free_hearth");

    // Verify no town NPC has LoS to the backroom coffer (door closed AND door open)
    expect(findTheftWitnesses(start, coffer.position)).toHaveLength(0);
    const withDoorOpen: GameSessionState = {
      ...start,
      doors: start.doors.map((d) => ({ ...d, isOpen: true })),
    };
    expect(findTheftWitnesses(withDoorOpen, coffer.position)).toHaveLength(0);

    const res = openLootChest(
      withDoorOpen,
      "ashfall_backroom_coffer",
      itemCatalog,
      questCatalog,
      factionCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.theftDetected).toBe(false);
    expect(res.stolenUnseen).toBe(true);
    expect(res.witnessIds).toEqual([]);
    expect(isTownHostile(res.session, "ashfall_outpost")).toBe(false);
    expect(res.session.mode).toBe("exploration");
    expect(res.session.factions.standings.free_hearth.reputation).toBe(
      start.factions.standings.free_hearth.reputation
    );
    expect(res.session.log[res.session.log.length - 1]).toMatch(/Quietly pilfered/i);
  });

  it("triggers town-wide hostility, faction penalty, and Combat Mode when witnessed stealing", () => {
    const start = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const strongbox = start.props.find(
      (p) => p.id === "ashfall_ledger_strongbox"
    )!;
    expect(strongbox.isOwned).toBe(true);
    expect(strongbox.ownerFaction).toBe("silver_ledger");

    const witnesses = findTheftWitnesses(start, strongbox.position);
    expect(witnesses.length).toBeGreaterThanOrEqual(1);

    const repBefore = start.factions.standings.silver_ledger.reputation;
    const npcCountBefore = start.npcs.length;

    const res = openLootChest(
      start,
      "ashfall_ledger_strongbox",
      itemCatalog,
      questCatalog,
      factionCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.theftDetected).toBe(true);
    expect(res.stolenUnseen).toBe(false);
    expect(res.witnessIds.length).toBeGreaterThanOrEqual(1);
    expect(isTownHostile(res.session, "ashfall_outpost")).toBe(true);
    expect(res.session.mode).toBe("combat");
    expect(res.session.npcs).toHaveLength(0);
    expect(
      res.session.combat.units.filter((u) => u.faction === "enemy")
    ).toHaveLength(npcCountBefore);
    expect(res.session.factions.standings.silver_ledger.reputation).toBe(
      repBefore + THEFT_FACTION_REP_PENALTY
    );
    expect(res.session.log[res.session.log.length - 1]).toContain("CRIME ALERT");
  });

  it("respects closed vs open doors for LoS witness detection", () => {
    const doorRoomZone: ZoneDefinition = {
      id: "witness_door_test",
      name: "Door Test Town",
      description: "Test",
      theme: "historic_daylight",
      isTown: true,
      lighting: "daylight",
      width: 7,
      height: 5,
      walls: [
        { x: 3, y: 0 },
        { x: 3, y: 1 },
        { x: 3, y: 3 },
        { x: 3, y: 4 },
      ],
      surfaces: [],
      props: [
        {
          id: "test_owned_chest",
          type: "chest",
          position: { x: 1, y: 2 },
          label: "Vault Chest",
          gold: 20,
          isOwned: true,
          ownerFaction: "crowns_vigil",
        },
      ],
      playerStart: { x: 2, y: 2 },
      exitTile: { x: 0, y: 2 },
      npcs: [
        {
          id: "watch_npc",
          name: "Town Watchman",
          title: "Watchman",
          position: { x: 5, y: 2 },
          dialogueId: "ashfall_envoy_kaelen",
        },
      ],
      enemies: [],
      doors: [
        {
          id: "room_door",
          name: "Oak Door",
          x: 3,
          y: 2,
          locked: false,
          lockDifficulty: 0,
          isOpen: false,
        },
      ],
      levers: [],
      traps: [],
      forges: [],
    };

    const closedDoorSession = createGameSession(doorRoomZone, factionCatalog);
    expect(findTheftWitnesses(closedDoorSession, { x: 1, y: 2 })).toHaveLength(0);

    const openDoorSession: GameSessionState = {
      ...closedDoorSession,
      doors: closedDoorSession.doors.map((d) => ({ ...d, isOpen: true })),
    };
    const witnesses = findTheftWitnesses(openDoorSession, { x: 1, y: 2 });
    expect(witnesses.map((w) => w.id)).toEqual(["watch_npc"]);
  });
});

describe("Skill Trainers: validation, gold cost, rank cap, and atomicity", () => {
  it("trains Mechanics, Combat Mastery, and Shaping Focus atomically and enforces proximity/gold/cap/hostility", () => {
    let session = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const torin = session.npcs.find((n) => n.id === "outpost_trainer_torin")!;
    expect(torin.trainer?.skills).toHaveLength(4);

    // Out of range from default spawn (10,17) to Torin (8,12)
    const tooFar = trainSkill(session, torin.id, "mechanics");
    expect(tooFar.ok).toBe(false);
    if (!tooFar.ok) expect(tooFar.error.code).toBe("OUT_OF_RANGE");

    // Move adjacent to Torin with insufficient gold (starts at 25g, needs 55g)
    session = movePlayerTo(session, torin.position.x, torin.position.y + 1);
    const snapshotPoor = JSON.stringify(session);
    const poorRes = trainSkill(session, torin.id, "mechanics");
    expect(poorRes.ok).toBe(false);
    if (!poorRes.ok) expect(poorRes.error.code).toBe("INSUFFICIENT_GOLD");
    expect(JSON.stringify(session)).toBe(snapshotPoor);

    // Non-trainer NPC and unknown skill rejections
    const smith = session.npcs.find((n) => n.id === "outpost_smith_brann")!;
    const notTrainer = trainSkill(
      movePlayerTo(session, smith.position.x, smith.position.y + 1),
      smith.id,
      "mechanics"
    );
    expect(notTrainer.ok).toBe(false);
    if (!notTrainer.ok) expect(notTrainer.error.code).toBe("NOT_A_TRAINER");

    const badSkill = trainSkill(session, torin.id, "necromancy");
    expect(badSkill.ok).toBe(false);
    if (!badSkill.ok) expect(badSkill.error.code).toBe("UNKNOWN_SKILL");

    // Give gold and train all 3 skills
    session = { ...session, gold: 500 };
    const mechBefore = getPlayerMechanics(session);
    const playerBefore = session.combat.units.find((u) => u.isPlayer)!;
    const breathBefore = session.combat.bindingState.maxSoulBreath;

    const t1 = trainSkill(session, torin.id, "mechanics");
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.newRank).toBe(1);
    expect(t1.goldSpent).toBe(55);
    expect(t1.session.gold).toBe(445);
    expect(getTrainedSkillRank(t1.session, "mechanics")).toBe(1);
    expect(getPlayerMechanics(t1.session)).toBe(mechBefore + 1);

    const t2 = trainSkill(t1.session, torin.id, "combat_mastery");
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    const playerAfterCombat = t2.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerAfterCombat.bonusDamage).toBe(
      (playerBefore.bonusDamage ?? 0) + COMBAT_MASTERY_DAMAGE_PER_RANK
    );
    expect(playerAfterCombat.accuracy).toBe(
      (playerBefore.accuracy ?? 0) + COMBAT_MASTERY_ACCURACY_PER_RANK
    );

    const t3 = trainSkill(t2.session, torin.id, "shaping_focus");
    expect(t3.ok).toBe(true);
    if (!t3.ok) return;
    const playerAfterShaping = t3.session.combat.units.find((u) => u.isPlayer)!;
    expect(t3.session.combat.bindingState.maxSoulBreath).toBe(
      breathBefore + SHAPING_FOCUS_BREATH_PER_RANK
    );
    expect(playerAfterShaping.bonusSpellDamage).toBe(
      (playerBefore.bonusSpellDamage ?? 0) + SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK
    );

    // Train mechanics to maxRank (3) and verify 4th attempt is blocked cleanly
    let s = t3.session;
    const m2 = trainSkill(s, torin.id, "mechanics");
    expect(m2.ok).toBe(true);
    if (!m2.ok) return;
    const m3 = trainSkill(m2.session, torin.id, "mechanics");
    expect(m3.ok).toBe(true);
    if (!m3.ok) return;
    s = m3.session;

    const offersAtMax = getTrainerSkillOffers(s, torin.id);
    const mechOffer = offersAtMax.find((o) => o.skillId === "mechanics")!;
    expect(mechOffer.currentRank).toBe(3);
    expect(mechOffer.canTrain).toBe(false);
    expect(mechOffer.reason).toMatch(/Maximum rank/i);

    const m4 = trainSkill(s, torin.id, "mechanics");
    expect(m4.ok).toBe(false);
    if (!m4.ok) expect(m4.error.code).toBe("MAX_RANK_REACHED");

    // Combat mode & hostile town block training
    const inCombat = toggleCombatMode(s, "combat");
    expect(inCombat.ok).toBe(true);
    if (!inCombat.ok) return;
    const combatTrain = trainSkill(inCombat.session, torin.id, "combat_mastery");
    expect(combatTrain.ok).toBe(false);
    if (!combatTrain.ok) expect(combatTrain.error.code).toBe("NOT_EXPLORATION_MODE");

    const hostileTrain = trainSkill(
      { ...s, hostileTowns: ["ashfall_outpost"] },
      torin.id,
      "combat_mastery"
    );
    expect(hostileTrain.ok).toBe(false);
    if (!hostileTrain.ok) expect(hostileTrain.error.code).toBe("TOWN_HOSTILE");
  });
});

describe("Multi-Exit World Graph, Zone Cleared Status & Save Migration", () => {
  it("travels across named exits placing the player at targetSpawnId and auto-resting on town return", () => {
    let session = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);

    // North Road -> Ashen Causeway at from_ashfall
    const toCauseway = travelViaExit(
      session,
      "ashfall_north_gate",
      worldMap,
      zoneCatalog
    );
    expect(toCauseway.ok).toBe(true);
    if (!toCauseway.ok) return;
    expect(toCauseway.townRested).toBe(false);
    expect(toCauseway.session.zoneId).toBe("ashen_causeway");
    expect(toCauseway.session.zoneLighting).toBe("daylight");
    const playerCauseway = toCauseway.session.combat.units.find(
      (u) => u.isPlayer
    )!;
    expect(playerCauseway.position).toEqual(
      zoneCatalog.ashen_causeway.spawns!.from_ashfall
    );

    // Wound player on the road, then cross East Overlook -> Cinderwood Ruins (no free heal!)
    const woundedRoad = damageAndDrainPlayer(toCauseway.session);
    const hpOnRoad = woundedRoad.combat.units.find((u) => u.isPlayer)!.hp;

    const toRuins = travelViaExit(
      woundedRoad,
      "causeway_east_exit",
      worldMap,
      zoneCatalog
    );
    expect(toRuins.ok).toBe(true);
    if (!toRuins.ok) return;
    expect(toRuins.townRested).toBe(false);
    expect(toRuins.session.zoneId).toBe("cinderwood_ruins");
    const playerRuins = toRuins.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerRuins.position).toEqual(
      zoneCatalog.cinderwood_ruins.spawns!.from_causeway
    );
    expect(playerRuins.hp).toBe(hpOnRoad);

    // Return West Trail -> Ashfall Outpost at from_cinderwood -> Town Auto-Rest triggers!
    const backToTown = travelViaExit(
      toRuins.session,
      "cinderwood_west_exit",
      worldMap,
      zoneCatalog
    );
    expect(backToTown.ok).toBe(true);
    if (!backToTown.ok) return;
    expect(backToTown.townRested).toBe(true);
    expect(backToTown.session.zoneId).toBe("ashfall_outpost");
    const playerTown = backToTown.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerTown.position).toEqual(
      zoneCatalog.ashfall_outpost.spawns!.from_cinderwood
    );
    expect(playerTown.hp).toBe(playerTown.maxHp);
    expect(backToTown.session.combat.bindingState.currentSoulBreath).toBe(
      getEffectiveMaxSoulBreath(backToTown.session.combat.bindingState)
    );

    // South Arch -> Crucible Sanctum (no targetSpawnId -> falls back to playerStart)
    const toSanctum = travelViaExit(
      backToTown.session,
      "ashfall_south_gate",
      worldMap,
      zoneCatalog
    );
    expect(toSanctum.ok).toBe(true);
    if (!toSanctum.ok) return;
    expect(toSanctum.session.zoneId).toBe("crucible_sanctum");
    expect(
      toSanctum.session.combat.units.find((u) => u.isPlayer)!.position
    ).toEqual(zoneCatalog.crucible_sanctum.playerStart);

    // Unknown exit & requiresFlag locked exit
    const missingExit = travelViaExit(session, "nope", worldMap, zoneCatalog);
    expect(missingExit.ok).toBe(false);
    if (!missingExit.ok) expect(missingExit.error.code).toBe("EXIT_NOT_FOUND");

    const lockedExitSession: GameSessionState = {
      ...session,
      exits: [
        {
          id: "gated_exit",
          name: "Sealed Pass",
          x: 10,
          y: 0,
          targetZoneId: "ashen_causeway",
          requiresFlag: "pass_key_flag",
        },
      ],
    };
    const lockedRes = travelViaExit(
      lockedExitSession,
      "gated_exit",
      worldMap,
      zoneCatalog
    );
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe("EXIT_LOCKED");
  });

  it("tracks Zone Cleared for non-town zones while displaying Hub Town status on the World Map", () => {
    const townSession = createGameSession(
      zoneCatalog.ashfall_outpost,
      factionCatalog
    );
    expect(isZoneCleared(townSession, "ashfall_outpost", zoneCatalog)).toBe(false);

    const roadRes = travelViaExit(
      townSession,
      "ashfall_north_gate",
      worldMap,
      zoneCatalog
    );
    expect(roadRes.ok).toBe(true);
    if (!roadRes.ok) return;
    expect(isZoneCleared(roadRes.session, "ashen_causeway", zoneCatalog)).toBe(
      false
    );

    const mapBefore = getWorldMapState(roadRes.session, worldMap, zoneCatalog);
    const townNode = mapBefore.nodes.find((n) => n.id === "ashfall_outpost")!;
    expect(townNode.isTown).toBe(true);
    expect(townNode.isHostileTown).toBe(false);
    expect(townNode.cleared).toBe(false);
    expect(townNode.status).toBe("town");

    // Clear all enemies on Ashen Causeway
    const clearedRoad: GameSessionState = {
      ...roadRes.session,
      combat: {
        ...roadRes.session.combat,
        units: roadRes.session.combat.units.map((u) =>
          u.faction === "enemy" ? { ...u, hp: 0 } : u
        ),
      },
    };
    expect(isZoneCleared(clearedRoad, "ashen_causeway", zoneCatalog)).toBe(true);

    // Return to town -> Ashen Causeway stays cleared on World Map
    const back = travelViaExit(
      clearedRoad,
      "causeway_south_exit",
      worldMap,
      zoneCatalog
    );
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(isZoneCleared(back.session, "ashen_causeway", zoneCatalog)).toBe(true);
    const mapAfter = getWorldMapState(back.session, worldMap, zoneCatalog);
    const roadNode = mapAfter.nodes.find((n) => n.id === "ashen_causeway")!;
    expect(roadNode.cleared).toBe(true);
    expect(roadNode.status).toBe("cleared");
  });

  it("persists 0.23.0 fields and migrates legacy pre-0.23.0 saves with backward-compatible defaults", () => {
    let session = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const torin = session.npcs.find((n) => n.id === "outpost_trainer_torin")!;
    session = { ...movePlayerTo(session, torin.position.x, torin.position.y + 1), gold: 200 };
    const trained = trainSkill(session, torin.id, "mechanics");
    expect(trained.ok).toBe(true);
    if (!trained.ok) return;

    const withHostile: GameSessionState = {
      ...trained.session,
      hostileTowns: ["ashfall_outpost"],
    };

    // Round-trip 0.23.0 save
    const restored = deserializeSession(serializeSession(withHostile));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.session.isTown).toBe(true);
    expect(restored.session.zoneLighting).toBe("daylight");
    expect(restored.session.hostileTowns).toEqual(["ashfall_outpost"]);
    expect(restored.session.trainedSkillRanks).toEqual({ mechanics: 1 });
    expect(restored.session.exits).toHaveLength(3);
    expect(restored.session.spawns.from_causeway).toEqual(
      zoneCatalog.ashfall_outpost.spawns!.from_causeway
    );

    // Pre-0.23.0 legacy save missing all 0.23 fields
    const legacyObj = JSON.parse(serializeSession(withHostile)) as Record<
      string,
      unknown
    >;
    delete legacyObj.isTown;
    delete legacyObj.zoneLighting;
    delete legacyObj.hostileTowns;
    delete legacyObj.trainedSkillRanks;
    delete legacyObj.spawns;
    delete legacyObj.exits;

    const migrated = deserializeSession(JSON.stringify(legacyObj));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.session.isTown).toBe(false);
    expect(migrated.session.zoneLighting).toBe("dungeon");
    expect(migrated.session.hostileTowns).toEqual([]);
    expect(migrated.session.trainedSkillRanks).toEqual({});
    expect(migrated.session.spawns).toEqual({});
    expect(migrated.session.exits).toEqual([]);
  });

  it("formats plain-English owned chest, exit, and trainer tooltips without raw dice notation", () => {
    const town = zoneCatalog.ashfall_outpost;
    const ownedChest = town.props.find(
      (p) => p.id === "ashfall_ledger_strongbox"
    )!;
    const northExit = town.exits!.find((e) => e.id === "ashfall_north_gate")!;
    const trainer = town.npcs.find((n) => n.id === "outpost_trainer_torin")!;

    const chestTip = describeOwnedChestTooltip(ownedChest);
    const exitTip = describeExitTooltip(
      northExit,
      zoneCatalog[northExit.targetZoneId].name
    );
    const trainerTip = describeTrainerTooltip(trainer);

    expect(chestTip).toContain("Stealing alerts nearby guards");
    expect(exitTip).toContain("North Road → The Ashen Causeway");
    expect(trainerTip).toContain("Master Torin");
    expect(trainerTip).toContain("Train Skills");
    for (const tip of [chestTip, exitTip, trainerTip]) {
      expect(tip).not.toMatch(/\b\d+d\d+\b/i);
    }
  });
});
