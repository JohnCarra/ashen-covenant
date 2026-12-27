# 0.31.2-dark-fantasy-atmosphere-and-render-fixes — Task Checklist

## Phase 1: Z-Order Fix, Offscreen Multiplicative Lightmap & Darker Dungeon Readability (Commit 1)
- [x] Split `tacticalFloorLayer` (movement diamonds, tile highlights, telegraphs, isometric selection ring) directly above `groundLayer` and BELOW `ySortedEntitiesLayer`, keeping `worldOverlayLayer` (HP bars, damage popups, world labels) ABOVE `lightingLayer`, with full VRAM teardown on zone transitions.
- [x] Implement an offscreen half-resolution `RenderTexture` (`scaleMode: 'linear'`) multiplicative lightmap rendered via `app.renderer.render({ container, target, clear: true, clearColor })` and composited over the world layers with `blendMode = 'multiply'`, plus a restrained low-alpha `'add'` bloom pass for flame cores/sparks.
- [x] Handle window resize, zone transitions, and renderer disposal cleanly so the offscreen lightmap `RenderTexture` never leaks VRAM or misaligns with camera pan/zoom.
- [x] Retune `data/lighting.json` across all zones to deeper, darker cool-slate / smoky-ash ambient shadow values so unlit corridors feel genuinely moody while lit braziers and player lantern carve warm, readable pockets of light.
- [x] Darken water tiles toward murky deep slate-teal with a stronger recessed dark shoreline border and faint flickering firelight water glints; subtly darken wall cutaway tops and deepen wall/pillar base AO so room geometry reads crisply.
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: Single-Pass Grimdark Shader, Living Atmosphere, HUD Fix, Tests, Docs & PR (Commit 2)
- [x] Build a single-pass GLSL ES 3.0 dark-fantasy color-grading `Filter` (`Filter.from` / `GlProgram.from`, premultiplied-alpha safe, `filterArea = app.screen`, `resolution: 'inherit'`) applying subtle shadow crush, S-curve contrast, and cold-shadow / warm-highlight split-toning unified with Corruption-tier grading (bypassed cleanly on `Effects: Reduced` or non-WebGL Canvas fallback).
- [x] Upgrade brazier/torch lights to organic multi-frequency flicker, add rising ember sparks above active braziers, and add subtle low-opacity drifting mist/ash haze in shadowed zones (respecting `Effects: Reduced` and VRAM pooling).
- [x] Add crisp dark translucent pill backgrounds behind floating world labels (e.g., exit signs) so text stays legible against both dark shadows and warm firelight.
- [x] Inspect `src/ui/` and fix the left-edge bleed/clipping artifact beside the `PARTY` panel's active character portrait card.
- [x] Add/update unit tests covering `tacticalFloorLayer` ordering, lightmap `RenderTexture` resize/disposal cleanup, `data/lighting.json` invariants, and shader/reduced-effects fallback, plus verify Playwright E2E passes with zero console errors.
- [x] Bump `package.json` to `0.31.2`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`.
- [x] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass, check off `todos.md`, commit Phase 2, push, and open PR.
