import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Container, Filter, Graphics, Rectangle, Sprite, Texture, TextureStyle } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_LIGHTING_PRESET,
  collectZoneLightSources,
  computeFlickerMultiplier,
  computeOrganicFlameVariation,
  createFactionCatalog,
  createGameSession,
  createLightingCatalog,
  createRelicCatalog,
  createZoneCatalog,
  getRelicsInZone,
  getZoneLightingPreset,
} from "../src/core";
import {
  AtmosphericEffectsSystem,
  EFFECTS_QUALITY_STORAGE_KEY,
  GRIMDARK_GRADE_FRAG,
  loadEffectsQuality,
  resolveCorruptionGradeParams,
  resolveEffectsProfile,
  saveEffectsQuality,
  toggleEffectsQuality,
  type StorageLike,
} from "../src/render/pixiEffects";
import {
  DynamicLightingSystem,
  LIGHTMAP_SCALE,
  computeAmbientMultiplyColor,
} from "../src/render/pixiLighting";
import {
  ISO_SELECTION_RING_SCALE_Y,
  PixiIsometricRenderer,
  computeSelectionRingRadii,
  isSoftwareWebGLRendererString,
} from "../src/render/pixiRenderer";
import {
  computeTileTintJitter,
  configurePixelArtDefaults,
  isPixelArtConfigured,
} from "../src/render/pixiTextures";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(TEST_DIR, "../data");

function readJson(relPath: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, relPath), "utf8"));
}

const zoneIndex = readJson("zones/index.json") as { zones: string[] };
const rawLighting = readJson("lighting.json");
const factionCatalog = createFactionCatalog(readJson("factions.json"));
const cellarAndCampZones = createZoneCatalog([
  readJson("zones/foundry_cellar.json"),
  readJson("zones/ash_gate_camp.json"),
  readJson("zones/ashfall_outpost.json"),
]);
const rawRelics = readJson("relics.json") as Array<{ zoneId: string }>;

describe("data/lighting.json schema & 100% zone coverage", () => {
  it("validates data/lighting.json against every registered zone in data/zones/index.json", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);
    expect(catalog.list.length).toBe(zoneIndex.zones.length);
    for (const zoneId of zoneIndex.zones) {
      const preset = getZoneLightingPreset(catalog, zoneId);
      expect(preset.zoneId).toBe(zoneId);
      expect(preset.ambientTint).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(preset.darknessOpacity).toBeGreaterThanOrEqual(0);
      expect(preset.darknessOpacity).toBeLessThanOrEqual(0.9);
    }
  });

  it("assigns deep dark-fantasy dungeon lighting to cellar/cistern/alcove and restrained overcast daylight to ashfall_outpost", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);
    const cellar = getZoneLightingPreset(catalog, "foundry_cellar");
    const alcove = getZoneLightingPreset(catalog, "smugglers_alcove");
    const cistern = getZoneLightingPreset(catalog, "sunken_cistern");
    const outpost = getZoneLightingPreset(catalog, "ashfall_outpost");
    expect(cellar.darknessOpacity).toBeGreaterThanOrEqual(0.7);
    expect(cellar.playerLantern).toBe(true);
    expect(alcove.darknessOpacity).toBeGreaterThanOrEqual(0.7);
    expect(cistern.darknessOpacity).toBeGreaterThanOrEqual(0.7);
    expect(outpost.darknessOpacity).toBeLessThanOrEqual(0.1);
    expect(outpost.playerLantern).toBe(false);
  });

  it("falls back safely to DEFAULT_LIGHTING_PRESET for unknown zone IDs", () => {
    const catalog = createLightingCatalog(rawLighting);
    expect(getZoneLightingPreset(catalog, "nonexistent_zone")).toBe(
      DEFAULT_LIGHTING_PRESET
    );
  });

  it("rejects duplicate zoneIds, invalid hex colors, out-of-range darkness, and incomplete coverage", () => {
    expect(() =>
      createLightingCatalog([
        { zoneId: "a", ambientTint: "#112233", darknessOpacity: 0.4 },
        { zoneId: "a", ambientTint: "#223344", darknessOpacity: 0.5 },
      ])
    ).toThrow(/Duplicate zone lighting preset/);

    expect(() =>
      createLightingCatalog([
        { zoneId: "a", ambientTint: "not-a-hex", darknessOpacity: 0.4 },
      ])
    ).toThrow();

    expect(() =>
      createLightingCatalog([
        { zoneId: "a", ambientTint: "#112233", darknessOpacity: 0.95 },
      ])
    ).toThrow();

    expect(() =>
      createLightingCatalog(
        [{ zoneId: "a", ambientTint: "#112233", darknessOpacity: 0.4 }],
        ["a", "b"]
      )
    ).toThrow(/Missing data\/lighting\.json preset for zone "b"/);

    expect(() =>
      createLightingCatalog(
        [
          { zoneId: "a", ambientTint: "#112233", darknessOpacity: 0.4 },
          { zoneId: "extra", ambientTint: "#112233", darknessOpacity: 0.4 },
        ],
        ["a"]
      )
    ).toThrow(/unknown zone "extra"/);
  });
});

describe("dynamic lighting math & auto-binding", () => {
  it("computes deterministic bounded multi-frequency organic flame flicker (radius + intensity)", () => {
    expect(computeFlickerMultiplier(1.5, 0.5, 0, 6)).toBe(1);
    const samples = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((t) =>
      computeFlickerMultiplier(t, 1.2, 0.12, 6.4)
    );
    for (const val of samples) {
      expect(val).toBeGreaterThanOrEqual(0.85);
      expect(val).toBeLessThanOrEqual(1.15);
    }
    const min = Math.min(...samples);
    const max = Math.max(...samples);
    expect(max - min).toBeGreaterThan(0.05);

    const flameA = computeOrganicFlameVariation(0.75, 1.4, 0.12, 6.4);
    const flameB = computeOrganicFlameVariation(0.75, 1.4, 0.12, 6.4);
    expect(flameA).toEqual(flameB);
    expect(flameA.radiusScale).toBeGreaterThanOrEqual(0.84);
    expect(flameA.radiusScale).toBeLessThanOrEqual(1.16);
    expect(flameA.intensityScale).toBeGreaterThanOrEqual(0.8);
    expect(flameA.intensityScale).toBeLessThanOrEqual(1.2);
    expect(flameA.radiusScale).not.toBe(flameA.intensityScale);
  });

  it("interpolates multiplicative ambient color cleanly between white and ambientTint", () => {
    expect(computeAmbientMultiplyColor("#102030", 0)).toBe(0xffffff);
    const dark = computeAmbientMultiplyColor("#000000", 0.5);
    // Each channel ~128 (0x80)
    expect((dark >> 16) & 0xff).toBeGreaterThanOrEqual(127);
    expect((dark >> 16) & 0xff).toBeLessThanOrEqual(128);
  });

  it("auto-binds braziers, bonfires, forges, exits, player lantern, relics, and bound constructs", () => {
    const catalog = createLightingCatalog(rawLighting);

    // 1. Dark cellar: player lantern + visible braziers + glowing Ash Relic + bound construct
    const cellarBase = createGameSession(
      cellarAndCampZones.foundry_cellar,
      factionCatalog
    );
    const fullyLitFog = cellarBase.fog.map((row) => row.map(() => 2 as const));
    const player = cellarBase.combat.units.find((u) => u.isPlayer === true)!;
    const cellarRelics = createRelicCatalog(
      rawRelics.filter((r) => r.zoneId === "foundry_cellar")
    );
    const withConstruct = {
      ...cellarBase,
      fog: fullyLitFog,
      combat: {
        ...cellarBase.combat,
        units: [
          ...cellarBase.combat.units,
          {
            ...player,
            id: "construct_wisp_1",
            name: "Lantern Wisp",
            isPlayer: false,
            faction: "player" as const,
            position: { x: player.position.x + 1, y: player.position.y },
          },
        ],
      },
    };

    const cellarPreset = getZoneLightingPreset(catalog, "foundry_cellar");
    const cellarLights = collectZoneLightSources(withConstruct, cellarPreset, {
      relics: getRelicsInZone(cellarRelics, "foundry_cellar"),
    });

    expect(cellarLights.some((l) => l.kind === "player_lantern")).toBe(true);
    expect(cellarLights.some((l) => l.kind === "brazier")).toBe(true);
    expect(cellarLights.some((l) => l.kind === "exit_beacon")).toBe(true);
    expect(cellarLights.some((l) => l.kind === "construct_aura")).toBe(true);
    expect(cellarLights.some((l) => l.kind === "ash_relic")).toBe(true);

    // Absorbed relic stops emitting light
    const relicIds = getRelicsInZone(cellarRelics, "foundry_cellar").map((r) => r.id);
    const afterAbsorb = collectZoneLightSources(
      { ...withConstruct, consumedRelics: relicIds },
      cellarPreset,
      { relics: getRelicsInZone(cellarRelics, "foundry_cellar") }
    );
    expect(afterAbsorb.some((l) => l.kind === "ash_relic")).toBe(false);

    // 2. Ash-Gate Camp: bonfire + forge + exit beacon + player lantern
    const campSession = createGameSession(
      cellarAndCampZones.ash_gate_camp,
      factionCatalog
    );
    const campLit = {
      ...campSession,
      fog: campSession.fog.map((row) => row.map(() => 2 as const)),
    };
    const campLights = collectZoneLightSources(
      campLit,
      getZoneLightingPreset(catalog, "ash_gate_camp")
    );
    expect(campLights.some((l) => l.kind === "bonfire")).toBe(true);
    expect(campLights.some((l) => l.kind === "forge")).toBe(true);

    // 3. Daylight outpost disables player lantern
    const outpostSession = createGameSession(
      cellarAndCampZones.ashfall_outpost,
      factionCatalog
    );
    const outpostLights = collectZoneLightSources(
      outpostSession,
      getZoneLightingPreset(catalog, "ashfall_outpost")
    );
    expect(outpostLights.some((l) => l.kind === "player_lantern")).toBe(false);

    // 4. Unexplored fog hides distant static props
    const pitchBlackFog = cellarBase.fog.map((row) => row.map(() => 0 as const));
    const foggedLights = collectZoneLightSources(
      { ...cellarBase, fog: pitchBlackFog },
      cellarPreset
    );
    expect(foggedLights.some((l) => l.kind === "brazier")).toBe(false);
    expect(foggedLights.some((l) => l.kind === "player_lantern")).toBe(true);
  });
});

describe("zone transition VRAM teardown", () => {
  it("destroys all 6 scene graph layer containers with { children: true } on zone transition and preserves tacticalFloorLayer Z-order", () => {
    const fakeCanvas = {} as HTMLCanvasElement;
    const renderer = new PixiIsometricRenderer(fakeCanvas);

    // Construct a mock 6-layer scene graph mirroring PixiIsometricRenderer internals
    const worldRoot = new Container();
    const groundLayer = new Container();
    const tacticalFloorLayer = new Container();
    const ySortedEntitiesLayer = new Container();
    const lightingLayer = new Container();
    const vfxLayer = new Container();
    const worldOverlayLayer = new Container();
    groundLayer.addChild(new Sprite(Texture.EMPTY), new Graphics());
    tacticalFloorLayer.addChild(new Graphics());
    ySortedEntitiesLayer.addChild(new Sprite(Texture.EMPTY));
    lightingLayer.addChild(new Sprite(Texture.EMPTY));
    vfxLayer.addChild(new Graphics());
    worldOverlayLayer.addChild(new Container());
    worldRoot.addChild(
      groundLayer,
      tacticalFloorLayer,
      ySortedEntitiesLayer,
      lightingLayer,
      vfxLayer,
      worldOverlayLayer
    );

    const spies = [
      vi.spyOn(groundLayer, "destroy"),
      vi.spyOn(tacticalFloorLayer, "destroy"),
      vi.spyOn(ySortedEntitiesLayer, "destroy"),
      vi.spyOn(lightingLayer, "destroy"),
      vi.spyOn(vfxLayer, "destroy"),
      vi.spyOn(worldOverlayLayer, "destroy"),
    ];

    const internal = renderer as unknown as {
      worldRoot: Container | null;
      layers: {
        groundLayer: Container;
        tacticalFloorLayer: Container;
        ySortedEntitiesLayer: Container;
        lightingLayer: Container;
        vfxLayer: Container;
        worldOverlayLayer: Container;
      } | null;
      initialized: boolean;
    };
    internal.worldRoot = worldRoot;
    internal.layers = {
      groundLayer,
      tacticalFloorLayer,
      ySortedEntitiesLayer,
      lightingLayer,
      vfxLayer,
      worldOverlayLayer,
    };
    internal.initialized = true;

    renderer.onZoneTransition("foundry_courtyard");

    for (const spy of spies) {
      expect(spy).toHaveBeenCalledWith({ children: true });
    }
    const stats = renderer.getStats();
    expect(stats.zoneTeardownCount).toBe(1);
    expect(stats.activeZoneId).toBe("foundry_courtyard");
    // Fresh layers were rebuilt for the incoming zone
    const rebuilt = renderer.getLayers();
    expect(rebuilt).not.toBeNull();
    expect(rebuilt!.groundLayer).not.toBe(groundLayer);
    expect(rebuilt!.tacticalFloorLayer).not.toBe(tacticalFloorLayer);
    expect(rebuilt!.lightingLayer).not.toBe(lightingLayer);
    // Enforce tacticalFloorLayer directly above groundLayer and strictly below ySortedEntitiesLayer
    const groundIdx = worldRoot.getChildIndex(rebuilt!.groundLayer);
    const tacticalIdx = worldRoot.getChildIndex(rebuilt!.tacticalFloorLayer);
    const entitiesIdx = worldRoot.getChildIndex(rebuilt!.ySortedEntitiesLayer);
    const lightingIdx = worldRoot.getChildIndex(rebuilt!.lightingLayer);
    const overlayIdx = worldRoot.getChildIndex(rebuilt!.worldOverlayLayer);
    expect(tacticalIdx).toBe(groundIdx + 1);
    expect(tacticalIdx).toBeLessThan(entitiesIdx);
    expect(lightingIdx).toBeGreaterThan(entitiesIdx);
    // Enforce worldOverlayLayer strictly above lightingLayer in scene graph order
    expect(overlayIdx).toBeGreaterThan(lightingIdx);

    // Triggering a second zone transition increments teardown cleanly
    renderer.onZoneTransition("wardens_gate");
    expect(renderer.getStats().zoneTeardownCount).toBe(2);
    expect(renderer.getStats().activeZoneId).toBe("wardens_gate");
  });

  it("creates, resizes, renders via PixiJS v8 options syntax, and destroys the half-res linear RenderTexture cleanly", () => {
    const lightingLayer = new Container();
    const system = new DynamicLightingSystem();
    system.attach(lightingLayer);
    expect(lightingLayer.children.length).toBe(2);

    const lightmapSprite = lightingLayer.getChildAt(0) as Sprite;
    expect(lightmapSprite.blendMode).toBe("multiply");

    // 1. Resize creates a half-resolution linear-filtered RenderTexture
    system.resize(1280, 720);
    const rt1 = system.getLightmapTexture();
    expect(rt1).not.toBeNull();
    expect(system.getLightmapDimensions()).toEqual({
      width: Math.ceil(1280 * LIGHTMAP_SCALE),
      height: Math.ceil(720 * LIGHTMAP_SCALE),
    });
    expect(rt1!.source.scaleMode).toBe("linear");
    expect(system.getRenderTargetAllocationCount()).toBe(1);

    // Calling resize with identical dimensions reuses the existing RenderTexture
    system.resize(1280, 720);
    expect(system.getLightmapTexture()).toBe(rt1);
    expect(system.getRenderTargetAllocationCount()).toBe(1);

    // 2. Resizing to a new viewport explicitly destroys the previous RenderTexture
    const destroySpy1 = vi.spyOn(rt1!, "destroy");
    system.resize(1920, 1080);
    expect(destroySpy1).toHaveBeenCalledWith(true);
    const rt2 = system.getLightmapTexture();
    expect(rt2).not.toBeNull();
    expect(rt2).not.toBe(rt1);
    expect(system.getLightmapDimensions()).toEqual({
      width: Math.ceil(1920 * LIGHTMAP_SCALE),
      height: Math.ceil(1080 * LIGHTMAP_SCALE),
    });
    expect(system.getRenderTargetAllocationCount()).toBe(2);

    // 3. update() invokes PixiJS v8 renderer.render({ container, target, clear: true, clearColor })
    const cellarSession = createGameSession(
      cellarAndCampZones.foundry_cellar,
      factionCatalog
    );
    const renderCalls: Array<Record<string, unknown>> = [];
    const mockRenderer = {
      render: vi.fn((opts: Record<string, unknown>) => {
        renderCalls.push(opts);
      }),
    };
    const catalog = createLightingCatalog(rawLighting);
    const cellarPreset = getZoneLightingPreset(catalog, "foundry_cellar");

    system.update(
      mockRenderer as unknown as Parameters<DynamicLightingSystem["update"]>[0],
      cellarSession,
      {
        hoveredTile: null,
        reachableTiles: [],
        attackableIds: [],
        walkPath: [],
        floatingTexts: [],
        spellVfx: [],
        unitRenderPos: new Map(),
        camera: { x: 0, y: 0, zoom: 1 },
        armedSkill: null,
        skillTargetUnitIds: new Set(),
        skillTargetTileKeys: new Set(),
        timeSeconds: 1.25,
        nowMs: 1250,
      },
      cellarPreset,
      { x: 0, y: 0, zoom: 1 },
      1920,
      1080,
      Texture.WHITE
    );

    expect(mockRenderer.render).toHaveBeenCalledTimes(1);
    expect(renderCalls[0].target).toBe(rt2);
    expect(renderCalls[0].clear).toBe(true);
    expect(typeof renderCalls[0].clearColor).toBe("string");
    expect(renderCalls[0].container).toBeInstanceOf(Container);
    expect(system.isLightmapActive()).toBe(true);
    expect(system.getLastActiveLightCount()).toBeGreaterThan(0);

    // 4. detachAndDestroy() explicitly destroys the live RenderTexture
    const destroySpy2 = vi.spyOn(rt2!, "destroy");
    system.detachAndDestroy();
    expect(destroySpy2).toHaveBeenCalledWith(true);
    expect(system.getLightmapTexture()).toBeNull();
    expect(system.getLastActiveLightCount()).toBe(0);
    expect(system.isLightmapActive()).toBe(false);
    lightingLayer.destroy({ children: true });
  });
});

describe("Phase 3 atmospheric effects, Corruption grading & Effects quality persistence", () => {
  it("scales Corruption grading, additive VFX, shimmer, and particles by quality and backend", () => {
    const highUnblemished = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "unblemished",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: true,
    });
    expect(highUnblemished.useAdditiveVfx).toBe(true);
    expect(highUnblemished.useVfxBloomHalos).toBe(true);
    expect(highUnblemished.applyGrimdarkGrade).toBe(true);
    expect(highUnblemished.applyCorruptionFilter).toBe(false);
    expect(highUnblemished.applyHeatShimmer).toBe(false);
    expect(highUnblemished.ambientParticleCount).toBeGreaterThan(25);
    expect(highUnblemished.brazierEmbersPerSource).toBeGreaterThanOrEqual(4);
    expect(highUnblemished.shadowMistCount).toBeGreaterThanOrEqual(10);

    const highConsumedCrucible = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "consumed",
      ambientStyle: "embers",
      heatShimmer: true,
      isWebGL: true,
    });
    expect(highConsumedCrucible.applyCorruptionFilter).toBe(true);
    expect(highConsumedCrucible.corruptionGradeAlpha).toBeGreaterThan(0.4);
    expect(highConsumedCrucible.applyHeatShimmer).toBe(true);
    expect(highConsumedCrucible.ambientParticleCount).toBeGreaterThan(30);

    const highAshen = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "ashen",
      ambientStyle: "dust",
      heatShimmer: false,
      isWebGL: true,
    });
    const highFrayed = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "frayed",
      ambientStyle: "dust",
      heatShimmer: false,
      isWebGL: true,
    });
    expect(highAshen.corruptionGradeAlpha).toBeGreaterThan(0);
    expect(highFrayed.corruptionGradeAlpha).toBeGreaterThan(highAshen.corruptionGradeAlpha);
    expect(highConsumedCrucible.corruptionGradeAlpha).toBeGreaterThan(
      highFrayed.corruptionGradeAlpha
    );

    // Reduced disables post-processing filters, bloom halos, light halos, water shimmer,
    // dials back ambient darkness & vignette, and trims particle counts
    const reduced = resolveEffectsProfile({
      quality: "reduced",
      corruptionTier: "consumed",
      ambientStyle: "embers",
      heatShimmer: true,
      isWebGL: true,
    });
    expect(reduced.applyGrimdarkGrade).toBe(false);
    expect(reduced.applyCorruptionFilter).toBe(false);
    expect(reduced.applyHeatShimmer).toBe(false);
    expect(reduced.useAdditiveVfx).toBe(false);
    expect(reduced.useVfxBloomHalos).toBe(false);
    expect(reduced.useLightHalos).toBe(false);
    expect(reduced.useWaterShimmer).toBe(false);
    expect(reduced.ambientDarknessScale).toBeLessThan(1);
    expect(reduced.ambientDarknessScale).toBeGreaterThan(0.6);
    expect(reduced.vignetteStrength).toBeLessThan(1);
    expect(reduced.ambientParticleCount).toBeLessThan(
      highConsumedCrucible.ambientParticleCount
    );
    expect(reduced.ambientParticleCount).toBeGreaterThan(0);
    expect(reduced.brazierEmbersPerSource).toBeLessThan(
      highConsumedCrucible.brazierEmbersPerSource
    );
    expect(reduced.shadowMistCount).toBeLessThan(
      highConsumedCrucible.shadowMistCount
    );

    // High profile preserves full ambient darkness, halos, shimmer, and vignette
    expect(highUnblemished.ambientDarknessScale).toBe(1);
    expect(highUnblemished.useLightHalos).toBe(true);
    expect(highUnblemished.useWaterShimmer).toBe(true);
    expect(highUnblemished.vignetteStrength).toBe(1);

    // Canvas fallback automatically skips WebGL-only filters (including grimdark grading)
    const canvasFallback = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "consumed",
      ambientStyle: "embers",
      heatShimmer: true,
      isWebGL: false,
    });
    expect(canvasFallback.applyGrimdarkGrade).toBe(false);
    expect(canvasFallback.applyCorruptionFilter).toBe(false);
    expect(canvasFallback.applyHeatShimmer).toBe(false);
  });

  it("persists and toggles Effects: High / Reduced safely", () => {
    const map = new Map<string, string>();
    const fakeStorage: StorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
    };
    expect(loadEffectsQuality(fakeStorage)).toBe("high");
    const next = toggleEffectsQuality("high");
    expect(next).toBe("reduced");
    saveEffectsQuality(next, fakeStorage);
    expect(map.get(EFFECTS_QUALITY_STORAGE_KEY)).toBe("reduced");
    expect(loadEffectsQuality(fakeStorage)).toBe("reduced");
    expect(toggleEffectsQuality(next)).toBe("high");

    // Unknown or corrupted values fall back safely to "high"
    map.set(EFFECTS_QUALITY_STORAGE_KEY, "ultra_invalid");
    expect(loadEffectsQuality(fakeStorage)).toBe("high");
    expect(loadEffectsQuality(null)).toBe("high");
  });

  it("attaches pooled ambient particles, brazier embers, and shadow mist, verifies GLSL ES 3.0 shader invariants, and disposes cleanly", () => {
    // Verify single-pass dark-fantasy shader uses valid GLSL ES 3.0 & premultiplied-alpha safety
    expect(GRIMDARK_GRADE_FRAG).toContain("in vec2 vTextureCoord;");
    expect(GRIMDARK_GRADE_FRAG).toContain("out vec4 finalColor;");
    expect(GRIMDARK_GRADE_FRAG).toContain("texture(uTexture, uv)");
    expect(GRIMDARK_GRADE_FRAG).toContain("tex.rgb / tex.a");
    expect(GRIMDARK_GRADE_FRAG).toContain("rgb * tex.a");
    expect(GRIMDARK_GRADE_FRAG).not.toContain("gl_FragColor");
    expect(GRIMDARK_GRADE_FRAG).not.toContain("texture2D(");

    // Corruption parameters escalate smoothly from unblemished to consumed
    const unblemishedParams = resolveCorruptionGradeParams("unblemished");
    const ashenParams = resolveCorruptionGradeParams("ashen");
    const frayedParams = resolveCorruptionGradeParams("frayed");
    const consumedParams = resolveCorruptionGradeParams("consumed");
    expect(unblemishedParams.desat).toBe(0);
    expect(ashenParams.desat).toBeGreaterThan(0);
    expect(frayedParams.desat).toBeGreaterThan(ashenParams.desat);
    expect(consumedParams.desat).toBeGreaterThan(frayedParams.desat);

    const worldRoot = new Container();
    const vfxLayer = new Container();
    worldRoot.addChild(vfxLayer);

    const effects = new AtmosphericEffectsSystem();
    effects.attachParticles(vfxLayer, Texture.WHITE);
    expect(effects.getActivePoolCount()).toBeGreaterThanOrEqual(30);
    expect(effects.getBrazierEmberPoolCount()).toBeGreaterThanOrEqual(32);
    expect(effects.getShadowMistPoolCount()).toBeGreaterThanOrEqual(12);
    expect(vfxLayer.children.length).toBe(3);

    const highProfile = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "frayed",
      ambientStyle: "embers",
      heatShimmer: true,
      isWebGL: true,
    });
    effects.updateParticles(highProfile, 1.0, 1280, 720, 0.72);
    effects.updateParticles(highProfile, 1.05, 1280, 720, 0.72);
    effects.updateBrazierEmbers(
      [{ sx: 320, sy: 240, phase: 1.5, liftPx: 34, spreadPx: 9 }],
      1,
      highProfile,
      1.05,
      1.0
    );
    // In headless Node (no DOM/WebGL context), syncPostProcessing degrades safely without throwing
    effects.syncPostProcessing(
      worldRoot,
      new Rectangle(0, 0, 1280, 720),
      highProfile,
      "frayed",
      1.0
    );

    const reducedProfile = resolveEffectsProfile({
      quality: "reduced",
      corruptionTier: "frayed",
      ambientStyle: "embers",
      heatShimmer: true,
      isWebGL: true,
    });
    effects.updateParticles(reducedProfile, 1.5, 1280, 720, 0.5);
    effects.updateBrazierEmbers(
      [{ sx: 320, sy: 240, phase: 1.5, liftPx: 34, spreadPx: 9 }],
      1,
      reducedProfile,
      1.5,
      1.0
    );
    effects.syncPostProcessing(
      worldRoot,
      new Rectangle(0, 0, 1280, 720),
      reducedProfile,
      "frayed",
      1.5
    );
    expect(worldRoot.filters).toBeNull();
    expect(effects.isGrimdarkFilterApplied()).toBe(false);

    effects.disposeAll(worldRoot);
    expect(effects.getActivePoolCount()).toBe(0);
    expect(effects.getBrazierEmberPoolCount()).toBe(0);
    expect(effects.getShadowMistPoolCount()).toBe(0);
    worldRoot.destroy({ children: true });
  });

  it("identifies software-emulated WebGL renderers while preserving hardware GPUs", () => {
    expect(
      isSoftwareWebGLRendererString(
        "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)))"
      )
    ).toBe(true);
    expect(isSoftwareWebGLRendererString("llvmpipe (LLVM 15.0.7, 256 bits)")).toBe(true);
    expect(
      isSoftwareWebGLRendererString(
        "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0)"
      )
    ).toBe(false);
    expect(isSoftwareWebGLRendererString("Apple M3 Pro")).toBe(false);
    expect(isSoftwareWebGLRendererString("Mesa Intel(R) Iris(R) Xe Graphics")).toBe(false);
  });

  it("configures nearest-neighbor texture scaling, filter resolution inheritance, isometric ring ratios, and bounded tile tint jitter", () => {
    configurePixelArtDefaults();
    expect(TextureStyle.defaultOptions.scaleMode).toBe("nearest");
    expect(Filter.defaultOptions.resolution).toBe("inherit");
    expect(isPixelArtConfigured()).toBe(true);

    expect(ISO_SELECTION_RING_SCALE_Y).toBe(0.5);
    const ring = computeSelectionRingRadii(20, 1.5);
    expect(ring.rx).toBeCloseTo(30, 6);
    expect(ring.ry).toBeCloseTo(15, 6);
    expect(ring.ry / ring.rx).toBeCloseTo(0.5, 6);

    // Tile tint jitter is deterministic and strictly bounded within ±5%
    const samples: number[] = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const j1 = computeTileTintJitter(x, y);
        const j2 = computeTileTintJitter(x, y);
        expect(j1).toBe(j2);
        expect(Math.abs(j1)).toBeLessThanOrEqual(0.05);
        samples.push(j1);
      }
    }
    expect(Math.max(...samples)).toBeGreaterThan(0.02);
    expect(Math.min(...samples)).toBeLessThan(-0.02);
  });
});
