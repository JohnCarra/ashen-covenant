# Todos — 0.15.0-chapter-two

*Agent: Full end-to-end autonomous execution is pre-approved. STRICT QUOTA BUDGET (~13%): NEVER read data/zones.json directly. Generate and append the 2 Chapter Two zones using a brief Node script, validate them with Zod, and delete the script afterward. Execute all phases in order, validate, check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Chapter Two Zones, Items, Quests & Linear Progression (`data/`, `src/core/`)
- [x] Inspect existing zone schema via `src/core/` types (or 1-line Node script on `zones[0]`), programmatically append `sunken_cistern` and `crucible_sanctum` (with reachable tiles, props, chests, and Arch-Warden Malakor encounter) to `data/zones.json`, and remove the temporary generator script
  - Validation: `npx tsc --noEmit` and Zod zone-load verification
- [x] Add 3 high-tier items to `data/items.json`, add `cross_the_cistern` and `shatter_the_crucible` to `data/quests.json`, and extend `src/core/worldMap.ts`, `src/core/quests.ts`, and `src/core/session.ts` with the 2 new map nodes, sequential unlock chain (`wardens_gate` → `sunken_cistern` → `crucible_sanctum`), and Arch-Warden Malakor boss drop/sprite mapping
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Sprite Scale Calibration & Campaign Victory Epilogue Modal (`src/render/`, `src/ui/`, `src/styles.css`, `src/main.ts`)
- [x] Calibrate `src/render/canvasRenderer.ts` (and portrait CSS in `src/styles.css` if needed) for the newly committed `128x104` uniform-scale humanoid sprites (`drawH ~66–68px * zoom` so the `84px` body matches stacked wall height cleanly with zero size jump across directions and clean HP bar alignment)
  - Validation: `npx tsc --noEmit`
- [x] Add the plain-English **Chapter Two Complete — Victory** modal in `src/ui/hud.ts` and `src/styles.css` (triggered once when `shatter_the_crucible` completes in `src/main.ts`, persisted via flag, with **Continue Exploring** and **Start New Run** actions; zero `innerHTML`, zero raw dice notation)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Push
- [x] Add unit tests in `tests/chapterTwo.test.ts` covering: Zod validation & walkability/reachability of `sunken_cistern` and `crucible_sanctum`, sequential unlocking (`wardens_gate` → `sunken_cistern` → `crucible_sanctum`), `cross_the_cistern` and `shatter_the_crucible` completion & rewards, Arch-Warden Malakor boss loot drop, and update any hardcoded zone/quest/manifest-dimension assertions in existing tests
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [x] Verify clean `git status` (no leftover generator script) on `0.15.0-chapter-two`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit