# 0.31.1-visual-and-hud-polish — Task Checklist

## Phase 1: PixiJS v8 Crispness, Lighting Contrast & 2.5D Depth (Commit 1)
- [x] Configure PixiJS v8 HiDPI crispness (`resolution: Math.min(window.devicePixelRatio || 1, 2)`, `autoDensity: true`, `antialias: false`, `roundPixels: true`, `Filter.defaultOptions.resolution = 'inherit'`, pre-load `TextureStyle.defaultOptions.scaleMode = 'nearest'`, CSS `image-rendering: pixelated`).
- [x] Integer-round camera container coordinates (`Math.round`) and snap zoom stops to clean ratios (`100%`, `150%`, `200%`) so diagonal isometric edges stay sharp.
- [x] Tune `data/lighting.json` and `src/render/` lighting composition: deeper cool-slate shadow tints, lower-alpha warm amber brazier/torch falloff that preserves floor stone texture without bleaching, no-op Corruption `ColorMatrixFilter` at low/`unblemished` Corruption, and lighter ambient overlay under `Effects: Reduced`.
- [x] Enforce `worldOverlayLayer` above `lightingLayer` so tactical grids, selection rings, HP bars, and floating popups stay crisp.
- [x] Add zero-asset 2.5D depth: grounded elliptical contact shadows under characters/constructs/props, flattened isometric ellipse selection rings (`scaleY ≈ 0.5`), animated water shimmer/displacement + dark inner border lip, deterministic per-tile tint jitter (±3–5%) + subtle wall/pillar base AO, and a soft radial screen-edge vignette (all respecting `Effects: Reduced` and clean VRAM teardown).
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: HUD Viewport Polish, Tests, Docs & PR (Commit 2)
- [ ] Make the Combat Log compact/collapsible when idle and consolidate secondary utility buttons (`Save`, `Load`, `New`, `SFX`, `Effects`) into a clean compact menu/drawer so ~15–20% more vertical dungeon area is visible while preserving hotkeys.
- [ ] Style the Combat Log scrollbar with dark-theme CSS (`scrollbar-color` and `::-webkit-scrollbar`) and fix the `PARTY` panel header clipping near `[Q/E]`.
- [ ] Add/update unit and Playwright E2E tests covering crisp zoom presets, lighting/effects reduced mode, and updated HUD controls with zero console errors.
- [ ] Bump `package.json` to `0.31.1`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`.
- [ ] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass, check off `todos.md`, commit Phase 2, push, and open PR.
