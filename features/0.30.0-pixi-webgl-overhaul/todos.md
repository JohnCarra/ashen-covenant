# 0.30.0-pixi-webgl-overhaul — Task Checklist

## Phase 1: 1:1 PixiJS v8 Parity Swap (Commit 1)
- [x] Install `pixi.js@8.24.0` and inspect `node_modules/pixi.js/skills/pixijs` for v8 API patterns.
- [x] Configure global pixel-art scaling (`TextureStyle.defaultOptions.scaleMode = 'nearest'`), `roundPixels: true`, and `preference: 'webgl'`.
- [x] Refactor `src/render/` onto PixiJS v8 containers (`groundLayer`, `ySortedEntitiesLayer`, `vfxLayer`, `lightingLayer`, `worldOverlayLayer`) maintaining 1:1 parity with existing isometric tiles, sprites, camera pan/zoom, animations, projectiles, and floating popups.
- [x] Wire explicit VRAM teardown (`destroy({ children: true })`) on zone transitions and renderer disposal.
- [x] Add hygiene rule to `scripts/check-hygiene.mjs` blocking `pixi.js` imports inside `src/core/`.
- [x] Verify headless Playwright E2E renders cleanly with zero console errors (verify SwiftShader / Canvas fallback on CI).
- [x] Pass all gates: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, Playwright E2E, and `npm run build`.

## Phase 2: Data-Driven Zone Lighting (Commit 2)
- [ ] Create Zod schema and `data/lighting.json` with ambient tint/darkness presets for all existing zones.
- [ ] Add hygiene guard in `scripts/check-hygiene.mjs` verifying every zone ID has a valid `data/lighting.json` entry.
- [ ] Implement multiplicative ambient darkness layer and radial point-light cutouts with subtle sinusoidal flicker.
- [ ] Auto-bind lights to Tiled props (torches, braziers, lanterns, Exit Gates) and live entities (player lantern, Ash Relics, Soul-Breath constructs).
- [ ] Add unit/integration tests for `data/lighting.json` validation and zone transition VRAM cleanup.
- [ ] Pass all gates and commit Phase 2.

## Phase 3: Combat Bloom, Shaders, Particles & Polish (Commit 3)
- [ ] Upgrade combat projectiles, hit flashes, summon bursts, and telegraphs to GPU additive/screen blend modes.
- [ ] Wire subtle `ColorMatrixFilter` grading driven by player Corruption tier (`unblemished` through `consumed`).
- [ ] Add pooled ambient particle emitters (ash motes, forge embers, cellar dust) and optional furnace heat shimmer.
- [ ] Add persisted `Effects: High / Reduced` setting in `src/ui/` (no `innerHTML`).
- [ ] Bump version to `0.30.0`, update docs/changelog, pass all CI gates, and open PR.
