# Todos — 0.12.0-audio-and-quests

*Agent: Full end-to-end autonomous execution is pre-approved. Conserve quota with surgical edits. Execute all phases in order without stopping, validate after every item, check it off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: Core Quests, Gold Economy & Merchant Trade (`data/`, `src/core/`)
- [x] Add `data/quests.json` with Zod validation in `src/core/quests.ts`, and add `value` (Gold price) to `data/items.json` / `src/core/items.ts`
  - Validation: `npx tsc --noEmit`
- [x] Extend `src/core/session.ts` and `src/core/index.ts` with `gold`, `completedQuestIds`, Gold drops from kills & chests, pure `getQuestStates(session)` / `evaluateQuests(session)` (auto-granting XP/Gold/potion rewards and triggering level-up cleanly), and pure `getMerchantStock` / `buyMerchantItem` / `sellInventoryItem` (Peace Mode only, backward-compatible save/load)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/AudioContext imports in `src/core/`

## Phase 2: Procedural Web Audio Engine (`src/audio/`)
- [x] Create `src/audio/soundEngine.ts` with lazy gesture-unlocked Web Audio synthesis (`ui_click`, `footstep`, `melee_hit`, `spell_fire`, `spell_arcane`, `heal`, `shape`, `loot`, `level_up`, `turn_end`), safe headless no-op, and `localStorage`-persisted Mute toggle
  - Validation: `npx tsc --noEmit`

## Phase 3: Shop Modal, Journal Quests & Audio Wiring (`src/ui/`, `src/main.ts`, `src/styles.css`)
- [x] Create `src/ui/shopModal.ts` (Buy & Sell tabs with plain-English stats, Gold readout, disabled states for insufficient Gold or combat mode; zero `innerHTML`), add **Trade Supplies** access from Magister Veylan's dialogue & Overworld Map (`M`), update **Journal (`J`)** with Active/Completed Quests + progress + Gold summary, add **SFX Mute** toggle and **Gold** badge to the HUD, and wire `SoundEngine` triggers + `QUEST COMPLETE!` floating text in `src/main.ts`
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 4: Unit Tests & Push
- [x] Add unit tests in `tests/questsAndTrade.test.ts` covering: Zod quest & item value validation, Gold awards from enemies & chests, `buyMerchantItem` (potions + gear, insufficient Gold rejection, combat rejection), `sellInventoryItem` (50% value, cannot sell equipped/unowned items), auto-completing all 4 quests (including XP level-up trigger and no double-reward), and save/load + legacy save defaults
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [x] Verify clean `git status` on `0.12.0-audio-and-quests`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit