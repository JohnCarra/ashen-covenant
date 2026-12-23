# Todos — 0.6.0-skills-spells-hotbar

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order without stopping. Run validation after every item, check it off `[x]`, commit per phase, and open a PR into `main` at the end. Do NOT merge to `main`.*

## Phase 1: Skill Data & Core Simulation (`src/core/`)
- [x] Add `data/skills.json` with the 4 player skills (`melee_strike`, `cinder_bolt`, `mend_construct`, `shatter_hex`) and Zod schema validation in `src/core/skills.ts`
  - Validation: `npx tsc --noEmit`
- [x] Integrate skills, `currentBreath` spending/regen (`+8`/turn in combat, full `max - locked` in exploration), cooldown ticking, `shattered` debuff (`+3` damage taken for 2 rounds), and targeting/LoS helpers (`getUnitSkills`, `canUseSkill`, `getValidSkillTargets`, `useSkill`) into `src/core/session.ts` (and save/load serialization)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Hotbar UI, Tooltips & Isometric Spell VFX
- [ ] Add the `1`–`4` Ability Hotbar and hover tooltip popup to `src/ui/hud.ts` and `src/styles.css` (shows active/armed state, cooldown badge, disabled reason when lacking AP/SB/cooldown, updates when switching between Artificer and constructs; zero `innerHTML`)
  - Validation: `npx tsc --noEmit`
- [ ] Wire skill targeting highlights (single-target + AoE hover preview), `1`–`4` / `Esc` / right-click controls, and lightweight canvas spell VFX (projectile streak, AoE pulse, heal shimmer) in `src/render/canvasRenderer.ts` and `src/main.ts`
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & PR Prep
- [ ] Add unit tests in `tests/skills.test.ts` (and/or `tests/session.test.ts`) covering: Zod schema validation, melee/ranged/LoS checks, `cinder_bolt` SB spend + combat regen + exploration full restore, `mend_construct` heal clamping, `shatter_hex` 5-tile AoE + cooldown + `shattered` `+3` damage amplification + expiration, construct slot-1 skill, insufficient AP/SB rejection, and save/load persistence
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.6.0-skills-spells-hotbar`, push to `origin`, and create a Pull Request into `main` via `gh pr create` (or output PR summary + playtest checklist). **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit