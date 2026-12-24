# Todos — 0.18.0-civil-war-factions

*Agent: Full end-to-end autonomous execution is pre-approved. NEVER read `data/zones.json` directly—use a temporary Node script to place envoy NPCs on verified walkable tiles, validate with Zod, and delete the script before committing. Execute all phases in order, validate, check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Faction Envoys, Conditional Dialogue & Competing Quests (`data/`, `src/core/`)
- [x] Inspect existing faction IDs (`src/core/factions.ts`), dialogue schema, quest schema, and trade logic; add 2–3 Faction Envoy NPCs to existing zones via a temporary Node script on `data/zones.json` (and delete the script afterward), plus conditional standing/corruption dialogue branches in `data/dialogues.json`
  - Validation: `npx tsc --noEmit` and Zod zone/dialogue load verification
- [x] Add 3–4 faction-gated / mutually exclusive quests in `data/quests.json`, 2–3 faction reward items in `data/items.json`, failed/locked quest handling in `src/core/quests.ts`, and faction-standing merchant price modifiers in `src/core/trade.ts`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Corruption-Aware Branching Endings & UI Updates (`src/core/endings.ts`, `src/ui/`, `src/styles.css`, `src/main.ts`)
- [ ] Create pure `src/core/endings.ts` (`resolveCampaignEnding(session)`) covering 4+ faction/corruption endings and export it from `src/core/index.ts`
  - Validation: `npm run check:hygiene` and `npx tsc --noEmit`
- [ ] Upgrade the Dialogue choice UI (showing faction-shift indicators), Journal modal (displaying locked/failed rival quests), Trade modal (showing faction price modifier), and Victory Epilogue modal (rendering resolved ending title + consequence slides) in `src/ui/hud.ts`, `src/styles.css`, and `src/main.ts` (zero `innerHTML`, zero raw dice notation)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 3: Auto-Docs Sync Script & Documentation Update (`scripts/`, `package.json`, `README.md`, `CHANGELOG.md`, `docs/GDD.md`)
- [ ] Add `scripts/sync-docs.mjs` (`npm run docs:sync`) updating `<!-- AUTO-STATS:START/END -->` in `README.md`, and add a `CHANGELOG.md` version-sync check to `scripts/check-hygiene.mjs`
  - Validation: `npm run docs:sync` and `npm run check:hygiene`
- [ ] Bump `package.json` to `0.18.0`, add the `0.18.0` entry to `CHANGELOG.md`, update `README.md` (pruning Civil War & Branching Endings from **Planned Next**), and sync `docs/GDD.md`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`

## Phase 4: Unit Tests & Push
- [ ] Add unit tests in `tests/civilWarAndEndings.test.ts` covering: envoy dialogue standing/corruption gating, mutually exclusive faction quest lockout, faction merchant discount/markup math, all 4+ `resolveCampaignEnding` paths (high corruption override, loyalist, rebel/liberation, independent), and legacy save compatibility; update any hardcoded quest/item count assertions in existing tests
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` (no leftover generator script) on `0.18.0-civil-war-factions`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: All checks green on final commit