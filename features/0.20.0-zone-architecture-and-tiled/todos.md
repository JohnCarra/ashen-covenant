# Todos — 0.20.0-zone-architecture-and-tiled

*Agent: Full end-to-end autonomous execution is pre-approved. NEVER open or read `data/zones.json` directly—split it programmatically via a temporary Node script and delete the script before committing. Execute all phases in order, validate, check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Per-Zone Architecture Split & Tooling Sync (`data/zones/`, `src/`, `scripts/`)
- [x] Run a temporary Node script to split `data/zones.json` into `data/zones/<zoneId>.json` + `data/zones/index.json` (UTF-8 no-BOM), remove `data/zones.json`, delete the temporary script, and update zone loading across `src/` so Vite builds and Vitest tests work seamlessly with zero breaking API changes
  - Validation: `npx tsc --noEmit`, `npm test`, and `npm run build`
- [x] Update `scripts/check-hygiene.mjs` (scan `data/zones/*.json` for UTF-8 no-BOM) and `scripts/sync-docs.mjs` (read zone counts from `data/zones/`)
  - Validation: `npm run check:hygiene` and `npm run docs:sync`

## Phase 2: Tiled JSON Importer & Bonus Side Zone (`scripts/import-tiled.mjs`, `maps/`, `data/`)
- [x] Implement `scripts/import-tiled.mjs` (exporting pure `convertTiledMapToZone` + CLI wired to `npm run import:tiled`) supporting isometric `tilelayer` (`ground`, `walls`, `props`) and `objectgroup` (`spawns`, `npcs`, `chests`, `enemies`) layers with strict Zod validation and UTF-8 no-BOM output
  - Validation: `npx tsc --noEmit` and `npm run check:hygiene`
- [x] Create `maps/smugglers_alcove.tmj`, run `npm run import:tiled` to generate `data/zones/smugglers_alcove.json`, and wire `smugglers_alcove` into `data/worldMap.json` as an optional side zone connected to `foundry_courtyard`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 3: CI Regression & Integration Tests (`tests/`)
- [x] Add `tests/zoneIntegrity.test.ts` (Zod validation, walkable spawn, BFS reachability of every NPC/chest/exit/enemy, duplicate ID and bounds checks across all zones in `data/zones/`) and `tests/tiledImporter.test.ts` (valid `.tmj` conversion + malformed input rejection); update any hardcoded zone-count assertions in existing tests
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`

## Phase 4: Docs Sync & Push (`package.json`, `CHANGELOG.md`, `README.md`)
- [x] Bump `package.json` to `0.20.0`, run `npm run docs:sync`, prepend `0.20.0` to `CHANGELOG.md`, update `README.md` with the per-zone layout and `npm run import:tiled` workflow, check off `todos.md`, verify clean `git status` (no leftover migration script), push `0.20.0-zone-architecture-and-tiled` to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` all green on final commit