---
description: Enforces the versioned feature folder workflow (overview, questions, todos), PR-gated merges, and release hygiene.
---

# Feature Workflow (Mandatory)

Every feature lives in `features/<version>-<short-slug>/` on a git branch with the exact same name (e.g., `0.17.1-ci-and-docs-hygiene`), branched from an up-to-date `main`.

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
- **Architecture & Unit Tests:**
  - `src/core/` stays 100% pure TypeScript (zero DOM, Canvas, `AudioContext`, or `localStorage` imports).
  - `src/ui/` uses zero `innerHTML`/unsafe DOM sinks and displays plain-English values (no raw dice notation).
  - Every feature in `src/core/` MUST include Vitest unit tests in `tests/` covering **general cases and edge cases** (bounds, invalid states, duplicate/missing IDs).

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
- **Milestone Tag Archiving:** Archive completed minor/release milestones on `main` with annotated Git tags:
  ```powershell
  git tag -a v0.17.0 -m "Release v0.17.0: Custom boss/golem sprites and targeted summon placement"
  git push origin v0.17.0
  ```
