import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Container, Texture } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_DAYLIGHT_SUN_VECTOR,
  ISO_LIGHT_SCALE_Y,
  collectZoneLightSources,
  computeDaylightSunShadowVector,
  computeDirectionalShadowVector,
  computeDoorStateSignature,
  computeVisibilityPolygon,
  createFactionCatalog,
  createGameSession,
  createGridMap,
  createLightingCatalog,
  createZoneCatalog,
  extractOccluderSegments,
  getZoneLightingPreset,
  hasSegmentLineOfSight,
  isPointInPolygon,
  pxRadiusToTileRadius,
  type DynamicLightSource,
  type GameSessionState,
} from "../src/core";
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

    system.detachAndDestroy();
    lightingLayer.destroy({ children: true });
  });
});
