# Feature 0.30.0: PixiJS v8 WebGL Renderer, Dynamic Lighting & VFX Overhaul

## Goal
Migrate `src/render/` from HTML5 Canvas 2D to PixiJS v8 (`pixi.js@8.24.0`) with strict 1:1 visual parity first, then layer on data-driven zone lighting, flickering light sources, additive combat bloom, Corruption color grading, and atmospheric particles—without touching the headless `src/core/` simulation.

## Architectural Guardrails (Non-Negotiable)
- **Headless Core:** `src/core/` must remain 100% decoupled with zero `pixi.js`, DOM, or browser imports. Enforce this rule in `scripts/check-hygiene.mjs`.
- **UI Safety:** `src/ui/` must remain free of `innerHTML` and raw dice notation.
- **Data Discipline:** Do NOT read `data/zones.json` in full. Store lighting presets in a dedicated, Zod-validated `data/lighting.json`.
- **Pixel-Art Lock:** Configure global `TextureStyle.defaultOptions.scaleMode = 'nearest'` and `roundPixels: true` so isometric tiles and sprites stay crisp at every zoom level.
- **Renderer Target:** Initialize PixiJS with `preference: 'webgl'` (avoid WebGPU-only WGSL shaders) and preserve headless CI compatibility (automatic Canvas fallback or SwiftShader WebGL in Playwright).
- **VRAM Hygiene:** Explicitly destroy zone-specific containers and transient textures (`destroy({ children: true })`) on every zone transition to prevent GPU memory leaks.

## Phased Delivery Plan
1. **Phase 1 — 1:1 PixiJS v8 Renderer Parity Swap:** Replace Canvas 2D drawing in `src/render/` with a PixiJS v8 scene graph (`groundLayer`, `ySortedEntitiesLayer`, `vfxLayer`, `lightingLayer`, `worldOverlayLayer`), nearest-neighbor pixel locking, VRAM teardown, hygiene rule, and full Vitest + Playwright E2E pass.
2. **Phase 2 — Data-Driven Zone Lighting (`data/lighting.json`):** Add Zod-validated per-zone ambient darkness palettes and dynamic radial lights (flickering torches/braziers, Exit Gate beacons, player lantern, glowing Ash Relics, Soul-Breath construct auras) bound automatically to existing Tiled props/entities.
3. **Phase 3 — Shaders, Particles & Polish:** Add additive/screen combat and spell VFX, Corruption-tier `ColorMatrixFilter` mood grading, drifting ash/ember particle pools, optional furnace heat shimmer, a persisted `Effects: High / Reduced` toggle in `src/ui/`, and `0.30.0` version/doc updates.
