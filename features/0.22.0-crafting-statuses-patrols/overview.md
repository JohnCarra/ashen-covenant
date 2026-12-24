# 0.22.0 — Forge Crafting, Deeper Tactical Statuses & Enemy Patrols

## Initial Vibe
Add three foundational *Geneforge 5* gameplay systems ahead of Chapter 3 map authoring: an interactive **Forge/Anvil crafting system**, deeper tactical status effects (**Acid**, **Stun**, **Snare**), and living **enemy patrol routes with Line-of-Sight aggro radii**—all wired cleanly into `src/core/`, `scripts/import-tiled.mjs`, Zod persistence, and CI integrity tests.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Forge / Anvil Crafting System (`data/recipes.json`, `data/items.json`, `src/core/crafting.ts`, `src/core/zoneSchema.ts`)
- **Zone Schema Extension:** Add optional `forges` array (defaulting to `[]` for 100% backward compatibility) to `src/core/zoneSchema.ts`: `{ id, name, x, y }`.
- **Reagents & Recipes:** Add 3–4 crafting reagents (e.g., *Cinder Core*, *Tempered Ash-Steel*, *Vial of Corrosive Bile*, *Runed Band*) and 4–5 craftable gear/consumable recipes in `data/recipes.json` (validated with Zod), combining reagents + base items or reagents + gold into upgraded weapons, armor, rings, or tactical bombs.
- **Pure Core Logic (`src/core/crafting.ts`, re-exported from `session.ts` & `index.ts`):**
  - `getAvailableRecipes(session)` returns recipe eligibility (missing ingredients, gold cost, output item details).
  - `craftRecipe(session, recipeId)` validates ingredients/gold, atomically consumes inputs, grants the crafted item, logs a Chronicle entry, and refuses invalid/duplicate/insufficient-material requests cleanly.

### 2. Deeper Tactical Status Effects (`src/core/combat.ts`, `src/core/skills.ts`, `data/skills.json`, `src/render/`)
- Expand status effects with three distinct tactical conditions (all deterministic, turn-counted, and persisted cleanly in `src/core/persistence.ts` with backward-compatible defaults):
  - **Acid (`acid`):** Deals corrosive damage at the start of each turn and temporarily reduces effective armor/defense while active.
  - **Stun (`stun`):** Skips the afflicted actor's next turn (zeroing AP on turn start) and clears after the skipped turn so stun-locking is readable and fair.
  - **Snare (`snare`):** Roots the actor in place (blocks tile movement) while still allowing adjacent melee strikes, ranged attacks, and spells.
- Wire these statuses into at least 1–2 player skills/crafted consumables, trap effects (`snare`), and enemy abilities so both sides can apply and counter them. Display plain-English status badges and remaining turns on HUD/tooltips (zero raw dice notation).

### 3. Enemy Patrol Routes & Aggro Radii (`src/core/zoneSchema.ts`, `src/core/patrol.ts`, `src/core/session.ts`)
- **Zone Schema Extension:** Add optional fields on enemy spawn definitions (defaulting cleanly for existing zones):
  - `aggroRadius?: number` (defaults to existing behavior when omitted).
  - `patrolRoute?: Array<{ x: number; y: number }>` (ordered walkable waypoints).
- **Pure Core Patrol & Detection (`src/core/patrol.ts`):**
  - During exploration (Peace mode), enemies with a `patrolRoute` advance one step along their loop/ping-pong waypoints on each player movement turn (respecting closed doors, obstacles, and occupied tiles without getting stuck).
  - After player or patrol movement, check whether any living hostile has the player within `aggroRadius` AND clear Line of Sight (blocked by walls and closed doors); if spotted, automatically engage Combat mode with a clear Chronicle alert and brief alert indicator.
  - Ensure legacy saves and non-patrolling enemies behave identically with zero regressions.

### 4. Tiled Importer Extension, Showcase Content & UI (`scripts/import-tiled.mjs`, `maps/`, `data/zones/`, `src/render/`, `src/ui/`, `src/main.ts`)
- Extend `scripts/import-tiled.mjs` (and `maps/README.md`) to import `forges` object layers and enemy `aggroRadius` / `patrolRoute` properties (e.g., semicolon-separated `"x,y;x,y"` custom property parsed and validated with Zod).
- Place a usable **Anvil/Forge** in `data/zones/foundry_courtyard.json`, stock 2–3 starter reagents in existing chests/merchant inventory, and add a patrolling guard + `forges`/patrol properties showcase to `maps/smugglers_alcove.tmj` (re-generated via `npm run import:tiled` into `data/zones/smugglers_alcove.json`).
- **Canvas, Audio & HUD:**
  - Render Forges (glowing anvil/hearth tile) with click/walk-to-interact opening a clean **Forge Crafting modal** (plain English, zero `innerHTML`, zero raw dice notation).
  - Render distinct subtle status icons/tints for `acid`, `stun`, and `snare` plus floating popups and procedural Web Audio SFX (`forge_craft`, `status_acid`, `status_stun`, `status_snare`, `enemy_alert`).

### 5. CI Tests & Docs Sync (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add `tests/craftingStatusesPatrols.test.ts` covering recipe validation/crafting/atomicity, `acid` DoT + armor reduction, `stun` turn-skip, `snare` movement block while allowing attacks, patrol waypoint stepping + closed-door blocking + LoS aggro trigger, and legacy save migration.
- Update `tests/zoneIntegrity.test.ts` (validate forge bounds/IDs/reachability and verify every patrol waypoint is in-bounds and walkable) and `tests/tiledImporter.test.ts` (forges layer + enemy patrol/aggro properties).
- Bump `package.json` to `0.22.0`, run `npm run docs:sync`, prepend `0.22.0` to `CHANGELOG.md`, and sync `README.md` and `docs/GDD.md`.