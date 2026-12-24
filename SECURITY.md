# Security Policy

## Supported Versions

Only the latest release line on `main` receives security fixes and dependency updates:

| Version | Supported |
| --- | --- |
| `0.17.x` (`main`) | Yes |
| `< 0.17.0` | No |

## Reporting a Vulnerability

Please report security vulnerabilities **privately** using GitHub Security Advisories rather than opening a public issue:

- **Private Advisory Form:** https://github.com/JohnCarra/ashen-covenant/security/advisories/new

When reporting an issue, please include:
- A clear description of the vulnerability and affected file(s) or workflow(s).
- Steps to reproduce or a minimal proof of concept.
- Potential impact (e.g., XSS, supply-chain tampering, CI privilege escalation, save-data corruption).

Please allow reasonable time for investigation and remediation before public disclosure.

---

## Scope & Architecture Posture

Ashen Covenant is a **100% client-side static web application** hosted via GitHub Pages:
- **No backend or telemetry:** The app makes no external API calls, uses no cookies or authentication, and collects zero analytics.
- **Client-only storage:** Only browser `localStorage` is used (game saves and the SFX mute toggle `ashen_covenant_sfx_muted_v1`).
- **In scope:** Browser client (`index.html`, `src/`, `public/assets/`), runtime JSON data validation (`data/*.json`), Zod save serialization/deserialization (`src/core/persistence.ts`), npm dependency tree (`package.json`, `package-lock.json`), and GitHub Actions CI/CD workflows (`.github/workflows/`).
- **Build/CI & offline tooling (not shipped to browsers):** `scripts/check-hygiene.mjs` runs locally and in CI to enforce architecture/DOM hygiene; `scripts/slice_assets.py` is an offline developer utility that reads local `raw_assets/` files to generate static PNGs and `public/assets/manifest.json` (not executed in CI or production).

---

## Implemented Security Controls

### CI/CD & Supply-Chain Hardening
- **Least-privilege workflows:** All workflows (`ci.yml`, `codeql.yml`, `pages.yml`) set top-level `permissions: {}` and grant only the minimum per-job scopes required. In `pages.yml`, the `build` job is restricted to `contents: read`, while elevated `pages: write` and `id-token: write` permissions are scoped strictly to the `deploy` job.
- **Concurrency safety:** PR runs in `ci.yml` and `codeql.yml` cancel superseded runs (`cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`), while `main` Pages deployments use `cancel-in-progress: false` so live deploys never abort mid-flight.
- **SHA-pinned actions & hardened checkouts:** All GitHub Actions are pinned to full commit SHAs with inline version comments, run with explicit `timeout-minutes`, and check out code with `persist-credentials: false`.
- **Node.js 24 native actions:** Workflows run on Node.js 24 and Node 24-native action releases with zero deprecated Node.js 20 actions.
- **SHA-256 Git compatibility:** All checkout steps explicitly pass `GIT_DEFAULT_HASH: sha256`.
- **Automated dependency updates:** Dependabot (`.github/dependabot.yml`) checks `npm` (grouping dev-dependencies) and `github-actions` weekly on Mondays.

### Automated Scanning & Static CI Gates
- **CodeQL SAST:** `.github/workflows/codeql.yml` analyzes both `javascript-typescript` and `actions` using the `security-extended` query suite on pushes to `main`, pull requests to `main`, and a weekly Monday schedule.
- **Dependency auditing:** Both `ci.yml` and `pages.yml` enforce `npm audit --audit-level=high` against the lockfile (`npm ci`).
- **Architecture & UI hygiene gate:** `ci.yml` runs `npm run check:hygiene` (`scripts/check-hygiene.mjs`) on every PR and push to `main`, blocking browser/DOM/Canvas/Storage/Audio imports in `src/core/`, unsafe DOM sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`) and raw dice notation (`\d+d\d+`) in `src/ui/`, and UTF-8 BOMs in `data/*.json`.

### Application & Browser Defenses
- **Strict Zod save validation:** `src/core/persistence.ts` validates loaded save JSON through full **Zod `safeParse`** schemas before hydrating a session, safely rejecting malformed, corrupted, or unexpected payloads while preserving backward-compatible defaults for older saves.
- **Pure headless simulation:** `src/core/` has zero DOM, Canvas, `AudioContext`, or `localStorage` imports, keeping game rules isolated from browser sinks.
- **Zero-`innerHTML` UI policy:** `src/ui/` prohibits `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, and dynamic code evaluation, rendering all text through safe DOM APIs (`textContent`, `createElement`) and enforced automatically in CI.
- **Prototype-safe lookups & catalog validation:** Core catalog and state lookups guard property access with `Object.hasOwn()`, and all bundled `data/*.json` content is validated at load time with **Zod**.

---

## Known Security Considerations & Deployment Notes

- **Content Security Policy (CSP):** A `<meta http-equiv="Content-Security-Policy">` tag was intentionally removed from `index.html` so Vite dev/HMR inline styles and source maps function across browsers. GitHub Pages does not support custom HTTP response headers; if you self-host `dist/` behind a custom web server or CDN, configure strict HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Frame-Options: DENY`).
- **Client-side save trust model (`localStorage`):** Although `src/core/persistence.ts` strictly validates save payloads with Zod `safeParse` to prevent malformed-state crashes or injection, `localStorage` remains user-editable client storage for a single-player offline game.
