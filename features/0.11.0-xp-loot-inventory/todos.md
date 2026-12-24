# Todos — 0.11.0-xp-loot-inventory

*Agent: Full end-to-end autonomous execution is pre-approved. Conserve quota with surgical edits. Execute all phases in order without stopping, validate after every item, check it off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: Cleanup & Construct AP Rebalance
- [x] Clean up leftover temporary root scripts (e.g. `append_zones.mjs` if present), add `raw_assets/` to `.gitignore`, and remove dead/unused procedural render helpers in `src/render/` while preserving safe fallback drawing
  - Validation: `npx tsc --noEmit` and `npm test`
- [x] Update `data/constructs.json` and `src/core/session.ts` so newly shaped constructs spawn with full `maxAp`, rebalance construct AP/attack costs (`clay_hound` 9 AP / 3 AP, `lantern_wisp` 8 AP / 3 AP, `ironback_boar` 8 AP / 4 AP), and add the Level-2 unlockable `ash_golem` construct
  - Validation: `npx tsc --noEmit` and `npm test`

## Phase 2: Core XP, Leveling, Items, Equipment & Potions (`data/`, `src/core/`)
- [ ] Add `data/items.json` (weapons, armor, relics, `crimson_draught`, `aether_vial`) with Zod validation in `src/core/items.ts`, and add XP/leveling/chest/drop/equipment/potion logic (`spendAttributePoint`, `equipItem`, `unequipSlot`, `usePotion`, `openLootChest`, XP award & level-up) in `src/core/session.ts` and `src/core/index.ts` (including persistent zone chests & backward-compatible save/load)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`
- [ ] Add 1–2 loot chests to each zone in `data/zones.json` (preserving `foundry_cellar` existing coordinates/reachability) and render closed/opened chests cleanly in `src/render/canvasRenderer.ts`
  - Validation: `npx tsc --noEmit` and `npm test`

## Phase 3: Character & Gear Modal (`I`), Quick Potions & Level-Up Feedback (`src/ui/`, `src/main.ts`)
- [ ] Create the plain-English **Character & Gear (`I`)** modal (Level/XP bar, attribute point allocator, 3 equipment slots, 1-click equip list, potion use buttons) and add `Gear [I]` button (with unspent-point badge), compact quick-potion HUD buttons, `Ash Golem` lock/unlock badge in Shape menu, and `LEVEL UP!` / `+Loot` floating canvas text in `src/ui/`, `src/styles.css`, and `src/main.ts` (zero `innerHTML`, zero raw dice notation)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 4: Unit Tests & Push
- [ ] Add unit tests in `tests/progression.test.ts` covering: Zod item validation, construct full-AP spawn & new AP/attack costs, `ash_golem` Level-2 unlock gating, XP awards & multi-level-up, attribute point spending, equip/unequip stat recalculation (HP, Breath, Armor, Damage, Guile), combat/exploration potion AP & clamping, loot chest persistence across zone travel, and save/load + legacy save defaults
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.11.0-xp-loot-inventory`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit