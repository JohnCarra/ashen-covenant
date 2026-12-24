# 0.19.0-combat-animations — Pre-Locked Decisions

1. **Where should animation state live to keep `src/core/` pure?**
   - **Locked:** `src/core/` emits only pure data (combat action/event records with actor IDs, skill/attack type, positions, damage, crit, status, summon, death flags). All animation queues, interpolation, sprite-frame overrides, particles, and camera shake live in `src/render/` (with pure TS state helpers isolated from Canvas APIs so Vitest can test them directly).

2. **How should multi-enemy turns be paced?**
   - **Locked:** Sequential beats per enemy action with compact timings (~220-380ms active beat + brief overlap on recovery) so every enemy strike is readable without dragging out large fights. Include a hard safety timeout/watchdog that flushes stalled animations and restores player input.

3. **How should missing VFX assets be handled?**
   - **Locked:** Discover and use all existing normalized PNGs in `public/assets/vfx/` first; fall back seamlessly to procedural Canvas bursts/trails/particles so no action is ever un-animated or throws on a missing sprite.

4. **Should `data/zones.json` be read?**
   - **Locked:** Never open or read `data/zones.json` in full. Rely on TypeScript types, `src/core/` definitions, and targeted grep only if an ID lookup is strictly needed.

5. **Version & release hygiene?**
   - **Locked:** Bump `package.json` to `0.19.0`, run `npm run docs:sync`, update `CHANGELOG.md` and `README.md`, and verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` all pass before pushing.