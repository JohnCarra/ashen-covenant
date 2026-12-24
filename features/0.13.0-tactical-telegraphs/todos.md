# Todos — 0.13.0-tactical-telegraphs

*Agent: Full end-to-end autonomous execution is pre-approved. Conserve quota with surgical edits. Execute all phases in order without stopping, validate after every item, check it off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: Pure Core Skill Range & LoS Helper (`src/core/`)
- [ ] Add pure `getSkillRangeTiles(session, casterId, skillId)` in `src/core/skills.ts` (exported from `src/core/index.ts`) returning all tiles within skill range with exact `hasLineOfSight` and `isValidTarget` flags matching actual cast validation
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Range Grids, Stacked Tall Walls & Occlusion Fade (`src/render/`, `src/ui/`, `src/main.ts`)
- [ ] Update `src/render/canvasRenderer.ts` to: (a) draw floor underlay beneath wall tiles in the offscreen floor cache so no black void gaps appear, (b) stack wall sprites vertically (2 tiers) to match actor height cleanly, (c) automatically fade walls to `globalAlpha = 0.35` whenever any living visible actor stands behind them, and (d) render the full crimson (offensive) / emerald (support) isometric range grid with muted LoS-blocked tiles when a skill is armed or hovered
  - Validation: `npx tsc --noEmit`
- [ ] Wire hotbar `1`–`4` `mouseenter`/`mouseleave` range preview state, plain-English target damage preview pill, and compact enemy hover inspect pill in `src/ui/hud.ts`, `src/styles.css`, and `src/main.ts` (zero `innerHTML`, zero raw dice notation)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Push
- [ ] Add unit tests in `tests/tacticalTelegraphs.test.ts` covering `getSkillRangeTiles` (melee range 1, ranged range 5, wall/pillar LoS blocking, offensive vs support `isValidTarget` flags) and wall occlusion check helper (if extracted as a pure helper)
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.13.0-tactical-telegraphs`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit