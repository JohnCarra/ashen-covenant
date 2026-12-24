# 0.11.0 — Cleanup, Construct AP Rebalance, XP Leveling & Loot Inventory

## Initial Vibe
Clean up post-0.10.0 repo/render clutter, fix newly shaped constructs running out of AP after moving, and add the core CRPG reward loop: **XP & Level-Ups**, **Loot Chests & Enemy Drops**, **3 Equipment Slots**, and **Combat Potions** inside a clean plain-English Character & Gear (`I`) modal.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Repo & Renderer Cleanup
- Remove leftover temporary root helper scripts (such as `append_zones.mjs` if present) and add `raw_assets/` to `.gitignore`.
- Prune unused legacy procedural sprite/tile helpers in `src/render/` that are no longer called after the `0.10.0` PNG asset overhaul (keep minimal safe fallback rendering if an image is missing or loading).
- Keep `src/core/` 100% pure TypeScript (zero DOM/Canvas imports) and zero `innerHTML` in `src/ui/`.

### 2. Construct Spawn & AP Balance (`data/constructs.json`, `src/core/session.ts`)
- **Full AP on Spawn:** Newly shaped constructs spawn with their full `maxAp` immediately so they can move and attack on the turn they are summoned.
- **Rebalanced Construct AP & Attack Costs:**
  - `clay_hound`: `9 AP`, attack cost `3 AP` (can move up to 6 tiles and still strike).
  - `lantern_wisp`: `8 AP`, attack cost `3 AP` (can reposition up to 5 tiles and still fire).
  - `ironback_boar`: `8 AP`, attack cost `4 AP` (can charge up to 4 tiles and still gore).
- **New Level-2 Construct (`ash_golem`):** Unlocked at player Level 2. `115 HP`, locks `65` Soul-Breath, `8 AP`, melee slam `4 AP` (`3d6+5` -> `8–23 Dmg`), `+3` natural armor. (Uses existing fallback/boss-scaled sprite cleanly if no dedicated PNG exists yet.)

### 3. XP & Level-Up Progression (`src/core/progression.ts` or `src/core/session.ts`)
- Defeating hostiles awards XP (`35`–`45 XP` per standard guard/arbalest, `120 XP` for Gate-Captain Varek) and clearing all hostiles in a zone awards a `+50 XP` zone-clear bonus.
- Level thresholds: Level 2 at `100 XP`, Level 3 at `250 XP`, Level 4 at `450 XP`, Level 5 at `700 XP` (scaling smoothly beyond).
- Leveling up grants **`+2` Unspent Attribute Points** (`Vitality +15 HP`, `Soul-Breath +20 Max Breath`, `Power +2 Dmg`, `Guile +2 Persuasion & Lore`), restores player HP and available Soul-Breath to full, logs the milestone in the Chronicle, and triggers a floating `LEVEL UP!` indicator.
- Unspent Attribute Points can be allocated anytime inside the **Character & Gear (`I`)** modal.

### 4. Streamlined Loot, Equipment & Potions (`data/items.json`, `src/core/items.ts`)
- **3 Equipment Slots:** `weapon` (`+Attack/Spell Damage`), `armor` (`+Armor`, `+Max HP`), `relic` (`+Max Soul-Breath`, `+Combat Breath Regen`, and/or `+Guile`). Define ~9 handcrafted medieval items across tiers (Starter/Common/Rare) in `data/items.json` validated with Zod.
- **2 Stackable Consumables:**
  - `crimson_draught` (**Crimson Draught**): Costs `2 AP` in combat (`0 AP` in exploration). Restores `40 HP` (clamped to `maxHp`). Player starts with `2`.
  - `aether_vial` (**Aether Vial**): Costs `2 AP` in combat (`0 AP` in exploration). Restores `45` spendable Soul-Breath (clamped to `max - locked`). Player starts with `1`.
- **Loot Sources:**
  - Add 1–2 interactable **Loot Chests** per zone (`foundry_cellar`, `foundry_courtyard`, `wardens_gate`) containing curated gear/potions, persisted per zone across travel & save/load.
  - Defeated hostiles automatically drop potions or gear (guaranteed rare gear from Gate-Captain Varek; deterministic/seeded drop chance on guards) straight into inventory with floating `+Item` text and Chronicle entry.
- **Character & Gear Modal (`src/ui/inventoryModal.ts` or `src/ui/hud.ts`):**
  - Open via **`I`** hotkey (suppressed in modals/inputs) or **`Gear [I]`** HUD button (with a gold badge when unspent Attribute Points > 0).
  - Plain-English UI only (no raw dice notation): shows Level, XP progress bar, current stats, `+` attribute spend buttons, 3 Equipped slots, carried gear with 1-click **Equip** & plain-English stat bonuses, and 1-click **Drink** buttons for Crimson Draught and Aether Vial (also accessible from compact quick-potion buttons on the HUD).
- Full backward-compatible `serializeSession` / `deserializeSession` support (legacy saves default cleanly to Level 1, 0 XP, 0 unspent points, starter potions, empty gear).