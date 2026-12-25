# 0.28.0 — Prologue, Indentured Apprentice Intro Room, Zone Transitions & Main Storyline

## Initial Vibe
Replace the cold spawn into `foundry_cellar` with a grounded RPG opening using existing art assets: a 3-slide atmospheric prologue after character creation, a playable Apprentice Quarters intro room with your first faction-shaping choice, lore-backed zone transition screens, and a cohesive 3-Act main quest spine ("The Indenture & The Fractured Seal") linking all existing zones.

## Originality Guardrail
- Keep all lore, UI copy, code comments, documentation, changelogs, and PR descriptions 100% original to *Ashen Covenant* with zero references to any third-party games, franchises, or studios. Use "Binder" terminology consistently.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Story Data, Prologue & Zone Transition Metadata (`data/story.json`, `data/transitions.json`, `src/core/`)
- Create `data/story.json` defining:
  - A 3-slide opening prologue ("The Debt & The Seal", "The Foundry Indenture", "The Night the Kilns Broke") with optional class-flavored opening line.
  - Main storyline chapter headers (`Act I: The Broken Kilns`, `Act II: The Price of Freedom`, `Act III: The Outlands Threshold`).
- Create `data/transitions.json` mapping every zone ID to a display title, Act/region subtitle, and 1–2 sentence atmospheric lore blurb.
- Track `visitedZones` / `seenPrologue` cleanly in headless `src/core/` state with full backwards compatibility for older saves (existing saves skip the prologue and stay in their current zone).

### 2. Playable Intro Room (`maps/foundry_quarters.tmj`, `data/zones/`, `data/dialogue.json`)
- Author a compact, non-combat starting map `maps/foundry_quarters.tmj` using ONLY existing tilesets, props, and NPC sprites, and compile it via `npm run import:tiled` (do NOT read `data/zones.json` in full).
- New games spawn in `foundry_quarters`:
  - Contains an inspectable apprentice footlocker/crate with starter supplies and lore note.
  - Features **Taskmaster Brann** (Iron Covenant overseer using an existing pixel-art NPC sprite + portrait) who reacts to the player's chosen class (`artificer`, `iron_warden`, `ash_hexer`), explains the breach in the lower kilns, and presents the player's first 3-way faction/axis choice:
    - Loyalist compliance (`+5 iron_covenant`, `+5 orderAxis`)
    - Defiant pushback (`+5 ashbound`, `-5 orderAxis`)
    - Pragmatic contract negotiation (`+5 free_artificers`)
  - Exit door transitions cleanly into `foundry_cellar` (and updates `foundry_cellar` return/spawn wiring without breaking existing zone tests or linear progression).

### 3. Main Storyline Spine (`data/quests.json`, `data/dialogue.json`)
- Add and wire the 3-Act main quest **"The Indenture & The Fractured Seal"** across existing zones:
  - **Act I:** Escape `foundry_quarters`, survive `foundry_cellar` & `foundry_courtyard`, and uncover that the master binding seal was deliberately shattered.
  - **Act II:** Reach `ashfall_outpost` and `wardens_gate`, where Iron Covenant, Ashbound, and Free Artificers envoys each offer a different path to clear or burn your indenture mark.
  - **Act III:** Push to `ash_gate_camp` and the Outlands threshold, tying directly into the `0.27.0` formal allegiance lock.
- Keep existing side quests intact and ensure quest progression triggers cleanly on zone entry, dialogue, and objective completion.

### 4. Prologue Modal, Zone Transition Overlay, Tests & PR (`src/ui/`, `tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Build strictly DOM-only UI components (NO `innerHTML`, NO raw dice notation):
  - **Prologue Overlay:** Shown after New Game character creation with dark ember styling, progress dots, Next/Skip buttons, and keyboard support (`Enter`/`Space`/`Escape`).
  - **Zone Transition Screen:** Shown on zone changes (and Act reveals)—displays Zone Name, Act subtitle, and lore blurb. First visit to a zone/Act shows a brief **Continue** button (or `Space`/`Enter`) so players can read; repeat visits auto-fade smoothly (~650ms) with click-to-skip.
- Add `tests/storyAndTransitions.test.ts` verifying prologue data, transition coverage for EVERY zone, `foundry_quarters` spawn/exit integrity, class-reactive intro dialogue, first faction choice effects, main quest stage progression, and legacy save compatibility.
- Bump `package.json` to `0.28.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` all pass, push, and open the GitHub PR via `gh` CLI (do NOT merge).