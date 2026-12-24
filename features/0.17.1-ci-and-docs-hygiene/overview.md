# 0.17.1 — CI/CD Hardening, Branch Workflow & Documentation Sync

## Initial Vibe
Audit and harden the GitHub Actions CI/CD pipeline, codify the actual branch/merge/tag release workflow, and bring all repository documentation (`README.md`, `SECURITY.md`, `docs/GDD.md`, `CHANGELOG.md`, `feature-workflow.md`) cleanly up to date with `0.17.0`.

## Finalized Decisions (Locked — Ready to Implement)

### 1. CI/CD & GitHub Workflow Hardening (`.github/workflows/`, `.github/dependabot.yml`, `.gitignore`)
- **Strict PR Gate:** Ensure the CI workflow runs on pull requests and pushes to `main` with:
  - `npx tsc --noEmit`
  - `npm test`
  - `npm run build`
  - Automated static architecture/security checks: zero DOM/Canvas/`localStorage`/`AudioContext` imports in `src/core/`, and zero `innerHTML` or raw dice notation (`\d+d\d+`) in `src/ui/`.
- **Workflow Security & Efficiency:**
  - Enforce explicit least-privilege `permissions:` blocks (`contents: read` at workflow level; elevated `pages: write` / `id-token: write` scoped strictly to the Pages deploy job).
  - Add `concurrency:` blocks (`cancel-in-progress: true` on PR CI runs so superseded pushes cancel immediately; `cancel-in-progress: false` on `main` Pages deployments so live deploys never abort mid-flight).
  - Pin third-party GitHub Actions to full commit SHAs (with inline version comments like `# v4`) where applicable, and verify `.github/dependabot.yml` cleanly tracks `github-actions` and `npm` updates.
- **Repo Cleanliness:** Verify `.gitignore` excludes `raw_assets/`, `dist/`, `node_modules/`, and stray temporary scripts without affecting `public/assets/`.

### 2. Branch, Merge & Release Workflow Documentation (`feature-workflow.md`, `SECURITY.md`)
- Update `feature-workflow.md` (or add a concise `CONTRIBUTING.md` if absent) to accurately capture the real workflow:
  - Feature branch naming (`0.x.y-short-slug`) branched from up-to-date `main`.
  - PowerShell-bootstrapped `features/<branch>/` spec folder (`overview.md`, `todos.md`, `questions.md`) with pre-locked autonomous execution.
  - PR-only merges to `main` gated by green CI, GitHub "Automatically delete head branches" enabled, local cleanup (`git checkout main && git pull origin main --prune && git branch -D <branch>`), and annotated Git Tags (`v0.x.0`) for archiving completed milestones.
- Update `SECURITY.md` to reflect current defenses: strict Zod `safeParse` save deserialization in `src/core/persistence.ts`, zero `innerHTML` policy in `src/ui/`, automated CI purity/security gates, and clear vulnerability reporting instructions.

### 3. Project Documentation Sync (`README.md`, `docs/GDD.md`, `CHANGELOG.md`)
- **Update `README.md` to `0.17.0` reality:**
  - Feature highlights: 5-zone linear Chapters 1–2 campaign (*Ash-Foundry Cellar* → *Foundry Courtyard* → *Warden's Gate* → *Sunken Cistern* → *Crucible Sanctum* + **Arch-Warden Malakor** finale & Victory Epilogue), 3 playable classes, custom pixel art + `slice_assets.py` Pillow pipeline, 2-tier stacked occlusion-fading walls, targeted construct summon placement, tactical range/LoS grids, 360° pan/zoom camera, paper-doll inventory, split-portrait dialogue, procedural Web Audio SFX, and Gold/Merchant trading.
  - Updated Controls & Hotkeys table (`1`–`4`, `I`, `J`, `M`, `F`, `C`, `Space`, `WASD`/Arrows, drag/wheel zoom, right-click/`Esc` cancel).
  - Updated Architecture section reflecting the modular `src/core/` split (`session.ts`, `progression.ts`, `quests.ts`, `trade.ts`, `travel.ts`, `persistence.ts`, `combat.ts`, `skills.ts`, `binding.ts`, `worldMap.ts`) and `src/render/camera.ts`.
  - Concise roadmap reflecting what is completed through `0.17.x` and what is next (`0.18.0+` Civil War & Branching Endings, Tooling/ESLint).
- **Update `docs/GDD.md` & `CHANGELOG.md`:**
  - Remove outdated placeholder notes in `docs/GDD.md` (e.g., `ash_golem` silhouette fallback, Malakor reusing Varek's sprite, monolithic `session.ts`).
  - Bring `CHANGELOG.md` (if present, or add a concise one) up to date through `0.17.1`.
- **No Gameplay/Code Regressions:** Do NOT modify `data/zones.json` or alter gameplay logic in `src/`.