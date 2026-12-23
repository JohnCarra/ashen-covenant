export interface RandomSample {
  readonly value: number;
  readonly state: number;
}

export interface RandomIntSample {
  readonly value: number;
  readonly state: number;
}

/**
 * Pure Mulberry32 step. Returns a deterministic float in [0, 1) and the next
 * 32-bit unsigned integer PRNG state (plain number, JSON-serializable).
 */
export function nextRandom(state: number): RandomSample {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: nextState };
}

/**
 * Pure inclusive integer sample in [min, max].
 */
export function nextInt(
  state: number,
  min: number,
  max: number
): RandomIntSample {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    throw new RangeError(
      `Invalid integer range [${min}, ${max}] for nextInt`
    );
  }

  const sample = nextRandom(state);
  const span = max - min + 1;
  return {
    value: min + Math.floor(sample.value * span),
    state: sample.state,
  };
}
