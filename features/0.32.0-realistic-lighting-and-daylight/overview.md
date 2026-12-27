# Feature 0.32.0: 2D Wall-Occluded Shadow Casting, Isometric Light Projection & True Daylight Mode

## Goal
Replace unoccluded screen-space light circles and global dungeon color washes with physically grounded 2D lighting: wall/pillar/closed-door shadow casting, 2:1 isometric floor light projection, directional actor shadows, and a dedicated sunlit `daylight` rendering mode for outdoor towns and Outlands zones.

## Architectural Guardrails (Non-Negotiable)
- **Headless Core:** `src/core/` must remain 100% decoupled with zero `pixi.js`, Web Audio, DOM, or browser imports. Put pure 2D tile-edge extraction, visibility-polygon raycasting, and directional shadow vector math in `src/core/lighting.ts` so they are 100% unit-testable.
- **UI Safety:** `src/ui/` must remain free of `innerHTML` and raw dice notation.
- **Data Discipline:** Do NOT read `data/zones.json` in full. Extend Zod-validated `data/lighting.json` with an explicit `lightingMode` (`"dungeon"` | `"twilight"` | `"daylight"`) and optional `sunVector` / `cloudShadowOpacity` / `playerLanternMode` fields across all existing zones.
- **PixiJS v8 Masking & Performance Discipline:**
  - Cache static light visibility polygons (braziers, torches, bonfires, forges) and ONLY rebuild a light's `Graphics` mask geometry on zone load or when a door opens/closes—never call `.clear()` and rebuild static mask geometry every frame.
  - Recompute dynamic actor light polygons only when the actor changes tile coordinates.
  - Always add mask `Graphics` objects to the display list, and ALWAYS detach masks (`container.mask = null`) BEFORE destroying mask objects or textures on zone transitions, resize, or renderer disposal so PixiJS never logs destroyed-mask warnings.
  - Preserve full Canvas fallback compatibility for headless Playwright CI with zero console errors.
- **Zero New Art Assets:** Achieve all shadow casting, light projection, directional shadows, and drifting cloud shadows strictly through PixiJS v8 geometry, offscreen `RenderTexture` lightmaps, procedural textures, and `data/lighting.json`.
- **Originality:** All code comments, lore, docs, CHANGELOG, README, GDD, and PR text must be 100% original to Ashen Covenant with ZERO mentions of any third-party games, franchises, or studios.

## Phased Delivery Plan
1. **Phase 1 — 2D Wall-Occlusion Visibility Polygons, 2:1 Isometric Lights & Directional Shadows (`src/core/lighting.ts`, `src/render/pixiLighting.ts`, `data/lighting.json`):** Implement pure 2D tile-segment occlusion and raycast visibility-polygon computation in `src/core/lighting.ts` (blocking light on solid walls, pillars, and closed doors while passing light cleanly through open doorways); apply cached visibility-polygon masks to lights in the multiplicative lightmap; project floor lights as 2:1 isometric ellipses (`scaleY = 0.5`) instead of flat circles; remove the muddy olive-green player halo in lit rooms (limiting player lantern glow to a subtle warm neutral torch strictly in dark zones); and skew character/construct ground shadows away from the nearest active light source.
2. **Phase 2 — Dedicated Daylight Town/Outlands Mode, Tests, Docs & PR (`data/lighting.json`, `src/render/`, `tests/`):** Add explicit `lightingMode` (`"dungeon"` | `"twilight"` | `"daylight"`) across every zone in `data/lighting.json`; completely bypass the cave multiplicative lightmap, player lantern halo, and indoor grimdark color wash in `"daylight"` zones (`ashfall_outpost`, `ashen_causeway`, `cinderwood_ruins`) so outdoor zones look crisp and naturally sunlit; render consistent angled sun shadows (walls, buildings, trees, pillars, actors) along a fixed sun vector plus subtle low-opacity (5–8%) slow-drifting cloud shadows (bypassed under `Effects: Reduced`) while keeping closed indoor building interiors properly shadowed until doors open; add unit & E2E tests, sync docs, bump to `0.32.0`, verify all CI gates, and open PR.
