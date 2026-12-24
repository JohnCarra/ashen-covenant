# Todos — 0.22.0-crafting-statuses-patrols

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every item (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Pure Core Crafting, Statuses (`acid`/`stun`/`snare`) & Patrol Engine (`src/core/`, `data/`)
- [x] Extend `src/core/zoneSchema.ts` with optional `forges`, enemy `aggroRadius`, and `patrolRoute`; add crafting reagents/output items in `data/items.json` and Zod-validated `data/recipes.json`; implement pure `src/core/crafting.ts` (`getAvailableRecipes`, `craftRecipe`)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`
- [x] Implement `acid` (DoT + armor debuff), `stun` (skip turn), and `snare` (root, attacks still allowed) in `src/core/combat.ts` & `src/core/skills.ts`, implement pure `src/core/patrol.ts` (Peace-mode patrol stepping + LoS `aggroRadius` combat trigger), wire into `src/core/session.ts` & `src/core/index.ts`, and verify backward-compatible persistence in `src/core/persistence.ts`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Tiled Importer Extension & Showcase Zone Content (`scripts/`, `maps/`, `data/zones/`)
- [x] Extend `scripts/import-tiled.mjs` and `maps/README.md` to parse `forges` object layers and enemy `aggroRadius` / `patrolRoute` custom properties with Zod validation; update `maps/smugglers_alcove.tmj` and re-generate `data/zones/smugglers_alcove.json` via `npm run import:tiled`; place a Forge + starter reagents in `data/zones/foundry_courtyard.json`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 3: Forge Modal UI, Status Visuals, Patrol Alerts & Procedural SFX (`src/render/`, `src/ui/`, `src/main.ts`, `src/styles.css`)
- [x] Render Forges on the isometric canvas with hover tooltips and click/walk-to-interact, build the plain-English **Forge Crafting modal** in `src/ui/hud.ts` (zero `innerHTML`, zero raw dice notation), render `acid`/`stun`/`snare` status indicators/VFX + enemy aggro alert popups, and add procedural Web Audio SFX (`forge_craft`, `status_acid`, `status_stun`, `status_snare`, `enemy_alert`)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 4: Unit/Integration Tests, Docs Sync & Push (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Add `tests/craftingStatusesPatrols.test.ts` (crafting atomicity, `acid`/`stun`/`snare` mechanics, patrol stepping, LoS aggro trigger, legacy save migration) and extend `tests/zoneIntegrity.test.ts` (forge & patrol waypoint walkability/bounds) and `tests/tiledImporter.test.ts` (forges + patrol/aggro properties)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`
- [ ] Bump `package.json` to `0.22.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, verify clean `git status`, push `0.22.0-crafting-statuses-patrols` to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: All checks green on final commit