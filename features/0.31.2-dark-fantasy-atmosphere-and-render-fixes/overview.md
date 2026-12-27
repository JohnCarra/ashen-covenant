# Feature 0.31.2: True Multiplicative Dark-Fantasy Lighting, Atmosphere Shader & Z-Order Fixes

## Goal
Upgrade the PixiJS v8 lighting pipeline to a true offscreen `RenderTexture` multiplicative lightmap for rich dark-fantasy shadows and dynamic firelight, add a single-pass GLSL ES 3.0 dark-fantasy color-grading filter, darken water/wall-top silhouettes, add living brazier embers/mist, and fix the tactical grid Z-order and left-edge HUD bleed bugs.

## Architectural Guardrails (Non-Negotiable)
- **Headless Core:** `src/core/` must remain 100% decoupled with zero `pixi.js`, Web Audio, DOM, or browser imports.
- **UI Safety:** `src/ui/` must remain free of `innerHTML` and raw dice notation.
- **Data Discipline:** Do NOT read `data/zones.json` in full. Tune per-zone dark ambient shadow colors and light radii inside `data/lighting.json`.
- **PixiJS v8 Best Practices:**
  - Use standard GPU blend modes (`'multiply'` for lightmap compositing, `'add'` for light accumulation and flame bloom) — no `advanced-blend-modes` overhead.
  - Render the offscreen lightmap using PixiJS v8 options syntax: `app.renderer.render({ container, target: lightmapRT, clear: true, clearColor })`.
  - Keep all sprites/tiles `nearest`-filtered, while giving the offscreen lightmap `RenderTexture` `scaleMode: 'linear'` (at 0.5x screen scale) for silky gradients with sharp pixel art.
  - Construct any custom GLSL ES 3.0 filter using `Filter.from` / `GlProgram.from` (`in`/`out`, `out vec4 finalColor`, `texture(uTexture, vTextureCoord)`, premultiplied-alpha safe), set `filterArea = app.screen`, `resolution: 'inherit'`, and bypass cleanly under `Effects: Reduced` or Canvas fallback.
  - Explicitly destroy and recreate offscreen `RenderTexture`s on resize, zone transitions, and renderer disposal so zero GPU framebuffers leak.
- **Zero New Art Assets:** Achieve all upgrades strictly via PixiJS v8 lighting, shaders, particles, procedural shading, `data/lighting.json`, and CSS/DOM layout.
- **Originality:** All code comments, lore, docs, CHANGELOG, README, GDD, and PR text must be 100% original to Ashen Covenant with ZERO mentions of any third-party games, franchises, or studios.

## Phased Delivery Plan
1. **Phase 1 — Z-Order Split, Multiplicative Lightmap & Dark-Fantasy Palette (`src/render/`, `data/lighting.json`):** Split `tacticalFloorLayer` below `ySortedEntitiesLayer` (fixing see-through characters under movement grids) while keeping `worldOverlayLayer` above `lightingLayer`; replace flat darkness overlays with an offscreen half-res `RenderTexture` multiplicative lightmap (`clearColor` = deep dark ambient shadow, lights accumulated with `'add'`, composited with `'multiply'`) plus subtle low-alpha `'add'` flame bloom; tune `data/lighting.json` toward darker moody shadow tones; darken murky water tiles + shoreline rim + subtle firelight water glints; darken wall cutaway tops + deepen wall/pillar base AO.
2. **Phase 2 — Single-Pass Grimdark Grade Shader, Living Atmosphere, HUD Fixes, Tests, Docs & PR:** Add a lightweight single-pass GLSL ES 3.0 world grading filter (subtle crushed blacks, S-curve contrast, cold-shadow / warm-highlight split-toning, unified with Corruption-tier grading, disabled cleanly on `Effects: Reduced` or Canvas fallback); upgrade brazier flicker to organic multi-frequency motion with rising ember sparks and subtle shadowed floor mist; add dark translucent pill backings behind floating world labels; inspect and fix the left-edge `PARTY` card clipping/overlap bug; verify Playwright E2E + unit tests, bump to `0.31.2`, sync docs, and open PR.
