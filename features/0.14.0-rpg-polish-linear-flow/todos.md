# Todos — 0.14.0-rpg-polish-linear-flow

*Agent: Full end-to-end autonomous execution is pre-approved. STRICT QUOTA BUDGET (~15%): DO NOT read data/zones.json or unrelated files. Keep reads and diffs minimal and surgical. Execute all phases in order, validate, check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Linear Zone Unlocking & 2 Tutorial Quests (`data/quests.json`, `src/core/`)
- [x] Add `first_shaping` and `arm_yourself` tutorial quests to `data/quests.json` and support their completion checks in `src/core/quests.ts` / `src/core/session.ts`
  - Validation: `npx tsc --noEmit`
- [x] Add pure `getUnlockedZoneIds(session)` and enforce sequential unlocking (`foundry_cellar` → `foundry_courtyard` → `wardens_gate`, with legacy visited-zone compatibility) in `travelToZone` in `src/core/session.ts` (exported from `src/core/index.ts`)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Paper-Doll Inventory & Dialogue Portraits (`src/ui/`, `src/styles.css`, `src/main.ts`)
- [x] Upgrade `src/ui/inventoryModal.ts` and `src/styles.css` with a centered character model paper-doll stage and breakout Weapon / Armor / Relic slots with tier borders, badges, and live stat updates (zero `innerHTML`, zero raw dice notation)
  - Validation: `npx tsc --noEmit`
- [x] Upgrade the Dialogue modal in `src/ui/hud.ts` and `src/styles.css` with a back-and-forth split speaker portrait header (Player vs. NPC/Pedestal bust-cropped sprites with active-speaker highlight and choice-hover focus), and show clear lock badges/reasons on locked Overworld Map (`M`) zones in `src/ui/hud.ts` / `src/main.ts`
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Push
- [x] Add unit tests in `tests/linearProgression.test.ts` covering: initial cellar travel lock (`foundry_courtyard` & `wardens_gate` blocked), unlocking `foundry_courtyard` after clearing cellar hostiles, unlocking `wardens_gate` after clearing courtyard, legacy visited-zone unlock compatibility, and auto-completing `first_shaping` and `arm_yourself` quests
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [x] Verify clean `git status` on `0.14.0-rpg-polish-linear-flow`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit