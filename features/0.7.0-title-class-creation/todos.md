# Todos — 0.7.0-title-class-creation

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order without stopping. Run validation after every item, check it off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: Core Classes, New Skills & Plain-English Formatter (`src/core/`)
- [ ] Add `data/classes.json` (Artificer, Iron-Warden, Ash-Hexer) with Zod schema in `src/core/classes.ts`, add `war_ward` and `blight_dart` to `data/skills.json`, and add a pure `formatDiceAsRange(formula, flatBonus?)` helper in `src/core/skills.ts`
  - Validation: `npx tsc --noEmit`
- [ ] Extend `src/core/session.ts` (and `src/core/combat.ts` if needed for `warded` / flat armor reduction) to initialize a session from `CharacterCreationConfig` (class preset, name, 3 attribute points, 4 chosen starting skills, class-specific combat SB regen, bonus spell damage, natural armor, and Persuasion/Lore bonus) with full backward-compatible save/load
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Title Screen, Creation Flow & HUD Readability Polish (`src/ui/`, `src/main.ts`)
- [ ] Add Title Screen (`New Game`, `Continue`), Class & Skill Creation screen (class cards, 3-point allocator, 4-of-6 skill picker with plain-English `min–max Dmg` previews), and skippable Intro Scroll in `src/ui/titleFlow.ts` (or `src/ui/hud.ts`), `src/styles.css`, and `src/main.ts`; zero `innerHTML`
  - Validation: `npx tsc --noEmit`
- [ ] Overhaul HUD readability in `src/ui/hud.ts` and `src/styles.css`: use `formatDiceAsRange` everywhere (no raw `1d6+2`), replace `rng 1`/`rng 5`/`SB`/`1/10` with `Melee`/`Range 5`/`Locks X Breath`/`X / 10 Bound`, show locked vs available Breath clearly on the Roster card + bar, add selected-unit label above the `1`–`4` hotbar, and reposition the Shape Construct popover so it never overlaps the Chronicle or hotbar
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & PR Prep
- [ ] Add unit tests in `tests/classes.test.ts` covering: Zod class catalog validation, Artificer/Iron-Warden/Ash-Hexer stat presets (including 150 SB for Artificer), 3-point allocation bounds, custom 4-skill selection, `war_ward` armor reduction & expiration, `blight_dart` damage, `formatDiceAsRange` edge cases, and save/load persistence of class & custom stats
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.7.0-title-class-creation`, push to `origin`, and print PR title, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit