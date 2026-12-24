# 0.20.0 — Per-Zone Architecture Refactor, Tiled Importer & Map Integrity CI

## Initial Vibe
Eliminate the 6,200+ line `data/zones.json` bottleneck by splitting zones into modular per-zone files (`data/zones/<zoneId>.json`), add a validated Tiled (`.tmj`/`.json`) map importer proved end-to-end with one bonus side zone, and harden CI/CD with automated map-reachability and importer integration tests.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Modular Per-Zone Data Split (`data/zones/`, `src/core/`, `scripts/`)
- **Programmatic Split (Zero Full-File Reads):** NEVER open or read `data/zones.json` directly. Run a brief temporary Node script to split `data/zones.json` into individual UTF-8 no-BOM files (`data/zones/<zoneId>.json`) plus a `data/zones/index.json` manifest, delete `data/zones.json`, and remove the temporary migration script before committing.
- **Backward-Compatible Loader:** Update zone loading so the exact same exported catalog helpers and Zod zone schemas work seamlessly in both Vite browser builds (e.g., static imports or `import.meta.glob`) and Node/Vitest test runs without changing gameplay behavior or breaking `src/core/` purity (zero DOM/Canvas/`localStorage`/`AudioContext` imports).
- **Tooling Updates:** Update `scripts/sync-docs.mjs` to read zone counts from `data/zones/` and extend `scripts/check-hygiene.mjs` so its UTF-8 no-BOM validation scans `data/zones/*.json` alongside `data/*.json`.

### 2. Tiled JSON (`.tmj` / `.json`) Importer (`scripts/import-tiled.mjs`, `package.json`)
- Build a clean Tiled isometric JSON converter (exporting a pure `convertTiledMapToZone(tiledJson, options)` function for unit/integration testing, plus a CLI entrypoint wired to `npm run import:tiled -- <input.tmj> <zoneId>`).
- Support standard Tiled JSON fields: `orientation: "isometric"`, `width`, `height`, `tilelayer` layers (`ground`, `walls`, `props` using CSV/numeric `data` GID arrays), and `objectgroup` layers (`spawns`, `npcs`, `chests`, `enemies` using object `properties` arrays).
- Map tile GIDs via an explicit, documented tileset-to-terrain/prop mapping table, validate the converted zone against the existing Zod zone schema, write `data/zones/<zoneId>.json` (UTF-8 no-BOM), and register it cleanly in `data/zones/index.json`.
- Fail fast with descriptive errors on missing player spawn, unknown tile GID, out-of-bounds objects, or Zod schema failures.

### 3. Proof-of-Concept Bonus Side Zone (`maps/smugglers_alcove.tmj`, `data/zones/smugglers_alcove.json`, `data/worldMap.json`)
- Author a compact, valid Tiled JSON source map (`maps/smugglers_alcove.tmj`) and run `scripts/import-tiled.mjs` to generate `data/zones/smugglers_alcove.json` ("The Smuggler's Alcove"): an optional side vault off `foundry_courtyard` (unlocks alongside `foundry_courtyard` so linear main-quest progression stays intact) with 2 hostiles, 1–2 loot chests, and props.
- Wire `smugglers_alcove` cleanly into `data/worldMap.json` as an optional side node connected to `foundry_courtyard`.

### 4. CI/CD Regression & Integration Tests (`tests/zoneIntegrity.test.ts`, `tests/tiledImporter.test.ts`)
- **`tests/zoneIntegrity.test.ts` (Map Regression Gate):** Automatically loads **every** zone registered in `data/zones/`, validates each with Zod, asserts a valid walkable player spawn, runs a BFS flood-fill from spawn confirming every NPC, chest, exit, and enemy is reachable (no trapped entities), and verifies zero duplicate entity IDs or out-of-bounds coordinates.
- **`tests/tiledImporter.test.ts` (Importer Integration Gate):** Tests `convertTiledMapToZone` against `maps/smugglers_alcove.tmj` (confirming valid Zod output and matching dimensions/entities) and verifies clean rejection of malformed `.tmj` inputs (missing spawn, unknown tile GID, out-of-bounds entity).
- Confirm `.github/workflows/ci.yml` executes both new suites and the updated `data/zones/*.json` hygiene check automatically via `npm run check:hygiene` and `npm test`.

### 5. Required Docs & Roadmap Sync (`package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Bump `package.json` to `0.20.0`, run `npm run docs:sync`, prepend the `0.20.0` entry to `CHANGELOG.md`, and update `README.md` to document the per-zone `data/zones/` layout, the `npm run import:tiled` map pipeline, and the new automated reachability CI gate.