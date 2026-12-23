# Todos — 0.9.0-world-map-travel

*Agent: Full end-to-end autonomous execution is pre-approved. Conserve quota with surgical edits. Execute all phases in order without stopping, validate after every item, check it off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: World Map Data, 2 New Zones & Core Travel State (`data/`, `src/core/`)
- [x] Add `data/worldMap.json` and Zod-validated `src/core/worldMap.ts`, and append the 2 compact 20x20 zones (`foundry_courtyard`, `wardens_gate`) to `data/zones.json` (leaving `foundry_cellar` untouched; verify walkable reachability)
  - Validation: `npx tsc --noEmit`
- [x] Extend `src/core/session.ts` and `src/core/index.ts` with `day`, `zoneStatesById`, `getWorldMapState(session)` (node unlocked/visited/cleared status), and `travelToZone(session, targetZoneId)` (blocked in combat/locked, preserves current zone FoW/enemies/pedestals, carries player + living bound constructs, restores HP & spendable Breath, increments `day`, backward-compatible save/load)
  - Validation: `npx tsc --noEmit`; verify zero DOM/Canvas imports in `src/core/`

## Phase 2: Parchment Overworld Map UI & Exit/Hotkey Wiring (`src/ui/`, `src/main.ts`)
- [x] Create `src/ui/worldMap.ts` (stylized parchment Canvas backdrop of The Ashen Marches with roads, compass rose, clickable Crimson/Emerald wax-seal nodes, `Zone · Day N` banner, legend, node preview card, Travel & Return buttons, and Chapter 1 Victory modal; zero `innerHTML`) and add styles in `src/styles.css`
  - Validation: `npx tsc --noEmit`
- [x] Wire Exit Gate auto-open, `Map [M]` HUD button, `M` / `Esc` hotkeys (modal/combat safe), and zone-switch camera/render refresh in `src/ui/hud.ts` and `src/main.ts`
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 3: Unit Tests & Push
- [ ] Add unit tests in `tests/worldMap.test.ts` covering: Zod worldMap + new 20x20 zones reachability, travel blocked in combat or to locked zone, `day` increment + HP/Breath restore + living construct carry-over, persistent dead enemies/FoW when traveling back and forth, cleared vs uncleared status transitions, and save/load persistence
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.9.0-world-map-travel`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit