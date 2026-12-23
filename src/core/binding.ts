import type { ConstructCatalog } from "./constructs";

export const DEFAULT_MAX_SOUL_BREATH = 100;
export const DEFAULT_MAX_BOUND_CONSTRUCTS = 10;

export interface BoundConstruct {
  readonly instanceId: string;
  readonly templateId: string;
  readonly lockedCost: number;
}

export interface BindingState {
  readonly maxSoulBreath: number;
  readonly currentSoulBreath: number;
  readonly maxBoundConstructs: number;
  readonly nextInstanceId: number;
  readonly boundConstructs: readonly BoundConstruct[];
}

export interface CreateBindingStateOptions {
  readonly maxSoulBreath?: number;
  readonly maxBoundConstructs?: number;
}

export interface BindOptions {
  readonly costDiscount?: number;
  readonly maxTier?: number;
  readonly knownTemplateIds?: readonly string[];
}

export type BindingErrorCode =
  | "UNKNOWN_TEMPLATE"
  | "INSUFFICIENT_SOUL_BREATH"
  | "CONSTRUCT_CAP_REACHED"
  | "TIER_LOCKED"
  | "TEMPLATE_NOT_KNOWN"
  | "CONSTRUCT_NOT_FOUND"
  | "INVALID_AMOUNT"
  | "INVALID_DISCOUNT";

export interface BindingError {
  readonly code: BindingErrorCode;
  readonly message: string;
}

export type BindingResult<T extends object = { readonly state: BindingState }> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: BindingError };

function isNonNegativeInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

function fail(
  code: BindingErrorCode,
  message: string
): { readonly ok: false; readonly error: BindingError } {
  return { ok: false, error: { code, message } };
}

export function createBindingState(
  options: CreateBindingStateOptions = {}
): BindingState {
  const maxSoulBreath = options.maxSoulBreath ?? DEFAULT_MAX_SOUL_BREATH;
  const maxBoundConstructs =
    options.maxBoundConstructs ?? DEFAULT_MAX_BOUND_CONSTRUCTS;

  if (!isNonNegativeInteger(maxSoulBreath)) {
    throw new RangeError(
      `maxSoulBreath must be a non-negative integer, received: ${maxSoulBreath}`
    );
  }

  if (!isNonNegativeInteger(maxBoundConstructs)) {
    throw new RangeError(
      `maxBoundConstructs must be a non-negative integer, received: ${maxBoundConstructs}`
    );
  }

  return {
    maxSoulBreath,
    currentSoulBreath: maxSoulBreath,
    maxBoundConstructs,
    nextInstanceId: 1,
    boundConstructs: [],
  };
}

export function getReservedSoulBreath(state: BindingState): number {
  let reserved = 0;
  for (const construct of state.boundConstructs) {
    reserved += construct.lockedCost;
  }
  return reserved;
}

export function getEffectiveMaxSoulBreath(state: BindingState): number {
  return Math.max(0, state.maxSoulBreath - getReservedSoulBreath(state));
}

export function calculateBindingCost(
  baseCost: number,
  costDiscount = 0
): BindingResult<{ readonly cost: number }> {
  if (!isNonNegativeInteger(baseCost)) {
    return fail(
      "INVALID_AMOUNT",
      `baseCost must be a non-negative integer, received: ${baseCost}`
    );
  }

  if (!Number.isFinite(costDiscount) || costDiscount < 0 || costDiscount > 1) {
    return fail(
      "INVALID_DISCOUNT",
      `costDiscount must be a finite number between 0 and 1, received: ${costDiscount}`
    );
  }

  const rawDiscounted = Number((baseCost * (1 - costDiscount)).toPrecision(12));
  const cost = Math.max(0, Math.ceil(rawDiscounted));

  return { ok: true, cost };
}

export function bindConstruct(
  state: BindingState,
  catalog: ConstructCatalog,
  templateId: string,
  options: BindOptions = {}
): BindingResult<{
  readonly state: BindingState;
  readonly construct: BoundConstruct;
}> {
  if (!Object.hasOwn(catalog, templateId)) {
    return fail(
      "UNKNOWN_TEMPLATE",
      `Unknown construct template id: "${templateId}"`
    );
  }

  const template = catalog[templateId];

  if (
    options.knownTemplateIds !== undefined &&
    !options.knownTemplateIds.includes(template.id)
  ) {
    return fail(
      "TEMPLATE_NOT_KNOWN",
      `Construct template "${template.id}" has not been learned`
    );
  }

  if (options.maxTier !== undefined) {
    if (!isNonNegativeInteger(options.maxTier)) {
      return fail(
        "INVALID_AMOUNT",
        `maxTier must be a non-negative integer, received: ${options.maxTier}`
      );
    }

    if (template.tier > options.maxTier) {
      return fail(
        "TIER_LOCKED",
        `Construct template "${template.id}" requires tier ${template.tier}, max allowed is ${options.maxTier}`
      );
    }
  }

  if (state.boundConstructs.length >= state.maxBoundConstructs) {
    return fail(
      "CONSTRUCT_CAP_REACHED",
      `Cannot exceed max bound constructs cap of ${state.maxBoundConstructs}`
    );
  }

  const costResult = calculateBindingCost(
    template.bindingCost,
    options.costDiscount
  );
  if (!costResult.ok) {
    return costResult;
  }

  const lockedCost = costResult.cost;

  if (state.currentSoulBreath < lockedCost) {
    return fail(
      "INSUFFICIENT_SOUL_BREATH",
      `Need ${lockedCost} Soul-Breath to bind "${template.id}", only ${state.currentSoulBreath} available`
    );
  }

  const construct: BoundConstruct = {
    instanceId: `construct_${state.nextInstanceId}`,
    templateId: template.id,
    lockedCost,
  };

  const nextBoundConstructs = [...state.boundConstructs, construct];
  const nextReserved = getReservedSoulBreath(state) + lockedCost;
  const nextEffectiveMax = Math.max(0, state.maxSoulBreath - nextReserved);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath - lockedCost, nextEffectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
      nextInstanceId: state.nextInstanceId + 1,
      boundConstructs: nextBoundConstructs,
    },
    construct,
  };
}

export function unbindConstruct(
  state: BindingState,
  instanceId: string
): BindingResult<{
  readonly state: BindingState;
  readonly construct: BoundConstruct;
  readonly refunded: number;
}> {
  const index = state.boundConstructs.findIndex(
    (construct) => construct.instanceId === instanceId
  );
  if (index === -1) {
    return fail(
      "CONSTRUCT_NOT_FOUND",
      `Bound construct "${instanceId}" was not found`
    );
  }

  const construct = state.boundConstructs[index];
  const nextBoundConstructs = [
    ...state.boundConstructs.slice(0, index),
    ...state.boundConstructs.slice(index + 1),
  ];

  const nextReserved = getReservedSoulBreath(state) - construct.lockedCost;
  const nextEffectiveMax = Math.max(0, state.maxSoulBreath - nextReserved);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath + construct.lockedCost, nextEffectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
      boundConstructs: nextBoundConstructs,
    },
    construct,
    refunded: Math.max(0, nextCurrent - state.currentSoulBreath),
  };
}

export function unbindAll(state: BindingState): BindingResult<{
  readonly state: BindingState;
  readonly constructs: readonly BoundConstruct[];
  readonly refunded: number;
}> {
  const removed = [...state.boundConstructs];
  const totalLocked = getReservedSoulBreath(state);
  const nextEffectiveMax = Math.max(0, state.maxSoulBreath);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath + totalLocked, nextEffectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
      boundConstructs: [],
    },
    constructs: removed,
    refunded: Math.max(0, nextCurrent - state.currentSoulBreath),
  };
}

export function killConstruct(
  state: BindingState,
  instanceId: string
): BindingResult<{
  readonly state: BindingState;
  readonly construct: BoundConstruct;
}> {
  const index = state.boundConstructs.findIndex(
    (construct) => construct.instanceId === instanceId
  );
  if (index === -1) {
    return fail(
      "CONSTRUCT_NOT_FOUND",
      `Bound construct "${instanceId}" was not found`
    );
  }

  const construct = state.boundConstructs[index];
  const nextBoundConstructs = [
    ...state.boundConstructs.slice(0, index),
    ...state.boundConstructs.slice(index + 1),
  ];

  const nextReserved = getReservedSoulBreath(state) - construct.lockedCost;
  const nextEffectiveMax = Math.max(0, state.maxSoulBreath - nextReserved);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath, nextEffectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
      boundConstructs: nextBoundConstructs,
    },
    construct,
  };
}

export function spendSoulBreath(
  state: BindingState,
  amount: number
): BindingResult {
  if (!isNonNegativeInteger(amount)) {
    return fail(
      "INVALID_AMOUNT",
      `amount must be a non-negative integer, received: ${amount}`
    );
  }

  if (state.currentSoulBreath < amount) {
    return fail(
      "INSUFFICIENT_SOUL_BREATH",
      `Need ${amount} Soul-Breath, only ${state.currentSoulBreath} available`
    );
  }

  const effectiveMax = getEffectiveMaxSoulBreath(state);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath - amount, effectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
    },
  };
}

export function drainSoulBreath(
  state: BindingState,
  amount: number
): BindingResult<{ readonly state: BindingState; readonly drained: number }> {
  if (!isNonNegativeInteger(amount)) {
    return fail(
      "INVALID_AMOUNT",
      `amount must be a non-negative integer, received: ${amount}`
    );
  }

  const effectiveMax = getEffectiveMaxSoulBreath(state);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath - amount, effectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
    },
    drained: Math.max(0, state.currentSoulBreath - nextCurrent),
  };
}

export function restoreSoulBreath(
  state: BindingState,
  amount: number
): BindingResult<{ readonly state: BindingState; readonly restored: number }> {
  if (!isNonNegativeInteger(amount)) {
    return fail(
      "INVALID_AMOUNT",
      `amount must be a non-negative integer, received: ${amount}`
    );
  }

  const effectiveMax = getEffectiveMaxSoulBreath(state);
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath + amount, effectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      currentSoulBreath: nextCurrent,
    },
    restored: Math.max(0, nextCurrent - state.currentSoulBreath),
  };
}

export function setMaxSoulBreath(
  state: BindingState,
  newMaxSoulBreath: number
): BindingResult {
  if (!isNonNegativeInteger(newMaxSoulBreath)) {
    return fail(
      "INVALID_AMOUNT",
      `newMaxSoulBreath must be a non-negative integer, received: ${newMaxSoulBreath}`
    );
  }

  const nextEffectiveMax = Math.max(
    0,
    newMaxSoulBreath - getReservedSoulBreath(state)
  );
  const nextCurrent = Math.max(
    0,
    Math.min(state.currentSoulBreath, nextEffectiveMax)
  );

  return {
    ok: true,
    state: {
      ...state,
      maxSoulBreath: newMaxSoulBreath,
      currentSoulBreath: nextCurrent,
    },
  };
}
