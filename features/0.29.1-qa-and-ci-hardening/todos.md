# Todos — 0.29.1-qa-and-ci-hardening

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all phases in order, validate after every phase, check off `[x]`, commit per phase, push, and open the GitHub PR via `gh` CLI. Keep all copy, comments, docs, and PR text 100% original with zero third-party game/studio references. Do NOT merge to `main`.*

## Phase 1: Full-Campaign Integration, Save-Migration & Invariant Guards (`tests/integration/`, `tests/fixtures/saves/`, `scripts/check-hygiene.mjs`)
- [x] Add `tests/integration/campaignPaths.test.ts` (all 3 faction paths + low/high Corruption -> Modular Epilogue), `tests/fixtures/saves/` + `tests/integration/saveMigration.test.ts` (frozen legacy save compatibility), and invariant guards in `scripts/check-hygiene.mjs` / tests (zone exits, `transitions.json` coverage, sprite/portrait integrity, terminology check)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm test`

## Phase 2: Playwright Headless Browser E2E & Vitest V8 Coverage (`playwright.config.ts`, `tests/e2e/`, `package.json`)
- [ ] Install `@playwright/test` and `@vitest/coverage-v8`, configure `playwright.config.ts` (`vite preview`, Chromium, CI `github` + `html` reporters) and V8 coverage (`npm run test:coverage`), and implement deterministic browser smoke tests in `tests/e2e/smoke.spec.ts` (new game -> prologue -> intro room -> cellar Exit Gate -> zero console/page errors)
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm run test:coverage`, `npm run build`, and `npm run test:e2e`

## Phase 3: Hardened Free GitHub Actions CI/CD, Docs & Automated PR (`.github/workflows/`, `package.json`, `CHANGELOG.md`, `README.md`)
- [ ] Upgrade `.github/workflows/` CI into parallel `quality-and-tests`, `playwright-e2e` (with `~/.cache/ms-playwright` caching + `install-deps` on cache hit), and `build-check` jobs with least-privilege `permissions`, `concurrency`, and `timeout-minutes`; bump `package.json` to `0.29.1`, run `npm run docs:sync`, update `CHANGELOG.md` and `README.md`, check off `todos.md`, commit per phase, push `0.29.1-qa-and-ci-hardening`, and open the GitHub PR via `gh` CLI (deleting temp `--body-file` afterward). Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All local checks green on final commit and live PR URL returned