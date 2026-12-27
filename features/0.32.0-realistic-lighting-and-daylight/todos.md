# 0.32.0-realistic-lighting-and-daylight — Task Checklist

## Phase 1: 2D Wall-Occlusion Shadow Casting, Isometric Lights & Directional Shadows (Commit 1)
- [x] Add pure 2D occluder-segment extraction (walls, pillars, closed doors) and raycast visibility-polygon computation in `src/core/lighting.ts` (zero PixiJS/DOM imports).
- [x] Apply cached visibility-polygon `Graphics` masks to indoor/twilight light sources rendered into the multiplicative lightmap so braziers/torches never bleed through solid walls and spill realistically through open doorways (rebuilding static masks only on zone load or door state change, and dynamic masks only on tile movement).
- [x] Enforce strict PixiJS v8 mask cleanup (`container.mask = null` before destroying masks/containers/textures) on zone transitions, resize, and disposal.
- [x] Flatten floor light gradients to 2:1 isometric ellipses (`scaleY = 0.5`) matching the tile ground plane, and eliminate the olive-green player aura in lit rooms (activating a restrained warm-amber player lantern only in genuinely dark zones/corridors).
- [x] Upgrade actor ground shadows from static centered ovals to directional shadows skewed away from the nearest active light source (with smooth fallback when unlit).
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: Dedicated Daylight Rendering Mode, Tests, Docs & PR (Commit 2)
- [ ] Extend Zod schema and `data/lighting.json` with `lightingMode` (`"dungeon"` | `"twilight"` | `"daylight"`) plus optional sun/cloud/lantern parameters for 100% of existing zones (setting `"daylight"` on `ashfall_outpost`, `ashen_causeway`, and `cinderwood_ruins`).
- [ ] Bypass the multiplicative cave darkness lightmap, player lantern halo, and dungeon grimdark hue wash completely in `"daylight"` zones so sunlit towns and Outlands render crisp and natural (while keeping closed building interiors shadowed until opened).
- [ ] Render consistent angled directional sun shadows for walls, buildings, trees, pillars, and actors in `"daylight"` zones along a unified sun angle, plus a subtle (5–8% opacity) slow-drifting procedural cloud shadow overlay (bypassed cleanly on `Effects: Reduced` or Canvas fallback).
- [ ] Add `tests/lightingOcclusion.test.ts` covering wall/pillar/closed-door occlusion blocking, open-door light spill, `lightingMode` schema & 100% zone coverage, directional shadow vector math, and clean mask teardown (`mask = null` before destroy).
- [ ] Bump `package.json` to `0.32.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`.
- [ ] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly, check off `todos.md`, commit Phase 2, push, and open PR.
