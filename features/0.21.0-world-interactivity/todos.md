# Todos — 0.21.0-world-interactivity

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every item (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Pure Core Schema, Mechanics Skill, Interactables & Persistence (`src/core/`)
- [x] Extend `src/core/zoneSchema.ts` with optional `doors`, `levers`, and `traps` schemas (defaulting to `[]`), add the player `Mechanics` rating, create pure `src/core/interactivity.ts` (door lock/key/lever toggle, closed-door movement & LoS blocking, passive trap detection, step-trigger, and Mechanics disarm + XP), re-export from `src/core/session.ts` & `src/core/index.ts`, and persist interactable states in `src/core/persistence.ts` with legacy save defaults
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Tiled Importer Extension & Showcase Map Content (`scripts/`, `maps/`, `data/zones/`)
- [x] Extend `scripts/import-tiled.mjs` (and `maps/README.md`) to parse `doors`, `levers`, and `traps` Tiled object layers with Zod validation; upgrade `maps/smugglers_alcove.tmj` and re-generate `data/zones/smugglers_alcove.json` via `npm run import:tiled`, plus add showcase interactables to `data/zones/foundry_courtyard.json`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 3: Canvas Rendering, Click Interaction, Procedural SFX & HUD (`src/render/`, `src/ui/`, `src/main.ts`)
- [x] Render doors (closed/locked/open), levers (pulled/unpulled), and detected traps in `canvasRenderer.ts` with hover tooltips, wire click/walk-to-interact and trap step triggers in `main.ts`, add procedural SFX (`door_open`, `door_locked`, `lever_pull`, `trap_detect`, `trap_disarm`, `trap_trigger`), and display player `Mechanics` rating in the Character/Inventory sheet (zero `innerHTML`, zero raw dice notation)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 4: Unit/Integration Tests, Docs Sync & Push (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [x] Add `tests/interactivity.test.ts`, extend `tests/tiledImporter.test.ts` (door/lever/trap `.tmj` layers), and update `tests/zoneIntegrity.test.ts` (interactable bounds, ID uniqueness, lever-to-door reference validity, and unlock-aware BFS reachability)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`
- [ ] Bump `package.json` to `0.21.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, verify clean `git status`, push `0.21.0-world-interactivity` to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: All checks green on final commit