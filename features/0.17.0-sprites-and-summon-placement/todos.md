# Todos — 0.17.0-sprites-and-summon-placement

*Agent: Full end-to-end autonomous execution is pre-approved. STRICT QUOTA BUDGET (~13%): DO NOT read `data/zones.json`. Keep reads and diffs surgical. Execute all phases in order, validate, check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: Pure Core Summon Placement Validation (`src/core/`)
- [x] Add pure `getValidSummonTiles(session, range = 2)` (walkable, unoccupied, clear LoS) and optional `targetTile?: { x: number; y: number }` support to `shapeConstructInSession` (preserving backward-compatible auto-spawn when omitted), exported from `src/core/index.ts`
  - Validation: `npx tsc --noEmit` and `npm test`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Custom Sprites & Interactive Summon Placement UI (`src/render/`, `src/ui/`, `src/main.ts`, `src/styles.css`)
- [x] Wire `sprites/ash_golem.png` and `sprites/arch_warden_malakor.png` into `assetLoader.ts`, `sprites.ts`, `canvasRenderer.ts`, and `hud.ts` (replacing silhouette fallback and Varek reuse)
  - Validation: `npx tsc --noEmit`
- [x] Wire **Summon Placement Mode** in `main.ts`, `canvasRenderer.ts`, `hud.ts`, and `styles.css`: clicking a construct in the Shape menu arms placement, draws amber/gold valid-tile diamonds + translucent construct ghost preview on hover, spawns at the clicked tile, and cancels cleanly on right-click / `Esc` (zero `innerHTML`)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Push
- [ ] Add unit tests in `tests/summonPlacement.test.ts` covering `getValidSummonTiles` (range, occupied exclusion, wall/LoS exclusion), `shapeConstructInSession` with valid explicit `targetTile`, rejection of occupied/out-of-range/wall tiles, and backward-compatible omitted `targetTile`, plus update `tests/assets.test.ts` if it checks manifest keys/counts
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.17.0-sprites-and-summon-placement`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit