import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  DEFAULT_NPC_BARK_COOLDOWN,
  FINAL_DECREE_FLAG,
  NpcRoleSchema,
  ZoneNpcSchema,
  advanceTownNpcs,
  canTravelToZone,
  canTriggerCampaignEnding,
  chooseDialogueOptionInSession,
  closeDialogueInSession,
  continueExploringAfterEnding,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  evaluateQuests,
  getEffectiveMaxSoulBreath,
  getNpcQuestMarker,
  getUnlockedZoneIds,
  interactWithDoor,
  isChapterTwoComplete,
  isFinalDecreeAvailable,
  isFriendlyOutdoorTown,
  manhattanDistance,
  pauseNpcRoutineForDialogue,
  serializeSession,
  shouldAutoTriggerEndingOnQuestComplete,
  spendSoulBreath,
  startDialogueInSession,
  stepUnitInExploration,
  toggleCombatMode,
  travelToZone,
  travelViaExit,
  triggerCampaignEnding,
  triggerTownHostility,
  type GameSessionState,
  type ZoneDefinition,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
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

function killAllEnemies(session: GameSessionState): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) =>
        u.faction === "enemy" ? { ...u, hp: 0 } : u
      ),
    },
  };
}

describe("Friendly Outdoor Town Auto-Reveal & Closed Interior Secrecy", () => {
  it("auto-reveals sunlit outdoor streets in Ashfall Outpost while keeping closed interiors hidden until doors open", () => {
    const start = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    expect(isFriendlyOutdoorTown(start)).toBe(true);

    const northSpawn = zoneCatalog.ashfall_outpost.spawns!.from_causeway;
    const smith = start.npcs.find((n) => n.id === "outpost_smith_brann")!;
    const backroomCoffer = start.props.find((p) => p.id === "ashfall_backroom_coffer")!;
    const elara = start.npcs.find((n) => n.id === "outpost_quartermaster_elara")!;
    const kaelen = start.npcs.find((n) => n.id === "outpost_envoy_kaelen")!;
    const smithyDoor = start.doors.find((d) => d.id === "ashfall_smithy_door")!;
    const tradingDoor = start.doors.find((d) => d.id === "ashfall_trading_post_door")!;
    const gatehouseDoor = start.doors.find((d) => d.id === "ashfall_gatehouse_door")!;

    // Far-north outdoor road is far beyond VISION_RADIUS=7 from playerStart,
    // yet auto-revealed immediately in a friendly daylight town.
    expect(start.fog[northSpawn.y][northSpawn.x]).toBe(2);
    expect(start.fog[20][20]).toBe(2);

    // Closed building interiors remain completely hidden (fog === 0) until doors are opened:
    // Smithy workshop, Smithy backroom, Trading Post, Envoy Hall, Gatehouse interior
    expect(start.fog[smith.position.y][smith.position.x]).toBe(0);
    expect(start.fog[backroomCoffer.position.y][backroomCoffer.position.x]).toBe(0);
    expect(start.fog[elara.position.y][elara.position.x]).toBe(0);
    expect(start.fog[kaelen.position.y][kaelen.position.x]).toBe(0);
    expect(start.fog[gatehouseDoor.y][gatehouseDoor.x - 2]).toBe(0);

    // Closed exterior door tiles themselves are visible on building facades
    expect(start.fog[smithyDoor.y][smithyDoor.x]).toBe(2);
    expect(start.fog[tradingDoor.y][tradingDoor.x]).toBe(2);

    // Stepping up to the Smithy Door and opening it reveals the Smithy interior,
    // while the inner Smithy Storeroom behind its own closed door stays hidden!
    const atSmithyDoor = movePlayerTo(start, smithyDoor.x, smithyDoor.y + 1);
    const opened = interactWithDoor(atSmithyDoor, "ashfall_smithy_door", itemCatalog);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.session.fog[smith.position.y][smith.position.x]).toBe(2);
    expect(opened.session.fog[backroomCoffer.position.y][backroomCoffer.position.x]).toBe(0);

    // Turning the town hostile disables outdoor auto-reveal (distant outdoor tiles dim from 2 -> 1)
    const hostile = triggerTownHostility(start, {
      ownerFaction: "silver_ledger",
      factionCatalog,
    });
    expect(isFriendlyOutdoorTown(hostile)).toBe(false);
    expect(hostile.fog[northSpawn.y][northSpawn.x]).toBe(1);
  });

  it("auto-reveals outdoor twilight Ash-Gate Camp while keeping its closed Supply Shack hidden", () => {
    const camp = createGameSession(zoneCatalog.ash_gate_camp, factionCatalog);
    expect(camp.isTown).toBe(true);
    expect(camp.zoneLighting).toBe("twilight");
    expect(isFriendlyOutdoorTown(camp)).toBe(true);

    const cora = camp.npcs.find((n) => n.id === "camp_merchant_cora")!;
    const hal = camp.npcs.find((n) => n.id === "camp_smith_hal")!;
    const shackChest = camp.props.find((p) => p.id === "camp_refugee_cache")!;
    const shackDoor = camp.doors.find((d) => d.id === "camp_shack_door")!;

    // Central bonfire clearing & camp yard auto-revealed
    expect(camp.fog[cora.position.y][cora.position.x]).toBe(2);
    expect(camp.fog[hal.position.y][hal.position.x]).toBe(2);

    // Interior of NW Supply Shack behind closed door remains unexplored
    expect(camp.fog[shackChest.position.y][shackChest.position.x]).toBe(0);
    expect(camp.fog[shackDoor.y][shackDoor.x]).toBe(2); // Closed door visible on exterior facade

    // Dungeons do NOT auto-reveal
    const cellar = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    expect(isFriendlyOutdoorTown(cellar)).toBe(false);
    expect(cellar.fog[14][16]).toBe(0);
  });
});

describe("Pure Core Town AI (src/core/townAI.ts)", () => {
  function makeSyntheticTown(): ZoneDefinition {
    return {
      id: "synthetic_town",
      name: "Synthetic Town",
      description: "Test town for NPC AI",
      theme: "historic_daylight",
      isTown: true,
      lighting: "daylight",
      width: 11,
      height: 11,
      walls: [
        // Completely enclosed room at x=8..9, y=1..2 with single closed door at (7,2)
        { x: 7, y: 0 },
        { x: 8, y: 0 },
        { x: 9, y: 0 },
        { x: 10, y: 0 },
        { x: 7, y: 1 },
        { x: 10, y: 1 },
        { x: 10, y: 2 },
        { x: 7, y: 3 },
        { x: 8, y: 3 },
        { x: 9, y: 3 },
        { x: 10, y: 3 },
      ],
      surfaces: [],
      props: [],
      playerStart: { x: 1, y: 9 },
      exitTile: { x: 0, y: 5 },
      exits: [
        {
          id: "test_exit",
          name: "West Gate",
          x: 0,
          y: 5,
          targetZoneId: "foundry_courtyard",
        },
      ],
      npcs: [
        {
          id: "patrol_guard",
          name: "Guard Test",
          title: "Town Watch",
          position: { x: 2, y: 2 },
          dialogueId: "ashfall_guard_watch",
          role: "guard",
          spriteId: "guard_test",
          townRoutine: {
            waypoints: [
              { x: 2, y: 2 },
              { x: 4, y: 2 },
            ],
            pauseTurns: 2,
          },
          barks: ["Line One.", "Line Two."],
        },
        {
          id: "wander_villager",
          name: "Villager Test",
          title: "Townsfolk",
          position: { x: 5, y: 6 },
          dialogueId: "ashfall_townsfolk_mira",
          role: "townsfolk",
          wanderRadius: 2,
          barks: ["Lovely daylight."],
        },
        {
          id: "door_blocked_npc",
          name: "Door Tester",
          title: "Clerk",
          position: { x: 6, y: 2 },
          dialogueId: "ashfall_townsfolk_owen",
          role: "townsfolk",
          townRoutine: {
            waypoints: [
              { x: 6, y: 2 },
              { x: 8, y: 2 },
            ],
            pauseTurns: 1,
          },
        },
      ],
      enemies: [],
      doors: [
        {
          id: "closed_office_door",
          name: "Office Door",
          x: 7,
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
  }

  it("steps patrolling NPCs deterministically with pauseTurns and respects closed doors", () => {
    let s = createGameSession(makeSyntheticTown(), factionCatalog);
    const getPos = (id: string) => s.npcs.find((n) => n.id === id)!.position;

    // Tick 1: guard steps (2,2) -> (3,2); door_blocked_npc CANNOT cross closed door (7,2)
    let step = advanceTownNpcs(s);
    s = step.session;
    expect(getPos("patrol_guard")).toEqual({ x: 3, y: 2 });
    expect(getPos("door_blocked_npc")).toEqual({ x: 6, y: 2 });

    // Tick 2: guard reaches waypoint (4,2) and enters 2-turn pause
    step = advanceTownNpcs(s);
    s = step.session;
    expect(getPos("patrol_guard")).toEqual({ x: 4, y: 2 });
    expect(s.npcRoutineStatesByNpcId.patrol_guard.pauseRemaining).toBe(2);

    // Ticks 3 & 4: guard pauses at (4,2)
    s = advanceTownNpcs(s).session;
    expect(getPos("patrol_guard")).toEqual({ x: 4, y: 2 });
    s = advanceTownNpcs(s).session;
    expect(getPos("patrol_guard")).toEqual({ x: 4, y: 2 });

    // Tick 5: guard heads back toward (2,2) -> (3,2)
    s = advanceTownNpcs(s).session;
    expect(getPos("patrol_guard")).toEqual({ x: 3, y: 2 });
  });

  it("clamps wandering NPCs within wanderRadius of homePosition and avoids exits", () => {
    let s = createGameSession(makeSyntheticTown(), factionCatalog);
    const home = { x: 5, y: 6 };
    let everMoved = false;

    for (let t = 0; t < 25; t++) {
      const res = advanceTownNpcs(s);
      s = res.session;
      const villager = s.npcs.find((n) => n.id === "wander_villager")!;
      expect(manhattanDistance(villager.position, home)).toBeLessThanOrEqual(2);
      expect(villager.position).not.toEqual({ x: 0, y: 5 });
      if (villager.position.x !== home.x || villager.position.y !== home.y) {
        everMoved = true;
      }
    }
    expect(everMoved).toBe(true);
  });

  it("pauses NPC movement during dialogue and suspends all routines in Combat Mode or hostile towns", () => {
    let s = createGameSession(makeSyntheticTown(), factionCatalog);
    const started = startDialogueInSession(s, "patrol_guard", dialogueCatalog);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const beforePos = started.session.npcs.find((n) => n.id === "patrol_guard")!.position;
    const whileTalking = advanceTownNpcs(started.session);
    expect(whileTalking.session.npcs.find((n) => n.id === "patrol_guard")!.position).toEqual(beforePos);

    // Even right after closing dialogue, brief talk-pause holds the NPC still
    const closed = closeDialogueInSession(whileTalking.session);
    const rightAfterClose = advanceTownNpcs(closed);
    expect(rightAfterClose.session.npcs.find((n) => n.id === "patrol_guard")!.position).toEqual(beforePos);

    // Direct pause helper also works
    const paused = pauseNpcRoutineForDialogue(s, "patrol_guard", 2);
    expect(paused.npcRoutineStatesByNpcId.patrol_guard.talkPauseTurns).toBe(2);

    // Combat Mode suspends Town AI completely
    const inCombat = toggleCombatMode(s, "combat");
    expect(inCombat.ok).toBe(true);
    if (!inCombat.ok) return;
    const combatStep = advanceTownNpcs(inCombat.session);
    expect(combatStep.movedNpcIds).toEqual([]);
    expect(combatStep.barks).toEqual([]);

    // Hostile town suspends Town AI completely
    const hostileStep = advanceTownNpcs({ ...s, hostileTowns: ["synthetic_town"] });
    expect(hostileStep.movedNpcIds).toEqual([]);
    expect(hostileStep.barks).toEqual([]);
  });

  it("emits deterministic, cooldown-gated ambient barks without flooding the Chronicle log", () => {
    let s = movePlayerTo(createGameSession(makeSyntheticTown(), factionCatalog), 3, 4);
    const initialLogLen = s.log.length;
    const emittedLines: string[] = [];

    for (let t = 0; t < DEFAULT_NPC_BARK_COOLDOWN * 2 + 2; t++) {
      const res = advanceTownNpcs(s);
      s = res.session;
      expect(res.barks.length).toBeLessThanOrEqual(1);
      for (const b of res.barks) {
        emittedLines.push(`${b.npcId}:${b.text}`);
      }
    }

    expect(emittedLines.length).toBeGreaterThanOrEqual(2);
    expect(emittedLines).toContain("patrol_guard:Line One.");
    expect(emittedLines).toContain("patrol_guard:Line Two.");
    // Zero Chronicle spam from ambient barks
    expect(s.log.length).toBe(initialLogLen);
  });

  it("advances town NPCs cleanly during player exploration stepping", () => {
    const start = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const playerStart = zoneCatalog.ashfall_outpost.playerStart;
    const step = stepUnitInExploration(start, "player", {
      x: playerStart.x,
      y: playerStart.y - 1,
    });
    expect(step.ok).toBe(true);
    if (!step.ok) return;
    expect(step.session.townTick).toBe(1);
    expect(step.movedNpcIds.length).toBeGreaterThanOrEqual(1);
  });
});

describe("NPC Role Schema & Strict Quest Marker Gating", () => {
  it("validates all 7 NPC roles and rejects unknown roles", () => {
    for (const role of [
      "blacksmith",
      "merchant",
      "trainer",
      "guard",
      "envoy",
      "townsfolk",
      "elder",
    ]) {
      expect(NpcRoleSchema.safeParse(role).success).toBe(true);
    }
    expect(NpcRoleSchema.safeParse("necromancer").success).toBe(false);

    const parsedNpc = ZoneNpcSchema.parse({
      id: "smith_1",
      name: "Brann",
      title: "Blacksmith",
      position: { x: 2, y: 2 },
      dialogueId: "ashfall_smith_brann",
      role: "blacksmith",
      spriteId: "smith_brann",
      townRoutine: { waypoints: [{ x: 2, y: 2 }, { x: 3, y: 2 }], pauseTurns: 2 },
      wanderRadius: 0,
      barks: ["Hot iron!"],
    });
    expect(parsedNpc.role).toBe("blacksmith");
    expect(parsedNpc.spriteId).toBe("smith_brann");
  });

  it("shows floating !/? markers ONLY on NPCs with available quests or ready turn-ins", () => {
    // Ashfall Outpost generic NPCs (trainer, blacksmith, merchant, guards, townsfolk) have NO quest markers
    const outpost = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    for (const npcId of [
      "outpost_trainer_torin",
      "outpost_smith_brann",
      "outpost_quartermaster_elara",
      "outpost_guard_garret",
      "outpost_guard_lyra",
      "outpost_villager_mira",
      "outpost_villager_owen",
    ]) {
      expect(
        getNpcQuestMarker(outpost, npcId, questCatalog, dialogueCatalog)
      ).toBeNull();
    }

    // Envoy Kaelen has NO marker before Chapter 2 is complete, then "?" turn_in once Malakor is defeated
    expect(
      getNpcQuestMarker(outpost, "outpost_envoy_kaelen", questCatalog, dialogueCatalog)
    ).toBeNull();
    const afterCh2: GameSessionState = {
      ...outpost,
      completedQuestIds: [...outpost.completedQuestIds, "shatter_the_crucible"],
    };
    expect(
      getNpcQuestMarker(afterCh2, "outpost_envoy_kaelen", questCatalog, dialogueCatalog)
    ).toBe("turn_in");

    // Once ending is dismissed via Continue Exploring, Kaelen's marker clears
    const postEnding = continueExploringAfterEnding(afterCh2);
    expect(
      getNpcQuestMarker(postEnding, "outpost_envoy_kaelen", questCatalog, dialogueCatalog)
    ).toBeNull();

    // Story quest-giver Brenna shows "available" ("!") while vigil_iron_decree is active, then clears
    const yard = createGameSession(zoneCatalog.foundry_courtyard, factionCatalog);
    expect(
      getNpcQuestMarker(yard, "envoy_brenna", questCatalog, dialogueCatalog)
    ).toBe("available");

    const yardDone: GameSessionState = {
      ...yard,
      completedQuestIds: ["vigil_iron_decree"],
    };
    expect(
      getNpcQuestMarker(yardDone, "envoy_brenna", questCatalog, dialogueCatalog)
    ).toBeNull();

    // Ash-Gate Camp generic NPCs all have null quest markers
    const camp = createGameSession(zoneCatalog.ash_gate_camp, factionCatalog);
    for (const npc of camp.npcs) {
      expect(
        getNpcQuestMarker(camp, npc, questCatalog, dialogueCatalog)
      ).toBeNull();
    }
  });
});

describe("Early Ash-Gate Camp Unlock, Chapter 2->3 Pacing, Explicit Ending & Legacy Save Migration", () => {
  it("unlocks Ash-Gate Camp right off Foundry Courtyard after Chapter 1 and supports bonfire auto-rest", () => {
    const cellar = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    expect(getUnlockedZoneIds(cellar).has("ash_gate_camp")).toBe(false);
    expect(canTravelToZone(cellar, "ash_gate_camp")).toBe(false);

    // Clearing Chapter 1 unlocks Foundry Courtyard AND Ash-Gate Camp immediately
    const cellarCleared = killAllEnemies(cellar);
    expect(getUnlockedZoneIds(cellarCleared).has("foundry_courtyard")).toBe(true);
    expect(getUnlockedZoneIds(cellarCleared).has("ash_gate_camp")).toBe(true);

    const toYard = travelToZone(cellarCleared, "foundry_courtyard", worldMap, zoneCatalog);
    expect(toYard.ok).toBe(true);
    if (!toYard.ok) return;

    // Wound player in Courtyard, travel to Ash-Gate Camp -> bonfire auto-rest restores full HP & Breath
    const spent = spendSoulBreath(toYard.session.combat.bindingState, 25);
    expect(spent.ok).toBe(true);
    if (!spent.ok) return;
    const woundedYard: GameSessionState = {
      ...toYard.session,
      combat: {
        ...toYard.session.combat,
        bindingState: spent.state,
        units: toYard.session.combat.units.map((u) =>
          u.isPlayer ? { ...u, hp: Math.max(1, u.hp - 18) } : u
        ),
      },
    };

    const toCamp = travelToZone(woundedYard, "ash_gate_camp", worldMap, zoneCatalog);
    expect(toCamp.ok).toBe(true);
    if (!toCamp.ok) return;
    expect(toCamp.townRested).toBe(true);
    expect(toCamp.session.zoneId).toBe("ash_gate_camp");
    const campPlayer = toCamp.session.combat.units.find((u) => u.isPlayer)!;
    expect(campPlayer.hp).toBe(campPlayer.maxHp);
    expect(toCamp.session.combat.bindingState.currentSoulBreath).toBe(
      getEffectiveMaxSoulBreath(toCamp.session.combat.bindingState)
    );

    // Exit trail returns cleanly to Foundry Courtyard
    const backToYard = travelViaExit(
      toCamp.session,
      "ash_gate_to_courtyard",
      worldMap,
      zoneCatalog
    );
    expect(backToYard.ok).toBe(true);
    if (!backToYard.ok) return;
    expect(backToYard.session.zoneId).toBe("foundry_courtyard");
  });

  it("transitions Chapter 2 cleanly into Chapter 3 without premature ending, then triggers ending only on explicit Final Decree and supports Continue Exploring", () => {
    const sanctum = createGameSession(zoneCatalog.crucible_sanctum, factionCatalog);
    expect(isChapterTwoComplete(sanctum)).toBe(false);
    expect(shouldAutoTriggerEndingOnQuestComplete("shatter_the_crucible")).toBe(false);

    // Defeat Malakor & evaluate quests -> Chapter 2 completes, Chapter 3 unlocks,
    // and ending MUST NOT trigger prematurely!
    const sanctumCleared = killAllEnemies(sanctum);
    const questRes = evaluateQuests(sanctumCleared, questCatalog, itemCatalog, zoneCatalog);
    expect(questRes.session.completedQuestIds).toContain("shatter_the_crucible");
    expect(isChapterTwoComplete(questRes.session)).toBe(true);
    expect(isFinalDecreeAvailable(questRes.session)).toBe(true);
    expect(canTriggerCampaignEnding(questRes.session)).toBe(false);

    // Travel cleanly into Ashfall Outpost (Chapter 3) — still no premature ending!
    const toOutpost = travelToZone(
      questRes.session,
      "ashfall_outpost",
      worldMap,
      zoneCatalog
    );
    expect(toOutpost.ok).toBe(true);
    if (!toOutpost.ok) return;
    expect(toOutpost.session.zoneId).toBe("ashfall_outpost");
    expect(canTriggerCampaignEnding(toOutpost.session)).toBe(false);

    // Speak with Envoy Kaelen and explicitly confirm the Final Decree
    const talked = startDialogueInSession(
      toOutpost.session,
      "outpost_envoy_kaelen",
      dialogueCatalog
    );
    expect(talked.ok).toBe(true);
    if (!talked.ok) return;

    const askDecree = chooseDialogueOptionInSession(
      talked.session,
      "kaelen_final_decree",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(askDecree.ok).toBe(true);
    if (!askDecree.ok) return;
    // Step 1 confirmation prompt does NOT trigger ending yet!
    expect(canTriggerCampaignEnding(askDecree.session)).toBe(false);

    const confirmDecree = chooseDialogueOptionInSession(
      askDecree.session,
      "kaelen_confirm_final_decree",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(confirmDecree.ok).toBe(true);
    if (!confirmDecree.ok) return;
    expect(confirmDecree.session.factions.flags[FINAL_DECREE_FLAG]).toBe(true);
    expect(canTriggerCampaignEnding(confirmDecree.session)).toBe(true);

    // Trigger explicit ending
    const triggered = triggerCampaignEnding(confirmDecree.session);
    expect(triggered.session.endingTriggered).toBe(true);
    expect(triggered.session.continueAfterEnding).toBe(false);
    expect(triggered.session.resolvedEndingId).toBe(triggered.ending.id);
    expect(canTriggerCampaignEnding(triggered.session)).toBe(false);

    // Click "Continue Exploring" -> persists cleanly across save/load and never re-triggers
    const continued = continueExploringAfterEnding(triggered.session);
    expect(continued.continueAfterEnding).toBe(true);
    expect(continued.endingTriggered).toBe(true);
    expect(canTriggerCampaignEnding(continued)).toBe(false);

    const reloaded = deserializeSession(serializeSession(continued));
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;
    expect(reloaded.session.continueAfterEnding).toBe(true);
    expect(reloaded.session.endingTriggered).toBe(true);
    expect(reloaded.session.resolvedEndingId).toBe(triggered.ending.id);
    expect(canTriggerCampaignEnding(reloaded.session)).toBe(false);

    // Player can continue traveling to Outlands zones after the ending
    const toCauseway = travelViaExit(
      reloaded.session,
      "ashfall_north_gate",
      worldMap,
      zoneCatalog
    );
    expect(toCauseway.ok).toBe(true);
    if (!toCauseway.ok) return;
    expect(toCauseway.session.zoneId).toBe("ashen_causeway");
    expect(toCauseway.session.continueAfterEnding).toBe(true);
  });

  it("migrates legacy pre-0.25.0 saves cleanly with backward-compatible defaults", () => {
    const outpost = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const raw = JSON.parse(serializeSession(outpost)) as Record<string, unknown>;

    delete raw.interiorTiles;
    delete raw.npcRoutineStatesByNpcId;
    delete raw.townTick;
    delete raw.endingTriggered;
    delete raw.continueAfterEnding;
    delete raw.resolvedEndingId;

    const loaded = deserializeSession(JSON.stringify(raw));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.interiorTiles).toEqual([]);
    expect(loaded.session.townTick).toBe(0);
    expect(loaded.session.endingTriggered).toBe(false);
    expect(loaded.session.continueAfterEnding).toBe(false);
    expect(loaded.session.resolvedEndingId).toBeNull();
    // Routine states are re-hydrated cleanly for NPCs with routines/barks
    expect(
      Object.keys(loaded.session.npcRoutineStatesByNpcId).length
    ).toBeGreaterThanOrEqual(4);
  });
});
