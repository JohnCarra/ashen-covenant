import { killConstruct, type BindingState, type BoundConstruct } from "./binding";
import type { ConstructTemplate } from "./constructs";
import { parseDice, rollDice } from "./dice";
import {
  findShortestPath,
  hasLineOfSight,
  isInBounds,
  isWalkable,
  manhattanDistance,
  positionsEqual,
  type GridMap,
  type Position,
} from "./grid";
import { nextInt } from "./rng";
import type { AttackStatusEffect } from "./zoneSchema";

export const DEFAULT_MOVE_AP_COST = 1;
export const DEFAULT_ATTACK_AP_COST = 5;
export const DEFAULT_BASE_HIT_CHANCE = 85;
export const DEFAULT_MIN_HIT_CHANCE = 5;
export const DEFAULT_MAX_HIT_CHANCE = 95;
export const DEFAULT_CRIT_CHANCE = 10;
export const DEFAULT_CRIT_MULTIPLIER = 1.5;
export const MELEE_ACCURACY_BONUS = 5;
export const MELEE_GLANCING_WINDOW = 15;
export const MELEE_GLANCING_DAMAGE_FACTOR = 0.5;
export const MELEE_GLANCING_MIN_RAW_HIT_CHANCE = 25;

export type Faction = "player" | "enemy";
export type CombatOutcome = "ongoing" | "victory" | "defeat";

export interface AttackProfile {
  readonly type: string;
  readonly damage: string;
  readonly range: number;
  readonly apCost?: number;
  readonly armorPenetration?: number;
  readonly ignoresWalls?: boolean;
  readonly guaranteedHit?: boolean;
  readonly allowFriendlyFire?: boolean;
  readonly hostileOnly?: boolean;
  readonly statusEffect?: AttackStatusEffect;
}

export interface Combatant {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly isPlayer?: boolean;
  readonly boundInstanceId?: string;
  readonly position: Position;
  readonly hp: number;
  readonly maxHp: number;
  readonly currentAp: number;
  readonly maxAp: number;
  readonly combatStride?: number;
  readonly strideRemaining?: number;
  readonly initiative?: number;
  readonly armor?: number;
  readonly bonusArmor?: number;
  readonly armorPenalty?: number;
  readonly accuracy?: number;
  readonly evasion?: number;
  readonly critChance?: number;
  readonly critMultiplier?: number;
  readonly bonusDamage?: number;
  readonly bonusSpellDamage?: number;
  readonly bonusDamageTaken?: number;
  readonly isStunned?: boolean;
  readonly isSnared?: boolean;
  readonly attack: AttackProfile;
}

export interface CombatState {
  readonly grid: GridMap;
  readonly units: readonly Combatant[];
  readonly bindingState: BindingState;
  readonly startingSide: Faction;
  readonly activeSide: Faction;
  readonly round: number;
  readonly rngState: number;
}

export interface CreateCombatStateOptions {
  readonly grid: GridMap;
  readonly units: readonly Combatant[];
  readonly bindingState: BindingState;
  readonly seed?: number;
  readonly startingSide?: Faction;
}

export interface CreateCombatantFromConstructOptions {
  readonly id: string;
  readonly boundConstruct: BoundConstruct;
  readonly template: ConstructTemplate;
  readonly position: Position;
  readonly faction?: Faction;
  readonly attackApCost?: number;
  readonly ignoresWalls?: boolean;
  readonly armor?: number;
  readonly accuracy?: number;
  readonly evasion?: number;
  readonly critChance?: number;
  readonly critMultiplier?: number;
  readonly initiative?: number;
}

export type CombatErrorCode =
  | "COMBAT_ENDED"
  | "UNIT_NOT_FOUND"
  | "UNIT_DEAD"
  | "TARGET_DEAD"
  | "NOT_UNITS_TURN"
  | "UNIT_SNARED"
  | "INSUFFICIENT_AP"
  | "OUT_OF_BOUNDS"
  | "TILE_BLOCKED"
  | "PATH_BLOCKED"
  | "OUT_OF_RANGE"
  | "NO_LINE_OF_SIGHT"
  | "SAME_FACTION_TARGET"
  | "INVALID_AMOUNT"
  | "INVALID_DICE";

export interface CombatError {
  readonly code: CombatErrorCode;
  readonly message: string;
}

export type CombatResult<T extends object = { readonly state: CombatState }> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: CombatError };

export interface AttackHitResult {
  readonly targetId: string;
  readonly hit: boolean;
  readonly glancing?: boolean;
  readonly critical: boolean;
  readonly rawDamage: number;
  readonly finalDamage: number;
  readonly targetHpAfter: number;
  readonly killed: boolean;
  readonly releasedBoundInstanceId: string | null;
}

function fail(
  code: CombatErrorCode,
  message: string
): { readonly ok: false; readonly error: CombatError } {
  return { ok: false, error: { code, message } };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getAverageInitiative(
  units: readonly Combatant[],
  faction: Faction
): number {
  const living = units.filter((u) => u.faction === faction && u.hp > 0);
  if (living.length === 0) {
    return 0;
  }
  const total = living.reduce(
    (sum, unit) => sum + (unit.initiative ?? unit.maxAp),
    0
  );
  return total / living.length;
}

function findUnitIndex(units: readonly Combatant[], unitId: string): number {
  return units.findIndex((unit) => unit.id === unitId);
}

function getAttackApCost(attack: AttackProfile): number {
  return attack.apCost ?? DEFAULT_ATTACK_AP_COST;
}

function isNonNegativeInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

export function createCombatantFromConstruct(
  options: CreateCombatantFromConstructOptions
): Combatant {
  const { template, boundConstruct } = options;

  return {
    id: options.id,
    name: template.name,
    faction: options.faction ?? "player",
    boundInstanceId: boundConstruct.instanceId,
    position: { x: options.position.x, y: options.position.y },
    hp: Math.min(boundConstruct.maxHp, boundConstruct.hp),
    maxHp: boundConstruct.maxHp,
    currentAp: template.ap,
    maxAp: template.ap,
    initiative: options.initiative ?? template.ap,
    armor: options.armor ?? boundConstruct.defense,
    bonusDamage: boundConstruct.attack,
    accuracy: options.accuracy ?? 0,
    evasion: options.evasion ?? 0,
    critChance: options.critChance ?? DEFAULT_CRIT_CHANCE,
    critMultiplier: options.critMultiplier ?? DEFAULT_CRIT_MULTIPLIER,
    attack: {
      type: template.attack.type,
      damage: template.attack.damage,
      range: template.attack.range,
      apCost: options.attackApCost ?? template.attack.apCost ?? DEFAULT_ATTACK_AP_COST,
      ignoresWalls: options.ignoresWalls ?? false,
      ...(template.attack.statusEffect
        ? { statusEffect: { ...template.attack.statusEffect } }
        : {}),
    },
  };
}

export function createCombatState(
  options: CreateCombatStateOptions
): CombatState {
  const seenIds = new Set<string>();
  const occupiedLiving = new Set<string>();

  const units: Combatant[] = options.units.map((unit) => {
    if (seenIds.has(unit.id)) {
      throw new RangeError(`Duplicate combatant id: "${unit.id}"`);
    }
    seenIds.add(unit.id);

    if (!isInBounds(options.grid, unit.position)) {
      throw new RangeError(
        `Combatant "${unit.id}" position (${unit.position.x}, ${unit.position.y}) is out of bounds`
      );
    }

    if (!isWalkable(options.grid, unit.position)) {
      throw new RangeError(
        `Combatant "${unit.id}" cannot start on wall tile (${unit.position.x}, ${unit.position.y})`
      );
    }

    if (unit.hp > 0) {
      const key = `${unit.position.x},${unit.position.y}`;
      if (occupiedLiving.has(key)) {
        throw new RangeError(
          `Multiple living combatants cannot share tile (${unit.position.x}, ${unit.position.y})`
        );
      }
      occupiedLiving.add(key);
    }

    const combatStride =
      unit.combatStride !== undefined ? Math.max(0, unit.combatStride) : undefined;
    const strideRemaining =
      combatStride !== undefined
        ? Math.max(0, Math.min(unit.strideRemaining ?? combatStride, combatStride))
        : unit.strideRemaining !== undefined
          ? Math.max(0, unit.strideRemaining)
          : undefined;

    return {
      ...unit,
      position: { x: unit.position.x, y: unit.position.y },
      hp: Math.max(0, Math.min(unit.hp, unit.maxHp)),
      currentAp: Math.max(0, Math.min(unit.currentAp, unit.maxAp)),
      ...(combatStride !== undefined ? { combatStride } : {}),
      ...(strideRemaining !== undefined ? { strideRemaining } : {}),
      attack: { ...unit.attack },
    };
  });

  const playerInit = getAverageInitiative(units, "player");
  const enemyInit = getAverageInitiative(units, "enemy");
  const startingSide: Faction =
    options.startingSide ?? (playerInit >= enemyInit ? "player" : "enemy");

  return {
    grid: options.grid,
    units,
    bindingState: options.bindingState,
    startingSide,
    activeSide: startingSide,
    round: 1,
    rngState: (options.seed ?? 1) >>> 0,
  };
}

export function getCombatOutcome(state: CombatState): CombatOutcome {
  const playerDefeated = state.units.some(
    (unit) => unit.isPlayer === true && unit.hp <= 0
  );
  if (playerDefeated) {
    return "defeat";
  }

  const allEnemiesDefeated = state.units
    .filter((unit) => unit.faction === "enemy")
    .every((unit) => unit.hp <= 0);
  if (allEnemiesDefeated) {
    return "victory";
  }

  return "ongoing";
}

export function moveUnit(
  state: CombatState,
  unitId: string,
  destination: Position
): CombatResult<{
  readonly state: CombatState;
  readonly path: readonly Position[];
  readonly apSpent: number;
}> {
  if (getCombatOutcome(state) !== "ongoing") {
    return fail("COMBAT_ENDED", "Cannot move units after combat has ended");
  }

  const unitIndex = findUnitIndex(state.units, unitId);
  if (unitIndex === -1) {
    return fail("UNIT_NOT_FOUND", `Combatant "${unitId}" was not found`);
  }

  const unit = state.units[unitIndex];
  if (unit.hp <= 0) {
    return fail("UNIT_DEAD", `Combatant "${unitId}" is dead and cannot move`);
  }

  if (unit.faction !== state.activeSide) {
    return fail(
      "NOT_UNITS_TURN",
      `It is "${state.activeSide}" side's turn, not "${unit.faction}"`
    );
  }

  if (unit.isSnared) {
    return fail("UNIT_SNARED", `${unit.name} is Snared and cannot move`);
  }

  if (!isInBounds(state.grid, destination)) {
    return fail(
      "OUT_OF_BOUNDS",
      `Destination (${destination.x}, ${destination.y}) is out of bounds`
    );
  }

  if (!isWalkable(state.grid, destination)) {
    return fail(
      "TILE_BLOCKED",
      `Destination (${destination.x}, ${destination.y}) is blocked by terrain`
    );
  }

  if (positionsEqual(unit.position, destination)) {
    return {
      ok: true,
      state,
      path: [],
      apSpent: 0,
    };
  }

  const blockedPositions = state.units
    .filter((other) => other.id !== unit.id && other.hp > 0)
    .map((other) => other.position);

  if (blockedPositions.some((pos) => positionsEqual(pos, destination))) {
    return fail(
      "TILE_BLOCKED",
      `Destination (${destination.x}, ${destination.y}) is occupied by a living unit`
    );
  }

  const path = findShortestPath(
    state.grid,
    unit.position,
    destination,
    blockedPositions
  );
  if (path === null) {
    return fail(
      "PATH_BLOCKED",
      `No walkable path from (${unit.position.x}, ${unit.position.y}) to (${destination.x}, ${destination.y})`
    );
  }

  const strideAvailable = Math.max(0, unit.strideRemaining ?? 0);
  const freeSteps = Math.min(path.length, strideAvailable);
  const apSpent = (path.length - freeSteps) * DEFAULT_MOVE_AP_COST;
  if (unit.currentAp < apSpent) {
    return fail(
      "INSUFFICIENT_AP",
      `Need ${apSpent} AP to move ${path.length} tiles, only ${unit.currentAp} AP remaining`
    );
  }

  const nextUnits = state.units.map((current, index) =>
    index === unitIndex
      ? {
          ...current,
          position: { x: destination.x, y: destination.y },
          currentAp: current.currentAp - apSpent,
          ...(current.combatStride !== undefined || current.strideRemaining !== undefined
            ? { strideRemaining: Math.max(0, strideAvailable - freeSteps) }
            : {}),
        }
      : current
  );

  return {
    ok: true,
    state: {
      ...state,
      units: nextUnits,
    },
    path,
    apSpent,
  };
}

export function endTurn(state: CombatState): CombatResult {
  if (getCombatOutcome(state) !== "ongoing") {
    return fail("COMBAT_ENDED", "Cannot end turn after combat has ended");
  }

  const nextActiveSide: Faction =
    state.activeSide === "player" ? "enemy" : "player";
  const nextRound =
    nextActiveSide === state.startingSide ? state.round + 1 : state.round;

  const nextUnits = state.units.map((unit) =>
    unit.faction === nextActiveSide && unit.hp > 0
      ? {
          ...unit,
          currentAp: unit.isStunned ? 0 : unit.maxAp,
          ...(unit.combatStride !== undefined
            ? { strideRemaining: unit.isStunned ? 0 : unit.combatStride }
            : {}),
        }
      : unit
  );

  return {
    ok: true,
    state: {
      ...state,
      activeSide: nextActiveSide,
      round: nextRound,
      units: nextUnits,
    },
  };
}

function resolveHitOnTarget(
  attacker: Combatant,
  target: Combatant,
  attack: AttackProfile,
  rngState: number,
  bindingState: BindingState
): CombatResult<{
  readonly hitResult: AttackHitResult;
  readonly rngState: number;
  readonly bindingState: BindingState;
}> {
  let currentRng = rngState;
  let isHit = true;
  let isGlancing = false;
  const isPhysical = attack.type === "physical" || attack.type === "melee";
  const isMelee = isPhysical && attack.range <= 1;

  if (!attack.guaranteedHit) {
    const rawHitChance =
      DEFAULT_BASE_HIT_CHANCE +
      (attacker.accuracy ?? 0) +
      (isMelee ? MELEE_ACCURACY_BONUS : 0) -
      (target.evasion ?? 0);
    const hitChance = clamp(
      rawHitChance,
      DEFAULT_MIN_HIT_CHANCE,
      DEFAULT_MAX_HIT_CHANCE
    );
    const hitRoll = nextInt(currentRng, 0, 99);
    currentRng = hitRoll.state;
    isHit = hitRoll.value < hitChance;
    if (
      !isHit &&
      isMelee &&
      rawHitChance >= MELEE_GLANCING_MIN_RAW_HIT_CHANCE
    ) {
      const glancingCeiling = Math.min(100, hitChance + MELEE_GLANCING_WINDOW);
      if (hitRoll.value < glancingCeiling) {
        isHit = true;
        isGlancing = true;
      }
    }
  }

  if (!isHit) {
    return {
      ok: true,
      hitResult: {
        targetId: target.id,
        hit: false,
        critical: false,
        rawDamage: 0,
        finalDamage: 0,
        targetHpAfter: target.hp,
        killed: false,
        releasedBoundInstanceId: null,
      },
      rngState: currentRng,
      bindingState,
    };
  }

  const diceResult = rollDice(attack.damage, currentRng);
  if (!diceResult.ok) {
    return fail("INVALID_DICE", diceResult.error.message);
  }
  currentRng = diceResult.rngState;

  const critChance = clamp(
    attacker.critChance ?? DEFAULT_CRIT_CHANCE,
    0,
    100
  );
  let critical = false;
  if (!isGlancing && critChance > 0) {
    const critRoll = nextInt(currentRng, 0, 99);
    currentRng = critRoll.state;
    critical = critRoll.value < critChance;
  }

  const attackBonus =
    Math.max(0, attacker.bonusDamage ?? 0) +
    (isPhysical ? 0 : Math.max(0, attacker.bonusSpellDamage ?? 0));
  const rolledTotal = diceResult.total + attackBonus;
  const critMultiplier = attacker.critMultiplier ?? DEFAULT_CRIT_MULTIPLIER;
  const rawDamage = critical
    ? Math.floor(rolledTotal * critMultiplier)
    : rolledTotal;
  const rawArmor =
    Math.max(0, target.armor ?? 0) + Math.max(0, target.bonusArmor ?? 0);
  const armorPen = Math.max(0, attack.armorPenetration ?? 0);
  const armor = Math.max(
    0,
    rawArmor - Math.max(0, target.armorPenalty ?? 0) - armorPen
  );
  const bonusDamage = Math.max(0, target.bonusDamageTaken ?? 0);
  const postArmor = Math.max(1, rawDamage - armor);
  const mitigatedDamage = isGlancing
    ? Math.max(1, Math.floor(postArmor * MELEE_GLANCING_DAMAGE_FACTOR))
    : postArmor;
  const finalDamage = mitigatedDamage + bonusDamage;
  const targetHpAfter = Math.max(0, target.hp - finalDamage);
  const killed = targetHpAfter === 0;

  let nextBindingState = bindingState;
  let releasedBoundInstanceId: string | null = null;

  if (killed && target.boundInstanceId !== undefined) {
    const killRes = killConstruct(bindingState, target.boundInstanceId);
    if (killRes.ok) {
      nextBindingState = killRes.state;
      releasedBoundInstanceId = target.boundInstanceId;
    }
  }

  return {
    ok: true,
    hitResult: {
      targetId: target.id,
      hit: true,
      ...(isGlancing ? { glancing: true } : {}),
      critical,
      rawDamage,
      finalDamage,
      targetHpAfter,
      killed,
      releasedBoundInstanceId,
    },
    rngState: currentRng,
    bindingState: nextBindingState,
  };
}

export function attackUnit(
  state: CombatState,
  attackerId: string,
  targetId: string,
  overrideAttack?: AttackProfile
): CombatResult<{
  readonly state: CombatState;
  readonly result: AttackHitResult;
  readonly outcome: CombatOutcome;
}> {
  if (getCombatOutcome(state) !== "ongoing") {
    return fail("COMBAT_ENDED", "Cannot attack after combat has ended");
  }

  const attackerIndex = findUnitIndex(state.units, attackerId);
  if (attackerIndex === -1) {
    return fail("UNIT_NOT_FOUND", `Attacker "${attackerId}" was not found`);
  }

  const attacker = state.units[attackerIndex];
  if (attacker.hp <= 0) {
    return fail("UNIT_DEAD", `Attacker "${attackerId}" is dead`);
  }

  if (attacker.faction !== state.activeSide) {
    return fail(
      "NOT_UNITS_TURN",
      `It is "${state.activeSide}" side's turn, not "${attacker.faction}"`
    );
  }

  const targetIndex = findUnitIndex(state.units, targetId);
  if (targetIndex === -1) {
    return fail("UNIT_NOT_FOUND", `Target "${targetId}" was not found`);
  }

  const target = state.units[targetIndex];
  if (target.hp <= 0) {
    return fail("TARGET_DEAD", `Target "${targetId}" is already dead`);
  }

  const attack = overrideAttack ?? attacker.attack;
  if (target.faction === attacker.faction && !attack.allowFriendlyFire) {
    return fail(
      "SAME_FACTION_TARGET",
      `Single-target attack cannot target ally "${targetId}"`
    );
  }

  const apCost = getAttackApCost(attack);
  if (!isNonNegativeInteger(apCost)) {
    return fail("INVALID_AMOUNT", `attack apCost must be a non-negative integer, received: ${apCost}`);
  }
  if (!isNonNegativeInteger(attack.range)) {
    return fail("INVALID_AMOUNT", `attack range must be a non-negative integer, received: ${attack.range}`);
  }

  if (attacker.currentAp < apCost) {
    return fail(
      "INSUFFICIENT_AP",
      `Need ${apCost} AP to attack, only ${attacker.currentAp} AP remaining`
    );
  }

  const distance = manhattanDistance(attacker.position, target.position);
  if (distance > attack.range) {
    return fail(
      "OUT_OF_RANGE",
      `Target "${targetId}" is at distance ${distance}, max range is ${attack.range}`
    );
  }

  if (
    !attack.ignoresWalls &&
    !hasLineOfSight(state.grid, attacker.position, target.position)
  ) {
    return fail(
      "NO_LINE_OF_SIGHT",
      `Line of sight from "${attackerId}" to "${targetId}" is blocked by a wall`
    );
  }

  const diceCheck = parseDice(attack.damage);
  if (!diceCheck.ok) {
    return fail("INVALID_DICE", diceCheck.error.message);
  }

  const resolved = resolveHitOnTarget(
    attacker,
    target,
    attack,
    state.rngState,
    state.bindingState
  );
  if (!resolved.ok) {
    return resolved;
  }

  const nextUnits = state.units.map((unit, index) => {
    let updated = unit;
    if (index === attackerIndex) {
      updated = { ...updated, currentAp: updated.currentAp - apCost };
    }
    if (index === targetIndex) {
      updated = { ...updated, hp: resolved.hitResult.targetHpAfter };
    }
    return updated;
  });

  const nextState: CombatState = {
    ...state,
    units: nextUnits,
    bindingState: resolved.bindingState,
    rngState: resolved.rngState,
  };

  return {
    ok: true,
    state: nextState,
    result: resolved.hitResult,
    outcome: getCombatOutcome(nextState),
  };
}

export function attackArea(
  state: CombatState,
  attackerId: string,
  center: Position,
  aoeRadius: number,
  overrideAttack?: AttackProfile
): CombatResult<{
  readonly state: CombatState;
  readonly results: readonly AttackHitResult[];
  readonly outcome: CombatOutcome;
}> {
  if (getCombatOutcome(state) !== "ongoing") {
    return fail("COMBAT_ENDED", "Cannot attack after combat has ended");
  }

  const attackerIndex = findUnitIndex(state.units, attackerId);
  if (attackerIndex === -1) {
    return fail("UNIT_NOT_FOUND", `Attacker "${attackerId}" was not found`);
  }

  const attacker = state.units[attackerIndex];
  if (attacker.hp <= 0) {
    return fail("UNIT_DEAD", `Attacker "${attackerId}" is dead`);
  }

  if (attacker.faction !== state.activeSide) {
    return fail(
      "NOT_UNITS_TURN",
      `It is "${state.activeSide}" side's turn, not "${attacker.faction}"`
    );
  }

  if (!isNonNegativeInteger(aoeRadius)) {
    return fail(
      "INVALID_AMOUNT",
      `aoeRadius must be a non-negative integer, received: ${aoeRadius}`
    );
  }

  if (!isInBounds(state.grid, center)) {
    return fail(
      "OUT_OF_BOUNDS",
      `Target tile (${center.x}, ${center.y}) is out of bounds`
    );
  }

  const attack = overrideAttack ?? attacker.attack;
  const apCost = getAttackApCost(attack);
  if (!isNonNegativeInteger(apCost)) {
    return fail("INVALID_AMOUNT", `attack apCost must be a non-negative integer, received: ${apCost}`);
  }
  if (!isNonNegativeInteger(attack.range)) {
    return fail("INVALID_AMOUNT", `attack range must be a non-negative integer, received: ${attack.range}`);
  }

  if (attacker.currentAp < apCost) {
    return fail(
      "INSUFFICIENT_AP",
      `Need ${apCost} AP for area attack, only ${attacker.currentAp} AP remaining`
    );
  }

  const distance = manhattanDistance(attacker.position, center);
  if (distance > attack.range) {
    return fail(
      "OUT_OF_RANGE",
      `Target tile (${center.x}, ${center.y}) is at distance ${distance}, max range is ${attack.range}`
    );
  }

  if (
    !attack.ignoresWalls &&
    !hasLineOfSight(state.grid, attacker.position, center)
  ) {
    return fail(
      "NO_LINE_OF_SIGHT",
      `Line of sight from "${attackerId}" to (${center.x}, ${center.y}) is blocked by a wall`
    );
  }

  const diceCheck = parseDice(attack.damage);
  if (!diceCheck.ok) {
    return fail("INVALID_DICE", diceCheck.error.message);
  }

  let currentRng = state.rngState;
  let currentBinding = state.bindingState;
  const results: AttackHitResult[] = [];
  const nextHpById = new Map<string, number>();

  for (const unit of state.units) {
    if (unit.hp <= 0) {
      continue;
    }
    if (attack.hostileOnly && unit.faction === attacker.faction) {
      continue;
    }
    if (manhattanDistance(unit.position, center) > aoeRadius) {
      continue;
    }

    const resolved = resolveHitOnTarget(
      attacker,
      unit,
      attack,
      currentRng,
      currentBinding
    );
    if (!resolved.ok) {
      return resolved;
    }

    currentRng = resolved.rngState;
    currentBinding = resolved.bindingState;
    nextHpById.set(unit.id, resolved.hitResult.targetHpAfter);
    results.push(resolved.hitResult);
  }

  const nextUnits = state.units.map((unit, index) => {
    let updated = unit;
    if (index === attackerIndex) {
      updated = { ...updated, currentAp: updated.currentAp - apCost };
    }
    const nextHp = nextHpById.get(unit.id);
    if (nextHp !== undefined) {
      updated = { ...updated, hp: nextHp };
    }
    return updated;
  });

  const nextState: CombatState = {
    ...state,
    units: nextUnits,
    bindingState: currentBinding,
    rngState: currentRng,
  };

  return {
    ok: true,
    state: nextState,
    results,
    outcome: getCombatOutcome(nextState),
  };
}
