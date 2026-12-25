import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import {
  DEFAULT_MAX_BOUND_CONSTRUCTS,
  DEFAULT_MAX_SOUL_BREATH,
  bindConstruct,
  calculateBindingCost,
  createBindingState,
  createConstructCatalog,
  drainSoulBreath,
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
  killConstruct,
  restoreSoulBreath,
  setMaxSoulBreath,
  spendSoulBreath,
  unbindAll,
  unbindConstruct,
} from "../src/core";

const catalog = createConstructCatalog([
  ...rawConstructs,
  {
    id: "swarm_mite",
    name: "Swarm Mite",
    tier: 1,
    bindingCost: 10,
    maxHp: 8,
    ap: 6,
    attack: { type: "melee", damage: "1d3", range: 1 },
    tags: ["swarm"],
    lore: "Tiny and cheap.",
  },
  {
    id: "ash_mote",
    name: "Ash Mote",
    tier: 1,
    bindingCost: 0,
    maxHp: 1,
    ap: 4,
    attack: { type: "support", damage: "0", range: 0 },
    tags: ["spirit"],
    lore: "A free spark for testing zero-cost bounds.",
  },
]);

describe("createBindingState", () => {
  it("initializes with expected defaults", () => {
    const state = createBindingState();

    expect(state.maxSoulBreath).toBe(DEFAULT_MAX_SOUL_BREATH);
    expect(state.currentSoulBreath).toBe(DEFAULT_MAX_SOUL_BREATH);
    expect(state.maxBoundConstructs).toBe(DEFAULT_MAX_BOUND_CONSTRUCTS);
    expect(state.nextInstanceId).toBe(1);
    expect(state.boundConstructs).toEqual([]);
    expect(getReservedSoulBreath(state)).toBe(0);
    expect(getEffectiveMaxSoulBreath(state)).toBe(100);
  });

  it("supports custom valid options including zero bounds", () => {
    const state = createBindingState({
      maxSoulBreath: 0,
      maxBoundConstructs: 0,
    });

    expect(state.maxSoulBreath).toBe(0);
    expect(state.currentSoulBreath).toBe(0);
    expect(state.maxBoundConstructs).toBe(0);
  });

  it("throws RangeError for negative, non-integer, or non-finite config", () => {
    expect(() => createBindingState({ maxSoulBreath: -10 })).toThrow(RangeError);
    expect(() => createBindingState({ maxSoulBreath: 12.5 })).toThrow(RangeError);
    expect(() => createBindingState({ maxSoulBreath: Number.NaN })).toThrow(
      RangeError
    );
    expect(() =>
      createBindingState({ maxSoulBreath: Number.POSITIVE_INFINITY })
    ).toThrow(RangeError);
    expect(() => createBindingState({ maxBoundConstructs: -1 })).toThrow(
      RangeError
    );
    expect(() => createBindingState({ maxBoundConstructs: 2.2 })).toThrow(
      RangeError
    );
  });
});

describe("calculateBindingCost", () => {
  it("computes flat and discounted costs with ceil rounding", () => {
    expect(calculateBindingCost(25)).toEqual({ ok: true, cost: 25 });
    expect(calculateBindingCost(20, 0.5)).toEqual({ ok: true, cost: 10 });
    expect(calculateBindingCost(25, 0.5)).toEqual({ ok: true, cost: 13 });
    expect(calculateBindingCost(25, 1)).toEqual({ ok: true, cost: 0 });
    expect(calculateBindingCost(0, 0.5)).toEqual({ ok: true, cost: 0 });
  });

  it("avoids IEEE-754 drift on decimal discounts", () => {
    expect(calculateBindingCost(10, 0.7)).toEqual({ ok: true, cost: 3 });
    expect(calculateBindingCost(100, 0.29)).toEqual({ ok: true, cost: 71 });
  });

  it("rejects penalties, out-of-range discounts, and invalid baseCost", () => {
    expect(calculateBindingCost(20, -0.1)).toMatchObject({
      ok: false,
      error: { code: "INVALID_DISCOUNT" },
    });
    expect(calculateBindingCost(20, 1.1)).toMatchObject({
      ok: false,
      error: { code: "INVALID_DISCOUNT" },
    });
    expect(calculateBindingCost(20, Number.NaN)).toMatchObject({
      ok: false,
      error: { code: "INVALID_DISCOUNT" },
    });
    expect(calculateBindingCost(-5, 0)).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
    expect(calculateBindingCost(10.5, 0)).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
  });
});

describe("bindConstruct", () => {
  it("reserves Soul-Breath and reduces effectiveMax and currentSoulBreath", () => {
    const start = createBindingState({ maxSoulBreath: 100 });
    const res = bindConstruct(start, catalog, "clay_hound");

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.construct).toEqual({
      instanceId: "construct_1",
      templateId: "clay_hound",
      lockedCost: 25,
      level: 1,
      xp: 0,
      xpToNextLevel: 60,
      maxHp: 40,
      hp: 40,
      attack: 0,
      defense: 0,
    });
    expect(getReservedSoulBreath(res.state)).toBe(25);
    expect(getEffectiveMaxSoulBreath(res.state)).toBe(75);
    expect(res.state.currentSoulBreath).toBe(75);
    expect(res.state.nextInstanceId).toBe(2);
  });

  it("allows duplicate templates and snapshots discounted lockedCost per instance", () => {
    const s0 = createBindingState({ maxSoulBreath: 100 });
    const r1 = bindConstruct(s0, catalog, "clay_hound");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    const r2 = bindConstruct(r1.state, catalog, "clay_hound", {
      costDiscount: 0.5,
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    expect(r1.construct.instanceId).toBe("construct_1");
    expect(r1.construct.lockedCost).toBe(25);
    expect(r2.construct.instanceId).toBe("construct_2");
    expect(r2.construct.lockedCost).toBe(13);
    expect(getReservedSoulBreath(r2.state)).toBe(38);
    expect(r2.state.currentSoulBreath).toBe(62);

    const u1 = unbindConstruct(r2.state, "construct_1");
    expect(u1.ok).toBe(true);
    if (!u1.ok) return;
    expect(u1.refunded).toBe(25);

    const u2 = unbindConstruct(u1.state, "construct_2");
    expect(u2.ok).toBe(true);
    if (!u2.ok) return;
    expect(u2.refunded).toBe(13);
    expect(u2.state.currentSoulBreath).toBe(100);
  });

  it("rejects unknown template IDs including prototype keys", () => {
    const state = createBindingState();

    expect(bindConstruct(state, catalog, "missing_beast")).toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_TEMPLATE" },
    });
    expect(bindConstruct(state, catalog, "toString")).toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_TEMPLATE" },
    });
  });

  it("rejects binding when currentSoulBreath is insufficient", () => {
    const state = createBindingState({ maxSoulBreath: 24 });

    expect(bindConstruct(state, catalog, "clay_hound")).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_SOUL_BREATH" },
    });
  });

  it("enforces maxBoundConstructs cap even with spare Soul-Breath", () => {
    let state = createBindingState({ maxSoulBreath: 1000 });
    for (let i = 0; i < 10; i++) {
      const res = bindConstruct(state, catalog, "swarm_mite");
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.state;
    }

    expect(state.boundConstructs).toHaveLength(10);
    expect(bindConstruct(state, catalog, "swarm_mite")).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_CAP_REACHED" },
    });
  });

  it("allows zero-cost constructs even when currentSoulBreath is 0", () => {
    const drained = drainSoulBreath(createBindingState({ maxSoulBreath: 10 }), 10);
    expect(drained.ok).toBe(true);
    if (!drained.ok) return;

    const res = bindConstruct(drained.state, catalog, "ash_mote");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.construct.lockedCost).toBe(0);
    expect(res.state.currentSoulBreath).toBe(0);
  });

  it("enforces optional maxTier and knownTemplateIds gating", () => {
    const state = createBindingState({ maxSoulBreath: 200 });

    expect(
      bindConstruct(state, catalog, "ironback_boar", { maxTier: 1 })
    ).toMatchObject({
      ok: false,
      error: { code: "TIER_LOCKED" },
    });
    expect(
      bindConstruct(state, catalog, "ironback_boar", { maxTier: -1 })
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_AMOUNT" },
    });
    expect(
      bindConstruct(state, catalog, "lantern_wisp", {
        knownTemplateIds: ["clay_hound"],
      })
    ).toMatchObject({
      ok: false,
      error: { code: "TEMPLATE_NOT_KNOWN" },
    });
    expect(
      bindConstruct(state, catalog, "clay_hound", {
        maxTier: 1,
        knownTemplateIds: ["clay_hound"],
      }).ok
    ).toBe(true);
  });

  it("never reuses instance IDs after unbind or kill", () => {
    const r1 = bindConstruct(createBindingState(), catalog, "clay_hound");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    const k1 = killConstruct(r1.state, r1.construct.instanceId);
    expect(k1.ok).toBe(true);
    if (!k1.ok) return;

    const r2 = bindConstruct(k1.state, catalog, "clay_hound");
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    const u2 = unbindConstruct(r2.state, r2.construct.instanceId);
    expect(u2.ok).toBe(true);
    if (!u2.ok) return;

    const r3 = bindConstruct(u2.state, catalog, "clay_hound");
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;

    expect(r1.construct.instanceId).toBe("construct_1");
    expect(r2.construct.instanceId).toBe("construct_2");
    expect(r3.construct.instanceId).toBe("construct_3");
  });
});

describe("unbindConstruct, unbindAll, and killConstruct", () => {
  it("unbindConstruct refunds lockedCost while killConstruct only unlocks capacity", () => {
    const bound = bindConstruct(createBindingState({ maxSoulBreath: 100 }), catalog, "clay_hound");
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const drained = drainSoulBreath(bound.state, 20);
    expect(drained.ok).toBe(true);
    if (!drained.ok) return;
    expect(drained.state.currentSoulBreath).toBe(55);

    const unbound = unbindConstruct(drained.state, "construct_1");
    expect(unbound.ok).toBe(true);
    if (!unbound.ok) return;
    expect(getReservedSoulBreath(unbound.state)).toBe(0);
    expect(getEffectiveMaxSoulBreath(unbound.state)).toBe(100);
    expect(unbound.state.currentSoulBreath).toBe(80);
    expect(unbound.refunded).toBe(25);

    const killed = killConstruct(drained.state, "construct_1");
    expect(killed.ok).toBe(true);
    if (!killed.ok) return;
    expect(getReservedSoulBreath(killed.state)).toBe(0);
    expect(getEffectiveMaxSoulBreath(killed.state)).toBe(100);
    expect(killed.state.currentSoulBreath).toBe(55);

    const restored = restoreSoulBreath(killed.state, 100);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.state.currentSoulBreath).toBe(100);
    expect(restored.restored).toBe(45);
  });

  it("unbindAll handles empty and populated states", () => {
    const empty = createBindingState({ maxSoulBreath: 100 });
    const emptyRes = unbindAll(empty);
    expect(emptyRes.ok).toBe(true);
    if (!emptyRes.ok) return;
    expect(emptyRes.constructs).toEqual([]);
    expect(emptyRes.refunded).toBe(0);

    const r1 = bindConstruct(empty, catalog, "clay_hound");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = bindConstruct(r1.state, catalog, "lantern_wisp");
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    const allRes = unbindAll(r2.state);
    expect(allRes.ok).toBe(true);
    if (!allRes.ok) return;
    expect(allRes.constructs).toHaveLength(2);
    expect(allRes.refunded).toBe(55);
    expect(allRes.state.boundConstructs).toEqual([]);
    expect(allRes.state.currentSoulBreath).toBe(100);
  });

  it("returns CONSTRUCT_NOT_FOUND for missing instance IDs", () => {
    const state = createBindingState();

    expect(unbindConstruct(state, "construct_99")).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_NOT_FOUND" },
    });
    expect(killConstruct(state, "construct_99")).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_NOT_FOUND" },
    });
  });
});

describe("Soul-Breath pool transitions", () => {
  it("spendSoulBreath rejects overspending and never goes negative", () => {
    const state = createBindingState({ maxSoulBreath: 20 });

    expect(spendSoulBreath(state, 25)).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_SOUL_BREATH" },
    });

    const spent = spendSoulBreath(state, 20);
    expect(spent.ok).toBe(true);
    if (!spent.ok) return;
    expect(spent.state.currentSoulBreath).toBe(0);
  });

  it("drainSoulBreath floors at 0 and restoreSoulBreath caps at effectiveMax", () => {
    const bound = bindConstruct(createBindingState({ maxSoulBreath: 100 }), catalog, "clay_hound");
    expect(bound.ok).toBe(true);
    if (!bound.ok) return;

    const drained = drainSoulBreath(bound.state, 999);
    expect(drained.ok).toBe(true);
    if (!drained.ok) return;
    expect(drained.state.currentSoulBreath).toBe(0);
    expect(drained.drained).toBe(75);

    const restored = restoreSoulBreath(drained.state, 999);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.state.currentSoulBreath).toBe(75);
    expect(restored.restored).toBe(75);
  });

  it("setMaxSoulBreath below reserved floors effectiveMax and current at 0 without unbinding", () => {
    const r1 = bindConstruct(createBindingState({ maxSoulBreath: 100 }), catalog, "ironback_boar");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    const lowered = setMaxSoulBreath(r1.state, 20);
    expect(lowered.ok).toBe(true);
    if (!lowered.ok) return;
    expect(lowered.state.boundConstructs).toHaveLength(1);
    expect(getReservedSoulBreath(lowered.state)).toBe(50);
    expect(getEffectiveMaxSoulBreath(lowered.state)).toBe(0);
    expect(lowered.state.currentSoulBreath).toBe(0);

    const unbound = unbindConstruct(lowered.state, "construct_1");
    expect(unbound.ok).toBe(true);
    if (!unbound.ok) return;
    expect(getEffectiveMaxSoulBreath(unbound.state)).toBe(20);
    expect(unbound.state.currentSoulBreath).toBe(20);
    expect(unbound.refunded).toBe(20);
  });

  it("rejects negative, float, and NaN amounts on all pool helpers", () => {
    const state = createBindingState();
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(spendSoulBreath(state, bad)).toMatchObject({
        ok: false,
        error: { code: "INVALID_AMOUNT" },
      });
      expect(drainSoulBreath(state, bad)).toMatchObject({
        ok: false,
        error: { code: "INVALID_AMOUNT" },
      });
      expect(restoreSoulBreath(state, bad)).toMatchObject({
        ok: false,
        error: { code: "INVALID_AMOUNT" },
      });
      expect(setMaxSoulBreath(state, bad)).toMatchObject({
        ok: false,
        error: { code: "INVALID_AMOUNT" },
      });
    }
  });
});

describe("immutability and JSON serialization", () => {
  it("does not mutate input state and round-trips cleanly through JSON", () => {
    const original = createBindingState({ maxSoulBreath: 100 });
    const snapshotBefore = structuredClone(original);

    const r1 = bindConstruct(original, catalog, "clay_hound");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    const r2 = drainSoulBreath(r1.state, 10);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    expect(original).toEqual(snapshotBefore);

    const roundTripped = JSON.parse(JSON.stringify(r2.state));
    expect(roundTripped).toEqual(r2.state);
    expect(getReservedSoulBreath(roundTripped)).toBe(25);
    expect(getEffectiveMaxSoulBreath(roundTripped)).toBe(75);
  });
});
