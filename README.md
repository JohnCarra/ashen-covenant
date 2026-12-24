# Ashen Covenant

[![CI](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/ci.yml)
[![CodeQL](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/codeql.yml)
[![Deploy to GitHub Pages](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml/badge.svg)](https://github.com/JohnCarra/ashen-covenant/actions/workflows/pages.yml)

A medieval fantasy turn-based isometric CRPG inspired by *Geneforge 5*, built with a strict headless TypeScript simulation (`src/core/`), Zod-validated JSON game data (`data/`), custom isometric PNG art + procedural Web Audio SFX, Vitest unit tests (`tests/`), and a Canvas 2D browser client bundled with Vite.

**Live Play (GitHub Pages):** https://johncarra.github.io/ashen-covenant/  
*(Deploys automatically when pull requests merge into `main`.)*

---

## Current State (`main` — `0.14.0`)

`main` currently ships a complete **Chapter 1** playable experience across **The Ashen Marches**, backed by **180 passing unit tests across 19 test files**:

- **3 Playable Zones:** *The Ash-Foundry Cellar* (`30×30`, tutorial & Magister Veylan encounter), *Foundry Courtyard* (`20×20`), and *Warden's Gate* (`20×20`, Gate-Captain Varek boss gatehouse) with persistent zone memory (dead hostiles, Fog of War, drained vials, opened chests).
- **3 Playable Classes & Character Creation:** **Artificer** (Shaper), **Iron-Warden** (Guardian), and **Ash-Hexer** (Agent), custom naming, 3 starting attribute points (`Vitality`, `Soul-Breath`, `Power`, `Guile`), and 4 starting skills picked from 6.
- **Soul-Breath Binding Economy:** Geneforge-style capacity locking (`currentSoulBreath` / `reservedSoulBreath` / `maxSoulBreath`), active construct cap (`10`), unbind refunds vs. death capacity-only release, and 4 constructs: **Hound of Clay**, **Lantern Wisp**, **Ironback Boar**, and Level-2 **Ash Golem**.
- **6 Skills & Spells:** `Melee Strike`, `Cinder Bolt`, `Mend Construct`, `Shatter Hex` (5-tile cross AoE + *Shattered* debuff), `War-Ward` (*Warded* mitigation buff), and `Blight Dart`, with plain-English tooltips, hotbar range previews, and spell VFX.
- **Isometric Tactical Combat & Exploration:** Full-screen 2:1 Canvas 2D viewport, real-time BFS exploration pathfinding with Fog of War, auto-triggered seamless turn-based AP combat, Bresenham wall LoS, 2-tier stacked walls with actor occlusion fade, tactical crimson/emerald range grids, target/enemy hover inspect pills, `Q`/`E` party cycling, and a double-tap unused-AP End Turn guard.
- **Progression, Gear, Gold & Quests:** XP leveling with unspent Attribute Points, 9 handcrafted equipment items (`weapon`, `armor`, `relic` across starter/common/rare tiers) in a visual **Paper-Doll Character & Gear** modal, 2 quick consumables (**Crimson Draught**, **Aether Vial**), loot chests, enemy drops, Gold economy with Buy/Sell merchant trading, and 6 auto-tracking quests (including 2 cellar onboarding quests).
- **Dialogue & Five-Way Factions:** Branching conversations with split back-and-forth speaker portraits (`vigil_checkpoint`, `foundry_veylan`), Witcher-style probabilistic skill checks, Forbidden Vial corruption (`0..100`), and 5 rival factions (`Crown's Vigil`, `Silver Ledger`, `Free-Hearth`, `Red Tithe`, `Crow's Toll`) with single-hop spillover and hostility hysteresis.
- **Custom Art & Audio:** 45 manifest-driven PNG assets (`public/assets/manifest.json`: 19 sprites, 14 tiles/walls/props, 6 skill icons, 6 VFX sprites) with pre-baked floor caching, frustum culling, fallback silhouettes, and a zero-asset procedural Web Audio SFX engine with persistent mute toggle.
- **Persistence:** Backward-compatible `localStorage` Save / Load / New Game validated on load.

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

---

## Roadmap

### Ready on Feature Branch (`0.15.0-chapter-two` — awaiting PR merge)
- **Uniform `128×104` Sprite Scale Calibration:** Locks all humanoid poses to a consistent `84px` standing body height anchored bottom-center so scale never jumps across directions, with updated bust-portrait framing.
- **Chapter Two Zones:** Adds **The Sunken Cistern** (`sunken_cistern`) and **The Crucible Sanctum** (`crucible_sanctum`) extending linear unlocking (`wardens_gate` → `sunken_cistern` → `crucible_sanctum`).
- **New Boss, Gear & Quests:** Adds final boss **Arch-Warden Malakor**, 3 high-tier equipment items (weapon, armor, relic), and 2 quests (*Drain the Sunken Cistern*, *Shatter the Crucible*).
- **Campaign Victory Epilogue Modal:** Plain-English victory summary (Class, Level, Day, Gold, Quests, Faction highlights) with **Continue Exploring** and **Start New Run**.

### Planned Next (`0.16.0`+)
- **Art & Visuals:** Dedicated `ash_golem` PNG sprite (currently uses silhouette fallback) and expanded daylight/outdoor tile variety for post-cellar zones.
- **Civil War & Branching Endings:** Deepen the five-way faction arc outlined in [docs/GDD.md](docs/GDD.md) with additional NPC dialogue trees, faction-gated quests, and corruption-aware endings.
- **Data & Architecture Cleanup:** Modularize `src/core/session.ts` into smaller focused domain modules (progression, trade, travel, persistence), and align `data/worldMap.json` `unlockedAtStart` metadata with the `0.14.0+` linear progression rules once legacy assertions migrate.
- **Tooling & QA:** Add ESLint/formatting checks in CI, plus automated headless/smoke checks for zone reachability and full save/load migration paths.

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
│   ├── core/          # Pure headless TypeScript simulation (ZERO DOM/Canvas/Audio imports)
│   │   ├── binding.ts     # Soul-Breath capacity locking, bind/unbind/kill rules
│   │   ├── classes.ts     # Playable classes, attribute allocation, stat computation
│   │   ├── combat.ts      # Grid combat, AP, turns, LoS, AoE, hit/crit/armor math
│   │   ├── constructs.ts  # Zod schema & catalog for construct templates
│   │   ├── dialogue.ts    # Branching graph evaluator, conditions, skill checks
│   │   ├── dice.ts        # Dice formula parser & roller
│   │   ├── factions.ts    # Reputation tiers, rival spillover, hysteresis, corruption
│   │   ├── grid.ts        # Coordinates, Manhattan distance, BFS pathing, Bresenham LoS
│   │   ├── items.ts       # Equipment/consumable schemas, XP/level curve, gold & drops
│   │   ├── quests.ts      # Quest schemas, catalog & reward formatting
│   │   ├── rng.ts         # Deterministic seeded PRNG
│   │   ├── session.ts     # GameSession state, travel, shops, quests, saves
│   │   ├── skills.ts      # Skill schemas, range/LoS grid helper, plain-English formatters
│   │   ├── worldMap.ts    # Overworld node schemas & catalog
│   │   └── index.ts       # Public core barrel export
│   ├── render/        # Canvas 2D isometric renderer, minimap, asset loader, sprites
│   ├── ui/            # HUD, paper-doll inventory, shop, title flow, world map overlays
│   ├── audio/         # Procedural Web Audio SFX synthesizer (no external audio assets)
│   ├── main.ts        # Application loop, input wiring, save/load integration
│   └── styles.css     # Medieval wrought-iron & parchment UI styling
├── data/              # Zod-validated JSON game data (9 files)
│   ├── classes.json, constructs.json, dialogue.json, factions.json,
│   ├── items.json, quests.json, skills.json, worldMap.json, zones.json
├── public/assets/     # 45 bundled PNGs + manifest.json (icons, sprites, tiles, vfx)
├── scripts/
│   └── slice_assets.py # Asset sheet slicer & manifest generator (reads raw_assets/)
├── tests/             # 19 Vitest unit test files (180 tests)
├── docs/              # Game Design Document (GDD.md)
├── features/          # Versioned feature specs (overview.md, questions.md, todos.md)
└── .github/           # CI, CodeQL, Pages workflows, Dependabot, templates, CODEOWNERS
```

### Design Invariants
- `src/core/` must remain **100% pure TypeScript** (no DOM, Canvas, `AudioContext`, or `localStorage`).
- `src/ui/` avoids unsafe DOM sinks (`innerHTML`, `outerHTML`, `eval`) and displays **plain-English** combat values (no raw dice notation like `2d6+4` in player-facing UI).
- All game content lives in `data/*.json` and is validated at load time with **Zod**.

---

## Local Development

**Requirements:** Node.js `24+` (matching CI), npm.

```bash
npm ci              # Clean install from package-lock.json
npm run dev         # Start local Vite dev server
npm run typecheck   # Run strict TypeScript check (tsc --noEmit)
npm test            # Run Vitest unit test suite (180 tests)
npm run test:watch  # Run Vitest in watch mode
npm run build       # Type-check + build production bundle into dist/
npm run preview     # Preview the production dist/ build locally
```

### Regenerating Art Assets
Source sprite sheets live in `raw_assets/` (gitignored). With Python 3 and Pillow installed:

```bash
python scripts/slice_assets.py
```

This normalizes PNGs into `public/assets/` and regenerates `public/assets/manifest.json`.

---

## Contributing, Workflow & Security

- **Feature Workflow:** Follow [.agents/rules/feature-workflow.md](.agents/rules/feature-workflow.md) — every feature lives in `features/<version>-<feature-name>/` (`overview.md`, `questions.md`, `todos.md`) on a matching branch.
- **Branch Protection & PRs:** Never push or merge directly to `main`. Open a Pull Request and merge only after GitHub Actions checks pass:
  - `Type-check, Audit, Test & Build` (`ci.yml`)
  - `Analyze (javascript-typescript)` (`codeql.yml`)
  - `Analyze (actions)` (`codeql.yml`)
- **SHA-256 Git Format:** This repository uses **SHA-256** Git object format; workflow checkouts explicitly set `GIT_DEFAULT_HASH: sha256`.
- **Security:** See [SECURITY.md](SECURITY.md) for supported versions, private vulnerability reporting, and CI/CD hardening details (SHA-pinned Actions, least-privilege permissions, Dependabot, CodeQL, `npm audit --audit-level=high`).
