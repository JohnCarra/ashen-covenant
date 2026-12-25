import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import { rawZones } from "../src/data/zoneData";
import {
  MERCHANT_FACTION_ID,
  buyMerchantItem,
  changeCorruption,
  changeReputation,
  chooseDialogueOptionInSession,
  createDialogueCatalog,
  createFactionCatalog,
  createFactionState,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createZoneCatalog,
  deserializeSession,
  evaluateDialogueChoices,
  evaluateQuests,
  findShortestPath,
  getChoiceConsequenceTags,
  getCorruptionTier,
  getItemQuantity,
  getMerchantBuyPrice,
  getMerchantPriceModifier,
  getMerchantStock,
  getQuestStates,
  isQuestLockedOut,
  resolveCampaignEnding,
  resolveDialogueNodeText,
  serializeSession,
  setFactionHostile,
  setWorldFlag,
  startDialogueInSession,
  type GameSessionState,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);

function createZoneSession(zoneId: string, seed = 101): GameSessionState {
  return createGameSession(zoneCatalog[zoneId], factionCatalog, { seed });
}

describe("Civil War Faction Envoys & Zone Placement", () => {
  it("places 3 Faction Envoys on verified walkable, reachable, non-blocking tiles", () => {
    const expected = [
      {
        zoneId: "foundry_courtyard",
        npcId: "envoy_brenna",
        dialogueId: "envoy_vigil_brenna",
      },
      {
        zoneId: "wardens_gate",
        npcId: "envoy_maren",
        dialogueId: "envoy_hearth_maren",
      },
      {
        zoneId: "sunken_cistern",
        npcId: "envoy_cassian",
        dialogueId: "envoy_ledger_cassian",
      },
    ] as const;

    for (const entry of expected) {
      const zone = zoneCatalog[entry.zoneId];
      expect(zone).toBeDefined();
      const npc = zone.npcs.find((n) => n.id === entry.npcId);
      expect(npc).toBeDefined();
      expect(npc?.dialogueId).toBe(entry.dialogueId);
      expect(Object.hasOwn(dialogueCatalog, entry.dialogueId)).toBe(true);

      const session = createZoneSession(entry.zoneId);
      const pos = npc!.position;
      expect(session.combat.grid.tiles[pos.y][pos.x]).toBe("floor");
      expect(
        zone.props.some((p) => p.position.x === pos.x && p.position.y === pos.y)
      ).toBe(false);
      expect(
        zone.enemies.some(
          (e) => e.position.x === pos.x && e.position.y === pos.y
        )
      ).toBe(false);

      const blocked = [
        ...zone.npcs.map((n) => n.position),
        ...zone.props
          .filter((p) => ["vial_pedestal", "brazier", "chest"].includes(p.type))
          .map((p) => p.position),
      ];
      const pathToExit = findShortestPath(
        session.combat.grid,
        zone.playerStart,
        zone.exitTile,
        blocked
      );
      expect(pathToExit).not.toBeNull();

      const adjacentTile = [
        { x: pos.x + 1, y: pos.y },
        { x: pos.x - 1, y: pos.y },
        { x: pos.x, y: pos.y + 1 },
        { x: pos.x, y: pos.y - 1 },
      ].find(
        (candidate) =>
          findShortestPath(
            session.combat.grid,
            zone.playerStart,
            candidate,
            blocked
          ) !== null
      );
      expect(adjacentTile).toBeDefined();
    }
  });
});

describe("Standing-Aware & Corruption-Aware Envoy Dialogue", () => {
  it("resolves dynamic greetings based on corruption, standing tier, and rival flags", () => {
    const brennaTree = dialogueCatalog.envoy_vigil_brenna;
    const greetingNode = brennaTree.nodes.brenna_greeting;

    const neutralText = resolveDialogueNodeText(
      greetingNode,
      {
        factionState: createFactionState(factionCatalog),
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(neutralText).toContain("Civil war is tearing");

    const friendlyText = resolveDialogueNodeText(
      greetingNode,
      {
        factionState: createFactionState(factionCatalog, {
          initialReputations: { crowns_vigil: 30 },
        }),
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(friendlyText).toContain("spoke well of your discipline");

    const rebelFlagText = resolveDialogueNodeText(
      greetingNode,
      {
        factionState: createFactionState(factionCatalog, {
          flags: { decreed_hearth_rebellion: true },
        }),
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(rebelFlagText).toContain("forever barred");

    const highCorruptionText = resolveDialogueNodeText(
      greetingNode,
      {
        factionState: createFactionState(factionCatalog, {
          corruption: 45,
          initialReputations: { crowns_vigil: 40 },
        }),
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(highCorruptionText).toContain("Forbidden Vial ash");
  });

  it("gates hidden and visible choices by corruption and exposes plain-English consequence tags", () => {
    const brennaTree = dialogueCatalog.envoy_vigil_brenna;
    const lowEval = evaluateDialogueChoices(
      brennaTree,
      "brenna_greeting",
      {
        factionState: createFactionState(factionCatalog),
        skills: { persuasion: 5 },
        rngState: 1,
      },
      factionCatalog
    );
    expect(lowEval.ok).toBe(true);
    if (!lowEval.ok) return;

    // Hidden corruption choice omitted below 40 corruption
    expect(
      lowEval.choices.some((c) => c.choice.id === "brenna_corrupt_threat")
    ).toBe(false);

    const decreeChoice = lowEval.choices.find(
      (c) => c.choice.id === "accept_vigil_decree"
    );
    expect(decreeChoice?.available).toBe(true);
    const tagLabels = (decreeChoice?.consequenceTags ?? []).map((t) => t.label);
    expect(tagLabels).toContain("+25 Crown's Vigil");
    expect(tagLabels).toContain("-12 Free-Hearth");
    expect(tagLabels).toContain("-12 Red Tithe");

    // High corruption reveals hidden threat choice on Brenna
    const highEval = evaluateDialogueChoices(
      brennaTree,
      "brenna_greeting",
      {
        factionState: createFactionState(factionCatalog, { corruption: 45 }),
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(highEval.ok).toBe(true);
    if (!highEval.ok) return;
    expect(
      highEval.choices.some((c) => c.choice.id === "brenna_corrupt_threat")
    ).toBe(true);

    // Cassian keeps claim_ash_crown visible-but-locked at low corruption, unlocked at 40+
    const cassianTree = dialogueCatalog.envoy_ledger_cassian;
    const cassianLow = evaluateDialogueChoices(
      cassianTree,
      "cassian_greeting",
      {
        factionState: createFactionState(factionCatalog, { corruption: 10 }),
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(cassianLow.ok).toBe(true);
    if (!cassianLow.ok) return;
    const lockedAsh = cassianLow.choices.find(
      (c) => c.choice.id === "claim_ash_crown"
    );
    expect(lockedAsh?.available).toBe(false);
    expect(lockedAsh?.failedReasons[0]).toContain("corruption >= 40");

    const tags = getChoiceConsequenceTags(lockedAsh!.choice, factionCatalog);
    expect(tags.some((t) => t.kind === "corruption" && t.label === "+15 Corruption")).toBe(true);
    expect(tags.some((t) => t.kind === "hostile" && t.label === "Crown's Vigil Hostile")).toBe(true);
  });

  it("rejects unknown faction references inside textVariants during catalog creation", () => {
    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "invalid_variant_tree",
            startNodeId: "n1",
            nodes: [
              {
                id: "n1",
                speaker: "Envoy",
                text: "Default",
                textVariants: [
                  {
                    conditions: [
                      {
                        type: "standing",
                        factionId: "phantom_order",
                        oneOf: ["allied"],
                      },
                    ],
                    text: "Hi",
                  },
                ],
                isTerminal: true,
                choices: [],
              },
            ],
          },
        ],
        factionCatalog
      )
    ).toThrow(/unknown faction "phantom_order"/);
  });
});

describe("Mutually Exclusive Faction Quests & Exclusive Reward Items", () => {
  it("completes The Iron Decree, grants Justiciar's Oath-Halberd, and locks out The Liberation Pact", () => {
    const start = createZoneSession("foundry_courtyard");
    const talked = startDialogueInSession(start, "envoy_brenna", dialogueCatalog);
    expect(talked.ok).toBe(true);
    if (!talked.ok) return;

    const chosen = chooseDialogueOptionInSession(
      talked.session,
      "accept_vigil_decree",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(chosen.ok).toBe(true);
    if (!chosen.ok) return;

    const after = chosen.session;
    expect(after.completedQuestIds).toContain("vigil_iron_decree");
    expect(getItemQuantity(after.inventory, "vigil_justiciar_halberd")).toBe(1);
    expect(after.factions.standings.crowns_vigil.reputation).toBe(25);
    expect(after.factions.standings.free_hearth.reputation).toBe(-12);

    const states = getQuestStates(after, questCatalog, zoneCatalog, itemCatalog);
    const vigilQuest = states.find((q) => q.quest.id === "vigil_iron_decree");
    const hearthQuest = states.find((q) => q.quest.id === "hearth_liberation_pact");

    expect(vigilQuest?.status).toBe("completed");
    expect(hearthQuest?.status).toBe("failed");
    expect(hearthQuest?.failed).toBe(true);
    expect(hearthQuest?.progressLabel).toBe("Locked Out");
    expect(hearthQuest?.lockoutReason).toContain("Iron Decree");
    expect(isQuestLockedOut(after, questCatalog.byId.hearth_liberation_pact)).toBe(true);

    // Even if the rival flag were forced true later, evaluateQuests must NOT complete a locked-out quest
    const forcedFlag = setWorldFlag(after.factions, "decreed_hearth_rebellion", true);
    expect(forcedFlag.ok).toBe(true);
    if (!forcedFlag.ok) return;
    const tampered = { ...after, factions: forcedFlag.state };
    const evalRes = evaluateQuests(tampered, questCatalog, itemCatalog, zoneCatalog);
    expect(evalRes.completedNow.some((q) => q.id === "hearth_liberation_pact")).toBe(false);
    expect(evalRes.session.completedQuestIds).not.toContain("hearth_liberation_pact");
  });

  it("completes The Liberation Pact, grants Hearthbound Ward-Mantle, and locks out The Iron Decree", () => {
    const start = createZoneSession("wardens_gate");
    const talked = startDialogueInSession(start, "envoy_maren", dialogueCatalog);
    expect(talked.ok).toBe(true);
    if (!talked.ok) return;

    const chosen = chooseDialogueOptionInSession(
      talked.session,
      "accept_hearth_pact",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(chosen.ok).toBe(true);
    if (!chosen.ok) return;

    const after = chosen.session;
    expect(after.completedQuestIds).toContain("hearth_liberation_pact");
    expect(getItemQuantity(after.inventory, "hearthbound_mantle")).toBe(1);

    const vigilState = getQuestStates(after, questCatalog, zoneCatalog, itemCatalog).find(
      (q) => q.quest.id === "vigil_iron_decree"
    );
    expect(vigilState?.status).toBe("failed");
    expect(vigilState?.failed).toBe(true);
  });

  it("enforces mutual exclusion between Silver Charter and Ash Sovereign's Claim, and keeps reward items off generic merchant stock", () => {
    const start = createZoneSession("sunken_cistern");
    const stockIds = getMerchantStock(start, itemCatalog).map((e) => e.item.id);
    expect(stockIds).not.toContain("vigil_justiciar_halberd");
    expect(stockIds).not.toContain("hearthbound_mantle");
    expect(stockIds).not.toContain("ledger_arbiter_seal");

    // Path A: Silver Charter locks out Covenant of Ash
    const talked = startDialogueInSession(start, "envoy_cassian", dialogueCatalog);
    expect(talked.ok).toBe(true);
    if (!talked.ok) return;

    const signed = chooseDialogueOptionInSession(
      talked.session,
      "sign_ledger_charter",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(signed.ok).toBe(true);
    if (!signed.ok) return;
    expect(signed.session.completedQuestIds).toContain("ledger_silver_charter");
    expect(getItemQuantity(signed.session.inventory, "ledger_arbiter_seal")).toBe(1);

    const ashStateAfterCharter = getQuestStates(
      signed.session,
      questCatalog,
      zoneCatalog,
      itemCatalog
    ).find((q) => q.quest.id === "covenant_of_ash");
    expect(ashStateAfterCharter?.status).toBe("failed");

    // Path B: Claiming Ash Crown at corruption 45 locks out Silver Charter
    const corrupted = changeCorruption(start.factions, 45);
    expect(corrupted.ok).toBe(true);
    if (!corrupted.ok) return;
    const corruptStart = { ...start, factions: corrupted.state };
    const talkedCorrupt = startDialogueInSession(
      corruptStart,
      "envoy_cassian",
      dialogueCatalog
    );
    expect(talkedCorrupt.ok).toBe(true);
    if (!talkedCorrupt.ok) return;

    const claimed = chooseDialogueOptionInSession(
      talkedCorrupt.session,
      "claim_ash_crown",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.session.completedQuestIds).toContain("covenant_of_ash");
    const charterStateAfterAsh = getQuestStates(
      claimed.session,
      questCatalog,
      zoneCatalog,
      itemCatalog
    ).find((q) => q.quest.id === "ledger_silver_charter");
    expect(charterStateAfterAsh?.status).toBe("failed");
  });
});

describe("Faction-Standing Merchant Price Modifiers", () => {
  it("applies -15% allied, -10% friendly, 0% neutral, +10% unfriendly, and +15% hostile rates", () => {
    const base = { ...createZoneSession("foundry_cellar"), gold: 500 };

    const cases: readonly [number, number, string][] = [
      [60, -15, "allied"],
      [25, -10, "friendly"],
      [0, 0, "neutral"],
      [-25, 10, "unfriendly"],
      [-60, 15, "hostile"],
    ];

    for (const [rep, expectedDelta, expectedTier] of cases) {
      const shifted = changeReputation(
        base.factions,
        factionCatalog,
        MERCHANT_FACTION_ID,
        rep,
        { applySpillover: false }
      );
      expect(shifted.ok).toBe(true);
      if (!shifted.ok) return;
      const session = { ...base, factions: shifted.state };
      const mod = getMerchantPriceModifier(session);
      expect(mod.standingTier).toBe(expectedTier);
      expect(mod.percentDelta).toBe(expectedDelta);

      const expectedSwordPrice = Math.round(
        itemCatalog.sovereign_signet.value * mod.multiplier
      );
      const stockEntry = getMerchantStock(session, itemCatalog).find(
        (e) => e.item.id === "sovereign_signet"
      );
      expect(stockEntry?.basePrice).toBe(120);
      expect(stockEntry?.price).toBe(expectedSwordPrice);

      const purchase = buyMerchantItem(session, "sovereign_signet", itemCatalog);
      expect(purchase.ok).toBe(true);
      if (!purchase.ok) return;
      expect(purchase.cost).toBe(expectedSwordPrice);
      expect(purchase.session.gold).toBe(500 - expectedSwordPrice);
    }
  });

  it("applies hostile markup when faction is locked hostile and handles edge-case prices/factions", () => {
    const base = createZoneSession("foundry_cellar");
    const hostileRes = setFactionHostile(
      base.factions,
      factionCatalog,
      MERCHANT_FACTION_ID,
      true,
      true
    );
    expect(hostileRes.ok).toBe(true);
    if (!hostileRes.ok) return;

    // 30g base -> 35g hostile (+15%); player carrying 30g cannot afford it
    const hostileSession = { ...base, gold: 30, factions: hostileRes.state };
    expect(getMerchantPriceModifier(hostileSession).percentDelta).toBe(15);
    const failBuy = buyMerchantItem(hostileSession, "iron_dagger", itemCatalog);
    expect(failBuy.ok).toBe(false);
    if (!failBuy.ok) {
      expect(failBuy.error.code).toBe("INSUFFICIENT_GOLD");
    }

    // Unknown merchant faction gracefully falls back to 1.0x
    expect(getMerchantPriceModifier(base, "nonexistent_guild").multiplier).toBe(1);
    expect(getMerchantBuyPrice(0, { multiplier: 1.15 })).toBe(0);
    expect(getMerchantBuyPrice(1, { multiplier: 0.1 })).toBe(1);
  });
});

describe("Corruption-Aware Branching Campaign Endings (resolveCampaignEnding)", () => {
  it("resolves all 5 distinct endings deterministically with high-corruption override", () => {
    const base = createZoneSession("crucible_sanctum");

    // 1. High corruption (>= 50) overrides even a sworn Vigil decree
    const corruptVigilFlags = setWorldFlag(base.factions, "decreed_vigil_order", true);
    expect(corruptVigilFlags.ok).toBe(true);
    if (!corruptVigilFlags.ok) return;
    const corruptVigilRep = changeReputation(
      corruptVigilFlags.state,
      factionCatalog,
      "crowns_vigil",
      60,
      { applySpillover: false }
    );
    expect(corruptVigilRep.ok).toBe(true);
    if (!corruptVigilRep.ok) return;
    const corruptHigh = changeCorruption(corruptVigilRep.state, 55);
    expect(corruptHigh.ok).toBe(true);
    if (!corruptHigh.ok) return;

    const tyrantEnding = resolveCampaignEnding({
      ...base,
      factions: corruptHigh.state,
    });
    expect(tyrantEnding.id).toBe("ash_tyrant");
    expect(tyrantEnding.corruptionTier).toBe("corrupted");
    expect(tyrantEnding.slides).toHaveLength(3);

    // 1b. Claimed Ash Crown at corruption 40 also resolves Ash Tyrant
    const claimFlag = setWorldFlag(base.factions, "ash_tyrant_claimed", true);
    expect(claimFlag.ok).toBe(true);
    if (!claimFlag.ok) return;
    const claimCorr = changeCorruption(claimFlag.state, 40);
    expect(claimCorr.ok).toBe(true);
    if (!claimCorr.ok) return;
    expect(
      resolveCampaignEnding({ ...base, factions: claimCorr.state }).id
    ).toBe("ash_tyrant");

    // 2. Loyalist Restoration (Vigil decree + tainted corruption note)
    const vigilFlag = setWorldFlag(base.factions, "decreed_vigil_order", true);
    expect(vigilFlag.ok).toBe(true);
    if (!vigilFlag.ok) return;
    const vigilTainted = changeCorruption(vigilFlag.state, 30);
    expect(vigilTainted.ok).toBe(true);
    if (!vigilTainted.ok) return;
    const loyalistEnding = resolveCampaignEnding({
      ...base,
      factions: vigilTainted.state,
    });
    expect(loyalistEnding.id).toBe("loyalist_restoration");
    expect(loyalistEnding.dominantFactionId).toBe("crowns_vigil");
    expect(loyalistEnding.corruptionTier).toBe("tainted");
    expect(loyalistEnding.slides[2].body).toContain("Forbidden Vials");

    // 3. Construct Liberation (Free-Hearth pact)
    const hearthFlag = setWorldFlag(base.factions, "decreed_hearth_rebellion", true);
    expect(hearthFlag.ok).toBe(true);
    if (!hearthFlag.ok) return;
    const liberationEnding = resolveCampaignEnding({
      ...base,
      factions: hearthFlag.state,
    });
    expect(liberationEnding.id).toBe("construct_liberation");
    expect(liberationEnding.dominantFactionId).toBe("free_hearth");

    // 4. Silver Compact (Ledger charter)
    const ledgerFlag = setWorldFlag(base.factions, "ledger_charter_signed", true);
    expect(ledgerFlag.ok).toBe(true);
    if (!ledgerFlag.ok) return;
    const guildEnding = resolveCampaignEnding({
      ...base,
      factions: ledgerFlag.state,
    });
    expect(guildEnding.id).toBe("guild_compact");
    expect(guildEnding.dominantFactionId).toBe("silver_ledger");

    // 5. Independent Balance / Unbound Path (neutral standings or unbound vow)
    const unboundEnding = resolveCampaignEnding(base);
    expect(unboundEnding.id).toBe("unbound_balance");
    expect(unboundEnding.dominantFactionId).toBeNull();

    const unboundVowFlag = setWorldFlag(base.factions, "unbound_covenant_vowed", true);
    expect(unboundVowFlag.ok).toBe(true);
    if (!unboundVowFlag.ok) return;
    const unboundRep = changeReputation(
      unboundVowFlag.state,
      factionCatalog,
      "silver_ledger",
      30,
      { applySpillover: false }
    );
    expect(unboundRep.ok).toBe(true);
    if (!unboundRep.ok) return;
    expect(
      resolveCampaignEnding({ ...base, factions: unboundRep.state }).id
    ).toBe("unbound_balance");

    // Verify all 5 endings have distinct IDs, 3 slides, and zero raw dice notation
    const allEndings = [
      tyrantEnding,
      loyalistEnding,
      liberationEnding,
      guildEnding,
      unboundEnding,
    ];
    expect(new Set(allEndings.map((e) => e.id)).size).toBe(5);
    for (const ending of allEndings) {
      expect(ending.slides.map((s) => s.heading)).toEqual([
        "Fate of the Foundry",
        "Fate of the Constructs",
        "Fate of Your Covenant",
      ]);
      const fullText = [
        ending.title,
        ending.subtitle,
        ending.bannerSummary,
        ...ending.slides.map((s) => s.body),
      ].join(" ");
      expect(fullText).not.toMatch(/\b\d+d\d+\b/i);
    }

    expect(getCorruptionTier(0)).toBe("pure");
    expect(getCorruptionTier(25)).toBe("tainted");
    expect(getCorruptionTier(50)).toBe("corrupted");
  });
});

describe("Legacy Save Compatibility (Pre-0.18.0 Saves)", () => {
  it("loads legacy save payloads missing civil-war flags/fields and resolves quests, trade, and endings cleanly", () => {
    const fresh = createZoneSession("foundry_cellar");
    const raw = JSON.parse(serializeSession(fresh)) as Record<string, unknown>;

    // Simulate a legacy save without newer optional fields or faction flags
    delete raw.completedQuestIds;
    delete raw.gold;
    delete raw.zoneStatesById;
    (raw.factions as { flags: Record<string, boolean> }).flags = {};

    const loaded = deserializeSession(JSON.stringify(raw));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const questStates = getQuestStates(
      loaded.session,
      questCatalog,
      zoneCatalog,
      itemCatalog
    );
    expect(questStates).toHaveLength(15);
    expect(questStates.every((q) => q.status === "active")).toBe(true);
    expect(getMerchantPriceModifier(loaded.session).multiplier).toBe(1);
    expect(resolveCampaignEnding(loaded.session).id).toBe("unbound_balance");
  });
});
