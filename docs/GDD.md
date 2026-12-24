# Ashen Covenant — Game Design Document

*Synced with release `0.22.0`.*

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
| 2 | **Foundry Courtyard** (`20×20`) | Chapter 1 | Outer ash-yard skirmishes against Iron Wardens and Vigil Arbalest, **Warden-Envoy Brenna** (Crown's Vigil), second Forbidden Vial pedestal |
| 3 | **Warden's Gate** (`20×20`) | Chapter 1 | Fortified gatehouse finale guarded by boss **Gate-Captain Varek**, plus **Hearth-Keeper Maren** (Free-Hearth) |
| 4 | **The Sunken Cistern** (`22×22`) | Chapter 2 | Flooded stone aqueduct, veteran guards, drowned loot vaults, **Factor Cassian** (Silver Ledger), and vial pedestal |
| 5 | **The Crucible Sanctum** (`22×22`) | Chapter 2 | Inner ritual chamber culminating in final boss **Arch-Warden Malakor** (dedicated boss sprite) and the corruption- & faction-aware **Victory Epilogue** modal |

---

## 3. Playable Classes & Progression

Character creation lets players choose a name, pick one of three archetypes, allocate 3 starting Attribute Points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and select 4 starting skills from 6:

- **Artificer (Shaper):** 75 HP, 150 Max Soul-Breath, 7 AP/turn, +12 combat regen — largest Soul-Breath pool for fielding construct squads.
- **Iron-Warden (Guardian):** 110 HP, 80 Max Soul-Breath, 7 AP/turn, +8 combat regen — +2 natural armor, frontline melee durability, protective wards.
- **Ash-Hexer (Agent):** 85 HP, 130 Max Soul-Breath, 6 AP/turn, +10 combat regen — +3 bonus spell damage and +2 Persuasion & Lore for dialogue checks.

### Progression, Gear, Gold, Quests & Civil War Endings
- **Leveling & Mechanics Skill:** Defeating hostiles, disarming traps, and completing quests grant XP and levels (+2 Attribute Points per level). The player's **Mechanics** rating scales from class bonus, Guile attributes/relics, and level (+1 every 2 levels) to pick locked doors, passively spot nearby traps within 2 tiles, and disarm hazards for bonus XP (`src/core/interactivity.ts`).
- **Gear, Forge Crafting & Paper-Doll Inventory:** 27 handcrafted items (18 equipment items across `weapon`, `armor`, and `relic` slots—including forgeable gear, Chapter 2 rares *Crucible Edge*, *Sanctum Aegis Plate*, *Heart of the Kiln*, and 3 exclusive faction reward items *Justiciar's Oath-Halberd*, *Hearthbound Ward-Mantle*, and *Arbiter's Silver Seal*—5 consumables including **Crimson Draught**, **Aether Vial**, and thrown tactical bombs, plus 4 crafting reagents), equipped via the visual Paper-Doll Character & Gear modal (`I`) or forged at interactive **Anvils/Forges** (`src/core/crafting.ts`, `data/recipes.json`).
- **Gold & Standing-Aware Merchants:** Seeded enemy drops, loot chests, and a Buy/Sell Merchant modal (`src/core/trade.ts`, `src/ui/shopModal.ts`) applying **Silver Ledger** standing price modifiers (`-15%` allied, `-10%` friendly, `0%` neutral, `+10%` unfriendly, `+15%` hostile).
- **Competing Faction Quests & Envoys:** 12 auto-tracking quests (`src/core/quests.ts`), including 4 competing civil-war decrees (*The Iron Decree*, *The Liberation Pact*, *The Silver Charter*, *The Ash Sovereign's Claim*) with mutually exclusive rival lockouts driven by 3 Faction Envoy NPCs (**Warden-Envoy Brenna**, **Hearth-Keeper Maren**, **Factor Cassian**) whose greetings and choice locks adapt dynamically to standing tiers, world flags, and Forbidden Vial corruption.
- **Branching Campaign Endings (`src/core/endings.ts`):** `resolveCampaignEnding(session)` deterministically resolves 5 distinct post-Malakor epilogues (**Ash Tyrant — Corrupted Ascendancy**, **Loyalist Restoration**, **Construct Liberation**, **The Silver Compact**, and **The Unbound Path**), displaying themed crests and 3 consequence slides (*Fate of the Foundry*, *Fate of the Constructs*, *Fate of Your Covenant*).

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
- **Skills, Tactical Statuses & Telegraphs:** 6 skills (`Melee Strike`, `Cinder Bolt`, `Mend Construct` healing + *Acid*/*Snare* cleanse, `Shatter Hex` 5-tile cross AoE + *Shattered*, `War-Ward` + *Warded*, `Blight Dart` + *Acid*) plus throwable tactical bombs (*Corrosive Acid Flask*, *Kiln Concussion Bomb*, *Cinder-Web Bolas*) and deterministic **Acid** (start-of-turn DoT + armor reduction), **Stun** (turn-skip), and **Snare** (root allowing attacks/spells) conditions, rendered with hotbar hover range/LoS grids (`getSkillRangeTiles`), Bresenham wall LoS, plain-English target damage pills (zero raw dice notation in UI), status badges/icons, and spell VFX.
- **Interactive Dungeon Mechanics, Forges & Living Patrols (`0.21.0`–`0.22.0`):** Zones support optional `doors`, `levers`, `traps`, `forges`, and enemy `aggroRadius` / `patrolRoute` authored in JSON or Tiled object layers (`scripts/import-tiled.mjs`). Closed doors block movement, summon placement, Fog of War, and ranged Line of Sight until unlocked via keys, Mechanics checks, or linked levers; armed traps trigger damage and status effects (`burn`, `poison`, `snare`, `blast`); Forges open Peace-mode anvil crafting; patrolling enemies step along ping-pong waypoints in Peace Mode and engage Combat with alerts when the party enters their `aggroRadius` with clear LoS. All states persist across saves and zone travel.
- **Isometric Renderer & 360° Camera:** 2:1 Canvas 2D projection with pre-baked floor caching, frustum culling, 2-tier stacked walls with automatic actor occlusion fade, and a pure 360° pan/zoom camera (`src/render/camera.ts`) supporting `WASD`/Arrows, middle-mouse drag, minimap drag/zoom, wheel zoom, and `C` re-center.
- **Art & Procedural Audio:** Offline Python + Pillow pipeline (`scripts/slice_assets.py`) produces 47 normalized PNGs (`21` sprites calibrated to `128×104` / `84px` standing humanoid height, `14` tiles/walls/props, `6` skill icons, `6` VFX) plus `public/assets/manifest.json`. Audio is synthesized at runtime via the Web Audio API (`src/audio/soundEngine.ts`) with zero external audio assets.

---

## 6. Architecture & Technical Guarantees

- **Modular Pure Core (`src/core/`):** 26 pure TypeScript modules (`session.ts`, `sessionShared.ts`, `binding.ts`, `classes.ts`, `combat.ts`, `constructs.ts`, `crafting.ts`, `dialogue.ts`, `dice.ts`, `endings.ts`, `factions.ts`, `grid.ts`, `interactivity.ts`, `items.ts`, `patrol.ts`, `persistence.ts`, `progression.ts`, `quests.ts`, `rng.ts`, `skills.ts`, `trade.ts`, `travel.ts`, `worldMap.ts`, `zoneRegistry.ts`, `zoneSchema.ts`, `index.ts`) with zero DOM, Canvas, `AudioContext`, or `localStorage` imports.
- **Zod-Validated Data, Maps & Saves:** All `data/*.json`, per-zone `data/zones/*.json`, and `maps/*.tmj` files plus every `localStorage` save payload (`src/core/persistence.ts`) are validated via **Zod** (`safeParse` for saves), with automated unlock-aware BFS map-reachability and patrol-waypoint walkability checks in `tests/zoneIntegrity.test.ts`.
- **Automated Quality Gates:** CI enforces `npm audit --audit-level=high`, `npm run check:hygiene` (core purity, zero-`innerHTML` & zero-raw-dice in `src/ui/`, no-BOM JSON, `CHANGELOG.md` version sync), `npx tsc --noEmit`, `npm test`, `npm run build`, and CodeQL SAST.

---

## 7. Future Direction (`0.23.0`+)

- **Chapter 3 & Environmental Variety:** New outdoor/daylight terrain palettes, Chapter 3 regions authored via Tiled, and new construct archetypes.
- **Tooling & Regression Coverage:** ESLint/Prettier CI formatting gates plus expanded save-migration regression fixtures.
