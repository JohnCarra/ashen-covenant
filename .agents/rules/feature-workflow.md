---
description: Enforces the versioned feature folder workflow (overview, questions, todos), docs/roadmap sync, PR-gated merges, and release hygiene.
---

# Feature Workflow (Mandatory)

Every feature lives in `features/<version>-<short-slug>/` on a git branch with the exact same name (e.g., `0.18.0-civil-war-factions`), branched from an up-to-date `main`.

Inside each feature folder are three files (seeded from `features/_template/`):
1. `overview.md` — Initial vibe, design goals, and finalized decisions.
2. `questions.md` — ALL implementation questions go here. NEVER ask implementation or design questions in the chat panel.
3. `todos.md` — Phased implementation plan with validation steps and unit test requirements.

## Branch & Spec-Folder Bootstrap (Windows PowerShell)

```powershell
git checkout main
git pull origin main --prune
$branch = "0.18.0-short-slug"
git checkout -b $branch
New-Item -ItemType Directory -Force -Path "features/$branch" | Out-Null
Copy-Item "features/_template/*" -Destination "features/$branch/" -Force
```

## Execution Rules
- **Phase 0 (Discovery):** Read `overview.md` first. Default to engineering best practices — only add high-signal questions to `questions.md` that are genuinely required to reach **95% confidence** (never ask questions just to ask). In chat, only say: `"Added X questions to questions.md."`
- **Fold Answers In:** Once the user writes answers in `questions.md`, fold those decisions into `overview.md` and generate/update the phased `todos.md`.
- **One Checkmark at a Time (Default):** Complete **only one** unchecked item in `todos.md`, run validation (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), mark it `[x]`, and **STOP** for human code review before touching the next item.
- **Pre-Locked Autonomous Execution (Opt-In):** When all decisions are pre-locked in `overview.md` and the user explicitly authorizes skipping `questions.md` and waiving the single-checkmark stop, execute the phases in `todos.md` sequentially, validate and check off `[x]` per phase, commit per phase, and stop at PR push (never merge).
- **Course Corrections:** If a review comment redirects you or you hit ambiguity mid-code, stop immediately and add a new question to `questions.md`.
- **Context & Quota Conservation:**
  - Keep file reads surgical — inspect only files directly relevant to the current phase.
  - NEVER open or read `data/zones.json` in full (it is ~6,200+ lines). When adding or updating zones, inspect schema/keys via a brief temporary Node script, apply programmatic edits, validate with Zod, and delete the temporary script before committing.
- **Architecture & Unit Tests:**
  - `src/core/` stays 100% pure TypeScript (zero DOM, Canvas, `AudioContext`, or `localStorage` imports).
  - `src/ui/` uses zero `innerHTML`/unsafe DOM sinks and displays plain-English values (no raw dice notation).
  - `data/*.json` files must be saved as UTF-8 without BOM.
  - Every feature in `src/core/` MUST include Vitest unit tests in `tests/` covering **general cases and edge cases** (bounds, invalid states, duplicate/missing IDs).

## Required Docs & Roadmap Sync (Before Final Push)
Before pushing the final commit of any feature branch, keep project artifacts in sync with the branch diff:
1. **Version & Changelog:** Bump `package.json` to match the branch `<version>` (`0.x.y`) and prepend a concise release entry to `CHANGELOG.md`.
2. **README & Roadmap:** Update `README.md` only when player-facing features, controls/hotkeys, `src/core/` modules, or roadmap items change — removing completed items from **Planned Next**.
3. **Auto-Stats Sync:** Run `npm run docs:sync` (if configured in `package.json`) to refresh dynamic repo counts.
4. **GDD Sync:** Update `docs/GDD.md` only when core mechanics, factions, or narrative arcs change.
5. **Surgical Edits Only:** Never rewrite unrelated or unchanged documentation sections.

## Git, PR Merges, Cleanup & Release Tags (Mandatory)
- **PR-Only Merges to `main`:** NEVER merge locally into `main` or push directly to `main`. Always commit and push to the feature branch (`<version>-<short-slug>`) and open a GitHub Pull Request into `main`.
- **CI Gate:** Merge the PR only after all required checks pass:
  - `Type-check, Audit, Test & Build` (`.github/workflows/ci.yml` — includes `npm audit`, `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`)
  - `Analyze (javascript-typescript)` & `Analyze (actions)` (`.github/workflows/codeql.yml`)
- **Branch Auto-Deletion & Local Cleanup:** With GitHub's **"Automatically delete head branches"** enabled, clean up locally after each PR merges:
  ```powershell
  git checkout main
  git pull origin main --prune
  git branch -D <version>-<short-slug>
  ```
- **Milestone Tagging & GitHub Releases:** Archive completed minor/release milestones on `main` with annotated Git tags and auto-generated release notes:
  ```powershell
  git tag -a v0.18.0 -m "Release v0.18.0: <short summary>"
  git push origin v0.18.0
  gh release create v0.18.0 --title "v0.18.0" --generate-notes
  ```