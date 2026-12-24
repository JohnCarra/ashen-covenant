# 0.15.0 — Sprite Scale Lock, Chapter Two Zones & Campaign Finale

## Initial Vibe
Lock in uniform actor sprite sizing across all movement directions (pairing with the newly normalized `128x104` PNGs already committed on this branch) and deliver a complete Chapter Two arc after Warden's Gate inside a strict ~13% quota budget: 2 new playable zones generated programmatically (without reading full `data/zones.json`), 3 high-tier items, 2 Chapter Two quests, final boss **Arch-Warden Malakor**, and a clean Victory Epilogue modal.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Uniform Actor Sprite Sizing Fix (`src/render/canvasRenderer.ts`, `src/render/sprites.ts`, `src/styles.css`)
- All playable class & humanoid NPC sprites in `public/assets/sprites/` are now normalized to `128x104` with an identical `84px` standing body height anchored at bottom-center (so facing left, right, back, or casting never changes body scale).
- Verify `canvasRenderer.ts` draws every `128x104` humanoid sprite at one consistent canvas height (`~66–68px * zoom`, making the `84px` visible body render at `~54px` matching the 2-tier stacked walls), quadrupeds at `~48px * zoom`, and bosses at `~74px * zoom`—with zero per-pose aspect-ratio shrinking and consistent HP bar offset above the head.
- Verify bust-cropped HUD/dialogue/paper-doll portraits in `src/styles.css` still frame cleanly with the wider `128x104` PNGs.

### 2. Programmatic Chapter Two Zone Generation (`data/zones.json`, `src/core/worldMap.ts`, `src/core/session.ts`)
- **Quota Rule:** Do NOT open/read `data/zones.json` in full. Run a small temporary Node script to inspect the structure/keys of `zones[0]`, generate 2 valid, reachable, non-overlapping Chapter Two zones, append them to `data/zones.json`, verify they pass existing Zod zone validation, and **delete the temporary script** before committing.
- **Zone 4 — `sunken_cistern` ("The Sunken Cistern"):**
  - Unlocks after clearing `wardens_gate` (or completing `topple_varek`).
  - Flooded stone aqueduct layout using existing tile/prop types (`water`, `cobble`, `flagstone`, perimeter walls, interior pillars/dividers, braziers, 1 Forbidden Vial pedestal, 2 loot chests with curated Chapter 2 loot/potions).
  - 4 hostiles (2 Iron Wardens + 2 Vigil Arbalests with slightly elevated HP/XP/Gold).
- **Zone 5 — `crucible_sanctum` ("The Crucible Sanctum"):**
  - Unlocks after clearing all hostiles in `sunken_cistern`.
  - Ash-and-flagstone ritual chamber (`ash`, `flagstone`, braziers, pillars, 2 high-tier loot chests).
  - Final encounter: 2 elite guards + Chapter Two final boss **Arch-Warden Malakor** (`130 HP`, `+3` Armor, `180 XP`, `100 Gold`, guaranteed high-tier drop; reuses `gate_captain_varek` boss sprite cleanly).
- **Overworld Map & Linear Chain (`src/core/worldMap.ts`, `src/core/session.ts`):**
  - Extend sequential unlocking cleanly: `foundry_cellar` → `foundry_courtyard` → `wardens_gate` → `sunken_cistern` → `crucible_sanctum` (preserving legacy visited-zone compatibility).
  - Place the 2 new nodes cleanly on the Overworld Map (`M`) with travel connections and clear lock reasons.

### 3. Chapter Two Gear & Quests (`data/items.json`, `data/quests.json`)
- Add 3 high-tier items to `data/items.json` (1 Weapon, 1 Armor, 1 Relic — e.g. `crucible_edge`, `sanctum_plate`, `heart_of_the_kiln`) wired into Chapter Two chests, Arch-Warden Malakor's guaranteed drop, and late-game merchant stock.
- Add 2 auto-tracking Chapter Two quests to `data/quests.json`:
  1. `cross_the_cistern` — **Drain the Sunken Cistern**: Defeat all hostiles in *The Sunken Cistern*. Reward: `+110 XP`, `+90 Gold`, `+1 Aether Vial`.
  2. `shatter_the_crucible` — **Shatter the Crucible**: Defeat **Arch-Warden Malakor** in *The Crucible Sanctum*. Reward: `+200 XP`, `+150 Gold`.

### 4. Campaign Victory Epilogue Modal (`src/ui/hud.ts`, `src/styles.css`, `src/main.ts`)
- When `shatter_the_crucible` completes for the first time (persisted via a world flag so it doesn't spam on reload), open a clean plain-English **Chapter Two Complete — Victory** modal showing Class, Level, Day, Gold, Quests Completed, and Faction Standing highlights, with **Continue Exploring** and **Start New Run** actions.
- Keep `src/core/` 100% pure headless TypeScript and use zero `innerHTML` and zero raw dice notation in `src/ui/`.