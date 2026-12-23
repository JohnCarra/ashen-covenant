# 0.4.0 — Playable Slice

## Initial Vibe
Wire our headless `src/core/` systems (0.1.0 Binding, 0.2.0 Grid Combat, 0.3.0 Dialogue & Factions) into a real, playable browser vertical slice using Vite (`index.html`, `src/render/`, `src/ui/`).
Keep visuals clean and readable (HTML5 Canvas 2D top-down tile grid with colored/labeled tokens—no complex sprite sheets needed yet).
Include one playable "Escape the Foundry" scenario:
- A 12x12 dungeon-foundry map with walls, a doorway, the player, 1 manipulative mentor NPC (Magister Veylan) or scout you can talk to, and 2 hostile guards.
- A minimal HUD showing Player HP, AP, Soul-Breath (Available / Reserved / Max), a button to Shape/Unbind a construct (e.g., Hound of Clay), an End Turn button, and a Dialogue modal for NPC conversations.
- Running `npm run dev` opens the playable game immediately, and `npm run build` compiles cleanly for GitHub Pages.

## Decisions (Folded in from questions.md)

### Long-Lived RPG Foundation & Saves
- **Zone-based data (`data/zones.json`):** The 12×12 **Foundry Cellar** is modeled as a reusable zone schema (walls, doorway, spawn points, NPCs, enemies, `exitTile`, and `theme`), ready for future multi-zone expansion.
- **Persistent browser saves:** Full `GameSessionState` is plain JSON-serializable data with `Save`, `Load`, and `New Game` wired to `localStorage` (validated safely via Zod/deserializer on load).
- **Zone clear state:** Defeating both guards **or** stepping onto the Foundry exit tile marks the zone cleared (showing a non-destructive victory banner with Save / Continue / New Game options).

### Full Geneforge-Style Unit Control & Binding Integration
- **Direct control over Player + all shaped constructs:** Click the player or any active construct to select it, preview BFS reachable tiles (`1` AP/tile) and valid attack targets (range + wall LoS), then click to move or attack.
- **All 3 constructs available:** HUD Shape bar lets the player bind `Hound of Clay` (`25`), `Lantern Wisp` (`30`), and `Ironback Boar` (`50`), placing them on the nearest free walkable tile adjacent to the player via BFS. Each active construct has an `Unbind` button that removes it from combat and refunds its `lockedCost`.
- **Automatic death release:** Bound constructs killed by guards automatically call `killConstruct` via `0.2.0` combat integration (unlocking Soul-Breath cap without auto-restoring current energy).
- **Enemy AI on End Turn:** Each living guard deterministically steps toward the nearest living player/construct via 4-dir BFS and attacks when in range and AP allows, updating the combat log.

### Magister Veylan Dialogue (Available Immediately)
- Added `foundry_veylan` branching tree in `data/dialogue.json` featuring:
  - **Persuasion skill check** (`chancePercent` + `likelihood` previewed live in the Dialogue modal) — success sets `veylan_key` flag and weakens guard resolve / boosts `silver_ledger`; failure ticks down `crowns_vigil`.
  - **Forbidden Vial corruption offer** — adds `+25` corruption, grants `+40` `maxSoulBreath` (`setMaxSoulBreath`), and locks `crowns_vigil` hostility.
  - **Faction pledge choice** — shifts `crowns_vigil` or `free_hearth` reputation (`+20`), demonstrating single-hop rival spillover live in the HUD.

### Visual Palette & Theme Architecture
- **Canvas 2D top-down grid** with crisp colored/labeled tokens, unit selection ring, HP micro-bars, reachable move highlights, valid attack target rings, hover tile reticle, exit gate glyph, and NPC talk marker.
- **Theme-driven rendering:** Zone `theme` supports `"foundry_interior"` (dark medieval iron-and-ember palette: slate walls, muted stone tiles, warm torchlight glow, teal/gold Soul-Breath bar) and reserves `"historic_daylight"` (lighter historical limestone/parchment palette) for future outdoor zones.

### Architecture & Module Layout
- **`src/core/` stays 100% pure** (zero DOM/Canvas/PixiJS imports):
  - `src/core/session.ts` — Zod `ZoneDefinitionSchema`, `GameSessionState`, `createGameSession`, `shapeConstructInSession`, `unbindConstructInSession`, `applyDialogueToSession` (wires `vial_accepted` → `+40` `maxSoulBreath`, `veylan_key` → weakens guards), `runEnemyTurn`, `getReachableTiles`, `getAttackableTargets`, `serializeSession`, `deserializeSession`
- **Data:** `data/zones.json` (12×12 Foundry Cellar), `data/dialogue.json` (+ `foundry_veylan`)
- **Renderer:** `src/render/canvasRenderer.ts` — pure Canvas 2D snapshot renderer + tile hit-testing
- **UI & Entry:** `vite.config.ts` (`base: "./"` for GitHub Pages), `index.html`, `src/styles.css`, `src/ui/hud.ts` (HUD, Shape/Unbind panel, Factions/Corruption badge, Combat Log, Save/Load/New Game, Dialogue Modal), `src/main.ts`
- **Tests:** `tests/session.test.ts` covering zone loading, shaping/unbinding, enemy AI movement/doorway blocking/attack, dialogue-to-session effects (Forbidden Vial Soul-Breath boost), save/load round-trip & corrupt save rejection, and pure immutability.
