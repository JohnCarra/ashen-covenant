# 0.33.0-animations-facing-and-combat-feel — Task Checklist

## Phase 1: Batch 2D Idle Strip Baker & Animation Registry Population (Commit 1)
- [x] Create `scripts/bake_2d_anims.py` (Python 3 + Pillow) to scan sliced actor PNGs under `public/assets/` and deterministically bake 4-frame horizontal idle PNG strips into `public/assets/sprites/anim/`.
- [x] Implement pixel-locked upper-torso breathing (shifting upper ~65% down 1px on exhale while keeping bottom foot rows pinned to prevent wobble), gentle vertical hover bob for floating constructs (`lantern_wisp`, `cinder_weaver`), and auto-detected emissive glow pulse/shimmer on bright fire/cyan/arcane pixels.
- [x] Run `scripts/bake_2d_anims.py` and populate `data/animations.json` for playable classes (including directional idle variants), constructs, enemies, bosses, and town NPCs, preserving crisp `nearest` scaling and staggered start-frame offsets in `src/render/animationPipeline.ts`.
- [x] Add an npm script (`npm run bake:anims`) in `package.json` and verify `scripts/check-hygiene.mjs` confirms every strip referenced in `data/animations.json` exists on disk.
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: 4-Way Facing, Smooth Walk, Hit-Stop Combat Feel, Tests, Docs & PR (Commit 2)
- [ ] Wire 4-way isometric facing (`front_left`, `front_right`, `back_left`, mirrored `back_right`) for `artificer`, `iron_warden`, and `ash_hexer` plus clean left/right facing flip for enemies, constructs, and strolling town NPCs based on movement and combat target direction.
- [ ] Implement smooth tile-to-tile path-walk interpolation driven strictly by `ticker.deltaMS / 1000` (with rhythmic step-hop, subtle forward lean, pooled footstep dust puffs, and step-synced `.ogg` footstep playback).
- [ ] Upgrade `src/render/combatAnimations.ts` to 4-phase combat choreography: windup pullback → `_attack`/`_cast` pose swap + GPU additive (`blendMode = "add"`, `eventMode = "none"`) directional slash-arc or spell smear → 45–60ms hit-stop freeze on solid melee/crit impact + white hit-flash + directional knockback nudge + impact-synced SFX → clean recovery (respecting `Effects: Reduced`).
- [ ] Replace plain fade-out deaths with an ash-dissolve stagger + pooled rising ember/ash pixel dispersion effect (with full VRAM cleanup on zone transitions and `Effects: Reduced` fallback).
- [ ] Add/expand unit tests (`tests/animationPipeline.test.ts` and `tests/combatFeel.test.ts`) verifying 4-way facing resolution, `deltaMS`-based walk interpolation math, hit-stop timer clamping, `data/animations.json` coverage, and clean teardown.
- [ ] Bump `package.json` to `0.33.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`.
- [ ] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly, check off `todos.md`, commit Phase 2, push, and open PR.
