# Feature 0.31.1: Visual Crispness, Lighting Depth & HUD Viewport Polish

## Goal
Fix HiDPI pixel-art softness, washed-out brazier lighting, and flat gray shadows introduced in `0.30.0`, add zero-asset 2.5D depth upgrades (contact shadows, isometric selection rings, water shimmer, subtle tile/wall AO, screen vignette), and reclaim vertical dungeon viewport space by tightening the HUD layout.

## Architectural Guardrails (Non-Negotiable)
- **Headless Core:** `src/core/` must remain 100% decoupled with zero `pixi.js`, Web Audio, DOM, or browser imports.
- **UI Safety:** `src/ui/` must remain free of `innerHTML` and raw dice notation.
- **Data Discipline:** Do NOT read `data/zones.json` in full. Keep lighting adjustments inside `data/lighting.json`.
- **Zero New Art Assets:** Achieve all visual polish strictly through PixiJS v8 renderer settings, blend modes, procedural shadows/filters, lighting data, and CSS/DOM layout.
- **E2E Stability:** If HUD button consolidation changes any DOM structure, keep existing keyboard shortcuts working and update `tests/e2e/` selectors cleanly so all Playwright smoke tests stay green.
- **Originality:** All code comments, lore, docs, CHANGELOG, README, GDD, and PR text must be 100% original to Ashen Covenant with ZERO mentions of any third-party games, franchises, or studios.

## Phased Delivery Plan
1. **Phase 1 — PixiJS v8 Crispness, Lighting Contrast & 2.5D Depth (`src/render/`, `data/lighting.json`):** Lock HiDPI resolution (`resolution: Math.min(devicePixelRatio || 1, 2)`, `autoDensity: true`, `antialias: false`, `roundPixels: true`, `Filter.defaultOptions.resolution = 'inherit'`, `TextureStyle.defaultOptions.scaleMode = 'nearest'` before texture loads, CSS `image-rendering: pixelated`), integer-round camera offsets, snap zoom presets to clean pixel ratios (`100%`, `150%`, `200%`), replace flat gray shadows with rich cool-slate darkness, eliminate additive floor bleaching around braziers/torches, bypass `ColorMatrixFilter` at `unblemished`/low Corruption, render `worldOverlayLayer` above `lightingLayer`, dial back ambient darkness when `Effects: Reduced` is active, and add contact shadows, isometric ellipse selection rings, subtle water shimmer/edge lip, deterministic per-tile tint variation + wall/pillar base AO, and a soft radial screen vignette.
2. **Phase 2 — HUD Viewport Polish, Tests, Docs & PR (`src/ui/`, `tests/`, docs):** Reclaim vertical dungeon space with a collapsible/compact idle Combat Log and a tidy system-controls menu/drawer (for Save/Load/New/Audio/Effects) while preserving hotkeys and accessible controls, style the Combat Log scrollbar with dark CSS, fix `PARTY` panel header text clipping past `[Q/E]`, add/update Vitest + Playwright tests, bump to `0.31.1`, sync docs, verify all gates, and open the PR.
