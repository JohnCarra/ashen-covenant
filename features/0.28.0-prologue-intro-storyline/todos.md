# Todos — 0.28.0-prologue-intro-storyline

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every phase (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Keep all copy, comments, docs, and PR text 100% original with zero third-party game/studio references. Do NOT merge to `main`.*

## Phase 1: Story Data, Transition Metadata & Intro Room Map (`data/story.json`, `data/transitions.json`, `maps/foundry_quarters.tmj`, `src/core/`)
- [x] Create `data/story.json` (3-slide Indentured Apprentice prologue + 3-Act headers) and `data/transitions.json` (lore blurbs for every zone including `foundry_quarters`); create `maps/foundry_quarters.tmj` using existing assets only and compile via `npm run import:tiled`; wire `foundry_quarters` as the new-game spawn with backwards-compatible save/load tracking for `seenPrologue` and `visitedZones` in headless `src/core/`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Intro Encounter & 3-Act Main Quest Spine (`data/dialogue.json`, `data/quests.json`, `src/core/`)
- [ ] Wire **Taskmaster Brann** in `foundry_quarters` (class-reactive opening lines + first 3-way faction/order choice) and the apprentice footlocker; connect the 3-Act main quest **"The Indenture & The Fractured Seal"** across `foundry_quarters`, `foundry_cellar`, `foundry_courtyard`, `ashfall_outpost`, `wardens_gate`, and `ash_gate_camp` tied into `0.27.0` faction envoys and allegiance
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`

## Phase 3: Prologue & Transition UI, Tests, Docs & Automated PR (`src/ui/`, `tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Build DOM-only Prologue screen (after character creation) and Zone/Act Transition overlay (first-visit Continue + repeat-visit quick fade) with zero `innerHTML` and zero raw dice notation; add `tests/storyAndTransitions.test.ts` (asserting 100% zone transition coverage, intro dialogue, quest stages, and legacy save safety); bump `package.json` to `0.28.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit per phase, push `0.28.0-prologue-intro-storyline`, and open the GitHub PR via `gh` CLI (deleting temp `--body-file` afterward). Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned