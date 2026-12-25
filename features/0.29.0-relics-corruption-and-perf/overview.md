# 0.29.0 — Cellar Exit Gate Fix, Camp Performance & Chatter Throttle, Unstable Ash Relics & Modular Epilogue

## Initial Vibe
Resolve two playtest regressions (missing clickable Exit Gate in `foundry_cellar` and heavy NPC chatter / frame drops in camps) and deepen *Ashen Covenant*'s story reactivity by activating the Corruption pillar: hidden Unstable Ash Relics offering forbidden permanent power, Corruption-driven dialogue shifts/hijacks, and a modular multi-slide Epilogue engine using existing art assets.

## Originality Guardrail
- Keep all lore, UI copy, code comments, documentation, changelogs, and PR descriptions 100% original to *Ashen Covenant* with zero references to any third-party games, franchises, or studios. Use "Binder" terminology consistently.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Restore `foundry_cellar` Clickable Exit Gate (`maps/foundry_cellar.tmj`, `data/zones/`, `src/render/`, `src/core/`)
- Audit why the clickable Exit Gate disappeared from `foundry_cellar` (banner still reads "head to the Exit Gate!").
- Restore a clearly visible, clickable Exit Gate prop/interactable at the `foundry_cellar` exit leading cleanly to `foundry_courtyard` (and/or world map exit as designed), re-importing via `npm run import:tiled` without reading `data/zones.json` in full.
- Add a regression test asserting `foundry_cellar` contains a valid, reachable, clickable Exit Gate interactable/exit tile.

### 2. Camp/Town NPC Chatter Throttle & Performance Fix (`src/core/`, `src/render/`, `src/ui/`)
- Audit NPC ambient dialogue ("barks") and town/camp update & render loops (especially `ash_gate_camp` and `ashfall_outpost`).
- Throttle ambient NPC chatter:
  - Enforce a strict per-NPC bark cooldown (e.g., 18–30 seconds) plus a global cap of **at most 1–2 active ambient speech bubbles** on screen at once.
  - Proximity-gate ambient barks so only NPCs within reasonable distance of the player/viewport can trigger them.
  - Ensure ambient barks do not spam the main event/combat log or rebuild DOM trees every frame.
- Profile/fix town & camp rendering/tick bottlenecks:
  - Eliminate per-frame DOM churn, redundant `measureText`/layout thrashing, and unnecessary per-frame NPC pathfinding recalculations during Peace Mode.

### 3. Unstable Ash Relics & Corruption Reactivity (`data/relics.json`, `src/core/`, `data/dialogue.json`, `maps/`)
- Create `data/relics.json` defining 5–6 inspectable **Unstable Ash Relics** placed across existing combat/exploration zones (`foundry_cellar`, `foundry_courtyard`, `wardens_gate`, Outlands zones) using existing glowing brazier/altar/pedestal props.
- Interacting with an Ash Relic opens a clean DOM-only choice modal (no `innerHTML`, no raw dice notation):
  - **Absorb the Ash-Core:** Permanently grants a meaningful reward (e.g., `+15 Max Soul-Breath`, `+1` to a skill/attribute, or unlocking a rare construct/ability) while increasing `corruption` (`+15` to `+25`) and marking the relic consumed.
  - **Seal / Leave Untouched:** Grants restraint feedback (`+5 orderAxis` or minor XP/faction respect) and leaves `corruption` unchanged.
- Define 4 Corruption Tiers in headless `src/core/`:
  - `unblemished` (`0..14`), `ashen` (`15..39`), `frayed` (`40..69`), `consumed` (`70..100`).
- Wire Corruption reactivity into `src/core/dialogue.ts` & `data/dialogue.json`:
  - Support dialogue conditions `minCorruption` / `maxCorruption` and optional `corruptionHijack` metadata so high-corruption players see NPCs react to their altered state and have select diplomatic/calm choices visibly warped into volatile or domineering alternatives.
  - Persist `consumedRelics` and `corruption` cleanly in saves with full backwards compatibility.

### 4. Modular Epilogue Engine & Story Climax Depth (`data/epilogue.json`, `src/core/`, `src/ui/`)
- Create `data/epilogue.json` and a headless epilogue assembler in `src/core/epilogue.ts` that builds a 4–5 slide ending sequence dynamically from:
  1. **Sworn Faction Allegiance** (`iron_covenant`, `ashbound`, `free_artificers`, or unaligned)
  2. **The Indenture Seal's Fate** (pardoned, shattered, bought out, or still bound)
  3. **Corruption Tier** (`unblemished` through `consumed`)
  4. **Key Camp & Marches Outcomes** (reputation & main quest choices)
- Build a DOM-only **Epilogue Slide Deck** modal (Next / Previous / Return to Title) triggered cleanly upon completing the campaign climax.

### 5. Tests, Docs Sync & Automated PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add `tests/relicsCorruptionAndFixes.test.ts` covering:
  - `foundry_cellar` clickable Exit Gate presence & transition
  - Ambient NPC bark cooldowns, global active-bubble cap, and proximity gating
  - Ash Relic absorption/sealing, Corruption tier thresholds, dialogue `minCorruption`/`corruptionHijack` resolution, and backwards-compatible save loading
  - Modular Epilogue assembly across multiple allegiance + corruption combinations
- Bump `package.json` to `0.29.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` all pass, push, and open the GitHub PR via `gh` CLI (do NOT merge).