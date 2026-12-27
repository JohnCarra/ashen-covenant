# 0.31.0-combat-balance-audio-and-animations — Task Checklist

## Phase 1: Combat AP Economy & Melee Balance (Commit 1)
- [x] Audit class starting kits, basic attack AP costs, movement AP, hit/miss formulas, and ranged poison dart burst in `src/core/` and `data/`.
- [x] Rebalance Warden/melee basic attack (damage/armor-penetration and/or AP cost) and ranged double-throw poison dart output so melee is competitively viable without invalidating ranged playstyles.
- [x] Add melee gap-closing utility (low-AP Charge/Lunge or combat-stride movement relief) and glancing-blow / melee accuracy mitigation so closing distance + swinging feels reliable.
- [x] Add headless Vitest suite (`tests/combatBalance.test.ts`) simulating 3-turn engagements from 3–4 tiles apart across classes, asserting balanced effective damage-per-turn bands and zero regressions on existing tests.
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: File-Backed CC0 Audio Engine (Commit 2)
- [x] Inventory staged CC0 audio under `raw_assets/audio/` (and `assets_raw/audio/` if present) across SFX and ambience packs.
- [x] Curate and copy ONLY referenced clips into `public/assets/audio/` (transcoding selected `.wav` files to mono `.ogg` via `ffmpeg` if available on PATH) and record CC0 license info in `public/assets/audio/LICENSES.txt` and `CREDITS.md`.
- [x] Create Zod-validated `data/audio.json` mapping semantic SFX cues (footsteps, melee swings/impacts, ranged shots, spells/poison, UI clicks, doors/loot) and per-zone looping ambience beds (resolving zone IDs via `data/transitions.json` or map filenames without reading `data/zones.json` in full).
- [x] Refactor audio playback to file-backed loading with multi-variant selection, ±5% pitch/gain jitter, smooth zone-transition ambience crossfading, user-gesture unlock handling, and clean fallback to existing procedural synth when a cue has no file.
- [x] Add DOM-only persisted Master / SFX / Ambience volume sliders (plus mute) in `src/ui/` (zero `innerHTML`).
- [x] Add `scripts/check-hygiene.mjs` guard verifying every file path in `data/audio.json` exists under `public/` and every zone ID has a valid ambience mapping.
- [x] Add `tests/audioManifest.test.ts` validating `data/audio.json` schema, file existence, and fallback behavior; pass all gates and commit Phase 2.

## Phase 3: Data-Driven Animation Pipeline, Docs & PR (Commit 3)
- [x] Create Zod-validated `data/animations.json` schema supporting spritesheet/strip paths, frame dimensions, FPS, loop flags, and named states (`idle`, `walk`, `attack`, `cast`, `hit`, `death`) with an example/starter configuration that cleanly passes validation.
- [x] Wire PixiJS v8 `AnimatedSprite` support into `src/render/` (`animationSpeed = fps / 60`, crisp `nearest` scaling, clean state transitions, and explicit VRAM cleanup on zone transitions), falling back seamlessly to static sprites + procedural lunge/bob for unconfigured entities.
- [x] Add `scripts/check-hygiene.mjs` guard verifying any spritesheet paths declared in `data/animations.json` exist on disk.
- [x] Add `tests/animationPipeline.test.ts` covering schema validation, FPS-to-animationSpeed conversion, clip state transitions, and static-sprite fallback.
- [x] Bump `package.json` to `0.31.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, `CREDITS.md`, and `docs/GDD.md`.
- [x] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass, check off `todos.md`, commit Phase 3, push, and open PR.
