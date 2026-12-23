# Todos — 0.3.0-dialogue-factions

*Agent: Complete ONE item, run validation, check it off, and STOP for review.*

## Phase 1: Data & Types
- [x] Add `data/factions.json` (all 5 factions with rivals & defaults) and `src/core/factions.ts` (Zod schema, `createFactionCatalog` validating unique IDs, no self-rivalry, valid rival refs, `MIN/MAX_REPUTATION`, `HOSTILE_ENTER/CLEAR_THRESHOLD`, `MIN/MAX_CORRUPTION`, `StandingTier`, `FactionState`, `getStandingTier`, `createFactionState`)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports
- [x] Add `data/dialogue.json` (sample `vigil_checkpoint` branching conversation) and Zod schemas + `createDialogueCatalog` in `src/core/dialogue.ts` (validates unique IDs, valid `startNodeId`, all `nextNodeId`/skillCheck refs, non-terminal dead-end rejection, and valid `factionId` refs against `FactionCatalog`)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports

## Phase 2: Core Simulation
- [x] Implement `changeReputation` (clamped `-100..100`, single-hop positive rival spillover with `applySpillover` override, hysteresis hostility entering at `<= -50` and clearing at `>= -25` unless locked), `setFactionHostile`, `changeCorruption` (`0..100`), and `setWorldFlag` in `src/core/factions.ts`
  - Validation: `npx tsc --noEmit`; verify pure/immutable transitions
- [x] Implement `getSkillCheckChance`, `getLikelihoodLabel`, `evaluateCondition`, `evaluateDialogueChoices`, and `selectDialogueChoice` (deterministic PRNG via `src/core/rng.ts`, applies effects, advances node, handles terminal nodes) in `src/core/dialogue.ts`, and re-export new modules from `src/core/index.ts`
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports

## Phase 3: Unit Tests
- [x] Write `tests/factions.test.ts` covering `data/factions.json` loading, duplicate/self-rival/unknown-rival validation, all 5 standing tiers, positive-only single-hop rival spillover, `applySpillover: false`, hostility hysteresis (`-75` → `-40` stays hostile → `-25` clears; locked stays hostile), corruption clamping, immutability, and JSON round-trip
  - Validation: `npm test` and `npx tsc --noEmit`
- [x] Write `tests/dialogue.test.ts` covering `data/dialogue.json` loading, invalid/dead-end/dangling node & unknown faction validation, flat AND conditions (`flag`, `skill`, `reputation`, `standing`, `corruption`, `hostile`), locked vs `hideWhenLocked` choices, Witcher-style `skillCheck` chance math/likelihood labels/deterministic success & failure branches, effect application, terminal node handling, immutability, and JSON round-trip
  - Validation: `npm test` and `npx tsc --noEmit`
