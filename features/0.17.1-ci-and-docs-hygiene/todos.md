# Todos — 0.17.1-ci-and-docs-hygiene

*Agent: Full end-to-end autonomous execution is pre-approved. Conserve quota: DO NOT read `data/zones.json` or unrelated `src/` files—only inspect `.github/`, root docs, `docs/`, `package.json`, and directory listings of `src/`. Execute all phases in order, validate, check off `[x]`, commit per phase, and push. Do NOT merge to `main`.*

## Phase 1: CI/CD & GitHub Workflow Audit (`.github/`, `.gitignore`)
- [ ] Inspect `.github/workflows/`, `.github/dependabot.yml`, `package.json`, and `.gitignore`; harden workflows with least-privilege `permissions:`, `concurrency:` groups, automated `src/core/` purity + `src/ui/` `innerHTML`/dice checks in CI, and clean action pinning/Dependabot alignment
  - Validation: Verify valid YAML syntax for all `.github/` files and run `npx tsc --noEmit`, `npm test`, `npm run build`

## Phase 2: Workflow & Security Docs (`feature-workflow.md`, `SECURITY.md`)
- [ ] Update `feature-workflow.md` (and `CONTRIBUTING.md` if present) to document the PowerShell spec-folder workflow, PR-gated `main` merges, branch auto-deletion, local cleanup, and Git tag milestone archiving, and sync `SECURITY.md` with Zod save validation (`persistence.ts`), zero-`innerHTML` UI policy, and CI gates
  - Validation: Confirm all referenced file paths and commands exist and are accurate

## Phase 3: README, GDD & Changelog Sync (`README.md`, `docs/GDD.md`, `CHANGELOG.md`)
- [ ] Update `README.md`, `docs/GDD.md`, and `CHANGELOG.md` to accurately reflect `0.17.0`–`0.17.1` features, controls, `slice_assets.py` art pipeline, modular `src/core/` architecture, and updated roadmap (removing any stale placeholder notes)
  - Validation: `npx tsc --noEmit`, `npm test`, `npm run build` all pass cleanly

## Phase 4: Final Check & Push
- [ ] Verify clean `git status` on `0.17.1-ci-and-docs-hygiene`, push to `origin`, and print PR link, summary of CI/doc updates, and any recommended one-time GitHub repo settings (e.g., branch protection / required status checks). **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit