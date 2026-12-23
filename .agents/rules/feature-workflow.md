---
description: Enforces the versioned feature folder workflow (overview, questions, todos) and strict review stops.
---

# Feature Workflow (Mandatory)

Every feature lives in `features/<version>-<feature-name>/` on a git branch with the exact same name (e.g., `0.1.0-binding-system`).

Inside each feature folder are three files:
1. `overview.md` — Initial vibe, design goals, and finalized decisions.
2. `questions.md` — ALL implementation questions go here. NEVER ask implementation or design questions in the chat panel.
3. `todos.md` — Phased implementation plan with validation steps and unit test requirements.

## Execution Rules
- **Phase 0 (Discovery):** Read `overview.md` first. Default to engineering best practices — only add high-signal questions to `questions.md` that are genuinely required to reach **95% confidence** (never ask questions just to ask). In chat, only say: `"Added X questions to questions.md."`
- **Fold Answers In:** Once the user writes answers in `questions.md`, fold those decisions into `overview.md` and generate/update the phased `todos.md`.
- **One Checkmark at a Time:** Complete **only one** unchecked item in `todos.md`, run tests/validation (`npm test` / `npx tsc --noEmit`), mark it `[x]`, and **STOP** for human code review before touching the next item.
- **Course Corrections:** If a review comment redirects you or you hit ambiguity mid-code, stop immediately and add a new question to `questions.md`.
- **Unit Tests:** Every feature in `src/core/` MUST include Vitest unit tests covering **general cases and edge cases** (bounds, invalid states, duplicate/missing IDs).
- **Git & CI/CD (Mandatory):** NEVER merge locally into `main` or push directly to `main`. Always commit and push to the feature branch (`<version>-<feature-name>`) and merge into `main` via a GitHub Pull Request after CI checks pass.