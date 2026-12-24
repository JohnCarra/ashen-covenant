# Security Policy

## Supported Versions

Only the latest release line on `main` receives security fixes and dependency updates:

| Version | Supported |
| --- | --- |
| `0.15.x` (`main`) | Yes |
| `< 0.15.0` | No |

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
- **In scope:** Browser client (`index.html`, `src/`, `public/assets/`), runtime JSON data validation (`data/*.json`), save serialization/deserialization, npm dependency tree (`package.json`, `package-lock.json`), and GitHub Actions CI/CD workflows (`.github/workflows/`).
- **Local-only tooling (not shipped to browsers):** `scripts/slice_assets.py` is an offline developer utility that reads local `raw_assets/` files to generate static PNGs and `public/assets/manifest.json`. It is not executed in CI or production.

---

## Implemented Security Controls

### CI/CD & Supply-Chain Hardening
- **Least-privilege workflows:** All workflows (`ci.yml`, `codeql.yml`, `pages.yml`) set top-level `permissions: {}` and grant only the minimum per-job scopes required.
- **SHA-pinned actions & hardened checkouts:** All GitHub Actions are pinned to full commit SHAs, run with explicit `timeout-minutes` and concurrency limits, and check out code with `persist-credentials: false`.
- **Node.js 24 native actions:** Workflows run on Node.js 24 and Node 24-native action releases with zero deprecated Node.js 20 actions.
- **SHA-256 Git compatibility:** All checkout steps explicitly pass `GIT_DEFAULT_HASH: sha256`.
- **Automated dependency updates:** Dependabot (`.github/dependabot.yml`) checks `npm` (grouping dev-dependencies) and `github-actions` weekly on Mondays.

### Automated Scanning
- **CodeQL SAST:** `.github/workflows/codeql.yml` analyzes both `javascript-typescript` and `actions` using the `security-extended` query suite on pushes to `main`, pull requests to `main`, and a weekly Monday schedule.
- **Dependency auditing:** Both `ci.yml` and `pages.yml` enforce `npm audit --audit-level=high` against the lockfile (`npm ci`).

### Application & Browser Defenses
- **Pure headless simulation:** `src/core/` has zero DOM, Canvas, `AudioContext`, or `localStorage` imports, keeping game rules isolated from browser sinks.
- **Safe DOM rendering:** `src/ui/` avoids `innerHTML`, `outerHTML`, and dynamic code evaluation, rendering all text through safe DOM APIs.
- **Prototype-safe lookups & schema validation:** Core catalog and state lookups guard property access with `Object.hasOwn()`, and all bundled `data/*.json` content is validated at load time with **Zod**.

---

## Known Security Considerations & Deployment Notes

- **Content Security Policy (CSP):** A `<meta http-equiv="Content-Security-Policy">` tag was intentionally removed from `index.html` so Vite dev/HMR inline styles and source maps function across browsers. GitHub Pages does not support custom HTTP response headers; if you self-host `dist/` behind a custom web server or CDN, configure strict HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Frame-Options: DENY`).
- **Save-file validation (`localStorage`):** `deserializeSession` currently performs structural type checks and backward-compatible field defaults rather than full Zod schema validation. Avoid pasting untrusted third-party save JSON into `localStorage`; full schema validation of saved sessions is tracked on the roadmap.