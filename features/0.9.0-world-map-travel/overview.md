# 0.9.0 — Overworld Travel Map & Multi-Zone Progression

## Initial Vibe
Turn Ashen Covenant from a single dungeon room into a connected medieval region (**The Ashen Marches**) with a classic CRPG Overworld Travel Map—red/green cleared zone seals, Day progression, persistent zone states, and seamless travel between 3 playable zones.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Three Connected Zones (`data/zones.json`)
- **Keep `foundry_cellar` (30x30) completely untouched** so all existing tests and fixtures stay green.
- Add 2 compact, well-designed **20x20** zones to keep map JSON clean and fast:
  1. `foundry_courtyard` — **Foundry Courtyard**: Cobblestone & ash outer yard with ruined walls, pillars, braziers, 2 Iron Wardens, 1 Vigil Arbalest, a second glowing Forbidden Vial pedestal, and a North Exit Gate.
  2. `wardens_gate` — **Warden's Gate**: Fortified stone gatehouse finale with choke-point walls, water moat/basins, 1 boss-tier enemy (**Gate-Captain Varek**, high HP + heavy strike), 2 Vigil Arbalests, and a Freedom Gate exit that triggers a clean **Chapter 1 Victory** modal once the Captain is defeated.

### 2. World Map & Multi-Zone Persistence (`data/worldMap.json`, `src/core/worldMap.ts`, `src/core/session.ts`)
- Define `data/worldMap.json` (validated with Zod) with the 3 nodes of **The Ashen Marches**:
  - `foundry_cellar` (start, unlocked) ↔ `foundry_courtyard` (unlocked from start or upon reaching exit) ↔ `wardens_gate` (unlocks once `foundry_courtyard` is visited or cleared).
  - Each node stores `id`, `name`, `regionLabel`, `description`, normalized map coordinates (`x`, `y` in `0..1`), and `neighbors`.
- **Cleared vs. Uncleared State:** A zone is automatically marked **Cleared** (emerald seal) when all hostile units in that zone are dead; otherwise it shows **Hostile / Uncleared** (crimson seal).
- **Persistent Zone Memory:** Store per-zone snapshots (`zoneStatesById`) in `GameSession` so leaving a zone and returning preserves dead enemies, Fog of War, and drained Forbidden Vial pedestals.
- **Travel & Day Counter:**
  - Track `day` (starts at `1`). Traveling to a different zone increments `day += 1`, switches to the target zone's spawn point (bringing the player + all living bound constructs with them), restores HP and spendable `currentBreath` (`max - locked`) to simulate camp rest, resets combat mode to `exploration`, and logs the arrival in the Chronicle.
  - Traveling is only allowed in `exploration` mode (not mid-combat).
  - Full backward-compatible `serializeSession` / `deserializeSession` support.

### 3. Parchment Overworld Map UI (`src/ui/worldMap.ts`, `src/styles.css`)
- **How to Open:**
  - Walking onto a zone's **Exit Gate** tile in exploration mode opens the Overworld Map automatically (for `wardens_gate` after clearing Gate-Captain Varek, stepping on the exit shows the Chapter 1 Victory summary with option to keep exploring via World Map or start a New Game).
  - Add a **Map [M]** button to the bottom HUD action bar (plus **`M`** hotkey, suppressed in combat/modals) so players can open the Overworld Map anytime while in Peace Mode.
- **Original Medieval Parchment Visuals (Canvas + DOM Controls, zero `innerHTML`):**
  - Full-screen stylized Canvas parchment map of **The Ashen Marches** (weathered parchment background, drawn mountain ridges, river, ash plains, compass rose, and dashed travel roads connecting the 3 nodes).
  - Top-left banner: `<Current Zone Name> · Day <N>`.
  - Top-right legend: `Crimson Seal = Hostile · Emerald Seal = Cleared`.
  - Clickable zone nodes with wax-seal borders (crimson/emerald, pulsing gold ring on current location, muted lock icon if locked), a clean info card showing zone description & status, and a prominent **Travel** button + **Return (`Esc`)** button.
- **Architecture:** Keep `src/core/` 100% pure TypeScript (zero DOM/Canvas imports) and use zero `innerHTML` in `src/ui/`.