# Todos — 0.27.0-factions-and-reputation

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every phase (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit per phase, push, and open/update the GitHub PR via `gh` CLI. Keep all copy, comments, docs, and PR text 100% original with zero third-party game/studio references. Do NOT merge to `main`.*

## Phase 1: Headless Faction & Reputation Core (`data/factions.json`, `src/core/`)
- [x] Create `data/factions.json` defining `iron_covenant`, `ashbound`, and `free_artificers` with philosophies, rival ripple weights, and tier metadata; implement headless `src/core/factions.ts` (standing clamping `-100..100`, tiers, rival ripples, `orderAxis`, `allegiance` lock, vendor price multiplier/refusal) and wire backwards-compatible save/load state in `src/core/`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Dialogue, Quest & Vendor/Trainer Gating (`src/core/`, `data/`, `maps/`)
- [x] Add faction/order conditions and effects to the dialogue & quest engines, wire tier-based vendor/trainer pricing and hostile refusal, and add faction envoys, reputation choices, and an allegiance-lock quest across `ashfall_outpost` and `ash_gate_camp` (re-importing any updated `.tmj` maps via `npm run import:tiled` without reading `data/zones.json` in full)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`

## Phase 3: Factions UI, Tests, Docs & Automated PR (`src/ui/`, `tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- [x] Add a DOM-only Factions tab/panel in the Journal/Character modal (no `innerHTML`, no raw dice notation) + standing-change log messages + dialogue faction tags; add comprehensive `tests/factions.test.ts`; bump `package.json` to `0.27.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, check off `todos.md`, commit, push `0.27.0-factions-and-reputation`, and open the GitHub PR via `gh` CLI (deleting temp `--body-file` afterward). Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned