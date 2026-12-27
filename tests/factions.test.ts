import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import { rawZones } from "../src/data/zoneData";
import {
  ALLEGIANCE_MIN_STANDING,
  ALLEGIANCE_RIVAL_HOSTILE_REP,
  HOSTILE_CLEAR_THRESHOLD,
  HOSTILE_ENTER_THRESHOLD,
  MAJOR_FACTION_IDS,
  MAX_CORRUPTION,
  MAX_ORDER_AXIS,
  MAX_REPUTATION,
  MIN_CORRUPTION,
  MIN_ORDER_AXIS,
  MIN_REPUTATION,
  buyMerchantItem,
  canSwearAllegiance,
  changeCorruption,
  changeOrderAxis,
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
  evaluateCondition,
  evaluateDialogueChoices,
  formatReputationShiftLog,
  formatReputationTier,
  getFactionVendorTerms,
  getMajorFactions,
  getMerchantPriceModifier,
  getMerchantStock,
  getOrderAxisLabel,
  getQuestStates,
  getReputationTier,
  getStandingTier,
  getTrainerSkillOffers,
  hydrateFactionState,
  isMajorFaction,
  sellInventoryItem,
  serializeSession,
  setFactionHostile,
  setWorldFlag,
  startDialogueInSession,
  swearAllegiance,
  trainSkill,
  type GameSessionState,
} from "../src/core";

const catalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, catalog);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);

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

describe("createFactionCatalog", () => {
  it("loads and validates all 3 major factions and 5 regional factions from data/factions.json", () => {
    expect(Object.keys(catalog)).toEqual([
      "iron_covenant",
      "ashbound",
      "free_artificers",
      "crowns_vigil",
      "silver_ledger",
      "free_hearth",
      "red_tithe",
      "crows_toll",
    ]);
    expect(getMajorFactions(catalog).map((f) => f.id)).toEqual([
      ...MAJOR_FACTION_IDS,
    ]);
    expect(isMajorFaction(catalog, "iron_covenant")).toBe(true);
    expect(isMajorFaction(catalog, "ashbound")).toBe(true);
    expect(isMajorFaction(catalog, "free_artificers")).toBe(true);
    expect(isMajorFaction(catalog, "crowns_vigil")).toBe(false);
    expect(Object.isFrozen(catalog)).toBe(true);
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  });

  it("rejects duplicate IDs, self-rivalry, unknown rival/allegianceRival IDs, and bad multipliers", () => {
    const base = {
      id: "alpha",
      name: "Alpha",
      description: "Test",
      initialReputation: 0,
      rivals: {},
    };

    expect(() => createFactionCatalog([base, { ...base }])).toThrow(
      /Duplicate faction id: "alpha"/
    );
    expect(() =>
      createFactionCatalog([{ ...base, rivals: { alpha: 0.5 } }])
    ).toThrow(/cannot list itself as a rival/);
    expect(() =>
      createFactionCatalog([{ ...base, rivals: { missing: 0.5 } }])
    ).toThrow(/unknown rival faction "missing"/);
    expect(() =>
      createFactionCatalog([{ ...base, allegianceRivals: ["alpha"] }])
    ).toThrow(/cannot list itself as an allegiance rival/);
    expect(() =>
      createFactionCatalog([{ ...base, allegianceRivals: ["ghost"] }])
    ).toThrow(/unknown allegiance rival "ghost"/);
    expect(() =>
      createFactionCatalog([
        { ...base, rivals: { beta: 0 } },
        { ...base, id: "beta", name: "Beta" },
      ])
    ).toThrow();
    expect(() =>
      createFactionCatalog([
        { ...base, rivals: { beta: 1.5 } },
        { ...base, id: "beta", name: "Beta" },
      ])
    ).toThrow();
  });
});

describe("getStandingTier & getReputationTier", () => {
  it("maps legacy 5 standing tiers accurately across boundaries", () => {
    expect(getStandingTier(-100)).toBe("hostile");
    expect(getStandingTier(-50)).toBe("hostile");
    expect(getStandingTier(-49)).toBe("unfriendly");
    expect(getStandingTier(-20)).toBe("unfriendly");
    expect(getStandingTier(-19)).toBe("neutral");
    expect(getStandingTier(0)).toBe("neutral");
    expect(getStandingTier(19)).toBe("neutral");
    expect(getStandingTier(20)).toBe("friendly");
    expect(getStandingTier(49)).toBe("friendly");
    expect(getStandingTier(50)).toBe("allied");
    expect(getStandingTier(100)).toBe("allied");
  });

  it("maps 0.27.0 reputation tiers (Hostile/Suspicious/Neutral/Trusted/Allied) across exact boundaries", () => {
    expect(getReputationTier(-100)).toBe("hostile");
    expect(getReputationTier(-50)).toBe("hostile");
    expect(getReputationTier(-49)).toBe("suspicious");
    expect(getReputationTier(-15)).toBe("suspicious");
    expect(getReputationTier(-14)).toBe("neutral");
    expect(getReputationTier(0)).toBe("neutral");
    expect(getReputationTier(14)).toBe("neutral");
    expect(getReputationTier(15)).toBe("trusted");
    expect(getReputationTier(49)).toBe("trusted");
    expect(getReputationTier(50)).toBe("allied");
    expect(getReputationTier(100)).toBe("allied");

    // Hostile flag overrides positive reputation
    expect(getReputationTier(60, true)).toBe("hostile");
    expect(formatReputationTier("trusted")).toBe("Trusted");
    expect(formatReputationTier("suspicious")).toBe("Suspicious");
  });
});

describe("createFactionState", () => {
  it("initializes all factions at 0 reputation, orderAxis 0, and unaligned allegiance", () => {
    const state = createFactionState(catalog);

    expect(state.corruption).toBe(0);
    expect(state.orderAxis).toBe(0);
    expect(state.allegiance).toBeNull();
    expect(state.flags).toEqual({});
    expect(state.standings.iron_covenant).toEqual({
      reputation: 0,
      hostile: false,
      hostileLocked: false,
    });
    expect(state.standings.crowns_vigil).toEqual({
      reputation: 0,
      hostile: false,
      hostileLocked: false,
    });
  });

  it("supports negative initial reputation, orderAxis, and allegiance", () => {
    const state = createFactionState(catalog, {
      initialReputations: { crows_toll: -60, iron_covenant: 30 },
      corruption: 25,
      orderAxis: 40,
      allegiance: "iron_covenant",
      flags: { met_warden: true },
    });

    expect(state.standings.crows_toll.reputation).toBe(-60);
    expect(state.standings.crows_toll.hostile).toBe(true);
    expect(state.standings.iron_covenant.reputation).toBe(30);
    expect(state.corruption).toBe(25);
    expect(state.orderAxis).toBe(40);
    expect(state.allegiance).toBe("iron_covenant");
    expect(state.flags.met_warden).toBe(true);
  });

  it("rejects out-of-range corruption, orderAxis, unknown allegiance, and bad initial reputations", () => {
    expect(() => createFactionState(catalog, { corruption: -1 })).toThrow(
      RangeError
    );
    expect(() => createFactionState(catalog, { corruption: 101 })).toThrow(
      RangeError
    );
    expect(() => createFactionState(catalog, { orderAxis: -101 })).toThrow(
      RangeError
    );
    expect(() => createFactionState(catalog, { orderAxis: 101 })).toThrow(
      RangeError
    );
    expect(() =>
      createFactionState(catalog, { allegiance: "unknown_order" })
    ).toThrow(RangeError);
    expect(() =>
      createFactionState(catalog, { initialReputations: { nope: 10 } })
    ).toThrow(RangeError);
    expect(() =>
      createFactionState(catalog, { initialReputations: { crowns_vigil: 1.5 } })
    ).toThrow(RangeError);
  });
});

describe("changeReputation, rival ripples & Order axis", () => {
  it("applies cross-faction ripple on major Iron Covenant / Ashbound / Free Artificers gains", () => {
    const start = createFactionState(catalog);

    // Major Iron Covenant gain (+20) -> Ashbound -10, Free Artificers -4
    const res1 = changeReputation(start, catalog, "iron_covenant", 20);
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    expect(res1.state.standings.iron_covenant.reputation).toBe(20);
    expect(res1.state.standings.ashbound.reputation).toBe(-10);
    expect(res1.state.standings.free_artificers.reputation).toBe(-4);
    expect(res1.shifts[0].tierChanged).toBe(true);
    expect(res1.shifts[0].nextTier).toBe("trusted");

    const logLine = formatReputationShiftLog(res1.shifts, catalog);
    expect(logLine).toContain("The Iron Covenant standing +20 (Trusted)");
    expect(logLine).toContain("The Ashbound -10");
    expect(logLine).toContain("The Free Artificers -4");

    // applyRipple: false suppresses rival spillover
    const isolated = changeReputation(start, catalog, "ashbound", 20, {
      applyRipple: false,
    });
    expect(isolated.ok).toBe(true);
    if (!isolated.ok) return;
    expect(isolated.state.standings.ashbound.reputation).toBe(20);
    expect(isolated.state.standings.iron_covenant.reputation).toBe(0);
    expect(isolated.state.standings.free_artificers.reputation).toBe(0);
  });

  it("applies single-hop spillover only on positive gains and clamps to [-100, 100]", () => {
    const start = createFactionState(catalog);
    const boosted = changeReputation(start, catalog, "crowns_vigil", 20);
    expect(boosted.ok).toBe(true);
    if (!boosted.ok) return;

    expect(boosted.state.standings.crowns_vigil.reputation).toBe(20);
    expect(boosted.state.standings.free_hearth.reputation).toBe(-10);
    expect(boosted.state.standings.red_tithe.reputation).toBe(-10);
    expect(boosted.state.standings.silver_ledger.reputation).toBe(0);

    // Negative delta does NOT grant positive spillover to rivals
    const penalized = changeReputation(
      boosted.state,
      catalog,
      "crowns_vigil",
      -20
    );
    expect(penalized.ok).toBe(true);
    if (!penalized.ok) return;
    expect(penalized.state.standings.crowns_vigil.reputation).toBe(0);
    expect(penalized.state.standings.free_hearth.reputation).toBe(-10);

    const ceil = changeReputation(start, catalog, "iron_covenant", 250, {
      applyRipple: false,
    });
    expect(ceil.ok).toBe(true);
    if (!ceil.ok) return;
    expect(ceil.state.standings.iron_covenant.reputation).toBe(MAX_REPUTATION);

    const floor = changeReputation(ceil.state, catalog, "iron_covenant", -500);
    expect(floor.ok).toBe(true);
    if (!floor.ok) return;
    expect(floor.state.standings.iron_covenant.reputation).toBe(MIN_REPUTATION);
  });

  it("clamps orderAxis to [-100, 100], maps labels, and rejects non-integer deltas", () => {
    const start = createFactionState(catalog);
    const up = changeOrderAxis(start, 200);
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(up.next).toBe(MAX_ORDER_AXIS);
    expect(getOrderAxisLabel(up.next)).toBe("Iron Loyalist");

    const down = changeOrderAxis(up.state, -400);
    expect(down.ok).toBe(true);
    if (!down.ok) return;
    expect(down.next).toBe(MIN_ORDER_AXIS);
    expect(getOrderAxisLabel(down.next)).toBe("Avowed Rebel");

    expect(getOrderAxisLabel(20)).toBe("Order-Leaning");
    expect(getOrderAxisLabel(0)).toBe("Pragmatic Neutral");
    expect(getOrderAxisLabel(-20)).toBe("Rebel-Leaning");
    expect(changeOrderAxis(start, 2.5)).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
  });

  it("implements hostility hysteresis (-50 enter, -25 clear) and sticky lock", () => {
    const start = createFactionState(catalog);
    const drop = changeReputation(start, catalog, "crowns_vigil", -75);
    expect(drop.ok).toBe(true);
    if (!drop.ok) return;
    expect(drop.state.standings.crowns_vigil.reputation).toBe(-75);
    expect(drop.state.standings.crowns_vigil.hostile).toBe(true);
    expect(HOSTILE_ENTER_THRESHOLD).toBe(-50);

    const mid = changeReputation(drop.state, catalog, "crowns_vigil", 35, {
      applySpillover: false,
    });
    expect(mid.ok).toBe(true);
    if (!mid.ok) return;
    expect(mid.state.standings.crowns_vigil.hostile).toBe(true);

    const calm = changeReputation(mid.state, catalog, "crowns_vigil", 15, {
      applySpillover: false,
    });
    expect(calm.ok).toBe(true);
    if (!calm.ok) return;
    expect(calm.state.standings.crowns_vigil.reputation).toBe(
      HOSTILE_CLEAR_THRESHOLD
    );
    expect(calm.state.standings.crowns_vigil.hostile).toBe(false);

    const locked = setFactionHostile(
      calm.state,
      catalog,
      "crowns_vigil",
      true,
      true
    );
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;

    const repUp = changeReputation(locked.state, catalog, "crowns_vigil", 80, {
      applySpillover: false,
    });
    expect(repUp.ok).toBe(true);
    if (!repUp.ok) return;
    expect(repUp.state.standings.crowns_vigil.hostile).toBe(true);
    expect(repUp.state.standings.crowns_vigil.hostileLocked).toBe(true);

    const forgiven = setFactionHostile(
      repUp.state,
      catalog,
      "crowns_vigil",
      false
    );
    expect(forgiven.ok).toBe(true);
    if (!forgiven.ok) return;
    expect(forgiven.state.standings.crowns_vigil.hostile).toBe(false);
    expect(forgiven.state.standings.crowns_vigil.hostileLocked).toBe(false);
  });

  it("rejects unknown factions (including prototype keys) and invalid deltas", () => {
    const state = createFactionState(catalog);

    expect(changeReputation(state, catalog, "missing", 10)).toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_FACTION" },
    });
    expect(changeReputation(state, catalog, "toString", 10)).toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_FACTION" },
    });
    expect(changeReputation(state, catalog, "crowns_vigil", 2.5)).toMatchObject(
      {
        ok: false,
        error: { code: "INVALID_AMOUNT" },
      }
    );
  });
});

describe("Formal Allegiance Lock", () => {
  it("requires Trusted standing (15+), drops rival(s) to locked Hostile, and prevents switching", () => {
    const neutral = createFactionState(catalog, {
      initialReputations: { iron_covenant: ALLEGIANCE_MIN_STANDING - 1 },
    });
    expect(canSwearAllegiance(neutral, catalog, "iron_covenant").ok).toBe(
      false
    );
    expect(swearAllegiance(neutral, catalog, "iron_covenant")).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_STANDING" },
    });

    const trusted = createFactionState(catalog, {
      initialReputations: { iron_covenant: ALLEGIANCE_MIN_STANDING },
    });
    expect(canSwearAllegiance(trusted, catalog, "iron_covenant").ok).toBe(true);
    const sworn = swearAllegiance(trusted, catalog, "iron_covenant");
    expect(sworn.ok).toBe(true);
    if (!sworn.ok) return;

    expect(sworn.allegiance).toBe("iron_covenant");
    expect(sworn.state.allegiance).toBe("iron_covenant");
    expect(sworn.state.standings.ashbound.reputation).toBe(
      ALLEGIANCE_RIVAL_HOSTILE_REP
    );
    expect(sworn.state.standings.ashbound.hostile).toBe(true);
    expect(sworn.state.standings.ashbound.hostileLocked).toBe(true);
    expect(sworn.shifts.some((s) => s.factionId === "ashbound" && s.becameHostile)).toBe(true);

    // Cannot switch allegiance once locked
    expect(
      swearAllegiance(sworn.state, catalog, "free_artificers")
    ).toMatchObject({
      ok: false,
      error: { code: "ALLEGIANCE_ALREADY_LOCKED" },
    });

    // Swearing to Free Artificers turns BOTH Iron Covenant and Ashbound Hostile
    const guildTrusted = createFactionState(catalog, {
      initialReputations: { free_artificers: 20 },
    });
    const guildSworn = swearAllegiance(guildTrusted, catalog, "free_artificers");
    expect(guildSworn.ok).toBe(true);
    if (!guildSworn.ok) return;
    expect(guildSworn.state.standings.iron_covenant.hostile).toBe(true);
    expect(guildSworn.state.standings.ashbound.hostile).toBe(true);
  });
});

describe("Vendor & Trainer Faction Pricing, Hostile Refusal, and Gated Stock", () => {
  it("applies Allied (-15%), Trusted (-10%), Neutral (0%), Suspicious (+20%), and Hostile refusal on major faction vendors", () => {
    const base = {
      ...createGameSession(zoneCatalog.ashfall_outpost, catalog),
      gold: 500,
    };

    const tiers: readonly [number, string, number, boolean][] = [
      [55, "allied", -15, false],
      [20, "trusted", -10, false],
      [0, "neutral", 0, false],
      [-20, "suspicious", 20, false],
      [-55, "hostile", 20, true],
    ];

    for (const [rep, expectedTier, expectedDelta, expectedRefusal] of tiers) {
      const shifted = changeReputation(
        base.factions,
        catalog,
        "free_artificers",
        rep,
        { applyRipple: false }
      );
      expect(shifted.ok).toBe(true);
      if (!shifted.ok) return;

      const terms = getFactionVendorTerms(shifted.state, "free_artificers");
      expect(terms.tier).toBe(expectedTier);
      expect(terms.percentDelta).toBe(expectedDelta);
      expect(terms.refusesService).toBe(expectedRefusal);

      const session = { ...base, factions: shifted.state };
      const mod = getMerchantPriceModifier(session, "free_artificers");
      expect(mod.reputationTier).toBe(expectedTier);
      expect(mod.percentDelta).toBe(expectedDelta);
      expect(mod.refusesTrade).toBe(expectedRefusal);

      if (expectedRefusal) {
        expect(
          buyMerchantItem(session, "crimson_draught", itemCatalog, "free_artificers")
        ).toMatchObject({ ok: false, error: { code: "FACTION_HOSTILE" } });
        expect(
          sellInventoryItem(session, "crimson_draught", itemCatalog, "free_artificers")
        ).toMatchObject({ ok: false, error: { code: "FACTION_HOSTILE" } });
      } else {
        const expectedPrice = Math.round(
          itemCatalog.crimson_draught.value * mod.multiplier
        );
        const buy = buyMerchantItem(
          session,
          "crimson_draught",
          itemCatalog,
          "free_artificers"
        );
        expect(buy.ok).toBe(true);
        if (!buy.ok) return;
        expect(buy.cost).toBe(expectedPrice);
      }
    }
  });

  it("enforces faction-gated stock on major faction quartermasters", () => {
    const base = {
      ...createGameSession(zoneCatalog.ashfall_outpost, catalog),
      gold: 500,
    };

    // runed_band requires Trusted (15+) with free_artificers
    const neutralStock = getMerchantStock(base, itemCatalog, "free_artificers");
    const runedEntry = neutralStock.find((e) => e.item.id === "runed_band");
    expect(runedEntry?.lockedReason).toContain("Trusted");
    expect(
      buyMerchantItem(base, "runed_band", itemCatalog, "free_artificers")
    ).toMatchObject({ ok: false, error: { code: "FACTION_STANDING_REQUIRED" } });

    const trustedFactions = changeReputation(
      base.factions,
      catalog,
      "free_artificers",
      20,
      { applyRipple: false }
    );
    expect(trustedFactions.ok).toBe(true);
    if (!trustedFactions.ok) return;
    const trustedSession = { ...base, factions: trustedFactions.state };
    const buy = buyMerchantItem(
      trustedSession,
      "runed_band",
      itemCatalog,
      "free_artificers"
    );
    expect(buy.ok).toBe(true);
  });

  it("scales trainer prices by faction tier, enforces faction-gated training, and refuses Hostile players", () => {
    // Master Torin (iron_covenant) in Ashfall Outpost
    const baseOutpost = createGameSession(zoneCatalog.ashfall_outpost, catalog);
    const torinPos = baseOutpost.npcs.find((n) => n.id === "outpost_trainer_torin")!.position;
    let outpost = movePlayerTo(
      { ...baseOutpost, gold: 500 },
      torinPos.x,
      torinPos.y + 1
    );

    // Trusted (-10%): Leadership base 60 -> 54g
    const trustedCov = changeReputation(
      outpost.factions,
      catalog,
      "iron_covenant",
      20,
      { applyRipple: false }
    );
    expect(trustedCov.ok).toBe(true);
    if (!trustedCov.ok) return;
    const trainedTrusted = trainSkill(
      { ...outpost, factions: trustedCov.state },
      "outpost_trainer_torin",
      "leadership"
    );
    expect(trainedTrusted.ok).toBe(true);
    if (!trainedTrusted.ok) return;
    expect(trainedTrusted.goldSpent).toBe(54);

    // Suspicious (+20%): Leadership base 60 -> 72g
    const suspCov = changeReputation(
      outpost.factions,
      catalog,
      "iron_covenant",
      -20,
      { applyRipple: false }
    );
    expect(suspCov.ok).toBe(true);
    if (!suspCov.ok) return;
    const trainedSusp = trainSkill(
      { ...outpost, factions: suspCov.state },
      "outpost_trainer_torin",
      "leadership"
    );
    expect(trainedSusp.ok).toBe(true);
    if (!trainedSusp.ok) return;
    expect(trainedSusp.goldSpent).toBe(72);

    // Hostile: Torin refuses training
    const hostileCov = changeReputation(
      outpost.factions,
      catalog,
      "iron_covenant",
      -60,
      { applyRipple: false }
    );
    expect(hostileCov.ok).toBe(true);
    if (!hostileCov.ok) return;
    expect(
      trainSkill(
        { ...outpost, factions: hostileCov.state },
        "outpost_trainer_torin",
        "leadership"
      )
    ).toMatchObject({ ok: false, error: { code: "FACTION_HOSTILE" } });

    // Field Smith Hal (free_artificers) in Ash-Gate Camp: Artificer Lore gated at Trusted (15+)
    const baseCamp = createGameSession(zoneCatalog.ash_gate_camp, catalog);
    const halPos = baseCamp.npcs.find((n) => n.id === "camp_smith_hal")!.position;
    const camp = movePlayerTo(
      { ...baseCamp, gold: 500 },
      halPos.x - 1,
      halPos.y
    );
    const neutralOffers = getTrainerSkillOffers(camp, "camp_smith_hal");
    const loreOffer = neutralOffers.find((o) => o.skillId === "lore");
    expect(loreOffer?.canTrain).toBe(false);
    expect(loreOffer?.reason).toContain("Trusted");
    expect(trainSkill(camp, "camp_smith_hal", "lore")).toMatchObject({
      ok: false,
      error: { code: "FACTION_STANDING_REQUIRED" },
    });

    const trustedArt = changeReputation(
      camp.factions,
      catalog,
      "free_artificers",
      20,
      { applyRipple: false }
    );
    expect(trustedArt.ok).toBe(true);
    if (!trustedArt.ok) return;
    const trainedLore = trainSkill(
      { ...camp, factions: trustedArt.state },
      "camp_smith_hal",
      "lore"
    );
    expect(trainedLore.ok).toBe(true);
    if (!trainedLore.ok) return;
    expect(trainedLore.goldSpent).toBe(Math.round(65 * 0.9));
  });
});

describe("Dialogue Gating, Town Encounters & Allegiance Quest Lockout", () => {
  it("evaluates minStanding, maxStanding, requiresAllegiance, forbidsAllegiance, minOrder, and maxOrder conditions", () => {
    const context = {
      factionState: createFactionState(catalog, {
        initialReputations: { iron_covenant: 20, ashbound: -25 },
        orderAxis: 20,
        allegiance: "iron_covenant",
      }),
      skills: {},
      rngState: 1,
    };

    expect(
      evaluateCondition(
        { type: "minStanding", factionId: "iron_covenant", value: 15 },
        context,
        catalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "maxStanding", factionId: "ashbound", value: -15 },
        context,
        catalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "requiresAllegiance", factionId: "iron_covenant" },
        context,
        catalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "forbidsAllegiance", factionId: "ashbound" },
        context,
        catalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition({ type: "forbidsAllegiance" }, context, catalog).passed
    ).toBe(false);
    expect(
      evaluateCondition({ type: "minOrder", value: 15 }, context, catalog).passed
    ).toBe(true);
    expect(
      evaluateCondition({ type: "maxOrder", value: -15 }, context, catalog).passed
    ).toBe(false);
  });

  it("plays through Ash-Gate Camp & Ashfall Outpost encounters to swear Iron Covenant allegiance and lock out rival quests", () => {
    // Step 1: Earn +20 Iron Covenant & +20 Order via Sentry Dorn in Ash-Gate Camp
    const camp = createGameSession(zoneCatalog.ash_gate_camp, catalog);
    const talkDorn = startDialogueInSession(
      camp,
      "camp_guard_dorn",
      dialogueCatalog
    );
    expect(talkDorn.ok).toBe(true);
    if (!talkDorn.ok) return;

    const dornRes = chooseDialogueOptionInSession(
      talkDorn.session,
      "dorn_covenant_report",
      dialogueCatalog,
      catalog,
      questCatalog,
      itemCatalog
    );
    expect(dornRes.ok).toBe(true);
    if (!dornRes.ok) return;
    expect(dornRes.session.factions.standings.iron_covenant.reputation).toBe(20);
    expect(dornRes.session.factions.standings.ashbound.reputation).toBe(-10);
    expect(dornRes.session.factions.orderAxis).toBe(20);
    expect(dornRes.session.log.join("\n")).toContain(
      "The Iron Covenant standing +20 (Trusted)"
    );

    // Step 2: Carry that faction state into Ashfall Outpost and swear formal allegiance before Envoy Kaelen
    const outpost: GameSessionState = {
      ...createGameSession(zoneCatalog.ashfall_outpost, catalog),
      factions: dornRes.session.factions,
    };
    const talkKaelen = startDialogueInSession(
      outpost,
      "outpost_envoy_kaelen",
      dialogueCatalog
    );
    expect(talkKaelen.ok).toBe(true);
    if (!talkKaelen.ok) return;

    const openHall = chooseDialogueOptionInSession(
      talkKaelen.session,
      "kaelen_open_allegiance_hall",
      dialogueCatalog,
      catalog,
      questCatalog,
      itemCatalog
    );
    expect(openHall.ok).toBe(true);
    if (!openHall.ok) return;

    // Verify requirement & consequence tags in the Allegiance Hall
    const hallEval = evaluateDialogueChoices(
      dialogueCatalog.ashfall_envoy_kaelen,
      "kaelen_allegiance_hall",
      {
        factionState: openHall.session.factions,
        skills: {},
        rngState: 1,
      },
      catalog
    );
    expect(hallEval.ok).toBe(true);
    if (!hallEval.ok) return;
    const covChoice = hallEval.choices.find(
      (c) => c.choice.id === "swear_iron_covenant"
    )!;
    const ashChoice = hallEval.choices.find(
      (c) => c.choice.id === "swear_ashbound"
    )!;
    expect(covChoice.available).toBe(true);
    expect(covChoice.requirementTags.some((t) => t.label.includes("Trusted"))).toBe(true);
    expect(covChoice.consequenceTags.some((t) => t.kind === "allegiance")).toBe(true);
    expect(ashChoice.available).toBe(false);

    // Swear formal allegiance to Iron Covenant
    const sworn = chooseDialogueOptionInSession(
      openHall.session,
      "swear_iron_covenant",
      dialogueCatalog,
      catalog,
      questCatalog,
      itemCatalog
    );
    expect(sworn.ok).toBe(true);
    if (!sworn.ok) return;
    expect(sworn.swornAllegiance).toBe("iron_covenant");
    expect(sworn.session.factions.allegiance).toBe("iron_covenant");
    expect(sworn.session.factions.standings.ashbound.hostile).toBe(true);
    expect(sworn.session.factions.orderAxis).toBe(45);
    expect(sworn.session.completedQuestIds).toContain("oath_iron_covenant");
    expect(sworn.session.log.join("\n")).toContain("ALLEGIANCE SWORN");

    // Rival allegiance quests are locked out
    const qStates = getQuestStates(
      sworn.session,
      questCatalog,
      zoneCatalog,
      itemCatalog
    );
    expect(qStates.find((q) => q.quest.id === "oath_iron_covenant")?.status).toBe("completed");
    expect(qStates.find((q) => q.quest.id === "oath_ashbound")?.status).toBe("failed");
    expect(qStates.find((q) => q.quest.id === "oath_free_artificers")?.status).toBe("failed");
  });
});

describe("Backwards-Compatible Save Migration & Immutability", () => {
  it("hydrates pre-0.27.0 legacy saves missing major factions, orderAxis, and allegiance", () => {
    const fresh = createGameSession(zoneCatalog.foundry_cellar, catalog);
    const raw = JSON.parse(serializeSession(fresh)) as Record<string, unknown>;
    const rawFactionsObj = raw.factions as {
      standings: Record<string, unknown>;
      orderAxis?: number;
      allegiance?: string | null;
    };
    delete rawFactionsObj.standings.iron_covenant;
    delete rawFactionsObj.standings.ashbound;
    delete rawFactionsObj.standings.free_artificers;
    delete rawFactionsObj.orderAxis;
    delete rawFactionsObj.allegiance;

    const loaded = deserializeSession(JSON.stringify(raw));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.factions.orderAxis).toBe(0);
    expect(loaded.session.factions.allegiance).toBeNull();
    for (const majorId of MAJOR_FACTION_IDS) {
      expect(loaded.session.factions.standings[majorId]).toEqual({
        reputation: 0,
        hostile: false,
        hostileLocked: false,
      });
    }

    // Round-trip preserves 0.27.0 faction state
    const hydrated = hydrateFactionState(loaded.session.factions, catalog);
    expect(hydrated.orderAxis).toBe(0);
    expect(hydrated.allegiance).toBeNull();
  });

  it("clamps corruption to [0, 100], rejects invalid deltas/flags, and preserves immutability", () => {
    const start = createFactionState(catalog);
    const before = structuredClone(start);

    const up = changeCorruption(start, 250);
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(up.state.corruption).toBe(MAX_CORRUPTION);

    const down = changeCorruption(up.state, -500);
    expect(down.ok).toBe(true);
    if (!down.ok) return;
    expect(down.state.corruption).toBe(MIN_CORRUPTION);

    expect(changeCorruption(start, 1.2)).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
    expect(setWorldFlag(start, "   ", true)).toMatchObject({
      ok: false,
      error: { code: "INVALID_FLAG" },
    });

    const r1 = changeReputation(start, catalog, "iron_covenant", 20);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = setWorldFlag(r1.state, "oath_taken", true);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    expect(start).toEqual(before);
    expect(JSON.parse(JSON.stringify(r2.state))).toEqual(r2.state);
  });
});
