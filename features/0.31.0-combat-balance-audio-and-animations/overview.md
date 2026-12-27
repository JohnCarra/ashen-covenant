# Feature 0.31.0: Combat AP Balance, File-Backed Audio & Data-Driven Animation Pipeline

## Goal
Resolve melee-vs-ranged AP imbalance ("the Melee Tax"), replace procedural-only Web Audio with a file-backed CC0 audio engine (`data/audio.json`), and add a data-driven PixiJS v8 frame-animation pipeline (`data/animations.json`) with seamless static-sprite fallback.

## Architectural Guardrails (Non-Negotiable)
- **Headless Core:** `src/core/` must remain 100% decoupled with zero `pixi.js`, Web Audio, DOM, or browser imports.
- **UI Safety:** `src/ui/` must remain free of `innerHTML` and raw dice notation.
- **Data Discipline:** Do NOT read `data/zones.json` in full. Keep all new registries in dedicated, Zod-validated files (`data/audio.json`, `data/animations.json`).
- **Asset & License Hygiene:** Keep `raw_assets/` (and `assets_raw/`) untracked. Cherry-pick ONLY the specific CC0 audio clips referenced by `data/audio.json` into `public/assets/audio/` (~35–55 files max). If `ffmpeg` is available on PATH, transcode any selected `.wav` clips to mono `.ogg` (`-ac 1 -ar 44100 -c:a libvorbis -q:a 5`). Document CC0 sources in `CREDITS.md` and `public/assets/audio/LICENSES.txt`.
- **PixiJS v8 Animation Timing:** Convert clip FPS to PixiJS `AnimatedSprite.animationSpeed` via `fps / 60` (normalized to 60 FPS ticker delta) and preserve global `nearest` pixel scaling and explicit VRAM teardown on zone transitions.
- **Originality:** All code comments, lore, docs, CHANGELOG, README, GDD, and PR text must be 100% original to Ashen Covenant with ZERO mentions of any third-party games, franchises, or studios.

## Phased Delivery Plan
1. **Phase 1 — Combat AP Economy & Melee Balance (`src/core/`):** Fix melee-vs-ranged AP disparity (Warden basic strike AP/damage, melee gap-closer/stride utility, near-miss glancing blow or melee accuracy advantage, and ranged multi-throw/poison burst tuning) and lock it with automated 3-turn headless combat-balance simulation tests in Vitest.
2. **Phase 2 — File-Backed CC0 Audio Engine (`data/audio.json`, `src/audio/`, `src/ui/`):** Build Zod-validated `data/audio.json` mapping semantic SFX cues and per-zone looping ambience beds to curated CC0 `.ogg` assets staged in `raw_assets/audio/` (and `assets_raw/audio/` if present). Add variant selection, subtle ±5% pitch/gain jitter, smooth ambience crossfade on zone transitions, graceful procedural fallback for unmapped cues, DOM-only Master/SFX/Ambience volume sliders in `src/ui/`, and a `scripts/check-hygiene.mjs` guard verifying all referenced audio paths exist on disk.
3. **Phase 3 — Data-Driven Animation Pipeline (`data/animations.json`, `src/render/`), Tests, Docs & PR:** Build Zod-validated `data/animations.json` supporting spritesheet paths, frame geometry, FPS (`animationSpeed = fps / 60`), and named clips (`idle`, `walk`, `attack`, `cast`, `hit`, `death`) wired into PixiJS v8 `AnimatedSprite` with automatic fallback to existing static sprites + procedural lunge/bob for entities without strip entries. Add unit/integration tests, sync docs, pass all gates, and open the PR.
