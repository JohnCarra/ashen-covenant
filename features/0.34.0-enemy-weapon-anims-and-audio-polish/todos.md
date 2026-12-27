# 0.34.0-enemy-weapon-anims-and-audio-polish — Task Checklist

## Phase 1: Slice & Wire 14 Dedicated Combat Attack Poses (Commit 1)
- [x] Update `scripts/slice_assets.py` to detect and slice `enemy_attacks`, `construct_attacks`, `creature_attacks`, and `town_guard_attack` (supporting `.png`/`.jpg`/`.jpeg`/`.webp`) from `raw_assets/` with clean white-background flood-fill removal, anti-halo edge cleanup, and bottom-center isometric anchoring matching existing sprites.
- [x] Run `python scripts/slice_assets.py` to generate all 14 `_attack` PNGs under `public/assets/` (`guard_iron_warden_attack`, `guard_vigil_arbalest_attack`, `outlands_raider_attack`, `gate_captain_varek_attack`, `arch_warden_malakor_attack`, `clay_hound_attack`, `lantern_wisp_attack`, `ironback_boar_attack`, `ash_golem_attack`, `obsidian_sentinel_attack`, `cinder_weaver_attack`, `ash_stalker_attack`, `bile_crawler_attack`, `town_guard_attack`) and update `public/assets/manifest.json`.
- [x] Ensure `scripts/bake_2d_anims.py` does not mistakenly overwrite or bake `_attack` poses as idle loops, and wire `src/render/assetLoader.ts` + `src/render/combatAnimations.ts` to swap actors cleanly to their `_attack` sprite during strikes/casts with safe fallback.
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 1.

## Phase 2: Weapon-Accurate Combat Choreography (Commit 2)
- [x] Define explicit weapon choreography profiles (`thrust`, `crossbow`, `cleave`, `hammer`, `bite`, `spell`) in `src/render/combatAnimations.ts` mapped cleanly by actor/weapon/skill type.
- [x] Implement `thrust` (halberd/spear): quick rear brace -> fast linear forward jab + `_attack` pose + tapered directional metallic thrust streak along the exact vector to target (no curved sword crescent).
- [x] Implement `crossbow` (Vigil Arbalest, Outlands Raider): ~110ms aim-lock telegraph -> `_attack` pose -> crisp backward shoulder recoil + tiny bowstring puff -> oriented bolt projectile spawning from muzzle offset with faint slipstream trail -> target hit-flash, recoil, and hit-stop strictly on bolt arrival.
- [x] Implement `cleave` (sword/greatsword with flame tint for Malakor), `hammer` (raised heavy slam + ground shockwave ring + stronger micro-shake for Varek/golems), `bite` (pounce/gore charge for beasts), and `spell` (cast flare + oriented elemental/acid projectile arriving before impact VFX).
- [x] Pass `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, and commit Phase 2.

## Phase 3: Realistic Crossbow Audio, Visual Readability Fixes, Tests, Docs & PR (Commit 3)
- [x] Audit `data/audio.json` and `raw_assets/audio/` to separate crossbow/ranged audio into crisp dry mechanical release (`crossbow_fire`) and realistic dry piercing impact (`crossbow_hit`) / tight armored deflect (`crossbow_armor_hit`)—transcoding any newly selected CC0 clips to mono `.ogg`, updating `CREDITS.md`/`LICENSES.txt` if needed, applying gentle Web Audio BiquadFilter shaping if helpful, and ensuring every ranged/spell impact sound fires strictly on projectile arrival.
- [x] Fix the unlit-corner dark-silhouette bug in `src/render/`: verify why actors outside brazier radii in dungeon zones still darkened to near-black in `0.33.1`, and ensure actors genuinely stay >= 65–70% readable in dark dungeon corners without painting a colored floor halo under the player or breaking Y-sorted wall/pillar occlusion.
- [x] Hide or smoothly fade floating world labels (e.g., exit signs) whenever their projected screen coordinates overlap the bottom HUD bar or side panels so clipped text never peeks out behind UI chrome.
- [x] Add/expand unit tests (`tests/combatFeel.test.ts`, `tests/audioManifest.test.ts`, `tests/lightingOcclusion.test.ts`) verifying weapon choreography profile mapping, projectile-arrival impact timing, crossbow audio manifest cues, actor corner readability, and world-label HUD overlap culling.
- [x] Bump `package.json` to `0.34.0`, run `npm run docs:sync`, update `CHANGELOG.md`, `README.md`, `CREDITS.md`, and `docs/GDD.md`.
- [x] Verify `npm run check:hygiene`, `npx tsc --noEmit`, `npm test`, `npm run test:e2e`, and `npm run build` all pass cleanly, check off `todos.md`, commit Phase 3, push, and open PR.
