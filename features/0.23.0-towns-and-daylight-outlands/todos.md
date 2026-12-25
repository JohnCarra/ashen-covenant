# Todos — 0.23.0-towns-and-daylight-outlands

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every item (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Do NOT merge to `main`.*

## Phase 1: Pure Core Towns, Crime/Theft, Skill Trainers & Multi-Exit Graph (`src/core/`)
- [x] Extend `src/core/zoneSchema.ts` with `isTown`, `lighting`, named `spawns`, multi-`exits` (`targetZoneId`/`targetSpawnId`), owned chest flags (`isOwned`/`ownerFaction`), and NPC `trainer` metadata (100% backward compatible); implement pure `src/core/towns.ts` (town auto-rest, LoS witness theft check + town hostility + faction penalty, `trainSkill`), wire multi-exit arrival + Zone Cleared status in `travel.ts`/`worldMap.ts`/`session.ts`/`index.ts`, and persist new state with legacy save defaults in `src/core/persistence.ts`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Daylight/Town Palette, Tiled Importer & 3 Chapter 3 `.tmj` Zones (`scripts/`, `maps/`, `data/`)
- [ ] Extend `scripts/import-tiled.mjs` and `maps/README.md` with daylight/town terrain & prop GIDs, `isTown`/`lighting` properties, named `spawns`, multi-`exits`, owned chests, and trainer NPCs; author `maps/ashfall_outpost.tmj`, `maps/ashen_causeway.tmj`, and `maps/cinderwood_ruins.tmj`, import all 3 via `npm run import:tiled` into `data/zones/`, wire them into `data/worldMap.json` and `data/zones/index.json`, and add Chapter 3 enemies/reagents/recipes
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 3: Daylight Canvas Renderer, Skill Trainer Modal, Crime Feedback & SFX (`src/render/`, `src/ui/`, `src/main.ts`, `src/styles.css`)
- [ ] Render `daylight`/`twilight`/`dungeon` lighting palettes and procedural outdoor/town tiles (`grass`, `dirt_road`, `cobblestone`, `ruined_wall`, `timber_wall`, `ash_tree`, `boulder`, `market_stall`) in `canvasRenderer.ts`; add plain-English owned-chest, multi-exit, and trainer hover tooltips; build the **Skill Trainer modal** and **Town / Cleared** World Map badges in `src/ui/hud.ts` (zero `innerHTML`, zero raw dice notation); wire `town_rest`, `train_skill`, and `crime_alert` procedural Web Audio SFX
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 4: Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Add `tests/townsAndMultiExit.test.ts` and extend `tests/zoneIntegrity.test.ts` (multi-exit `targetZoneId`/`targetSpawnId` parity + BFS reachability across all 9 zones) and `tests/tiledImporter.test.ts` (daylight/town tiles, `isTown`, multi-exits, owned chests, trainers)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`
- [ ] Bump `package.json` to `0.23.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit, push `0.23.0-towns-and-daylight-outlands` to `origin`, and create/update the GitHub PR via `gh` CLI (using a temporary `--body-file` deleted afterward) with all required review sections. Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned