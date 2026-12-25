import type { ConstructCatalog } from "./constructs";
import type { Position } from "./grid";
import {
  appendLog,
  fail as sessionFail,
  recomputeFogOfWar,
  type GameSessionState,
  type SessionResult,
} from "./sessionShared";
import type { ActiveBuff, ActiveDebuff } from "./skills";

export const DEFAULT_MAX_SOUL_BREATH = 100;
export const DEFAULT_MAX_BOUND_CONSTRUCTS = 10;
export const CONSTRUCT_BASE_XP_TO_NEXT_LEVEL = 60;
export const CONSTRUCT_XP_STEP_PER_LEVEL = 40;
export const CONSTRUCT_XP_SHARE_RATIO = 0.75;
export const CONSTRUCT_HP_PER_LEVEL = 12;
export const CONSTRUCT_ATTACK_PER_LEVEL = 2;
export const CONSTRUCT_DEFENSE_PER_LEVEL = 1;

export interface BoundConstruct {
  readonly instanceId: string;
  readonly templateId: string;
  readonly lockedCost: number;
  readonly level: number;
  readonly xp: number;
  readonly xpToNextLevel: number;
  readonly maxHp: number;
  readonly hp: number;
  readonly attack: number;
  readonly defense: number;
}

export interface ConstructLevelUpEvent {
  readonly instanceId: string;
  readonly unitId: string;
  readonly name: string;
  readonly previousLevel: number;
  readonly newLevel: number;
  readonly hpGained: number;
  readonly attackGained: number;
  readonly defenseGained: number;
  readonly position: Position;
}

export function getConstructXpToNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return (
    CONSTRUCT_BASE_XP_TO_NEXT_LEVEL +
    (safeLevel - 1) * CONSTRUCT_XP_STEP_PER_LEVEL
  );
}

export function calculateConstructXpShare(combatXp: number): number {
  if (!Number.isFinite(combatXp) || combatXp <= 0) {
    return 0;
  }
  return Math.max(1, Math.round(combatXp * CONSTRUCT_XP_SHARE_RATIO));
}

export function getBoundConstruct(
  state: BindingState,
  instanceId: string
): BoundConstruct | undefined {
  return state.boundConstructs.find((c) => c.instanceId === instanceId);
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
    level: 1,
    xp: 0,
    xpToNextLevel: getConstructXpToNextLevel(1),
    maxHp: template.maxHp,
    hp: template.maxHp,
    attack: 0,
    defense: template.armor ?? 0,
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

export function grantConstructXp(
  state: BindingState,
  instanceId: string,
  xpGain: number
): BindingResult<{
  readonly state: BindingState;
  readonly construct: BoundConstruct;
  readonly levelsGained: number;
  readonly leveledUp: boolean;
}> {
  if (!isNonNegativeInteger(xpGain)) {
    return fail(
      "INVALID_AMOUNT",
      `xpGain must be a non-negative integer, received: ${xpGain}`
    );
  }

  const index = state.boundConstructs.findIndex(
    (c) => c.instanceId === instanceId
  );
  if (index === -1) {
    return fail(
      "CONSTRUCT_NOT_FOUND",
      `Bound construct "${instanceId}" was not found`
    );
  }

  const current = state.boundConstructs[index];
  if (xpGain === 0) {
    return {
      ok: true,
      state,
      construct: current,
      levelsGained: 0,
      leveledUp: false,
    };
  }

  let level = current.level;
  let xp = current.xp + xpGain;
  let xpToNextLevel =
    current.xpToNextLevel > 0
      ? current.xpToNextLevel
      : getConstructXpToNextLevel(level);
  let maxHp = current.maxHp;
  let hp = current.hp;
  let attack = current.attack;
  let defense = current.defense;
  let levelsGained = 0;

  while (xp >= xpToNextLevel) {
    xp -= xpToNextLevel;
    level += 1;
    levelsGained += 1;
    xpToNextLevel = getConstructXpToNextLevel(level);
    maxHp += CONSTRUCT_HP_PER_LEVEL;
    attack += CONSTRUCT_ATTACK_PER_LEVEL;
    defense += CONSTRUCT_DEFENSE_PER_LEVEL;
  }

  const leveledUp = levelsGained > 0;
  if (leveledUp) {
    hp = maxHp;
  }

  const updated: BoundConstruct = {
    ...current,
    level,
    xp,
    xpToNextLevel,
    maxHp,
    hp,
    attack,
    defense,
  };

  const nextBoundConstructs = state.boundConstructs.map((c, idx) =>
    idx === index ? updated : c
  );

  return {
    ok: true,
    state: {
      ...state,
      boundConstructs: nextBoundConstructs,
    },
    construct: updated,
    levelsGained,
    leveledUp,
  };
}

export function syncBoundConstructsHp(
  state: BindingState,
  hpByInstanceId: Readonly<Record<string, number>>
): BindingState {
  let changed = false;
  const nextBoundConstructs = state.boundConstructs.map((construct) => {
    const unitHp = hpByInstanceId[construct.instanceId];
    if (typeof unitHp !== "number" || !Number.isFinite(unitHp)) {
      return construct;
    }
    const clampedHp = Math.max(0, Math.min(construct.maxHp, Math.floor(unitHp)));
    if (clampedHp === construct.hp) {
      return construct;
    }
    changed = true;
    return { ...construct, hp: clampedHp };
  });

  return changed ? { ...state, boundConstructs: nextBoundConstructs } : state;
}

export function healAllBoundConstructs(state: BindingState): BindingState {
  let changed = false;
  const nextBoundConstructs = state.boundConstructs.map((construct) => {
    if (construct.hp === construct.maxHp) {
      return construct;
    }
    changed = true;
    return { ...construct, hp: construct.maxHp };
  });
  return changed ? { ...state, boundConstructs: nextBoundConstructs } : state;
}

/**
 * Pure Re-absorb / Dismiss action: removes a bound construct from the active
 * session, refunds its locked Soul-Breath reserve (capped at effective max),
 * clears its status/cooldown maps, recomputes Fog of War, and logs a Chronicle entry.
 */
export function dismissConstruct(
  session: GameSessionState,
  constructId: string
): SessionResult<{
  readonly session: GameSessionState;
  readonly construct: BoundConstruct;
  readonly constructName: string;
  readonly constructPosition: Position | null;
  readonly refunded: number;
}> {
  const playerDefeated = session.combat.units.some(
    (unit) => unit.isPlayer === true && unit.hp <= 0
  );
  if (playerDefeated) {
    return sessionFail(
      "PLAYER_DEFEATED",
      "Cannot re-absorb constructs while defeated."
    );
  }
  if (session.mode === "combat" && session.combat.activeSide !== "player") {
    return sessionFail(
      "NOT_PLAYERS_TURN",
      "Cannot re-absorb constructs during the enemy turn."
    );
  }

  const normalizedId = typeof constructId === "string" ? constructId.trim() : "";
  if (normalizedId.length === 0) {
    return sessionFail(
      "CONSTRUCT_NOT_FOUND",
      "Construct id must not be empty."
    );
  }

  const matchingUnit = session.combat.units.find(
    (unit) =>
      unit.boundInstanceId === normalizedId ||
      (!unit.isPlayer && unit.id === normalizedId && unit.boundInstanceId !== undefined)
  );
  const instanceId = matchingUnit?.boundInstanceId ?? normalizedId;

  const unbound = unbindConstruct(session.combat.bindingState, instanceId);
  if (!unbound.ok) {
    return unbound;
  }

  const removedUnitIds = new Set(
    session.combat.units
      .filter((unit) => unit.boundInstanceId === instanceId)
      .map((unit) => unit.id)
  );
  const nextUnits = session.combat.units.filter(
    (unit) => unit.boundInstanceId !== instanceId
  );

  const nextSelected =
    session.selectedUnitId !== null && removedUnitIds.has(session.selectedUnitId)
      ? "player"
      : session.selectedUnitId;

  const nextCooldowns: Record<string, Readonly<Record<string, number>>> = {};
  for (const [id, map] of Object.entries(session.cooldownsByUnitId)) {
    if (!removedUnitIds.has(id)) {
      nextCooldowns[id] = map;
    }
  }
  const nextDebuffs: Record<string, readonly ActiveDebuff[]> = {};
  for (const [id, list] of Object.entries(session.debuffsByUnitId)) {
    if (!removedUnitIds.has(id)) {
      nextDebuffs[id] = list;
    }
  }
  const nextBuffs: Record<string, readonly ActiveBuff[]> = {};
  for (const [id, list] of Object.entries(session.buffsByUnitId)) {
    if (!removedUnitIds.has(id)) {
      nextBuffs[id] = list;
    }
  }
  const nextFacing = { ...session.facingByUnitId };
  for (const id of removedUnitIds) {
    delete nextFacing[id];
  }

  const constructName = matchingUnit?.name ?? unbound.construct.templateId;
  const constructPosition = matchingUnit
    ? { x: matchingUnit.position.x, y: matchingUnit.position.y }
    : null;

  return {
    ok: true,
    construct: unbound.construct,
    constructName,
    constructPosition,
    refunded: unbound.refunded,
    session: recomputeFogOfWar({
      ...session,
      combat: {
        ...session.combat,
        bindingState: unbound.state,
        units: nextUnits,
      },
      facingByUnitId: nextFacing,
      cooldownsByUnitId: nextCooldowns,
      debuffsByUnitId: nextDebuffs,
      buffsByUnitId: nextBuffs,
      selectedUnitId: nextSelected,
      log: appendLog(
        session.log,
        `Re-absorbed ${constructName} (+${unbound.refunded} Soul-Breath reclaimed).`
      ),
    }),
  };
}
