import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Container, Texture } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ACTOR_MIN_BRIGHTNESS,
  DEFAULT_DAYLIGHT_SUN_VECTOR,
  ISO_LIGHT_SCALE_Y,
  clampPointToTileBounds,
  collectZoneLightSources,
  computeActorBrightnessFloor,
  computeAmbientLuminance,
  computeDaylightSunShadowVector,
  computeDirectionalShadowVector,
  computeDoorStateSignature,
  computeOvercastShadowVector,
  computePlayableTileBounds,
  computeVisibilityPolygon,
  createFactionCatalog,
  createGameSession,
  createGridMap,
  createLightingCatalog,
  createZoneCatalog,
  estimateActorTileIllumination,
  extractOccluderSegments,
  filterOccluderSegmentsInRadius,
  getZoneLightingPreset,
  hasSegmentLineOfSight,
  isFlameBloomOccludedByForegroundWall,
  isPlayableAmbientParticleTile,
  isPointInPolygon,
  isPointWithinTileBounds,
  pxRadiusToTileRadius,
  wrapPointInTileBounds,
  type DynamicLightSource,
  type GameSessionState,
} from "../src/core";
import {
  computeWorldLabelHudVisibility,
  type HudExclusionRect,
} from "../src/render/canvasRenderer";
import { resolveEffectsProfile } from "../src/render/pixiEffects";
import { DynamicLightingSystem } from "../src/render/pixiLighting";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(TEST_DIR, "../data");

function readJson(relPath: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, relPath), "utf8"));
}

const zoneIndex = readJson("zones/index.json") as { zones: string[] };
const rawLighting = readJson("lighting.json") as Array<Record<string, unknown>>;
const factionCatalog = createFactionCatalog(readJson("factions.json"));
const sampleZones = createZoneCatalog([
  readJson("zones/foundry_cellar.json"),
  readJson("zones/foundry_quarters.json"),
  readJson("zones/foundry_courtyard.json"),
  readJson("zones/smugglers_alcove.json"),
  readJson("zones/ashfall_outpost.json"),
  readJson("zones/ash_gate_camp.json"),
]);

function makeRenderOptions(timeSeconds = 1.0) {
  return {
    hoveredTile: null,
    reachableTiles: [],
    attackableIds: [],
    walkPath: [],
    floatingTexts: [],
    spellVfx: [],
    unitRenderPos: new Map(),
    camera: { x: 0, y: 0, zoom: 1 },
    armedSkill: null,
    skillTargetUnitIds: new Set<string>(),
    skillTargetTileKeys: new Set<string>(),
    timeSeconds,
    nowMs: Math.round(timeSeconds * 1000),
  };
}

describe("2D occluder extraction & raycast visibility-polygon shadow casting", () => {
  it("blocks light completely behind solid stone walls while lighting the near room", () => {
    // 11x9 room split vertically by a solid stone wall at x = 5
    const walls = [];
    for (let y = 0; y < 9; y++) {
      walls.push({ x: 5, y });
    }
    const grid = createGridMap(11, 9, walls);
    const segments = extractOccluderSegments({ grid });
    expect(segments.length).toBeGreaterThan(0);

    const origin = { x: 3, y: 4 };
    const radiusTiles = 5;
    const poly = computeVisibilityPolygon(origin, radiusTiles, segments);
    expect(poly.length).toBeGreaterThanOrEqual(8);

    // Every vertex must be strictly clamped to light radius
    for (const pt of poly) {
      expect(Math.hypot(pt.x - origin.x, pt.y - origin.y)).toBeLessThanOrEqual(
        radiusTiles + 1e-4
      );
    }

    // Near side of wall is illuminated; far side behind wall is completely blocked
    expect(isPointInPolygon({ x: 4.2, y: 4 }, poly)).toBe(true);
    expect(isPointInPolygon({ x: 2, y: 4 }, poly)).toBe(true);
    expect(isPointInPolygon({ x: 6, y: 4 }, poly)).toBe(false);
    expect(isPointInPolygon({ x: 6.5, y: 2 }, poly)).toBe(false);
    expect(isPointInPolygon({ x: 6.5, y: 6 }, poly)).toBe(false);
  });

  it("casts crisp shadows behind pillars while allowing light to wrap around both sides", () => {
    const grid = createGridMap(11, 9, []);
    const segments = extractOccluderSegments({
      grid,
      props: [{ type: "pillar", position: { x: 5, y: 4 } }],
    });

    const origin = { x: 3, y: 4 };
    const poly = computeVisibilityPolygon(origin, 5, segments);

    // Directly behind pillar at (7, 4) is shadowed
    expect(isPointInPolygon({ x: 7, y: 4 }, poly)).toBe(false);
    // Flanking tiles past the pillar remain illuminated
    expect(isPointInPolygon({ x: 5, y: 2.5 }, poly)).toBe(true);
    expect(isPointInPolygon({ x: 5, y: 5.5 }, poly)).toBe(true);
  });

  it("blocks light at a closed door and casts a shaft of light through the doorway when opened", () => {
    // Wall at x = 5 with a doorway gap at (5, 4)
    const walls = [];
    for (let y = 0; y < 9; y++) {
      if (y === 4) continue;
      walls.push({ x: 5, y });
    }
    const grid = createGridMap(11, 9, walls);
    const origin = { x: 3, y: 4 };

    // Closed door seals the doorway
    const closedSegments = extractOccluderSegments({
      grid,
      doors: [{ x: 5, y: 4, isOpen: false }],
    });
    const closedPoly = computeVisibilityPolygon(origin, 5, closedSegments);
    expect(isPointInPolygon({ x: 6.5, y: 4 }, closedPoly)).toBe(false);
    expect(
      hasSegmentLineOfSight(origin, { x: 6.5, y: 4 }, closedSegments)
    ).toBe(false);

    // Opening the door allows a crisp shaft straight through (5, 4) while flanking walls still shadow
    const openSegments = extractOccluderSegments({
      grid,
      doors: [{ x: 5, y: 4, isOpen: true }],
    });
    const openPoly = computeVisibilityPolygon(origin, 5, openSegments);
    expect(isPointInPolygon({ x: 6.5, y: 4 }, openPoly)).toBe(true);
    expect(hasSegmentLineOfSight(origin, { x: 6.5, y: 4 }, openSegments)).toBe(
      true
    );
    // Deep corner behind the flanking stone wall stays shadowed
    expect(isPointInPolygon({ x: 6.2, y: 1.5 }, openPoly)).toBe(false);
    expect(isPointInPolygon({ x: 6.2, y: 7.5 }, openPoly)).toBe(false);
  });

  it("is deterministic and safely handles zero or negative light radii", () => {
    const grid = createGridMap(7, 7, [{ x: 3, y: 3 }]);
    const segments = extractOccluderSegments({ grid });
    expect(computeVisibilityPolygon({ x: 1, y: 1 }, 0, segments)).toEqual([]);
    expect(computeVisibilityPolygon({ x: 1, y: 1 }, -4, segments)).toEqual([]);

    const polyA = computeVisibilityPolygon({ x: 1, y: 1 }, 4, segments);
    const polyB = computeVisibilityPolygon({ x: 1, y: 1 }, 4, segments);
    expect(polyA).toEqual(polyB);
    expect(computeDoorStateSignature([])).toBe("");
    expect(
      computeDoorStateSignature([
        { id: "d1", isOpen: false },
        { id: "d2", isOpen: true },
      ])
    ).toBe("d1:0,d2:1");
  });
});

describe("lightingMode Zod schema, 100% zone coverage & player lantern suppression", () => {
  it("explicitly defines lightingMode for 100% of registered zones with expected 3-tier daylight/overcast/dungeon assignments", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);
    expect(catalog.list.length).toBe(zoneIndex.zones.length);

    for (const rawEntry of rawLighting) {
      expect(["dungeon", "twilight", "overcast", "daylight"]).toContain(
        rawEntry.lightingMode
      );
    }

    for (const daylightZone of [
      "ash_gate_camp",
      "ashfall_outpost",
      "ashen_causeway",
      "cinderwood_ruins",
    ]) {
      const preset = getZoneLightingPreset(catalog, daylightZone);
      expect(preset.lightingMode).toBe("daylight");
      expect(preset.darknessOpacity).toBe(0);
      expect(preset.playerLantern).toBe(false);
      expect(preset.playerLanternMode).toBe("off");
      expect(preset.sunVector).toBeDefined();
      expect(preset.cloudShadowOpacity).toBeGreaterThanOrEqual(0.05);
      expect(preset.cloudShadowOpacity).toBeLessThanOrEqual(0.08);
    }

    const courtyard = getZoneLightingPreset(catalog, "foundry_courtyard");
    expect(courtyard.lightingMode).toBe("overcast");
    expect(courtyard.playerLantern).toBe(false);
    expect(courtyard.playerLanternMode).toBe("off");
    const courtyardAmbient = computeAmbientLuminance(
      courtyard.ambientTint,
      courtyard.darknessOpacity
    );
    expect(courtyardAmbient).toBeGreaterThanOrEqual(0.8);
    expect(courtyardAmbient).toBeLessThanOrEqual(0.92);

    for (const dungeonZone of [
      "foundry_quarters",
      "foundry_cellar",
      "smugglers_alcove",
      "wardens_gate",
      "sunken_cistern",
      "crucible_sanctum",
    ]) {
      const preset = getZoneLightingPreset(catalog, dungeonZone);
      expect(preset.lightingMode).toBe("dungeon");
      const ambientFloor = computeAmbientLuminance(
        preset.ambientTint,
        preset.darknessOpacity
      );
      expect(ambientFloor).toBeGreaterThanOrEqual(0.35);
      expect(ambientFloor).toBeLessThanOrEqual(0.5);
    }
  });

  it("rejects invalid lightingMode, playerLanternMode, sunVector, and cloudShadowOpacity values", () => {
    expect(() =>
      createLightingCatalog([
        {
          zoneId: "a",
          lightingMode: "overcast_invalid",
          ambientTint: "#112233",
          darknessOpacity: 0.4,
        },
      ])
    ).toThrow();

    expect(() =>
      createLightingCatalog([
        {
          zoneId: "a",
          lightingMode: "dungeon",
          playerLanternMode: "turbo",
          ambientTint: "#112233",
          darknessOpacity: 0.4,
        },
      ])
    ).toThrow();

    expect(() =>
      createLightingCatalog([
        {
          zoneId: "a",
          lightingMode: "daylight",
          ambientTint: "#c8c2b4",
          darknessOpacity: 0,
          cloudShadowOpacity: 0.85,
        },
      ])
    ).toThrow();
  });

  it("suppresses the player lantern in lit rooms, twilight hubs, and daylight zones while keeping a subtle warm torch in dark corridors", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);

    // 1. Lit indoor quarters (darkness < 0.6) suppresses player lantern halo
    const quartersSession = createGameSession(
      sampleZones.foundry_quarters,
      factionCatalog
    );
    const quartersLights = collectZoneLightSources(
      quartersSession,
      getZoneLightingPreset(catalog, "foundry_quarters")
    );
    expect(quartersLights.some((l) => l.kind === "player_lantern")).toBe(false);

    // 2. Twilight camp suppresses player lantern halo
    const campSession = createGameSession(
      sampleZones.ash_gate_camp,
      factionCatalog
    );
    const campLights = collectZoneLightSources(
      campSession,
      getZoneLightingPreset(catalog, "ash_gate_camp")
    );
    expect(campLights.some((l) => l.kind === "player_lantern")).toBe(false);

    // 3. Dark cellar corridor activates subtle short-range warm torch aura
    const cellarBase = createGameSession(
      sampleZones.foundry_cellar,
      factionCatalog
    );
    const cellarLitFog = cellarBase.fog.map((row) => row.map(() => 2 as const));
    const cellarPreset = getZoneLightingPreset(catalog, "foundry_cellar");
    const cellarOccluders = extractOccluderSegments({
      grid: cellarBase.combat.grid,
      doors: cellarBase.doors,
      props: cellarBase.props,
    });
    const darkCorridorLights = collectZoneLightSources(
      { ...cellarBase, fog: cellarLitFog },
      cellarPreset,
      { occluders: cellarOccluders }
    );
    const playerLight = darkCorridorLights.find(
      (l) => l.kind === "player_lantern"
    );
    expect(playerLight).toBeDefined();
    expect(playerLight!.radiusPx).toBeLessThanOrEqual(148);
    expect(playerLight!.intensity).toBeLessThanOrEqual(0.65);

    // 4. Moving the player directly beside an active cellar brazier suppresses the personal halo
    const firstBrazier = cellarBase.props.find((p) => p.type === "brazier")!;
    const besideBrazierSession: GameSessionState = {
      ...cellarBase,
      fog: cellarLitFog,
      combat: {
        ...cellarBase.combat,
        units: cellarBase.combat.units.map((u) =>
          u.isPlayer
            ? {
                ...u,
                position: {
                  x: firstBrazier.position.x + 1,
                  y: firstBrazier.position.y,
                },
              }
            : u
        ),
      },
    };
    const besideBrazierLights = collectZoneLightSources(
      besideBrazierSession,
      cellarPreset,
      { occluders: cellarOccluders }
    );
    expect(besideBrazierLights.some((l) => l.kind === "player_lantern")).toBe(
      false
    );
  });

  it("bypasses grimdark grade, cave darkness, and vignette in daylight mode and toggles cloud shadows by quality/backend", () => {
    const daylightHighWebGL = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "unblemished",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: true,
      lightingMode: "daylight",
    });
    expect(daylightHighWebGL.applyGrimdarkGrade).toBe(false);
    expect(daylightHighWebGL.applyCorruptionFilter).toBe(false);
    expect(daylightHighWebGL.ambientDarknessScale).toBe(0);
    expect(daylightHighWebGL.vignetteStrength).toBe(0);
    expect(daylightHighWebGL.shadowMistCount).toBe(0);
    expect(daylightHighWebGL.useCloudShadows).toBe(true);

    // Low Corruption ("ashen") still keeps sunlit zones crisp; high Corruption ("consumed") applies Corruption grading without grimdark tint
    const daylightAshen = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "ashen",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: true,
      lightingMode: "daylight",
    });
    expect(daylightAshen.applyCorruptionFilter).toBe(false);

    const daylightConsumed = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "consumed",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: true,
      lightingMode: "daylight",
    });
    expect(daylightConsumed.applyGrimdarkGrade).toBe(false);
    expect(daylightConsumed.applyCorruptionFilter).toBe(true);

    // Cloud shadows are bypassed on Effects: Reduced or Canvas fallback
    const daylightReduced = resolveEffectsProfile({
      quality: "reduced",
      corruptionTier: "unblemished",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: true,
      lightingMode: "daylight",
    });
    expect(daylightReduced.useCloudShadows).toBe(false);

    const daylightCanvas = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "unblemished",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: false,
      lightingMode: "daylight",
    });
    expect(daylightCanvas.useCloudShadows).toBe(false);
  });
});

describe("directional shadow vector math", () => {
  const sampleBrazier: DynamicLightSource = {
    id: "prop:b1",
    kind: "brazier",
    gx: 2,
    gy: 4,
    liftPx: 30,
    radiusPx: 184,
    color: "#ff9b42",
    intensity: 0.96,
    flickerAmp: 0.12,
    flickerSpeed: 6.4,
    phase: 1,
  };

  it("projects actor shadows away from the nearest unoccluded active light source", () => {
    const shadow = computeDirectionalShadowVector({ x: 4, y: 4 }, [
      sampleBrazier,
    ]);
    expect(shadow.hasDirectionalLight).toBe(true);
    expect(shadow.tileDx).toBeCloseTo(1, 4);
    expect(shadow.tileDy).toBeCloseTo(0, 4);
    expect(shadow.stretch).toBeGreaterThan(1);
    expect(shadow.offsetPx).toBeGreaterThan(0);
    expect(Math.hypot(shadow.screenDx, shadow.screenDy)).toBeCloseTo(1, 5);
  });

  it("does not project a shadow from a light blocked by a solid stone wall and falls back cleanly when unlit", () => {
    const wallGrid = createGridMap(8, 8, [
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 3, y: 4 },
      { x: 3, y: 5 },
      { x: 3, y: 6 },
    ]);
    const segments = extractOccluderSegments({ grid: wallGrid });
    const blockedShadow = computeDirectionalShadowVector(
      { x: 4, y: 4 },
      [sampleBrazier],
      segments
    );
    expect(blockedShadow.hasDirectionalLight).toBe(false);
    expect(blockedShadow.offsetPx).toBe(0);
    expect(blockedShadow.stretch).toBe(1);

    const unlitShadow = computeDirectionalShadowVector({ x: 10, y: 10 }, []);
    expect(unlitShadow.hasDirectionalLight).toBe(false);
    expect(unlitShadow.offsetPx).toBe(0);
  });

  it("computes unified normalized northwest directional sun shadow vectors for daylight zones", () => {
    const defaultSun = computeDaylightSunShadowVector();
    expect(defaultSun.hasDirectionalLight).toBe(true);
    expect(Math.hypot(defaultSun.screenDx, defaultSun.screenDy)).toBeCloseTo(
      1,
      5
    );
    expect(defaultSun.screenDx).toBeLessThan(0);
    expect(defaultSun.screenDy).toBeLessThan(0);
    expect(defaultSun.stretch).toBeGreaterThan(1.2);

    // Zero vector safely falls back to DEFAULT_DAYLIGHT_SUN_VECTOR
    const fallbackSun = computeDaylightSunShadowVector({ x: 0, y: 0 });
    expect(fallbackSun.screenDx).toBeCloseTo(DEFAULT_DAYLIGHT_SUN_VECTOR.x, 4);
    expect(fallbackSun.screenDy).toBeCloseTo(DEFAULT_DAYLIGHT_SUN_VECTOR.y, 4);
    expect(pxRadiusToTileRadius(0)).toBe(0);
  });
});

describe("PixiJS v8 mask caching, 2:1 isometric projection, daylight bypass & teardown safety", () => {
  it("caches static masks across frames, rebuilds on door toggle, moves dynamic masks only on tile change, projects 2:1 ellipses, and detaches masks BEFORE destroy", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);
    const lightingLayer = new Container();
    const system = new DynamicLightingSystem();
    system.attach(lightingLayer);

    const mockRenderer = {
      render: vi.fn(),
    };
    const rendererArg = mockRenderer as unknown as Parameters<
      DynamicLightingSystem["update"]
    >[0];

    // Use smugglers_alcove (dark dungeon with closed doors + braziers + player lantern)
    const alcoveBase = createGameSession(
      sampleZones.smugglers_alcove,
      factionCatalog
    );
    const alcoveLit: GameSessionState = {
      ...alcoveBase,
      fog: alcoveBase.fog.map((row) => row.map(() => 2 as const)),
    };
    const alcovePreset = getZoneLightingPreset(catalog, "smugglers_alcove");

    // Frame 1: builds static & dynamic visibility-polygon masks once
    system.update(
      rendererArg,
      alcoveLit,
      makeRenderOptions(1.0),
      alcovePreset,
      { x: 0, y: 0, zoom: 1 },
      1280,
      720,
      Texture.WHITE
    );
    const initialStaticRebuilds = system.getStaticMaskRebuildCount();
    const initialDynamicRebuilds = system.getDynamicMaskRebuildCount();
    expect(initialStaticRebuilds).toBeGreaterThan(0);
    expect(system.getCachedMaskCount()).toBeGreaterThan(0);

    // Every mask Graphics must be in the display list AND every light sprite must be a 2:1 isometric ellipse
    const bindings = system.getCachedMaskBindings();
    expect(bindings.length).toBeGreaterThan(0);
    for (const b of bindings) {
      expect(b.maskGraphics.parent).not.toBeNull();
      expect(b.wrapper.mask).toBe(b.maskGraphics);
      expect(b.polygon.length).toBeGreaterThanOrEqual(3);
      const sprite = b.wrapper.getChildAt(0);
      if (b.wrapper.visible && sprite.width > 0) {
        expect(sprite.height / sprite.width).toBeCloseTo(ISO_LIGHT_SCALE_Y, 2);
      }
    }

    // Frame 2: camera pans & time advances (flicker) — ZERO static or dynamic mask rebuilds!
    system.update(
      rendererArg,
      alcoveLit,
      makeRenderOptions(1.5),
      alcovePreset,
      { x: 48, y: -22, zoom: 1.5 },
      1280,
      720,
      Texture.WHITE
    );
    expect(system.getStaticMaskRebuildCount()).toBe(initialStaticRebuilds);
    expect(system.getDynamicMaskRebuildCount()).toBe(initialDynamicRebuilds);

    // Frame 3: toggle a door open — static masks rebuild to spill light through the open doorway!
    const toggledDoorsSession: GameSessionState = {
      ...alcoveLit,
      doors: alcoveLit.doors.map((d, idx) =>
        idx === 0 ? { ...d, isOpen: !d.isOpen } : d
      ),
    };
    system.update(
      rendererArg,
      toggledDoorsSession,
      makeRenderOptions(2.0),
      alcovePreset,
      { x: 48, y: -22, zoom: 1.5 },
      1280,
      720,
      Texture.WHITE
    );
    expect(system.getStaticMaskRebuildCount()).toBeGreaterThan(
      initialStaticRebuilds
    );
    const afterDoorStaticRebuilds = system.getStaticMaskRebuildCount();
    const afterDoorDynamicRebuilds = system.getDynamicMaskRebuildCount();

    // Frame 4: move player to a new tile (with no door changes) — static masks do NOT rebuild; dynamic mask DOES rebuild!
    const movedPlayerSession: GameSessionState = {
      ...toggledDoorsSession,
      combat: {
        ...toggledDoorsSession.combat,
        units: toggledDoorsSession.combat.units.map((u) =>
          u.isPlayer
            ? { ...u, position: { x: u.position.x + 1, y: u.position.y } }
            : u
        ),
      },
    };
    system.update(
      rendererArg,
      movedPlayerSession,
      makeRenderOptions(2.5),
      alcovePreset,
      { x: 48, y: -22, zoom: 1.5 },
      1280,
      720,
      Texture.WHITE
    );
    expect(system.getStaticMaskRebuildCount()).toBe(afterDoorStaticRebuilds);
    if (
      system.getActiveLights().some((l) => l.kind === "player_lantern")
    ) {
      expect(system.getDynamicMaskRebuildCount()).toBeGreaterThan(
        afterDoorDynamicRebuilds
      );
    }

    // Verify strict PixiJS v8 teardown order: container.mask = null strictly BEFORE mask.destroy() and container.destroy()
    const eventOrder: string[] = [];
    const liveBindings = system.getCachedMaskBindings();
    expect(liveBindings.length).toBeGreaterThan(0);
    const sampleBinding = liveBindings[0];

    const maskProtoDesc = Object.getOwnPropertyDescriptor(
      Container.prototype,
      "mask"
    )!;
    Object.defineProperty(sampleBinding.wrapper, "mask", {
      configurable: true,
      get() {
        return maskProtoDesc.get!.call(this);
      },
      set(val) {
        if (val === null) {
          eventOrder.push("detach_mask");
        }
        maskProtoDesc.set!.call(this, val);
      },
    });
    const origMaskDestroy = sampleBinding.maskGraphics.destroy.bind(
      sampleBinding.maskGraphics
    );
    vi.spyOn(sampleBinding.maskGraphics, "destroy").mockImplementation(
      (...args) => {
        eventOrder.push("destroy_mask");
        return origMaskDestroy(...args);
      }
    );
    const origWrapDestroy = sampleBinding.wrapper.destroy.bind(
      sampleBinding.wrapper
    );
    vi.spyOn(sampleBinding.wrapper, "destroy").mockImplementation((...args) => {
      eventOrder.push("destroy_wrapper");
      return origWrapDestroy(...args);
    });

    system.detachAndDestroy();

    expect(eventOrder[0]).toBe("detach_mask");
    expect(eventOrder.indexOf("detach_mask")).toBeLessThan(
      eventOrder.indexOf("destroy_mask")
    );
    expect(eventOrder.indexOf("detach_mask")).toBeLessThan(
      eventOrder.indexOf("destroy_wrapper")
    );
    expect(system.getCachedMaskCount()).toBe(0);
    lightingLayer.destroy({ children: true });
  });

  it("completely bypasses the multiplicative lightmap in daylight zones", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);
    const lightingLayer = new Container();
    const system = new DynamicLightingSystem();
    system.attach(lightingLayer);

    const mockRenderer = { render: vi.fn() };
    const outpostSession = createGameSession(
      sampleZones.ashfall_outpost,
      factionCatalog
    );
    const outpostPreset = getZoneLightingPreset(catalog, "ashfall_outpost");

    system.update(
      mockRenderer as unknown as Parameters<DynamicLightingSystem["update"]>[0],
      outpostSession,
      makeRenderOptions(1.0),
      outpostPreset,
      { x: 0, y: 0, zoom: 1 },
      1280,
      720,
      Texture.WHITE
    );

    expect(system.isLightmapActive()).toBe(false);
    expect(system.getLastActiveLightCount()).toBe(0);
    expect(mockRenderer.render).not.toHaveBeenCalled();

    // Overcast Foundry Courtyard also bypasses the cave multiplicative lightmap
    const courtyardSession = createGameSession(
      sampleZones.foundry_courtyard,
      factionCatalog
    );
    const courtyardPreset = getZoneLightingPreset(catalog, "foundry_courtyard");
    system.update(
      mockRenderer as unknown as Parameters<DynamicLightingSystem["update"]>[0],
      courtyardSession,
      makeRenderOptions(1.5),
      courtyardPreset,
      { x: 0, y: 0, zoom: 1 },
      1280,
      720,
      Texture.WHITE
    );
    expect(system.isLightmapActive()).toBe(false);
    expect(system.getLastActiveLightCount()).toBe(0);
    expect(mockRenderer.render).not.toHaveBeenCalled();

    // Ash-Gate Camp (now full daylight) also bypasses the cave multiplicative lightmap
    const campSession = createGameSession(
      sampleZones.ash_gate_camp,
      factionCatalog
    );
    const campPreset = getZoneLightingPreset(catalog, "ash_gate_camp");
    system.update(
      mockRenderer as unknown as Parameters<DynamicLightingSystem["update"]>[0],
      campSession,
      makeRenderOptions(2.0),
      campPreset,
      { x: 0, y: 0, zoom: 1 },
      1280,
      720,
      Texture.WHITE
    );
    expect(system.isLightmapActive()).toBe(false);
    expect(mockRenderer.render).not.toHaveBeenCalled();

    system.detachAndDestroy();
    lightingLayer.destroy({ children: true });
  });
});

describe("0.33.1 overcast tier, actor readability floor, map-bounds particle clamping & wall-bleed containment", () => {
  it("resolves overcast effects profile with no grimdark grade or shadow mist while retaining open-air ash", () => {
    const overcastHigh = resolveEffectsProfile({
      quality: "high",
      corruptionTier: "unblemished",
      ambientStyle: "ash",
      heatShimmer: false,
      isWebGL: true,
      lightingMode: "overcast",
    });
    expect(overcastHigh.applyGrimdarkGrade).toBe(false);
    expect(overcastHigh.useLightHalos).toBe(false);
    expect(overcastHigh.shadowMistCount).toBe(0);
    expect(overcastHigh.ambientParticleCount).toBeGreaterThan(20);
    expect(overcastHigh.useCloudShadows).toBe(false);

    const softShadow = computeOvercastShadowVector({ x: -0.78, y: -0.62 });
    const sunShadow = computeDaylightSunShadowVector({ x: -0.78, y: -0.62 });
    expect(softShadow.hasDirectionalLight).toBe(true);
    expect(softShadow.stretch).toBeLessThan(sunShadow.stretch);
    expect(softShadow.offsetPx).toBeLessThan(sunShadow.offsetPx);
    expect(softShadow.alphaScale).toBeLessThan(sunShadow.alphaScale);
  });

  it("widens dungeon brazier and forge light radii so multi-brazier rooms illuminate naturally", () => {
    const catalog = createLightingCatalog(rawLighting, zoneIndex.zones);
    const cellarBase = createGameSession(
      sampleZones.foundry_cellar,
      factionCatalog
    );
    const cellarLit: GameSessionState = {
      ...cellarBase,
      fog: cellarBase.fog.map((row) => row.map(() => 2 as const)),
    };
    const lights = collectZoneLightSources(
      cellarLit,
      getZoneLightingPreset(catalog, "foundry_cellar")
    );
    const braziers = lights.filter((l) => l.kind === "brazier");
    expect(braziers.length).toBeGreaterThanOrEqual(2);
    for (const b of braziers) {
      expect(b.radiusPx).toBeGreaterThanOrEqual(250);
    }
  });

  it("clamps actor readability brightness >= 0.65 while preserving warm light boost up to 1.0 and wall occlusion", () => {
    expect(DEFAULT_ACTOR_MIN_BRIGHTNESS).toBeGreaterThanOrEqual(0.65);

    // Unlit dark spot clamps cleanly up to the readability floor
    const unlit = computeActorBrightnessFloor(0.38);
    expect(unlit.effectiveBrightness).toBeGreaterThanOrEqual(0.65);
    expect(unlit.effectiveBrightness).toBeCloseTo(
      DEFAULT_ACTOR_MIN_BRIGHTNESS,
      5
    );
    expect(unlit.boostDelta).toBeCloseTo(
      DEFAULT_ACTOR_MIN_BRIGHTNESS - 0.38,
      5
    );

    // Zero / negative / NaN inputs also clamp safely >= 0.65
    expect(computeActorBrightnessFloor(0).effectiveBrightness).toBeGreaterThanOrEqual(
      0.65
    );
    expect(computeActorBrightnessFloor(-0.5).effectiveBrightness).toBeGreaterThanOrEqual(
      0.65
    );
    expect(
      computeActorBrightnessFloor(Number.NaN).effectiveBrightness
    ).toBeGreaterThanOrEqual(0.65);

    // Warm torchlight above the floor is preserved up to 1.0 with zero artificial boost
    const litWarm = computeActorBrightnessFloor(0.88);
    expect(litWarm.effectiveBrightness).toBeCloseTo(0.88, 5);
    expect(litWarm.boostDelta).toBe(0);

    const peakLit = computeActorBrightnessFloor(1.35);
    expect(peakLit.effectiveBrightness).toBe(1);
    expect(peakLit.boostDelta).toBe(0);

    // Tile illumination helper honors wall occluders between brazier and actor
    const wallGrid = createGridMap(9, 9, [
      { x: 4, y: 2 },
      { x: 4, y: 3 },
      { x: 4, y: 4 },
      { x: 4, y: 5 },
      { x: 4, y: 6 },
    ]);
    const segments = extractOccluderSegments({ grid: wallGrid });
    const brazier: DynamicLightSource = {
      id: "b1",
      kind: "brazier",
      gx: 2,
      gy: 4,
      liftPx: 30,
      radiusPx: 268,
      color: "#ff9d47",
      intensity: 0.96,
      flickerAmp: 0.1,
      flickerSpeed: 6,
      phase: 0,
    };

    const nearBrazierIllum = estimateActorTileIllumination(
      { x: 3, y: 4 },
      0.38,
      [brazier],
      segments
    );
    const behindWallIllum = estimateActorTileIllumination(
      { x: 5, y: 4 },
      0.38,
      [brazier],
      segments
    );
    expect(nearBrazierIllum).toBeGreaterThan(0.8);
    expect(behindWallIllum).toBeCloseTo(0.38, 5);
    expect(computeActorBrightnessFloor(nearBrazierIllum).boostDelta).toBe(0);
    expect(
      computeActorBrightnessFloor(behindWallIllum).effectiveBrightness
    ).toBeGreaterThanOrEqual(0.65);
  });

  it("keeps ambient particles strictly inside playable map tile bounds and rejects outer void, walls, and unexplored fog", () => {
    const campSession = createGameSession(
      sampleZones.ash_gate_camp,
      factionCatalog
    );
    const grid = campSession.combat.grid;
    const bounds = computePlayableTileBounds(grid, 0.2);

    // Ash-Gate Camp has perimeter timber walls on x=0,width-1 and y=0,height-1
    expect(bounds.minGx).toBeGreaterThanOrEqual(1);
    expect(bounds.maxGx).toBeLessThanOrEqual(grid.width - 2);
    expect(bounds.minGy).toBeGreaterThanOrEqual(1);
    expect(bounds.maxGy).toBeLessThanOrEqual(grid.height - 2);

    // Out-of-map coordinates in the black void are rejected
    expect(isPointWithinTileBounds({ x: -2, y: 6 }, bounds)).toBe(false);
    expect(isPointWithinTileBounds({ x: grid.width + 0.5, y: 6 }, bounds)).toBe(false);
    expect(isPointWithinTileBounds({ x: 6, y: -1 }, bounds)).toBe(false);
    expect(isPointWithinTileBounds({ x: 6, y: grid.height - 0.6 }, bounds)).toBe(false);
    expect(isPointWithinTileBounds({ x: Number.NaN, y: 6 }, bounds)).toBe(
      false
    );

    // Clamping and wrapping pull any out-of-bounds point strictly inside playable bounds
    const clamped = clampPointToTileBounds({ x: -10, y: 50 }, bounds);
    expect(isPointWithinTileBounds(clamped, bounds)).toBe(true);
    const wrapped = wrapPointInTileBounds(
      { x: bounds.maxGx + 3.2, y: bounds.minGy - 1.5 },
      bounds
    );
    expect(isPointWithinTileBounds(wrapped, bounds)).toBe(true);

    // Playable tile test accepts open explored floor tiles, rejects wall tiles & unexplored fog
    const exploredFog = grid.tiles.map((row) => row.map(() => 2 as const));
    const openCenter = campSession.props.find((p) => p.type === "bonfire")!.position;
    expect(
      isPlayableAmbientParticleTile(openCenter, grid, bounds, exploredFog)
    ).toBe(true);
    // Interior wall tile inside bounding box is rejected
    const interiorWall = sampleZones.ash_gate_camp.walls.find(
      (w) => w.x > 0 && w.x < grid.width - 1 && w.y > 0 && w.y < grid.height - 1
    )!;
    expect(
      isPlayableAmbientParticleTile(interiorWall, grid, bounds, exploredFog)
    ).toBe(false);
    // Unexplored fog tile is rejected
    const darkFog = grid.tiles.map((row) => row.map(() => 0 as const));
    expect(
      isPlayableAmbientParticleTile(openCenter, grid, bounds, darkFog)
    ).toBe(false);
  });

  it("identifies fire/brazier tiles directly behind foreground boundary walls to prevent exterior wall-top light bleed", () => {
    const campSession = createGameSession(
      sampleZones.ash_gate_camp,
      factionCatalog
    );
    const grid = campSession.combat.grid;

    // Southern exit braziers sit directly behind the y=height-1 lower-left timber wall near Foundry Trail
    const southBoundaryBraziers = campSession.props.filter(
      (p) => p.type === "brazier" && p.position.y === grid.height - 2
    );
    expect(southBoundaryBraziers.length).toBeGreaterThanOrEqual(2);
    for (const b of southBoundaryBraziers) {
      expect(
        isFlameBloomOccludedByForegroundWall(b.position.x, b.position.y, grid)
      ).toBe(true);
    }
    // Central bonfire is in the open square with no foreground wall immediately in front
    const bonfire = campSession.props.find((p) => p.type === "bonfire")!.position;
    expect(
      isFlameBloomOccludedByForegroundWall(bonfire.x, bonfire.y, grid)
    ).toBe(false);
  });

  it("maintains >= 70% actor readability in unlit dungeon corners via normal-blend lift and upper-torso wall-shadow sampling", () => {
    expect(DEFAULT_ACTOR_MIN_BRIGHTNESS).toBeGreaterThanOrEqual(0.7);

    // Unlit dungeon corner (ambient 0.36, even with corner vignette dragging effective base to 0.24)
    const cornerFloor = computeActorBrightnessFloor(0.36);
    expect(cornerFloor.effectiveBrightness).toBeGreaterThanOrEqual(0.7);
    expect(cornerFloor.normalLiftAlpha).toBeGreaterThan(0.5);
    // Normal-blend composite result: a * 1 + (1 - a) * raw >= 0.70
    const compositedMid =
      cornerFloor.normalLiftAlpha +
      (1 - cornerFloor.normalLiftAlpha) * cornerFloor.rawBrightness;
    expect(compositedMid).toBeGreaterThanOrEqual(0.7);
    const compositedVignetteCorner =
      cornerFloor.normalLiftAlpha + (1 - cornerFloor.normalLiftAlpha) * 0.24;
    expect(compositedVignetteCorner).toBeGreaterThanOrEqual(0.65);

    // Actor standing in a northwest room corner (1, 1) with walls at x=0 and y=0:
    // upper torso overhangs north corner wall outside brazier visibility polygon -> retains full lift
    const cornerWalls = [];
    for (let i = 0; i < 9; i++) {
      cornerWalls.push({ x: i, y: 0 }, { x: 0, y: i });
    }
    const cornerGrid = createGridMap(9, 9, cornerWalls);
    const cornerOccluders = extractOccluderSegments({ grid: cornerGrid });
    const distantBrazier: DynamicLightSource = {
      id: "b_far",
      kind: "brazier",
      gx: 3,
      gy: 3,
      liftPx: 30,
      radiusPx: 268,
      color: "#ff9d47",
      intensity: 0.96,
      flickerAmp: 0.1,
      flickerSpeed: 6,
      phase: 0,
    };
    const cornerIllum = estimateActorTileIllumination(
      { x: 1, y: 1 },
      0.36,
      [distantBrazier],
      cornerOccluders
    );
    expect(cornerIllum).toBeCloseTo(0.36, 4);
    const cornerResult = computeActorBrightnessFloor(cornerIllum);
    expect(cornerResult.normalLiftAlpha).toBeGreaterThan(0.5);
  });

  it("hides or smoothly fades floating world labels whenever they overlap HUD chrome or viewport edges", () => {
    const hudRects: readonly HudExclusionRect[] = [
      // Bottom Combat Log + Hotbar dock
      { left: 260, top: 580, right: 1020, bottom: 712 },
      // Left Party Roster stack
      { left: 8, top: 8, right: 256, bottom: 340 },
      // Right Mini-map frame
      { left: 1060, top: 12, right: 1268, bottom: 230 },
    ];
    const vp = { viewportWidth: 1280, viewportHeight: 720 };

    // 1. Exit label clearly in open dungeon center -> full visibility (1)
    expect(
      computeWorldLabelHudVisibility(
        { left: 580, top: 320, right: 690, bottom: 342 },
        hudRects,
        vp
      )
    ).toBe(1);

    // 2. Exit label overlapping the bottom Combat Log bar -> completely hidden (0)
    expect(
      computeWorldLabelHudVisibility(
        { left: 580, top: 576, right: 690, bottom: 598 },
        hudRects,
        vp
      )
    ).toBe(0);

    // 3. Exit label overlapping the left roster or right minimap -> completely hidden (0)
    expect(
      computeWorldLabelHudVisibility(
        { left: 200, top: 120, right: 280, bottom: 142 },
        hudRects,
        vp
      )
    ).toBe(0);
    expect(
      computeWorldLabelHudVisibility(
        { left: 1030, top: 80, right: 1120, bottom: 102 },
        hudRects,
        vp
      )
    ).toBe(0);

    // 4. Exit label within fade band (10px above the bottom dock margin) -> smooth fade in (0, 1)
    const fadingVis = computeWorldLabelHudVisibility(
      { left: 580, top: 546, right: 690, bottom: 566 },
      hudRects,
      vp
    );
    expect(fadingVis).toBeGreaterThan(0);
    expect(fadingVis).toBeLessThan(1);

    // 5. Label clipped off-screen -> hidden (0)
    expect(
      computeWorldLabelHudVisibility(
        { left: -12, top: 380, right: 40, bottom: 402 },
        hudRects,
        vp
      )
    ).toBe(0);
  });
});

describe("0.36.0 large-map light-radius occluder culling", () => {
  it("skips out-of-range wall/door segments on a 40x40 map while keeping in-range and circle-crossing segments", () => {
    const walls: Array<{ x: number; y: number }> = [];
    // Perimeter walls on a 40x40 grid plus scattered interior wall blocks
    for (let i = 0; i < 40; i++) {
      walls.push({ x: i, y: 0 }, { x: i, y: 39 }, { x: 0, y: i }, { x: 39, y: i });
    }
    // Near wall right beside light origin (20, 20)
    for (let y = 18; y <= 22; y++) {
      walls.push({ x: 23, y });
    }
    // Distant interior room walls far outside radius 5 around (20, 20)
    for (let x = 4; x <= 10; x++) {
      walls.push({ x, y: 6 }, { x, y: 12 });
    }
    for (let x = 30; x <= 36; x++) {
      walls.push({ x, y: 30 }, { x, y: 35 });
    }

    const grid = createGridMap(40, 40, walls);
    const allSegments = extractOccluderSegments({
      grid,
      doors: [
        { x: 22, y: 20, isOpen: false },
        { x: 6, y: 9, isOpen: false },
      ],
    });
    expect(allSegments.length).toBeGreaterThan(20);

    const origin = { x: 20, y: 20 };
    const radiusTiles = 5;
    const culled = filterOccluderSegmentsInRadius(origin, radiusTiles, allSegments);

    // Must discard the vast majority of distant walls on a 40x40 map
    expect(culled.length).toBeGreaterThan(0);
    expect(culled.length).toBeLessThan(allSegments.length / 2);

    // Every kept segment must lie within radiusTiles of origin
    for (const seg of culled) {
      expect(Math.max(seg.ax, seg.bx)).toBeGreaterThanOrEqual(origin.x - radiusTiles);
      expect(Math.min(seg.ax, seg.bx)).toBeLessThanOrEqual(origin.x + radiusTiles);
      expect(Math.max(seg.ay, seg.by)).toBeGreaterThanOrEqual(origin.y - radiusTiles);
      expect(Math.min(seg.ay, seg.by)).toBeLessThanOrEqual(origin.y + radiusTiles);
    }

    // Visibility polygon from all segments must match visibility polygon from pre-culled segments identically
    const polyAll = computeVisibilityPolygon(origin, radiusTiles, allSegments);
    const polyCulled = computeVisibilityPolygon(origin, radiusTiles, culled);
    expect(polyAll).toEqual(polyCulled);
    expect(isPointInPolygon({ x: 21, y: 20 }, polyAll)).toBe(true);
    expect(isPointInPolygon({ x: 24.5, y: 20 }, polyAll)).toBe(false);
  });

  it("culls diagonal corner segments outside the light circle, preserves long crossing walls, and handles edge cases", () => {
    const origin = { x: 10, y: 10 };
    const radius = 4;

    const segments = [
      // Inside AABB [6..14] x [6..14], but at diagonal corner (~5.09 tiles away > 4) -> culled
      { ax: 13.6, ay: 13.6, bx: 13.9, by: 13.9 },
      // Far outside AABB -> culled
      { ax: 30, ay: 30, bx: 35, by: 30 },
      // Zero-length degenerate segment at origin -> culled
      { ax: 10, ay: 10, bx: 10, by: 10 },
      // Long wall whose endpoints are both outside radius (x=2..18) but passes through y=12 (distance 2 <= 4) -> kept
      { ax: 2, ay: 12, bx: 18, by: 12 },
    ];

    const culled = filterOccluderSegmentsInRadius(origin, radius, segments);
    expect(culled).toEqual([{ ax: 2, ay: 12, bx: 18, by: 12 }]);

    // Edge cases: zero/negative/NaN radius or empty segment list
    expect(filterOccluderSegmentsInRadius(origin, 0, segments)).toEqual([]);
    expect(filterOccluderSegmentsInRadius(origin, -3, segments)).toEqual([]);
    expect(filterOccluderSegmentsInRadius(origin, Number.NaN, segments)).toEqual([]);
    expect(filterOccluderSegmentsInRadius(origin, radius, [])).toEqual([]);
  });
});
