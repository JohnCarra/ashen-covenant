# 0.19.0-combat-animations — Execution Todos

## Phase 1: Pure Animation State & Event Pipeline
- [ ] Inspect `src/core/combat.ts`, `src/core/skills.ts`, `src/core/binding.ts`, `src/core/session.ts`, and `src/render/` (`canvasRenderer.ts`, `camera.ts`, `sprites.ts`, `assetLoader.ts`) to map all combat events, actor IDs, and `public/assets/vfx/` sprite keys.
- [ ] Add structured combat visual events (or an adapter over existing combat results) without introducing any browser/DOM/Canvas dependencies into `src/core/`.
- [ ] Build a pure, deterministic animation timeline/queue module (e.g., `src/render/combatAnimState.ts` or headless helper) managing:
  - Sequenced action beats (`windup` -> `lunge/projectile` -> `impact` -> `recover`),
  - Actor pose overrides (`idle`, `attack`, `cast`, `hit`, `dead`),
  - Directional lunge/recoil offsets in isometric screen space,
  - Active projectiles, VFX bursts, particles, hit-flashes, floating popups, summon materialization, death fade/collapse, and camera trauma/shake,
  - Turn-pacing queue with max-duration watchdog so player input can never deadlock.

## Phase 2: Universal Actor, Enemy & Boss Animations
- [ ] Wire playable classes to switch to `attack` / `cast` sprite frames for the active window of melee, ranged, and spell actions.
- [ ] Implement directional lunge/recoil and distinct telegraph/attack/cast visuals for every enemy, construct, and boss:
  - Iron Wardens (shield-brace telegraph + heavy melee lunge + metallic spark impact)
  - Vigil Arbalests (aim wind-up + recoil + fast crossbow bolt projectile)
  - Clay Hounds (crouch telegraph + snappy pounce lunge + claw slash)
  - Lantern Wisps (glow pulse wind-up + arcane bolt projectile + spectral burst)
  - Ironback Boars (snort/pullback telegraph + charge lunge + dust/heavy impact)
  - Ash Golems (heavy wind-up + ground-slam/lunge + ash/ember shockwave + micro-shake)
  - Gate-Captain Varek (command/blade telegraph + heavy strike/cleave VFX + screen shake)
  - Arch-Warden Malakor (boss cast/strike telegraph + high-impact arcane/ash VFX + screen shake)
- [ ] Add construct summon materialization effect (rising energy ring / fade-in scale pulse) and actor death collapse/fade-out animation.

## Phase 3: Projectiles, VFX, Camera Shake & Floating Popups
- [ ] Render traveling projectiles with orientation/trail between attacker and target isometric positions.
- [ ] Render `public/assets/vfx/` impact sprites with procedural canvas particle fallbacks where no sprite exists.
- [ ] Add target hit-flash tint, crit/heavy/boss micro-screen-shake in `camera.ts`, and legible floating damage/heal/status/miss popups.
- [ ] Synchronize existing Web Audio SFX triggers with strike/launch/impact beats where appropriate.

## Phase 4: Turn Pacing, Tests, Hygiene & Release Prep
- [ ] Sequence enemy turn animations cleanly (crisp beat durations, e.g., ~220-380ms per enemy action, overlapping tail recovery so multi-enemy turns stay snappy).
- [ ] Ensure input locking during active combat beats has a hard watchdog fallback and cleanly unlocks on combat end, zone transition, load, or reset.
- [ ] Add comprehensive Vitest unit tests for pure animation queue sequencing, pose/offset interpolation, projectile travel, enemy/boss cue mapping, death/summon states, and watchdog unlock.
- [ ] Run `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and `npm run build` — fix all issues until green.
- [ ] Bump `package.json` version to `0.19.0`, run `npm run docs:sync`, and update `CHANGELOG.md` and `README.md`.
- [ ] Commit all changes cleanly and push `0.19.0-combat-animations` to `origin`.