# Todos — 0.2.0-grid-combat

*Agent: Complete ONE item, run validation, check it off, and STOP for review.*

## Phase 1: Foundation Helpers & Types
- [x] Create `src/core/rng.ts` (deterministic integer-state PRNG: `nextRandom`, `nextInt`) and `src/core/dice.ts` (`parseDice`, `rollDice` supporting `NdM`, `NdM+K`, `NdM-K`, and flat non-negative integers)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports
- [x] Create `src/core/grid.ts` (`Position`, `TileType`, `GridMap`, `createGridMap`, `isInBounds`, `isWalkable`, `manhattanDistance`, Bresenham `hasLineOfSight`, 4-directional BFS `findShortestPath`)
  - Validation: `npx tsc --noEmit`; verify pure functions with no input mutation

## Phase 2: Core Combat Simulation
- [x] Create `src/core/combat.ts` with constants (`DEFAULT_MOVE_AP_COST = 1`, `DEFAULT_ATTACK_AP_COST = 5`, `DEFAULT_BASE_HIT_CHANCE = 85`, `DEFAULT_CRIT_CHANCE = 10`, `DEFAULT_CRIT_MULTIPLIER = 1.5`), JSON-serializable types (`Faction`, `AttackProfile`, `Combatant`, `CombatState`, `CombatOutcome`, `CombatErrorCode`, `CombatResult`, `AttackHitResult`), `createCombatantFromConstruct`, `createCombatState` (average-initiative opening side, ties favor `"player"`, optional `startingSide`), and `getCombatOutcome`
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports
- [x] Implement `moveUnit` (4-dir BFS around walls & living units, doorway blocking, dead units passable, exact AP deduction) and `endTurn` (switches active side, increments round on wrap, refreshes `currentAp = maxAp` for living units on new side) in `src/core/combat.ts`
  - Validation: `npx tsc --noEmit`; verify pure/immutable transitions
- [x] Implement `attackUnit` (single-target range, wall LoS with `ignoresWalls`, allies don't block LoS, friendly-fire guard, hit/crit/armor resolution, HP floor `0`, automatic `killConstruct` on bound construct death) and `attackArea` (AoE hitting all living units including allies within Manhattan `aoeRadius`, automatic `killConstruct` on any bound construct killed in crossfire), and export new modules from `src/core/index.ts`
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports

## Phase 3: Unit Tests
- [x] Write `tests/rng.test.ts`, `tests/dice.test.ts`, and `tests/grid.test.ts` covering determinism, bounds, malformed dice strings, Manhattan distance, doorway blocking, Bresenham LoS (horizontal/vertical/diagonal/walls), and BFS shortest path (reachable, blocked, out-of-bounds)
  - Validation: `npm test` and `npx tsc --noEmit`
- [x] Write `tests/combat.test.ts` covering turn order (initiative advantage, ties favoring player, `startingSide` override, `endTurn` round & AP refresh), movement & doorway blocking, AP exhaustion (`5` AP attack ending boar turn vs leftover AP on wisp), shooting past ally meat shields, wall-blocked vs `ignoresWalls` ranged attacks, hit/miss/crit/armor mitigation (min `1` damage), single-target friendly-fire block, AoE crossfire hitting allies, automatic `killConstruct` Soul-Breath release without auto-restore, victory/defeat & `COMBAT_ENDED` guards, invalid inputs, immutability, and JSON round-trip serialization
  - Validation: `npm test` and `npx tsc --noEmit`
