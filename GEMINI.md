# Ashen Covenant — Core Rules

A medieval fantasy turn-based isometric CRPG featuring construct binding, faction politics, and tactical grid combat.

## Architecture
- `src/core/`: Pure TypeScript headless simulation. ZERO DOM, Canvas, or PixiJS imports.
- `data/`: All game content (constructs, factions, dialogue, maps) stored as JSON.
- `src/render/`: Visual rendering only; reads state snapshots from `src/core/`.
- `src/ui/`: HUD, construct bar, dialogue modal, inventory.
- `tests/`: Vitest unit tests covering all `src/core/` math and state transitions.

## Commands
- `npm test` — Run Vitest unit tests
- `npx tsc --noEmit` — Type-check without emitting files

Follow `.agents/rules/feature-workflow.md` for all feature work.