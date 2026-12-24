# Ashen Covenant — Game Design Document

*Synced with release `0.17.1`.*

---

## 1. Core Pillars
1. **Grounded Medieval Alchemy-Meets-Feudalism:** Artificers, Soul-Breath, living clay/ash warbeasts, and rusted iron strongholds across *The Ashen Marches*.
2. **Soul-Breath Binding Economy:** Summoning constructs permanently reserves max Soul-Breath capacity until the construct is unbound (full refund) or slain (capacity released, current Breath not refunded).
3. **Forbidden Vials (Reliquaries):** Ancient canisters granting immense power and stat boosts at the cost of accumulating **Corruption** (`0..100`) and future faction/ending consequences.
4. **Five-Way Civil War:** Competing allegiances among **Crown's Vigil**, **Silver Ledger**, **Free-Hearth**, **Red Tithe**, and **Crow's Toll**, modeled with single-hop rival spillover and hostility hysteresis.

---

## 2. Campaign Structure (Chapters 1–2 — Implemented)

A 5-zone linear progression arc across **The Ashen Marches**, unlocked sequentially via unified rules in `data/worldMap.json` and `src/core/travel.ts`, with persistent per-zone snapshots (defeated hostiles, Fog of War, drained pedestals, opened chests):

| # | Zone | Chapter | Highlights |
| --- | --- | --- | --- |
| 1 | **The Ash-Foundry Cellar** (`30×30`) | Chapter 1 | Starting dungeon, tutorial quests (*Awaken the Clay* onward), Magister Veylan dialogue, Forbidden Vial pedestal |
| 2 | **Foundry Courtyard** (`20×20`) | Chapter 1 | Outer ash-yard skirmishes against Iron Wardens and Vigil Arbalest, second Forbidden Vial pedestal |
| 3 | **Warden's Gate** (`20×20`) | Chapter 1 | Fortified gatehouse finale guarded by boss **Gate-Captain Varek** |
| 4 | **The Sunken Cistern** | Chapter 2 | Flooded stone aqueduct, veteran guards, drowned loot vaults, and vial pedestal |
| 5 | **The Crucible Sanctum** | Chapter 2 | Inner ritual chamber culminating in final boss **Arch-Warden Malakor** (dedicated boss sprite) and the **Chapter Two Complete — Victory** epilogue modal |

---

## 3. Playable Classes & Progression

Character creation lets players choose a name, pick one of three archetypes, allocate 3 starting Attribute Points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and select 4 starting skills from 6:

- **Artificer (Shaper):** 75 HP, 150 Max Soul-Breath, 7 AP/turn, +12 combat regen — largest Soul-Breath pool for fielding construct squads.
- **Iron-Warden (Guardian):** 110 HP, 80 Max Soul-Breath, 7 AP/turn, +8 combat regen — +2 natural armor, frontline melee durability, protective wards.
- **Ash-Hexer (Agent):** 85 HP, 130 Max Soul-Breath, 6 AP/turn, +10 combat regen — +3 bonus spell damage and +2 Persuasion & Lore for dialogue checks.

### Progression, Gear, Gold & Quests
- **Leveling:** Defeating hostiles and completing quests grants XP and levels (+2 Attribute Points per level).
- **Gear & Paper-Doll Inventory:** 14 handcrafted items (12 equipment items across `weapon`, `armor`, and `relic` slots—including Chapter 2 rares *Crucible Edge*, *Sanctum Aegis Plate*, and *Heart of the Kiln*—plus **Crimson Draught** and **Aether Vial** consumables), equipped via the visual Paper-Doll Character & Gear modal (`I`).
- **Gold & Merchants:** Seeded enemy drops, loot chests, and a Buy/Sell Merchant modal (`src/core/trade.ts`, `src/ui/shopModal.ts`).
- **Quest Journal:** 8 auto-tracking quests from *Awaken the Clay* through *Shatter the Crucible* (`src/core/quests.ts`).

---

## 4. Binding System & Targeted Summon Placement

- **Capacity Locking (`src/core/binding.ts`):** Every bound construct locks its Soul-Breath cost in `reservedSoulBreath` against `maxSoulBreath`, capped at `10` active constructs.
- **Construct Roster (4 Custom Sprites):**
  - **Hound of Clay** (25 Soul-Breath) — Agile melee striker.
  - **Lantern Wisp** (30 Soul-Breath) — Ranged cinder-caster.
  - **Ironback Boar** (50 Soul-Breath) — Armored frontline bruiser.
  - **Ash Golem** (65 Soul-Breath, Level 2 unlock) — Heavy endgame siege construct with dedicated custom sprite.
- **Targeted Placement (`0.17.0`):** Selecting a construct to shape enters interactive placement mode, highlighting valid walkable summon tiles around the caster (`getValidSummonTiles`) so players click the exact tactical tile to spawn on (or cancel with Right-Click / `Esc`).

---

## 5. Tactical Isometric Combat, Camera & Presentation

- **Seamless Mode Switching:** Real-time 4-directional BFS exploration with shared party Fog of War transitions automatically into turn-based AP combat when hostiles enter sight (or manually via `F`).
- **Skills & Tactical Telegraphs:** 6 skills (`Melee Strike`, `Cinder Bolt`, `Mend Construct`, `Shatter Hex` 5-tile cross AoE + *Shattered*, `War-Ward` + *Warded*, `Blight Dart`) rendered with hotbar hover range/LoS grids (`getSkillRangeTiles`), Bresenham wall LoS, plain-English target damage pills (zero raw dice notation in UI), and spell VFX.
- **Isometric Renderer & 360° Camera:** 2:1 Canvas 2D projection with pre-baked floor caching, frustum culling, 2-tier stacked walls with automatic actor occlusion fade, and a pure 360° pan/zoom camera (`src/render/camera.ts`) supporting `WASD`/Arrows, middle-mouse drag, minimap drag/zoom, wheel zoom, and `C` re-center.
- **Art & Procedural Audio:** Offline Python + Pillow pipeline (`scripts/slice_assets.py`) produces 47 normalized PNGs (`21` sprites calibrated to `128×104` / `84px` standing humanoid height, `14` tiles/walls/props, `6` skill icons, `6` VFX) plus `public/assets/manifest.json`. Audio is synthesized at runtime via the Web Audio API (`src/audio/soundEngine.ts`) with zero external audio assets.

---

## 6. Architecture & Technical Guarantees

- **Modular Pure Core (`src/core/`):** 20 pure TypeScript modules (`session.ts`, `sessionShared.ts`, `binding.ts`, `classes.ts`, `combat.ts`, `constructs.ts`, `dialogue.ts`, `dice.ts`, `factions.ts`, `grid.ts`, `items.ts`, `persistence.ts`, `progression.ts`, `quests.ts`, `rng.ts`, `skills.ts`, `trade.ts`, `travel.ts`, `worldMap.ts`, `index.ts`) with zero DOM, Canvas, `AudioContext`, or `localStorage` imports.
- **Zod-Validated Data & Saves:** All 9 `data/*.json` files and every `localStorage` save payload (`src/core/persistence.ts`) are validated via **Zod** (`safeParse` for saves).
- **Automated Quality Gates:** CI enforces `npm audit --audit-level=high`, `npm run check:hygiene` (core purity, zero-`innerHTML` & zero-raw-dice in `src/ui/`, no-BOM JSON), `npx tsc --noEmit`, `npm test` (22 suites / 205 tests), `npm run build`, and CodeQL SAST.

---

## 7. Future Direction (`0.18.0`+)

- **Chapter 3 & Five-Way Civil War Arc:** Faction-aligned strongholds, branching faction quests, deeper NPC dialogue trees, and Corruption-aware endings reflecting player allegiances and Forbidden Vial consumption.
- **Environmental & Combat Variety:** Daylight/outdoor terrain palettes, new construct tiers, status-effect combos, and automated reachability/save-migration regression suites.
