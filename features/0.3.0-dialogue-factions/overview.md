# 0.3.0 — Dialogue & Factions

## Initial Vibe
Geneforge 5-style branching NPC dialogue and five-way faction reputation engine, stored as pure JSON in `data/` and evaluated headlessly in `src/core/`.
Conversations are node-based graphs where choices can check player skills (e.g., Persuasion, Lore), Forbidden Vial corruption level, or world flags, and outcomes can shift reputation across the 5 factions (Crown's Vigil, Silver Ledger, Free-Hearth, Red Tithe, Crow's Toll), trigger hostility, or set quest/ending flags.
Keep it 100% headless in `src/core/` with Zod validation for dialogue/faction JSON and Vitest unit tests covering branching conditions, reputation thresholds, and invalid/dead-end nodes.

## Decisions (Folded in from questions.md)

### Faction Reputation & Standing Tiers
- **Scale & default:** Clamped integer range `-100` to `+100` (`MIN_REPUTATION = -100`, `MAX_REPUTATION = 100`). Starts at `0` by default (configurable per faction via `initialReputation` in `data/factions.json`).
- **Standing tiers:**
  - `hostile`: `<= -50`
  - `unfriendly`: `-49..-20`
  - `neutral`: `-19..19`
  - `friendly`: `20..49`
  - `allied`: `>= 50`
- **Five core factions in `data/factions.json`:** `crowns_vigil`, `silver_ledger`, `free_hearth`, `red_tithe`, `crows_toll`.

### Rival Faction Spillover
- Each faction defines `rivals: Record<string, number>` (multiplier in `(0, 1]`).
- **Single-hop positive spillover:** When a faction gains positive reputation (`delta > 0`), each rival automatically loses `Math.trunc(delta * multiplier)` (unless `applySpillover: false` is set on the effect).
- Negative deltas do **not** cascade positively to rivals, and spillover never triggers secondary spillover (prevents infinite feedback loops).

### Hostility Hysteresis & Forbidden Vial Corruption
- **Hostility thresholds:**
  - `HOSTILE_ENTER_THRESHOLD = -50` — dropping to `<= -50` sets `hostile: true`.
  - `HOSTILE_CLEAR_THRESHOLD = -25` — recovering to `>= -25` clears `hostile` **unless** `hostileLocked: true` (e.g., player explicitly attacked/provoked the faction in that session).
  - Explicit `setHostile` effects can set or clear hostility (and optionally lock it).
- **Corruption:** Clamped integer `0..100` (`MIN_CORRUPTION = 0`, `MAX_CORRUPTION = 100`), starting at `0`.

### Dialogue Conditions, Skill Checks & Effects
- **Flat AND-list conditions:** Discriminated union supporting `flag`, `skill` (`min`/`max`), `reputation` (`min`/`max`), `standing` (`oneOf`), `corruption` (`min`/`max`), and `hostile` (`equals`). Easy to extend with `any`/`not` later.
- **Unmet hard conditions:** Returned in evaluated choices with `available: false` and explicit `failedReasons` (or omitted when `hideWhenLocked: true`).
- **Witcher-style probabilistic skill checks (`skillCheck`):** Always selectable regardless of stat. Uses deterministic `nextInt` from `src/core/rng.ts`:
  - `chancePercent = clamp(50 + (playerSkill - difficulty) * 10, 5, 95)`
  - `likelihood`: `"very_likely"` (`>= 80`), `"likely"` (`>= 60`), `"even"` (`>= 40`), `"unlikely"` (`>= 20`), `"very_unlikely"` (`< 20`)
  - Rolling `0..99 < chancePercent` picks `successNextNodeId` (+ `successEffects`), otherwise `failureNextNodeId` (+ `failureEffects`), returning explicit outcome, roll, chancePercent, and likelihood.
- **Effects:** `reputation` (with optional `applySpillover`), `setFlag`, `corruption`, and `setHostile` (with optional `locked`).

### Validation, Data & Module Layout
- Pure, immutable, JSON-serializable state in `src/core/`; zero DOM, Canvas, or PixiJS imports.
- Discriminated-union `{ ok: true, ... } | { ok: false, error: { code, message } }` results for runtime transitions.
- **Catalog validation (Zod):**
  - `data/factions.json` — rejects duplicate IDs, self-rivalry, unknown rival IDs, out-of-range `initialReputation` or spillover multipliers.
  - `data/dialogue.json` — rejects duplicate dialogue/node/choice IDs, missing `startNodeId`, dangling `nextNodeId` / `successNextNodeId` / `failureNextNodeId`, non-terminal dead-end nodes (nodes with `isTerminal !== true` and 0 choices), and unknown `factionId` references.
- **Files:**
  - `data/factions.json`, `data/dialogue.json`
  - `src/core/factions.ts`, `src/core/dialogue.ts`, `src/core/index.ts`
  - `tests/factions.test.ts`, `tests/dialogue.test.ts`
- **Deferred to later versions:** Nested `any`/`not` condition groups, UI rendering & dialogue modal, quest journal log, ending cutscene triggers.
