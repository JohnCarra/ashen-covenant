# 0.35.0-outdoor-terrain-tiles — Task Checklist

## Phase 1: Slice Outdoor Terrain Tiles & 4 Transparency-Fixed Tree Sprites (Commit 1)
- [x] Update `scripts/slice_assets.py` to detect `raw_assets/outdoor_terrain.*` and slice left-to-right into `public/assets/tiles/grass.png`, `dirt_road.png`, `timber_wall.png`, and `ruined_wall.png` with white-background removal, anti-halo cleanup, and exact 2:1 diamond footprint/dimension parity with existing tiles.
- [x] Fix interior trapped-white foliage holes in `scripts/slice_assets.py` (removing enclosed low-saturation near-white pockets inside canopies/branches plus fringe cleanup) and slice `raw_assets/outdoor_trees.*` left-to-right into `public/assets/props/ash_tree.png`, `pine_tree.png`, `oak_tree.png`, and `cinder_snag.png` with calibrated bottom-center isometric anchoring.
- [x] Run `python scripts/slice_assets.py` and verify all 4 tile PNGs and 4 tree PNGs have clean alpha transparency (including zero trapped white holes inside branches) and are registered in `public/assets/manifest.json`.
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: Wire Outdoor Tiles, Diverse Biome Trees, Tests, Docs & PR (Commit 2)
- [x] Preload and bind `grass`, `dirt_road`, `timber_wall`, `ruined_wall`, `ash_tree`, `pine_tree`, `oak_tree`, and `cinder_snag` in `src/render/assetLoader.ts` / `src/render/pixiTextures.ts` / `src/render/pixiRenderer.ts` (preserving procedural fallbacks).
- [x] Calibrate floor tile placement (`grass`, `dirt_road`) for zero 1px seams and integrate `timber_wall` and `ruined_wall` with wall-base AO, daylight directional sun shadows, and 2-tier occlusion fading across `ash_gate_camp`, `ashfall_outpost`, `ashen_causeway`, and `cinderwood_ruins`.
- [x] Add deterministic `(zoneId, x, y)` biome-weighted tree variant selection in `src/render/` so existing tree props automatically display diverse `ash_tree`, `pine_tree`, `oak_tree`, and `cinder_snag` silhouettes across outdoor zones with zero `.tmj` map re-authoring.
- [x] Add/update asset-integrity and renderer tests verifying all 8 new/updated outdoor assets exist on disk, load via `manifest.json`, resolve deterministically, and that sliced tree PNGs contain zero enclosed pure-white interior pockets.
- [x] Bump `package.json` to `0.35.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md` (marking Custom Outdoor Terrain Tiles complete and updating the Roadmap heading), and `docs/GDD.md`.
- [x] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly, check off `todos.md`, commit Phase 2, push, and open PR.
