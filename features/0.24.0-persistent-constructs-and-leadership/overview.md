# 0.24.0 — Persistent Leveling Constructs & Leadership Skill

## Initial Vibe
Complete the final core *Geneforge 5* engine milestone: let shaped constructs travel with you across zones, gain XP/levels, auto-heal in friendly towns, and be cleanly dismissed/re-absorbed to reclaim Soul-Breath—while introducing the **Leadership** skill (trainable at Hub Town trainers and wired into dialogue checks across Chapters 1–3 to pacify threats, calm rogue constructs, and unlock diplomatic rewards).

## Finalized Decisions (Locked — Ready to Implement)

### 1. Persistent, Leveling Constructs & Late-Game Tiers (`src/core/binding.ts`, `src/core/travel.ts`, `src/core/towns.ts`, `src/core/persistence.ts`)
- **Construct Progression Model:**
  - Extend construct state in `src/core/` with persistent `level` (starting at `1`), `xp`, `xpToNextLevel`, `maxHp`, `hp`, `attack`, `defense`, and `templateId` (with backward-compatible Zod defaults in `persistence.ts` for pre-`0.24.0` saves).
  - Active living constructs earn a share of combat XP alongside the player, leveling up deterministically with clear stat growth (HP, attack, defense), full HP heal on level-up, and a Chronicle log entry.
- **Cross-Zone Persistence & Town Auto-Heal:**
  - When traveling through multi-exit portals (`src/core/travel.ts`) or via the World Map, living constructs carry over into the destination zone and spawn deterministically via BFS on the nearest unoccupied walkable tiles around the player's arrival spawn (`targetSpawnId` or default spawn).
  - Entering a friendly (`isTown: true`, non-hostile) hub automatically heals all active constructs to full HP alongside the player.
- **Dismiss / Re-absorb Action:**
  - Add pure `dismissConstruct(session, constructId)` in `src/core/binding.ts` (re-exported via `session.ts` & `index.ts`) that cleanly removes the construct, refunds its locked Soul-Breath reserve, and logs a Chronicle entry.
- **Late-Game Construct Archetypes:**
  - Add **2 higher-tier construct archetypes** (e.g., *Obsidian Sentinel* — armored melee tank with stun/taunt pressure, and *Cinder Weaver* — ranged/acid-capable caster construct) unlocked via player level or Shaping rank, with clean sprite/canvas fallbacks and balanced Soul-Breath costs.

### 2. Leadership Skill, Trainers & Diplomatic Dialogue Checks (`src/core/skills.ts`, `src/core/towns.ts`, `data/dialogues.json`, `data/zones/ashfall_outpost.json`)
- **Leadership Skill Stat:**
  - Add a player **Leadership** rating alongside **Mechanics** (base derived from class + attribute/level scaling + trained ranks, persisted cleanly in `src/core/persistence.ts` with legacy save defaults).
  - Display **Leadership** in plain English on the Character/Inventory sheet (`I`) and add **Leadership** training to the Skill Trainer in `data/zones/ashfall_outpost.json` (and `maps/ashfall_outpost.tmj` so Tiled stays in sync).
- **Dialogue Schema & Engine (`data/dialogues.json`, `src/core/factions.ts` / dialogue evaluator):**
  - Support optional `minLeadership?: number` (or `requiresSkill: { skill: "leadership", level: number }`) on dialogue choices, showing clear plain-English tags (e.g., `[Leadership 2]` — highlighted when met, cleanly indicated when unmet).
  - Retrofit **4–6 meaningful Leadership checks** across Chapters 1–3 dialogues (e.g., negotiating extra gold or faction standing with envoys, calming/pacifying a hostile guard or rogue construct encounter via world flag, or bypassing a confrontation peacefully without losing XP/quest progression).

### 3. HUD Roster Controls, Feedback & Audio (`src/ui/hud.ts`, `src/render/`, `src/main.ts`, `src/styles.css`)
- **Construct Roster Upgrade:** Show each active construct's **Level**, **XP progress**, **HP**, and a plain-English **Re-absorb** button (with confirmation or clean single-click refund) in the HUD/roster panel (zero `innerHTML`, zero raw dice notation).
- **Visual & Audio Feedback:**
  - Floating popup (`Level Up!`) + subtle visual burst when a construct levels up, and a clean dissolve/re-absorb animation + procedural Web Audio SFX (`construct_level_up`, `construct_dismiss`, `leadership_success`).
  - Plain-English `[Leadership X]` badge styling on Dialogue modal choices and **Leadership** row in the Character sheet and Skill Trainer modal.

### 4. CI Tests, Docs Sync & Agent-Authored PR (`tests/`, `package.json`, `CHANGELOG.md`, `README.md`, `docs/GDD.md`)
- Add `tests/constructsAndLeadership.test.ts` covering:
  - Construct persistence across multi-exit & World Map travel + BFS nearest-walkable placement (never spawning inside walls/NPCs/player).
  - Construct XP gain, multi-level stat scaling, friendly town auto-heal, `dismissConstruct` Soul-Breath refund (plus invalid/missing ID edge cases), and summoning both new late-game construct tiers.
  - Leadership rating calculation, Skill Trainer rank increments, `[Leadership X]` dialogue choice gating/pass/fail + peaceful resolution flags, and legacy pre-`0.24.0` save migration.
- Verify `tests/zoneIntegrity.test.ts` and `tests/tiledImporter.test.ts` remain green across all 9 zones.
- Bump `package.json` to `0.24.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, and `docs/GDD.md`, push, and create/update the review-ready GitHub PR via `gh` CLI per `.agents/rules/feature-workflow.md`.