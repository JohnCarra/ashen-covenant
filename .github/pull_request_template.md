## Summary
- Feature / version folder: `features/<version>-<feature-name>/`
- What changed and why:

## Checklist
- [ ] Changes live on a feature branch (never pushed directly to `main`)
- [ ] `src/core/` stays 100% pure TypeScript (zero DOM, Canvas, `AudioContext`, or `localStorage` imports)
- [ ] `src/ui/` uses zero `innerHTML` / unsafe DOM sinks and displays plain-English values (no raw dice notation)
- [ ] New or changed `data/*.json` content is UTF-8 (no BOM) and passes Zod validation
- [ ] Unit tests added or updated in `tests/` covering general and edge cases

## Validation
- [ ] `npm run check:hygiene`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
