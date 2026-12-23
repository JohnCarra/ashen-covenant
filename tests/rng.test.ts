import { describe, expect, it } from "vitest";
import { nextInt, nextRandom } from "../src/core";

describe("rng", () => {
  it("produces deterministic sequences for the same seed", () => {
    const a1 = nextRandom(42);
    const a2 = nextRandom(a1.state);
    const b1 = nextRandom(42);
    const b2 = nextRandom(b1.state);

    expect(a1).toEqual(b1);
    expect(a2).toEqual(b2);
    expect(a1.value).toBeGreaterThanOrEqual(0);
    expect(a1.value).toBeLessThan(1);
    expect(a2.value).not.toBe(a1.value);
  });

  it("samples inclusive integer bounds in nextInt", () => {
    let state = 12345;
    const seen = new Set<number>();

    for (let i = 0; i < 200; i++) {
      const sample = nextInt(state, 1, 6);
      state = sample.state;
      expect(Number.isInteger(sample.value)).toBe(true);
      expect(sample.value).toBeGreaterThanOrEqual(1);
      expect(sample.value).toBeLessThanOrEqual(6);
      seen.add(sample.value);
    }

    expect(seen.size).toBe(6);
  });

  it("supports single-value ranges and rejects invalid ranges", () => {
    expect(nextInt(7, 5, 5).value).toBe(5);
    expect(() => nextInt(7, 6, 5)).toThrow(RangeError);
    expect(() => nextInt(7, 1.5, 5)).toThrow(RangeError);
    expect(() => nextInt(7, 1, Number.NaN)).toThrow(RangeError);
  });
});
