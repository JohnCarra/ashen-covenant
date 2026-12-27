# Feature 0.33.0: Automated 2D Idle Strip Baker, 4-Way Facing & Tactile Combat Feel

## Goal
Bring all existing sliced sprites to life with zero manual uploads or art drift by building a deterministic Python/Pillow 2D animation strip baker (`scripts/bake_2d_anims.py`), populating `data/animations.json` across the full cast, wiring 4-way isometric facing and smooth tile-to-tile walk interpolation, and upgrading combat choreography with directional slash/spell arcs, 50ms melee hit-stop freeze frames, frame-synced audio, and ash-dissolve deaths.

## Architectural Guardrails (Non-Negotiable)
- **Headless Core:** `src/core/` must remain 100% decoupled with zero `pixi.js`, Web Audio, DOM, or browser imports.
- **UI Safety:** `src/ui/` must remain free of `innerHTML` and raw dice notation.
- **Data Discipline:** Do NOT read `data/zones.json` in full. Keep all animation strip metadata in Zod-validated `data/animations.json`.
- **PixiJS v8 Timing & Performance Discipline:**
  - Use `ticker.deltaMS / 1000` (seconds) for all time-based movement interpolation, hit-stop timers, slash arcs, and dissolve particles so playback speed is identical on 60 Hz, 120 Hz, and 144 Hz displays; never mix normalized `deltaTime` with per-second rates.
  - Preserve `AnimatedSprite.animationSpeed = fps / 60`, staggered random/deterministic idle start frames (so rooms never breathe in unison), and `nearest` pixel scaling.
  - Set `eventMode = "none"` on pure visual VFX `Graphics`/particles and use standard GPU string `blendMode = "add"` for slash smears/sparks without leaking VRAM on zone transitions.
  - Respect `Effects: Reduced` (skipping or dialing back hit-stop freeze, screen shake, dust puffs, and ash dissolve particles) and keep Canvas fallback 100% error-free for Playwright CI.
- **Originality:** All code comments, lore, docs, CHANGELOG, README, GDD, and PR text must be 100% original to Ashen Covenant with ZERO mentions of any third-party games, franchises, or studios.

## Phased Delivery Plan
1. **Phase 1 — Automated 2D Strip Baker & Populated `data/animations.json` (`scripts/bake_2d_anims.py`, `public/assets/`, `data/animations.json`):** Build an idempotent Python 3 + Pillow script that scans all existing sliced actor sprites under `public/assets/`, generates crisp foot-anchored 4-frame idle breathing strips (1px upper-body exhale shift while keeping feet 100% pinned to bottom-center, plus gentle float bob for hovering units like Lantern Wisp and Cinder Weaver) and auto-detected emissive pixel shimmer/pulse for fiery/magical pixels (flaming blades, magma cracks, glowing runes/orbs), outputs strips into `public/assets/sprites/anim/`, and updates `data/animations.json` cleanly while passing `scripts/check-hygiene.mjs`.
2. **Phase 2 — 4-Way Isometric Facing, Smooth Path-Walk & 4-Phase Combat Choreography (`src/render/`, `src/audio/`, `tests/`, docs & PR):** Wire full 4-way isometric facing for playable classes (`front_left`, `front_right`, `back_left`, mirrored `back_right`) and clean horizontal facing flip for enemies/constructs/NPCs; add frame-rate-independent smooth tile-to-tile walk interpolation with rhythmic step-hop, subtle lean, pooled footstep dust puffs, and step-synced `.ogg` footsteps; upgrade attacks/casts to a 4-phase sequence (windup pullback → `_attack`/`_cast` pose swap + GPU additive directional slash-arc/spell-smear → 50ms hit-stop freeze + white silhouette flash + directional knockback recoil + synced crunch SFX → recovery); add rising ash-dissolve death VFX; add unit tests, sync docs, bump to `0.33.0`, pass all CI gates, and open PR.
