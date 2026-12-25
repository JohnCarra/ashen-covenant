# Todos — 0.29.0-relics-corruption-and-perf

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every phase (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Keep all copy, comments, docs, and PR text 100% original with zero third-party game/studio references. Do NOT merge to `main`.*

## Phase 1: Cellar Exit Gate Fix & Camp Chatter/Performance Optimization (`maps/`, `src/core/`, `src/render/`, `src/ui/`)
- [x] Restore the visible, clickable Exit Gate in `foundry_cellar` (re-importing `.tmj` via `npm run import:tiled` without reading `data/zones.json` in full) and optimize camp/town NPC ambient chatter & frame performance (18–30s per-NPC bark cooldown, max 1–2 active bubbles, proximity gating, no log spam, and eliminate per-frame DOM/pathfinding churn in `ash_gate_camp` and `ashfall_outpost`)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`

## Phase 2: Unstable Ash Relics & Corruption Dialogue Reactivity (`data/relics.json`, `data/dialogue.json`, `src/core/`, `maps/`)
- [ ] Create `data/relics.json` (5–6 Unstable Ash Relics placed across zones using existing prop sprites), implement headless Corruption tiers (`unblemished`, `ashen`, `frayed`, `consumed`) and relic absorb/seal logic with legacy save compatibility, and wire `minCorruption`/`maxCorruption`/`corruptionHijack` reactivity into `src/core/dialogue.ts` and `data/dialogue.json`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 3: Relic & Modular Epilogue UI, Tests, Docs & Automated PR (`data/epilogue.json`, `src/core/epilogue.ts`, `src/ui/`, `tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Implement `data/epilogue.json`, headless `src/core/epilogue.ts`, and DOM-only Ash Relic modal + Epilogue Slide Deck (zero `innerHTML`, zero raw dice notation); add `tests/relicsCorruptionAndFixes.test.ts`; bump `package.json` to `0.29.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit per phase, push `0.29.0-relics-corruption-and-perf`, and open the GitHub PR via `gh` CLI (deleting temp `--body-file` afterward). Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned