import { nextInt } from "./rng";

export interface DiceSpec {
  readonly count: number;
  readonly sides: number;
  readonly modifier: number;
}

export interface DiceError {
  readonly code: "INVALID_DICE";
  readonly message: string;
}

export type DiceResult<T extends object> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: DiceError };

const FLAT_INT_PATTERN = /^\d+$/;
const DICE_PATTERN = /^(\d+)[dD](\d+)(?:([+-])(\d+))?$/;

export function parseDice(
  notation: string
): DiceResult<{ readonly spec: DiceSpec }> {
  const trimmed = notation.trim();

  if (FLAT_INT_PATTERN.test(trimmed)) {
    const modifier = Number.parseInt(trimmed, 10);
    return {
      ok: true,
      spec: { count: 0, sides: 0, modifier },
    };
  }

  const match = DICE_PATTERN.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: {
        code: "INVALID_DICE",
        message: `Invalid dice notation: "${notation}"`,
      },
    };
  }

  const count = Number.parseInt(match[1], 10);
  const sides = Number.parseInt(match[2], 10);
  const sign = match[3];
  const rawModifier = match[4] ? Number.parseInt(match[4], 10) : 0;
  const modifier = sign === "-" ? -rawModifier : rawModifier;

  if (count < 1 || sides < 1) {
    return {
      ok: false,
      error: {
        code: "INVALID_DICE",
        message: `Dice count and sides must be >= 1, received: "${notation}"`,
      },
    };
  }

  return {
    ok: true,
    spec: { count, sides, modifier },
  };
}

export function rollDice(
  specOrNotation: DiceSpec | string,
  rngState: number
): DiceResult<{
  readonly total: number;
  readonly rolls: readonly number[];
  readonly rngState: number;
}> {
  let spec: DiceSpec;

  if (typeof specOrNotation === "string") {
    const parsed = parseDice(specOrNotation);
    if (!parsed.ok) {
      return parsed;
    }
    spec = parsed.spec;
  } else {
    spec = specOrNotation;
    if (
      !Number.isInteger(spec.count) ||
      !Number.isInteger(spec.sides) ||
      !Number.isInteger(spec.modifier) ||
      spec.count < 0 ||
      spec.sides < 0 ||
      (spec.count > 0 && spec.sides < 1)
    ) {
      return {
        ok: false,
        error: {
          code: "INVALID_DICE",
          message: `Invalid dice spec: ${JSON.stringify(spec)}`,
        },
      };
    }
  }

  let currentState = rngState;
  const rolls: number[] = [];
  let sum = 0;

  for (let i = 0; i < spec.count; i++) {
    const sample = nextInt(currentState, 1, spec.sides);
    currentState = sample.state;
    rolls.push(sample.value);
    sum += sample.value;
  }

  return {
    ok: true,
    total: Math.max(0, sum + spec.modifier),
    rolls,
    rngState: currentState,
  };
}
