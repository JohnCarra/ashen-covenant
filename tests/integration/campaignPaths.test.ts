import { describe, expect, it } from "vitest";
import rawClasses from "../../data/classes.json";
import rawDialogue from "../../data/dialogue.json";
import rawEpilogue from "../../data/epilogue.json";
import rawFactions from "../../data/factions.json";
import rawItems from "../../data/items.json";
import rawQuests from "../../data/quests.json";
import rawRelics from "../../data/relics.json";
import rawSkills from "../../data/skills.json";
import rawWorldMap from "../../data/worldMap.json";
import { rawZones } from "../../src/data/zoneData";
import {
  assembleModularEpilogue,
  absorbAshRelicInSession,
  canTriggerCampaignEnding,
  chooseDialogueOptionInSession,
  continueExploringAfterEnding,
  createClassCatalog,
  createDialogueCatalog,
  createEpilogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createRelicCatalog,
  createSkillCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  evaluateQuests,
  findExplorationPath,
  getAshCorruptionTier,
  markPrologueSeen,
  sealAshRelicInSession,
  serializeSession,
  startDialogueInSession,
  travelToZone,
  travelViaExit,
  triggerCampaignEnding,
  type GameSessionState,
} from "../../src/core";

/**
 * Full-campaign headless integration suite (0.29.1).
 *
 * Drives a brand-new Binder from character creation in the Apprentice Quarters, through the
 * foundry_cellar Exit Gate, the Foundry Courtyard, Warden's Gate, Ashfall Outpost, Ash-Gate Camp,
 * and the Ashen Causeway, then swears formal allegiance and proclaims the Final Decree. Every
 * combination of the 3 major factions and a low (sealed relics) vs. high (absorbed relics)
 * Corruption arc must resolve cleanly into the Modular Epilogue.
 */

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const itemCatalog = createItemCatalog(rawItems);
const skillCatalog = createSkillCatalog(rawSkills);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);
const relicCatalog = createRelicCatalog(rawRelics, zoneCatalog);
const epilogueCatalog = createEpilogueCatalog(rawEpilogue);

const travelOptions = { questCatalog, itemCatalog, factionCatalog };
const relicOptions = { factionCatalog, questCatalog, itemCatalog, zoneCatalog };

type MajorFactionId = "iron_covenant" | "ashbound" | "free_artificers";
type CorruptionArc = "low" | "high";

interface FactionPathSpec {
  readonly factionId: MajorFactionId;
  readonly classId: string;
  readonly brannStance: string;
  readonly swearChoiceId: string;
  readonly oathQuestId: string;
  readonly expectedIndenture: "pardoned" | "shattered" | "bought_out";
  readonly expectedMarches: "order_restored" | "ashbound_uprising" | "guild_roads";
}

const FACTION_PATHS: readonly FactionPathSpec[] = [
  {
    factionId: "iron_covenant",
    classId: "iron_warden",
    brannStance: "brann_loyalist",
    swearChoiceId: "swear_iron_covenant",
    oathQuestId: "oath_iron_covenant",
    expectedIndenture: "pardoned",
    expectedMarches: "order_restored",
  },
  {
    factionId: "ashbound",
    classId: "ash_hexer",
    brannStance: "brann_defiant",
    swearChoiceId: "swear_ashbound",
    oathQuestId: "oath_ashbound",
    expectedIndenture: "shattered",
    expectedMarches: "ashbound_uprising",
  },
  {
    factionId: "free_artificers",
    classId: "artificer",
    brannStance: "brann_pragmatic",
    swearChoiceId: "swear_free_artificers",
    oathQuestId: "oath_free_artificers",
    expectedIndenture: "bought_out",
    expectedMarches: "guild_roads",
  },
];

/** Relics encountered along the main spine, with a walkable tile adjacent to each one. */
const SPINE_RELICS: Readonly<Record<string, { relicId: string; stand: { x: number; y: number } }>> = {
  foundry_cellar: { relicId: "relic_cellar_crucible", stand: { x: 25, y: 5 } },
  foundry_courtyard: { relicId: "relic_courtyard_brazier", stand: { x: 16, y: 5 } },
  wardens_gate: { relicId: "relic_wardens_reliquary", stand: { x: 4, y: 5 } },
  ashen_causeway: { relicId: "relic_causeway_pyre", stand: { x: 4, y: 14 } },
};

function unwrap<T extends { ok: boolean }>(result: T, label: string): Extract<T, { ok: true }> {
  if (!result.ok) {
    const error = (result as unknown as { error?: { code?: string; message?: string } }).error;
    throw new Error(`${label} failed: ${error?.code ?? "UNKNOWN"} ${error?.message ?? ""}`);
  }
  return result as Extract<T, { ok: true }>;
}

function newBinder(classId: string): GameSessionState {
  const cls = classCatalog[classId];
  const created = createGameSession(zoneCatalog[worldMap.startZoneId], factionCatalog, {
    creation: {
      classId,
      name: `Integration ${cls.name}`,
      attributes: { vitality: 1, soulBreath: 1, power: 1, guile: 0 },
      skillIds: [...cls.defaultSkills],
    },
    classCatalog,
    skillCatalog,
  });
  return markPrologueSeen(created);
}

function defeatAllEnemies(session: GameSessionState): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) => (u.faction === "enemy" ? { ...u, hp: 0 } : u)),
    },
  };
}

function standPlayerAt(session: GameSessionState, pos: { x: number; y: number }): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) => (u.isPlayer ? { ...u, position: { ...pos } } : u)),
    },
  };
}

function settleQuests(session: GameSessionState): GameSessionState {
  return evaluateQuests(session, questCatalog, itemCatalog, zoneCatalog, factionCatalog).session;
}

function talk(session: GameSessionState, npcId: string, ...choiceIds: string[]): GameSessionState {
  let current = unwrap(startDialogueInSession(session, npcId, dialogueCatalog), `talk ${npcId}`).session;
  for (const choiceId of choiceIds) {
    current = unwrap(
      chooseDialogueOptionInSession(
        current,
        choiceId,
        dialogueCatalog,
        factionCatalog,
        questCatalog,
        itemCatalog
      ),
      `choose ${choiceId}`
    ).session;
  }
  return current;
}

function go(session: GameSessionState, zoneId: string): GameSessionState {
  const moved = unwrap(travelToZone(session, zoneId, worldMap, zoneCatalog, travelOptions), `travel ${zoneId}`);
  expect(moved.session.zoneId).toBe(zoneId);
  expect(moved.session.visitedZones).toContain(zoneId);
  return moved.session;
}

/** Absorbs (high Corruption arc) or seals (low Corruption arc) the relic in the current zone. */
function resolveSpineRelic(session: GameSessionState, arc: CorruptionArc): GameSessionState {
  const spec = SPINE_RELICS[session.zoneId];
  if (!spec) return session;
  const positioned = standPlayerAt(session, spec.stand);
  const before = positioned.factions.corruption;
  if (arc === "high") {
    const absorbed = unwrap(
      absorbAshRelicInSession(positioned, spec.relicId, relicCatalog, relicOptions),
      `absorb ${spec.relicId}`
    );
    expect(absorbed.session.factions.corruption).toBeGreaterThan(before);
    expect(absorbed.session.consumedRelics).toContain(spec.relicId);
    return absorbed.session;
  }
  const sealed = unwrap(
    sealAshRelicInSession(positioned, spec.relicId, relicCatalog, relicOptions),
    `seal ${spec.relicId}`
  );
  expect(sealed.session.factions.corruption).toBe(before);
  expect(sealed.session.sealedRelics).toContain(spec.relicId);
  return sealed.session;
}

function withTrustedStanding(session: GameSessionState, factionId: MajorFactionId): GameSessionState {
  return {
    ...session,
    factions: {
      ...session.factions,
      standings: {
        ...session.factions.standings,
        [factionId]: { ...session.factions.standings[factionId], reputation: 20, hostile: false },
      },
    },
  };
}

interface CampaignRun {
  readonly finalSession: GameSessionState;
  readonly zonesVisitedInOrder: readonly string[];
}

function playFullCampaign(path: FactionPathSpec, arc: CorruptionArc): CampaignRun {
  const route: string[] = [];
  let s = newBinder(path.classId);
  route.push(s.zoneId);
  expect(s.zoneId).toBe("foundry_quarters");
  expect(s.seenPrologue).toBe(true);
  expect(s.factions.corruption).toBe(0);

  // ── Act I: Apprentice Quarters → Cellar Exit Gate → Foundry Courtyard ──
  s = talk(s, "taskmaster_brann", path.brannStance);
  expect(s.factions.flags.brann_intro_stance_chosen).toBe(true);

  s = unwrap(
    travelViaExit(s, "quarters_to_cellar", worldMap, zoneCatalog, travelOptions),
    "quarters_to_cellar"
  ).session;
  route.push(s.zoneId);
  expect(s.zoneId).toBe("foundry_cellar");

  s = talk(s, "veylan", "veylan_ask_seal");
  s = settleQuests(defeatAllEnemies(s));
  expect(s.completedQuestIds).toContain("escape_cellar");
  s = resolveSpineRelic(s, arc);

  // Walk the cleared cellar to the Exit Gate and step through it.
  const pathToGate = findExplorationPath(s, "player", s.exitTile);
  expect(pathToGate, "cellar Exit Gate must be reachable once guards fall").not.toBeNull();
  s = unwrap(
    travelViaExit(s, "cellar_exit_gate", worldMap, zoneCatalog, travelOptions),
    "cellar_exit_gate"
  ).session;
  route.push(s.zoneId);
  expect(s.zoneId).toBe("foundry_courtyard");

  s = settleQuests(defeatAllEnemies(s));
  expect(s.completedQuestIds).toContain("purge_courtyard");
  expect(s.completedQuestIds).toContain("main_act1_broken_kilns");
  s = resolveSpineRelic(s, arc);

  // ── Act II: Warden's Gate envoy terms → Ashfall Outpost ──
  s = go(s, "wardens_gate");
  route.push(s.zoneId);
  s = talk(s, "envoy_maren", "maren_ask_indenture");
  expect(s.factions.flags.indenture_offer_heard).toBe(true);
  s = resolveSpineRelic(s, arc);

  // The Crucible Sanctum climax is covered by dedicated combat suites; record it as overcome.
  s = { ...s, clearedBonusZones: [...s.clearedBonusZones, "crucible_sanctum"] };
  s = go(s, "ashfall_outpost");
  route.push(s.zoneId);
  expect(s.completedQuestIds).toContain("main_act2_price_of_freedom");

  // ── Act III: Ash-Gate Camp, the Outlands threshold, and formal allegiance ──
  for (const hop of ["ash_gate_camp", "ashfall_outpost", "ashen_causeway"]) {
    s = go(s, hop);
    route.push(s.zoneId);
  }
  s = resolveSpineRelic(s, arc);
  s = go(s, "ashfall_outpost");
  route.push(s.zoneId);

  s = withTrustedStanding(s, path.factionId);
  s = talk(s, "outpost_envoy_kaelen", "kaelen_open_allegiance_hall", path.swearChoiceId);
  expect(s.factions.allegiance).toBe(path.factionId);
  expect(s.completedQuestIds).toContain(path.oathQuestId);
  expect(s.completedQuestIds).toContain("main_act3_outlands_threshold");

  // ── Climax: proclaim the Final Decree through Envoy Kaelen ──
  expect(canTriggerCampaignEnding(s)).toBe(false);
  s = talk(s, "outpost_envoy_kaelen", "kaelen_final_decree", "kaelen_confirm_final_decree");
  expect(canTriggerCampaignEnding(s)).toBe(true);

  return { finalSession: s, zonesVisitedInOrder: route };
}

const MATRIX = FACTION_PATHS.flatMap((path) =>
  (["low", "high"] as const).map((arc) => [`${path.factionId} / ${arc} corruption`, path, arc] as const)
);

describe("Full-campaign faction × Corruption paths → Modular Epilogue", () => {
  it.each(MATRIX)("%s resolves cleanly into the Modular Epilogue", (_label, path, arc) => {
    const { finalSession, zonesVisitedInOrder } = playFullCampaign(path, arc);

    expect(zonesVisitedInOrder.slice(0, 3)).toEqual([
      "foundry_quarters",
      "foundry_cellar",
      "foundry_courtyard",
    ]);

    const expectedTier = arc === "high" ? "consumed" : "unblemished";
    expect(getAshCorruptionTier(finalSession.factions.corruption)).toBe(expectedTier);
    if (arc === "high") {
      expect(finalSession.factions.corruption).toBeGreaterThanOrEqual(70);
      expect(finalSession.consumedRelics).toHaveLength(4);
      expect(finalSession.sealedRelics).toHaveLength(0);
    } else {
      expect(finalSession.factions.corruption).toBe(0);
      expect(finalSession.sealedRelics).toHaveLength(4);
      expect(finalSession.consumedRelics).toHaveLength(0);
    }

    const triggered = triggerCampaignEnding(finalSession);
    expect(triggered.session.endingTriggered).toBe(true);
    expect(triggered.session.resolvedEndingId).toBe(triggered.ending.id);
    if (arc === "high") {
      expect(triggered.ending.id).toBe("ash_tyrant");
    } else {
      expect(triggered.ending.id).not.toBe("ash_tyrant");
    }

    const epilogue = assembleModularEpilogue(triggered.session, epilogueCatalog);
    expect(epilogue.allegianceKey).toBe(path.factionId);
    expect(epilogue.indentureFate).toBe(path.expectedIndenture);
    expect(epilogue.marchesOutcome).toBe(path.expectedMarches);
    expect(epilogue.corruptionTier).toBe(expectedTier);
    expect(epilogue.relicLegacy).toBe(arc === "high" ? "absorbed_majority" : "sealed_majority");
    expect(epilogue.slides.map((slide) => slide.category)).toEqual([
      "allegiance",
      "indenture",
      "corruption",
      "marches",
      "relics",
    ]);
    for (const slide of epilogue.slides) {
      expect(slide.title.trim().length).toBeGreaterThan(0);
      expect(slide.body.trim().length).toBeGreaterThan(0);
      expect(slide.assetKey.trim().length).toBeGreaterThan(0);
      expect(slide.body).not.toMatch(/\b\d+d\d+\b/i);
    }
    expect(epilogue.slides[0].detailLine).toContain(triggered.ending.title);

    // Save → load at the epilogue reproduces an identical epilogue deck.
    const reloaded = unwrap(deserializeSession(serializeSession(triggered.session)), "reload epilogue save");
    expect(assembleModularEpilogue(reloaded.session, epilogueCatalog)).toEqual(epilogue);
    expect(canTriggerCampaignEnding(reloaded.session)).toBe(false);

    // Continuing to explore afterward never re-triggers the epilogue.
    const roaming = continueExploringAfterEnding(reloaded.session);
    expect(roaming.continueAfterEnding).toBe(true);
    expect(canTriggerCampaignEnding(roaming)).toBe(false);
    const stillTravels = unwrap(
      travelToZone(roaming, "ash_gate_camp", worldMap, zoneCatalog, travelOptions),
      "post-epilogue travel"
    );
    expect(stillTravels.session.zoneId).toBe("ash_gate_camp");
  });

  it("produces distinct epilogue decks for every faction × Corruption combination", () => {
    const signatures = new Set<string>();
    for (const [, path, arc] of MATRIX) {
      const { finalSession } = playFullCampaign(path, arc);
      const epilogue = assembleModularEpilogue(triggerCampaignEnding(finalSession).session, epilogueCatalog);
      signatures.add(epilogue.slides.map((slide) => slide.id).join("|"));
    }
    expect(signatures.size).toBe(MATRIX.length);
  });

  it("is fully deterministic: replaying the same path yields byte-identical saves", () => {
    const path = FACTION_PATHS[0];
    const first = serializeSession(playFullCampaign(path, "low").finalSession);
    const second = serializeSession(playFullCampaign(path, "low").finalSession);
    expect(second).toBe(first);
  });

  it("locks rival allegiance paths after swearing an oath", () => {
    const { finalSession } = playFullCampaign(FACTION_PATHS[1], "low");
    const rivals = FACTION_PATHS.filter((p) => p.factionId !== "ashbound");
    for (const rival of rivals) {
      const retry = startDialogueInSession(
        withTrustedStanding(finalSession, rival.factionId),
        "outpost_envoy_kaelen",
        dialogueCatalog
      );
      expect(retry.ok).toBe(true);
      if (!retry.ok) continue;
      const openHall = chooseDialogueOptionInSession(
        retry.session,
        "kaelen_open_allegiance_hall",
        dialogueCatalog,
        factionCatalog,
        questCatalog,
        itemCatalog
      );
      // The allegiance hall itself is closed once an oath is sworn.
      expect(openHall.ok).toBe(false);
    }
    expect(finalSession.factions.allegiance).toBe("ashbound");
  });
});
