# 0.19.0-combat-animations — Overview

## Goal
Deliver kinetic, readable CRPG combat animations and hit-feel across every player action, construct ability, enemy strike, and boss encounter while preserving `src/core/` purity and crisp turn pacing.

## Scope
1. **Universal Actor Attack & Cast Animations**
   - Directional melee lunges, strike arcs, and recoil recovery for all actors (player classes, constructs, enemies, bosses).
   - Switch playable humanoid classes to their `attack` and `cast` sprite frames (`128x104`) during action execution, returning cleanly to idle.
   - Distinct wind-up telegraphs, lunge/recoil motion, and ability visuals for all enemies, constructs, and bosses (`128x120` bosses/golem included): Iron Wardens, Vigil Arbalests, Clay Hounds, Lantern Wisps, Ironback Boars, Ash Golems, Gate-Captain Varek, and Arch-Warden Malakor.
2. **Projectiles, Spell VFX & Impact Feedback**
   - Traveling projectiles (bolts, arrows, arcane orbs, wisp bolts, acid/ember bursts) for player, construct, and enemy ranged/spell actions.
   - Impact bursts leveraging existing `public/assets/vfx/` sprites with procedural canvas particle fallbacks.
   - Hit-flash tints on damaged targets, micro-screen-shake on crits/heavy hits/boss abilities, floating damage/heal/status popups, construct summon materialization effects, and death fade/collapse animations.
3. **Animation Queue & Turn Pacing**
   - Pure headless animation/timing state machine and event-to-cue mapper testable via Vitest, consumed by `src/render/` on `requestAnimationFrame`.
   - Sequenced enemy turn playback so every enemy action is clearly legible without sluggish pauses, backed by an input-lock watchdog so combat never deadlocks.

## Non-Goals & Guardrails
- `src/core/` remains 100% pure headless TypeScript (zero DOM, Canvas, `AudioContext`, or `localStorage`).
- Zero `innerHTML` and zero raw dice notation (`\d+d\d+`) in `src/ui/`.
- Never read `data/zones.json` in full.
- No new external asset downloads; reuse normalized PNGs in `public/assets/` plus procedural Canvas VFX.