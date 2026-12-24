# 0.12.0 — Procedural Web Audio SFX, Active Quests & Gold/Merchant Trading

## Initial Vibe
Bring Ashen Covenant to life with tactile retro CRPG audio (zero external MP3 dependencies) and tie together exploration, combat, and loot with a Gold economy, auto-tracking Chapter 1 Quests in the Journal, and Buy/Sell supply trading.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Procedural Web Audio Sound Engine (`src/audio/soundEngine.ts`)
- Build a lightweight, zero-asset Web Audio synthesizer (`SoundEngine`) that lazily initializes/resumes `AudioContext` on the first user gesture and safely no-ops in headless/Node test environments.
- Synthesize crisp, dark-fantasy retro SFX (short envelopes, pleasant volume levels, zero harsh clipping):
  - `ui_click`: subtle muted click for buttons/modals.
  - `footstep`: soft low-pass stone tap when moving tiles.
  - `melee_hit`: metallic impact + low punch.
  - `spell_fire`: filtered noise whoosh + crackle (Cinder Bolt).
  - `spell_arcane`: resonant shimmer/chime (Shatter Hex, Blight Dart, War-Ward).
  - `heal`: warm ascending harmonic triad (Mend Construct, potions).
  - `shape`: deep resonant hum + bright spark (Shaping a construct).
  - `loot`: bright coin/latch chime (opening chests, buying/selling, quest complete).
  - `level_up`: brief medieval brass/bell fanfare.
  - `turn_end` / `travel`: low frame-drum thud.
- **Mute Toggle (`localStorage` persisted):** Add a compact **SFX On/Off** button to the HUD bar (and allow toggling without closing gameplay). Keep sound gated behind first gesture so autoplay never throws warnings.

### 2. Gold Economy & Merchant Trading (`data/items.json`, `src/core/items.ts`, `src/core/session.ts`)
- Add `gold` to `GameSession` (starts at `25` Gold; backward-compatible `deserializeSession` defaults missing `gold` to `25`).
- Add a plain `value` (Gold price) to items in `data/items.json` (with safe Zod defaults if needed):
  - Consumables: `crimson_draught` (`25g`), `aether_vial` (`30g`).
  - Equipment: priced by tier (`starter` ~30g, `common` ~65g, `rare` ~120g).
- **Gold Sources:** Defeating hostiles awards Gold (`12g`–`18g` guards/arbalests, `65g` Gate-Captain Varek), loot chests grant bonus Gold (`15g`–`40g`), and quests award Gold.
- **Pure Core Trade Helpers (`src/core/session.ts`):**
  - `getMerchantStock(session)`: returns unlimited potions (`crimson_draught`, `aether_vial`) plus curated gear items not already owned/equipped.
  - `buyMerchantItem(session, itemId)`: validates Peace Mode (`exploration`) & sufficient `gold`, deducts `gold`, adds potion/item to inventory, and logs in Chronicle.
  - `sellInventoryItem(session, itemId)`: validates Peace Mode and that the item is carried (unequipped), removes 1 copy, awards `Math.floor(value * 0.5)` Gold, and logs in Chronicle.
- **How Players Open Trade (`src/ui/shopModal.ts`):**
  - Accessible in Peace Mode from **Magister Veylan's** dialogue (`Trade Supplies`), from a **`Trade`** button on the **Overworld Map (`M`)** camp screen, and via a compact **`Gold`** pill in the HUD/Character modal.
  - Plain-English Buy & Sell tabs showing current Gold, plain-English item bonuses, Buy price, and 50% Sell value (zero `innerHTML`, zero raw dice notation).

### 3. Active Quests & Journal Upgrade (`data/quests.json`, `src/core/quests.ts`, `src/core/session.ts`)
- Define `data/quests.json` (validated with Zod in `src/core/quests.ts`) with 4 auto-tracking Chapter 1 quests:
  1. `escape_cellar` — **Break the Cellar Lockdown**: Clear all hostile guards in *The Ash-Foundry Cellar*. Reward: `+60 XP`, `+40 Gold`.
  2. `forbidden_vial` — **Whispers of the Vial**: Inspect and decide the fate of a Forbidden Vial pedestal. Reward: `+40 XP`, `+35 Gold`.
  3. `purge_courtyard` — **Purge the Foundry Courtyard**: Defeat all hostiles in *Foundry Courtyard*. Reward: `+80 XP`, `+60 Gold`, `+1 Crimson Draught`.
  4. `topple_varek` — **Topple Gate-Captain Varek**: Defeat Gate-Captain Varek at *Warden's Gate*. Reward: `+120 XP`, `+100 Gold`.
- Track completed quest IDs on `GameSession` (`completedQuestIds: string[]`, backward-compatible default `[]`) and evaluate quest completion automatically on relevant events (combat kills, zone clears, pedestal decisions) via a pure helper `evaluateQuests(session)`.
- Completing a quest automatically grants its XP (triggering Level-Up if crossed), Gold, and bonus potions, appends a clear Chronicle entry, and triggers a floating `QUEST COMPLETE!` indicator + `loot` chime.
- **Journal (`J`) Upgrade (`src/ui/hud.ts`):** Display an **Active & Completed Quests** section cleanly at the top of the Journal showing objective progress (e.g., `2 / 3 Hostiles`, `Completed ✓`) and reward previews, alongside Day, Gold, and Faction standing.
- **Architecture:** Keep `src/core/` 100% pure headless TypeScript (zero DOM/AudioContext/Canvas imports) and zero `innerHTML` in `src/ui/`.