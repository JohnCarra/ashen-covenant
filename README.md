# Ashen Covenant

[![CI](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml)
[![CodeQL](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml)
[![Deploy to GitHub Pages](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml)

A medieval fantasy turn-based isometric CRPG inspired by *Geneforge 5*, built with a pure headless TypeScript simulation (`src/core/`), Zod-validated JSON content (`data/`) and saves (`src/core/persistence.ts`), custom isometric PNG art, a zero-asset procedural Web Audio synthesizer, Vitest unit tests (`tests/`), and a full-viewport Canvas 2D browser client bundled with Vite.

**Live Play (GitHub Pages):** https://johncarra.github.io/ashen-covenant/  
*(100% client-side static build — no backend, accounts, or tracking. Deploys automatically when PRs merge into `main`.)*

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Core Simulation | Pure TypeScript (`^7.1.2`, strict mode), Mulberry32 deterministic PRNG, Zod (`^4.6.7`) |
| Client & Build | HTML5 Canvas 2D (2:1 isometric), Vite (`^8.4.5`), Web Audio API |
| Testing | Vitest (`^5.1.2`) — pure headless `src/core/` & content regression suites |
| Art Pipeline | Python 3 + Pillow (`scripts/slice_assets.py`) → 47 PNGs + `public/assets/manifest.json` |
| CI/CD & Security | GitHub Actions (Node.js 24, SHA-pinned), CodeQL (`security-extended`), Dependabot, `npm audit`, `npm run check:hygiene` |

---

## Current State (`0.19.0`)

`main` ships a playable **Chapters 1–2** branching campaign across **The Ashen Marches**:

### Repository Snapshot
<!-- AUTO-STATS:START -->
| Metric | Count |
| --- | --- |
| Release Version | `0.19.0` |
| Playable Zones | 5 (4 NPCs) |
| Factions / Dialogues | 5 factions · 5 dialogue trees |
| Quests & Items | 12 quests · 17 items |
| Pure Core Modules | 23 modules (`src/core/`) · 14 Zod JSON files |
| Bundled Art Assets | 47 PNGs (21 sprites) |
| Automated Test Suites | 24 Vitest suites (`tests/`) |
<!-- AUTO-STATS:END -->

- **5 Playable Zones (Linear Campaign Progression):**
  1. *The Ash-Foundry Cellar* (`30×30`) — Tutorial dungeon, Magister Veylan encounter, and Forbidden Vial pedestal.
  2. *Foundry Courtyard* (`20×20`) — Outer ash-yard with Iron Wardens, Vigil Arbalest, and a second vial pedestal.
  3. *Warden's Gate* (`20×20`) — Fortified gatehouse finale for Chapter 1 featuring boss **Gate-Captain Varek**.
  4. *The Sunken Cistern* — Flooded stone aqueduct with veteran guards, drowned vaults, and a vial pedestal.
  5. *The Crucible Sanctum* — Inner ritual chamber culminating in final boss **Arch-Warden Malakor** (with dedicated boss sprite) and a **Chapter Two Complete — Victory** epilogue modal.
  - Persistent per-zone snapshots preserve defeated hostiles, Fog of War, drained pedestals, and opened chests across travel and saves, with unified unlock rules driven from `data/worldMap.json`.
- **3 Playable Classes & Character Creation:** Custom naming, 3 starting Attribute Points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and 4 starting skills chosen from 6:

| Class | Archetype | Base HP | Max Soul-Breath | AP / Turn | Combat Regen | Specialty |
| --- | --- | --- | --- | --- | --- | --- |
| **Artificer** | Shaper | 75 | 150 | 7 | +12 | Deepest Soul-Breath reserves for construct armies |
| **Iron-Warden** | Guardian | 110 | 80 | 7 | +8 | +2 natural armor, heavy melee, protective wards |
| **Ash-Hexer** | Agent | 85 | 130 | 6 | +10 | +3 bonus spell damage, +2 Persuasion & Lore |

- **Soul-Breath Binding & Targeted Summon Placement:** Geneforge-style capacity locking (`currentSoulBreath` / `reservedSoulBreath` / `maxSoulBreath`), active construct cap (`10`), unbind refunds vs. death capacity-only release, interactive tile-targeted construct placement highlighting valid adjacent walkable tiles (`getValidSummonTiles`), and 4 constructs with custom sprites: **Hound of Clay** (25), **Lantern Wisp** (30), **Ironback Boar** (50), and Level-2 **Ash Golem** (65).
- **6 Skills & Spells:** `Melee Strike`, `Cinder Bolt`, `Mend Construct`, `Shatter Hex` (5-tile cross AoE + *Shattered* debuff), `War-Ward` (*Warded* mitigation buff), and `Blight Dart`, with plain-English tooltips, hotbar hover range/LoS grids, target damage pills, and spell VFX.
- **Isometric Exploration, 360° Camera & Kinetic Tactical Combat:** Full-screen 2:1 Canvas 2D viewport with pre-baked floor caching, frustum culling, pure 360° pan/zoom camera controller (`src/render/camera.ts`) with micro-screen-shake and minimap zoom controls, real-time BFS exploration with shared party Fog of War, automatic seamless transition into turn-based AP combat, Bresenham wall LoS, 2-tier stacked walls with automatic actor occlusion fade, sequenced combat animations (`src/render/combatAnimations.ts`) with class `attack`/`cast` frames, archetype telegraphs/lunges/projectiles across all enemies/constructs/bosses, silhouette hit-flashes, summon materialization rings, death collapse fades, `Q`/`E` party cycling, and a double-tap unused-AP End Turn guard.
- **Progression, Gear, Gold & Quests:** XP leveling (+2 Attribute Points per level), **17 handcrafted items** (15 equipment items across `weapon`, `armor`, and `relic` slots—including Chapter 2 rares *Crucible Edge*, *Sanctum Aegis Plate*, *Heart of the Kiln*, and 3 exclusive faction rewards *Justiciar's Oath-Halberd*, *Hearthbound Ward-Mantle*, and *Arbiter's Silver Seal*—plus **Crimson Draught** and **Aether Vial** consumables), visual **Paper-Doll Character & Gear** modal, loot chests, seeded enemy drops, Gold economy with faction-standing merchant discounts/markups (`-15%` allied to `+15%` hostile), and **12 auto-tracking quests** including 4 competing, mutually exclusive civil-war decrees.
- **Civil War Factions, Envoys & Branching Endings:** 5 branching dialogue trees (`vigil_checkpoint`, `foundry_veylan`, plus 3 Faction Envoys: **Warden-Envoy Brenna**, **Hearth-Keeper Maren**, and **Factor Cassian**) with standing- and corruption-aware conditional greetings, split speaker portraits, plain-English faction-shift consequence tags, probabilistic skill checks, Forbidden Vial corruption (`0..100`), 5 rival factions (**Crown's Vigil**, **Silver Ledger**, **Free-Hearth**, **Red Tithe**, **Crow's Toll**) with single-hop rival spillover and hostility hysteresis, and **5 corruption-aware campaign endings** (`src/core/endings.ts`) rendered as multi-slide Victory Epilogues.
- **Custom Art & Procedural Audio:** 47 manifest-driven PNGs (`21` custom sprites normalized to uniform `128×104` / `84px` standing humanoid height—including dedicated **Ash Golem** and **Arch-Warden Malakor** sprites—`14` tiles/walls/props, `6` skill icons, `6` VFX sprites) with silhouette fallbacks, paired with a zero-asset Web Audio SFX synthesizer and persistent mute toggle (`localStorage`).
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

---

## Roadmap

### Planned Next (`0.20.0`+)
- **World & Tactical Expansion:** Add outdoor/daylight tile palettes, Chapter 3 regions, new construct archetypes, and deeper skill synergies.
- **Tooling & QA:** Introduce ESLint/Prettier formatting gates in CI plus automated map-reachability and save-migration regression tests.

---

## Controls & Hotkeys

| Input | Action |
| --- | --- |
| Click tile / unit | Move, attack, talk, open chest/pedestal, select friendly unit, or confirm targeted construct summon placement |
| `1`–`4` | Select/arm skill slot `1`–`4` (player or selected construct) |
| `Esc` / Right-Click | Cancel skill targeting, cancel summon placement, or close open menu/modal |
| `Q` / `E` or `Tab` / `Shift+Tab` | Cycle between player and active bound constructs |
| `F` | Toggle Peace Mode / Combat Mode |
| `Space` | End Turn in Combat Mode *(double-tap guard if AP remains)*; skip Intro |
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
│   ├── core/               # Pure headless TypeScript simulation (21 modules; ZERO DOM/Canvas/Audio/Storage)
│   │   ├── binding.ts          # Soul-Breath capacity locking, bind/unbind/kill rules
│   │   ├── classes.ts          # Playable classes, attribute allocation, stat computation
│   │   ├── combat.ts           # Grid combat, AP, turns, LoS, AoE, hit/crit/armor math
│   │   ├── constructs.ts       # Zod schema & catalog for construct templates
│   │   ├── dialogue.ts         # Branching graph evaluator, conditional greetings, consequence tags, skill checks
│   │   ├── dice.ts             # Dice formula parser & deterministic roller
│   │   ├── endings.ts          # Deterministic corruption- & faction-aware campaign ending resolver
│   │   ├── factions.ts         # Reputation tiers, rival spillover, hysteresis, corruption
│   │   ├── grid.ts             # Coordinates, Manhattan distance, BFS pathing, Bresenham LoS
│   │   ├── items.ts            # Equipment/consumable schemas, XP/level curve, gold & drops
│   │   ├── persistence.ts      # Strict Zod safeParse save serialization & migration defaults
│   │   ├── progression.ts      # XP, leveling, attribute allocation, equipment & potions
│   │   ├── quests.ts           # Quest schemas, rival lockout rules, tracking & reward formatting
│   │   ├── rng.ts              # Deterministic Mulberry32 PRNG
│   │   ├── session.ts          # Top-level GameSession orchestration & targeted summon placement
│   │   ├── sessionShared.ts    # Shared session types, snapshots, and pure helper utilities
│   │   ├── skills.ts           # Skill schemas, range/LoS grid helper, plain-English formatters
│   │   ├── trade.ts            # Gold economy, standing price modifiers & buy/sell transactions
│   │   ├── travel.ts           # Zone transitions, unified worldMap unlocks & zone memory
│   │   ├── worldMap.ts         # Overworld node schemas, unlock predicates & catalog
│   │   └── index.ts            # Public core barrel export
│   ├── render/             # Canvas 2D isometric renderer, 360° camera, combat animations, minimap & asset loader
│   │   ├── assetLoader.ts, camera.ts, canvasRenderer.ts, combatAnimations.ts,
│   │   ├── isoProjection.ts, minimapRenderer.ts, sprites.ts
│   ├── ui/                 # Safe zero-innerHTML HUD, paper-doll inventory, shop, title & world map
│   │   ├── hud.ts, inventoryModal.ts, shopModal.ts, titleFlow.ts, worldMap.ts
│   ├── audio/              # Procedural Web Audio SFX synthesizer (soundEngine.ts)
│   ├── main.ts             # Application loop, input wiring, save/load integration
│   └── styles.css          # Medieval wrought-iron & parchment UI styling
├── data/                   # Zod-validated UTF-8 (no BOM) JSON game data (9 files)
│   ├── classes.json, constructs.json, dialogue.json, factions.json,
│   ├── items.json, quests.json, skills.json, worldMap.json, zones.json
├── public/assets/          # 47 bundled PNGs + manifest.json (icons, sprites, tiles, vfx)
├── scripts/
│   ├── check-hygiene.mjs   # Automated CI/local check for src/core purity, UI safety, JSON BOMs & changelog sync
│   ├── sync-docs.mjs       # Auto-updates README.md AUTO-STATS snapshot from live repo data
│   └── slice_assets.py     # Offline Pillow sprite-sheet slicer & manifest generator (reads raw_assets/)
├── tests/                  # Vitest unit test suites covering pure core & content invariants
├── docs/                   # Game Design Document (GDD.md)
├── features/               # Versioned feature specs (overview.md, questions.md, todos.md)
├── .agents/                # Mandatory feature-branch, PR & release workflow rules
├── .github/                # CI, CodeQL, Pages workflows, Dependabot, templates, CODEOWNERS
├── CHANGELOG.md            # Versioned release history
└── SECURITY.md             # Security policy, threat model & CI/CD controls
```

### Design Invariants (Enforced in CI)
- **`src/core/` purity:** Zero DOM, Canvas, `AudioContext`, or `localStorage` imports; state is immutable and JSON-serializable (`npm run check:hygiene`).
- **Safe plain-English UI:** `src/ui/` enforces zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval` sinks and formats combat math into readable ranges with zero raw dice notation like `2d6+4` (`npm run check:hygiene`).
- **Validated data & saves:** All `data/*.json` files are UTF-8 (no BOM) and validated with **Zod**; `localStorage` saves pass strict **Zod `safeParse`** deserialization in `src/core/persistence.ts`.

---

## Local Development

**Requirements:** Node.js `24+` (matching CI), npm.

```bash
npm ci                 # Clean install from package-lock.json
npm run dev            # Start local Vite dev server
npm run check:hygiene  # Run src/core purity, src/ui DOM/dice, JSON BOM & changelog sync checks
npm run docs:sync      # Refresh dynamic AUTO-STATS snapshot in README.md
npm run typecheck      # Run strict TypeScript check (tsc --noEmit)
npm test               # Run Vitest unit test suite
npm run test:watch     # Run Vitest in watch mode
npm run build          # Type-check + build production bundle into dist/
npm run preview        # Preview the production dist/ build locally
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
  - `Type-check, Audit, Test & Build` (`ci.yml`)
  - `Analyze (javascript-typescript)` (`codeql.yml`)
  - `Analyze (actions)` (`codeql.yml`)
- **Release Cleanup & Tags:** Keep GitHub's *"Automatically delete head branches"* enabled, prune merged branches locally, and archive completed minor milestones with annotated Git tags (`v0.x.0`).
- **SHA-256 Git Format:** This repository uses **SHA-256** Git object format; workflow checkouts explicitly set `GIT_DEFAULT_HASH: sha256`.
- **Security:** See [SECURITY.md](SECURITY.md) for supported versions, private vulnerability reporting, threat model, and CI/CD hardening details.
- **License:** ISC (see `package.json`).
