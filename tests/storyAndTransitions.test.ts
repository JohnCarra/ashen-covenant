import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawSkills from "../data/skills.json";
import rawStory from "../data/story.json";
import rawTransitions from "../data/transitions.json";
import rawWorldMap from "../data/worldMap.json";
import rawZoneIndex from "../data/zones/index.json";
import { rawZones } from "../src/data/zoneData";
import {
  chooseDialogueOptionInSession,
  createClassCatalog,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createSkillCatalog,
  createStoryCatalog,
  createTransitionCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  evaluateDialogueChoices,
  evaluateQuests,
  getActForZone,
  getFactionStandingValue,
  getItemQuantity,
  getNpcQuestMarker,
  getPrologueSlides,
  getQuestStates,
  getSessionDialogueSkills,
  getZoneTransition,
  markPrologueSeen,
  markZoneVisited,
  openLootChest,
  resolveDialogueNodeText,
  serializeSession,
  shouldShowFullZoneTransition,
  startDialogueInSession,
  travelToZone,
  travelViaExit,
  type GameSessionState,
} from "../src/core";
import { resolveNpcSpriteKey } from "../src/render/sprites";
import { resolveSpeakerPortraitKey } from "../src/ui/hud";

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const itemCatalog = createItemCatalog(rawItems);
const skillCatalog = createSkillCatalog(rawSkills);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);
const storyCatalog = createStoryCatalog(rawStory);
const transitionCatalog = createTransitionCatalog(
  rawTransitions,
  zoneCatalog,
  storyCatalog
);

function startInQuarters(classId = "artificer"): GameSessionState {
  const cls = classCatalog[classId];
  return createGameSession(zoneCatalog.foundry_quarters, factionCatalog, {
    creation: {
      classId,
      name: `Test ${cls.name}`,
      attributes: { vitality: 1, soulBreath: 1, power: 1, guile: 0 },
      skillIds: [...cls.defaultSkills],
    },
    classCatalog,
    skillCatalog,
  });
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

describe("Prologue & Story Catalog (data/story.json)", () => {
  it("validates 3-slide Indentured Apprentice prologue, class-flavored lines, and 3 Acts", () => {
    expect(storyCatalog.prologue).toHaveLength(3);
    expect(storyCatalog.prologue.map((s) => s.title)).toEqual([
      "The Debt & The Seal",
      "The Foundry Indenture",
      "The Night the Kilns Broke",
    ]);

    expect(storyCatalog.acts).toHaveLength(3);
    expect(storyCatalog.acts.map((a) => a.title)).toEqual([
      "Act I: The Broken Kilns",
      "Act II: The Price of Freedom",
      "Act III: The Outlands Threshold",
    ]);

    const artificerSlides = getPrologueSlides(storyCatalog, "artificer");
    const wardenSlides = getPrologueSlides(storyCatalog, "iron_warden");
    const hexerSlides = getPrologueSlides(storyCatalog, "ash_hexer");
    const unknownSlides = getPrologueSlides(storyCatalog, "unknown_class");

    expect(artificerSlides[0].classLine).toContain("Artificer");
    expect(wardenSlides[0].classLine).toContain("Iron-Warden");
    expect(hexerSlides[0].classLine).toContain("Ash-Hexer");
    expect(
      new Set([
        artificerSlides[0].classLine,
        wardenSlides[0].classLine,
        hexerSlides[0].classLine,
      ]).size
    ).toBe(3);
    expect(unknownSlides[0].classLine).toBeNull();
  });

  it("rejects duplicate prologue slide IDs, duplicate Act IDs, and blank fields", () => {
    expect(() =>
      createStoryCatalog({
        prologue: [
          { id: "dup", kicker: "I", title: "A", paragraphs: ["Line"] },
          { id: "dup", kicker: "II", title: "B", paragraphs: ["Line"] },
        ],
        acts: rawStory.acts,
      })
    ).toThrow(/Duplicate prologue slide id/);

    expect(() =>
      createStoryCatalog({
        prologue: rawStory.prologue,
        acts: [
          { id: "act_1", number: 1, title: "A", subtitle: "S", summary: "X", zones: ["foundry_quarters"] },
          { id: "act_1", number: 2, title: "B", subtitle: "S", summary: "Y", zones: ["foundry_cellar"] },
        ],
      })
    ).toThrow(/Duplicate story act id/);

    expect(() =>
      createStoryCatalog({
        prologue: [{ id: "bad", kicker: "I", title: "   ", paragraphs: ["Line"] }],
        acts: rawStory.acts,
      })
    ).toThrow();
  });
});

describe("Zone Transition Coverage (data/transitions.json)", () => {
  it("provides valid transition title, Act subtitle, and lore blurb for 100% of zones", () => {
    expect(transitionCatalog.list.length).toBe(rawZoneIndex.zones.length);

    for (const zoneId of rawZoneIndex.zones) {
      const entry = getZoneTransition(transitionCatalog, zoneId);
      expect(entry, `missing transition entry for zone "${zoneId}"`).not.toBeNull();
      expect(entry!.title.trim().length).toBeGreaterThan(0);
      expect(entry!.subtitle.trim().length).toBeGreaterThan(0);
      expect(entry!.blurb.trim().length).toBeGreaterThan(20);

      const act = getActForZone(storyCatalog, transitionCatalog, zoneId);
      expect(act, `missing Act mapping for zone "${zoneId}"`).not.toBeNull();
      expect(act!.id).toBe(entry!.actId);
    }

    expect(getZoneTransition(transitionCatalog, "nonexistent_zone")).toBeNull();
  });

  it("rejects missing zone coverage, duplicate zoneIds, unknown zones, and unknown acts", () => {
    expect(() =>
      createTransitionCatalog(
        rawTransitions.filter((t) => t.zoneId !== "foundry_quarters"),
        zoneCatalog,
        storyCatalog
      )
    ).toThrow(/foundry_quarters/);

    expect(() =>
      createTransitionCatalog(
        [...rawTransitions, rawTransitions[0]],
        zoneCatalog,
        storyCatalog
      )
    ).toThrow(/Duplicate transition entry/);

    expect(() =>
      createTransitionCatalog(
        [
          ...rawTransitions,
          {
            zoneId: "ghost_zone",
            title: "Ghost",
            actId: "act_1",
            subtitle: "Sub",
            blurb: "Blurb",
          },
        ],
        zoneCatalog,
        storyCatalog
      )
    ).toThrow(/unknown zoneId/);

    expect(() =>
      createTransitionCatalog(
        rawTransitions.map((t, i) => (i === 0 ? { ...t, actId: "act_99" } : t)),
        zoneCatalog,
        storyCatalog
      )
    ).toThrow(/unknown actId/);
  });

  it("distinguishes first-visit full transitions from repeat-visit quick fades", () => {
    const start = startInQuarters();
    expect(shouldShowFullZoneTransition(start, "foundry_quarters")).toBe(false);
    expect(shouldShowFullZoneTransition(start, "foundry_cellar")).toBe(true);

    const visited = markZoneVisited(start, "foundry_cellar");
    expect(shouldShowFullZoneTransition(visited, "foundry_cellar")).toBe(false);
    // Idempotent when already visited
    expect(markZoneVisited(visited, "foundry_cellar")).toBe(visited);
  });
});

describe("Apprentice Quarters Spawn, Footlocker, Exits & Taskmaster Brann", () => {
  it("spawns new games in non-combat foundry_quarters with footlocker lore and two-way cellar exit", () => {
    expect(worldMap.startZoneId).toBe("foundry_quarters");

    const start = startInQuarters();
    expect(start.zoneId).toBe("foundry_quarters");
    expect(start.isTown).toBe(true);
    expect(start.combat.units.filter((u) => u.faction === "enemy")).toHaveLength(0);
    expect(start.seenPrologue).toBe(false);
    expect(start.visitedZones).toEqual(["foundry_quarters"]);

    const afterPrologue = markPrologueSeen(start);
    expect(afterPrologue.seenPrologue).toBe(true);
    expect(start.seenPrologue).toBe(false);
    expect(markPrologueSeen(afterPrologue)).toBe(afterPrologue);

    // Apprentice Footlocker grants supplies, gold, and lore note
    const footlocker = start.props.find(
      (p) => p.id === "quarters_apprentice_footlocker"
    );
    expect(footlocker).toBeDefined();
    expect(footlocker?.loreNote).toContain("Indenture Ledger");

    const beforeDraughts = getItemQuantity(start.inventory, "crimson_draught");
    const beforeVials = getItemQuantity(start.inventory, "aether_vial");
    const opened = openLootChest(
      afterPrologue,
      "quarters_apprentice_footlocker",
      itemCatalog,
      questCatalog
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.goldLooted).toBe(15);
    expect(opened.loreNote).toContain("Master Seal");
    expect(getItemQuantity(opened.session.inventory, "crimson_draught")).toBe(
      beforeDraughts + 1
    );
    expect(getItemQuantity(opened.session.inventory, "aether_vial")).toBe(
      beforeVials + 1
    );
    expect(opened.session.log.some((line) => line.includes("Ledger Note:"))).toBe(
      true
    );

    // Exit door transitions cleanly into foundry_cellar (first visit) and back (repeat visit)
    const toCellar = travelViaExit(
      opened.session,
      "quarters_to_cellar",
      worldMap,
      zoneCatalog,
      { questCatalog, itemCatalog, factionCatalog }
    );
    expect(toCellar.ok).toBe(true);
    if (!toCellar.ok) return;
    expect(toCellar.session.zoneId).toBe("foundry_cellar");
    expect(toCellar.isFirstVisit).toBe(true);
    expect(toCellar.session.visitedZones).toContain("foundry_quarters");
    expect(toCellar.session.visitedZones).toContain("foundry_cellar");
    const playerInCellar = toCellar.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerInCellar.position).toEqual(zoneCatalog.foundry_cellar.spawns!.from_quarters);

    const backToQuarters = travelViaExit(
      toCellar.session,
      "cellar_to_quarters",
      worldMap,
      zoneCatalog,
      { questCatalog, itemCatalog, factionCatalog }
    );
    expect(backToQuarters.ok).toBe(true);
    if (!backToQuarters.ok) return;
    expect(backToQuarters.session.zoneId).toBe("foundry_quarters");
    expect(backToQuarters.isFirstVisit).toBe(false);
    const playerBack = backToQuarters.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerBack.position).toEqual(zoneCatalog.foundry_quarters.spawns!.from_cellar);
  });

  it("renders Taskmaster Brann with existing guard_captain art, class-reactive lines, and 3-way faction choice", () => {
    const quarters = zoneCatalog.foundry_quarters;
    const brann = quarters.npcs.find((n) => n.id === "taskmaster_brann");
    expect(brann).toBeDefined();
    expect(brann!.spriteId).toBe("guard_captain");
    expect(resolveNpcSpriteKey(brann!)).toBe("npcs/guard_captain.png");
    expect(
      resolveSpeakerPortraitKey({
        speakerId: brann!.dialogueId,
        speakerName: brann!.name,
        npc: brann,
      })
    ).toBe("npcs/guard_captain.png");

    // Class-reactive opening greetings for all 3 classes
    const tree = dialogueCatalog.foundry_taskmaster_brann;
    const greetingNode = tree.nodes[tree.startNodeId];
    const greetingsByClass: Record<string, string> = {};
    for (const classId of ["artificer", "iron_warden", "ash_hexer"] as const) {
      const s = startInQuarters(classId);
      greetingsByClass[classId] = resolveDialogueNodeText(
        greetingNode,
        {
          factionState: s.factions,
          skills: getSessionDialogueSkills(s),
          rngState: s.combat.rngState,
          playerClassId: s.playerClassId,
        },
        factionCatalog
      );
    }
    expect(greetingsByClass.artificer).toContain("Artificer");
    expect(greetingsByClass.iron_warden).toContain("Iron-Warden");
    expect(greetingsByClass.ash_hexer).toContain("Ash-Hexer");
    expect(new Set(Object.values(greetingsByClass)).size).toBe(3);

    // Brann displays available quest marker before choice
    const base = startInQuarters("artificer");
    expect(
      getNpcQuestMarker(base, "taskmaster_brann", questCatalog, dialogueCatalog)
    ).toBe("available");

    // Branch 1: Loyalist compliance (+5 iron_covenant, +5 orderAxis)
    const talkLoyalist = startDialogueInSession(base, "taskmaster_brann", dialogueCatalog);
    expect(talkLoyalist.ok).toBe(true);
    if (!talkLoyalist.ok) return;
    const loyalistRes = chooseDialogueOptionInSession(
      talkLoyalist.session,
      "brann_loyalist",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(loyalistRes.ok).toBe(true);
    if (!loyalistRes.ok) return;
    expect(getFactionStandingValue(loyalistRes.session.factions, "iron_covenant")).toBe(5);
    expect(loyalistRes.session.factions.orderAxis).toBe(5);
    expect(loyalistRes.session.factions.flags.brann_intro_stance_chosen).toBe(true);
    expect(
      getNpcQuestMarker(
        loyalistRes.session,
        "taskmaster_brann",
        questCatalog,
        dialogueCatalog
      )
    ).toBeNull();

    // One-shot guard: all 3 intro stance choices are now locked
    const reEval = evaluateDialogueChoices(
      tree,
      tree.startNodeId,
      {
        factionState: loyalistRes.session.factions,
        skills: getSessionDialogueSkills(loyalistRes.session),
        rngState: loyalistRes.session.combat.rngState,
        playerClassId: loyalistRes.session.playerClassId,
      },
      factionCatalog
    );
    expect(reEval.ok).toBe(true);
    if (reEval.ok) {
      for (const id of ["brann_loyalist", "brann_defiant", "brann_pragmatic"]) {
        expect(reEval.choices.find((c) => c.choice.id === id)?.available).toBe(false);
      }
    }

    // Branch 2: Defiant pushback (+5 ashbound, -5 orderAxis)
    const talkDefiant = startDialogueInSession(base, "taskmaster_brann", dialogueCatalog);
    expect(talkDefiant.ok).toBe(true);
    if (!talkDefiant.ok) return;
    const defiantRes = chooseDialogueOptionInSession(
      talkDefiant.session,
      "brann_defiant",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(defiantRes.ok).toBe(true);
    if (!defiantRes.ok) return;
    expect(getFactionStandingValue(defiantRes.session.factions, "ashbound")).toBe(5);
    expect(defiantRes.session.factions.orderAxis).toBe(-5);

    // Branch 3: Pragmatic negotiation (+5 free_artificers)
    const talkPragmatic = startDialogueInSession(base, "taskmaster_brann", dialogueCatalog);
    expect(talkPragmatic.ok).toBe(true);
    if (!talkPragmatic.ok) return;
    const pragmaticRes = chooseDialogueOptionInSession(
      talkPragmatic.session,
      "brann_pragmatic",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(pragmaticRes.ok).toBe(true);
    if (!pragmaticRes.ok) return;
    expect(getFactionStandingValue(pragmaticRes.session.factions, "free_artificers")).toBe(5);
    expect(pragmaticRes.session.factions.orderAxis).toBe(0);
  });
});

describe('3-Act Main Quest Spine ("The Indenture & The Fractured Seal")', () => {
  it("progresses cleanly across Acts I, II, and III without double-firing or breaking existing quests", () => {
    let session = startInQuarters("iron_warden");

    // Act I: Answer Brann -> survive cellar -> uncover seal -> survive courtyard
    const talkBrann = startDialogueInSession(session, "taskmaster_brann", dialogueCatalog);
    expect(talkBrann.ok).toBe(true);
    if (!talkBrann.ok) return;
    const chosenBrann = chooseDialogueOptionInSession(
      talkBrann.session,
      "brann_loyalist",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(chosenBrann.ok).toBe(true);
    if (!chosenBrann.ok) return;
    session = chosenBrann.session;

    let act1View = getQuestStates(session, questCatalog, zoneCatalog, itemCatalog).find(
      (q) => q.quest.id === "main_act1_broken_kilns"
    )!;
    expect(act1View.current).toBe(1);
    expect(act1View.target).toBe(4);
    expect(act1View.completed).toBe(false);

    // Enter foundry_cellar, ask Veylan about the shattered seal, clear cellar
    const toCellar = travelViaExit(
      session,
      "quarters_to_cellar",
      worldMap,
      zoneCatalog,
      { questCatalog, itemCatalog, factionCatalog }
    );
    expect(toCellar.ok).toBe(true);
    if (!toCellar.ok) return;
    session = toCellar.session;

    const talkVeylan = startDialogueInSession(session, "veylan", dialogueCatalog);
    expect(talkVeylan.ok).toBe(true);
    if (!talkVeylan.ok) return;
    const askSeal = chooseDialogueOptionInSession(
      talkVeylan.session,
      "veylan_ask_seal",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(askSeal.ok).toBe(true);
    if (!askSeal.ok) return;
    session = killAllEnemies(askSeal.session);
    session = evaluateQuests(session, questCatalog, itemCatalog, zoneCatalog, factionCatalog).session;
    expect(session.completedQuestIds).toContain("escape_cellar");

    // Travel to foundry_courtyard and clear it -> completes Act I!
    const toYard = travelToZone(session, "foundry_courtyard", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(toYard.ok).toBe(true);
    if (!toYard.ok) return;
    session = killAllEnemies(toYard.session);
    const evalAct1 = evaluateQuests(
      session,
      questCatalog,
      itemCatalog,
      zoneCatalog,
      factionCatalog
    );
    session = evalAct1.session;
    expect(session.completedQuestIds).toContain("purge_courtyard");
    expect(session.completedQuestIds).toContain("main_act1_broken_kilns");

    // Act II: Reach wardens_gate & ashfall_outpost, hear envoy terms on indenture mark
    const toGate = travelToZone(session, "wardens_gate", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(toGate.ok).toBe(true);
    if (!toGate.ok) return;
    session = toGate.session;

    const talkMaren = startDialogueInSession(session, "envoy_maren", dialogueCatalog);
    expect(talkMaren.ok).toBe(true);
    if (!talkMaren.ok) return;
    const askMaren = chooseDialogueOptionInSession(
      talkMaren.session,
      "maren_ask_indenture",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(askMaren.ok).toBe(true);
    if (!askMaren.ok) return;
    session = askMaren.session;
    expect(session.factions.flags.indenture_offer_heard).toBe(true);

    // Unlock and travel directly to ashfall_outpost via exit/snapshot progression
    session = {
      ...session,
      clearedBonusZones: [...session.clearedBonusZones, "crucible_sanctum"],
    };
    const toOutpost = travelToZone(session, "ashfall_outpost", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(toOutpost.ok).toBe(true);
    if (!toOutpost.ok) return;
    session = toOutpost.session;
    // Zone-entry evaluation automatically completes Act II!
    expect(session.completedQuestIds).toContain("main_act2_price_of_freedom");

    // Act III: Visit ash_gate_camp, cross Outlands threshold, and swear formal allegiance
    const toCamp = travelToZone(session, "ash_gate_camp", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(toCamp.ok).toBe(true);
    if (!toCamp.ok) return;
    session = toCamp.session;

    const backOutpost = travelToZone(session, "ashfall_outpost", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(backOutpost.ok).toBe(true);
    if (!backOutpost.ok) return;
    session = backOutpost.session;

    const toCauseway = travelToZone(session, "ashen_causeway", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(toCauseway.ok).toBe(true);
    if (!toCauseway.ok) return;
    session = toCauseway.session;

    let act3View = getQuestStates(session, questCatalog, zoneCatalog, itemCatalog).find(
      (q) => q.quest.id === "main_act3_outlands_threshold"
    )!;
    expect(act3View.current).toBe(2);
    expect(act3View.target).toBe(3);
    expect(act3View.completed).toBe(false);

    // Return to Ashfall Outpost with Trusted Iron Covenant standing and swear allegiance
    const returnForOath = travelToZone(session, "ashfall_outpost", worldMap, zoneCatalog, {
      questCatalog,
      itemCatalog,
      factionCatalog,
    });
    expect(returnForOath.ok).toBe(true);
    if (!returnForOath.ok) return;
    session = {
      ...returnForOath.session,
      factions: {
        ...returnForOath.session.factions,
        standings: {
          ...returnForOath.session.factions.standings,
          iron_covenant: {
            ...returnForOath.session.factions.standings.iron_covenant,
            reputation: 20,
          },
        },
      },
    };

    const talkKaelen = startDialogueInSession(
      session,
      "outpost_envoy_kaelen",
      dialogueCatalog
    );
    expect(talkKaelen.ok).toBe(true);
    if (!talkKaelen.ok) return;
    const openHall = chooseDialogueOptionInSession(
      talkKaelen.session,
      "kaelen_open_allegiance_hall",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(openHall.ok).toBe(true);
    if (!openHall.ok) return;
    const swear = chooseDialogueOptionInSession(
      openHall.session,
      "swear_iron_covenant",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(swear.ok).toBe(true);
    if (!swear.ok) return;
    session = swear.session;

    expect(session.factions.allegiance).toBe("iron_covenant");
    expect(session.completedQuestIds).toContain("oath_iron_covenant");
    expect(session.completedQuestIds).toContain("main_act3_outlands_threshold");

    // Re-evaluating never double-rewards
    const xpAfter = session.xp;
    const goldAfter = session.gold;
    const reeval = evaluateQuests(
      session,
      questCatalog,
      itemCatalog,
      zoneCatalog,
      factionCatalog
    );
    expect(reeval.completedNow).toHaveLength(0);
    expect(reeval.session.xp).toBe(xpAfter);
    expect(reeval.session.gold).toBe(goldAfter);
  });
});

describe("Legacy Save Compatibility (Pre-0.28.0 Saves)", () => {
  it("skips prologue, preserves current zone, and derives visitedZones for legacy saves", () => {
    const cellar = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    const cleared = killAllEnemies(cellar);
    const moved = travelToZone(cleared, "foundry_courtyard", worldMap, zoneCatalog);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    const legacyObj = JSON.parse(serializeSession(moved.session)) as Record<
      string,
      unknown
    >;
    delete legacyObj.seenPrologue;
    delete legacyObj.visitedZones;

    const loaded = deserializeSession(JSON.stringify(legacyObj));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.seenPrologue).toBe(true);
    expect(loaded.session.zoneId).toBe("foundry_courtyard");
    expect(loaded.session.visitedZones).toContain("foundry_cellar");
    expect(loaded.session.visitedZones).toContain("foundry_courtyard");
    expect(shouldShowFullZoneTransition(loaded.session, "foundry_courtyard")).toBe(
      false
    );
    expect(shouldShowFullZoneTransition(loaded.session, "wardens_gate")).toBe(
      true
    );
  });

  it("round-trips 0.28.0 seenPrologue and visitedZones identically", () => {
    const fresh = markZoneVisited(
      markPrologueSeen(startInQuarters("ash_hexer")),
      "foundry_cellar"
    );
    const reloaded = deserializeSession(serializeSession(fresh));
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;
    expect(reloaded.session.seenPrologue).toBe(true);
    expect(reloaded.session.visitedZones).toEqual([
      "foundry_quarters",
      "foundry_cellar",
    ]);
  });
});
