import { describe, expect, it } from "vitest";
import rawFactions from "../data/factions.json";
import {
  HOSTILE_CLEAR_THRESHOLD,
  HOSTILE_ENTER_THRESHOLD,
  MAX_CORRUPTION,
  MAX_REPUTATION,
  MIN_CORRUPTION,
  MIN_REPUTATION,
  changeCorruption,
  changeReputation,
  createFactionCatalog,
  createFactionState,
  getStandingTier,
  setFactionHostile,
  setWorldFlag,
} from "../src/core";

const catalog = createFactionCatalog(rawFactions);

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
    expect(Object.isFrozen(catalog)).toBe(true);
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  });

  it("rejects duplicate IDs, self-rivalry, unknown rival IDs, and bad multipliers", () => {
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

describe("getStandingTier", () => {
  it("maps all 5 standing tiers accurately across boundaries", () => {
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
});

describe("createFactionState", () => {
  it("initializes all factions at 0 reputation, neutral, and not hostile", () => {
    const state = createFactionState(catalog);

    expect(state.corruption).toBe(0);
    expect(state.flags).toEqual({});
    expect(state.standings.crowns_vigil).toEqual({
      reputation: 0,
      hostile: false,
      hostileLocked: false,
    });
  });

  it("supports negative initial reputation and marks <= -50 hostile", () => {
    const state = createFactionState(catalog, {
      initialReputations: { crows_toll: -60 },
      corruption: 25,
      flags: { met_warden: true },
    });

    expect(state.standings.crows_toll.reputation).toBe(-60);
    expect(state.standings.crows_toll.hostile).toBe(true);
    expect(state.standings.crows_toll.hostileLocked).toBe(false);
    expect(state.corruption).toBe(25);
    expect(state.flags.met_warden).toBe(true);
  });

  it("rejects out-of-range corruption and unknown or float initial reputations", () => {
    expect(() => createFactionState(catalog, { corruption: -1 })).toThrow(
      RangeError
    );
    expect(() => createFactionState(catalog, { corruption: 101 })).toThrow(
      RangeError
    );
    expect(() =>
      createFactionState(catalog, { initialReputations: { nope: 10 } })
    ).toThrow(RangeError);
    expect(() =>
      createFactionState(catalog, { initialReputations: { crowns_vigil: 1.5 } })
    ).toThrow(RangeError);
  });
});

describe("changeReputation and rival spillover", () => {
  it("applies single-hop spillover only on positive gains", () => {
    const start = createFactionState(catalog);
    const boosted = changeReputation(start, catalog, "crowns_vigil", 20);
    expect(boosted.ok).toBe(true);
    if (!boosted.ok) return;

    expect(boosted.state.standings.crowns_vigil.reputation).toBe(20);
    expect(boosted.state.standings.free_hearth.reputation).toBe(-10);
    expect(boosted.state.standings.red_tithe.reputation).toBe(-10);
    expect(boosted.state.standings.silver_ledger.reputation).toBe(0);
    expect(boosted.shifts).toHaveLength(3);
    expect(boosted.shifts.filter((s) => s.spillover)).toHaveLength(2);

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
    expect(penalized.state.standings.red_tithe.reputation).toBe(-10);
    expect(penalized.shifts).toHaveLength(1);
  });

  it("supports applySpillover: false and clamps reputation to [-100, 100]", () => {
    const start = createFactionState(catalog);
    const isolated = changeReputation(start, catalog, "crowns_vigil", 200, {
      applySpillover: false,
    });
    expect(isolated.ok).toBe(true);
    if (!isolated.ok) return;
    expect(isolated.state.standings.crowns_vigil.reputation).toBe(MAX_REPUTATION);
    expect(isolated.state.standings.free_hearth.reputation).toBe(0);

    const floor = changeReputation(isolated.state, catalog, "crowns_vigil", -500);
    expect(floor.ok).toBe(true);
    if (!floor.ok) return;
    expect(floor.state.standings.crowns_vigil.reputation).toBe(MIN_REPUTATION);
  });

  it("implements hostility hysteresis (-50 enter, -25 clear) and sticky lock", () => {
    const start = createFactionState(catalog);
    const drop = changeReputation(start, catalog, "crowns_vigil", -75);
    expect(drop.ok).toBe(true);
    if (!drop.ok) return;
    expect(drop.state.standings.crowns_vigil.reputation).toBe(-75);
    expect(drop.state.standings.crowns_vigil.hostile).toBe(true);
    expect(HOSTILE_ENTER_THRESHOLD).toBe(-50);

    // Recovering to -40 stays hostile
    const mid = changeReputation(drop.state, catalog, "crowns_vigil", 35, {
      applySpillover: false,
    });
    expect(mid.ok).toBe(true);
    if (!mid.ok) return;
    expect(mid.state.standings.crowns_vigil.reputation).toBe(-40);
    expect(mid.state.standings.crowns_vigil.hostile).toBe(true);

    // Recovering to -25 clears hostility when not locked
    const calm = changeReputation(mid.state, catalog, "crowns_vigil", 15, {
      applySpillover: false,
    });
    expect(calm.ok).toBe(true);
    if (!calm.ok) return;
    expect(calm.state.standings.crowns_vigil.reputation).toBe(
      HOSTILE_CLEAR_THRESHOLD
    );
    expect(calm.state.standings.crowns_vigil.hostile).toBe(false);

    // Locked hostility stays sticky until explicitly cleared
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
    expect(
      changeReputation(state, catalog, "crowns_vigil", 2.5)
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
  });
});

describe("corruption, flags, immutability, and serialization", () => {
  it("clamps corruption to [0, 100] and rejects invalid deltas/flags", () => {
    const start = createFactionState(catalog);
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
  });

  it("keeps state immutable and JSON-serializable", () => {
    const start = createFactionState(catalog);
    const before = structuredClone(start);

    const r1 = changeReputation(start, catalog, "crowns_vigil", 20);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = setWorldFlag(r1.state, "oath_taken", true);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    expect(start).toEqual(before);
    expect(JSON.parse(JSON.stringify(r2.state))).toEqual(r2.state);
  });
});
