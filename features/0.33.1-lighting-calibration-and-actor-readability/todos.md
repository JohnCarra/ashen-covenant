# 0.33.1-lighting-calibration-and-actor-readability — Task Checklist

## Phase 1: 3-Tier Zone Lighting Calibration & Visual Glitch Fixes (Commit 1)
- [x] Extend `src/core/lighting.ts` Zod schema to support `"overcast"` alongside `"daylight"`, `"dungeon"`, and `"twilight"`, and update `data/lighting.json`: set `ash_gate_camp`, `ashfall_outpost`, `ashen_causeway`, and `cinderwood_ruins` to `"daylight"`, set `foundry_courtyard` to `"overcast"`, and keep indoor/underground zones on `"dungeon"`.
- [x] Implement `"overcast"` rendering in `src/render/` as an evenly lit open-air ash-sky (~85% ambient brightness, cool overcast tint, soft directional shadows, warm localized brazier accents) with NO pitch-black cave lightmap or dark spotlight cutouts.
- [x] Calibrate `"dungeon"` zones in `data/lighting.json` and `src/render/pixiLighting.ts`: lift explored unlit ambient shadow floor to readable cool-slate (~35–42%) and widen brazier/torch radii by ~40–50% with a gentler falloff curve so multi-brazier rooms illuminate their center cleanly while corners and spaces behind walls stay moody.
- [x] Constrain all drifting ambient particles (embers, dust, ash, shadow mist) strictly within playable map tile bounds (or localized bonfire/forge radii) so particles never spawn or drift in the outer black screen void.
- [x] Clip/contain additive fire/bonfire bloom against exterior boundary walls so bright light strips never bleed onto outer timber/stone wall tops (e.g., near Ash-Gate Camp's Foundry Trail exit).
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: Actor Readability Floor, Tests, Docs & PR (Commit 2)
- [ ] Implement a pure brightness-floor helper in `src/core/lighting.ts` and apply a >= 65–70% actor readability floor in `src/render/` for dungeon zones so heroes, constructs, NPCs, and enemies never crush into dark silhouettes between torches, while avoiding any colored floor spotlight circle beneath the player and preserving Y-sorted wall/pillar shadow occlusion and PixiJS v8 sprite batching.
- [ ] Expand `tests/lightingOcclusion.test.ts` to assert: `ash_gate_camp` is `"daylight"`, `foundry_courtyard` is `"overcast"`, indoor zones are `"dungeon"` with ambient floor >= 0.35, actor readability brightness clamps >= 0.65, and ambient particle bounds helper rejects out-of-map coordinates.
- [ ] Bump `package.json` to `0.33.1`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`.
- [ ] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly, check off `todos.md`, commit Phase 2, push, and open PR.
