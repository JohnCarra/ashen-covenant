# 0.25.0 — Living Geneforge Towns, Dynamic NPC AI & Campaign Pacing

## Initial Vibe
Transform towns from dark dungeon squares filled with cloned wizard statues into lively, sunlit *Geneforge*-style settlements: warm daylight outdoor framing with full outdoor visibility, real multi-building layouts, role-distinct NPC sprites (ready for future PNG overrides), dynamic Peace-mode NPC routines with floating ambient barks, an early starter camp right after Chapter 1, and a fixed endgame trigger with a "Continue Exploring" option so Chapter 3 never cuts the run short.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Living Town AI, NPC Role Schema & Outdoor Reveal (`src/core/zoneSchema.ts`, `src/core/townAI.ts`, `src/core/towns.ts`, `src/core/persistence.ts`)
- **NPC Schema Extensions (`src/core/zoneSchema.ts` — 100% backward compatible):**
  - Add optional `role?: "blacksmith" | "merchant" | "trainer" | "guard" | "envoy" | "townsfolk" | "elder"` and `spriteId?: string` on NPC definitions.
  - Add optional `townRoutine?: { waypoints: Array<{ x: number; y: number }>; pauseTurns?: number }`, `wanderRadius?: number`, and `barks?: string[]` on NPC definitions.
  - Add optional `interiorTiles?: Array<{ x: number; y: number }>` (or enclosed-room detection via doors/walls) so outdoor town areas auto-reveal while building interiors stay tucked behind closed doors until opened/entered.
- **Pure Core Town AI (`src/core/townAI.ts`, re-exported via `session.ts` & `index.ts`):**
  - During Peace mode in non-hostile zones, friendly NPCs with `townRoutine` step deterministically along their waypoints (pausing `pauseTurns` at each stop); NPCs with `wanderRadius` stroll organically around their home tile.
  - Respect walls, closed doors, hazards/traps, and occupied tiles cleanly so NPCs never clip or block exits permanently; pause an NPC's routine briefly while talking to them; suspend routines immediately if the town turns hostile.
  - Emit deterministic, cooldown-gated ambient bark events (`{ npcId, text, x, y }`) so townsfolk speak short flavor lines without flooding the Chronicle log.
- **Friendly Outdoor Auto-Reveal:** Entering a friendly `isTown: true` outdoor zone (`lighting: "daylight"` or `"twilight"`) automatically reveals exterior walkable/wall tiles immediately instead of shrouding the town in dungeon Fog of War, keeping closed interior rooms dim/unexplored until the player opens their doors.
- **Persistence:** Ensure backward-compatible Zod defaults in `src/core/persistence.ts` for NPC positions/routines and post-ending continuation flags. Keep `src/core/` 100% pure headless TypeScript.

### 2. Rebuilt Multi-Building *Ashfall Outpost*, Early Starter Camp & Tiled Importer (`scripts/import-tiled.mjs`, `maps/`, `data/`)
- **Tiled Importer Upgrade (`scripts/import-tiled.mjs`, `maps/README.md`):**
  - Parse NPC custom properties for `role`, `spriteId`, `townRoutine` (e.g., `"x,y;x,y"`), `pauseTurns`, `wanderRadius`, and `barks` (pipe-separated `"Line 1|Line 2"`), validated with Zod.
- **Rebuild `maps/ashfall_outpost.tmj` → `data/zones/ashfall_outpost.json` (True Multi-Building Hub Town):**
  - Replace the open plaza with a genuine sunlit settlement framed by outer trees, roads, and perimeter walls/fences, containing **4 distinct walled structures with doors**:
    1. **The Smithy:** Houses the Forge/Anvil and a patrolling Blacksmith moving between anvil and crates.
    2. **Trading Post / Inn:** Houses the Quartermaster Merchant and a back-room owned chest.
    3. **Envoy Hall:** Houses the Faction Envoy and a guarded owned records chest.
    4. **Gatehouse / Training Yard:** Houses the Skill Trainer, patrolling Town Guards, and strolling Townsfolk with ambient barks.
- **New Early Starter Hub — `maps/ash_gate_camp.tmj` → `data/zones/ash_gate_camp.json` ("Ash-Gate Camp"):**
  - Compact safe refuge (`isTown: true`, `lighting: "twilight"`) connected right off `foundry_courtyard` (unlocks as soon as the player reaches the Courtyard so you get a safe hub right after Chapter 1).
  - Features a central bonfire auto-rest, a field supply Merchant, a basic Forge/Field Smith, a Camp Guard on patrol, and 1–2 wandering survivors with ambient barks, wired into `data/worldMap.json` and `data/zones/index.json`.

### 3. Fix Premature Endgame Trigger & Add "Continue Exploring" (`src/core/endings.ts`, `src/core/quests.ts`, `src/ui/hud.ts`)
- **Decouple Endgame From Chapter 2 / Early Chapter 3:** Ensure completing Chapter 2 (`crucible_sanctum`) or entering early Chapter 3 transitions cleanly into *Ashfall Outpost* and the Daylight Outlands without forcing the Ending modal prematurely.
- **Explicit Endgame Trigger + Post-Ending Continuation:** Trigger the Ending screen only on an explicit final resolution choice (e.g., confirming the Final Decree / endgame climax once late-game flags are met), and add a plain-English **"Continue Exploring"** button on the Ending modal that dismisses the epilogue cleanly and lets the player keep roaming towns, side zones, and quests on that save.

### 4. Daylight Atmosphere, Distinct NPC Role Sprites & Floating Barks (`src/render/`, `src/ui/`, `src/main.ts`, `src/styles.css`)
- **Sunlit Daylight Framing (`src/render/canvasRenderer.ts`):**
  - Replace the dark cavern void outside map bounds on `lighting: "daylight"` zones with a warm sunlit outdoor terrain/horizon backdrop and brighter ambient lighting so towns read immediately as open-air surface settlements.
  - Render building wall caps/roof hints cleanly while maintaining occlusion transparency when the player steps behind walls or inside buildings.
- **Distinct Role-Based NPC Sprites (No More Cloned Wizards):**
  - Check `assetLoader.ts` for optional custom PNGs (`public/assets/npcs/<spriteId>.png`) first, falling back to crisp, visually distinct procedural role sprites for `blacksmith` (apron + hammer), `merchant` (pack + cap + ochre/green vest), `trainer` (armored veteran + spear/blade), `guard` (steel helm + halberd/shield), `envoy` (hooded faction cloak), `townsfolk` (plain-clothes villagers), and `elder`.
  - **Clean Quest Markers:** Only render floating `!` / `?` icons above NPCs who actually have an available quest or ready turn-in—removing redundant `?` markers from generic merchants, guards, and townsfolk.
- **Ambient Floating Speech Barks:** Render brief, softly fading floating speech bubbles above NPC heads when barks trigger (zero `innerHTML`, plain English, zero Chronicle spam).

### 5. CI Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add `tests/livingTownsAndPacing.test.ts` covering:
  - Friendly outdoor town auto-reveal vs. closed interior room secrecy.
  - `townAI.ts` waypoint progression, pause turns, obstacle/door avoidance, wander-radius clamping, town-hostility override, and ambient bark cooldowns.
  - NPC `role`/`spriteId` schema validation and quest-marker gating (only shown when quest available/turn-in ready).
  - Early `ash_gate_camp` unlock off `foundry_courtyard`, non-premature Chapter 2→3 progression, explicit endgame trigger + `Continue Exploring` restoration, and legacy pre-`0.25.0` save migration.
- Extend `tests/zoneIntegrity.test.ts` (validate NPC `townRoutine` waypoints in-bounds/walkable and BFS reachability across all 10 zones including `ash_gate_camp` and rebuilt `ashfall_outpost`) and `tests/tiledImporter.test.ts` (`role`, `spriteId`, `townRoutine`, `wanderRadius`, `barks`).
- Bump `package.json` to `0.25.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, push, and create/update the review-ready GitHub PR via `gh` CLI per `.agents/rules/feature-workflow.md`.