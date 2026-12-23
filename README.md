# Ashen Covenant

A medieval fantasy turn-based RPG inspired by *Geneforge 5*, built with strict headless TypeScript simulation (`src/core/`), JSON-driven game data (`data/`), Vitest unit tests (`tests/`), and a Canvas 2D browser slice bundled with Vite.

**Live Play (GitHub Pages):** https://johncarra.github.io/ashen-covenant/ *(publishes automatically when changes merge to `main` with Pages source set to **GitHub Actions**)*

## Features Implemented
- **0.1.0 — Binding System (Soul-Breath Economy):** Geneforge-style energy locking (`currentSoulBreath` / `reservedSoulBreath` / `maxSoulBreath`), optional class discounts, active construct cap (`10`), unbind full refund vs. death capacity-only unlock, deterministic IDs, and Zod-validated `data/constructs.json`.
- **0.2.0 — Grid Combat (Turn-Based Tactics):** 4-directional orthogonal grid (Manhattan distance, BFS doorway blocking), fixed AP attacks, side-based initiative turns, Bresenham wall LoS (`ignoresWalls` override for magic), single-target meat-shield sniping, AoE crossfire, hit/crit/armor math, deterministic seeded PRNG, and automatic Soul-Breath release on construct death.
- **0.3.0 — Dialogue & Factions:** Five-way faction engine (`Crown's Vigil`, `Silver Ledger`, `Free-Hearth`, `Red Tithe`, `Crow's Toll`) with standing tiers, single-hop rival spillover, hostility hysteresis (`-50` enter / `-25` clear unless locked), Forbidden Vial corruption (`0..100`), flat AND conditions, and Witcher-style probabilistic skill checks (`chancePercent` + likelihood labels).
- **0.4.0 — Playable Slice (*The Ash-Foundry Cellar*):** 12×12 Canvas 2D tactical grid with direct Player + construct control, Shaping/Unbinding panel for `Hound of Clay`, `Lantern Wisp`, and `Ironback Boar`, Magister Veylan branching dialogue (Persuasion check, Forbidden Vial `+40` Max Soul-Breath bargain, faction pledges), deterministic enemy AI, and `localStorage` **Save / Load / New Game**.

## Architecture
- `src/core/` — Pure TypeScript simulation (**zero** DOM, Canvas, or PixiJS imports).
- `data/` — JSON game content (`constructs.json`, `factions.json`, `dialogue.json`, `zones.json`).
- `src/render/` — HTML5 Canvas 2D snapshot renderer (`foundry_interior` & reserved `historic_daylight` themes).
- `src/ui/` — HUD, construct shaping/unbinding bar, factions readout, chronicle log, and dialogue modal.
- `tests/` — Vitest unit tests covering all core modules and edge cases.

## Local Development
```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest unit test suite
npx tsc --noEmit # Type-check strictly without emitting files
npm run build    # Type-check + build production bundle into dist/
```

## Contributing & CI/CD
- Work lives in versioned feature folders under `features/<version>-<feature-name>/` on matching branches.
- Never push directly to `main` — open a Pull Request and merge after GitHub Actions CI passes.
- This repository uses **SHA-256** Git object format (workflows set `GIT_DEFAULT_HASH: sha256` on checkout).
