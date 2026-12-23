export {
  ConstructAttackSchema,
  ConstructTemplateSchema,
  ConstructTemplateListSchema,
  createConstructCatalog,
  type ConstructAttack,
  type ConstructTemplate,
  type ConstructCatalog,
} from "./constructs";

export {
  DEFAULT_MAX_SOUL_BREATH,
  DEFAULT_MAX_BOUND_CONSTRUCTS,
  createBindingState,
  getReservedSoulBreath,
  getEffectiveMaxSoulBreath,
  calculateBindingCost,
  bindConstruct,
  unbindConstruct,
  unbindAll,
  killConstruct,
  spendSoulBreath,
  drainSoulBreath,
  restoreSoulBreath,
  setMaxSoulBreath,
  type BoundConstruct,
  type BindingState,
  type CreateBindingStateOptions,
  type BindOptions,
  type BindingErrorCode,
  type BindingError,
  type BindingResult,
} from "./binding";

export {
  nextRandom,
  nextInt,
  type RandomSample,
  type RandomIntSample,
} from "./rng";

export {
  parseDice,
  rollDice,
  type DiceSpec,
  type DiceError,
  type DiceResult,
} from "./dice";

export {
  positionsEqual,
  isInBounds,
  isWalkable,
  manhattanDistance,
  createGridMap,
  hasLineOfSight,
  findShortestPath,
  type Position,
  type TileType,
  type GridMap,
} from "./grid";

export {
  DEFAULT_MOVE_AP_COST,
  DEFAULT_ATTACK_AP_COST,
  DEFAULT_BASE_HIT_CHANCE,
  DEFAULT_MIN_HIT_CHANCE,
  DEFAULT_MAX_HIT_CHANCE,
  DEFAULT_CRIT_CHANCE,
  DEFAULT_CRIT_MULTIPLIER,
  createCombatantFromConstruct,
  createCombatState,
  getCombatOutcome,
  moveUnit,
  endTurn,
  attackUnit,
  attackArea,
  type Faction,
  type CombatOutcome,
  type AttackProfile,
  type Combatant,
  type CombatState,
  type CreateCombatStateOptions,
  type CreateCombatantFromConstructOptions,
  type CombatErrorCode,
  type CombatError,
  type CombatResult,
  type AttackHitResult,
} from "./combat";
