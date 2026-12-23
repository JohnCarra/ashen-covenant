# 0.2.0 — Grid Combat (Turn-Based Tactics)

## Initial Vibe
Turn-based grid combat (AP, movement, melee/ranged attacks) living purely in headless `src/core/` with zero DOM, Canvas, or PixiJS imports.
Geneforge 5-style turn-based tactical combat on a 2D tile grid.
The player, their shaped constructs (from 0.1.0), and enemy units take turns spending Action Points (AP) to move, block doorways, and make melee or ranged attacks.
Keep it 100% headless in `src/core/` with zero rendering/UI yet, and wire it into the Binding System so that when a construct's HP hits 0 in combat, its reserved Soul-Breath is automatically released back to the player.

## Decisions (Folded in from questions.md)

### Grid, Movement & Doorway Blocking
- **4-directional orthogonal grid** (up/down/left/right) with **Manhattan distance** (`|x1 - x2| + |y1 - y2|`).
- **Impassable tiles & body blocking:** `"wall"` tiles and **living units** block movement — a single `ironback_boar` cleanly seals a 1-tile doorway until killed or moved. Dead units (`hp <= 0`) no longer block tiles.
- **Move AP cost:** `DEFAULT_MOVE_AP_COST = 1` AP per orthogonal tile.
- **Pathfinding:** `moveUnit` uses shortest-path 4-directional BFS across walkable, unoccupied tiles so units path cleanly around obstacles and pay the exact step count in AP.

### Action Points (AP) & Attacks
- Units track `maxAp` and `currentAp` (refreshed to `maxAp` at the start of their side's turn).
- **Fixed attack AP cost:** `DEFAULT_ATTACK_AP_COST = 5` AP (configurable per unit/attack via `apCost`). Spending all AP (e.g., `ironback_boar` 5 AP − 5 AP = 0) ends that unit's actions for the turn; leftover AP (e.g., `lantern_wisp` 7 AP − 5 AP = 2 AP) remains usable for movement.
- AP can never go negative; actions fail with `INSUFFICIENT_AP` when `currentAp < cost`.

### Turn Order (Side-Based)
- Two factions/sides: `"player"` (player + bound constructs) and `"enemy"`.
- **Advantage-based opening side:** At combat start, compare average `initiative` (falling back to `maxAp` if unspecified) across living units on each side. Ties favor `"player"` (`playerAvg >= enemyAvg`). An optional `startingSide` parameter allows explicit ambush/surprise overrides.
- `endTurn(state)` switches `activeSide`, increments `round` when wrapping back to the starting side, and refreshes `currentAp = maxAp` for all living units on the newly active side.

### Line of Sight, Friendly Fire & AoE
- **Wall LoS:** Ranged attacks check **Bresenham Line of Sight** against `"wall"` tiles by default. Attacks with `ignoresWalls: true` (e.g., transcendent magic) bypass walls.
- **Shooting past allies:** Living units do **not** block LoS, so ranged units (e.g., `lantern_wisp`) can fire past a meat-shield construct blocking a doorway.
- **Single-target friendly fire:** Blocked by default (`SAME_FACTION_TARGET`), overridable via `allowFriendlyFire: true`.
- **Area-of-Effect (`attackArea`):** Hits **every living unit** (allies and enemies alike) within Manhattan radius `aoeRadius` of the target tile, rewarding tactical positioning to avoid crossfire.

### Hit Resolution, Armor & Critical Hits
- **Deterministic seeded PRNG:** Stored as a plain integer `rngState` on `CombatState` (no `Math.random()`).
- **Hit chance:** `clamp(baseHitChance + attacker.accuracy - target.evasion, 5, 95)` (default `baseHitChance = 85`, `accuracy = 0`, `evasion = 0`). Attacks may set `guaranteedHit: true` if needed.
- **Critical hits:** On hit, roll `0..99` against `critChance` (default `10`). Crits multiply rolled dice damage by `critMultiplier` (default `1.5`, floored to integer).
- **Armor mitigation:** `Math.max(1, rawDamage - target.armor)` on any successful hit (armor defaults to `0`, minimum `1` damage prevents stalemate chips).
- **Dice parsing:** Supports `"NdM"`, `"NdM+K"`, `"NdM-K"`, and flat integers (e.g., `"1d8+2"`, `"1d6+3"`, `"2d6+4"`, `"0"`).

### Binding System Integration & Combat Outcome
- `CombatState` owns `bindingState: BindingState` (from `0.1.0`) inside the same immutable, JSON-serializable state snapshot.
- Units linked to a bound construct carry `boundInstanceId?: string`.
- When any bound construct's HP drops to `0` (single-target or AoE crossfire), combat automatically calls `killConstruct(state.bindingState, unit.boundInstanceId)` — unlocking Soul-Breath capacity **without** auto-restoring `currentSoulBreath`.
- Unit HP is floored at `0`.
- **Outcome (`"ongoing" | "victory" | "defeat"`):**
  - Player unit (`isPlayer: true`) at `0` HP → `"defeat"` (even if bound constructs remain alive).
  - All `"enemy"` units at `0` HP → `"victory"`.
  - Otherwise `"ongoing"`.
  - Actions once `outcome !== "ongoing"` return `{ ok: false, error: { code: "COMBAT_ENDED", ... } }`.

### Architecture & Module Layout
- Pure, immutable, plain JSON-serializable state in `src/core/`; zero DOM, Canvas, or PixiJS imports.
- Discriminated-union results `{ ok: true, state, ... } | { ok: false, error: { code, message } }`.
- Files:
  - `src/core/rng.ts` — pure seeded PRNG (`nextRandom`, `nextInt`)
  - `src/core/dice.ts` — dice notation parser & deterministic roller (`parseDice`, `rollDice`)
  - `src/core/grid.ts` — `Position`, `TileType`, `GridMap`, `createGridMap`, `isInBounds`, `isWalkable`, `manhattanDistance`, `hasLineOfSight`, `findShortestPath`
  - `src/core/combat.ts` — combat types, `createCombatState`, `createCombatantFromConstruct`, `getCombatOutcome`, `moveUnit`, `attackUnit`, `attackArea`, `endTurn`
  - `src/core/index.ts` — barrel exports
  - `tests/rng.test.ts`, `tests/dice.test.ts`, `tests/grid.test.ts`, `tests/combat.test.ts`
- **Deferred to later versions:** Terrain elevation/hazards, destructible walls, status effects, enemy AI decision trees, UI & PixiJS rendering.
