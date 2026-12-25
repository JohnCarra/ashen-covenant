# 0.23.0 — Hub Towns, Multi-Exit World Graph & Chapter 3 Daylight Outlands

## Initial Vibe
Break *Ashen Covenant* out of the underground foundry into a true open frontier CRPG world: add **Town Mode** (auto-rest, owned chests with witness theft aggro, and Skill Trainers), upgrade zone transitions to a **multi-exit world graph** (`targetSpawnId` + Zone Cleared tracking), add a **Daylight/Town tile palette**, and launch Chapter 3 with **1 full Hub Town** (`ashfall_outpost`) and **2 connected Daylight Outlands zones** (`ashen_causeway`, `cinderwood_ruins`) authored via Tiled `.tmj`.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Town Systems, Crime & Skill Trainers (`src/core/zoneSchema.ts`, `src/core/towns.ts`, `src/core/persistence.ts`)
- **Zone Schema Extensions (`src/core/zoneSchema.ts` — 100% backward compatible):**
  - Zone flags: `isTown?: boolean` (default `false`), `lighting?: "dungeon" | "daylight" | "twilight"` (default `"dungeon"`).
  - Named arrival points & multi-exit portals: `spawns?: Record<string, { x: number; y: number }>` and `exits?: Array<{ id: string; name: string; x: number; y: number; targetZoneId: string; targetSpawnId?: string; requiresFlag?: string }>` (preserving full compatibility with existing single-exit zones).
  - Owned containers: optional `isOwned?: boolean` and `ownerFaction?: string` on chests.
  - Skill Trainers: optional `trainer?: { skills: Array<{ skillId: string; label: string; description: string; costPerRank: number; maxRank: number }> }` on NPCs.
- **Pure Core Town Engine (`src/core/towns.ts`, re-exported via `session.ts` & `index.ts`):**
  - **Town Auto-Rest:** Entering a non-hostile `isTown: true` zone automatically restores player HP and Soul-Breath to full and logs a brief Chronicle message.
  - **Theft & Witness Check:** Opening a chest with `isOwned: true` checks whether any living, non-hostile town NPC has clear Line of Sight (respecting walls and closed doors). If witnessed, trigger **town-wide hostility** for that zone (persisted in save state), apply a faction standing penalty to `ownerFaction`, engage Combat mode, and log a crime alert. If unseen, loot quietly with a subtle Chronicle note.
  - **Skill Trainers:** `trainSkill(session, npcId, skillId)` validates NPC proximity/non-hostility, gold cost, and `maxRank`, atomically deducts gold, increments the player's trained skill rank (e.g., Mechanics, Combat Mastery, Shaping Focus), and logs a Chronicle entry.
- **Multi-Exit Travel & Zone Cleared (`src/core/travel.ts`, `src/core/worldMap.ts`):**
  - Stepping onto or interacting with a named exit travels directly to `targetZoneId` and places the player at `targetSpawnId` (falling back to the zone's default spawn if omitted).
  - Track per-zone **Cleared** status (`isZoneCleared`) once all initial hostiles in a non-town zone are defeated, surfacing it cleanly on the World Map (`M`).
  - Persist `hostileTowns`, trained skill ranks, and multi-zone arrival/cleared state in `src/core/persistence.ts` with backward-compatible Zod defaults for pre-`0.23.0` saves. Keep `src/core/` 100% pure headless TypeScript.

### 2. Daylight/Town Palette, Tiled Importer & 3 New Chapter 3 Maps (`scripts/import-tiled.mjs`, `maps/`, `data/zones/`, `data/worldMap.json`)
- **Tiled Importer Upgrade (`scripts/import-tiled.mjs`, `maps/README.md`):**
  - Register outdoor/town terrain & prop GIDs (`grass`, `dirt_road`, `cobblestone`, `ruined_wall`, `timber_wall`, `ash_tree`, `boulder`, `market_stall`) cleanly alongside existing foundry tiles.
  - Parse map-level `isTown` and `lighting` properties, `spawns` (named spawn points), `exits` (`targetZoneId`, `targetSpawnId`, `requiresFlag`), owned chest properties (`isOwned`, `ownerFaction`), and `trainer` NPC metadata.
- **3 New Tiled Maps (Imported via `npm run import:tiled`):**
  1. **`maps/ashfall_outpost.tmj` → `data/zones/ashfall_outpost.json` (Hub Town):** `isTown: true`, `lighting: "daylight"`. Includes a Skill Trainer, Blacksmith + Forge, Quartermaster Merchant (stocking high-tier reagents), Faction Envoy, 2 owned chests (1 guarded in LoS, 1 stealable out of sight), and 3 named exits (back to Chapter 2, north to *Ashen Causeway*, east to *Cinderwood Ruins*).
  2. **`maps/ashen_causeway.tmj` → `data/zones/ashen_causeway.json` (Outlands Road):** `lighting: "daylight"`. Open-air border road with patrolling sentries (reacting to Civil War faction standing where applicable), a locked checkpoint gate + lever, and road traps.
  3. **`maps/cinderwood_ruins.tmj` → `data/zones/cinderwood_ruins.json` (Ruined Outpost):** `lighting: "daylight"`. Ruined outdoor encampment with Acid/Snare hazards, a field Forge, contraband loot, and 2 late-game outdoor enemy archetypes.
- Wire all 3 Chapter 3 zones into `data/worldMap.json` and `data/zones/index.json` cleanly, plus add 2–3 top-tier Forge recipes in `data/recipes.json` using Chapter 3 reagents.

### 3. Daylight Rendering, Trainer Modal, Crime Tooltips & Audio (`src/render/`, `src/ui/`, `src/main.ts`, `src/styles.css`)
- **Daylight & Town Visuals (`src/render/canvasRenderer.ts`):**
  - Apply zone `lighting` backdrop/ambient palette (`daylight` warm sunlit ash-sky vs. `dungeon` deep slate) and render crisp procedural isometric tiles/props for `grass`, `dirt_road`, `cobblestone`, `ruined_wall`, `timber_wall`, `ash_tree`, `boulder`, and `market_stall` (structured so custom PNGs can drop in later without code changes).
  - Show distinct plain-English hover tooltips for owned chests (`Owned Chest · Stealing alerts nearby guards`), named exits (`North Gate → The Ashen Causeway`), and Skill Trainers.
- **UI & Audio (`src/ui/hud.ts`, `src/main.ts`):**
  - Add a clean plain-English **Skill Trainer modal** (current rank, max rank, gold cost, disabled state when unaffordable or maxed — zero `innerHTML`, zero raw dice notation).
  - Show **Cleared** / **Town** badges on World Map (`M`) nodes.
  - Add procedural Web Audio SFX (`town_rest`, `train_skill`, `crime_alert`).

### 4. CI Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add `tests/townsAndMultiExit.test.ts` covering town auto-rest, unseen vs. witnessed owned-chest theft (town hostility + faction penalty), Skill Trainer gold/cap/atomicity, multi-exit `targetSpawnId` placement, Zone Cleared tracking, and legacy save migration.
- Extend `tests/zoneIntegrity.test.ts` (verify every exit's `targetZoneId` and `targetSpawnId` exist and are walkable, plus BFS reachability across all 9 zones) and `tests/tiledImporter.test.ts` (daylight/town tiles, `isTown`/`lighting`, multi-exits, owned chests, trainer properties).
- Bump `package.json` to `0.23.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, push, and open the review-ready GitHub PR via `gh` CLI per `.agents/rules/feature-workflow.md`.