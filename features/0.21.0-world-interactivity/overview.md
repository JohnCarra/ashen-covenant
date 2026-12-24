# 0.21.0 — Interactive Dungeon Mechanics (Doors, Levers, Traps & Mechanics Skill)

## Initial Vibe
Close the biggest remaining *Geneforge 5* gameplay gap by adding interactive locked doors/gates, wall/floor levers, detectable & disarmable floor traps/mines, and a **Mechanics** skill check—wired cleanly into the pure `src/core/` engine, `scripts/import-tiled.mjs`, Zod persistence, and automated BFS reachability tests.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Pure Core Interactables & Mechanics Skill (`src/core/zoneSchema.ts`, `src/core/interactivity.ts`, `src/core/persistence.ts`)
- **Mechanics Skill:** Add a player **Mechanics** rating (base derived from class + attribute/level scaling, with clean Zod default in `persistence.ts` so pre-`0.21.0` saves migrate seamlessly). Display it in plain English on the Character/Inventory sheet (`I`).
- **Zone Schema Extension (`src/core/zoneSchema.ts`):** Add optional arrays (defaulting to `[]` for 100% backward compatibility across existing zones):
  - `doors`: `{ id, name, x, y, locked: boolean, lockDifficulty: number, linkedLeverId?: string, keyItemId?: string, isOpen: boolean }`
  - `levers`: `{ id, name, x, y, targetDoorId: string, pulled: boolean }`
  - `traps`: `{ id, name, x, y, armed: boolean, detected: boolean, disarmDifficulty: number, detectDifficulty: number, damage: number, effect?: "burn" | "poison" | "snare" | "blast" }`
- **Pure Core Logic (`src/core/interactivity.ts`, re-exported from `src/core/session.ts` & `src/core/index.ts`):**
  - **Doors:** Closed doors block movement and Line of Sight; open doors are walkable and transparent. Interacting opens unlocked doors, unlocks keyed/lockpicked doors when the player holds `keyItemId` or meets `Mechanics >= lockDifficulty`, or logs a clear hint if sealed by a lever (`linkedLeverId`).
  - **Levers:** Interacting toggles `pulled` and opens/closes the linked `targetDoorId` with a Chronicle log entry.
  - **Traps & Mines:** Moving within 2 tiles of an armed, undetected trap automatically runs a passive Mechanics detection check (`Mechanics >= detectDifficulty`) that reveals the trap and logs a warning. Stepping onto an armed trap triggers its damage + optional status effect, disarms it, and emits combat/VFX feedback. Interacting with an adjacent detected trap attempts a disarm (`Mechanics >= disarmDifficulty`), neutralizing it for bonus XP (or triggering it on a failed check if below threshold, with a clear hover warning beforehand).
- **Persistence:** Persist door (`isOpen`, `locked`), lever (`pulled`), and trap (`armed`, `detected`) states per zone in `src/core/persistence.ts` with full Zod `safeParse` validation and legacy save defaults. Keep `src/core/` 100% pure headless TypeScript.

### 2. Tiled Importer Support & Playable Showcase Content (`scripts/import-tiled.mjs`, `maps/`, `data/zones/`)
- Extend `scripts/import-tiled.mjs` (and `maps/README.md`) to parse Tiled `objectgroup` layers for `doors`, `levers`, and `traps` (reading custom properties cleanly and validating with Zod).
- Upgrade `maps/smugglers_alcove.tmj` (re-imported via `npm run import:tiled` to `data/zones/smugglers_alcove.json`) to showcase a **lever-controlled gate**, a **lockpickable side door**, and **2 disarmable traps** guarding the contraband stash, plus add 1–2 traps/levers to `data/zones/foundry_courtyard.json`.

### 3. Rendering, Audio & Plain-English HUD (`src/render/`, `src/ui/`, `src/main.ts`)
- Render closed/locked/open doors (iron gate/portcullis vs. open threshold), levers (pulled/unpulled handle), and detected traps (glowing rune/pressure-plate hazard marker) cleanly on the isometric canvas with crisp hover tooltips (plain English, e.g., `Locked Iron Gate · Mechanics 2` or `Cinder Mine · Click to Disarm (Mechanics 1)` — zero `innerHTML`, zero raw dice notation).
- Wire click-to-interact on adjacent doors, levers, and detected traps in `src/main.ts` (and auto-walk into range when clicked from afar, matching chest/NPC interaction feel).
- Add lightweight procedural Web Audio SFX (`door_open`, `door_locked`, `lever_pull`, `trap_detect`, `trap_disarm`, `trap_trigger`) and floating text/hit-flash feedback when traps fire.

### 4. Regression Tests, CI Reachability & Docs Sync (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Update `tests/zoneIntegrity.test.ts` to validate all `doors`, `levers`, and `traps` (in-bounds, unique IDs, valid `targetDoorId`/`linkedLeverId` references, and BFS reachability verifying every lever and unlockable door permits reaching behind-door chests/exits).
- Add `tests/interactivity.test.ts` covering Mechanics rating, locked/key/lever doors, LoS & movement blocking, passive trap detection, trap triggering/disarming + XP, Zod save/load + legacy save migration, and extend `tests/tiledImporter.test.ts` for `.tmj` door/lever/trap object layers.
- Bump `package.json` to `0.21.0`, run `npm run docs:sync`, prepend `0.21.0` to `CHANGELOG.md`, and sync `README.md` and `docs/GDD.md`.