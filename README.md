# Ashen Covenant

[![CI](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml)
[![CodeQL](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml)
[![Deploy to GitHub Pages](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml)

A medieval fantasy turn-based isometric CRPG inspired by *Geneforge 5*, built with a pure headless TypeScript simulation (`src/core/`), Zod-validated JSON content (`data/`), custom isometric PNG art, a zero-asset procedural Web Audio synthesizer, Vitest unit tests (`tests/`), and a full-viewport Canvas 2D browser client bundled with Vite.

**Live Play (GitHub Pages):** https://johncarra.github.io/ashen-covenant/  
*(100% client-side static build — no backend, accounts, or tracking. Deploys automatically when PRs merge into `main`.)*

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Core Simulation | Pure TypeScript (`^7.1.2`, strict mode), Mulberry32 deterministic PRNG, Zod (`^4.6.7`) |
| Client & Build | HTML5 Canvas 2D (2:1 isometric), Vite (`^8.4.5`), Web Audio API |
| Testing | Vitest (`^5.1.2`) — 20 test suites / 187 unit tests |
| Art Pipeline | Python 3 + Pillow (`scripts/slice_assets.py`) → 45 PNGs + `public/assets/manifest.json` |
| CI/CD & Security | GitHub Actions (Node.js 24, SHA-pinned), CodeQL (`security-extended`), Dependabot, `npm audit` |

---

## Current State (`main` — `0.15.0`)

`main` ships a playable **Chapter 1 & Chapter 2** campaign across **The Ashen Marches**:

- **5 Playable Zones (Linear Campaign Progression):**
  1. *The Ash-Foundry Cellar* (`30×30`) — Tutorial dungeon, Magister Veylan encounter, and Forbidden Vial pedestal.
  2. *Foundry Courtyard* (`20×20`) — Outer ash-yard with Iron Wardens, Vigil Arbalest, and a second vial pedestal.
  3. *Warden's Gate* (`20×20`) — Fortified gatehouse finale for Chapter 1 featuring boss **Gate-Captain Varek**.
  4. *The Sunken Cistern* — Flooded stone aqueduct with veteran guards, drowned vaults, and a vial pedestal.
  5. *The Crucible Sanctum* — Inner ritual chamber culminating in final boss **Arch-Warden Malakor** and a **Chapter Two Complete — Victory** epilogue modal.
  - Persistent per-zone snapshots preserve defeated hostiles, Fog of War, drained pedestals, and opened chests across travel and saves.
- **3 Playable Classes & Character Creation:** Custom naming, 3 starting Attribute Points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and 4 starting skills chosen from 6:

| Class | Archetype | Base HP | Max Soul-Breath | AP / Turn | Combat Regen | Specialty |
| --- | --- | --- | --- | --- | --- | --- |
| **Artificer** | Shaper | 75 | 150 | 7 | +12 | Deepest Soul-Breath reserves for construct armies |
| **Iron-Warden** | Guardian | 110 | 80 | 7 | +8 | +2 natural armor, heavy melee, protective wards |
| **Ash-Hexer** | Agent | 85 | 130 | 6 | +10 | +3 bonus spell damage, +2 Persuasion & Lore |

- **Soul-Breath Binding Economy:** Geneforge-style capacity locking (`currentSoulBreath` / `reservedSoulBreath` / `maxSoulBreath`), active construct cap (`10`), unbind refunds vs. death capacity-only release, and 4 constructs: **Hound of Clay** (25), **Lantern Wisp** (30), **Ironback Boar** (50), and Level-2 **Ash Golem** (65).
- **6 Skills & Spells:** `Melee Strike`, `Cinder Bolt`, `Mend Construct`, `Shatter Hex` (5-tile cross AoE + *Shattered* debuff), `War-Ward` (*Warded* mitigation buff), and `Blight Dart`, with plain-English tooltips, hotbar hover range grids, target damage pills, and spell VFX.
- **Isometric Exploration & Tactical Combat:** Full-screen 2:1 Canvas 2D viewport with pre-baked floor caching and frustum culling, real-time BFS exploration with shared party Fog of War, automatic seamless transition into turn-based AP combat, Bresenham wall LoS, 2-tier stacked walls with automatic actor occlusion fade, `Q`/`E` party cycling, and a double-tap unused-AP End Turn guard.
- **Progression, Gear, Gold & Quests:** XP leveling (+2 Attribute Points per level), **14 handcrafted items** (12 equipment items across `weapon`, `armor`, and `relic` slots—including *Crucible Edge*, *Sanctum Aegis Plate*, and *Heart of the Kiln*—plus **Crimson Draught** and **Aether Vial** consumables), visual **Paper-Doll Character & Gear** modal, loot chests, seeded enemy drops, Gold economy with Buy/Sell merchant trading, and **8 auto-tracking quests** (from *Awaken the Clay* through *Shatter the Crucible*).
- **Dialogue & Five-Way Factions:** Branching dialogue trees (`vigil_checkpoint`, `foundry_veylan`) with split back-and-forth speaker portraits, probabilistic skill checks, Forbidden Vial corruption (`0..100`), and 5 rival factions (**Crown's Vigil**, **Silver Ledger**, **Free-Hearth**, **Red Tithe**, **Crow's Toll**) with single-hop rival spillover and hostility hysteresis.
- **Custom Art & Procedural Audio:** 45 manifest-driven PNGs (`19` sprites normalized to uniform `128×104` / `84px` standing humanoid height, `14` tiles/walls/props, `6` skill icons, `6` VFX sprites) with silhouette fallbacks, paired with a zero-asset Web Audio SFX synthesizer and persistent mute toggle (`localStorage`).
- **Local Saves:** Backward-compatible `localStorage` Save / Load / New Game.

### Feature Milestones on `main`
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

---

## Roadmap

### Planned Next (`0.16.0`+)
- **Art & Visuals:** Dedicated `ash_golem` PNG sprite (currently uses silhouette fallback), unique boss sprite for **Arch-Warden Malakor** (currently reuses Varek's boss sprite), and expanded outdoor/daylight tile variety.
- **Civil War & Branching Endings:** Expand the five-way faction arc in [docs/GDD.md](docs/GDD.md) with additional NPC dialogue trees, faction-gated quests, and corruption-aware endings.
- **Architecture & Save Hardening:** Split `src/core/session.ts` into focused domain modules (progression, quests, trade, travel, persistence), replace shallow save checks in `deserializeSession` with full Zod schema validation, unify `data/worldMap.json` unlock rules with `getUnlockedZoneIds`, and clean up remaining zone-specific victory/defeat log strings.
- **Tooling & QA:** Add linting/formatting checks in CI plus automated reachability and save-migration regression tests.

---

## Controls & Hotkeys

| Input | Action |
| --- | --- |
| Click tile / unit | Move, attack, talk, open chest/pedestal, or select friendly unit |
| `1`–`4` | Select/arm skill slot `1`–`4` (player or selected construct) |
| `Esc` / Right-Click | Cancel skill targeting or close open menu/modal |
| `Q` / `E` or `Tab` / `Shift+Tab` | Cycle between player and active bound constructs |
| `F` | Toggle Peace Mode / Combat Mode |
| `Space` | End Turn in Combat Mode *(double-tap guard if AP remains)*; skip Intro |
| `I` | Open/close Character & Gear modal |
| `J` | Open/close Journal (Quests, Day, Gold & Factions) |
| `M` | Open/close Overworld Travel Map (*The Ashen Marches*) |
| `W` `A` `S` `D` / Arrow Keys | Pan camera |
| Middle-Mouse drag / Mini-map drag | Pan camera |
| Mouse Wheel | Zoom camera (`0.75×`–`2.0×`) |
| `C` | Re-center camera on the player |

---

## Architecture

```text
ashen-covenant/
├── src/
│   ├── core/          # Pure headless TypeScript simulation (ZERO DOM/Canvas/Audio/Storage imports)
│   │   ├── binding.ts     # Soul-Breath capacity locking, bind/unbind/kill rules
│   │   ├── classes.ts     # Playable classes, attribute allocation, stat computation
│   │   ├── combat.ts      # Grid combat, AP, turns, LoS, AoE, hit/crit/armor math
│   │   ├── constructs.ts  # Zod schema & catalog for construct templates
│   │   ├── dialogue.ts    # Branching graph evaluator, conditions, skill checks
│   │   ├── dice.ts        # Dice formula parser & deterministic roller
│   │   ├── factions.ts    # Reputation tiers, rival spillover, hysteresis, corruption
│   │   ├── grid.ts        # Coordinates, Manhattan distance, BFS pathing, Bresenham LoS
│   │   ├── items.ts       # Equipment/consumable schemas, XP/level curve, gold & drops
│   │   ├── quests.ts      # Quest schemas, catalog & reward formatting
│   │   ├── rng.ts         # Deterministic Mulberry32 PRNG
│   │   ├── session.ts     # GameSession orchestration, travel, shops, quests, saves
│   │   ├── skills.ts      # Skill schemas, range/LoS grid helper, plain-English formatters
│   │   ├── worldMap.ts    # Overworld node schemas & catalog
│   │   └── index.ts       # Public core barrel export
│   ├── render/        # Canvas 2D isometric renderer, minimap, asset loader, sprite fallbacks
│   ├── ui/            # HUD, paper-doll inventory, shop, title flow, overworld map overlays
│   ├── audio/         # Procedural Web Audio SFX synthesizer (no external audio files)
│   ├── main.ts        # Application loop, input wiring, save/load integration
│   └── styles.css     # Medieval wrought-iron & parchment UI styling
├── data/              # Zod-validated JSON game data (9 files)
│   ├── classes.json, constructs.json, dialogue.json, factions.json,
│   ├── items.json, quests.json, skills.json, worldMap.json, zones.json
├── public/assets/     # 45 bundled PNGs + manifest.json (icons, sprites, tiles, vfx)
├── scripts/
│   └── slice_assets.py # Asset sheet slicer & manifest generator (reads local raw_assets/)
├── tests/             # 20 Vitest unit test files (187 tests)
├── docs/              # Game Design Document (GDD.md)
├── features/          # Versioned feature specs (overview.md, questions.md, todos.md)
├── .agents/           # Mandatory feature-branch & review workflow rules
└── .github/           # CI, CodeQL, Pages workflows, Dependabot, templates, CODEOWNERS
```

### Design Invariants
- **`src/core/` purity:** Zero DOM, Canvas, `AudioContext`, or `localStorage` imports; state is immutable and JSON-serializable.
- **Safe plain-English UI:** `src/ui/` avoids unsafe DOM sinks (`innerHTML`, `outerHTML`, `eval`) and formats combat math into readable ranges (no raw dice notation like `2d6+4`).
- **Validated data:** All `data/*.json` files are UTF-8 (no BOM) and validated at load time with **Zod**.

---

## Local Development

**Requirements:** Node.js `24+` (matching CI), npm.

```bash
npm ci              # Clean install from package-lock.json
npm run dev         # Start local Vite dev server
npm run typecheck   # Run strict TypeScript check (tsc --noEmit)
npm test            # Run Vitest unit test suite
npm run test:watch  # Run Vitest in watch mode
npm run build       # Type-check + build production bundle into dist/
npm run preview     # Preview the production dist/ build locally
```

### Regenerating Art Assets
Source sprite sheets live in `raw_assets/` (gitignored) with stems `playable_classes`, `npcs_constructs`, `dungeon_tiles_props`, and `skills_vfx` (`.png`/`.webp`/`.jpg`). With Python 3 and Pillow installed:

```bash
python scripts/slice_assets.py
```

This normalizes PNGs into `public/assets/` and regenerates `public/assets/manifest.json`.

---

## Contributing, Workflow & Security

- **Feature Workflow:** Follow [.agents/rules/feature-workflow.md](.agents/rules/feature-workflow.md) — every feature lives in `features/<version>-<feature-name>/` (`overview.md`, `questions.md`, `todos.md`) on a matching branch.
- **Branch Protection & PRs:** Never push or merge directly to `main`. Open a Pull Request and merge only after required checks pass:
  - `Type-check, Audit, Test & Build` (`ci.yml`)
  - `Analyze (javascript-typescript)` (`codeql.yml`)
  - `Analyze (actions)` (`codeql.yml`)
- **SHA-256 Git Format:** This repository uses **SHA-256** Git object format; workflow checkouts explicitly set `GIT_DEFAULT_HASH: sha256`.
- **Security:** See [SECURITY.md](SECURITY.md) for supported versions, private vulnerability reporting, threat model, and CI/CD hardening details.
- **License:** ISC (see `package.json`).