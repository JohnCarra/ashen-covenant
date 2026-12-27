# Ashen Covenant — Game Design Document

*Synced with release `0.31.1`.*

---

## 1. Core Pillars
1. **Grounded Medieval Alchemy-Meets-Feudalism:** Artificers, Soul-Breath, living clay/ash warbeasts, and rusted iron strongholds across *The Ashen Marches*.
2. **Soul-Breath Binding Economy:** Summoning constructs permanently reserves max Soul-Breath capacity until the construct is unbound (full refund) or slain (capacity released, current Breath not refunded).
3. **Forbidden Vials & Unstable Ash Relics:** Ancient alchemical vials and 6 inspectable **Unstable Ash Relics** (`data/relics.json`, `src/core/relics.ts`) across exploration/combat zones offer a permanent **Absorb** (Soul-Breath, Power, skills, or combat bonuses at `+15`–`+25` Corruption) vs. **Seal** (`+5` Order, XP, and faction respect at `0` Corruption) choice. Four Corruption tiers (**Unblemished** `0–14`, **Ashen** `15–39`, **Frayed** `40–69`, **Consumed** `70–100`) drive NPC dialogue reactivity (`minCorruption`/`maxCorruption`), warp select calm choices into `[Ash-Warped]` outbursts (`corruptionHijack`), and shape the campaign's epilogue.
4. **Rival Factions, Reputation & Formal Allegiance:** Three major political powers (**The Iron Covenant** — Order/Loyalist, **The Ashbound** — Rebel/Outlands, **The Free Artificers** — Pragmatist/Guild) alongside five regional civil-war houses, modeled with `-100..+100` standing, five reputation tiers (*Hostile*, *Suspicious*, *Neutral*, *Trusted*, *Allied*), cross-faction rival ripples, a global **Order vs. Rebel** alignment axis, and irreversible formal allegiance locking.

---

## 2. Campaign Structure & 3-Act Main Storyline (Implemented)

A 3-Act, 11-zone campaign across **The Ashen Marches** and the **Daylight Outlands**, opening with a 3-slide Indentured Apprentice prologue (`data/story.json`) and lore-backed Zone/Act transition screens (`data/transitions.json`), connected via both `data/worldMap.json` and direct multi-exit zone portals (`targetSpawnId` arrival points in `src/core/travel.ts`), with persistent per-zone snapshots (defeated hostiles, Fog of War, drained pedestals, opened chests, NPC routines, hostile towns) and the 3-Act main quest **"The Indenture & The Fractured Seal"**:

- **Act I — The Broken Kilns:** Begin in *Apprentice Quarters* with **Taskmaster Brann**'s class-reactive opening and first 3-way faction/order choice, escape *The Ash-Foundry Cellar* and *Foundry Courtyard*, and uncover that the Master Binding Seal was deliberately shattered.
- **Act II — The Price of Freedom:** Push through *Warden's Gate* and reach *Ashfall Outpost*, weighing rival offers from Iron Covenant, Ashbound, and Free Artificers envoys to clear or burn your indenture mark.
- **Act III — The Outlands Threshold:** Rally survivors at *Ash-Gate Camp*, march across the Outlands threshold (*The Ashen Causeway* / *Cinderwood Ruins*), and swear formal allegiance to lock your path.

| # | Zone | Act / Chapter | Highlights |
| --- | --- | --- | --- |
| 0 | **Apprentice Quarters** (`12×12`) | Act I · Intro | Non-combat starting dormitory (`isTown: true`, `lighting: "dungeon"`), **Taskmaster Brann** (class-reactive intro + first 3-way faction/order choice), inspectable Apprentice Footlocker with supplies & ledger note, eastern descent into the Cellar |
| 1 | **The Ash-Foundry Cellar** (`30×30`) | Act I · Ch. 1 | Starting dungeon, tutorial quests (*Awaken the Clay* onward), Magister Veylan dialogue, Forbidden Vial pedestal |
| 2 | **Foundry Courtyard** (`20×20`) | Chapter 1 | Outer ash-yard skirmishes against Iron Wardens and Vigil Arbalest, **Warden-Envoy Brenna** (Crown's Vigil), second Forbidden Vial pedestal |
| 3 | **Ash-Gate Camp** (`14×14`) | Early Hub | Twilight starter refuge (`isTown: true`, `lighting: "twilight"`) right off Foundry Courtyard: bonfire auto-rest, Quartermaster Cora, Field Smith Hal + salvaged Forge, patrolling Sentry Dorn, wandering survivors with ambient barks, and a closed Supply Shack |
| 4 | **The Smuggler's Alcove** (`14×14`) | Side Vault | Optional Tiled contraband vault with lever portcullis, locked door, traps, field anvil, and patrolling smugglers |
| 5 | **Warden's Gate** (`20×20`) | Chapter 1 | Fortified gatehouse finale guarded by boss **Gate-Captain Varek**, plus **Hearth-Keeper Maren** (Free-Hearth) |
| 6 | **The Sunken Cistern** (`22×22`) | Chapter 2 | Flooded stone aqueduct, veteran guards, drowned loot vaults, **Factor Cassian** (Silver Ledger), and vial pedestal |
| 7 | **The Crucible Sanctum** (`22×22`) | Chapter 2 | Inner ritual chamber culminating in boss **Arch-Warden Malakor** (dedicated boss sprite), unlocking Chapter 3 (*Ashfall Outpost* & the Daylight Outlands) without cutting the campaign short |
| 8 | **Ashfall Outpost** (`20×20`) | Chapter 3 Hub Town | Sunlit 4-building daylight settlement (`isTown: true`, `lighting: "daylight"`) with outdoor auto-reveal, **The Smithy** (Smith Brann + Forge + backroom coffer), **Trading Post** (Quartermaster Elara + strongbox), **Envoy Hall** (Envoy Kaelen + explicit Final Decree climax + sealed records chest), **Gatehouse / Training Yard** (Master Torin, patrolling Town Guards, strolling Townsfolk), and 3 named border exits |
| 9 | **The Ashen Causeway** (`20×20`) | Chapter 3 Outlands | Daylight border highway with patrolling sentries, lever-latched checkpoint gate, and road traps |
| 10 | **Cinderwood Ruins** (`20×20`) | Chapter 3 Outlands | Sun-bleached ruined outpost with Acid/Snare hazards, field Forge, contraband Sunstone Slag / Marrow Crystal stashes, and elite outdoor raiders |

---

## 3. Playable Classes & Progression

Character creation lets players choose a name, pick one of three archetypes, allocate 3 starting Attribute Points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and select 4 starting skills from 7:

- **Artificer (Binder):** 75 HP, 150 Max Soul-Breath, 7 AP/turn, +12 combat regen — largest Soul-Breath pool for fielding construct squads.
- **Iron-Warden (Guardian):** 110 HP, 80 Max Soul-Breath, 7 AP/turn, +8 combat regen — +2 natural armor, 3-AP armor-piercing melee strikes (+2 armor penetration), 1-tile Combat Stride per round, and protective wards.
- **Ash-Hexer (Agent):** 85 HP, 130 Max Soul-Breath, 6 AP/turn, +10 combat regen — +3 bonus spell damage and +2 Persuasion & Lore for dialogue checks.

### Progression, Gear, Gold, Quests & Civil War Endings
- **Leveling, Mechanics & Leadership Skills:** Defeating hostiles, disarming traps, and completing quests grant XP and levels (+2 Attribute Points per level). The player's **Mechanics** rating scales from class bonus, Guile attributes/relics, trained ranks, and level (+1 every 2 levels) to pick locked doors, passively spot nearby traps within 2 tiles, and disarm hazards for bonus XP (`src/core/interactivity.ts`). The player's **Leadership** rating scales similarly from class bonus (`Iron-Warden` +1, `Ash-Hexer` +1), Guile, level, and Master Torin's Skill Trainer ranks (`src/core/skills.ts`), unlocking 6 `[Leadership X]` diplomatic choices across Chapters 1–3 to pacify patrols peacefully, calm rogue constructs, and negotiate extra Gold/XP/standing.
- **Gear, Forge Crafting & Paper-Doll Inventory:** 27 handcrafted items (18 equipment items across `weapon`, `armor`, and `relic` slots—including forgeable gear, Chapter 2 rares *Crucible Edge*, *Sanctum Aegis Plate*, *Heart of the Kiln*, and 3 exclusive faction reward items *Justiciar's Oath-Halberd*, *Hearthbound Ward-Mantle*, and *Arbiter's Silver Seal*—5 consumables including **Crimson Draught**, **Aether Vial**, and thrown tactical bombs, plus 4 crafting reagents), equipped via the visual Paper-Doll Character & Gear modal (`I`) or forged at interactive **Anvils/Forges** (`src/core/crafting.ts`, `data/recipes.json`).
- **Gold & Faction-Aware Merchants/Trainers:** Seeded enemy drops, loot chests, Buy/Sell Merchant modals (`src/core/trade.ts`, `src/ui/shopModal.ts`), and Skill Trainers (`src/core/towns.ts`) applying faction reputation tier modifiers (`-15%` Allied, `-10%` Trusted, `0%` Neutral, `+20%` Suspicious, and Hostile service refusal) plus faction-gated specialty stock and training options (preserving regional **Silver Ledger** rates in Chapters 1–2).
- **Competing Faction Quests, Main Quest Spine & Formal Allegiance Lock:** 18 auto-tracking quests (`src/core/quests.ts`), including the 3-Act main storyline (*The Indenture & The Fractured Seal* — Acts I–III with multi-stage tracking), 4 regional civil-war decrees (*The Iron Decree*, *The Liberation Pact*, *The Silver Charter*, *The Ash Sovereign's Claim*), and 3 mutually exclusive major-faction allegiance oaths (*Oath of the Iron Covenant*, *Pact of the Ashbound*, *Charter of the Free Artificers*) driven by faction envoys and town encounters across *Ashfall Outpost* and *Ash-Gate Camp*. Swearing formal allegiance requires `Trusted` (`15+`) standing, permanently turns rival faction(s) Hostile, and locks out rival allegiance paths.
- **Branching Campaign Endings, Modular Epilogue Slide Deck & Post-Ending Continuation (`src/core/endings.ts`, `src/core/epilogue.ts`, `data/epilogue.json`):** Defeating Arch-Warden Malakor unlocks Chapter 3 cleanly instead of ending the run prematurely. Once the player explicitly confirms their **Final Decree** with Envoy Kaelen in *Ashfall Outpost*, `resolveCampaignEnding(session)` and `assembleModularEpilogue(session, epilogueCatalog)` deterministically build a 4–5 slide **Modular Epilogue Slide Deck** (Next / Previous / progress dots / Return to Title / **Continue Exploring**) reflecting Sworn Faction Allegiance, the Indenture Seal's fate, Corruption Tier (`unblemished` through `consumed`), Marches outcomes, and Unstable Ash Relic choices.

---

## 4. Persistent Leveling Constructs & Targeted Summon Placement

- **Capacity Locking, Leveling & Re-absorb (`src/core/binding.ts`):** Every bound construct locks its Soul-Breath cost in `reservedSoulBreath` against `maxSoulBreath`, capped at `10` active constructs. Active constructs persist across multi-exit and World Map travel (spawning on nearest walkable open tiles via closed-door-safe BFS), share combat XP (`75%` share), level up deterministically (`+12 Max HP`, `+2 Attack`, `+1 Defense`, full HP restore), auto-heal in friendly Hub Towns, and can be cleanly **Re-absorbed** (`dismissConstruct`) to reclaim locked Soul-Breath.
- **Construct Roster (6 Archetypes):**
  - **Hound of Clay** (25 Soul-Breath) — Agile melee striker.
  - **Lantern Wisp** (30 Soul-Breath) — Ranged cinder-caster.
  - **Ironback Boar** (50 Soul-Breath) — Armored frontline bruiser.
  - **Ash Golem** (65 Soul-Breath, Level 2 unlock) — Heavy siege construct with dedicated custom sprite.
  - **Obsidian Sentinel** (75 Soul-Breath, Level 3 unlock) — Tier 4 armored monolith with Seismic Slam stun pressure.
  - **Cinder Weaver** (70 Soul-Breath, Level 3 unlock) — Tier 4 ranged caster inflicting Acid via Caustic Bolt.
- **Targeted Placement (`0.17.0`):** Selecting a construct to shape enters interactive placement mode, highlighting valid walkable summon tiles around the caster (`getValidSummonTiles`) so players click the exact tactical tile to spawn on (or cancel with Right-Click / `Esc`).

---

## 5. Tactical Isometric Combat, Camera & Presentation

- **Seamless Mode Switching:** Real-time 4-directional BFS exploration with shared party Fog of War transitions automatically into turn-based AP combat when hostiles enter sight (or manually via `F`).
- **Skills, Melee Reliability, Tactical Statuses & Telegraphs:** 7 skills (`Melee Strike`, `Cinder Bolt`, `Mend Construct` healing + *Acid*/*Snare* cleanse, `Shatter Hex` 5-tile cross AoE + *Shattered*, `War-Ward` + *Warded*, `Blight Dart` once-per-turn toxic shot + *Acid*, and `Vanguard Lunge` range-3 armor-piercing gap-closer) paired with melee `+5` accuracy reliability, near-miss **Glancing Blows** (50% post-armor damage, min 1), **Combat Stride**, throwable tactical bombs (*Corrosive Acid Flask*, *Kiln Concussion Bomb*, *Cinder-Web Bolas*), and deterministic **Acid** (start-of-turn DoT + armor reduction), **Stun** (turn-skip), and **Snare** (root allowing attacks/spells) conditions, rendered with hotbar hover range/LoS grids (`getSkillRangeTiles`), Bresenham wall LoS, plain-English target damage pills (zero raw dice notation in UI), status badges/icons, and spell VFX.
- **Interactive Dungeon Mechanics, Forges & Living Patrols (`0.21.0`–`0.22.0`):** Zones support optional `doors`, `levers`, `traps`, `forges`, and enemy `aggroRadius` / `patrolRoute` authored in JSON or Tiled object layers (`scripts/import-tiled.mjs`). Closed doors block movement, summon placement, Fog of War, and ranged Line of Sight until unlocked via keys, Mechanics checks, or linked levers; armed traps trigger damage and status effects (`burn`, `poison`, `snare`, `blast`); Forges open Peace-mode anvil crafting; patrolling enemies step along ping-pong waypoints in Peace Mode and engage Combat with alerts when the party enters their `aggroRadius` with clear LoS. All states persist across saves and zone travel.
- **PixiJS v8 WebGL Renderer, Dynamic Lighting, 2.5D Depth & 360° Camera (`0.30.0`–`0.31.1`):** 2:1 isometric PixiJS v8 WebGL scene graph (`groundLayer`, `ySortedEntitiesLayer`, `vfxLayer`, `lightingLayer`, `worldOverlayLayer` rendered strictly above lighting) with HiDPI pixel-art locking (`resolution <= 2`, `autoDensity`, `antialias: false`, `roundPixels: true`, `Filter.defaultOptions.resolution = "inherit"`, pre-load nearest scaling, CSS `image-rendering: pixelated`), integer-rounded camera coordinates & crisp zoom presets (`100%`, `150%`, `200%`), explicit zone-transition VRAM teardown, cool-slate per-zone lighting presets (`data/lighting.json`, `src/core/lighting.ts`) with non-bleaching warm amber lights, zero-asset 2.5D depth (soft elliptical contact shadows, flattened `scaleY = 0.5` isometric selection rings, recessed water lips + animated shimmer, deterministic per-tile tint jitter + wall/pillar base AO, radial screen-edge vignette), GPU additive/screen combat bloom, Corruption-tier `ColorMatrixFilter` grading (bypassed at `unblemished` Corruption), pooled ambient particles, optional furnace heat shimmer, compact collapsible Combat Log and consolidated DOM-only **System Menu** drawer (`Effects: High / Reduced` scaling ambient darkness, filters, shimmer, and particles), 2-tier occlusion-fading walls, and a pure 360° pan/zoom camera (`src/render/camera.ts`).
- **Art, Data-Driven Animations & File-Backed CC0 Audio (`0.31.0`):** Offline Python + Pillow pipeline (`scripts/slice_assets.py`) produces 69 normalized PNGs (`public/assets/manifest.json`), wired into a Zod-validated PixiJS v8 frame-animation pipeline (`data/animations.json`, `src/render/animationPipeline.ts`, `animationSpeed = fps / 60`, nearest-neighbor pixel locking, explicit zone VRAM teardown, and seamless static-sprite + procedural lunge/bob fallback for unconfigured entities). Audio is powered by a file-backed CC0 Web Audio engine (`data/audio.json`, `src/audio/soundEngine.ts`) bundling 49 curated `.ogg` SFX and per-zone looping ambience beds with multi-variant selection, ±5% pitch/gain jitter, smooth zone crossfading, procedural synth fallback, and a persisted DOM-only **Audio Mixer** (Master / SFX / Ambience / Mute).

---

## 6. Architecture & Technical Guarantees

- **Living Hub Towns, Dynamic NPC AI, Throttled Barks, Crime/Theft & Skill Trainers (`0.23.0`–`0.29.0`, `src/core/towns.ts`, `src/core/townAI.ts`):** Friendly `isTown: true` outdoor settlements (`daylight`/`twilight`) automatically reveal exterior streets and building facades while keeping closed interior rooms hidden until doors open, restore party HP, active construct HP, and Soul-Breath on entry, and animate role-distinct NPCs (`blacksmith`, `merchant`, `trainer`, `guard`, `envoy`, `townsfolk`, `elder`, with drop-in `public/assets/npcs/<spriteId>.png` overrides) along deterministic Peace-mode waypoint routines and wander radii with 18–30s per-NPC bark cooldowns, a global cap of 1–2 active bubbles, proximity gating, zero Chronicle spam, and strict quest-marker gating (`getNpcQuestMarker`). Owned chests (`isOwned: true`) run a Line-of-Sight witness check across living town NPCs (respecting walls and closed doors): unseen theft loots quietly, while witnessed theft triggers persisted town-wide hostility (`hostileTowns`), applies a faction standing penalty, suspends town routines, converts town NPCs into hostile combatants, and engages Combat Mode. Skill Trainers allow spending Gold in Peace Mode to train permanent skill ranks (`Mechanics`, `Leadership`, `Combat Mastery`, `Shaping Focus`) up to each skill's cap.
- **Modular Pure Core (`src/core/`):** 32 pure TypeScript modules (`session.ts`, `sessionShared.ts`, `binding.ts`, `classes.ts`, `combat.ts`, `constructs.ts`, `crafting.ts`, `dialogue.ts`, `dice.ts`, `endings.ts`, `epilogue.ts`, `factions.ts`, `grid.ts`, `interactivity.ts`, `items.ts`, `lighting.ts`, `patrol.ts`, `persistence.ts`, `progression.ts`, `quests.ts`, `relics.ts`, `rng.ts`, `skills.ts`, `story.ts`, `towns.ts`, `townAI.ts`, `trade.ts`, `travel.ts`, `worldMap.ts`, `zoneRegistry.ts`, `zoneSchema.ts`, `index.ts`) with zero DOM, Canvas, `pixi.js`, `AudioContext`, or `localStorage` imports.
- **Zod-Validated Data, Maps & Saves:** All `data/*.json`, per-zone `data/zones/*.json`, and `maps/*.tmj` files plus every `localStorage` save payload (`src/core/persistence.ts`) are validated via **Zod** (`safeParse` for saves), with automated unlock-aware BFS map-reachability, multi-exit target/spawn parity, and patrol-waypoint walkability checks in `tests/zoneIntegrity.test.ts`.
- **Automated Quality Gates:** CI enforces `npm audit --audit-level=high`, `npm run check:hygiene` (core purity, zero-`innerHTML` & zero-raw-dice in `src/ui/`, no-BOM JSON, `CHANGELOG.md` version sync), `npx tsc --noEmit`, `npm test`, `npm run build`, and CodeQL SAST.

---

## 7. Future Direction (`0.31.0`+)

- **Custom Outdoor Terrain Tiles:** Drop-in hand-painted outdoor terrain PNG tiles (`grass`, `dirt_road`, `timber_wall`, `ruined_wall`).
- **Tooling & Regression Coverage:** ESLint/Prettier CI formatting gates plus expanded end-to-end save-migration fixtures.
