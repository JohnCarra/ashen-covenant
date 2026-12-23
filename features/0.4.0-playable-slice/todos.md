# Todos — 0.4.0-playable-slice

*Agent: Complete ONE item, run validation, check it off, and STOP for review.*

## Phase 1: Data, Config & Headless Session
- [x] Add `data/zones.json` (12×12 Foundry Cellar with doorway, exit tile, Veylan NPC, 2 guards) and add `foundry_veylan` branching dialogue tree to `data/dialogue.json`
  - Validation: `npx tsc --noEmit` and valid JSON schemas
- [x] Create `src/core/session.ts` (Zod zone schema, `GameSessionState`, `createGameSession`, `shapeConstructInSession`, `unbindConstructInSession`, `applyDialogueChoiceInSession`, `getReachableTiles`, `getAttackableTargets`, `runEnemyTurn`, `serializeSession`, `deserializeSession`) and export from `src/core/index.ts`
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas/PixiJS imports

## Phase 2: Canvas Renderer, UI & Vite Entry
- [x] Add `vite.config.ts` (`base: "./"` for GitHub Pages), `index.html`, and `src/styles.css` (dark iron-and-ember foundry theme with readable serif/sans HUD)
  - Validation: `npx tsc --noEmit`
- [x] Create `src/render/canvasRenderer.ts` (Canvas 2D 12×12 grid renderer with theme palette, torch glows, exit gate, labeled unit/NPC tokens, HP bars, move/attack highlights, and pointer-to-tile hit-testing)
  - Validation: `npx tsc --noEmit`
- [x] Create `src/ui/hud.ts` and `src/main.ts` (wires state snapshots, click-to-select/move/attack/talk, HP/AP/Soul-Breath HUD, Shape/Unbind controls for all 3 constructs, Faction/Corruption summary, End Turn + Enemy AI, Save/Load/New Game via `localStorage`, Combat Log, and Dialogue modal with skill-check `%` & likelihood)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Final Verification
- [x] Write `tests/session.test.ts` covering `data/zones.json` & `foundry_veylan` validation, shaping/unbinding in session, enemy AI doorway-respecting movement/attack, dialogue effects (Forbidden Vial Soul-Breath boost + hostility lock), save/load JSON round-trip & invalid save handling, and immutability
  - Validation: `npm test`, `npx tsc --noEmit`, and `npm run build`
