import { describe, expect, it } from "vitest";
import { parseDice, rollDice } from "../src/core";

describe("parseDice", () => {
  it("parses standard NdM, NdM+K, NdM-K, uppercase D, and flat integers", () => {
    expect(parseDice("1d8+2")).toEqual({
      ok: true,
      spec: { count: 1, sides: 8, modifier: 2 },
    });
    expect(parseDice("2D6-1")).toEqual({
      ok: true,
      spec: { count: 2, sides: 6, modifier: -1 },
    });
    expect(parseDice("3d4")).toEqual({
      ok: true,
      spec: { count: 3, sides: 4, modifier: 0 },
    });
    expect(parseDice("0")).toEqual({
      ok: true,
      spec: { count: 0, sides: 0, modifier: 0 },
    });
    expect(parseDice(" 5 ")).toEqual({
      ok: true,
      spec: { count: 0, sides: 0, modifier: 5 },
    });
  });

  it("rejects malformed or zero-sided dice expressions", () => {
    for (const bad of ["", "abc", "0d6", "2d0", "1d6+", "-5", "1d6+2+3"]) {
      expect(parseDice(bad)).toMatchObject({
        ok: false,
        error: { code: "INVALID_DICE" },
      });
    }
  });
});

describe("rollDice", () => {
  it("rolls deterministically within expected bounds", () => {
    const r1 = rollDice("2d6+4", 99);
    const r2 = rollDice("2d6+4", 99);

    expect(r1).toEqual(r2);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    expect(r1.rolls).toHaveLength(2);
    expect(r1.total).toBeGreaterThanOrEqual(6);
    expect(r1.total).toBeLessThanOrEqual(16);
  });

  it("floors negative total after minus modifier at 0", () => {
    const res = rollDice("1d2-10", 1);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.total).toBe(0);
  });

  it("handles flat integer specs and rejects invalid specs", () => {
    expect(rollDice("7", 10)).toEqual({
      ok: true,
      total: 7,
      rolls: [],
      rngState: 10,
    });
    expect(rollDice({ count: 1, sides: 0, modifier: 0 }, 1)).toMatchObject({
      ok: false,
      error: { code: "INVALID_DICE" },
    });
  });
});
