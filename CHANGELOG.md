# Changelog

All notable changes to **Ashen Covenant** are documented in this file.

## [0.33.1] — 3-Tier Zone Lighting Calibration, Actor Readability Floor & Map-Bounds Particle Cleanup
### Phase 1: 3-Tier Zone Lighting Calibration & Visual Glitch Fixes
- Extended the `LightingModeSchema` (`src/core/lighting.ts`), `ZoneLightingSchema` (`src/core/zoneSchema.ts`), and `scripts/check-hygiene.mjs` validation to support `"overcast"` alongside `"daylight"`, `"dungeon"`, and `"twilight"`, and updated all 11 entries in `data/lighting.json` to a common-sense 3-tier split: full open-air `"daylight"` for `ash_gate_camp`, `ashfall_outpost`, `ashen_causeway`, and `cinderwood_ruins` (bypassing cave darkness, player lantern halos, and grimdark washes while keeping closed building interiors shadowed via Fog of War), open-air `"overcast"` ash-sky lighting for `foundry_courtyard` (~85% even ambient brightness with cool ash-sky cast, soft directional shadows, localized warm brazier accents, and zero cave shadows), and calibrated `"dungeon"` multiplicative lighting for indoor/underground zones (`foundry_quarters`, `foundry_cellar`, `smugglers_alcove`, `wardens_gate`, `sunken_cistern`, `crucible_sanctum`).
- Calibrated `"dungeon"` ambient floors in `data/lighting.json`, `src/render/pixiTextures.ts`, `src/render/pixiLighting.ts`, and `src/render/pixiEffects.ts` to a readable cool-slate luminance (`>= 0.35`, ~0.36–0.42 in subterranean zones), expanded brazier/bonfire/torch/lantern/forge light radii by ~40–50% with a dedicated smoother multi-stop radial falloff texture (`getLightFalloffTexture`), and softened explored-fog/shadow-crush parameters so multi-brazier rooms illuminate their centers naturally while corners and spaces behind walls stay moody.
- Added pure map-bounds particle containment helpers (`computePlayableTileBounds`, `isPointWithinTileBounds`, `clampPointToTileBounds`, `wrapPointInTileBounds`, `isPlayableAmbientParticleTile`) in `src/core/lighting.ts` and updated `AtmosphericEffectsSystem.updateParticles` (`src/render/pixiEffects.ts`) so drifting embers, ash, dust, and shadow mist circulate strictly within explored playable floor tiles and never spawn or drift in outer black viewport margins.
- Fixed boundary wall-top light bleed (such as additive orange glare across Ash-Gate Camp's lower-left timber wall near Foundry Trail) by adding `isFlameBloomOccludedByForegroundWall` in `src/core/lighting.ts`, clipping additive flame-core blooms in `src/render/pixiLighting.ts` against foreground boundary walls and interior bounds, and tightening localized fire glints in `src/render/pixiRenderer.ts`.

### Phase 2: Actor Minimum Brightness Floor, Tests & Docs Sync
- Added pure actor readability brightness helpers (`DEFAULT_ACTOR_MIN_BRIGHTNESS = 0.68`, `computeActorBrightnessFloor`, `estimateActorTileIllumination`, `computeAmbientLuminance`) in `src/core/lighting.ts` and a batch-friendly `actorReadabilityLiftLayer` sprite pool in `src/render/pixiRenderer.ts` (`lightingLayer` index 2, standard `"add"` blend mode, zero per-actor filters or floor spotlight circles) that enforces a `>= 68%` minimum readable brightness floor for living actors (player, bound constructs, NPCs, enemies) in `"dungeon"` zones while preserving warm firelight up to `100%` and Y-sorted cutaway wall/pillar occlusion attenuation.
- Expanded `tests/lightingOcclusion.test.ts` to cover 3-tier zone assignments (`ash_gate_camp` `"daylight"`, `foundry_courtyard` `"overcast"`, indoor `"dungeon"` ambient floors `>= 0.35`), expanded brazier radii, overcast effects/shadow vectors, actor readability brightness clamping (`>= 0.65` with wall occlusion), map-bounds particle clamping/rejection, and foreground wall-bleed detection; bumped `package.json` to `0.33.1` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.33.0] — Automated 2D Idle Strip Baker, 4-Way Facing & Tactile Combat Feel
### Phase 1: Batch 2D Idle Strip Baker & Animation Registry Population
- Added an idempotent Python 3 + Pillow 2D animation strip baker (`scripts/bake_2d_anims.py`, wired as `npm run bake:anims` in `package.json`) that scans all sliced actor sprites under `public/assets/` (playable classes including directional poses, constructs, enemies, bosses, and town NPCs) and generates 33 crisp, foot-anchored 4-frame horizontal idle PNG strips under `public/assets/sprites/anim/`.
- Implemented pixel-crisp integer breathing for grounded bipeds and quadrupeds (shifting only the upper ~65% of the visible sprite bounding box down 1px on exhale frames while strictly pinning lower legs and feet to the bottom-center anchor), smooth 1–2px vertical float cycles for hovering constructs (`lantern_wisp`, `cinder_weaver`), and auto-detected bright emissive pixel shimmer (±12% brightness pulse across fire, arcane cyan/violet, and caustic accents).
- Populated Zod-validated `data/animations.json` across the full 33-entity cast (42 clips), wired automatic animation strip preloading into `src/render/assetLoader.ts`, and added deterministic per-entity start-frame staggering (`computeDeterministicStartFrame` in `src/render/animationPipeline.ts`) so towns and enemy squads never breathe in unison while preserving `animationSpeed = fps / 60`, `nearest` scaling, and explicit zone-transition VRAM teardown.

### Phase 2: 4-Way Facing, Smooth Walk, Hit-Stop Combat Feel, Tests & Docs Sync
- Wired full 4-way isometric facing (`src/render/walkMotion.ts`, `src/render/pixiRenderer.ts`) mapping movement and combat target vectors to `front_left`, `front_right`, `back_left`, and horizontally mirrored `back_right` directional strips for all three playable classes (`artificer`, `iron_warden`, `ash_hexer`), plus clean horizontal facing flips and baked 4-frame idle playback for enemies, constructs, bosses, and strolling town NPCs.
- Implemented frame-rate-independent smooth tile-to-tile walk interpolation (`WalkMotionSystem` in `src/render/walkMotion.ts`) driven strictly by clamped `deltaMS / 1000` (guarded against tab-switch spikes) with subtle rhythmic step-hop, slight forward travel lean, pooled low-opacity footstep dust puffs (`eventMode = "none"`, skipped under `Effects: Reduced`), and step-synced `.ogg` footstep SFX via the audio engine.
- Upgraded `src/render/combatAnimations.ts` and `src/render/pixiRenderer.ts` to 4-phase combat choreography: brief windup pullback → `_attack`/`_cast` pose swap paired with GPU additive (`blendMode = "add"`, `eventMode = "none"`) directional slash-arc and spell-smear `Graphics` sweeps → clamped 45–60ms hit-stop freeze frame on solid melee/crit impact + crisp pure-white silhouette hit-flash + directional knockback recoil + frame-synced impact SFX → clean recovery back to facing idle (respecting `Effects: Reduced` and Canvas fallback).
- Replaced plain defeated-actor fade-outs with a brief directional stagger followed by a pooled rising ash/ember pixel dispersion dissolve effect (`ashParticles`, with clean zone-transition teardown and simple fade fallback under `Effects: Reduced`).
- Expanded `tests/animationPipeline.test.ts` and added `tests/combatFeel.test.ts` covering 4-way isometric facing resolution, `deltaMS`-clamped walk interpolation, hit-stop clamping, ash-dissolve teardown, and `data/animations.json` PNG strip geometry; bumped `package.json` to `0.33.0` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.32.0] — 2D Wall-Occluded Shadow Casting, Isometric Light Projection & True Daylight Mode
### Phase 1: 2D Wall-Occlusion Shadow Casting, 2:1 Isometric Lights & Directional Actor Shadows
- Implemented pure headless 2D occluder-segment extraction (`extractOccluderSegments` merging solid walls, pillars, and closed doors), a deterministic 2D raycast visibility-polygon solver (`computeVisibilityPolygon` with ±epsilon endpoint/circle-intersection rays sorted by angle and clamped to light radius), and directional shadow vector helpers (`computeDirectionalShadowVector`, `computeDaylightSunShadowVector`) in `src/core/lighting.ts` with zero PixiJS/DOM imports.
- Upgraded `src/render/pixiLighting.ts` (`DynamicLightingSystem`) to render cached world-space PixiJS v8 `Graphics` visibility-polygon masks inside the multiplicative lightmap `RenderTexture` pass so braziers, torches, bonfires, forges, and Exit Gate beacons never bleed through solid stone walls or closed doors and cast crisp shafts of light through open doorways; static masks rebuild only on zone load or door open/close toggles (never per frame), dynamic actor masks rebuild only on tile changes, every mask `Graphics` lives in the display list, and `container.mask = null` is strictly detached before destroying masks, containers, or textures.
- Projected floor light pools as 2:1 isometric ellipses (`ISO_LIGHT_SCALE_Y = 0.5`) lying flat on the ground plane, suppressed the player's personal light halo in lit rooms, twilight hubs, and daylight zones (reserving a restrained warm-amber short-range torch strictly for genuinely dark dungeon corridors), and upgraded character, construct, and NPC ground shadows in `src/render/pixiRenderer.ts` to subtly skew and project away from the nearest unoccluded active light source.

### Phase 2: Dedicated Daylight Mode, Unified Sun & Cloud Shadows, Tests & Docs Sync
- Extended `ZoneLightingPresetSchema` in `src/core/lighting.ts`, `scripts/check-hygiene.mjs`, and all 11 zone entries in `data/lighting.json` with explicit `lightingMode` (`"dungeon"` | `"twilight"` | `"daylight"`), `playerLanternMode`, and optional `sunVector` / `cloudShadowOpacity` parameters (assigning `"daylight"` to `ashfall_outpost`, `ashen_causeway`, and `cinderwood_ruins`, `"twilight"` to `ash_gate_camp` and `foundry_courtyard`, and `"dungeon"` to indoor/underground zones).
- Completely bypassed the multiplicative cave darkness lightmap, player lantern halo, glaze wash, dark vignette, and indoor grimdark color-grading tint in `"daylight"` zones (`src/render/pixiLighting.ts`, `src/render/pixiEffects.ts`, `src/render/pixiRenderer.ts`) so sunlit towns and Outlands render crisp and naturally bright (while preserving closed building interior shadows until doors open and allowing Corruption grading only at higher Corruption tiers).
- Added cached world-space unified angled directional sun shadows (northwest ~35° vector) beneath walls, buildings, trees, pillars, outdoor props, and actors in `"daylight"` zones, plus a seamless procedural slow-drifting cloud shadow overlay (`5–8%` opacity in `src/render/pixiTextures.ts` & `src/render/pixiRenderer.ts`, cleanly bypassed on `Effects: Reduced` or Canvas fallback).
- Added `tests/lightingOcclusion.test.ts` covering wall/pillar/closed-door shadow blocking, open-door light shafts, `lightingMode` Zod schema & 100% zone coverage, player lantern suppression, directional shadow vectors, daylight bypass, 2:1 ellipse projection, and strict `mask = null` teardown ordering; bumped `package.json` to `0.32.0` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.31.2] — True Multiplicative Dark-Fantasy Lighting, Grimdark Shader & Z-Order Fixes
### Phase 1: Z-Order Split, Offscreen Multiplicative Lightmap & Dark-Fantasy Palette
- Fixed the see-through character Z-order bug in `src/render/pixiRenderer.ts` by introducing a dedicated `tacticalFloorLayer` placed directly above `groundLayer` and strictly below `ySortedEntitiesLayer` for floor-level tactical overlays (movement range diamonds, tile highlights, ability floor telegraphs, and isometric selection ellipses), while keeping HP bars, status badges, world labels, floating popups, and NPC speech barks in `worldOverlayLayer` above `lightingLayer` with explicit `destroy({ children: true })` cleanup on zone transitions and renderer disposal.
- Replaced flat darkness overlays in `src/render/pixiLighting.ts` with a GPU offscreen half-resolution `RenderTexture` (`scaleMode: "linear"`, world sprites locked to `"nearest"`) rendered via PixiJS v8 options syntax (`renderer.render({ container, target, clear: true, clearColor })`) cleared to each zone's dark ambient shadow color, accumulating radial point lights with `blendMode = "add"` and compositing over world geometry with `blendMode = "multiply"`, paired with a separate restrained low-alpha `"add"` bloom pass strictly for hot flame cores and explicit `RenderTexture` destruction on resize, zone transition, and disposal.
- Retuned `data/lighting.json` and `src/core/lighting.ts` across all 11 zones toward deeper dark-fantasy ambient shadows (cold midnight-slate in cellars and cisterns, smoky charcoal-umbra in foundries and sanctums, brooding overcast ash outdoors) while braziers, Exit Gate beacons, and the player lantern carve warm, readable light pools (with gentler accessibility scaling under `Effects: Reduced`).
- Shifted water tile rendering in `src/render/pixiTextures.ts` and `src/render/pixiRenderer.ts` from bright aqua to dark murky slate-teal with a stronger recessed shoreline stone lip and subtle flickering warm water glints near braziers, bonfires, and forges; subtly darkened baked/procedural wall cutaway tops and deepened wall/pillar base ambient occlusion shadows.

### Phase 2: Single-Pass Grimdark Shader, Living Atmosphere, HUD Fix, Tests & Release Sync
- Implemented a single-pass GLSL ES 3.0 dark-fantasy color-grading `Filter` in `src/render/pixiEffects.ts` (`GlProgram.from`, premultiplied-alpha safe, `filterArea = app.screen`, `resolution: "inherit"`) unifying subtle shadow crush, gentle S-curve contrast, cold-shadow / warm-highlight split-toning, Ash-Corruption tier grading, and optional furnace heat shimmer without stacking full-screen filters, cleanly bypassed on `Effects: Reduced` or non-WebGL Canvas fallback.
- Upgraded brazier, bonfire, and forge flicker (`computeOrganicFlameVariation` in `src/core/lighting.ts`) to multi-frequency organic radius + intensity variation, added pooled rising amber ember sparks over active fire sources, and added subtle low-opacity drifting shadow mist in dark zones (all respecting `Effects: Reduced` and VRAM teardown).
- Added dark translucent pill backgrounds with thin borders behind floating world exit labels in `src/render/pixiRenderer.ts`, and fixed the left-edge shadow/overflow clipping artifact beside the `PARTY` panel's active portrait card in `src/styles.css`.
- Expanded Vitest (`tests/lightingAndVram.test.ts`) and Playwright Chromium E2E (`tests/e2e/smoke.spec.ts`) coverage for `tacticalFloorLayer` Z-order, half-resolution `RenderTexture` resize/disposal hygiene, `data/lighting.json` dark-fantasy invariants, GLSL ES 3.0 shader / `Effects: Reduced` / Canvas fallback behavior, and `PARTY` card framing; bumped `package.json` to `0.31.2` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.31.1] — Visual Crispness, Lighting Depth & HUD Viewport Polish
### Phase 1: PixiJS v8 Crispness, Cool-Slate Lighting & Zero-Asset 2.5D Depth
- Hardened PixiJS v8 HiDPI pixel-art crispness across `src/render/pixiRenderer.ts`, `src/render/pixiTextures.ts`, `src/main.ts`, and `src/styles.css`: locked `resolution: Math.min(window.devicePixelRatio || 1, 2)`, `autoDensity: true`, `antialias: false`, `roundPixels: true`, pre-load `TextureStyle.defaultOptions.scaleMode = "nearest"`, `Filter.defaultOptions.resolution = "inherit"`, and CSS `image-rendering: pixelated`.
- Added integer-rounded camera screen origin snapping (`roundCameraScreenOrigin` in `src/render/camera.ts`) and pixel-friendly zoom presets (`CRISP_ZOOM_PRESETS`: `100%`, `150%`, `200%` via `snapZoomToPreset` and `stepCameraZoomPreset`) so diagonal isometric edges stay sharp across wheel and button zoom.
- Tuned `data/lighting.json`, `src/core/lighting.ts`, `src/render/pixiLighting.ts`, and `src/render/pixiEffects.ts` to replace flat gray shadows with deeper cool-slate shadow tints, softened radial light falloff and restrained warm amber brazier/torch halos to preserve stone floor detail without bleaching, strictly bypassed the Corruption `ColorMatrixFilter` (and cleared `filterArea`) at `unblemished` Corruption, dialed back ambient darkness, light halos, water shimmer, and vignette under `Effects: Reduced`, and enforced `worldOverlayLayer` (tactical grid, selection rings, telegraphs, HP bars, status badges, quest markers, and floating popups) strictly above `lightingLayer`.
- Added zero-asset 2.5D depth upgrades with clean zone-transition VRAM teardown: soft radial-feathered elliptical contact shadows beneath characters, constructs, NPCs, and props; flattened isometric ellipse selection rings (`scaleY = 0.5`); recessed darkened inner shore lips on water tiles with subtle animated water shimmer/displacement; deterministic per-tile tint jitter (±4.5%) plus baked wall/pillar base ambient occlusion; and a smooth cool-slate radial screen-edge vignette.

### Phase 2: HUD Viewport Polish, Tests & Release Sync
- Reclaimed vertical dungeon viewport space in `src/ui/hud.ts`, `src/main.ts`, and `src/styles.css` by making the Combat Log compact and collapsible when idle, consolidating secondary system controls (`Save`, `Load`, `New Game`, `Effects: High/Reduced`, and the Master/SFX/Ambience Audio Mixer) into a single DOM-only **System Menu** drawer while preserving all keyboard shortcuts, styling the Combat Log and roster scrollbars with dark-theme CSS (`scrollbar-color` and `::-webkit-scrollbar`), and fixing `PARTY` panel header text clipping near `[Q/E]`.
- Expanded Vitest coverage (`tests/cameraAndPersistence.test.ts`, `tests/lightingAndVram.test.ts`) and Playwright Chromium E2E assertions (`tests/e2e/smoke.spec.ts`) covering crisp zoom presets, integer camera rounding, `Effects: Reduced` lighting scaling, scene-graph layer ordering, tile tint jitter, isometric ring ratios, compact HUD height, collapsible Combat Log, `PARTY` header alignment, and System Menu controls; bumped `package.json` to `0.31.1` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.31.0] — Combat AP Balance, File-Backed CC0 Audio Engine & Data-Driven Animation Pipeline
### Phase 1: Combat AP Economy & Melee Balance
- Rebalanced melee-vs-ranged AP economy in `src/core/` and `data/`: tuned **Iron-Warden** with `meleeApCost: 3`, `meleeArmorPenetration: 2`, and `combatStride: 1` (first combat-movement tile per round costs 0 AP, reflected in `getReachableTiles` and persisted across saves), and added a `cooldown: 1` guard to `blight_dart` to eliminate Turn-1 double-dart runaway burst without weakening single-cast Acid pressure.
- Added selectable melee gap-closer skill `vanguard_lunge` (**Vanguard Lunge**, range 3, 3 AP, 5 Soul-Breath, 1-turn cooldown, `armorPenetration: 2`, `dashToTarget: true`) to `data/skills.json`, `src/core/skills.ts`, and `src/core/session.ts` with full range, line-of-sight, Snare, and blocked-landing guards.
- Added `+5` melee accuracy reliability (`MELEE_ACCURACY_BONUS`) and near-miss **Glancing Blows** (`MELEE_GLANCING_WINDOW = 15`, 50% post-armor damage, min 1, non-crit) for melee strikes in `src/core/combat.ts`, plus headless 3-turn multi-seed balance simulations across all three classes (`tests/combatBalance.test.ts`).

### Phase 2: File-Backed CC0 Audio Engine & Mixer UI
- Curated 49 CC0 `.ogg` assets (39 SFX variants + 10 per-zone looping ambience beds) into `public/assets/audio/` with full CC0 1.0 attributions recorded in `public/assets/audio/LICENSES.txt` and `CREDITS.md` (keeping raw source packs untracked).
- Created Zod-validated `data/audio.json` and `src/audio/audioManifest.ts` mapping semantic SFX cues (footsteps, melee swings/impacts, critical hits, ranged shots, spells/statuses, construct cues, UI clicks, doors/levers/loot/forge) and all 11 zones to looping ambience beds.
- Upgraded `src/audio/soundEngine.ts` to file-backed Web Audio decoding with non-repeating multi-variant selection, ±5% pitch/gain jitter, smooth zone-transition ambience crossfading, user-gesture unlock handling, persisted Master/SFX/Ambience gain buses, and graceful fallback to the procedural synthesizer for unmapped or cold-cache cues.
- Added a DOM-only persisted **Audio Mixer** popover (Master / SFX / Ambience sliders + Mute toggle, zero `innerHTML`) in `src/ui/hud.ts`, `src/styles.css`, and `src/main.ts`, enforced disk/zone coverage in `scripts/check-hygiene.mjs`, and added `tests/audioManifest.test.ts`.

### Phase 3: Data-Driven Animation Pipeline, Tests & Release Sync
- Created Zod-validated `data/animations.json` and `src/render/animationPipeline.ts` supporting horizontal spritesheet/strip paths, frame geometry, FPS (`fpsToAnimationSpeed = fps / 60`), loop flags, and named states (`idle`, `walk`, `attack`, `cast`, `hit`, `death`) with starter entries referencing existing sprites on disk.
- Wired PixiJS v8 `AnimatedSprite` playback (`PixiAnimatedEntityManager`) into `src/render/pixiRenderer.ts` preserving global nearest-neighbor pixel scaling and explicit zone-transition VRAM teardown, while falling back seamlessly to static sprites and procedural lunge/bob for any unconfigured entity or state.
- Added a `scripts/check-hygiene.mjs` spritesheet disk guard and `tests/animationPipeline.test.ts` covering schema validation, `fps / 60` math, strip slicing, state transitions, static-sprite fallback, and zone teardown; bumped `package.json` to `0.31.0` and synced `README.md` (`npm run docs:sync`), `CREDITS.md`, and `docs/GDD.md`.

## [0.30.0] — PixiJS v8 WebGL Renderer, Dynamic Zone Lighting & Atmospheric VFX Overhaul
### Phase 1: 1:1 PixiJS v8 WebGL Renderer Parity Swap
- Installed `pixi.js@8.24.0` and migrated the full-viewport isometric renderer from HTML5 Canvas 2D to a PixiJS v8 `Application` (`src/render/pixiRenderer.ts`, `src/render/pixiTextures.ts`) configured with `preference: "webgl"`, `roundPixels: true`, global `TextureStyle.defaultOptions.scaleMode = "nearest"`, and seamless Canvas fallback for software-only CI environments while keeping `src/core/` 100% headless.
- Structured the scene graph into five explicit layers (`groundLayer`, `ySortedEntitiesLayer`, `vfxLayer`, `lightingLayer`, `worldOverlayLayer`) preserving 1:1 parity across isometric tiles, Y-sorted sprites/constructs, 2-tier occlusion-fading walls, 360° camera pan/zoom, combat timelines, projectiles, hit flashes, micro-shake, floating popups, and NPC speech barks without altering the `src/core/` snapshot contract.
- Wired explicit VRAM teardown (`destroy({ children: true })` and transient zone texture disposal) on every zone transition and renderer disposal, added a dedicated `pixi.js` import guard for `src/core/` in `scripts/check-hygiene.mjs`, and hardened `playwright.config.ts` (`open: "never"`, single-worker WebGL stability) for clean headless Chromium E2E runs.

### Phase 2: Data-Driven Zone Lighting & Flickering Point Lights
- Created Zod-validated `data/lighting.json` and pure headless `src/core/lighting.ts` (`ZoneLightingPresetSchema`, `createLightingCatalog`, `computeFlickerMultiplier`, `collectZoneLightSources`) defining per-zone ambient tint, darkness opacity, player lantern settings, ambient particle style, and furnace shimmer across all 11 zones, enforced at 100% zone coverage by a new invariant guard in `scripts/check-hygiene.mjs`.
- Implemented `src/render/pixiLighting.ts` (`DynamicLightingSystem`) rendering a single-pass multiplicative ambient darkness lightmap with soft flickering radial point-light cutouts automatically bound to existing Tiled props (braziers, bonfires, forges, undrained vials, lanterns/torches, Exit Gate beacons) and live entities (player lantern in dark zones, glowing Ash Relics, Soul-Breath construct auras) with zero map re-authoring required.
- Added `tests/lightingAndVram.test.ts` covering `data/lighting.json` schema validation, 100% zone coverage, sinusoidal flicker determinism, dynamic light auto-binding, and zone-transition VRAM cleanup.

### Phase 3: Additive Combat Bloom, Corruption Shaders, Ambient Particles & Effects Toggle
- Upgraded combat projectiles, hit flashes, construct summon bursts, and tactical telegraphs in `src/render/pixiRenderer.ts` to GPU `"add"` / `"screen"` blend modes with luminous impact and projectile bloom halos.
- Added `src/render/pixiEffects.ts` (`AtmosphericEffectsSystem`, `resolveEffectsProfile`) wiring a subtle `ColorMatrixFilter` color grade scaled by the player's Corruption tier (`unblemished` through `consumed`), a pooled PixiJS `ParticleContainer` for drifting ash motes, rising forge embers, and cellar dust, and an optional custom GLSL furnace heat shimmer filter for *The Crucible Sanctum*.
- Added a DOM-only persisted **Effects: High / Reduced** toggle (`localStorage`, zero `innerHTML`) in `src/ui/hud.ts` and `src/main.ts` that disables post-processing filters and trims ambient particle budgets when set to Reduced; bumped `package.json` to `0.30.0` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.29.1] — QA, Regression, Playwright E2E & CI/CD Hardening
### Full-Campaign Integration, Frozen Legacy Save Fixtures & Invariant Guards
- Added headless full-campaign integration suite (`tests/integration/campaignPaths.test.ts`, 9 tests) driving fresh Binders from *Apprentice Quarters* through the `foundry_cellar` Exit Gate, *Foundry Courtyard*, *Warden's Gate*, *Ashfall Outpost*, *Ash-Gate Camp*, and *The Ashen Causeway* across all 3 formal faction allegiance paths (`iron_covenant`, `ashbound`, `free_artificers`) and low (sealed relics) vs. high (absorbed relics) Corruption arcs into the Modular Epilogue, plus determinism and rival-lockout checks.
- Added frozen legacy-save JSON fixtures (`tests/fixtures/saves/pre-faction-v0.17.json`, `pre-prologue-v0.27.json`, `pre-relic-v0.28.json`) and `tests/integration/saveMigration.test.ts` (17 tests) asserting lossless, crash-free loading, idempotent re-serialization, era-specific defaults, and rejection of tampered saves.
- Strengthened `scripts/check-hygiene.mjs` with automated map, transition, art, and lore invariant guards verifying every registered zone has a reachable primary exit and named exits, a `data/transitions.json` entry, world-map connectivity from the start zone, valid PNG sprite/portrait/epilogue/manifest asset references (accounting cleanly for intentional `OPTIONAL_*_TILE_KEYS` procedural fallbacks), and zero retired terminology regressions.

### Playwright Headless Browser E2E & Vitest V8 Coverage
- Installed `@playwright/test` and `@vitest/coverage-v8`, added `vitest.config.ts` (`npm run test:coverage` with V8 `text` + `json-summary` reporters and baseline thresholds on `src/core/`: 85% statements, 75% branches, 88% functions, 85% lines), and added `playwright.config.ts` targeting `vite preview` on Chromium (`trace: "on-first-retry"`, `screenshot: "only-on-failure"`, CI `github` + `html` reporters).
- Implemented deterministic browser E2E smoke tests (`tests/e2e/smoke.spec.ts`, `npm run test:e2e`) verifying title screen -> character creation -> 3-slide prologue -> *Apprentice Quarters* -> *The Ash-Foundry Cellar*, the `foundry_cellar` Exit Gate (`29, 15`) -> *Foundry Courtyard* transition, and *Ash-Gate Camp* Peace-mode frame responsiveness with bounded DOM node count and zero uncaught `pageerror`, `console.error`, or failed asset requests.
- Added standard ESM JSON import attribute (`with { type: "json" }`) to `src/core/worldMap.ts` so `src/core/` loads cleanly in native Node 24 ESM tooling as well as Vite/Vitest.

### Hardened Parallel GitHub Actions CI/CD & Docs Sync
- Upgraded `.github/workflows/ci.yml` into three parallel least-privilege (`permissions: { contents: read }`) jobs on free `ubuntu-latest` runners with `concurrency` (`cancel-in-progress: true`) and explicit `timeout-minutes`: `quality-and-tests` (`check:hygiene`, `tsc --noEmit`, `test:coverage`, `npm audit --audit-level=high`), `playwright-e2e` (caching `~/.cache/ms-playwright`, running `install --with-deps chromium` on miss or `install-deps chromium` on hit, building, running `npm run test:e2e`, and uploading `playwright-report/` on failure with 7-day retention), and `build-check` (building and writing a Markdown bundle-size summary to `$GITHUB_STEP_SUMMARY`) while keeping `.github/workflows/codeql.yml` and `.github/workflows/pages.yml` intact.
- Bumped `package.json` to `0.29.1`, synced `README.md` (`npm run docs:sync`), and documented the new coverage, E2E, and CI checks.

## [0.29.0] — Cellar Exit Gate Fix, Camp Performance & Chatter Throttle, Unstable Ash Relics & Modular Epilogue
### Cellar Exit Gate Restoration & Camp Performance Optimization
- Restored the missing visible, clickable Exit Gate (`cellar_exit_gate` at `(29, 15)`) in `data/zones/foundry_cellar.json` leading cleanly into *Foundry Courtyard* alongside the existing *Apprentice Quarters* stairs, and hardened `src/render/canvasRenderer.ts` and `src/main.ts` so primary `exitTile` archways and click/hover interactions remain visible and responsive even in multi-exit zones.
- Throttled camp/town ambient NPC speech barks in pure headless `src/core/townAI.ts` (`filterThrottledNpcBarks`, `getNpcBarkCooldownMs`, `MIN_NPC_BARK_COOLDOWN_MS`–`MAX_NPC_BARK_COOLDOWN_MS` 18–30s per-NPC cooldown, global cap of at most `2` active bubbles, `6`-tile proximity gating, global minimum gap, and zero Chronicle log spam) and eliminated Peace-mode frame drops in *Ash-Gate Camp* and *Ashfall Outpost* by caching wrapped bark text layouts, caching daylight/twilight backdrop canvases, reusing drawable/death-fade pools, fast-pathing straight-corridor NPC movement, throttling continuous-walk town AI ticks, and skipping redundant full-HUD DOM rebuilds when exploration movement does not change HUD state.

### Unstable Ash Relics & Corruption Dialogue Reactivity
- Created `data/relics.json` (6 inspectable **Unstable Ash Relics** across *The Ash-Foundry Cellar*, *Foundry Courtyard*, *Warden's Gate*, *The Sunken Cistern*, *The Ashen Causeway*, and *Cinderwood Ruins* using existing `vial_pedestal` and `brazier` sprites) and pure headless `src/core/relics.ts` implementing 4 Corruption Tiers (`unblemished` 0–14, `ashen` 15–39, `frayed` 40–69, `consumed` 70–100) and **Absorb** (permanent Soul-Breath, attribute, skill, or damage rewards + `+15` to `+25` Corruption) vs. **Seal** (`+5` Order, XP, and faction standing with `0` Corruption) with backwards-compatible `consumedRelics`/`sealedRelics`/`activeRelicId` save migration in `src/core/persistence.ts`.
- Extended `src/core/dialogue.ts` and `data/dialogue.json` with `minCorruption`, `maxCorruption`, and `corruptionHijack` metadata so key NPCs (*Magister Veylan*, *Warden-Envoy Brenna*, *Hearth-Keeper Maren*, *Quartermaster Cora*, *Envoy Kaelen*, *Master Torin*) react to high Corruption and select calm/diplomatic dialogue choices visibly warp into `[Ash-Warped]` volatile outbursts.

### Ash Relic & Modular Epilogue UI, Tests & Release Sync
- Created `data/epilogue.json` and pure headless `src/core/epilogue.ts` (`assembleModularEpilogue`) dynamically assembling a 4–5 slide ending sequence from sworn faction allegiance, Indenture Seal fate, Corruption tier, Marches outcomes, and Unstable Ash Relic choices using existing art assets.
- Built strictly DOM-only **Ash Relic Inspection Modal** and interactive **Modular Epilogue Slide Deck** (Previous / Next / progress dots / Arrow-key navigation / Continue Exploring / Return to Title) plus `[Ash-Warped]` dialogue badges and Corruption tier readouts in `src/ui/hud.ts`, `src/render/canvasRenderer.ts`, `src/main.ts`, and `src/styles.css` (zero `innerHTML`, zero raw dice notation).
- Added `tests/relicsCorruptionAndFixes.test.ts` (10 tests covering the cellar Exit Gate, bark cooldown/cap/proximity rules, relic absorption/sealing, Corruption tier boundaries, dialogue corruption hijacks, legacy save safety, and modular epilogue assembly); bumped `package.json` to `0.29.0` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.28.0] — Prologue, Indentured Apprentice Intro Room, Zone Transitions & Main Storyline
### Story Data, Zone Transitions & Apprentice Quarters Intro Room
- Created `data/story.json` (3-slide Indentured Apprentice prologue — *The Debt & The Seal*, *The Foundry Indenture*, *The Night the Kilns Broke* — with class-flavored lines for Artificer, Iron-Warden, and Ash-Hexer plus 3 Act chapter headers) and `data/transitions.json` mapping all 11 zones to display titles, Act/region subtitles, and atmospheric lore blurbs.
- Added pure headless `src/core/story.ts` (Zod schemas, catalog builders, prologue resolver, Act lookup, and `shouldShowFullZoneTransition` / `markPrologueSeen` / `markZoneVisited` helpers) and tracked `seenPrologue` and `visitedZones` across `src/core/session.ts`, `src/core/travel.ts`, and `src/core/persistence.ts` with full backwards compatibility for pre-`0.28.0` saves (skipping the prologue and preserving current zone).
- Authored compact non-combat intro map `maps/foundry_quarters.tmj` using existing art assets only, compiled it to `data/zones/foundry_quarters.json` via `npm run import:tiled`, wired `foundry_quarters` as the new-game spawn in `data/worldMap.json`, and linked two-way doorway travel between *Apprentice Quarters* and *The Ash-Foundry Cellar* (`from_quarters` / `from_cellar`).

### Taskmaster Brann Encounter & 3-Act Main Quest Spine
- Added **Taskmaster Brann** (`foundry_taskmaster_brann`, using `guard_captain` pixel-art sprite and portrait) with class-reactive opening lines (`playerClass` dialogue condition in `src/core/dialogue.ts`) and the player's first 3-way faction/order choice (`+5 iron_covenant` & `+5 orderAxis` Loyalist compliance, `+5 ashbound` & `-5 orderAxis` Defiant pushback, or `+5 free_artificers` Pragmatic contract negotiation), plus an inspectable Apprentice Footlocker with starter supplies and a `loreNote` ledger entry (`src/core/zoneSchema.ts`, `src/core/progression.ts`).
- Wired the 3-Act main quest spine **"The Indenture & The Fractured Seal"** (`main_act1_broken_kilns`, `main_act2_price_of_freedom`, `main_act3_outlands_threshold` with multi-stage `stages` tracking in `src/core/quests.ts` and automatic zone-entry quest evaluation in `src/core/travel.ts`) across `foundry_quarters`, `foundry_cellar`, `foundry_courtyard`, `wardens_gate`, `ashfall_outpost`, `ash_gate_camp`, and the Outlands threshold, tying cleanly into existing faction envoys and formal allegiance without altering existing quests.

### Prologue & Zone Transition UI, Tests & Release Sync
- Built strictly DOM-only **3-Slide Prologue Overlay** (`src/ui/titleFlow.ts` — post-character creation with progress dots, Back/Next/Skip buttons, and `Enter`/`Space`/`Escape`/Arrow keyboard controls), **Zone & Act Transition Overlay** (`src/ui/transitionOverlay.ts` — first-visit readable card with **Continue**/`Space`/`Enter`, repeat-visit fast 650ms auto-fade with click-to-skip), and Main Story stage checklists in the Journal modal (`src/ui/hud.ts`) with zero `innerHTML` and zero raw dice notation.
- Added `tests/storyAndTransitions.test.ts` verifying prologue slides, 100% zone transition coverage, `foundry_quarters` spawn/footlocker/exits, Taskmaster Brann class reactivity and 3-way faction choice, 3-Act main quest progression, and legacy save compatibility; bumped `package.json` to `0.28.0` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.27.0] — Factions, Reputation & Allegiance Engine
### Headless Faction Core & Backwards-Compatible Save Migration
- Extended `data/factions.json` with three major competing political powers — **The Iron Covenant** (`iron_covenant`, Order/Loyalist), **The Ashbound** (`ashbound`, Rebel/Outlands), and **The Free Artificers** (`free_artificers`, Pragmatist/Guild) — complete with philosophies, crest/color badges, cross-faction rival ripple weights, and formal allegiance rival lists while preserving all existing regional civil-war houses.
- Upgraded headless `src/core/factions.ts` with clamped standing (`-100..100`), five reputation tiers (`Hostile` ≤ -50, `Suspicious` -49..-15, `Neutral` -14..14, `Trusted` 15..49, `Allied` ≥ 50), cross-faction ripple rules (`applyRipple`), global `orderAxis` (`-100` Rebel to `+100` Order), irreversible formal `allegiance` locking (`swearAllegiance`, requiring Trusted standing and turning rival factions permanently Hostile), vendor/trainer service terms (`getFactionVendorTerms`), formatted standing-shift log helpers (`formatReputationShiftLog`), and backwards-compatible save hydration (`hydrateFactionState` in `src/core/persistence.ts`).

### Dialogue Gating, Mutually Exclusive Allegiance Quests & Faction Vendors/Trainers
- Extended `src/core/dialogue.ts` with `minStanding`, `maxStanding`, `requiresAllegiance`, `forbidsAllegiance`, `minOrder`, and `maxOrder` conditions, `factionDelta`, `orderDelta`, and `setAllegiance` effects, plus structured requirement and consequence tags (`getChoiceRequirementTags`, `getChoiceConsequenceTags`).
- Extended `src/core/quests.ts` and `data/quests.json` with `swear_allegiance` objectives, automatic rival allegiance lockouts (`forbidAllegianceOtherThan`), faction quest rewards (`factionDeltas`, `orderDelta`), and three mutually exclusive Outlands allegiance quests (*Oath of the Iron Covenant*, *Pact of the Ashbound*, *Charter of the Free Artificers*).
- Wired tier-based vendor/trainer pricing (`Allied` -15%, `Trusted` -10%, `Neutral` 0%, `Suspicious` +20%), Hostile service refusal (`FACTION_HOSTILE`), and faction-gated stock/training into `src/core/trade.ts` and `src/core/towns.ts`.
- Wired faction envoys, reputation encounters, Order-vs-Rebel choices, faction-aligned quartermasters/trainers, and Envoy Kaelen's formal Allegiance Hall across `ashfall_outpost` and `ash_gate_camp` (`data/dialogue.json`, `maps/ashfall_outpost.tmj`, `maps/ash_gate_camp.tmj`, re-imported via `npm run import:tiled`).

### Factions UI, Event Log Feedback & Tests
- Added a dedicated DOM-only **Factions & Allegiance** tab inside the Journal modal (`src/ui/hud.ts`, `src/styles.css`) displaying all three major factions with crest/color badges, `-100..+100` standing bars, current tier labels, philosophies, vendor terms, the **Order vs. Rebel** alignment meter, and the sworn Allegiance banner, plus faction requirement/impact tags on gated dialogue choices, faction-aware shop/trainer banners (`src/ui/shopModal.ts`), and standing-shift Chronicle log entries.
- Expanded `tests/factions.test.ts` covering tier boundaries, clamping, rival ripples, `orderAxis`, allegiance locking, vendor/trainer pricing and hostile refusal, faction-gated stock/training, dialogue gating, end-to-end town allegiance play-throughs, and pre-`0.27.0` legacy save migration; bumped `package.json` to `0.27.0` and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.26.1] — NPC Dialogue Portraits & Non-Town Quest NPC Sprites
### Dialogue Portrait Resolution & Framing
- Updated `src/ui/hud.ts` (`resolveSpeakerPortraitKey`, `resolveSpeakerPortraitPath`) to resolve every dialogue speaker in strict priority order: (a) explicit custom or bespoke character/prop artwork, (b) the NPC's pixel-art sprite at `public/assets/npcs/<spriteId>.png` (or `<role>.png`) via base-aware `getAssetPath`, and (c) fallback to the existing pixel-art elder PNG (`sprites/magister_veylan.png`) — eliminating blank/missing portraits for town and frontier NPCs (`alchemist`, `artisan`, `townsfolk`, `townsfolk_2`, `blacksmith`, `merchant`, `trainer`, `envoy`, `guard`, `guard_captain`).
- Added top-aligned bust framing (`.dialogue-portrait-img-npc` in `src/styles.css`) so `64×96` pixel-art NPC portraits frame cleanly without clipping hair, hats, or helmets, plus an automatic elder-PNG `onerror` fallback before initials.

### Non-Town Quest NPC Sprites & Pixel-Art Elder Fallback
- Audited all 17 NPCs across all 10 `data/zones/*.json` files and 5 `maps/*.tmj` sources; assigned explicit `role` and valid pixel-art `spriteId` values to the 4 non-town NPCs (`foundry_courtyard` `envoy_brenna` → `envoy`, `sunken_cistern` `envoy_cassian` → `merchant`, `wardens_gate` `envoy_maren` → `artisan`, `foundry_cellar` `veylan` → `elder`).
- Updated `src/render/sprites.ts` (`resolveNpcSpriteKey`, `drawNpcSprite`) and `src/render/canvasRenderer.ts` (`resolveCanvasNpcForRender`) so NPCs with role `"elder"` or an unset `spriteId` fall back to the pixel-art elder PNG (`sprites/magister_veylan.png`) instead of rendering flat procedural silhouettes.

### Regression Tests & Release Hygiene
- Expanded `tests/assets.test.ts` to assert that every NPC across all 10 zones resolves to an existing PNG sprite AND a valid dialogue portrait PNG on disk (plus dialogue speaker coverage, priority order, and elder/unset fallback checks), bumped `package.json` to `0.26.1`, and synced `README.md` via `npm run docs:sync`.

## [0.26.0] — Pixel-Art Overhaul (10 Town NPCs, 7 Daylight/Town Props & 5 Constructs/Enemies)
### Asset Loader, Manifest & Isometric Canvas Integration
- Registered and preloaded all 22 new isometric PNGs in `public/assets/manifest.json` and `src/render/assetLoader.ts` (`NPC_SPRITE_KEYS`: 10 `64×96` town NPCs; `TOWN_PROP_KEYS`: 7 `96×96` daylight/town props; `CREATURE_SPRITE_KEYS`: 5 `96×96` construct/creature sprites).
- Wired all 7 prop PNGs (`forge`, `market_stall`, `bonfire`, `ash_tree`, `boulder`, `supply_crates`, `town_gate`) into `src/render/canvasRenderer.ts` with calibrated bottom-center isometric anchoring, depth sorting, outdoor/town exit gate switching, and preserved procedural fallbacks; added `bonfire`, `supply_crates`, and `town_gate` prop schema and obstacle support in `src/core/zoneSchema.ts` and movement/AI modules.
- Wired all 5 creature/construct PNGs (`obsidian_sentinel`, `cinder_weaver`, `ash_stalker`, `outlands_raider`, `bile_crawler`) into `src/render/sprites.ts` (including bespoke portraits, facing orientation, and visual scale calibrated to existing player/boar/golem proportions without legacy color-tint overlays) and added tailored combat animation cues in `src/render/combatAnimations.ts`.

### Map Variety, Entity Wiring & Tiled Importer
- Extended `scripts/import-tiled.mjs` and `maps/README.md` with Tiled prop local IDs `16`–`18` (`bonfire`, `supply_crates`, `town_gate`).
- Assigned all 10 distinct NPC `spriteId`s across `maps/ashfall_outpost.tmj` (8 NPCs) and `maps/ash_gate_camp.tmj` (5 NPCs) so neither town has duplicate NPC appearances, placed `bonfire` and `supply_crates` props across towns and Outlands maps, wired Chapter 3 Outlands enemies (`Ash Stalker`, `Outlands Raider`, `Bile Crawler`) in `maps/ashen_causeway.tmj` and `maps/cinderwood_ruins.tmj`, and re-imported all 4 zones via `npm run import:tiled`.

### Tests, Documentation Hygiene & Release Sync
- Expanded `tests/assets.test.ts` to verify all 22 PNGs exist on disk with valid PNG headers, match manifest dimensions, resolve cleanly through `assetLoader.ts` and `sprites.ts`, maintain zero duplicate NPC sprites per town, and cover all Chapter 3 Outlands creatures; expanded `tests/tiledImporter.test.ts` for new prop GIDs 17–19.
- Removed third-party franchise references across documentation, metadata, and specs to ensure clean original IP hygiene, bumped `package.json` to `0.26.0`, and synced `README.md` (`npm run docs:sync`) and `docs/GDD.md`.

## [0.25.0] — Living Frontier Towns, Dynamic NPC AI & Campaign Pacing
### Pure Core Town AI, NPC Roles, Outdoor Reveal & Endgame Pacing
- Extended `src/core/zoneSchema.ts` (100% backward compatible) with optional NPC `role` (`blacksmith`, `merchant`, `trainer`, `guard`, `envoy`, `townsfolk`, `elder`), `spriteId`, `townRoutine` (`waypoints`, `pauseTurns`), `wanderRadius`, `barks`, and optional zone `interiorTiles`.
- Created pure headless `src/core/townAI.ts` (re-exported via `session.ts` and `index.ts`): Peace-mode waypoint patrols with `pauseTurns` stops, organic `wanderRadius` strolling, wall/closed-door/trap/exit/actor obstacle avoidance, dialogue talk-pause (`pauseNpcRoutineForDialogue`), immediate suspension in Combat Mode or hostile towns, and deterministic, cooldown-gated ambient bark events (zero Chronicle log spam).
- Upgraded `recomputeFogOfWar` in `src/core/sessionShared.ts` (and `isFriendlyOutdoorTown` in `src/core/towns.ts`) to auto-reveal exterior streets and building facades on friendly `isTown: true` daylight/twilight zones while keeping closed interior rooms hidden (`fog === 0`) behind closed doors until opened.
- Fixed premature endgame triggers in `src/core/endings.ts`, `src/core/quests.ts`, and `src/main.ts` so completing Chapter 2 (`crucible_sanctum` / `shatter_the_crucible`) transitions cleanly into Chapter 3 (*Ashfall Outpost* & the Daylight Outlands) without forcing the Ending modal; added explicit two-step Final Decree resolution (`FINAL_DECREE_FLAG`, `canTriggerCampaignEnding`, `triggerCampaignEnding`) via Envoy Kaelen plus persisted `continueExploringAfterEnding` (`endingTriggered`, `continueAfterEnding`, `resolvedEndingId`) with pre-`0.25.0` legacy save defaults in `src/core/persistence.ts`, and pure data-driven `getNpcQuestMarker` gating.

### Tiled Importer Upgrade, Rebuilt 4-Building *Ashfall Outpost* & Early *Ash-Gate Camp*
- Extended `scripts/import-tiled.mjs` and `maps/README.md` to parse and validate NPC `role`, `spriteId`, `townRoutine`, `pauseTurns`, `wanderRadius`, and pipe-separated `barks` with Zod.
- Rebuilt `maps/ashfall_outpost.tmj` → `data/zones/ashfall_outpost.json` into a sunlit 4-building settlement (**The Smithy** with Forge & backroom coffer, **Trading Post** with Quartermaster Elara & strongbox, **Envoy Hall** with Envoy Kaelen & sealed records chest, and **Gatehouse / Training Yard** with Master Torin, patrolling Guards Garret & Lyra, and strolling Townsfolk Mira & Owen).
- Authored early starter hub `maps/ash_gate_camp.tmj` → `data/zones/ash_gate_camp.json` (**Ash-Gate Camp**, `isTown: true`, `lighting: "twilight"`), connected right off `foundry_courtyard` (unlocks immediately after Chapter 1) with bonfire auto-rest, Quartermaster Cora, Field Smith Hal + salvaged Forge, patrolling Sentry Dorn, wandering survivors Tessa & Old Bren, and a closed Supply Shack; wired into `data/worldMap.json`, `data/zones/index.json`, and `data/dialogue.json`.

### Sunlit Daylight Framing, Distinct Role Sprites, Floating Barks & "Continue Exploring" UI
- Replaced the dark void outside `lighting: "daylight"` (and `"twilight"`) maps in `src/render/canvasRenderer.ts` with a warm sunlit outdoor horizon/meadow backdrop, brighter daylight ambient glaze, subtle shingled timber roof-eave caps (preserving `0.35` wall occlusion cutaway), and smooth NPC interpolation.
- Implemented visually distinct procedural isometric sprites per NPC role (`blacksmith`, `merchant`, `trainer`, `guard`, `envoy`, `townsfolk`, `elder`) in `src/render/sprites.ts` with optional `public/assets/npcs/<spriteId>.png` override hooks in `src/render/assetLoader.ts`; restricted floating `!`/`?` quest markers strictly to NPCs with active quests or ready turn-ins; added softly fading floating ambient speech-bark bubbles above NPC heads; and wired the plain-English **"Continue Exploring"** button on the Ending modal (`src/ui/hud.ts`) to persisted post-ending exploration (zero `innerHTML`, zero raw dice notation).

### Tests & Verification
- Added `tests/livingTownsAndPacing.test.ts` (12 tests) covering friendly outdoor town auto-reveal vs. closed interior secrecy, `townAI.ts` waypoint/pause/door/wander/talk-pause/hostility/bark rules, NPC role schema & strict quest-marker gating, early `ash_gate_camp` unlock & bonfire auto-rest, non-premature Chapter 2→3 progression, explicit Final Decree + `Continue Exploring` persistence, and legacy pre-`0.25.0` save migration.
- Extended `tests/zoneIntegrity.test.ts` (validating NPC `townRoutine` waypoints and BFS reachability across all 10 zones) and `tests/tiledImporter.test.ts` (NPC role/routine/wander/bark parsing, rejection cases, and `maps/ash_gate_camp.tmj` parity).

## [0.24.0] — Persistent Leveling Constructs & Leadership Skill
### Pure Core Persistent Constructs, Leveling, Re-absorb & Late-Game Tiers
- Extended `BoundConstruct` in `src/core/binding.ts` with persistent `level` (starting at `1`), `xp`, `xpToNextLevel`, `maxHp`, `hp`, `attack`, and `defense`, added deterministic progression helpers (`getConstructXpToNextLevel`, `calculateConstructXpShare`, `grantConstructXp`, `syncBoundConstructsHp`, `healAllBoundConstructs`) and pure `dismissConstruct(session, constructId)` (reclaiming locked Soul-Breath, clearing cooldowns/statuses, recomputing Fog of War, and logging a Chronicle entry).
- Added 2 Level-3 late-game construct archetypes in `data/constructs.json` (with `statusEffect` schema support in `src/core/constructs.ts` and `src/core/skills.ts`): **Obsidian Sentinel** (Tier 4 armored melee tank with Seismic Slam stun chance) and **Cinder Weaver** (Tier 4 ranged caster inflicting Acid via Caustic Bolt).
- Wired combat XP sharing + automatic construct level-ups (`+12 Max HP`, `+2 Attack`, `+1 Defense`, full HP restore) in `src/core/progression.ts` (`applyKillAndClearRewards`), closed-door-safe BFS arrival placement & HP sync in `src/core/travel.ts`, friendly Hub Town construct auto-heal in `src/core/towns.ts` (`applyTownAutoRest`), and backward-compatible Zod save hydration in `src/core/persistence.ts` for pre-`0.24.0` saves.

### Leadership Skill, Ashfall Trainer & Chapters 1–3 Diplomatic Dialogue Checks
- Added the player **Leadership** rating (`src/core/classes.ts`, `src/core/skills.ts` `getPlayerLeadership`, `src/core/progression.ts`, `src/core/persistence.ts`) derived from base (`1`), class bonus (`Iron-Warden` +1, `Ash-Hexer` +1), Guile attributes/equipment, level scaling (+1 every 2 levels), and trained ranks, with legacy pre-`0.24.0` defaults.
- Added **Leadership** training (`60 Gold/rank`, max rank 3) to **Master Torin** in both `maps/ashfall_outpost.tmj` and `data/zones/ashfall_outpost.json` (plus `trainSkill` in `src/core/towns.ts`).
- Extended `src/core/dialogue.ts` and `src/core/session.ts` with `minLeadership` choice gating, structured `leadershipRequirement` previews, `gold`/`xp` dialogue effects, `getSessionDialogueSkills`, and 6 meaningful `[Leadership X]` branches across Chapters 1–3 in `data/dialogue.json` (including peaceful cellar guard pacification with Magister Veylan, bridge toll command with Captain Aldric, Vigil war-chest stipends with Brenna, calming rogue Hearth constructs with Maren, Cistern brokerage with Cassian, and Ashfall's Frontier Parley Charter with Envoy Kaelen).

### Roster UI, Leadership Displays, Construct Visuals & Procedural SFX
- Upgraded the Party Roster in `src/ui/hud.ts` with per-construct **Level** badges, **XP** progress bars, and plain-English **Re-absorb (+X)** buttons; added live **Leadership** readouts to the Character & Gear modal (`src/ui/inventoryModal.ts`), Skill Trainer modal, and Journal, plus styled plain-English `[Leadership X]` met/unmet badges and Gold/XP consequence pills in Dialogue modals (zero `innerHTML`, zero raw dice notation).
- Added visual rendering, portraits, and combat animation cues for **Obsidian Sentinel** and **Cinder Weaver** (`src/render/sprites.ts`, `src/render/combatAnimations.ts`), non-blocking construct level-up and re-absorb particle bursts (`enqueueConstructBurst`), and 3 procedural Web Audio SFX (`construct_level_up`, `construct_dismiss`, `leadership_success`) in `src/audio/soundEngine.ts`.

### Tests & Verification
- Added `tests/constructsAndLeadership.test.ts` (11 tests) covering construct XP sharing, multi-level stat scaling, cross-zone multi-exit & World Map persistence with BFS spawn placement, friendly vs. hostile town auto-heal, `dismissConstruct` Soul-Breath refund & edge cases, Obsidian Sentinel & Cinder Weaver summoning/status attacks, Leadership calculation/training/Tiled sync, `[Leadership X]` dialogue gating & peaceful guard pacification, and pre-`0.24.0` save migration.

## [0.23.0] — Hub Towns, Multi-Exit World Graph & Chapter 3 Daylight Outlands
### Pure Core Town Systems, Crime/Theft, Skill Trainers & Multi-Exit Graph
- Extended `src/core/zoneSchema.ts` (100% backward compatible) with `isTown`, `lighting` (`"dungeon" | "daylight" | "twilight"`), named `spawns`, multi-`exits` (`targetZoneId`/`targetSpawnId`/`requiresFlag`), owned chest flags (`isOwned`/`ownerFaction`), NPC `trainer` skill catalogs, and outdoor/town tile/prop schemas (`grass`, `dirt_road`, `ruined_wall`, `timber_wall`, `ash_tree`, `boulder`, `market_stall`).
- Created pure headless `src/core/towns.ts` (re-exported via `session.ts` & `index.ts`): friendly Hub Town auto-rest (`applyTownAutoRest`), Line-of-Sight witness theft checks respecting walls and closed doors (`findTheftWitnesses` + `triggerTownHostility` converting town NPCs to hostiles, applying faction standing penalties, engaging Combat Mode, and persisting `hostileTowns`), atomic Skill Trainers (`trainSkill`, `getTrainerSkillOffers`) boosting Mechanics, Combat Mastery, and Shaping Focus, plus plain-English tooltip helpers.
- Upgraded `src/core/travel.ts`, `src/core/worldMap.ts`, and `src/core/persistence.ts` with `travelViaExit` (`targetSpawnId` arrival with `playerStart` fallback), per-zone `isZoneCleared` status (excluding Hub Towns), World Map `"town"` node status, and backward-compatible Zod save defaults for pre-`0.23.0` saves.

### Daylight Tiled Importer & 3 New Chapter 3 Outlands Zones
- Extended `scripts/import-tiled.mjs`, `scripts/import-tiled.d.mts`, and `maps/README.md` with daylight/town terrain & prop GIDs (local IDs 9–15), map-level `isTown`/`lighting`, named `spawns`, `exits` layer, owned chest properties, and `trainerSkills` JSON metadata.
- Authored `maps/ashfall_outpost.tmj` (Hub Town with Skill Trainer **Master Torin**, **Smith Brann** + Forge, **Quartermaster Elara**, **Envoy Kaelen**, 1 guarded + 1 stealth-stealable owned chest, and 3 named exits), `maps/ashen_causeway.tmj` (daylight border road with patrolling sentries, lever-latched checkpoint gate, and road traps), and `maps/cinderwood_ruins.tmj` (ruined daylight outpost with Acid/Snare hazards, field Forge, contraband caches, and elite outdoor raiders), imported all 3 into `data/zones/`, wired them into `data/worldMap.json` and `data/zones/index.json`, and added Chapter 3 reagents (*Sunstone Slag*, *Outlands Marrow Crystal*), 4 town NPC dialogues, and 3 top-tier Forge recipes (*Sunforged Halberd*, *Cinderwood War-Plate*, *Outlands Binding Prism*).

### Daylight Renderer, Skill Trainer Modal, World Map Badges & SFX
- Upgraded `src/render/canvasRenderer.ts` and `src/render/assetLoader.ts` with `daylight`/`twilight`/`dungeon` lighting palettes, crisp procedural outdoor/town floor tiles and props (structured for drop-in PNG overrides), owned-chest visual crests, and multi-exit gate labels.
- Built the plain-English **Skill Trainer modal** in `src/ui/hud.ts` (zero `innerHTML`, zero raw dice notation), added **Town** and **Zone Cleared** badges & Amber Town wax seals to `src/ui/worldMap.ts`, wired owned-chest, exit, and trainer hover tooltips and multi-exit travel in `src/main.ts`, and added 3 procedural Web Audio SFX (`town_rest`, `train_skill`, `crime_alert`) in `src/audio/soundEngine.ts`.

### Tests & Verification
- Added `tests/townsAndMultiExit.test.ts` covering town auto-rest, unseen vs. witnessed owned-chest theft, closed/open door LoS checks, atomic Skill Trainers, multi-exit `targetSpawnId` travel, Zone Cleared tracking, and pre-`0.23.0` save migration; extended `tests/zoneIntegrity.test.ts` (multi-exit target/spawn parity and BFS reachability across all 9 zones) and `tests/tiledImporter.test.ts` (daylight/town tiles, `isTown`/`lighting`, named spawns, exits, owned chests, trainers, and byte-for-byte sync for all 4 `.tmj` maps).

## [0.22.0] — Forge Crafting, Deeper Tactical Statuses & Enemy Patrols
### Pure Core Crafting, Tactical Statuses & Patrol Engine
- Extended `src/core/zoneSchema.ts` with optional `forges` (`{ id, name, x, y }`), enemy `aggroRadius`, `patrolRoute`, and `attack.statusEffect` schemas (all optional/defaulting cleanly for 100% backward compatibility) and validated forge/patrol walkability & ID uniqueness in `createZoneCatalog`.
- Added 4 crafting reagents (*Cinder Core*, *Tempered Ash-Steel*, *Vial of Corrosive Bile*, *Runed Band*), 3 forgeable equipment pieces (*Forgefire Blade*, *Ash-Scale Hauberk*, *Ember-Bound Signet*), and 3 thrown tactical consumables (*Corrosive Acid Flask*, *Kiln Concussion Bomb*, *Cinder-Web Bolas*) in `data/items.json`, stocked starter reagents in merchants (`src/core/trade.ts`) and chests, and created Zod-validated `data/recipes.json` (5 recipes) + pure headless `src/core/crafting.ts` (`createRecipeCatalog`, `getAvailableRecipes`, atomic `craftRecipe`, `getForgeAt`, `isPlayerNearForge`, `describeForgeTooltip`).
- Implemented deterministic, turn-counted **Acid** (start-of-turn corrosive DoT + temporary armor reduction), **Stun** (zeroes AP on turn start to skip one turn, then clears fairly), and **Snare** (roots actor in place while still allowing adjacent melee strikes, ranged attacks, and spells) across `src/core/combat.ts`, `src/core/skills.ts`, `src/core/progression.ts` (`useTacticalItem`), `src/core/interactivity.ts`, and `src/core/session.ts` — wired into `Blight Dart` (`acid`), `Mend Construct` (cleanses `acid` & `snare`), thrown bombs, snare traps, and enemy attacks.
- Created pure headless `src/core/patrol.ts` (`advanceEnemyPatrols`, `getAlertedHostileIds`, `checkPatrolAggroTrigger`) so patrolling enemies step along ping-pong waypoints during Peace Mode (respecting walls, closed doors, forges, and occupied tiles) and trigger Combat Mode with Chronicle alerts when the party enters `aggroRadius` with clear Line of Sight; persisted all new fields in `src/core/persistence.ts` and `src/core/travel.ts` with pre-`0.22.0` legacy save defaults.

### Tiled Importer, Showcase Zones, Forge Modal UI & Audio
- Extended `scripts/import-tiled.mjs` and `maps/README.md` to parse and validate `forges` object layers plus enemy `aggroRadius`, semicolon-separated `patrolRoute` (`"x,y;x,y"`), and `attackStatus*` properties; updated `maps/smugglers_alcove.tmj` with **Smuggler's Field Anvil**, patrolling smugglers, and reagent stashes (regenerated `data/zones/smugglers_alcove.json` via `npm run import:tiled`), and placed **Courtyard Shaping Forge**, starter reagents, and patrolling wardens in `data/zones/foundry_courtyard.json`.
- Rendered glowing Anvil/Forges on the isometric canvas (`src/render/canvasRenderer.ts`) and minimap (`src/render/minimapRenderer.ts`) with click/walk-to-interact and hover tooltips, built the plain-English **Forge Crafting modal** in `src/ui/hud.ts` (zero `innerHTML`, zero raw dice notation), added carried reagents & throwable tactical bombs to `src/ui/inventoryModal.ts`, rendered `acid`/`stun`/`snare` unit indicators, status pills, and patrol `"! SPOTTED"` alert popups, and added 5 procedural Web Audio SFX (`forge_craft`, `status_acid`, `status_stun`, `status_snare`, `enemy_alert`) in `src/audio/soundEngine.ts`.

### Tests & Verification
- Added `tests/craftingStatusesPatrols.test.ts` covering recipe Zod validation, atomic crafting, `acid`/`stun`/`snare` combat mechanics & cleanse counterplay, Peace-mode patrol stepping, closed-door LoS aggro blocking, and legacy save migration; extended `tests/zoneIntegrity.test.ts` (forge & patrol waypoint bounds/walkability/reachability) and `tests/tiledImporter.test.ts` (`forges` layer + enemy patrol/aggro/status properties).

## [0.21.0] — Interactive Dungeon Mechanics (Doors, Levers, Traps & Mechanics Skill)
### Pure Core Interactables, Mechanics Skill & Persistence
- Extended `src/core/zoneSchema.ts` with optional `doors`, `levers`, and `traps` Zod schemas (defaulting to `[]` for 100% backward compatibility) and validated unique IDs, walkable placement, and lever-to-door references in `createZoneCatalog`.
- Added the player **Mechanics** skill rating (`src/core/classes.ts`, `src/core/interactivity.ts`, `src/core/progression.ts`), derived from class bonus (`Artificer` / `Ash-Hexer` +1, `Iron-Warden` +0), Guile attribute points & equipment, and level scaling (+1 every 2 levels).
- Created pure headless `src/core/interactivity.ts` (re-exported from `src/core/session.ts` and `src/core/index.ts`): closed doors block movement, summon placement, Fog of War, and ranged Line of Sight; open doors restore walkability and LoS; doors unlock via keys, Mechanics checks, or linked levers; levers toggle target doors with Chronicle entries; passive 2-tile Mechanics detection reveals traps in LoS; stepping on armed traps halts movement and applies damage + status effects (`burn`, `poison`, `snare`, `blast`); adjacent detected traps can be disarmed for bonus XP (or detonate on a failed check).
- Persisted per-zone door (`isOpen`, `locked`), lever (`pulled`), trap (`armed`, `detected`), and `skills.mechanics` states across `travelToZone` snapshots and `src/core/persistence.ts` saves with legacy pre-`0.21.0` migration defaults.

### Tiled Importer, Showcase Maps, Rendering, Audio & HUD
- Extended `scripts/import-tiled.mjs` and `maps/README.md` to import and validate Tiled `doors`, `levers`, and `traps` object layers; upgraded `maps/smugglers_alcove.tmj` (regenerated `data/zones/smugglers_alcove.json` via `npm run import:tiled`) with a lever-controlled **Iron Portcullis**, a lockpickable **Locked Contraband Door**, and 2 traps (**Cinder Mine** and **Iron Jaw Snare**), and added 2 showcase traps to `data/zones/foundry_courtyard.json`.
- Rendered closed/locked/open doors, pulled/unpulled levers, and detected traps on the isometric canvas (`src/render/canvasRenderer.ts`) and minimap (`src/render/minimapRenderer.ts`), wired click/walk-to-interact, trap triggers, and plain-English hover tooltips in `src/main.ts`, added 6 procedural Web Audio SFX (`door_open`, `door_locked`, `lever_pull`, `trap_detect`, `trap_disarm`, `trap_trigger`) in `src/audio/soundEngine.ts`, and displayed **Mechanics** in the Character & Gear modal (`src/ui/inventoryModal.ts`).

### Tests & Verification
- Added `tests/interactivity.test.ts`, extended `tests/tiledImporter.test.ts` for `.tmj` door/lever/trap layers, and upgraded `tests/zoneIntegrity.test.ts` with interactable bounds, cross-zone uniqueness, lever/door link checks, and unlock-aware BFS reachability across all zones.

## [0.20.0] — Per-Zone Architecture Refactor, Tiled Importer & Map Integrity CI
### Modular Per-Zone Architecture & Tooling
- Split monolithic `data/zones.json` into individual UTF-8 (no BOM) per-zone files (`data/zones/<zoneId>.json`) with an ordered `data/zones/index.json` manifest.
- Extracted dependency-free Zod zone schemas into pure `src/core/zoneSchema.ts` (re-exported from `src/core/sessionShared.ts` and `src/core/index.ts` with zero breaking API changes) and added pure `src/core/zoneRegistry.ts` (`assembleZoneList`) paired with `src/data/zoneData.ts` (`import.meta.glob`) so Vite browser builds and Vitest tests share the exact same catalog pipeline.
- Updated `scripts/check-hygiene.mjs` to scan `data/zones/*.json` and `maps/*.tmj` for UTF-8 no-BOM, validate `data/zones/index.json` manifest parity, and guard against the legacy monolithic `data/zones.json` returning; updated `scripts/sync-docs.mjs` to compute zone stats from `data/zones/`.

### Tiled Isometric Importer & Bonus Side Zone
- Added `scripts/import-tiled.mjs` (exporting pure `convertTiledMapToZone` + CLI wired to `npm run import:tiled -- <input.tmj> <zoneId> [--dry-run]`) supporting Tiled isometric JSON maps (`tilelayer`: `ground`, `walls`, `props`; `objectgroup`: `spawns`, `npcs`, `chests`, `enemies`) with a documented `ashen_terrain` tileset mapping (`maps/README.md`), strict Zod validation, UTF-8 no-BOM output, and automatic `data/zones/index.json` registration.
- Authored `maps/smugglers_alcove.tmj` and generated `data/zones/smugglers_alcove.json` (*The Smuggler's Alcove*), wired into `data/worldMap.json` as an optional side vault off *Foundry Courtyard* with 2 hostiles, 2 loot chests, and props.

### CI/CD Regression & Integration Gates
- Added `tests/zoneIntegrity.test.ts` as an automated map regression gate validating every zone in `data/zones/` with Zod, walkable spawn/exit checks, 4-directional BFS flood-fill reachability for every NPC, chest, pedestal, exit, and enemy, cross-zone ID uniqueness, bounds checks, and `assembleZoneList` unit tests.
- Added `tests/tiledImporter.test.ts` validating `maps/smugglers_alcove.tmj` conversion parity against `data/zones/smugglers_alcove.json` and rejecting malformed `.tmj` inputs (missing spawns, unknown tile GIDs, out-of-bounds entities, wrong layers, wall overlaps, duplicate IDs, and schema errors).

## [0.19.0] — Kinetic Combat Animations, Projectiles, Hit-Feel & Turn Pacing
### Combat Visuals & Animation Pipeline
- Extended pure `src/core/session.ts` and `src/core/sessionShared.ts` to emit structured `CombatVisualEvent` payloads from skills, melee/ranged strikes, construct summons, and sequenced enemy turns (`runEnemyTurn`) while keeping `src/core/` 100% headless.
- Created pure, Canvas-free `src/render/combatAnimations.ts` timeline & cue engine managing sequenced combat beats (`windup` → `action` → `impact` → `recover`) with overlapping tail recovery, directional isometric pullbacks/lunges/recoil, hit-flashes, projectiles, VFX bursts, procedural particles, jittered floating popups, construct summon materialization, persistent death collapse/fade-outs, camera shake trauma decay, and a hard input-lock watchdog with `flush()`/`clear()` hooks.
- Mapped playable classes (`Artificer`, `Iron-Warden`, `Ash-Hexer`) to switch to their `attack`/`cast` sprite frames (`128×104`) on strikes and spells, and gave all 8 enemies, constructs, and `128×120` bosses (**Iron Wardens**, **Vigil Arbalests**, **Clay Hounds**, **Lantern Wisps**, **Ironback Boars**, **Ash Golems**, **Gate-Captain Varek**, and **Arch-Warden Malakor**) distinct wind-up telegraphs, motion curves, projectiles, and impact bursts.

### Renderer, Camera Shake, Audio & Tests
- Integrated sprite-masked silhouette hit-flashes, telegraph auras, summon binding rings, death fade ghosts, traveling projectiles, `public/assets/vfx/` impact sprites, and procedural particle bursts into `src/render/sprites.ts`, `src/render/canvasRenderer.ts`, and `src/main.ts`.
- Added immutable `applyCameraShakeOffset` in `src/render/camera.ts` for micro-screen-shake on crits, heavy hits, and boss strikes without drifting the authoritative camera target.
- Added beat-synchronized procedural Web Audio SFX (`melee_swing`, `ranged_shoot`, `crit_hit`, `actor_death`) in `src/audio/soundEngine.ts` and sequenced enemy turn playback (~220–380ms active beat windows).
- Added unit tests in `tests/combatAnimations.test.ts` covering queue sequencing, overlapping recovery, playable pose selection, all 8 enemy/construct/boss cues, projectile interpolation, summon/death animations, camera shake decay, and watchdog/clear fail-safes.

## [0.18.0] — Civil War Factions, Competing Quests, Branching Endings & Auto-Docs Sync
### Gameplay & Narrative
- Added 3 Faction Envoy NPCs placed on verified walkable tiles across existing zones: **Warden-Envoy Brenna** (Crown's Vigil, *Foundry Courtyard*), **Hearth-Keeper Maren** (Free-Hearth, *Warden's Gate*), and **Factor Cassian** (Silver Ledger, *The Sunken Cistern*).
- Extended `src/core/dialogue.ts` with standing-aware and corruption-aware conditional greetings (`textVariants` / `resolveDialogueNodeText`) and plain-English faction-shift consequence tags (`getChoiceConsequenceTags`), rendered in the Dialogue modal.
- Added 4 competing faction quests (*The Iron Decree*, *The Liberation Pact*, *The Silver Charter*, *The Ash Sovereign's Claim*) with mutually exclusive rival lockout flags (`isQuestLockedOut`, failed/locked-out Journal styling) and 3 exclusive faction reward items (*Justiciar's Oath-Halberd*, *Hearthbound Ward-Mantle*, *Arbiter's Silver Seal*).
- Added Silver Ledger faction-standing merchant price modifiers (`-15%` allied, `-10%` friendly, `0%` neutral, `+10%` unfriendly, `+15%` hostile) in `src/core/trade.ts` with plain-English callouts in the Trade modal.
- Created pure `src/core/endings.ts` (`resolveCampaignEnding`) deterministically resolving 5 post-Malakor campaign endings (**Ash Tyrant**, **Loyalist Restoration**, **Construct Liberation**, **The Silver Compact**, and **The Unbound Path**) and upgraded the Victory Epilogue modal with themed crests and multi-paragraph consequence slides.

### Tooling, Tests & Documentation
- Added `scripts/sync-docs.mjs` (`npm run docs:sync`) to keep `<!-- AUTO-STATS:START/END -->` metrics in `README.md` synchronized with live repo counts.
- Added a `CHANGELOG.md` version-match guard in `scripts/check-hygiene.mjs` verifying release notes stay aligned with `package.json`.
- Added unit tests in `tests/civilWarAndEndings.test.ts` covering conditional envoy dialogue, competing quest lockouts, merchant standing modifiers, all 5 ending paths, and legacy save compatibility.

## [0.17.1] — CI/CD Hardening, Workflow & Documentation Sync
### CI/CD & Security
- Added `scripts/check-hygiene.mjs` and `npm run check:hygiene` to enforce `src/core/` purity (zero DOM/Canvas/Storage/Audio imports), zero `innerHTML`/unsafe DOM sinks and zero raw dice notation in `src/ui/`, and UTF-8 without BOM for `data/*.json`.
- Hardened `.github/workflows/pages.yml` so `build` runs with strictly `contents: read`, scoping `pages: write` and `id-token: write` exclusively to the `deploy` job while keeping `cancel-in-progress: false` for live `main` deploys.
- Updated `.github/workflows/ci.yml` and `.github/workflows/codeql.yml` concurrency groups to cancel superseded PR runs (`cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`) without interrupting `main` runs, and wired `npm run check:hygiene` into CI.
- Added conventional commit prefixes in `.github/dependabot.yml` and expanded `.gitignore` for local temp/OS/Python cache files without affecting `public/assets/`.

### Documentation & Process
- Updated `.agents/rules/feature-workflow.md` with Windows PowerShell spec-folder bootstrapping, pre-locked autonomous execution rules, PR-gated `main` merges, branch auto-deletion cleanup, and annotated Git tag milestone archiving.
- Updated `SECURITY.md` to document strict Zod `safeParse` save validation (`src/core/persistence.ts`), zero-`innerHTML` UI enforcement, and automated CI hygiene gates.
- Synced `README.md`, `docs/GDD.md`, and added `CHANGELOG.md` to reflect `0.17.0`–`0.17.1` gameplay, art assets (47 PNGs / 21 sprites), modular `src/core/` layout (20 modules), 360° camera, and updated roadmap.

## [0.17.0] — Custom Boss/Golem Sprites & Targeted Summon Placement
- Added dedicated custom sprites for **Ash Golem** (`ash_golem`) and final boss **Arch-Warden Malakor** (47 PNGs / 21 sprites total).
- Implemented `getValidSummonTiles` and targeted `shapeConstructInSession` in `src/core/`, plus interactive summon placement highlighting and click-to-place / Right-Click-or-`Esc` cancellation in `src/render/` and `src/ui/`.
- Added unit tests in `tests/summonPlacement.test.ts` and updated sprite manifest checks.

## [0.16.0] — 360° Camera Overhaul, Modular Core Split & Zod Save Hardening
- Added pure 360° pan/zoom camera controller (`src/render/camera.ts`) and minimap zoom HUD controls.
- Split monolithic `src/core/session.ts` into focused pure domain modules (`progression.ts`, `quests.ts`, `trade.ts`, `travel.ts`, `persistence.ts`, `sessionShared.ts`).
- Replaced shallow save checks with full **Zod `safeParse`** validation in `src/core/persistence.ts` with backward-compatible field defaults.
- Unified `data/worldMap.json` zone unlock rules with `getUnlockedZoneIds` and replaced hardcoded zone victory/defeat log text with dynamic zone-aware messages.
- Added unit tests in `tests/cameraAndPersistence.test.ts`.

## [0.15.1] — README Sync
- Synced `README.md` with `0.15.0` Chapter Two milestones and sprite normalization.

## [0.15.0] — Chapter Two, Sprite Scale Calibration & Victory Epilogue
- Normalized all character/NPC/construct PNG sprites to uniform `128×104` canvases (`84px` standing humanoid height).
- Added Chapter Two zones (*The Sunken Cistern* and *The Crucible Sanctum*), final boss **Arch-Warden Malakor**, 3 rare gear items (*Crucible Edge*, *Sanctum Aegis Plate*, *Heart of the Kiln*), 2 quests, and the **Chapter Two Complete — Victory** epilogue modal.
- Added Chapter Two unit tests (`tests/chapterTwo.test.ts`).

## [0.14.1] — Repo Audit & Asset Pipeline Tooling
- Stripped UTF-8 BOMs from JSON/source files, added `scripts/slice_assets.py` Pillow sprite-sheet slicer, updated package metadata, PR/issue templates, and `CODEOWNERS`.

## [0.14.0] — Paper-Doll Inventory, Split Dialogue Portraits & Linear Flow
- Added visual Paper-Doll Character & Gear modal (`src/ui/inventoryModal.ts`), split speaker portraits in dialogue, tutorial quests, and linear zone unlocking (`tests/linearProgression.test.ts`).

## [0.13.0] — Tactical Telegraphs & Occlusion-Fading Stacked Walls
- Added `getSkillRangeTiles` with LoS parity, isometric range grids, hotbar hover previews, target damage pills, and 2-tier stacked walls with automatic actor occlusion fade (`tests/tacticalTelegraphs.test.ts`).

## [0.12.0] — Procedural Web Audio SFX, Gold Economy & Quests
- Added zero-asset procedural Web Audio SFX (`src/audio/soundEngine.ts`) with persistent mute toggle, Gold economy, Buy/Sell Merchant modal (`src/ui/shopModal.ts`), and active Quest Journal (`tests/questsAndTrade.test.ts`).

## [0.11.0] — XP Leveling, Loot, Gear Slots & Ash Golem
- Added XP leveling (+2 Attribute Points per level), loot chests, seeded enemy drops, `weapon`/`armor`/`relic` equipment slots, potions, construct AP rebalance, and Level-2 **Ash Golem** (`tests/progression.test.ts`).

## [0.10.0] — Custom PNG Art Pipeline & Renderer Optimization
- Introduced `public/assets/manifest.json` asset loader, custom isometric PNG art, pre-baked floor layer caching, and viewport frustum culling (`tests/assets.test.ts`).

## [0.9.0] — Overworld Travel Map
- Added parchment Overworld Travel Map (*The Ashen Marches*), 3 playable Chapter 1 zones, Day counter, and persistent per-zone memory (`tests/worldMap.test.ts`).

## [0.8.0] — Pixel Sprites & QoL Controls
- Added distinct class visuals, `Q`/`E` party cycling, and double-tap unused-AP End Turn guard (`tests/qol.test.ts`).

## [0.7.0] — Title Flow, Character Creation & Plain-English UI
- Added Title Screen, 3-class character & skill creation flow (`src/ui/titleFlow.ts`), Intro Scroll, and plain-English combat damage formatting (`tests/classes.test.ts`).

## [0.6.0] — Skills, Spells & Hotbar
- Added 6 data-driven skills (`1`–`4` hotbar), tooltips, *Shattered*/*Warded* status effects, combat Soul-Breath regen, and spell VFX (`tests/skills.test.ts`).

## [0.5.0] — Full-Viewport 2:1 Isometric Canvas
- Upgraded to full-viewport 2:1 isometric projection (`src/render/isoProjection.ts`), 30×30 *Ash-Foundry Cellar*, Fog of War, and Forbidden Vial pedestal (`tests/isoProjection.test.ts`).

## [0.4.1] — CI & Security Hardening
- Added SHA-pinned GitHub Actions (`ci.yml`, `codeql.yml`, `pages.yml`), Dependabot, `npm audit`, and `SECURITY.md`.

## [0.4.0] — Playable Vertical Slice
- Delivered playable *Ash-Foundry Cellar*, enemy AI, Magister Veylan encounter, and `localStorage` saves (`tests/session.test.ts`).

## [0.3.0] — Dialogue & Five-Way Factions
- Built branching dialogue evaluator with skill checks, Forbidden Vial corruption, and 5-faction spillover/hysteresis (`tests/dialogue.test.ts`, `tests/factions.test.ts`).

## [0.2.0] — Grid Combat & Deterministic PRNG
- Implemented 4-directional grid, BFS pathing, Bresenham LoS, AP turns, AoE math, dice engine, and Mulberry32 PRNG (`tests/combat.test.ts`, `tests/grid.test.ts`, `tests/dice.test.ts`, `tests/rng.test.ts`).

## [0.1.0] — Soul-Breath Binding System
- Implemented capacity-locking Soul-Breath binding, unbind refunds, death capacity release, and Zod-validated construct catalog (`tests/binding.test.ts`, `tests/constructs.test.ts`).
