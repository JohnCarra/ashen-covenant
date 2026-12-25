# Todos — 0.24.0-persistent-constructs-and-leadership

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every item (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Do NOT merge to `main`.*

## Phase 1: Pure Core Persistent Constructs, Leveling, Re-absorb & Late-Game Tiers (`src/core/`)
- [ ] Extend construct state (`level`, `xp`, `xpToNextLevel`, scaled stats) in `src/core/binding.ts`, add 2 late-game construct archetypes, implement pure `dismissConstruct` (Soul-Breath refund), wire combat XP sharing + construct level-up, cross-zone construct carry-over with BFS nearest-walkable arrival placement in `src/core/travel.ts`, friendly town construct auto-heal in `src/core/towns.ts`, and backward-compatible Zod persistence in `src/core/persistence.ts` (keeping `src/core/` 100% pure headless TypeScript)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Pure Core Leadership Skill, Trainer Integration & Chapters 1–3 Dialogue Checks (`src/core/`, `data/`, `maps/`)
- [ ] Add player `Leadership` rating (base + scaling + trained ranks) with legacy save defaults, add Leadership training to `maps/ashfall_outpost.tmj` and `data/zones/ashfall_outpost.json`, support `Leadership` skill checks in the dialogue evaluator, and add 4–6 meaningful `[Leadership X]` dialogue branches across Chapters 1–3 in `data/dialogues.json`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 3: Roster UI, Leadership HUD/Dialogue Tags, VFX & Procedural SFX (`src/ui/`, `src/render/`, `src/main.ts`, `src/styles.css`)
- [ ] Upgrade the construct roster UI with Level/XP display and a plain-English **Re-absorb** button, render the 2 new construct archetypes + construct level-up/re-absorb visual feedback, display `Leadership` on the Character sheet & Skill Trainer modal, style plain-English `[Leadership X]` dialogue choices (zero `innerHTML`, zero raw dice notation), and add procedural Web Audio SFX (`construct_level_up`, `construct_dismiss`, `leadership_success`)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 4: Unit Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [ ] Add `tests/constructsAndLeadership.test.ts` covering cross-zone construct persistence/BFS spawn placement, XP/leveling, town auto-heal, `dismissConstruct` refund & edge cases, new construct tiers, Leadership calculation/training/dialogue gating, and legacy save migration; verify all existing suites (including `zoneIntegrity.test.ts` and `tiledImporter.test.ts`) pass
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`
- [ ] Bump `package.json` to `0.24.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit, push `0.24.0-persistent-constructs-and-leadership` to `origin`, and create/update the GitHub PR via `gh` CLI (using a temporary `--body-file` deleted afterward) with all required review sections. Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned