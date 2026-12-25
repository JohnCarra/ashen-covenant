# Todos — 0.26.0-art-overhaul

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every item (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Do NOT merge to `main`.*

## Phase 1: Asset Loader & Canvas Renderer Integration (`src/render/`)
- [x] Preload all 22 new PNGs in `src/render/assetLoader.ts` (`npcs`: 10, `props`: 7, `creatures`: 5) and wire them into `src/render/canvasRenderer.ts` with proper isometric scale, depth sorting, and bottom-center tile anchoring matching existing character/creature proportions (keeping procedural fallbacks intact)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 2: Map & Entity Sprite Wiring (`maps/`, `data/`)
- [x] Assign all 10 distinct NPC `spriteId`s across `maps/ashfall_outpost.tmj` and `maps/ash_gate_camp.tmj`, map the 7 prop sprites (`forge`, `market_stall`, `bonfire`, `ash_tree`, `boulder`, `supply_crates`, `town_gate`) and 5 construct/enemy sprites (`obsidian_sentinel`, `cinder_weaver`, `ash_stalker`, `outlands_raider`, `bile_crawler`) in zone/entity data, and re-import updated maps via `npm run import:tiled`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`

## Phase 3: Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Add/update unit tests verifying all 22 sprite keys resolve to existing files in `public/assets/`, bump `package.json` to `0.26.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit, push `0.26.0-art-overhaul` to `origin`, and create/update the GitHub PR via `gh` CLI (deleting temp `--body-file` afterward). Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned