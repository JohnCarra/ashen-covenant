# 0.29.1 — QA, Regression, Playwright E2E & Free GitHub CI/CD Overhaul

## Initial Vibe
Harden *Ashen Covenant* before expanding mechanics and zones: add full-campaign headless integration tests, frozen legacy-save migration fixtures, stricter map/data/lore invariant guards, real browser E2E smoke tests with Playwright, Vitest V8 coverage reporting, and a fast, parallel, least-privilege GitHub Actions CI pipeline.

## Originality Guardrail
- Keep all tests, fixtures, comments, docs, changelogs, and PR descriptions 100% original to *Ashen Covenant* with zero references to any third-party games, franchises, or studios. Use "Binder" terminology consistently.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Full-Campaign Integration, Save Migration & Invariant Guards (`tests/integration/`, `tests/fixtures/saves/`, `scripts/check-hygiene.mjs`)
- Add headless end-to-end integration tests (`tests/integration/campaignPaths.test.ts`) simulating:
  - New-game start (`foundry_quarters` -> `foundry_cellar` Exit Gate -> `foundry_courtyard` -> town hubs -> climax).
  - All 3 faction allegiance paths (`iron_covenant`, `ashbound`, `free_artificers`) plus low vs. high Corruption (`unblemished` vs. `consumed`) resolving cleanly into the Modular Epilogue.
- Add frozen legacy-save JSON fixtures (`tests/fixtures/saves/`) representing pre-faction, pre-prologue, and pre-relic save shapes, and assert lossless, crash-free loading with clean defaults (`tests/integration/saveMigration.test.ts`).
- Strengthen `scripts/check-hygiene.mjs` (and/or integrity tests) so CI automatically fails if any zone lacks a reachable exit, lacks a `data/transitions.json` entry, references a missing sprite/portrait, or reintroduces legacy terminology.

### 2. Playwright Headless Browser E2E & Vitest V8 Coverage (`playwright.config.ts`, `tests/e2e/`, `package.json`)
- Add `@playwright/test` and `@vitest/coverage-v8` as devDependencies.
- Configure `playwright.config.ts` targeting `vite preview` on Chromium only:
  - `trace: "on-first-retry"`, `screenshot: "only-on-failure"`, `retries: process.env.CI ? 2 : 0`, `reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list"`.
- Add deterministic smoke tests (`tests/e2e/smoke.spec.ts`) verifying:
  - Title screen -> character creation -> prologue -> `foundry_quarters` render with zero uncaught `pageerror` or console errors.
  - Transitioning through `foundry_cellar` (including the Exit Gate) and verifying town/camp rendering stays responsive without runaway DOM growth.
- Add `npm run test:coverage` (V8 provider, `text` + `json-summary` reporters, realistic baseline threshold on `src/core/`) and `npm run test:e2e`.

### 3. Upgraded Free GitHub Actions CI/CD (`.github/workflows/`)
- Upgrade CI workflows for `push` (`main`) and `pull_request` (`main`) using free `ubuntu-latest` runners:
  - Top-level least-privilege `permissions: { contents: read }`, `concurrency` with `cancel-in-progress: true`, and explicit `timeout-minutes` on every job.
  - Parallel jobs:
    1. `quality-and-tests`: `npm ci`, `npm run check:hygiene`, `npx tsc --noEmit`, `npm run test:coverage`, and `npm audit --audit-level=high`.
    2. `playwright-e2e`: cache `~/.cache/ms-playwright` keyed on `${{ runner.os }}-playwright-${{ hashFiles('package-lock.json') }}`, run `npx playwright install --with-deps chromium` on cache miss or `npx playwright install-deps chromium` on cache hit, run `npm run build` and `npm run test:e2e`, and upload `playwright-report/` on failure (`retention-days: 7`).
    3. `build-check`: `npm run build` and write a clean bundle-size summary to `$GITHUB_STEP_SUMMARY`.
  - Keep existing CodeQL and GitHub Pages deploy workflows intact and non-conflicting.

### 4. Version Bump, Docs Sync & Automated PR (`package.json`, `CHANGELOG.md`, `README.md`)
- Bump `package.json` to `0.29.1`, run `npm run docs:sync`, update `CHANGELOG.md` and `README.md` with the new test/CI commands, verify all checks pass locally (`npm run check:hygiene`, `npx tsc --noEmit`, `npm run test:coverage`, `npm run build`, `npm run test:e2e`), check off `todos.md`, commit per phase, push, and open the GitHub PR via `gh` CLI (do NOT merge).