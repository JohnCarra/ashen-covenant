# Todos — 0.5.0-isometric-viewport

*Agent: For this feature, full end-to-end autonomous execution is pre-approved. Complete items in order, run validation after EVERY item, commit cleanly per phase on branch `0.5.0-isometric-viewport`, check each box off (`[x]`), and finish by pushing the branch and preparing a PR into `main` for human approval. Do NOT merge to `main`.*

## Phase 1: Core Exploration, FoW & 30×30 Zone Data
- [x] Extend `src/core/session.ts` with backwards-compatible zone surfaces/props (`cobblestone`, `flagstone`, `ash`, `water`; `brazier`, `pillar`, `vial_pedestal`, `doorway`), `GameMode` (`"exploration" | "combat"`), `VISION_RADIUS = 7` tri-state Fog of War with shared construct vision, `recomputeFogOfWar`, `hasHostileInSight`, `toggleCombatMode`, `stepExplorationAlongPath` (A*/BFS pathing + construct follow with **friendly pass-through/swap in exploration mode** so constructs never block doorways), `interactWithPedestal` / `drinkVialPedestal` (`+40` Max SB, `+25` Corruption, `-15` `crowns_vigil`, marks drained), and facing directions
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`
- [x] Upgrade `data/zones.json` `foundry_cellar` to a 30×30 multi-room dungeon (holding cell, stone hall, north storeroom with glowing Forbidden Vial pedestal, guard hall/courtyard with doorway choke points, water basin, ash patches, braziers, pillars, exit gate) and verify all key landmarks are mutually reachable via walkable tiles
  - Validation: `npx tsc --noEmit` and zone catalog/connectivity validation

## Phase 2: 2:1 Isometric Renderer & Mini-Map
- [x] Create `src/render/isoProjection.ts` (2:1 iso world↔screen transforms accounting for camera pan, zoom `0.75×–2.0×`, and `devicePixelRatio`, plus exact diamond tile hit-testing) and `src/render/sprites.ts` (layered procedural medieval CRPG figures + portrait thumbnails for Artificer, Hound of Clay, Lantern Wisp, Ironback Boar, Magister Veylan, Iron Warden, Vigil Arbalest — no lettered circles)
  - Validation: `npx tsc --noEmit`
- [x] Replace `src/render/canvasRenderer.ts` with full-viewport 2:1 isometric depth-sorted renderer (strict painter's order: floors/water → tile highlights → extruded 3D stone walls/props/units sorted by `x + y` so figures in front of walls never clip behind them; animated braziers, glowing/drained Forbidden Vial pedestal, exit archway, tri-state Fog of War shading, smooth interpolated walking positions, reachable/attack/hover highlights, floating damage/status pops) and add `src/render/minimapRenderer.ts` (live FoW mini-map with white camera viewport box)
  - Validation: `npx tsc --noEmit`

## Phase 3: Floating Wrought-Iron & Parchment HUD + Main Loop
- [x] Overhaul `src/styles.css` and `src/ui/hud.ts` (remove CSS sidebar; `100vw × 100vh` canvas; HUD overlay container uses `pointer-events: none` with `pointer-events: auto` only on interactive panels; Top-Left Roster portrait cards with vertical HP & Soul-Breath bars + Unbind; Top-Right interactive Area Mini-Map; Bottom-Center compact Chronicle + RPG hotbar with Shape popover, Factions/Journal modal, Save/Load/New, End Turn, central Peace/Combat toggle; Dialogue & Forbidden Vial pedestal choice modals; zero `innerHTML`)
  - Validation: `npx tsc --noEmit`
- [x] Overhaul `src/main.ts` with `requestAnimationFrame` loop (smooth exploration path walking + construct follow, clicking NPC/pedestal auto-walks into range then interacts, camera follow, WASD/Arrow pan, Middle-Mouse drag, Mini-Map click/drag pan, mouse-wheel zoom `0.75×–2.0×`, `C` re-center, `Space` mode toggle, auto-combat snap when spotting hostile)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 4: Unit Tests & Full Verification
- [ ] Update any legacy 12×12 assertions in existing tests and add comprehensive tests in `tests/session.test.ts` and `tests/isoProjection.test.ts` covering: 30×30 zone reachability & validation, FoW shared construct vision & wall occlusion, auto-combat on spotting hostile, manual Peace/Combat toggle guard, exploration step + construct follow + doorway pass-through, Forbidden Vial pedestal drink vs leave (`+40` Max SB, `+25` Corruption, `-15` `crowns_vigil`, non-locked hostility, drained flag), iso world↔screen round-trip across zoom levels, and save/load FoW persistence
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass with zero errors or warnings

## Phase 5: Branch Cleanup & PR Preparation
- [ ] Verify clean git working tree on `0.5.0-isometric-viewport`, push branch to `origin`, and open a Pull Request into `main` (via `gh pr create` if available, or output the exact PR summary + manual playtest checklist). **STOP here — do NOT merge to `main`.**
  - Validation: `git status` clean, `npm test` and `npm run build` green on final commit

