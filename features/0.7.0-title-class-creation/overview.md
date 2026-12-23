# 0.7.0 — Title Screen, Class Creation & Plain-English UI Polish

## Initial Vibe
Give Ashen Covenant a proper CRPG front door (Title Screen → Class & Skill Creation → brief Intro) with beefed-up starting classes, and overhaul how combat numbers and popovers display in the HUD so anyone—including non-tabletop players—can immediately understand damage, range, and Soul-Breath locking.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Playable Classes (`data/classes.json`, validated with Zod)
- **Artificer (Shaper):** `75 HP`, `150 Max Soul-Breath` (beefed up from 100), `7 AP/turn`, `+12` combat SB regen, `0` base armor, `0` bonus spell damage. Default skills: `melee_strike`, `cinder_bolt`, `mend_construct`, `shatter_hex`.
- **Iron-Warden (Guardian):** `110 HP`, `80 Max Soul-Breath`, `7 AP/turn`, `+8` combat SB regen, `+2` natural armor (flat damage reduction), heavy melee (`1d10+5` -> `6–15 Dmg`). Default skills: `melee_strike`, `war_ward`, `cinder_bolt`, `mend_construct`.
- **Ash-Hexer (Agent):** `85 HP`, `130 Max Soul-Breath`, `6 AP/turn`, `+10` combat SB regen, `+3` bonus spell damage, `+2` Persuasion & Lore bonus for dialogue checks. Default skills: `melee_strike`, `cinder_bolt`, `shatter_hex`, `blight_dart`.

### 2. Extra Skills & Character Customization
- Add 2 skills to `data/skills.json` so players have 6 total skills to choose 4 from during creation:
  - `war_ward` — **War-Ward**: Range 3 (self or ally), 3 AP, 10 SB, 2-turn cooldown. Grants **Warded** (`-3` incoming damage for 3 rounds).
  - `blight_dart` — **Blight Dart**: Range 5 (LoS), 3 AP, 6 SB, 0 cooldown. Deals `1d8+4` (`5–12 Dmg`) toxic/arcane damage to 1 hostile unit.
- **Creation Screen Customization:**
  - Pick a **Class** (Artificer, Iron-Warden, Ash-Hexer) and optional **Character Name**.
  - Spend **3 Starting Attribute Points** (`+` / `-` buttons):
    - **Vitality:** `+15 Max HP` per point
    - **Soul-Breath:** `+20 Max Soul-Breath` per point
    - **Power:** `+2 Damage` to attacks & spells per point
    - **Guile:** `+2 Persuasion & Lore` per point
  - Pick **4 Starting Skills** from the 6 available skills (pre-checked with the class defaults, toggleable before starting).

### 3. Title Screen & Intro Flow
- Loading the app opens a medieval wrought-iron & parchment **Title Screen** (`New Game`, `Continue` when a localStorage save exists, and a short subtitle).
- Clicking **New Game** opens **Class & Skill Creation** → clicking **Begin Descent** shows a crisp, skippable 1-screen **Intro Scroll** (waking in Magister Veylan's Ash-Foundry Cellar) → enters the isometric dungeon.
- Clicking **New** from the in-game HUD returns cleanly to the Title / Class Creation screen.

### 4. Plain-English UI Readability Overhaul (HUD & Popovers)
- **No Raw Dice Math in UI:** Add a pure helper `formatDiceAsRange(formula, flatBonus?)` in `src/core/` (e.g., `"1d6+2"` → `"3–8 Dmg"`, `"2d6+4"` → `"6–16 Dmg"`) and use it everywhere in the UI (Shape menu, Skill hotbar, Tooltips, Class Creation, Roster). Never show raw `1d6+2` or `rng 5` to the player.
- **Clear Labels:**
  - Replace `rng 1` with `Melee` and `rng 5` with `Range 5`.
  - In the Shape Construct menu, show `Locks 25 Breath` (instead of `25 SB`) and `1 / 10 Bound` (instead of `1/10`), plus readable stats like `40 HP · 3–8 Dmg · Melee`.
  - On the Top-Left Roster card, make Soul-Breath unmistakable: show `Breath 70/70 (30 Locked)` (or `150/150` when none locked) and show a visual locked segment on the Soul-Breath bar.
- **Fix Popover Overlap & Hotbar Clarity:**
  - Anchor the **Shape Construct** popover cleanly *above* the entire bottom HUD stack (never overlapping the Chronicle log or skill hotbar slots), with a clear close (`×`) button and click-outside dismiss.
  - Add a compact header label on the `1`–`4` hotbar showing the selected unit's name (e.g., `Artificer — Skills` vs `Lantern Wisp — Skills`), and visually dim/hide unused slots for constructs.
- **Architecture:** Keep `src/core/` 100% pure headless TypeScript (zero DOM/Canvas imports) and use zero `innerHTML` in `src/ui/`.