import { z } from "zod";

export const MIN_REPUTATION = -100;
export const MAX_REPUTATION = 100;
export const HOSTILE_ENTER_THRESHOLD = -50;
export const HOSTILE_CLEAR_THRESHOLD = -25;
export const MIN_CORRUPTION = 0;
export const MAX_CORRUPTION = 100;

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const StandingTierSchema = z.enum([
  "hostile",
  "unfriendly",
  "neutral",
  "friendly",
  "allied",
]);

export const FactionSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  description: z.string(),
  initialReputation: z
    .number()
    .int()
    .min(MIN_REPUTATION)
    .max(MAX_REPUTATION)
    .default(0),
  rivals: z
    .record(NonBlankStringSchema, z.number().finite().gt(0).max(1))
    .default({}),
});

export const FactionListSchema = z.array(FactionSchema);

export type StandingTier = z.infer<typeof StandingTierSchema>;
export type FactionDefinition = z.infer<typeof FactionSchema>;
export type FactionCatalog = Readonly<Record<string, FactionDefinition>>;

export interface FactionStanding {
  readonly reputation: number;
  readonly hostile: boolean;
  readonly hostileLocked: boolean;
}

export interface FactionState {
  readonly standings: Readonly<Record<string, FactionStanding>>;
  readonly corruption: number;
  readonly flags: Readonly<Record<string, boolean>>;
}

export interface CreateFactionStateOptions {
  readonly corruption?: number;
  readonly flags?: Readonly<Record<string, boolean>>;
  readonly initialReputations?: Readonly<Record<string, number>>;
}

export type FactionErrorCode =
  | "UNKNOWN_FACTION"
  | "INVALID_AMOUNT"
  | "INVALID_FLAG";

export interface FactionError {
  readonly code: FactionErrorCode;
  readonly message: string;
}

export type FactionResult<T extends object = { readonly state: FactionState }> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: FactionError };

export interface ReputationShift {
  readonly factionId: string;
  readonly previous: number;
  readonly next: number;
  readonly delta: number;
  readonly spillover: boolean;
  readonly becameHostile: boolean;
  readonly clearedHostile: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function fail(
  code: FactionErrorCode,
  message: string
): { readonly ok: false; readonly error: FactionError } {
  return { ok: false, error: { code, message } };
}

export function createFactionCatalog(rawFactions: unknown): FactionCatalog {
  const factions = FactionListSchema.parse(rawFactions);
  const catalog: Record<string, FactionDefinition> = {};

  for (const faction of factions) {
    if (Object.hasOwn(catalog, faction.id)) {
      throw new Error(`Duplicate faction id: "${faction.id}"`);
    }
    catalog[faction.id] = faction;
  }

  for (const faction of factions) {
    for (const rivalId of Object.keys(faction.rivals)) {
      if (rivalId === faction.id) {
        throw new Error(`Faction "${faction.id}" cannot list itself as a rival`);
      }
      if (!Object.hasOwn(catalog, rivalId)) {
        throw new Error(
          `Faction "${faction.id}" references unknown rival faction "${rivalId}"`
        );
      }
    }
  }

  return Object.freeze(catalog);
}

export function getStandingTier(reputation: number): StandingTier {
  if (reputation <= -50) {
    return "hostile";
  }
  if (reputation <= -20) {
    return "unfriendly";
  }
  if (reputation <= 19) {
    return "neutral";
  }
  if (reputation <= 49) {
    return "friendly";
  }
  return "allied";
}

export function createFactionState(
  catalog: FactionCatalog,
  options: CreateFactionStateOptions = {}
): FactionState {
  const corruption = options.corruption ?? 0;
  if (
    !Number.isInteger(corruption) ||
    corruption < MIN_CORRUPTION ||
    corruption > MAX_CORRUPTION
  ) {
    throw new RangeError(
      `corruption must be an integer between ${MIN_CORRUPTION} and ${MAX_CORRUPTION}, received: ${corruption}`
    );
  }

  if (options.initialReputations) {
    for (const [factionId, rep] of Object.entries(options.initialReputations)) {
      if (!Object.hasOwn(catalog, factionId)) {
        throw new RangeError(`Unknown faction id in initialReputations: "${factionId}"`);
      }
      if (!Number.isInteger(rep)) {
        throw new RangeError(
          `Initial reputation for "${factionId}" must be an integer, received: ${rep}`
        );
      }
    }
  }

  const standings: Record<string, FactionStanding> = {};
  for (const faction of Object.values(catalog)) {
    const rawRep =
      options.initialReputations && Object.hasOwn(options.initialReputations, faction.id)
        ? options.initialReputations[faction.id]
        : faction.initialReputation;
    const reputation = clamp(rawRep, MIN_REPUTATION, MAX_REPUTATION);
    standings[faction.id] = {
      reputation,
      hostile: reputation <= HOSTILE_ENTER_THRESHOLD,
      hostileLocked: false,
    };
  }

  return {
    standings,
    corruption,
    flags: options.flags ? { ...options.flags } : {},
  };
}

function applySingleReputationDelta(
  standing: FactionStanding,
  factionId: string,
  delta: number,
  spillover: boolean
): { readonly standing: FactionStanding; readonly shift: ReputationShift } {
  const previous = standing.reputation;
  const next = clamp(previous + delta, MIN_REPUTATION, MAX_REPUTATION);

  let hostile = standing.hostile;
  if (next <= HOSTILE_ENTER_THRESHOLD) {
    hostile = true;
  } else if (next >= HOSTILE_CLEAR_THRESHOLD && !standing.hostileLocked) {
    hostile = false;
  }

  return {
    standing: {
      reputation: next,
      hostile,
      hostileLocked: standing.hostileLocked,
    },
    shift: {
      factionId,
      previous,
      next,
      delta,
      spillover,
      becameHostile: !standing.hostile && hostile,
      clearedHostile: standing.hostile && !hostile,
    },
  };
}

export function changeReputation(
  state: FactionState,
  catalog: FactionCatalog,
  factionId: string,
  delta: number,
  options: { readonly applySpillover?: boolean } = {}
): FactionResult<{
  readonly state: FactionState;
  readonly shifts: readonly ReputationShift[];
}> {
  if (!Object.hasOwn(catalog, factionId) || !Object.hasOwn(state.standings, factionId)) {
    return fail("UNKNOWN_FACTION", `Unknown faction id: "${factionId}"`);
  }

  if (!Number.isInteger(delta)) {
    return fail(
      "INVALID_AMOUNT",
      `reputation delta must be an integer, received: ${delta}`
    );
  }

  const nextStandings: Record<string, FactionStanding> = { ...state.standings };
  const shifts: ReputationShift[] = [];

  const primary = applySingleReputationDelta(
    nextStandings[factionId],
    factionId,
    delta,
    false
  );
  nextStandings[factionId] = primary.standing;
  shifts.push(primary.shift);

  const shouldSpillover = delta > 0 && (options.applySpillover ?? true);
  if (shouldSpillover) {
    const rivals = catalog[factionId].rivals;
    for (const [rivalId, multiplier] of Object.entries(rivals)) {
      if (!Object.hasOwn(nextStandings, rivalId)) {
        continue;
      }
      const rivalDelta = -Math.trunc(delta * multiplier);
      if (rivalDelta === 0) {
        continue;
      }
      const secondary = applySingleReputationDelta(
        nextStandings[rivalId],
        rivalId,
        rivalDelta,
        true
      );
      nextStandings[rivalId] = secondary.standing;
      shifts.push(secondary.shift);
    }
  }

  return {
    ok: true,
    state: {
      ...state,
      standings: nextStandings,
    },
    shifts,
  };
}

export function setFactionHostile(
  state: FactionState,
  catalog: FactionCatalog,
  factionId: string,
  hostile: boolean,
  locked?: boolean
): FactionResult {
  if (!Object.hasOwn(catalog, factionId) || !Object.hasOwn(state.standings, factionId)) {
    return fail("UNKNOWN_FACTION", `Unknown faction id: "${factionId}"`);
  }

  const current = state.standings[factionId];
  const nextStanding: FactionStanding = hostile
    ? {
        ...current,
        hostile: true,
        hostileLocked: locked ?? current.hostileLocked,
      }
    : {
        ...current,
        hostile: false,
        hostileLocked: false,
      };

  return {
    ok: true,
    state: {
      ...state,
      standings: {
        ...state.standings,
        [factionId]: nextStanding,
      },
    },
  };
}

export function changeCorruption(
  state: FactionState,
  delta: number
): FactionResult {
  if (!Number.isInteger(delta)) {
    return fail(
      "INVALID_AMOUNT",
      `corruption delta must be an integer, received: ${delta}`
    );
  }

  return {
    ok: true,
    state: {
      ...state,
      corruption: clamp(state.corruption + delta, MIN_CORRUPTION, MAX_CORRUPTION),
    },
  };
}

export function setWorldFlag(
  state: FactionState,
  flag: string,
  value: boolean
): FactionResult {
  if (flag.trim().length === 0) {
    return fail("INVALID_FLAG", "flag must not be empty or whitespace-only");
  }

  return {
    ok: true,
    state: {
      ...state,
      flags: {
        ...state.flags,
        [flag]: value,
      },
    },
  };
}
