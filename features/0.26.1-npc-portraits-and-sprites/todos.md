# Todos — 0.26.1-npc-portraits-and-sprites

*Agent: Full end-to-end autonomous execution is pre-approved. Execute all items in order, validate (`npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run build`), check off `[x]`, commit, push, and open the GitHub PR via `gh` CLI. Do NOT merge to `main`.*

- [x] Fix dialogue portrait resolution in `src/ui/` so all new NPC `spriteId`s (`alchemist`, `artisan`, `townsfolk`, `townsfolk_2`, etc.) resolve to their `public/assets/npcs/<spriteId>.png` (with elder PNG fallback, never blank) and frame cleanly in the dialogue modal
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, and `npm run build`
- [ ] Audit every NPC across all `maps/*.tmj` and `data/zones/*.json` (including `foundry_courtyard`), assign valid pixel-art `spriteId`s, update `canvasRenderer.ts` so `"elder"` / unset `spriteId` falls back to the pixel-art elder PNG instead of the procedural silhouette, and re-import updated `.tmj` maps via `npm run import:tiled`
  - Validation: `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build`
- [ ] Add a regression test asserting every NPC across all zones resolves to an existing PNG sprite and dialogue portrait on disk; bump `package.json` to `0.26.1`, run `npm run docs:sync`, update `CHANGELOG.md`, check off `todos.md`, commit, push `0.26.1-npc-portraits-and-sprites`, and open the GitHub PR via `gh` CLI (deleting temp `--body-file` afterward). Print the live PR URL and **STOP — do NOT merge**.
  - Validation: All checks green on final commit and live PR URL returned