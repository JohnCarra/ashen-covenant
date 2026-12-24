# Security Policy

## Supported Versions
Only the latest release line on `main` (currently `0.14.x`) receives security updates.

## Reporting a Vulnerability
Please report security vulnerabilities privately using **GitHub Security Advisories** (`Security` tab → `Report a vulnerability`) rather than opening a public issue.

## Security Practices in This Repository
- **Least-privilege CI/CD:** All GitHub Actions workflows default to `permissions: {}` and grant only the minimal per-job permissions needed.
- **Supply-chain hardening:** Third-party and official GitHub Actions are pinned to verified full commit SHAs, checked out with `persist-credentials: false`, and updated automatically via Dependabot (`.github/dependabot.yml`).
- **Node.js 24 native actions:** All workflows run on Node.js 24-native action releases with zero deprecated Node.js 20 actions.
- **SHA-256 Git compatibility:** All checkout steps explicitly pass `GIT_DEFAULT_HASH: sha256`.
- **Static & dependency scanning:** CodeQL (`javascript-typescript` and `actions`, `security-extended` query suite) and `npm audit --audit-level=high` run automatically in CI.
- **Browser hardening:** UI rendering avoids `innerHTML` and other unsafe DOM sinks, and `localStorage` saves are validated on load. (Meta CSP was removed from `index.html` so Vite dev/HMR inline styles and sourcemaps work across browsers; configure strict CSP via HTTP headers when deploying behind a custom host.)
