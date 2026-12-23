# Todos — 0.8.0-pixel-sprites-qol

*Agent: Full end-to-end autonomous execution is pre-approved. Conserve tokens with surgical edits. Execute all phases in order without stopping, validate after every item, check it off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: Core Helper & 16x16 Class-Distinct Pixel Sprites
- [x] Add pure helper `getFriendlyUnitsWithRemainingAp(session)` in `src/core/session.ts` (exported from `src/core/index.ts`) returning living player/construct units with `ap > 0`
  - Validation: `npx tsc --noEmit`; verify zero DOM imports in `src/core/`
- [x] Upgrade `src/render/sprites.ts` to cached offscreen 16x16 crisp pixel-art sprites (`imageSmoothingEnabled = false`, 1px dark outlines) with distinct class models for `artificer`, `iron_warden`, and `ash_hexer` plus all constructs/NPCs/enemies, wired into both `src/render/canvasRenderer.ts` (including bold outlined floating combat text) and Roster portraits in `src/ui/hud.ts`
  - Validation: `npx tsc --noEmit`

## Phase 2: `Q`/`E` Party Cycling & Unused-AP End-Turn Guard
- [ ] Wire `Q` (prev) and `E` (next) party cycling (modal/input-safe, alongside `Tab`), `[Q/E]` Roster hint, and the 3.5s double-tap Unused-AP End-Turn warning banner + button state + Roster AP highlight in `src/main.ts`, `src/ui/hud.ts`, and `src/styles.css` (zero `innerHTML`)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Push
- [ ] Add unit tests in `tests/session.test.ts` (or `tests/qol.test.ts`) covering `getFriendlyUnitsWithRemainingAp` (player AP, construct AP, dead constructs excluded, all-zero returns empty) and verify full suite passes
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.8.0-pixel-sprites-qol`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit