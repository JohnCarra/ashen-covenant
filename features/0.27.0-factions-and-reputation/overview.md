# 0.27.0 — Factions, Reputation & Allegiance Engine

## Initial Vibe
Introduce a deep political reactivity loop for *Ashen Covenant*: three rival factions with competing philosophies, per-faction standing (`-100` to `+100`) with rival ripples so players cannot max every side effortlessly, an Order-vs-Rebel reputation axis, faction-gated dialogue/vendors/trainers, and a point-of-no-return formal allegiance choice.

## Originality Guardrail
- Keep all lore, UI copy, code comments, documentation, changelogs, and PR descriptions 100% original to *Ashen Covenant* with zero references to any third-party games, franchises, or studios.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Data-Driven Factions & Headless Core (`data/factions.json`, `src/core/factions.ts`, `src/core/state.ts`)
- Define **3 rival factions** in `data/factions.json`:
  - `iron_covenant` (**The Iron Covenant** — Order/Loyalist: strict discipline, regulated Soul-Breath shaping, Foundry authority).
  - `ashbound` (**The Ashbound** — Rebel/Outlands: exiled shapers and outlands insurgents breaking the Covenant monopoly).
  - `free_artificers` (**The Free Artificers** — Pragmatist/Guild: smiths, traders, and engineers favoring open craft and survival).
- Keep all faction logic strictly headless in `src/core/factions.ts` (zero DOM/Canvas imports):
  - Per-faction standing clamped `-100` to `+100` (default `0`).
  - Reputation tiers: `hostile` (`<= -50`), `suspicious` (`-49..-15`), `neutral` (`-14..14`), `trusted` (`15..49`), `allied` (`>= 50`).
  - Cross-faction ripple rules (major Iron Covenant gains reduce Ashbound standing and vice versa; Free Artificers react moderately to extremes) so early neutrality works but eventually forces real trade-offs.
  - Global `orderAxis` (`-100` Rebel to `+100` Order, default `0`) shifted by key dialogue and quest decisions.
  - Formal `allegiance: FactionId | null` lock: once sworn (requires `trusted` or higher with that faction), rival faction(s) drop to `hostile` and lock out rival allegiance quests.
- Persist faction state in save files with full backwards compatibility (older saves default cleanly to neutral standings, `orderAxis: 0`, `allegiance: null`).

### 2. Dialogue, Quest, Vendor & Trainer Integration (`src/core/dialogue.ts`, `src/core/shop.ts`, `data/`)
- Extend dialogue conditions and effects (preserving existing schemas) to support:
  - Conditions: `minStanding`, `maxStanding`, `requiresAllegiance`, `forbidsAllegiance`, `minOrder`, `maxOrder`.
  - Effects: `factionDelta` (with optional `applyRipple`), `orderDelta`, `setAllegiance`.
- Extend vendor/trainer pricing and access:
  - Tier-based price modifiers (`allied`: `-15%`, `trusted`: `-10%`, `neutral`: `0%`, `suspicious`: `+20%`, `hostile`: refuses trade/training).
  - Support faction-gated stock and training options.
- Wire **faction envoys, reputation choices, and mutually exclusive quests** into existing town NPCs (`ashfall_outpost` and `ash_gate_camp`) plus existing quest rewards so players can play factions off each other, earn discounts, face lockouts, and swear formal allegiance.
- Do NOT read `data/zones.json` in full; if any `.tmj` map metadata is updated, re-import via `npm run import:tiled`.

### 3. Factions UI & Event Log Feedback (`src/ui/`)
- Add a clean **Factions** tab/section in the Journal/Character modal (strictly DOM APIs — NO `innerHTML`, NO raw dice notation) displaying:
  - All 3 factions with crest/color badge, standing bar (`-100` to `+100`), current tier label, and philosophy summary.
  - Order-vs-Rebel alignment bar and current formal Allegiance badge (or "Unaligned").
- Emit clear game-log messages on every standing shift, tier transition, and allegiance lock (e.g., `Iron Covenant standing +15 (Trusted); Ashbound -8`).
- Show subtle faction-requirement/impact tags on gated dialogue choices.

### 4. Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add `tests/factions.test.ts` covering clamping, tier thresholds, rival ripples, allegiance locking, vendor price modifiers/hostile refusal, dialogue gating, and backwards-compatible save loading.
- Bump `package.json` to `0.27.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` all pass, push, and open the GitHub PR via `gh` CLI (do NOT merge).