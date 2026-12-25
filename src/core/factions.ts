import { z } from "zod";

export const MAJOR_FACTION_IDS = [
  "iron_covenant",
  "ashbound",
  "free_artificers",
] as const;

export type MajorFactionId = (typeof MAJOR_FACTION_IDS)[number];

export const MIN_REPUTATION = -100;
export const MAX_REPUTATION = 100;
export const HOSTILE_ENTER_THRESHOLD = -50;
export const HOSTILE_CLEAR_THRESHOLD = -25;
export const MIN_CORRUPTION = 0;
export const MAX_CORRUPTION = 100;
export const MIN_ORDER_AXIS = -100;
export const MAX_ORDER_AXIS = 100;
export const ALLEGIANCE_MIN_STANDING = 15;
export const ALLEGIANCE_RIVAL_HOSTILE_REP = -60;

export const REPUTATION_TIER_THRESHOLDS = Object.freeze({
  hostile: Object.freeze({ min: -100, max: -50, label: "Hostile" }),
  suspicious: Object.freeze({ min: -49, max: -15, label: "Suspicious" }),
  neutral: Object.freeze({ min: -14, max: 14, label: "Neutral" }),
  trusted: Object.freeze({ min: 15, max: 49, label: "Trusted" }),
  allied: Object.freeze({ min: 50, max: 100, label: "Allied" }),
});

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

export const ReputationTierSchema = z.enum([
  "hostile",
  "suspicious",
  "neutral",
  "trusted",
  "allied",
]);

export const FactionCategorySchema = z.enum(["major", "regional"]);

export const FactionAlignmentSchema = z.enum([
  "order",
  "rebel",
  "pragmatist",
  "regional",
]);

export const FactionSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  category: FactionCategorySchema.default("regional"),
  alignment: FactionAlignmentSchema.default("regional"),
  crest: z.string().default("✦"),
  color: z.string().default("#d9b45b"),
  philosophy: z.string().default(""),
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
  allegianceRivals: z.array(NonBlankStringSchema).default([]),
});

export const FactionListSchema = z.array(FactionSchema);

export type StandingTier = z.infer<typeof StandingTierSchema>;
export type ReputationTier = z.infer<typeof ReputationTierSchema>;
export type FactionCategory = z.infer<typeof FactionCategorySchema>;
export type FactionAlignment = z.infer<typeof FactionAlignmentSchema>;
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
  readonly orderAxis: number;
  readonly allegiance: string | null;
}

export interface CreateFactionStateOptions {
  readonly corruption?: number;
  readonly flags?: Readonly<Record<string, boolean>>;
  readonly initialReputations?: Readonly<Record<string, number>>;
  readonly orderAxis?: number;
  readonly allegiance?: string | null;
}

export type FactionErrorCode =
  | "UNKNOWN_FACTION"
  | "INVALID_AMOUNT"
  | "INVALID_FLAG"
  | "ALLEGIANCE_ALREADY_LOCKED"
  | "INSUFFICIENT_STANDING";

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
  readonly previousTier: ReputationTier;
  readonly nextTier: ReputationTier;
  readonly tierChanged: boolean;
}

export interface FactionVendorTerms {
  readonly factionId: string;
  readonly tier: ReputationTier;
  readonly multiplier: number;
  readonly percentDelta: number;
  readonly refusesService: boolean;
  readonly label: string;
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
    for (const rivalId of faction.allegianceRivals) {
      if (rivalId === faction.id) {
        throw new Error(
          `Faction "${faction.id}" cannot list itself as an allegiance rival`
        );
      }
      if (!Object.hasOwn(catalog, rivalId)) {
        throw new Error(
          `Faction "${faction.id}" references unknown allegiance rival "${rivalId}"`
        );
      }
    }
  }

  return Object.freeze(catalog);
}

export function getMajorFactions(
  catalog: FactionCatalog
): readonly FactionDefinition[] {
  return Object.values(catalog).filter((f) => f.category === "major");
}

export function isMajorFaction(
  catalog: FactionCatalog,
  factionId: string
): boolean {
  return (
    Object.hasOwn(catalog, factionId) && catalog[factionId].category === "major"
  );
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

export function getReputationTier(
  reputation: number,
  hostile = false
): ReputationTier {
  if (hostile || reputation <= -50) {
    return "hostile";
  }
  if (reputation <= -15) {
    return "suspicious";
  }
  if (reputation <= 14) {
    return "neutral";
  }
  if (reputation <= 49) {
    return "trusted";
  }
  return "allied";
}

export function formatReputationTier(tier: ReputationTier): string {
  return REPUTATION_TIER_THRESHOLDS[tier].label;
}

export function getOrderAxisLabel(orderAxis: number): string {
  if (orderAxis >= 50) {
    return "Iron Loyalist";
  }
  if (orderAxis >= 15) {
    return "Order-Leaning";
  }
  if (orderAxis <= -50) {
    return "Avowed Rebel";
  }
  if (orderAxis <= -15) {
    return "Rebel-Leaning";
  }
  return "Pragmatic Neutral";
}

export function getFactionStandingValue(
  state: FactionState,
  factionId: string
): number {
  return Object.hasOwn(state.standings, factionId)
    ? state.standings[factionId].reputation
    : 0;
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

  const orderAxis = options.orderAxis ?? 0;
  if (
    !Number.isInteger(orderAxis) ||
    orderAxis < MIN_ORDER_AXIS ||
    orderAxis > MAX_ORDER_AXIS
  ) {
    throw new RangeError(
      `orderAxis must be an integer between ${MIN_ORDER_AXIS} and ${MAX_ORDER_AXIS}, received: ${orderAxis}`
    );
  }

  const allegiance = options.allegiance ?? null;
  if (allegiance !== null && !Object.hasOwn(catalog, allegiance)) {
    throw new RangeError(`Unknown allegiance faction id: "${allegiance}"`);
  }

  if (options.initialReputations) {
    for (const [factionId, rep] of Object.entries(options.initialReputations)) {
      if (!Object.hasOwn(catalog, factionId)) {
        throw new RangeError(
          `Unknown faction id in initialReputations: "${factionId}"`
        );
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
      options.initialReputations &&
      Object.hasOwn(options.initialReputations, faction.id)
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
    orderAxis,
    allegiance,
  };
}

export function hydrateFactionState(
  raw: {
    readonly standings: Readonly<Record<string, FactionStanding>>;
    readonly corruption: number;
    readonly flags: Readonly<Record<string, boolean>>;
    readonly orderAxis?: number;
    readonly allegiance?: string | null;
  },
  catalog?: FactionCatalog
): FactionState {
  const standings: Record<string, FactionStanding> = { ...raw.standings };

  // Ensure the 3 major political factions always exist on migrated legacy saves
  for (const majorId of MAJOR_FACTION_IDS) {
    if (!Object.hasOwn(standings, majorId)) {
      standings[majorId] = {
        reputation: 0,
        hostile: false,
        hostileLocked: false,
      };
    }
  }

  if (catalog) {
    for (const faction of Object.values(catalog)) {
      if (!Object.hasOwn(standings, faction.id)) {
        const rep = clamp(
          faction.initialReputation,
          MIN_REPUTATION,
          MAX_REPUTATION
        );
        standings[faction.id] = {
          reputation: rep,
          hostile: rep <= HOSTILE_ENTER_THRESHOLD,
          hostileLocked: false,
        };
      }
    }
  }

  const rawOrder =
    typeof raw.orderAxis === "number" && Number.isFinite(raw.orderAxis)
      ? Math.trunc(raw.orderAxis)
      : 0;
  const orderAxis = clamp(rawOrder, MIN_ORDER_AXIS, MAX_ORDER_AXIS);
  const rawAllegiance =
    typeof raw.allegiance === "string" && raw.allegiance.trim().length > 0
      ? raw.allegiance.trim()
      : null;
  const allegiance =
    rawAllegiance && (!catalog || Object.hasOwn(catalog, rawAllegiance))
      ? rawAllegiance
      : null;

  return {
    standings,
    corruption: clamp(
      Math.trunc(raw.corruption),
      MIN_CORRUPTION,
      MAX_CORRUPTION
    ),
    flags: { ...raw.flags },
    orderAxis,
    allegiance,
  };
}

function applySingleReputationDelta(
  standing: FactionStanding,
  factionId: string,
  delta: number,
  spillover: boolean
): { readonly standing: FactionStanding; readonly shift: ReputationShift } {
  const previous = standing.reputation;
  const previousTier = getReputationTier(previous, standing.hostile);
  const next = clamp(previous + delta, MIN_REPUTATION, MAX_REPUTATION);

  let hostile = standing.hostile;
  if (next <= HOSTILE_ENTER_THRESHOLD) {
    hostile = true;
  } else if (next >= HOSTILE_CLEAR_THRESHOLD && !standing.hostileLocked) {
    hostile = false;
  }

  const nextTier = getReputationTier(next, hostile);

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
      previousTier,
      nextTier,
      tierChanged: previousTier !== nextTier,
    },
  };
}

export function changeReputation(
  state: FactionState,
  catalog: FactionCatalog,
  factionId: string,
  delta: number,
  options: {
    readonly applySpillover?: boolean;
    readonly applyRipple?: boolean;
  } = {}
): FactionResult<{
  readonly state: FactionState;
  readonly shifts: readonly ReputationShift[];
}> {
  if (
    !Object.hasOwn(catalog, factionId) ||
    !Object.hasOwn(state.standings, factionId)
  ) {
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

  const rippleFlag =
    options.applyRipple !== undefined
      ? options.applyRipple
      : (options.applySpillover ?? true);
  const shouldSpillover = delta > 0 && rippleFlag;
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

export function changeOrderAxis(
  state: FactionState,
  delta: number
): FactionResult<{
  readonly state: FactionState;
  readonly previous: number;
  readonly next: number;
  readonly delta: number;
}> {
  if (!Number.isInteger(delta)) {
    return fail(
      "INVALID_AMOUNT",
      `orderAxis delta must be an integer, received: ${delta}`
    );
  }

  const previous = state.orderAxis;
  const next = clamp(previous + delta, MIN_ORDER_AXIS, MAX_ORDER_AXIS);
  return {
    ok: true,
    previous,
    next,
    delta,
    state: {
      ...state,
      orderAxis: next,
    },
  };
}

export function canSwearAllegiance(
  state: FactionState,
  catalog: FactionCatalog,
  factionId: string
): { readonly ok: boolean; readonly reason: string | null } {
  if (
    !Object.hasOwn(catalog, factionId) ||
    !Object.hasOwn(state.standings, factionId)
  ) {
    return { ok: false, reason: `Unknown faction "${factionId}".` };
  }
  if (state.allegiance !== null) {
    const swornName = catalog[state.allegiance]?.name ?? state.allegiance;
    return {
      ok: false,
      reason: `Allegiance is already sworn to ${swornName}.`,
    };
  }
  const standing = state.standings[factionId];
  const tier = getReputationTier(standing.reputation, standing.hostile);
  if (standing.hostile || standing.reputation < ALLEGIANCE_MIN_STANDING) {
    const factionName = catalog[factionId].name;
    return {
      ok: false,
      reason: `Requires Trusted standing (${ALLEGIANCE_MIN_STANDING}+) with ${factionName} (current: ${formatReputationTier(tier)}).`,
    };
  }
  return { ok: true, reason: null };
}

export function swearAllegiance(
  state: FactionState,
  catalog: FactionCatalog,
  factionId: string
): FactionResult<{
  readonly state: FactionState;
  readonly allegiance: string;
  readonly shifts: readonly ReputationShift[];
}> {
  if (
    !Object.hasOwn(catalog, factionId) ||
    !Object.hasOwn(state.standings, factionId)
  ) {
    return fail("UNKNOWN_FACTION", `Unknown faction id: "${factionId}"`);
  }

  if (state.allegiance !== null) {
    const swornName = catalog[state.allegiance]?.name ?? state.allegiance;
    return fail(
      "ALLEGIANCE_ALREADY_LOCKED",
      `Allegiance is permanently locked to ${swornName}.`
    );
  }

  const standing = state.standings[factionId];
  if (standing.hostile || standing.reputation < ALLEGIANCE_MIN_STANDING) {
    return fail(
      "INSUFFICIENT_STANDING",
      `Must be at least Trusted (${ALLEGIANCE_MIN_STANDING}+) with ${catalog[factionId].name} to swear allegiance.`
    );
  }

  const nextStandings: Record<string, FactionStanding> = { ...state.standings };
  const shifts: ReputationShift[] = [];
  const faction = catalog[factionId];

  for (const rivalId of faction.allegianceRivals) {
    if (!Object.hasOwn(nextStandings, rivalId)) {
      continue;
    }
    const rivalCurrent = nextStandings[rivalId];
    const previous = rivalCurrent.reputation;
    const previousTier = getReputationTier(previous, rivalCurrent.hostile);
    const next = Math.min(previous, ALLEGIANCE_RIVAL_HOSTILE_REP);
    const nextStanding: FactionStanding = {
      reputation: next,
      hostile: true,
      hostileLocked: true,
    };
    nextStandings[rivalId] = nextStanding;
    const nextTier = getReputationTier(next, true);
    shifts.push({
      factionId: rivalId,
      previous,
      next,
      delta: next - previous,
      spillover: true,
      becameHostile: !rivalCurrent.hostile,
      clearedHostile: false,
      previousTier,
      nextTier,
      tierChanged: previousTier !== nextTier,
    });
  }

  return {
    ok: true,
    allegiance: factionId,
    shifts,
    state: {
      ...state,
      standings: nextStandings,
      allegiance: factionId,
    },
  };
}

export function getFactionVendorTerms(
  state: FactionState,
  factionId: string
): FactionVendorTerms {
  const standing = Object.hasOwn(state.standings, factionId)
    ? state.standings[factionId]
    : undefined;
  if (!standing) {
    return {
      factionId,
      tier: "neutral",
      multiplier: 1,
      percentDelta: 0,
      refusesService: false,
      label: "Standard Rates (0%)",
    };
  }

  const tier = getReputationTier(standing.reputation, standing.hostile);
  switch (tier) {
    case "allied":
      return {
        factionId,
        tier: "allied",
        multiplier: 0.85,
        percentDelta: -15,
        refusesService: false,
        label: "Allied Discount (-15%)",
      };
    case "trusted":
      return {
        factionId,
        tier: "trusted",
        multiplier: 0.9,
        percentDelta: -10,
        refusesService: false,
        label: "Trusted Discount (-10%)",
      };
    case "suspicious":
      return {
        factionId,
        tier: "suspicious",
        multiplier: 1.2,
        percentDelta: 20,
        refusesService: false,
        label: "Suspicious Markup (+20%)",
      };
    case "hostile":
      return {
        factionId,
        tier: "hostile",
        multiplier: 1.2,
        percentDelta: 20,
        refusesService: true,
        label: "Hostile — Refuses Service",
      };
    case "neutral":
    default:
      return {
        factionId,
        tier: "neutral",
        multiplier: 1,
        percentDelta: 0,
        refusesService: false,
        label: "Standard Rates (0%)",
      };
  }
}

export function formatReputationShiftLog(
  shifts: readonly ReputationShift[],
  catalog: FactionCatalog
): string | null {
  if (shifts.length === 0) {
    return null;
  }
  const parts: string[] = [];
  for (const shift of shifts) {
    const name = catalog[shift.factionId]?.name ?? shift.factionId;
    const sign = shift.delta >= 0 ? "+" : "";
    const tierLabel = formatReputationTier(shift.nextTier);
    if (!shift.spillover) {
      parts.push(`${name} standing ${sign}${shift.delta} (${tierLabel})`);
    } else if (shift.becameHostile) {
      parts.push(`${name} ${sign}${shift.delta} (Now Hostile)`);
    } else if (shift.tierChanged) {
      parts.push(`${name} ${sign}${shift.delta} (${tierLabel})`);
    } else {
      parts.push(`${name} ${sign}${shift.delta}`);
    }
  }
  return parts.join("; ");
}

export function setFactionHostile(
  state: FactionState,
  catalog: FactionCatalog,
  factionId: string,
  hostile: boolean,
  locked?: boolean
): FactionResult {
  if (
    !Object.hasOwn(catalog, factionId) ||
    !Object.hasOwn(state.standings, factionId)
  ) {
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
      corruption: clamp(
        state.corruption + delta,
        MIN_CORRUPTION,
        MAX_CORRUPTION
      ),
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
