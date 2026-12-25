# Todos — 0.25.0-living-towns-and-pacing

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every item (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Do NOT merge to `main`.*

## Phase 1: Pure Core Town AI, NPC Role Schema, Outdoor Auto-Reveal & Endgame Pacing Fix (`src/core/`)
- [x] Extend `src/core/zoneSchema.ts` with optional NPC `role`, `spriteId`, `townRoutine` (`waypoints`, `pauseTurns`), `wanderRadius`, and `barks` (100% backward compatible); implement pure `src/core/townAI.ts` (Peace-mode waypoint/wander stepping, door/obstacle avoidance, talk-pause, hostility override, and deterministic ambient bark events); wire outdoor auto-reveal for friendly `isTown` daylight/twilight zones (keeping closed interior rooms hidden until entered) in `src/core/towns.ts` / `session.ts` / `index.ts`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`
- [x] Fix premature endgame triggers in `src/core/endings.ts` & `src/core/quests.ts` so Chapter 2 transitions cleanly into Chapter 3 (`ashfall_outpost` + Outlands) and the ending triggers only on explicit final resolution, plus add pure `continueAfterEnding` state support with legacy-compatible Zod defaults in `src/core/persistence.ts`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Tiled Importer Upgrade, Rebuilt Multi-Building *Ashfall Outpost* & Early *Ash-Gate Camp* (`scripts/`, `maps/`, `data/`)
- [ ] Extend `scripts/import-tiled.mjs` and `maps/README.md` to parse NPC `role`, `spriteId`, `townRoutine`, `pauseTurns`, `wanderRadius`, and `barks` with Zod validation; rebuild `maps/ashfall_outpost.tmj` into a 4-building sunlit settlement (Smithy, Trading Post, Envoy Hall, Gatehouse) and author early starter hub `maps/ash_gate_camp.tmj` (connected off `foundry_courtyard`), import both via `npm run import:tiled` into `data/zones/`, and update `data/worldMap.json` and `data/zones/index.json`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 3: Sunlit Daylight Backdrop, Role-Distinct NPC Sprites, Floating Barks & "Continue Exploring" UI (`src/render/`, `src/ui/`, `src/main.ts`, `src/styles.css`)
- [ ] Replace the dark cavern void on `lighting: "daylight"` maps with a warm sunlit outdoor backdrop and brighter daylight ambient framing in `canvasRenderer.ts`; implement distinct role-based NPC visuals (`blacksmith`, `merchant`, `trainer`, `guard`, `envoy`, `townsfolk`, `elder`) with `assetLoader.ts` PNG override hooks; restrict `!`/`?` quest markers strictly to NPCs with active/ready quests; render fading ambient speech-bark bubbles on canvas and add the plain-English **"Continue Exploring"** button on the Ending modal (zero `innerHTML`, zero raw dice notation)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 4: Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Add `tests/livingTownsAndPacing.test.ts` and extend `tests/zoneIntegrity.test.ts` (validate all `townRoutine` waypoints and BFS reachability across all 10 zones) and `tests/tiledImporter.test.ts` (`role`, `spriteId`, `townRoutine`, `wanderRadius`, `barks`)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`
- [ ] Bump `package.json` to `0.25.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit, push `0.25.0-living-towns-and-pacing` to `origin`, and create/update the GitHub PR via `gh` CLI (using a temporary `--body-file` deleted afterward) with all required review sections. Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned