# Ashen Covenant

[![CI](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml)
[![CodeQL](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml)
[![Deploy to GitHub Pages](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml)

A medieval fantasy turn-based isometric CRPG featuring construct binding, five-way faction politics, and tactical grid combat, built with a pure headless TypeScript simulation (`src/core/`), Zod-validated JSON content (`data/`) and saves (`src/core/persistence.ts`), custom isometric PNG art, a file-backed CC0 Web Audio engine with procedural fallback (`data/audio.json`), Vitest unit tests (`tests/`), and a full-viewport PixiJS v8 WebGL browser client bundled with Vite.

**Live Play (GitHub Pages):** https://johncarra.github.io/ashen-covenant/  
*(100% client-side static build — no backend, accounts, or tracking. Deploys automatically when PRs merge into `main`.)*

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Core Simulation | Pure TypeScript (`^7.1.2`, strict mode), Mulberry32 deterministic PRNG, Zod (`^4.6.7`) |
| Client & Build | PixiJS v8 (`8.24.0`, WebGL2 + nearest-neighbor pixel locking & Canvas fallback), Vite (`^8.4.5`), Web Audio API |
| Testing | Vitest (`^5.1.2`) + V8 coverage (`src/core/`), Playwright (`^1.66.1`, Chromium) browser E2E smoke tests |
| Art Pipeline | Python 3 + Pillow (`scripts/slice_assets.py`, `scripts/bake_2d_anims.py`) → 117 PNGs + 1 illustrated map JPEG (`maps/ashen_marches.jpg`), incl. 15 faction guards/constructs/banners, 12 `64×64` item icons, 20 combat `_attack` poses, 4 outdoor terrain tiles & 4 transparency-fixed biome tree sprites + 40 baked 4-frame idle strips (`public/assets/sprites/anim/`) + `public/assets/manifest.json` |
| CI/CD & Security | GitHub Actions (Node.js 24, SHA-pinned, parallel quality/E2E/build jobs), CodeQL (`security-extended`), Dependabot, `npm audit`, `npm run check:hygiene` |

---

## Current State (`0.38.0`)

`main` ships a playable **3-Act / Chapters 1–3** branching campaign across **The Ashen Marches** and the **Daylight Outlands**, opening with a 3-slide Indentured Apprentice prologue, playable *Apprentice Quarters* intro room, lore-backed Zone/Act transitions, and the main quest spine **"The Indenture & The Fractured Seal"**:

### Repository Snapshot
<!-- AUTO-STATS:START -->
| Metric | Count |
| --- | --- |
| Release Version | `0.38.0` |
| Playable Zones | 11 (30 NPCs) |
| Factions / Dialogues | 8 factions · 23 dialogue trees |
| Quests & Items | 18 quests · 32 items |
| Pure Core Modules | 32 modules (`src/core/`) · 28 Zod JSON files |
| Bundled Art Assets | 118 PNGs (62 sprites) |
| Automated Test Suites | 42 Vitest suites (`tests/`) |
<!-- AUTO-STATS:END -->

- **11 Playable Zones (Intro Quarters + Chapters 1–2 Under-Foundry + Early Starter Camp + Optional Side Vault + Chapter 3 Daylight Outlands):**
  0. *Apprentice Quarters* (`12×12`, Intro Room) — Authored in Tiled (`maps/foundry_quarters.tmj`); non-combat starting dormitory featuring **Taskmaster Brann** (class-reactive opening lines and the player's first 3-way faction/order choice), an inspectable Apprentice Footlocker with starter supplies and ledger note, and an eastern descent into *The Ash-Foundry Cellar*.
  1. *The Ash-Foundry Cellar* (`30×30`) — Tutorial dungeon, Magister Veylan encounter, and Forbidden Vial pedestal.
  2. *Foundry Courtyard* (`36×36`, overcast ash-sky) — Sprawling open-air ash-yard with a safe southern arrival courtyard (Warden-Envoy Brenna, Shaping Forge, supply crate), cover pillars, western shrine and eastern supply-yard flanking alleys, traps, and spaced Iron Warden / Vigil Arbalest tactical pockets guarding a second vial pedestal and the North Exit Gate.
     - *Ash-Gate Camp* (`36×36`, early twilight starter hub, **The Ashbound**) — Authored in Tiled (`maps/ash_gate_camp.tmj`); unlocks right off *Foundry Courtyard* after Chapter 1 with a central timber-palisaded camp core (bonfire auto-rest, Quartermaster Cora, Field Smith Hal + salvaged Forge, patrolling Sentry Dorn, wandering survivors with ambient barks, closed Supply Shack), an Ashbound Command Post / Garrison Yard with standing Ashbound banners, 4 static posted Ashbound sentries, and a stationed non-hostile Bound Pyre Reaver surrounded by an explorable wooded outer perimeter and northern weathered ruin stash.
     - *The Smuggler's Alcove* (`14×14`, optional side vault) — Authored in Tiled (`maps/smugglers_alcove.tmj`) and imported via `npm run import:tiled`; unlocks alongside *Foundry Courtyard* with a lever-controlled Iron Portcullis, a lockpickable Contraband Door, 2 disarmable traps, 2 smugglers, and 2 loot stashes.
  3. *Warden's Gate* (`20×20`) — Fortified gatehouse finale for Chapter 1 featuring boss **Gate-Captain Varek**.
  4. *The Sunken Cistern* — Flooded stone aqueduct with veteran guards, drowned vaults, and a vial pedestal.
  5. *The Crucible Sanctum* — Inner ritual chamber culminating in Chapter 2 boss **Arch-Warden Malakor** (with dedicated boss sprite), unlocking Chapter 3 (*Ashfall Outpost* & the Daylight Outlands).
  6. *Ashfall Outpost* (`46×46`, Chapter 3 Hub Town, **The Free Artificers**) — Spacious sunlit frontier settlement (`isTown: true`, `lighting: "daylight"`) with a central cobblestone town square, 4 standalone separated buildings surrounded by walkable alleys (**The Smithy** with Smith Brann + Forge + backroom coffer, **Trading Post** with Quartermaster Elara + strongbox, **Envoy Hall** with Envoy Kaelen + explicit Final Decree resolution + sealed records chest, and **Gatehouse / Training Yard** with Skill Trainer Master Torin), a banner-lined **Faction Command Plaza / Envoy Compound** guarded by 5 static posted Frontier Rangers and 2 stationed non-hostile constructs (Hearth-Ward Mastiff & Envoy Forge-Warden), closed-interior Fog-of-War secrecy, wide palisade gates, patrolling watch, strolling townsfolk, and explorable sunlit countryside approaches to South Arch, North Road, and East Trail.
  7. *The Ashen Causeway* (`40×40`, Chapter 3 Outlands) — Sprawling sunlit border highway with aggro-free arrival stretches, a fortified lever-latched checkpoint gate, a wooded western flanking bypass trail with hazards and stashes, and spaced patrol pockets.
  8. *Cinderwood Ruins* (`20×20`, Chapter 3 Outlands) — Sun-bleached ruined outpost with Acid/Snare hazards, a field Forge, contraband reagent stashes, and elite outdoor raiders.
  - Zones are stored as modular per-zone files (`data/zones/<zoneId>.json` + `data/zones/index.json`), connected via both the illustrated drag-to-pan Overworld Map (`M`, featuring painted biomes of *The Ashen Marches*, zoom controls, SVG routes, green Town/Cleared & red Hostile nodes, glowing amber Current marker, and dark quest-linked hover tooltips) and direct multi-exit zone portals (`targetSpawnId` placement), with persistent per-zone snapshots, Peace-mode living NPC routines (`src/core/townAI.ts`), post-ending **Continue Exploring** persistence, and hostile-town memory across travel and saves.
- **3 Playable Classes & Character Creation:** Custom naming, 3 starting Attribute Points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and 4 starting skills chosen from 7:

| Class | Archetype | Base HP | Max Soul-Breath | AP / Turn | Combat Regen | Specialty |
| --- | --- | --- | --- | --- | --- | --- |
| **Artificer** | Binder | 75 | 150 | 7 | +12 | Deepest Soul-Breath reserves for construct armies |
| **Iron-Warden** | Guardian | 110 | 80 | 7 | +8 | +2 natural armor, 3-AP armor-piercing melee, 1-tile Combat Stride, protective wards |
| **Ash-Hexer** | Agent | 85 | 130 | 6 | +10 | +3 bonus spell damage, +2 Persuasion & Lore |

- **Persistent Leveling Constructs, Standing-Gated Blueprints & Visual Binding Modal:** Capacity-locking Soul-Breath economy (`currentSoulBreath` / `reservedSoulBreath` / `maxSoulBreath`), active construct cap (`10`), persistent construct **Level / XP** progression (sharing combat XP with deterministic HP/Attack/Defense growth and full heal on level-up), cross-zone carry-over with closed-door-safe BFS arrival placement, friendly Hub Town construct auto-heal, **Re-absorb** (`dismissConstruct`) Soul-Breath refunds vs. death capacity-only release, interactive tile-targeted construct placement (`getValidSummonTiles`), a split categorized **Construct Binding** modal (`src/ui/bindingModal.ts`, 3 rows across `Vanguard`, `Cinder`, and `Aether`), a compact stacked `PARTY` portrait rail with quick `+ Shape` button, and **9 constructs**: **Hound of Clay** (25), **Lantern Wisp** (30), **Ironback Boar** (50), Level-2 **Ash Golem** (65), Level-3 **Obsidian Sentinel** (75) & **Cinder Weaver** (70), plus 3 Trusted-standing (`15+`) faction-exclusive constructs — **Forge-Warden Automaton** (`iron_covenant`, 60), **Hearth-Ward Mastiff** (`free_artificers`, 45), and **Pyre Reaver** (`ashbound`, 60).
- **Leadership Skill & Diplomatic Dialogue Checks (`src/core/skills.ts`, `src/core/dialogue.ts`):** Player **Leadership** rating scales from class bonus, Guile, level, and Master Torin's Skill Trainer ranks (displayed on the Character sheet, Trainer modal, and Journal), unlocking 6 `[Leadership X]` dialogue branches across Chapters 1–3 to pacify guards peacefully, calm rogue constructs, and negotiate extra Gold/XP/faction standing.
- **7 Skills, Melee Reliability & Tactical Statuses:** `Melee Strike`, `Cinder Bolt`, `Mend Construct` (heals & cleanses *Acid*/*Snare*), `Shatter Hex` (5-tile cross AoE + *Shattered* debuff), `War-Ward` (*Warded* mitigation buff), `Blight Dart` (once-per-turn caustic shot inflicting *Acid*), and `Vanguard Lunge` (range-3 armor-piercing melee gap-closer), paired with melee `+5` accuracy reliability, near-miss **Glancing Blows**, **Combat Stride**, deterministic **Acid** (start-of-turn DoT + armor reduction), **Stun** (turn-skip), and **Snare** (root allowing attacks/spells) conditions, plain-English tooltips, hotbar hover range/LoS grids, target damage pills, and spell VFX.
- **Forge / Anvil Crafting & Living Patrols (`src/core/crafting.ts`, `src/core/patrol.ts`):** Interactive **Forges** in *Foundry Courtyard* and *The Smuggler's Alcove* open a plain-English Forge Crafting modal combining 4 reagents (*Cinder Core*, *Tempered Ash-Steel*, *Vial of Corrosive Bile*, *Runed Band*), base gear, and Gold across 5 Zod-validated recipes (`data/recipes.json`) into upgraded equipment and throwable tactical bombs (*Corrosive Acid Flask*, *Kiln Concussion Bomb*, *Cinder-Web Bolas*). Patrolling enemies step along ping-pong waypoints in Peace Mode (respecting closed doors and obstacles) and trigger Combat Mode with alerts when the party enters their `aggroRadius` with clear Line of Sight.
- **Interactive Dungeon Mechanics & Mechanics Skill (`src/core/interactivity.ts`):** Closed doors block movement, summon placement, Fog of War, and ranged Line of Sight until unlocked via keys, Mechanics checks, or linked levers; moving within 2 tiles passively scans for armed traps in LoS; stepping on armed traps triggers damage and status effects (`burn`, `poison`, `snare`, `blast`), while clicking adjacent detected traps disarms them for bonus XP (with plain-English hover tooltips, procedural SFX, and full save/zone-snapshot persistence).
- **PixiJS v8 WebGL Isometric Renderer, 3-Tier Occluded Lighting, Actor Readability & 360° Camera (`0.30.0`–`0.34.0`):** Full-screen 2:1 PixiJS v8 (`preference: "webgl"`, HiDPI clamped `resolution <= 2`, `autoDensity: true`, `antialias: false`, `roundPixels: true`, pre-load `TextureStyle.defaultOptions.scaleMode = "nearest"`, `Filter.defaultOptions.resolution = "inherit"`, CSS `image-rendering: pixelated`) 6-layer scene graph (`groundLayer`, `tacticalFloorLayer` strictly below `ySortedEntitiesLayer` so movement grids, tile highlights, telegraphs, and `scaleY = 0.5` selection ellipses never draw over actors, `lightingLayer`, `vfxLayer`, and `worldOverlayLayer` strictly above lighting for HP bars, status badges, HUD-overlap-culled dark-pill world labels, quest markers, and popups) with pre-baked floor caching (deterministic ±4.5% per-tile tint jitter, deepened wall/pillar base AO, darkened wall cutaway tops, murky slate-teal water with recessed shoreline lips and firelight water glints), directional light-projected actor shadows, frustum culling, explicit zone-transition & resize VRAM teardown (`container.mask = null` before mask/texture disposal), 3-tier zone lighting (`data/lighting.json`, `src/core/lighting.ts`, `src/render/pixiLighting.ts`): full sunlit `"daylight"` (*Ash-Gate Camp*, *Ashfall Outpost*, *The Ashen Causeway*, *Cinderwood Ruins*) bypassing cave lightmaps and grimdark color washes with unified northwest sun shadows and 5–8% drifting procedural cloud shadows, open-air `"overcast"` ash-sky lighting (*Foundry Courtyard*, ~85% even visibility with soft directional shadows and warm brazier accents), and calibrated `"dungeon"` wall-occluded multiplicative lighting (cached 2D raycast visibility-polygon masks blocking walls/pillars/closed doors while casting crisp shafts through open doorways, readable cool-slate ambient floors `>= 0.35`, wide-radius braziers/forges with smooth multi-stop falloff, post-vignette batch-friendly `>= 70%` normal-blend actor readability lift with upper-torso wall-shadow sampling preserving warm firelight and immediate cutaway wall occlusion without floor spotlights, and map-bounds-clamped ambient particles with foreground wall-bleed containment), single-pass GLSL ES 3.0 dark-fantasy color-grading filter unified with Corruption-tier grading and optional furnace shimmer, pure 360° camera with integer-rounded screen origin and crisp zoom presets (`100%`, `150%`, `200%`), compact collapsible Combat Log + DOM-only **System Menu** drawer, 2-tier occlusion-fading walls, sequenced weapon-accurate combat animations (`src/render/combatAnimations.ts`), `Q`/`E` party cycling, and a double-tap unused-AP End Turn guard.
- **Progression, Gear, Gold & Quests:** XP leveling (+2 Attribute Points per level), **32 handcrafted items** (equipment across `weapon`, `armor`, and `relic` slots—including forgeable gear, Chapter 2/3 rares, and 3 exclusive faction rewards—consumables including **Crimson Draught**, **Aether Vial**, and throwable tactical bombs, plus crafting reagents), split **Visual Grid Paper-Doll Character & Gear** modal (`src/ui/inventoryModal.ts`, `src/ui/itemIcons.ts`) with framed icon equipment slots, 5-column filterable backpack grid, viewport-clamped dark hover tooltips, and icon-illustrated Buy/Sell merchant rows (`src/ui/shopModal.ts`), loot chests, seeded enemy drops, Gold economy with faction-standing merchant discounts/markups (`-15%` allied to `+20%` suspicious), and **18 auto-tracking quests** including 4 competing civil-war decrees and 3 major-faction allegiance oaths.
- **Prologue, Zone/Act Transitions & 3-Act Main Quest Spine (`0.28.0`, `src/core/story.ts`, `data/story.json`, `data/transitions.json`):** Post-character-creation 3-slide dark-ember **Prologue** with class-flavored narration, progress dots, and keyboard navigation (`Enter`/`Space`/`Escape`), lore-backed **Zone & Act Transition** overlays (first-visit readable with **Continue**, repeat-visit fast 650ms auto-fade with click-to-skip), and the 3-Act main storyline **"The Indenture & The Fractured Seal"** (*Act I: The Broken Kilns*, *Act II: The Price of Freedom*, *Act III: The Outlands Threshold*) tracked stage-by-stage in the Journal and tied directly into faction envoys and formal allegiance.
- **Factions, Reputation & Allegiance Engine (`0.27.0`, `src/core/factions.ts`, `data/factions.json`):** Three rival political powers (**The Iron Covenant** — Order/Loyalist, **The Ashbound** — Rebel/Outlands, **The Free Artificers** — Pragmatist/Guild) alongside five regional civil-war houses, with `-100..+100` standing, five reputation tiers (*Hostile*, *Suspicious*, *Neutral*, *Trusted*, *Allied*), cross-faction rival ripples, a global **Order vs. Rebel** axis (`-100..+100`), irreversible formal allegiance locking before Envoy Kaelen in *Ashfall Outpost*, tier-based vendor/trainer price modifiers (`-15%` Allied to `+20%` Suspicious) with Hostile refusal and faction-gated stock/training, three mutually exclusive allegiance quests, subtle faction tags on gated dialogue choices, a DOM-only **Factions & Allegiance** Journal tab, and **5 corruption-aware campaign endings** (`src/core/endings.ts`) rendered as multi-slide Victory Epilogues.
- **Unstable Ash Relics, 4-Tier Corruption Reactivity & Modular Epilogue Slide Deck (`0.29.0`, `src/core/relics.ts`, `src/core/epilogue.ts`, `data/relics.json`, `data/epilogue.json`):** Six hidden **Unstable Ash Relics** across exploration/combat zones offer a permanent **Absorb** (Soul-Breath, Power, skills, or damage at `+15`–`+25` Corruption) vs. **Seal** (`+5` Order, XP, and faction respect at `0` Corruption) choice in a DOM-only inspection modal. Four Corruption tiers (**Unblemished** `0–14`, **Ashen** `15–39`, **Frayed** `40–69`, **Consumed** `70–100`) unlock NPC reactivity (`minCorruption`/`maxCorruption`) and warp select calm dialogue choices into `[Ash-Warped]` outbursts (`corruptionHijack`). Completing the Final Decree launches a data-driven 4–5 slide **Modular Epilogue Slide Deck** assembled from sworn allegiance, Indenture Seal fate, Corruption tier, Marches outcomes, and relic legacy.
- **Custom Art, Outdoor Terrain Tiles, Biome Trees, Baked 2D Idle Strips & Weapon-Accurate Combat Feel (`0.31.0`, `0.33.0`–`0.35.0`):** 90 manifest-driven PNGs (including 14 dedicated enemy, construct, creature, boss, and town guard `_attack` poses, seamless 2:1 outdoor terrain tiles `grass`/`dirt_road`/`timber_wall`/`ruined_wall` integrated with wall-base AO, sun shadows, and 2-tier occlusion fading, and 4 transparency-fixed biome-weighted outdoor trees `ash_tree`/`pine_tree`/`oak_tree`/`cinder_snag` resolved deterministically by `(zoneId, x, y)`) plus 33 deterministically baked, foot-anchored 4-frame idle PNG strips (`scripts/bake_2d_anims.py`, `npm run bake:anims`, `public/assets/sprites/anim/`) driving a full-cast Zod-validated PixiJS v8 frame-animation registry (`data/animations.json`, `src/render/animationPipeline.ts`, `animationSpeed = fps / 60`, deterministic per-entity start-frame staggering, nearest-neighbor pixel locking & zone VRAM teardown), 4-way isometric facing (`front_left`, `front_right`, `back_left`, mirrored `back_right` for playable classes; clean horizontal facing flips for enemies, constructs, and strolling town NPCs), clamped `deltaMS / 1000` tile-to-tile walk interpolation with rhythmic step-hop, forward lean, pooled footstep dust puffs, and step-synced `.ogg` footsteps (`src/render/walkMotion.ts`), explicit weapon-accurate combat choreography (`src/render/combatAnimations.ts`: `thrust` linear halberd streaks, `crossbow` 110ms aim-lock + muzzle-offset bolts with arrival-strict recoil/hit-stop/SFX, `cleave` steel/flame crescents, `hammer` overhead slams + ground shockwaves, `bite` beast pounces, and `spell` cast flares + arrival-synced projectiles, plus rising ash/ember death dissolve effects respecting `Effects: Reduced`), and a file-backed CC0 Web Audio engine (`data/audio.json`, 53 curated `.ogg` SFX & per-zone looping ambience beds with `BiquadFilter`-shaped dry crossbow cues, variant selection, ±5% pitch/gain jitter, smooth zone crossfading, procedural synth fallback, and a DOM-only persisted **Audio Mixer**; see [CREDITS.md](CREDITS.md)).
- **Hardened Local Saves:** Backward-compatible `localStorage` Save / Load / New Game protected by strict **Zod `safeParse`** schema validation (`src/core/persistence.ts`).

### Feature Milestones
See [CHANGELOG.md](CHANGELOG.md) for detailed release notes across every version.

| Version | Milestone |
| --- | --- |
| `0.1.0` | Binding System (Soul-Breath locking, refunds, death release, Zod construct catalog) |
| `0.2.0` | Grid Combat (4-dir Manhattan/BFS, AP, side turns, Bresenham LoS, AoE, seeded PRNG) |
| `0.3.0` | Dialogue & Factions (5-way civil war, spillover, hysteresis, corruption, skill checks) |
| `0.4.0` | Playable Slice (*The Ash-Foundry Cellar*, enemy AI, Magister Veylan, `localStorage` saves) |
| `0.4.1` | CI & Security Hardening (SHA-pinned Actions, CodeQL, Dependabot, `npm audit`, `SECURITY.md`) |
| `0.5.0` | Full-viewport 2:1 Isometric Viewport, 30×30 cellar, Fog of War, Forbidden Vial pedestal |
| `0.6.0` | Data-driven Skills & Spells hotbar (`1`–`4`), tooltips, debuffs, spendable Breath regen, VFX |
| `0.7.0` | Title Screen, Class & Skill Creation, Intro Scroll, plain-English UI damage formatting |
| `0.8.0` | Crisp sprites, distinct class models, `Q`/`E` party cycling, unused-AP End Turn guard |
| `0.9.0` | Parchment Overworld Travel Map (*The Ashen Marches*), 3 zones, Day counter, persistent memory |
| `0.10.0` | Custom PNG art pipeline (`manifest.json`), pre-baked floor layer, frustum culling |
| `0.11.0` | XP leveling, loot chests, enemy drops, 3 gear slots, potions, construct AP rebalance, Ash Golem |
| `0.12.0` | Procedural Web Audio SFX, Gold economy, Buy/Sell merchant modal, active quest journal |
| `0.13.0` | Isometric skill range grids, hotbar hover previews, target pills, stacked occlusion-fading walls |
| `0.14.0` | Paper-doll Character & Gear modal, split dialogue portraits, linear progression & tutorial quests |
| `0.14.1` | Repo audit, BOM cleanup, `scripts/slice_assets.py`, updated metadata & GitHub templates |
| `0.15.0` | Uniform `128×104` sprite calibration, Chapter Two (*Sunken Cistern*, *Crucible Sanctum*), Arch-Warden Malakor, 3 rare items, 2 quests & Victory modal |
| `0.16.0` | 360° pan/zoom camera (`src/render/camera.ts`), modular `src/core/` domain split, full Zod `safeParse` save validation (`src/core/persistence.ts`), unified world-map unlocks |
| `0.17.0` | Dedicated **Ash Golem** & **Arch-Warden Malakor** sprites, interactive targeted construct summon placement (`getValidSummonTiles`) |
| `0.17.1` | CI/CD least-privilege hardening, automated `check:hygiene` gate, updated branch/tag workflow, security & project docs sync |
| `0.18.0` | Civil War Faction Envoys, standing/corruption conditional dialogue, mutually exclusive faction quests & exclusive rewards, standing-based merchant pricing, 5 corruption-aware campaign endings (`src/core/endings.ts`), and `npm run docs:sync` + changelog hygiene guard |
| `0.19.0` | Kinetic combat animations (`src/render/combatAnimations.ts`), class `attack`/`cast` poses, distinct enemy/construct/boss telegraphs & projectiles, silhouette hit-flashes, micro-screen-shake, summon materialization, death fades, beat-synced audio & sequenced enemy turns |
| `0.20.0` | Modular per-zone data split (`data/zones/<zoneId>.json` + `index.json`), Tiled isometric JSON importer (`npm run import:tiled`), optional bonus side vault (*The Smuggler's Alcove*), and automated BFS map-reachability & importer CI regression gates |
| `0.21.0` | Interactive dungeon mechanics (`src/core/interactivity.ts`): locked/keyed/lever doors with movement & LoS blocking, wall/floor levers, passive 2-tile trap detection, step-trigger status effects & disarm XP, Mechanics skill rating, Tiled `doors`/`levers`/`traps` layers, procedural SFX, and unlock-aware BFS CI validation |
| `0.22.0` | Forge/Anvil crafting (`src/core/crafting.ts`, `data/recipes.json`, reagents & crafted gear/bombs), deeper tactical statuses (**Acid** DoT + armor debuff, **Stun** turn-skip, **Snare** root + cleanse counterplay), living enemy patrol routes with LoS `aggroRadius` combat triggers (`src/core/patrol.ts`), Tiled `forges`/patrol importer support, Forge modal UI, status visuals, and procedural SFX |
| `0.23.0` | Hub Towns, Crime/Theft & Skill Trainers (`src/core/towns.ts`: auto-rest, LoS witness theft aggro + faction penalty, atomic `trainSkill`), multi-exit world graph (`targetSpawnId` + `isZoneCleared`), Daylight/Town tile palette & Tiled importer upgrade, 3 Chapter 3 Outlands `.tmj` zones (*Ashfall Outpost*, *The Ashen Causeway*, *Cinderwood Ruins*), top-tier Forge recipes, Skill Trainer modal, Town/Cleared World Map badges, and procedural SFX |
| `0.24.0` | Persistent leveling constructs (`src/core/binding.ts`: Level/XP sharing, stat scaling, `dismissConstruct` Re-absorb refund, closed-door-safe BFS arrival placement, friendly town construct auto-heal, Level-3 **Obsidian Sentinel** & **Cinder Weaver**), **Leadership** skill rating + Ashfall Skill Trainer + 6 `[Leadership X]` Chapters 1–3 dialogue checks, roster Level/XP UI, level-up/re-absorb bursts, procedural SFX, and legacy pre-`0.24.0` save migration |
| `0.25.0` | Living frontier towns & campaign pacing (`src/core/townAI.ts`: Peace-mode NPC routines, wander radius, talk-pause, hostility suspension & cooldown-gated ambient barks; friendly outdoor town auto-reveal keeping closed interiors hidden; rebuilt 4-building *Ashfall Outpost* & early twilight *Ash-Gate Camp* off *Foundry Courtyard*; sunlit daylight backdrop, role-distinct NPC sprites with PNG override hooks, strict quest-marker gating, floating speech-bark bubbles, decoupled Chapter 2→3 transition, explicit Final Decree trigger & persisted **Continue Exploring** mode) |
| `0.26.0` | Pixel-art overhaul: 22 new isometric PNG sprites preloaded via `manifest.json` & `src/render/assetLoader.ts` (`10` distinct `64×96` town NPCs eliminating duplicate town appearances across *Ashfall Outpost* & *Ash-Gate Camp*, `7` `96×96` daylight/town props — forge, market stall, bonfire, ash tree, boulder, supply crates, town gate — and `5` `96×96` construct & Outlands creature sprites for **Obsidian Sentinel**, **Cinder Weaver**, **Ash Stalker**, **Outlands Raider**, and **Bile Crawler**), calibrated bottom-center isometric anchoring with procedural fallbacks, Tiled prop GIDs 17–19, and asset integrity tests |
| `0.26.1` | NPC dialogue portrait resolution & top-aligned bust framing for all 17 town and frontier NPCs plus pixel-art elder fallbacks for non-town quest NPCs |
| `0.27.0` | Factions, Reputation & Allegiance Engine (`src/core/factions.ts`, `data/factions.json`): 3 rival political factions (**The Iron Covenant**, **The Ashbound**, **The Free Artificers**), `-100..+100` standing with 5 reputation tiers (*Hostile*/*Suspicious*/*Neutral*/*Trusted*/*Allied*), cross-faction rival ripples, global **Order vs. Rebel** axis, irreversible formal allegiance locking, faction-gated dialogue/quests/vendors/trainers with tier pricing & Hostile refusal across *Ashfall Outpost* & *Ash-Gate Camp*, DOM-only **Factions & Allegiance** Journal tab, standing-shift log feedback, and backwards-compatible save migration |
| `0.28.0` | Prologue, Intro Room, Zone Transitions & 3-Act Main Storyline (`src/core/story.ts`, `data/story.json`, `data/transitions.json`, `maps/foundry_quarters.tmj`): 3-slide Indentured Apprentice prologue with class-flavored lines, playable *Apprentice Quarters* starting room with **Taskmaster Brann** (class-reactive greeting + first 3-way faction/order choice) and Apprentice Footlocker, lore-backed Zone/Act transition overlays (first-visit Continue + repeat-visit quick fade), 3-Act main quest **"The Indenture & The Fractured Seal"** with stage checklists, and backwards-compatible `seenPrologue`/`visitedZones` save migration |
| `0.29.0` | Cellar Exit Gate fix, camp chatter/perf optimization, Unstable Ash Relics & Modular Epilogue (`src/core/relics.ts`, `src/core/epilogue.ts`, `data/relics.json`, `data/epilogue.json`): restored clickable `foundry_cellar` Exit Gate to *Foundry Courtyard*; enforced 18–30s per-NPC bark cooldowns, max 2 active bubbles, proximity gating, and backdrop/text-layout/HUD-sync optimizations in *Ash-Gate Camp* & *Ashfall Outpost*; added 6 Unstable Ash Relics (Absorb vs. Seal), 4 Corruption tiers, `minCorruption`/`maxCorruption`/`corruptionHijack` dialogue warping, and a 4–5 slide Modular Epilogue Slide Deck with backwards-compatible save migration |
| `0.29.1` | QA, Regression, Playwright E2E & CI/CD Hardening: full-campaign headless integration suite across all 3 faction paths × low/high Corruption (`tests/integration/campaignPaths.test.ts`), frozen legacy-save JSON fixtures (`tests/fixtures/saves/`, `tests/integration/saveMigration.test.ts`), map/transition/art/terminology hygiene guards (`scripts/check-hygiene.mjs`), Vitest V8 coverage thresholds (`npm run test:coverage`), Playwright Chromium E2E smoke suite (`tests/e2e/smoke.spec.ts`, `npm run test:e2e`), and parallel least-privilege GitHub Actions CI (`quality-and-tests`, `playwright-e2e`, `build-check`) |
| `0.30.0` | PixiJS v8 WebGL Renderer, Dynamic Zone Lighting & Atmospheric VFX Overhaul: migrated `src/render/` onto PixiJS v8 (`pixi.js@8.24.0`) with nearest-neighbor pixel locking, structured 5-layer scene graph, explicit zone-transition VRAM teardown, and `src/core/` `pixi.js` import guard; added Zod-validated `data/lighting.json` (`src/core/lighting.ts`, `src/render/pixiLighting.ts`) with 100% zone coverage, multiplicative ambient darkness, and flickering radial lights auto-bound to braziers, bonfires, forges, Exit Gates, player lantern, Ash Relics, and bound constructs; upgraded combat VFX and telegraphs to GPU additive/screen bloom, added Corruption-tier `ColorMatrixFilter` grading, pooled ambient particle emitters, furnace heat shimmer, and a persisted DOM-only **Effects: High / Reduced** toggle (`src/render/pixiEffects.ts`, `src/ui/hud.ts`) |
| `0.31.0` | Combat AP Balance, File-Backed CC0 Audio Engine & Data-Driven Animation Pipeline: tuned **Iron-Warden** melee economy (3-AP strikes, +2 armor penetration, 1-tile Combat Stride), added **Vanguard Lunge** gap-closer, melee `+5` accuracy + near-miss **Glancing Blows**, and 1-turn `blight_dart` burst guard locked by 3-turn balance simulation tests (`tests/combatBalance.test.ts`); replaced procedural-only audio with Zod-validated `data/audio.json` & 49 curated CC0 `.ogg` SFX/zone ambience clips (variant selection, ±5% jitter, smooth zone crossfading, procedural fallback, DOM-only Master/SFX/Ambience mixer & `CREDITS.md`); added Zod-validated `data/animations.json` & PixiJS v8 `AnimatedSprite` pipeline (`src/render/animationPipeline.ts`, `animationSpeed = fps / 60`, static-sprite fallback & zone VRAM teardown) with automated disk-existence hygiene guards |
| `0.31.1` | Visual Crispness, Lighting Depth & HUD Viewport Polish: locked PixiJS v8 HiDPI crispness (`resolution <= 2`, `autoDensity`, `antialias: false`, `roundPixels: true`, `Filter.defaultOptions.resolution = "inherit"`, pre-load nearest scaling, CSS `image-rendering: pixelated`), integer-rounded camera coordinates & crisp zoom presets (`100%`, `150%`, `200%`), tuned cool-slate shadow tints and non-bleaching warm amber lights (`data/lighting.json`, `src/render/pixiLighting.ts`), enforced `worldOverlayLayer` above `lightingLayer`, added zero-asset 2.5D depth (feathered contact shadows, `scaleY = 0.5` isometric selection rings, recessed water lips + animated shimmer, deterministic per-tile tint jitter + wall/pillar base AO, radial vignette, `Effects: Reduced` ambient darkness scaling), and tightened the HUD with a collapsible idle Combat Log, dark scrollbars, fixed `PARTY` header layout, and consolidated DOM-only **System Menu** drawer |
| `0.31.2` | True Multiplicative Dark-Fantasy Lighting, Grimdark Shader & Z-Order Fixes: split `tacticalFloorLayer` above `groundLayer` and strictly below `ySortedEntitiesLayer` (fixing see-through character Z-order) while keeping HP bars, dark-pill world labels, and popups in `worldOverlayLayer` above `lightingLayer`; upgraded `DynamicLightingSystem` to an offscreen half-res linear `RenderTexture` multiplicative lightmap (`renderer.render({ container, target, clear: true, clearColor })`) with restrained flame-core bloom and explicit resize/teardown VRAM cleanup; retuned `data/lighting.json` toward deeper midnight-slate/smoky-ash shadows; darkened murky slate-teal water + recessed lips + firelight water glints, darkened wall cutaway tops, and deepened wall/pillar base AO; added a single-pass GLSL ES 3.0 dark-fantasy color-grading filter unified with Corruption-tier grading (bypassed cleanly on `Effects: Reduced` or Canvas fallback), multi-frequency organic flame flicker, pooled rising brazier embers and drifting shadow mist, and fixed the `PARTY` panel left-edge portrait card clipping artifact |
| `0.32.0` | 2D Wall-Occluded Shadow Casting, Isometric Light Projection & True Daylight Mode: added pure headless 2D occluder-segment extraction (`extractOccluderSegments` covering walls, pillars, and closed doors), deterministic raycast visibility-polygon solver (`computeVisibilityPolygon`), and directional shadow vector math (`computeDirectionalShadowVector`, `computeDaylightSunShadowVector`) in `src/core/lighting.ts`; applied cached world-space PixiJS v8 visibility-polygon `Graphics` masks inside `DynamicLightingSystem` (rebuilding static masks only on zone load or door state change, dynamic masks only on tile movement, and detaching `container.mask = null` before disposal); flattened floor light gradients to 2:1 isometric ellipses (`scaleY = 0.5`), suppressed the player halo in lit/twilight/daylight areas while reserving a subtle warm torch for dark corridors, and upgraded character/construct/NPC shadows to skew away from active light sources; extended `data/lighting.json` with explicit `lightingMode` (`"dungeon"` / `"twilight"` / `"daylight"`) across all 11 zones, bypassed the cave lightmap and grimdark shader completely in sunlit `"daylight"` zones (*Ashfall Outpost*, *The Ashen Causeway*, *Cinderwood Ruins*), and added unified northwest angled sun shadows plus subtle 5–8% drifting procedural cloud shadows (bypassed on `Effects: Reduced` or Canvas fallback) |
| `0.33.0` | Automated 2D Idle Strip Baker, 4-Way Facing & Tactile Combat Feel: added idempotent Python 3 + Pillow strip baker (`scripts/bake_2d_anims.py`, `npm run bake:anims`) generating 33 crisp foot-anchored 4-frame idle PNG strips under `public/assets/sprites/anim/` (1px upper-torso exhale breathing with pinned feet, 1–2px float cycles for hovering `lantern_wisp`/`cinder_weaver`, and auto-detected ±12% emissive shimmer) and populated `data/animations.json` across the full 33-entity cast with deterministic start-frame staggering (`src/render/animationPipeline.ts`); wired 4-way isometric facing (`front_left`, `front_right`, `back_left`, mirrored `back_right`) for playable classes plus clean horizontal facing flips for enemies, constructs, and strolling town NPCs; added clamped `deltaMS / 1000` tile-to-tile walk interpolation (`src/render/walkMotion.ts`) with rhythmic step-hop, forward lean, pooled footstep dust puffs, and step-synced `.ogg` footsteps; upgraded `src/render/combatAnimations.ts` & `src/render/pixiRenderer.ts` to 4-phase combat choreography (windup pullback, `_attack`/`_cast` swap + GPU additive directional slash-arc/spell-smear sweeps, clamped 45–60ms melee/crit hit-stop freeze frames, crisp white silhouette hit-flashes, knockback recoil, and staggered rising ash/ember dissolve deaths respecting `Effects: Reduced` and Canvas fallback) |
| `0.33.1` | 3-Tier Zone Lighting Calibration, Actor Readability Floor & Map-Bounds Particle Cleanup: extended `LightingMode` (`"daylight"` / `"overcast"` / `"dungeon"` / `"twilight"`) across `src/core/lighting.ts`, `data/lighting.json`, and `scripts/check-hygiene.mjs`, moving *Ash-Gate Camp* to full sunlit `"daylight"` alongside Chapter 3 Outlands and *Foundry Courtyard* to open-air `"overcast"` (~85% even cool ash-sky visibility with soft directional shadows and localized warm brazier accents); calibrated `"dungeon"` cool-slate ambient floors (`>= 0.35`) and widened brazier/torch/forge radii (+40–50%) with smoother multi-stop falloff; clamped all drifting ambient particles and shadow mist strictly inside explored playable tile bounds (`src/core/lighting.ts`, `src/render/pixiEffects.ts`); eliminated boundary wall-top flame light bleed (`isFlameBloomOccludedByForegroundWall`); and enforced a batch-friendly `>= 68%` minimum actor readability brightness floor in dungeons without floor spotlight circles or broken wall/pillar occlusion (`src/render/pixiRenderer.ts`, `tests/lightingOcclusion.test.ts`) |
| `0.34.0` | Weapon-Accurate Attack Poses, Combat Choreography, Crossbow Audio & Readability Polish: extended `scripts/slice_assets.py` and `scripts/bake_2d_anims.py` to extract and wire 14 dedicated `_attack` poses across enemies, constructs, creatures, bosses, and town guards (83 normalized PNGs, 34 animated entities in `data/animations.json`); refactored `src/render/combatAnimations.ts` and `src/render/pixiRenderer.ts` around explicit `deltaMS`-clamped weapon choreography profiles (`thrust`, `crossbow`, `cleave`, `hammer`, `bite`, `spell`) with linear halberd thrust streaks, 110ms crossbow aim-lock + muzzle-offset bolts with arrival-strict recoil/hit-stop/SFX, flame greatsword cleaves, heavy warhammer/golem ground slams, and beast pounces; replaced cartoony ranged plucks and sword clangs with 6 curated CC0 Kenney `.ogg` crossbow release/hit/armor-deflect clips shaped via Web Audio `BiquadFilter` (`data/audio.json`, `src/audio/soundEngine.ts`); fixed unlit-corner actor silhouette crushing via post-vignette normal-blend readability lift (`>= 70%`) with upper-torso wall-shadow sampling; and added screen-space HUD-overlap culling/fading (`computeWorldLabelHudVisibility`) for floating world labels and exit signs |
| `0.35.0` | Custom Outdoor Terrain Tiles & Diverse Transparency-Fixed Trees: extended `scripts/slice_assets.py` to slice `outdoor_terrain` into seamless 2:1 isometric `grass`, `dirt_road`, `timber_wall`, and `ruined_wall` PNGs and fixed trapped interior white foliage holes (`remove_foliage_white_bg`) while slicing `outdoor_trees` into 4 calibrated `96×96` tree props (`ash_tree`, `pine_tree`, `oak_tree`, `cinder_snag`, 90 normalized PNGs in `manifest.json`); wired outdoor terrain tiles into the PixiJS v8 floor cache and bottom-center wall renderer with 2-tier occlusion fading, wall-base AO, and daylight directional sun shadows; added deterministic `(zoneId, x, y)` biome-weighted tree selection across *Ash-Gate Camp*, *Ashfall Outpost*, *The Ashen Causeway*, and *Cinderwood Ruins* with species-matched shadows and PNG pixel-alpha regression tests |
| `0.36.0` | Global Interior-White Sprite Transparency Fix, Large-Map Occluder Culling & Scaled Towns/Outlands: added connected-component interior pure-white background removal (`--clean-existing`, preserving shaded pixel art and bright emissive cores) in `scripts/slice_assets.py`, cleaned all sliced sprites/props/creatures/NPCs and rebaked all 34 idle strips under `public/assets/sprites/anim/`; added `filterOccluderSegmentsInRadius` AABB + circle-distance occluder culling in `src/core/lighting.ts`; scaled *Ash-Gate Camp* (`30×30`) and *Ashfall Outpost* (`40×40`) with standalone buildings, walkable alleys, and explorable wooded outskirts; scaled *Foundry Courtyard* (`36×36`) and *The Ashen Causeway* (`40×40`) with aggro-free scouting buffers (`>= 7` tiles clear of enemy `aggroRadius`) and flanking routes; added deterministic BFS walkable-tile save snapping in `src/core/persistence.ts` and automated transparency, occluder-culling, and arrival-buffer regression tests |
| `0.37.0` | Town/Camp Gate & Door Fixes, Illustrated Pannable Overworld Map & Visual Grid Inventory: removed detached `town_gate` arches in *Ashfall Outpost* (`maps/ashfall_outpost.tmj`, recompiled via `npm run import:tiled`), upgraded timber building doors in `src/render/pixiRenderer.ts` to 3D weathered wood plank doors flush with timber jambs/lintels, and added a Vitest floating-gate guard (`tests/zoneIntegrity.test.ts`); extended `scripts/slice_assets.py` to generate `public/assets/maps/ashen_marches.jpg` (`1600×900`) and 12 transparent `64×64` item icons (`public/assets/icons/item_*.png`); upgraded `src/ui/worldMap.ts` into a drag-to-pan, zoomable illustrated relief map with biome-aligned nodes, SVG route lines, color-coded status seals, and quest-linked dark hover tooltips; overhauled `src/ui/inventoryModal.ts` into a zero-`innerHTML` split Paper-Doll & 5-column visual icon-grid backpack with category filter tabs, viewport-clamped dark floating hover tooltips, item-icon resolver (`src/ui/itemIcons.ts`), and item icons in `src/ui/shopModal.ts` |
| `0.38.0` | Faction-Controlled Towns, Animated Faction Guards & Constructs, and Visual Binding Roster: sliced 15 faction PNGs (3 guards + 3 `_attack` poses, 3 faction constructs + 3 `_attack` poses, 3 standing banners) with 2D connected-component extraction and smoke/steam alpha un-matting (`scripts/slice_assets.py`), baked 4-frame idle/hover-shimmer strips across all 40 animated entities (`scripts/bake_2d_anims.py`, `data/animations.json`), and wired full weapon choreography profiles (`thrust`, `crossbow`, fiery `cleave`, `hammer`, `bite`, `spell`) and arrival-synced SFX; added 3 Trusted-standing faction constructs (`forge_warden_automaton`, `hearth_ward_mastiff`, `pyre_reaver`, total 9 across `vanguard`/`cinder`/`aether`) with pure unlock gating in `src/core/constructs.ts`; added `controllingFactionId` territory badges on Overworld Map tooltips and Zone Arrival banners; expanded *Ash-Gate Camp* (`36×36`, Ashbound) and *Ashfall Outpost* (`46×46`, Free Artificers) via `npm run import:tiled` with garrison plazas, faction banners, static posted guards with ideological barks, and stationed non-hostile constructs; overhauled the Binding (`Shape`) modal (`src/ui/bindingModal.ts`) into a split 3-category visual blueprint browser and upgraded the left `PARTY` sidebar into compact stacked portrait cards + quick `+ Shape` button |

---

## Roadmap

### Planned Next (`0.39.0`+)
- **Tactical QoL & Multi-Slot Saves:** Multiple named save slots with timestamps/previews, combat undo/confirm refinements, and faster turn pacing options.
- **Remaining Zone Scale-Up & Outlands Expansion:** Expand remaining compact dungeons and ruins (*Warden's Gate*, *The Sunken Cistern*, *The Crucible Sanctum*, *Cinderwood Ruins*) and add new frontier Outlands encounters.
- **Build Depth & Encounter Design:** Additional high-tier construct synergies, status-combo encounters, and elite boss mechanics.
- **Tooling & Writing Polish:** ESLint/Prettier CI formatting gates, expanded end-to-end save-migration fixtures, and narrative/dialogue polish pass.

---

## Controls & Hotkeys

| Input | Action |
| --- | --- |
| Click tile / unit | Move, attack, talk, open chest/pedestal/forge, toggle doors/levers, disarm detected traps, throw armed tactical bombs, select friendly unit, or confirm targeted construct summon placement |
| `1`–`4` | Select/arm skill slot `1`–`4` (player or selected construct) |
| `Esc` / Right-Click | Cancel skill targeting, cancel summon placement, or close open menu/modal |
| `Q` / `E` or `Tab` / `Shift+Tab` | Cycle between player and active bound constructs |
| `F` | Toggle Peace Mode / Combat Mode |
| `Space` | End Turn in Combat Mode *(double-tap guard if AP remains)*; advance Prologue or dismiss Zone Transition |
| `I` | Open/close Character & Gear modal (paper-doll) |
| `J` | Open/close Journal (Quests, Day, Gold & Factions) |
| `M` | Open/close Overworld Travel Map (*The Ashen Marches*) |
| `W` `A` `S` `D` / Arrow Keys | 360° pan camera |
| Middle-Mouse drag / Mini-map drag | 360° pan camera |
| Mouse Wheel / Mini-map zoom controls | Zoom camera |
| `C` | Re-center camera on the player |

---

## Architecture

```text
ashen-covenant/
├── src/
│   ├── core/               # Pure headless TypeScript simulation (32 modules; ZERO DOM/Canvas/PixiJS/Audio/Storage)
│   │   ├── binding.ts          # Soul-Breath capacity locking, bind/unbind/kill rules
│   │   ├── classes.ts          # Playable classes, attribute allocation, stat computation
│   │   ├── combat.ts           # Grid combat, AP, turns, LoS, AoE, Acid/Stun/Snare & hit/crit/armor math
│   │   ├── constructs.ts       # Zod schema & catalog for construct templates
│   │   ├── crafting.ts         # Zod recipe catalog, forge eligibility & atomic anvil crafting
│   │   ├── dialogue.ts         # Branching graph evaluator, corruption reactivity/hijacks, consequence tags & skill checks
│   │   ├── dice.ts             # Dice formula parser & deterministic roller
│   │   ├── endings.ts          # Deterministic corruption- & faction-aware campaign ending resolver
│   │   ├── epilogue.ts         # Modular 4–5 slide epilogue deck assembler (allegiance, indenture, corruption, marches, relics)
│   │   ├── factions.ts         # Reputation tiers, rival ripples, Order-vs-Rebel axis, allegiance lock & vendor terms
│   │   ├── grid.ts             # Coordinates, Manhattan distance, BFS pathing, Bresenham LoS
│   │   ├── interactivity.ts    # Doors, levers, traps, Mechanics skill checks, LoS/movement blocking & tooltips
│   │   ├── items.ts            # Equipment/consumable/reagent schemas, XP/level curve, gold & drops
│   │   ├── lighting.ts         # Zod zone lighting presets, sinusoidal flicker math & dynamic light auto-binding
│   │   ├── patrol.ts           # Peace-mode ping-pong enemy patrol stepping & LoS aggroRadius combat trigger
│   │   ├── persistence.ts      # Strict Zod safeParse save serialization & migration defaults
│   │   ├── progression.ts      # XP, leveling, attribute allocation, equipment, potions & tactical bombs
│   │   ├── quests.ts           # Quest schemas, rival lockout rules, tracking & reward formatting
│   │   ├── relics.ts           # Unstable Ash Relics catalog, 4 Corruption tiers & Absorb vs. Seal mechanics
│   │   ├── rng.ts              # Deterministic Mulberry32 PRNG
│   │   ├── session.ts          # Top-level GameSession orchestration & targeted summon placement
│   │   ├── sessionShared.ts    # Shared session types, snapshots, and pure helper utilities
│   │   ├── skills.ts           # Skill schemas, range/LoS grid helper, plain-English formatters
│   │   ├── story.ts            # Prologue slides, 3-Act headers, zone transition metadata & first-visit tracking
│   │   ├── towns.ts            # Hub town auto-rest, LoS witness theft aggro, Skill Trainers & tooltips
│   │   ├── townAI.ts           # Peace-mode NPC routines, wander strolling, talk-pause & ambient barks
│   │   ├── trade.ts            # Gold economy, standing price modifiers & buy/sell transactions
│   │   ├── travel.ts           # Zone transitions, multi-exit targetSpawnId travel, isZoneCleared & zone memory
│   │   ├── worldMap.ts         # Overworld node schemas, unlock predicates & catalog
│   │   ├── zoneRegistry.ts     # Pure per-zone manifest validator & ordered list assembler
│   │   ├── zoneSchema.ts       # Dependency-free Zod zone schemas (shared by core & Node tooling)
│   │   └── index.ts            # Public core barrel export
│   ├── data/               # Bundler-side data loaders (zoneData.ts via import.meta.glob)
│   ├── render/             # PixiJS v8 WebGL isometric renderer, frame animations, dynamic lighting, GPU VFX, camera & asset loader
│   │   ├── animationPipeline.ts, assetLoader.ts, camera.ts, canvasRenderer.ts, combatAnimations.ts,
│   │   ├── isoProjection.ts, minimapRenderer.ts, pixiEffects.ts, pixiLighting.ts,
│   │   ├── pixiRenderer.ts, pixiTextures.ts, sprites.ts, walkMotion.ts
│   ├── ui/                 # Safe zero-innerHTML HUD, binding modal, audio mixer, split paper-doll grid inventory, item icons, shop, title, transitions & illustrated pannable world map
│   │   ├── bindingModal.ts, hud.ts, inventoryModal.ts, itemIcons.ts, shopModal.ts, titleFlow.ts, transitionOverlay.ts, worldMap.ts
│   ├── audio/              # File-backed CC0 Web Audio engine + procedural fallback (audioManifest.ts, soundEngine.ts)
│   ├── main.ts             # Application loop, input wiring, save/load integration
│   └── styles.css          # Medieval wrought-iron & parchment UI styling
├── data/                   # Zod-validated UTF-8 (no BOM) JSON game data
│   ├── animations.json, audio.json, classes.json, constructs.json, dialogue.json, epilogue.json, factions.json,
│   ├── items.json, lighting.json, quests.json, recipes.json, relics.json, skills.json, story.json, transitions.json, worldMap.json
│   └── zones/              # Modular per-zone JSON files (<zoneId>.json) + ordered index.json manifest
├── maps/                   # Tiled isometric JSON source maps (*.tmj) & tileset mapping guide (README.md)
├── public/assets/          # 90 bundled PNGs + manifest.json (creatures, icons, npcs, props, sprites, tiles, vfx)
├── scripts/
│   ├── bake_2d_anims.py    # Idempotent Pillow 4-frame idle strip baker & animations.json populator (npm run bake:anims)
│   ├── check-hygiene.mjs   # Automated CI/local check for src/core purity, UI safety, JSON/zone BOMs & changelog sync
│   ├── import-tiled.mjs    # Validated Tiled (.tmj/.json) isometric map importer (npm run import:tiled)
│   ├── sync-docs.mjs       # Auto-updates README.md AUTO-STATS snapshot from live repo data
│   └── slice_assets.py     # Offline Pillow sprite-sheet slicer & manifest generator (reads raw_assets/)
├── tests/                  # Vitest unit, map-reachability (zoneIntegrity) & importer integration suites
├── docs/                   # Game Design Document (GDD.md)
├── features/               # Versioned feature specs (overview.md, questions.md, todos.md)
├── .agents/                # Mandatory feature-branch, PR & release workflow rules
├── .github/                # CI, CodeQL, Pages workflows, Dependabot, templates, CODEOWNERS
├── CHANGELOG.md            # Versioned release history
└── SECURITY.md             # Security policy, threat model & CI/CD controls
```

### Design Invariants (Enforced in CI)
- **`src/core/` purity:** Zero DOM, Canvas, `pixi.js`, `AudioContext`, or `localStorage` imports; state is immutable and JSON-serializable (`npm run check:hygiene`).
- **Safe plain-English UI:** `src/ui/` enforces zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` sinks and formats combat math into readable ranges with zero raw dice notation like `2d6+4` (`npm run check:hygiene`).
- **Validated data, maps & saves:** All `data/*.json`, `data/zones/*.json`, and `maps/*.tmj` files are UTF-8 (no BOM) and validated with **Zod**; `tests/zoneIntegrity.test.ts` runs automated BFS flood-fill reachability checks across every registered zone in CI; `localStorage` saves pass strict **Zod `safeParse`** deserialization in `src/core/persistence.ts`.

---

## Local Development

**Requirements:** Node.js `24+` (matching CI), npm.

```bash
npm ci                 # Clean install from package-lock.json
npm run dev            # Start local Vite dev server
npm run check:hygiene  # Run src/core purity, src/ui DOM/dice, JSON BOM & changelog sync checks
npm run docs:sync      # Refresh dynamic AUTO-STATS snapshot in README.md
npm run bake:anims     # Bake 4-frame pixel-crisp idle strips into public/assets/sprites/anim/ & update data/animations.json
npm run import:tiled -- <input.tmj> <zoneId> [--dry-run]  # Convert a Tiled isometric map into data/zones/<zoneId>.json
npm run typecheck      # Run strict TypeScript check (tsc --noEmit)
npm test               # Run Vitest unit & integration test suites
npm run test:watch     # Run Vitest in watch mode
npm run test:coverage  # Run Vitest with V8 coverage report & src/core/ thresholds
npm run test:e2e       # Run Playwright Chromium E2E smoke tests against dist/ (run npm run build first)
npm run build          # Type-check + build production bundle into dist/
npm run preview        # Preview the production dist/ build locally
```

### Authoring Maps with Tiled
Isometric source maps live in `maps/*.tmj` and compile into `data/zones/<zoneId>.json` (registered in `data/zones/index.json`). See [maps/README.md](maps/README.md) for the `ashen_terrain` tile GID mapping and object-layer schema (`spawns`, `npcs`, `chests`, `enemies`, `doors`, `levers`, `traps`, `forges`).

```bash
npm run import:tiled -- maps/smugglers_alcove.tmj smugglers_alcove --dry-run  # Validate only
npm run import:tiled -- maps/smugglers_alcove.tmj smugglers_alcove            # Write & register
```

### Regenerating Art Assets
Source sprite sheets live in `raw_assets/` (gitignored) with stems `playable_classes`, `npcs_constructs`, `dungeon_tiles_props`, and `skills_vfx` (`.png`/`.webp`/`.jpg`). With Python 3 and Pillow installed:

```bash
python scripts/slice_assets.py
```

This normalizes PNGs into `public/assets/` and regenerates `public/assets/manifest.json`.

---

## Contributing, Workflow & Security

- **Feature Workflow:** Follow [.agents/rules/feature-workflow.md](.agents/rules/feature-workflow.md) — every feature lives in `features/<version>-<short-slug>/` (`overview.md`, `questions.md`, `todos.md`) on a matching branch bootstrapped from `main`.
- **Branch Protection & PRs:** Never push or merge directly to `main`. Open a Pull Request and merge only after required checks pass:
  - `Quality, Coverage & Audit` (`ci.yml`)
  - `Playwright Browser E2E (Chromium)` (`ci.yml`)
  - `Production Build & Bundle Summary` (`ci.yml`)
  - `Analyze (javascript-typescript)` (`codeql.yml`)
  - `Analyze (actions)` (`codeql.yml`)
- **Release Cleanup & Tags:** Keep GitHub's *"Automatically delete head branches"* enabled, prune merged branches locally, and archive completed minor milestones with annotated Git tags (`v0.x.0`).
- **SHA-256 Git Format:** This repository uses **SHA-256** Git object format; workflow checkouts explicitly set `GIT_DEFAULT_HASH: sha256`.
- **Security:** See [SECURITY.md](SECURITY.md) for supported versions, private vulnerability reporting, threat model, and CI/CD hardening details.
- **License:** ISC (see `package.json`).
