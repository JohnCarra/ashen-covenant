# 0.14.0 — Paper-Doll Inventory, Dialogue Portraits & Linear Tutorial Progression

## Initial Vibe
Elevate CRPG presentation and early-game pacing within a tight quota budget: turn the Gear (`I`) screen into a visual character paper-doll with equipped gear breakouts, add modern back-and-forth speaker portraits to dialogue, lock Overworld travel behind a guided linear progression (Cellar Tutorial → Courtyard → Warden's Gate), and add 2 onboarding quests.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Linear Campaign Progression & Tutorial Gate (`src/core/session.ts`, `data/quests.json`)
- **Sequential Zone Unlocking (`getUnlockedZoneIds(session)` / `canTravelToZone(session, targetZoneId)`):**
  - `foundry_cellar` is unlocked at start (Tutorial Zone). Overworld travel (`Map [M]`) out of the cellar is **locked** until the Cellar Lockdown is cleared (all cellar hostiles defeated, or `escape_cellar` completed).
  - Clearing `foundry_cellar` unlocks `foundry_courtyard`.
  - Clearing all hostiles in `foundry_courtyard` (or completing `purge_courtyard`) unlocks `wardens_gate`.
  - **Legacy Save Compatibility:** Any zone already present in `session.visitedZones` or `session.zoneStates` remains unlocked automatically so existing saves never regress.
- **2 Guided Tutorial Quests (`data/quests.json`):**
  1. `first_shaping` — **Awaken the Clay**: Shape your first construct in *The Ash-Foundry Cellar*. Reward: `+35 XP`, `+25 Gold`.
  2. `arm_yourself` — **Scavenge & Gear Up**: Loot a Foundry chest and equip any Weapon, Armor, or Relic. Reward: `+30 XP`, `+1 Crimson Draught`.
- **UI Feedback (`src/ui/hud.ts`, `src/main.ts`):**
  - While `foundry_courtyard` is still locked, show a clear tooltip/status on the `Map [M]` button and inside the Overworld Map modal explaining the unlock requirement (e.g., `Clear the Cellar Lockdown to unlock Foundry Courtyard`), disabling locked zone buttons cleanly.
  - Keep `data/zones.json` untouched to conserve quota.

### 2. Inventory Paper-Doll Character & Gear Breakout (`src/ui/inventoryModal.ts`, `src/styles.css`)
- Upgrade the top/left section of the **Character & Gear (`I`)** modal into a visual **Paper-Doll Stage**:
  - Center: Large, crisp display of the player's actual class sprite (`artificer_front_left.png`, `iron_warden_front_left.png`, or `ash_hexer_front_left.png`) standing on a subtle dark-stone pedestal, flanked by live visual gear badges/tier aura reflecting equipped Weapon, Armor, and Relic.
  - Breakout Equipment Nodes arranged around the character model (`Weapon` on left, `Armor` on top-right, `Relic` on bottom-right) with clean connector lines/accents showing equipped item name, tier color border (`starter`/`common`/`rare`), plain-English stat pills, and 1-click **Unequip**.
  - Equipping or unequipping any item immediately updates the paper-doll breakout slots, visual tier aura/badges, and live stat summary.
  - Zero `innerHTML`, zero raw dice notation.

### 3. Modern Back-and-Forth Dialogue Portraits (`src/ui/hud.ts`, `src/styles.css`)
- Upgrade the Dialogue modal header into a **Split Portrait Stage** (classic/modern CRPG style):
  - **Left Portrait:** Player's class portrait (bust-cropped via `object-fit: cover; object-position: center 15%` from `./assets/sprites/<class>_front_left.png`) with player class name & title.
  - **Right Portrait:** Active NPC / interactable portrait mapped cleanly by speaker ID (`magister_veylan` → `magister_veylan.png`, `gate_captain_varek` → `gate_captain_varek.png`, guards → `guard_iron_warden.png`, Forbidden Vial pedestal → `tiles/prop_vial_glowing.png`, with clean fallback emblem).
  - **Back-and-Forth Speaker Emphasis:** While reading NPC dialogue, highlight the right (NPC) portrait with a warm gold frame & full brightness while dimming the player portrait (`opacity: 0.45`). When hovering a player dialogue choice button, subtly highlight the left (Player) portrait so the conversation feels alive and back-and-forth.
  - Zero `innerHTML`.