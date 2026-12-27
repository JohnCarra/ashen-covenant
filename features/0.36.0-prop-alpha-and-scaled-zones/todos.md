# 0.36.0-prop-alpha-and-scaled-zones — Task Checklist

## Phase 1: Global Interior-White Transparency Fix & Large-Map Occluder Culling (Commit 1)
- [x] Add a safe connected-component interior pure-white background removal pass (`min(r,g,b) >= 244`, RGB spread `<= 10`, component area `>= 3` px + 1px neutral edge defringing) in `scripts/slice_assets.py` (with a reusable clean-existing mode) that strips trapped `#FFFFFF` gaps without damaging shaded off-white pixel art (skulls, beards, awning stripes, 1–2px eye/steel glints).
- [x] Run the cleanup across ALL PNGs in `public/assets/props/`, `public/assets/sprites/` (excluding `anim/`), `public/assets/creatures/`, and `public/assets/npcs/`—explicitly verifying crossbow loops (`outlands_raider`, `guard_vigil_arbalest` + `_attack`), legs/weapon gaps (`bile_crawler`, `ash_stalker`, `clay_hound`, `ironback_boar`, `guard_iron_warden`, `town_guard`), lantern rings (`lantern_wisp`), NPC handles, and `market_stall.png` under-awning gaps are 100% transparent.
- [x] Re-run `npm run bake:anims` (`python scripts/bake_2d_anims.py`) so every idle strip in `public/assets/sprites/anim/` is regenerated from the cleaned PNGs.
- [x] Add light-radius bounding-box filtering to 2D occluder extraction/raycasting in `src/core/lighting.ts` so `36x36`–`40x40` zones skip distant walls and stay fast.
- [x] Add Vitest checks confirming zero trapped flat pure-white background pockets (`>= 3` connected pixels) remain across `public/assets/{props,sprites,creatures,npcs}/` while key shaded-white sprites (`market_stall.png`, `ash_hexer` sprites) retain their intact art, plus tests for occluder bounding-box culling.
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: Scale Up Frontier Towns with Explorable Outskirts (Commit 2)
- [ ] Expand `maps/ash_gate_camp.tmj` from `14x14` to `30x30` (palisaded camp core + explorable wooded perimeter, approach road, side clearing/ruin, and calibrated NPC wander zones) and compile into `data/zones/ash_gate_camp.json` via `npm run import:tiled`.
- [ ] Expand `maps/ashfall_outpost.tmj` from `20x20` to `40x40` (open central cobblestone plaza, 4 standalone separated buildings with walkable alleys around them, outer palisades/gates, and explorable sunlit outskirts leading to South Arch, North Road, and East Trail while keeping closed interiors hidden until opened) and compile into `data/zones/ashfall_outpost.json` via `npm run import:tiled`.
- [ ] Ensure legacy-save deserialization/load safely snaps out-of-bounds or wall-blocked legacy player/construct coordinates to a valid walkable tile near zone spawn so `tests/integration/saveMigration.test.ts` stays 100% green.
- [ ] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 2.

## Phase 3: Scale Outdoor Combat Zones with Safe Exploration Buffers, Tests, Docs & PR (Commit 3)
- [ ] Expand `data/zones/foundry_courtyard.json` from `20x20` to `36x36` with a safe entry scouting zone (>= 7 tiles clear of enemy aggroRadius), main courtyard lane + ruined flanking side route, spaced enemy pockets, and all existing pedestals, chests, traps, forge, and portals preserved.
- [ ] Expand `maps/ashen_causeway.tmj` from `20x20` to `40x40` (compiled via `npm run import:tiled`) with a safe arrival stretch, fortified checkpoint gate + flanking wooded bypass trail, spaced-out patrol pockets, and optional exploration stashes/traps.
- [ ] Add/expand tests in `tests/zoneIntegrity.test.ts` verifying scaled dimensions (`>= 30` for expanded zones), safe arrival buffers (no hostile enemy within aggroRadius of entry spawns on expanded combat zones), and full BFS reachability across every zone, plus confirm `tests/integration/campaignPaths.test.ts` and `tests/integration/saveMigration.test.ts` pass.
- [ ] Bump `package.json` to `0.36.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`.
- [ ] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly, check off `todos.md`, commit Phase 3, push, and open PR.
