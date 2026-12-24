# 0.18.0 — Civil War Factions, Competing Quests, Branching Endings & Auto-Docs Sync

## Initial Vibe
Expand *Ashen Covenant* from a linear Chapters 1–2 arc into a *Geneforge*-style branching CRPG where faction allegiance and Soul-Breath corruption drive NPC dialogue, mutually exclusive faction quests, merchant perks, and distinct post-Malakor endings—while adding an automated `scripts/sync-docs.mjs` stats sync so README/changelog hygiene stays effortless.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Faction Envoys & Consequence Dialogue (`data/dialogues.json`, `data/zones.json` via Node script, `src/core/factions.ts`, `src/ui/hud.ts`)
- Align with the existing faction IDs defined in `src/core/factions.ts` / `docs/GDD.md`.
- Add **2–3 Faction Envoy NPCs** placed on verified walkable, non-blocking tiles in existing zones (`foundry_courtyard`, `wardens_gate`, and/or `sunken_cistern`) using a brief temporary Node script on `data/zones.json` (NEVER read `data/zones.json` in full; delete the script before committing). Reuse existing humanoid sprites cleanly (no new PNGs required).
- Support **standing-aware and corruption-aware dialogue branches** (conditional greetings and choice visibility/locks based on faction standing tier, world flags, and player corruption level), with clear plain-English faction-shift tags on consequential choices (e.g., `+Standing / -Rival Standing`).

### 2. Competing Faction-Gated Quests & Rewards (`data/quests.json`, `data/items.json`, `src/core/quests.ts`, `src/core/trade.ts`)
- Add **3–4 faction-aligned quests** (at least one pair mutually exclusive / rival-locked: pledging to or completing one faction's decree locks out or marks the rival faction's quest failed/unavailable via world flags).
- Wire **2–3 unique faction reward items** into `data/items.json` (1 per major allegiance path) and apply a **faction-standing merchant discount/markup** (e.g., `-15%` for allied standing, `+15%` for hostile standing) in `src/core/trade.ts` with plain-English UI callout in the Trade modal.
- Ensure Journal (`J`) cleanly distinguishes active, completed, and failed/locked-out faction quests.

### 3. Corruption-Aware Branching Campaign Endings (`src/core/endings.ts`, `src/core/index.ts`, `src/ui/hud.ts`, `src/styles.css`, `src/main.ts`)
- Create pure `src/core/endings.ts` (`resolveCampaignEnding(session)`) that deterministically resolves the player's post-Malakor ending from dominant faction standing, completed faction quest flags, and Soul-Breath corruption tier into **4+ distinct endings**:
  1. **Ash Tyrant / Corrupted Ascendancy** (high corruption threshold overrides standard faction loyalty).
  2. **Loyalist Restoration** (dominant Warden/Order allegiance + low/moderate corruption).
  3. **Construct Liberation / Rebel Covenant** (dominant Rebel/Shaper-sympathizer allegiance + low/moderate corruption).
  4. **Independent Balance / Unbound Path** (neutral/balanced standing or rival paths refused).
- Upgrade the **Victory Epilogue** modal in `src/ui/hud.ts` to render the resolved ending title, crest/accent color, multi-paragraph consequence slides (Fate of the Foundry, Fate of the Constructs, Fate of Your Covenant), and the existing run summary + **Continue Exploring** / **Start New Run** buttons (zero `innerHTML`, zero raw dice notation).

### 4. Auto-Docs Stats Script & CI Version Guard (`scripts/sync-docs.mjs`, `scripts/check-hygiene.mjs`, `package.json`, `README.md`, `CHANGELOG.md`, `docs/GDD.md`)
- Add `scripts/sync-docs.mjs` (`npm run docs:sync`) that reads `package.json`, `data/zones.json`, `public/assets/manifest.json`, `src/core/`, and `tests/` and updates a delimited `<!-- AUTO-STATS:START -->` … `<!-- AUTO-STATS:END -->` block in `README.md`.
- Add a lightweight check in `scripts/check-hygiene.mjs` verifying `CHANGELOG.md` contains a heading for the current `package.json` version so release notes never drift.
- Bump `package.json` to `0.18.0`, run `npm run docs:sync`, prepend the `0.18.0` entry to `CHANGELOG.md`, update `README.md` (moving Civil War & Branching Endings out of **Planned Next**), and sync `docs/GDD.md`.