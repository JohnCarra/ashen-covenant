# Todos — 0.1.0-binding-system

*Agent: Complete ONE item, run validation, check it off, and STOP for review.*

## Phase 1: Data & Types
- [x] Create `src/core/constructs.ts` with Zod schemas (`ConstructAttackSchema`, `ConstructTemplateSchema`), `ConstructTemplate` / `ConstructCatalog` types, and `createConstructCatalog` validator (rejects duplicate IDs, negative/non-integer `bindingCost`; keeps `attack.damage` as a non-empty string)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports
- [x] Create `src/core/binding.ts` with constants (`DEFAULT_MAX_SOUL_BREATH = 100`, `DEFAULT_MAX_BOUND_CONSTRUCTS = 10`), JSON-serializable types (`BoundConstruct`, `BindingState`, `BindOptions`, `BindingErrorCode`, `BindingResult`), `createBindingState`, and derived selectors (`getReservedSoulBreath`, `getEffectiveMaxSoulBreath`)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports

## Phase 2: Core Simulation
- [x] Add `calculateBindingCost` and `bindConstruct` to `src/core/binding.ts` (supports optional `costDiscount` in `[0, 1]` with `Math.ceil` and no penalties, optional `maxTier` and `knownTemplateIds` gating, active cap check, duplicate templates allowed, monotonic `nextInstanceId` → `"construct_<n>"`, snapshotted `lockedCost`, immutable return)
  - Validation: `npx tsc --noEmit`; verify pure functions with no input mutation
- [x] Add `unbindConstruct`, `unbindAll`, and `killConstruct` to `src/core/binding.ts` (`unbindConstruct`/`unbindAll` refund `lockedCost` clamped to new `effectiveMaxSoulBreath`; `killConstruct` unlocks capacity without auto-restoring `currentSoulBreath`; distinct functions for future divergence)
  - Validation: `npx tsc --noEmit`; verify pure functions with no input mutation
- [x] Add `spendSoulBreath`, `drainSoulBreath`, `restoreSoulBreath`, and `setMaxSoulBreath` to `src/core/binding.ts` (`spend` rejects insufficient energy; `drain` floors at `0`; `restore` caps at `effectiveMaxSoulBreath`; `setMaxSoulBreath` clamps without auto-unbinding), and export the public API from `src/core/index.ts`
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports

## Phase 3: Unit Tests
- [x] Write `tests/constructs.test.ts` covering `data/constructs.json` loading, custom valid catalogs, duplicate template IDs, missing/invalid fields, negative/non-integer `bindingCost`, and empty `attack.damage`
  - Validation: `npm test` and `npx tsc --noEmit`
- [x] Write `tests/binding.test.ts` covering general lifecycle (bind, spend, drain, restore, unbind, unbindAll, kill, discounts, duplicate templates, snapshotted `lockedCost`, tier/known gating) and edge cases (`0` floor, lowering `maxSoulBreath` below `reserved`, active construct cap, `0`-cost construct, invalid/negative/NaN/non-integer inputs, unknown template ID, missing instance ID, empty `unbindAll`, immutability, deterministic non-reused IDs, JSON round-trip serialization)
  - Validation: `npm test` and `npx tsc --noEmit`