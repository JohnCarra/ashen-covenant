---
description: Enforces the versioned feature folder workflow (overview, questions, todos), docs/roadmap sync, automated PR authoring via gh CLI, and release hygiene.
---

# Feature Workflow (Mandatory)

Every feature lives in `features/<version>-<short-slug>/` on a git branch with the exact same name (e.g., `0.22.0-crafting-statuses-patrols`), branched from an up-to-date `main`.

Inside each feature folder are three files (seeded from `features/_template/`):
1. `overview.md` — Initial vibe, design goals, and finalized decisions.
2. `questions.md` — ALL implementation questions go here. NEVER ask implementation or design questions in the chat panel.
3. `todos.md` — Phased implementation plan with validation steps and unit test requirements.

## Branch & Spec-Folder Bootstrap (Windows PowerShell)

```powershell
git checkout main
git pull origin main --prune
$branch = "0.22.0-short-slug"
git checkout -b $branch
New-Item -ItemType Directory -Force -Path "features/$branch" | Out-Null
Copy-Item "features/_template/*" -Destination "features/$branch/" -Force
```

## Execution Rules
- **Phase 0 (Discovery):** Read `overview.md` first. Default to engineering best practices — only add high-signal questions to `questions.md` that are genuinely required to reach **95% confidence** (never ask questions just to ask). In chat, only say: `"Added X questions to questions.md."`
- **Fold Answers In:** Once the user writes answers in `questions.md`, fold those decisions into `overview.md` and generate/update the phased `todos.md`.
- **One Checkmark at a Time (Default):** Complete **only one** unchecked item in `todos.md`, run validation (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), mark it `[x]`, and **STOP** for human code review before touching the next item.
- **Pre-Locked Autonomous Execution (Opt-In):** When all decisions are pre-locked in `overview.md` and the user explicitly authorizes skipping `questions.md` and waiving the single-checkmark stop, execute the phases in `todos.md` sequentially, validate and check off `[x]` per phase, commit per phase, push, and create/update the GitHub PR (never merge).
- **Course Corrections:** If a review comment redirects you or you hit ambiguity mid-code, stop immediately and add a new question to `questions.md`.
- **Context & Quota Conservation:**
  - Keep file reads surgical — inspect only files directly relevant to the current phase.
  - Read only the specific `data/zones/<zoneId>.json` files needed for the current task.
- **Architecture & Unit Tests:**
  - `src/core/` stays 100% pure TypeScript (zero DOM, Canvas, `AudioContext`, or `localStorage` imports).
  - `src/ui/` uses zero `innerHTML`/unsafe DOM sinks and displays plain-English values (no raw dice notation).
  - `data/*.json`, `data/zones/*.json`, and `maps/*.tmj` files must be saved as UTF-8 without BOM.
  - Every feature in `src/core/` MUST include Vitest unit tests in `tests/` covering **general cases and edge cases** (bounds, invalid states, duplicate/missing IDs).

## Required Docs & Roadmap Sync (Before Final Push)
Before pushing the final commit of any feature branch, keep project artifacts in sync with the branch diff:
1. **Version & Changelog:** Bump `package.json` to match the branch `<version>` (`0.x.y`) and prepend a concise release entry to `CHANGELOG.md`.
2. **README & Roadmap:** Update `README.md` only when player-facing features, controls/hotkeys, `src/core/` modules, or roadmap items change — removing completed items from **Planned Next**.
3. **Auto-Stats Sync:** Run `npm run docs:sync` to refresh dynamic repo counts.
4. **GDD Sync:** Update `docs/GDD.md` only when core mechanics, factions, or narrative arcs change.
5. **Surgical Edits Only:** Never rewrite unrelated or unchanged documentation sections.

## Automated PR Authoring, Review Loop & Release Tags (Mandatory)
- **PR-Only Merges to `main`:** NEVER merge locally into `main`, NEVER push directly to `main`, and NEVER run `gh pr merge`. The human reviewer approves, requests changes, or merges on GitHub.
- **Agent-Managed PRs (`gh` CLI):** After pushing the final commit on a feature branch, the agent MUST create or update the GitHub Pull Request into `main` so it is immediately ready for human review:
  1. Write the PR description to a temporary file (e.g., `.pr-body.tmp.md`) using UTF-8 without BOM so multiline Markdown renders cleanly, then delete `.pr-body.tmp.md` immediately after `gh` succeeds (never commit it).
  2. Check if a PR already exists for the branch (`gh pr view --json url,number`).
     - If **no PR exists**, create it:
       `gh pr create --base main --head <branch> --title "<type>(<version>): <concise title>" --body-file .pr-body.tmp.md`
     - If a **PR already exists** (e.g., after a review kickback), update it:
       `gh pr edit --title "<type>(<version>): <concise title>" --body-file .pr-body.tmp.md`
  3. **Required PR Body Sections:**
     - **Summary by Phase:** Bullet breakdown with commit SHAs and what changed.
     - **Architecture & Data Impact:** New/modified `src/core/` modules, Zod schemas, save-migration behavior, and `data/` or `maps/` changes.
     - **Validation Results:** Exact pass/fail output for `npm run check:hygiene`, `npx tsc --noEmit`, `npm test` (suite + test counts), and `npm run build`.
     - **Playtest Checklist:** Concrete `- [ ]` manual verification steps for the reviewer.
     - **Risks / Notes for Reviewer:** Anything needing closer inspection or edge cases to watch.
  4. Print the **live PR URL** in chat and **STOP**.
- **Handling Review Kickbacks:** When the user asks to address PR feedback, inspect review comments via `gh pr view --comments` (and `gh api` for inline review threads if needed), apply fixes, re-run all validations, push, refresh the PR body via `gh pr edit`, post a concise changelog comment via `gh pr comment --body "..."`, and **STOP** for re-review.
- **CI Gate:** Merge the PR only after all required checks pass:
  - `Type-check, Audit, Test & Build` (`.github/workflows/ci.yml`)
  - `Analyze (javascript-typescript)` & `Analyze (actions)` (`.github/workflows/codeql.yml`)
- **Branch Auto-Deletion & Local Cleanup:** After merging on GitHub:
  ```powershell
  git checkout main
  git pull origin main --prune
  git branch -D <version>-<short-slug>
  ```
- **Milestone Tagging & GitHub Releases:**
  ```powershell
  git tag -a v0.22.0 -m "Release v0.22.0: <short summary>"
  git push origin v0.22.0
  gh release create v0.22.0 --title "v0.22.0" --generate-notes
  ```