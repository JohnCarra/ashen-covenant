# 0.26.0 — Pixel-Art Overhaul (10 Town NPCs, 7 Daylight/Town Props & 5 Constructs/Enemies)

## Initial Vibe
Replace procedural Canvas placeholders across towns, constructs, and Chapter 3 Outlands with 22 matching isometric pixel-art sprites (`public/assets/npcs/`, `public/assets/props/`, `public/assets/creatures/`), eliminating duplicate NPC appearances and flat geometric town props while keeping procedural fallbacks intact if an asset fails to load.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Preload & Render All 22 New Pixel-Art Sprites (`src/render/assetLoader.ts`, `src/render/canvasRenderer.ts`)
- **10 Town NPCs (`public/assets/npcs/*.png`, 64x96):** `blacksmith`, `merchant`, `trainer`, `guard`, `envoy`, `artisan`, `alchemist`, `guard_captain`, `townsfolk`, `townsfolk_2`.
  - Preload all 10 in `assetLoader.ts` and render them in `canvasRenderer.ts` calibrated to match the existing player/elder sprite scale and bottom-center tile anchor (keeping procedural shapes as fallback).
- **7 Town & Daylight Props (`public/assets/props/*.png`, 96x96):** `forge`, `market_stall`, `bonfire`, `ash_tree`, `boulder`, `supply_crates`, `town_gate`.
  - Wire these PNGs into `canvasRenderer.ts` so forges/anvils, market stalls, bonfires, trees, boulders, crates/barrels, and town gates render as crisp pixel-art sprites instead of flat procedural shapes, with proper depth sorting and bottom-center isometric anchoring.
- **5 Constructs & Outlands Enemies (`public/assets/creatures/*.png`, 96x96):** `obsidian_sentinel`, `cinder_weaver`, `ash_stalker`, `outlands_raider`, `bile_crawler`.
  - Wire `obsidian_sentinel` and `cinder_weaver` to the two `0.24.0` late-game construct archetypes, and wire `ash_stalker`, `outlands_raider`, and `bile_crawler` to Chapter 3 Outlands enemies (and any matching enemy templates in `data/`), calibrated to match existing boar/hound/golem visual scale.

### 2. Map & Data Variety Wiring (`maps/`, `data/`, `scripts/import-tiled.mjs`)
- Assign the 10 distinct NPC `spriteId`s (`blacksmith`, `merchant`, `trainer`, `guard`, `envoy`, `artisan`, `alchemist`, `guard_captain`, `townsfolk`, `townsfolk_2`) across `maps/ashfall_outpost.tmj` and `maps/ash_gate_camp.tmj` so no two town NPCs share the same sprite.
- Ensure town and Outlands prop/feature tiles/objects (`forge`, `market_stall`, `bonfire`, `ash_tree`, `boulder`, `supply_crates`, `town_gate`) map cleanly to the new prop sprites, and re-import modified `.tmj` maps via `npm run import:tiled`.
- Ensure `tests/zoneIntegrity.test.ts` and `tests/tiledImporter.test.ts` remain green across all zones.

### 3. Validation, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add or update asset-manifest/loader tests verifying all 22 sprite keys resolve cleanly and point to existing files in `public/assets/`.
- Bump `package.json` to `0.26.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` all pass, push, and create/update the GitHub PR via `gh` CLI (do NOT merge).