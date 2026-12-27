import { describe, expect, it } from "vitest";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawSkills from "../data/skills.json";
import rawWorldMap from "../data/worldMap.json";
import {
  DEFAULT_WORLD_MAP_CATALOG,
  EMPTY_EQUIPPED_ITEMS,
  GameSessionSchema,
  STARTER_INVENTORY,
  STARTING_GOLD,
  attackUnitInSession,
  canTravelToZone,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createSkillCatalog,
  createWorldMapCatalog,
  deserializeSession,
  formatExitReachedLog,
  formatGuardsDefeatedLog,
  formatPlayerDefeatedLog,
  getUnlockedZoneIds,
  getZoneLockReason,
  moveUnitInSession,
  serializeSession,
  stepUnitInExploration,
  toggleCombatMode,
  useSkill,
  type GameSessionState,
  type ZoneDefinition,
} from "../src/core";
import {
  COMBAT_BREATH_REGEN,
  DEFAULT_EQUIPPED_SKILL_IDS,
  EMPTY_ATTRIBUTE_ALLOCATION,
} from "../src/core";
import {
  CRISP_ZOOM_PRESETS,
  DEFAULT_ZOOM,
  DOM_DELTA_LINE,
  DOM_DELTA_PAGE,
  DOM_DELTA_PIXEL,
  LINE_HEIGHT_PX,
  MAX_WHEEL_DELTA_PX,
  MAX_ZOOM,
  MIN_ZOOM,
  beginPointerDrag,
  centerCameraOnWorldPoint,
  clampCameraToBounds,
  clampZoom,
  computeWheelZoomFactor,
  createIdleDragState,
  getZoneWorldBounds,
  normalizeWheelDelta,
  panCamera,
  panCameraByDirection,
  roundCameraScreenOrigin,
  snapZoomToPreset,
  stepCameraZoom,
  stepCameraZoomPreset,
  updatePointerDrag,
  zoomCameraAtScreenPoint,
} from "../src/render/camera";
import { screenToWorld, worldToScreen } from "../src/render/isoProjection";

const factionCatalog = createFactionCatalog(rawFactions);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const skillCatalog = createSkillCatalog(rawSkills);

function makeTestZone(overrides: Partial<ZoneDefinition> = {}): ZoneDefinition {
  return {
    id: "sunken_cistern",
    name: "The Sunken Cistern",
    description: "Minimal test chamber",
    theme: "foundry_interior",
    width: 12,
    height: 12,
    walls: [],
    surfaces: [],
    props: [],
    playerStart: { x: 2, y: 2 },
    exitTile: { x: 3, y: 2 },
    npcs: [],
    doors: [],
    levers: [],
    traps: [],
    forges: [],
    enemies: [
      {
        id: "cistern_guard",
        name: "Cistern Warden",
        position: { x: 2, y: 3 },
        hp: 1,
        maxHp: 20,
        maxAp: 6,
        initiative: 5,
        armor: 0,
        accuracy: 0,
        evasion: -100,
        critChance: 0,
        critMultiplier: 1.5,
        attack: {
          type: "melee",
          damage: "1d1+99",
          range: 1,
          apCost: 1,
        },
      },
    ],
    ...overrides,
  };
}

function makeSession(zone: ZoneDefinition = makeTestZone()): GameSessionState {
  return createGameSession(zone, factionCatalog, { seed: 42 });
}

describe("Pure camera controller (src/render/camera.ts)", () => {
  it("clamps zoom strictly to [0.65, 2.0] and falls back safely on non-finite values", () => {
    expect(MIN_ZOOM).toBe(0.65);
    expect(MAX_ZOOM).toBe(2.0);
    expect(clampZoom(0.1)).toBe(0.65);
    expect(clampZoom(0.65)).toBe(0.65);
    expect(clampZoom(1.37)).toBe(1.37);
    expect(clampZoom(2.0)).toBe(2.0);
    expect(clampZoom(4.5)).toBe(2.0);
    expect(clampZoom(Number.NaN)).toBe(DEFAULT_ZOOM);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(DEFAULT_ZOOM);
    expect(clampZoom(Number.NEGATIVE_INFINITY)).toBe(DEFAULT_ZOOM);
  });

  it("normalizes pixel, line, and page deltaMode values and clamps extreme steps", () => {
    expect(normalizeWheelDelta(0, DOM_DELTA_PIXEL)).toBe(0);
    expect(normalizeWheelDelta(Number.NaN, DOM_DELTA_PIXEL)).toBe(0);
    expect(normalizeWheelDelta(48, DOM_DELTA_PIXEL)).toBe(48);
    expect(normalizeWheelDelta(500, DOM_DELTA_PIXEL)).toBe(MAX_WHEEL_DELTA_PX);
    expect(normalizeWheelDelta(-999, DOM_DELTA_PIXEL)).toBe(-MAX_WHEEL_DELTA_PX);

    expect(normalizeWheelDelta(3, DOM_DELTA_LINE)).toBe(3 * LINE_HEIGHT_PX);
    expect(normalizeWheelDelta(-20, DOM_DELTA_LINE)).toBe(-MAX_WHEEL_DELTA_PX);

    expect(normalizeWheelDelta(1, DOM_DELTA_PAGE, 720)).toBe(MAX_WHEEL_DELTA_PX);
    expect(normalizeWheelDelta(-0.1, DOM_DELTA_PAGE, 600)).toBeCloseTo(-60, 6);
    expect(normalizeWheelDelta(0.05, DOM_DELTA_PAGE, Number.NaN)).toBeCloseTo(
      40,
      6
    );
  });

  it("produces exact symmetric wheel and pinch zoom multipliers with no ratchet drift", () => {
    const down = computeWheelZoomFactor({ deltaY: 100, deltaMode: DOM_DELTA_PIXEL });
    const up = computeWheelZoomFactor({ deltaY: -100, deltaMode: DOM_DELTA_PIXEL });
    expect(up).toBeGreaterThan(1);
    expect(down).toBeLessThan(1);
    expect(up * down).toBeCloseTo(1.0, 12);

    const pinchIn = computeWheelZoomFactor({
      deltaY: -20,
      deltaMode: DOM_DELTA_PIXEL,
      ctrlKey: true,
    });
    const pinchOut = computeWheelZoomFactor({
      deltaY: 20,
      deltaMode: DOM_DELTA_PIXEL,
      metaKey: true,
    });
    expect(pinchIn).toBeGreaterThan(up ** 0.2);
    expect(pinchIn * pinchOut).toBeCloseTo(1.0, 12);
    expect(computeWheelZoomFactor({ deltaY: 0 })).toBe(1);
  });

  it("anchors zoom strictly to cursor position with zero vertical/downward drift over repeated cycles", () => {
    const bounds = getZoneWorldBounds(30, 30);
    const vw = 1280;
    const vh = 720;
    const cursorSx = 910;
    const cursorSy = 215;

    let camera = { x: 120, y: 460, zoom: 1.0 };
    const startCamera = { ...camera };
    const anchoredWorld = screenToWorld(cursorSx, cursorSy, camera, vw, vh);

    for (let cycle = 0; cycle < 40; cycle++) {
      const zoomInFactor = computeWheelZoomFactor({ deltaY: -80 });
      camera = zoomCameraAtScreenPoint(
        camera,
        camera.zoom * zoomInFactor,
        cursorSx,
        cursorSy,
        vw,
        vh,
        bounds
      );
      const afterInScreen = worldToScreen(
        anchoredWorld.wx,
        anchoredWorld.wy,
        camera,
        vw,
        vh
      );
      expect(afterInScreen.sx).toBeCloseTo(cursorSx, 6);
      expect(afterInScreen.sy).toBeCloseTo(cursorSy, 6);

      const zoomOutFactor = computeWheelZoomFactor({ deltaY: 80 });
      camera = zoomCameraAtScreenPoint(
        camera,
        camera.zoom * zoomOutFactor,
        cursorSx,
        cursorSy,
        vw,
        vh,
        bounds
      );
      const afterOutScreen = worldToScreen(
        anchoredWorld.wx,
        anchoredWorld.wy,
        camera,
        vw,
        vh
      );
      expect(afterOutScreen.sx).toBeCloseTo(cursorSx, 6);
      expect(afterOutScreen.sy).toBeCloseTo(cursorSy, 6);
    }

    expect(camera.zoom).toBeCloseTo(startCamera.zoom, 6);
    expect(camera.x).toBeCloseTo(startCamera.x, 6);
    expect(camera.y).toBeCloseTo(startCamera.y, 6);
  });

  it("never drifts when repeatedly zooming past MIN_ZOOM or MAX_ZOOM", () => {
    const bounds = getZoneWorldBounds(30, 30);
    const vw = 1280;
    const vh = 720;

    let atMin = zoomCameraAtScreenPoint(
      { x: 0, y: 500, zoom: MIN_ZOOM },
      0.2,
      300,
      600,
      vw,
      vh,
      bounds
    );
    const frozenMin = { ...atMin };
    for (let i = 0; i < 20; i++) {
      atMin = zoomCameraAtScreenPoint(atMin, 0.1, 100, 700, vw, vh, bounds);
    }
    expect(atMin).toEqual(frozenMin);
    expect(atMin.zoom).toBe(MIN_ZOOM);

    let atMax = zoomCameraAtScreenPoint(
      { x: 0, y: 500, zoom: MAX_ZOOM },
      4.0,
      1100,
      100,
      vw,
      vh,
      bounds
    );
    const frozenMax = { ...atMax };
    for (let i = 0; i < 20; i++) {
      atMax = zoomCameraAtScreenPoint(atMax, 10.0, 1200, 50, vw, vh, bounds);
    }
    expect(atMax).toEqual(frozenMax);
    expect(atMax.zoom).toBe(MAX_ZOOM);
  });

  it("supports smooth 360-degree panning, normalized diagonals, drag deadzones, and strict bounds clamping", () => {
    const bounds = getZoneWorldBounds(20, 20);
    const start = { x: 0, y: 360, zoom: 1.0 };

    const cardinal = panCameraByDirection(start, 1, 0, 480, 0.5, bounds);
    const diagonal = panCameraByDirection(start, 1, 1, 480, 0.5, bounds);
    const cardinalDist = Math.hypot(cardinal.x - start.x, cardinal.y - start.y);
    const diagDist = Math.hypot(diagonal.x - start.x, diagonal.y - start.y);
    expect(diagDist).toBeCloseTo(cardinalDist, 6);

    const pannedFarDownRight = panCamera(start, -50000, -50000, bounds);
    expect(pannedFarDownRight.x).toBe(bounds.maxWx);
    expect(pannedFarDownRight.y).toBe(bounds.maxWy);

    const pannedFarUpLeft = panCamera(start, 50000, 50000, bounds);
    expect(pannedFarUpLeft.x).toBe(bounds.minWx);
    expect(pannedFarUpLeft.y).toBe(bounds.minWy);

    expect(
      clampCameraToBounds({ x: Number.NaN, y: Number.POSITIVE_INFINITY, zoom: 9 }, bounds)
    ).toEqual({
      x: (bounds.minWx + bounds.maxWx) / 2,
      y: (bounds.minWy + bounds.maxWy) / 2,
      zoom: MAX_ZOOM,
    });

    const centered = centerCameraOnWorldPoint(
      { x: bounds.maxWx, y: bounds.maxWy, zoom: 1.8 },
      0,
      360,
      { zoom: DEFAULT_ZOOM, bounds }
    );
    expect(centered).toEqual({ x: 0, y: 360, zoom: DEFAULT_ZOOM });

    const zoomedIn = stepCameraZoom(centered, 1, 1280, 720, 1.2, bounds);
    expect(zoomedIn.zoom).toBeCloseTo(1.2, 6);
    expect(zoomedIn.x).toBeCloseTo(centered.x, 6);
    expect(zoomedIn.y).toBeCloseTo(centered.y, 6);

    // Drag deadzones: left waits 6px, right waits 4px, middle pans on first >0px move
    expect(createIdleDragState().active).toBe(false);
    const leftStart = beginPointerDrag(1, 0, 100, 100);
    const leftSmall = updatePointerDrag(leftStart, 1, 103, 102);
    expect(leftSmall.shouldPan).toBe(false);
    expect(leftSmall.state.movedPastDeadzone).toBe(false);
    const leftCross = updatePointerDrag(leftSmall.state, 1, 108, 100);
    expect(leftCross.shouldPan).toBe(true);
    expect(leftCross.dx).toBe(8);
    expect(leftCross.dy).toBe(0);

    const rightStart = beginPointerDrag(2, 2, 200, 200);
    const rightClick = updatePointerDrag(rightStart, 2, 201, 201);
    expect(rightClick.shouldPan).toBe(false);
    const rightDrag = updatePointerDrag(rightClick.state, 2, 205, 200);
    expect(rightDrag.shouldPan).toBe(true);

    const midStart = beginPointerDrag(3, 1, 50, 50);
    const midMove = updatePointerDrag(midStart, 3, 51, 50);
    expect(midMove.shouldPan).toBe(true);
    expect(midMove.dx).toBe(1);
  });

  it("snaps zoom cleanly across pixel-friendly presets (100%, 150%, 200%) and integer-rounds camera screen origin", () => {
    expect(CRISP_ZOOM_PRESETS).toEqual([1.0, 1.5, 2.0]);
    expect(snapZoomToPreset(1.12)).toBe(1.0);
    expect(snapZoomToPreset(1.38)).toBe(1.5);
    expect(snapZoomToPreset(1.88)).toBe(2.0);
    expect(snapZoomToPreset(Number.NaN)).toBe(1.0);

    const bounds = getZoneWorldBounds(30, 30);
    const vw = 1280;
    const vh = 720;
    let cam = { x: 42.37, y: 318.64, zoom: 1.0 };

    cam = stepCameraZoomPreset(cam, 1, vw, vh, bounds, 700, 320);
    expect(cam.zoom).toBe(1.5);
    cam = stepCameraZoomPreset(cam, 1, vw, vh, bounds, 700, 320);
    expect(cam.zoom).toBe(2.0);
    // Clamped at max preset (200%)
    cam = stepCameraZoomPreset(cam, 1, vw, vh, bounds, 700, 320);
    expect(cam.zoom).toBe(2.0);

    cam = stepCameraZoomPreset(cam, -1, vw, vh, bounds, 700, 320);
    expect(cam.zoom).toBe(1.5);
    cam = stepCameraZoomPreset(cam, -1, vw, vh, bounds, 700, 320);
    expect(cam.zoom).toBe(1.0);
    // Clamped at min preset (100%)
    cam = stepCameraZoomPreset(cam, -1, vw, vh, bounds, 700, 320);
    expect(cam.zoom).toBe(1.0);

    const rounded = roundCameraScreenOrigin({ x: 42.37, y: 318.64, zoom: 1.5 }, vw, vh);
    expect(Number.isInteger(rounded.ox)).toBe(true);
    expect(Number.isInteger(rounded.oy)).toBe(true);
    expect(rounded.ox).toBe(Math.round(-42.37 * 1.5 + vw / 2));
    expect(rounded.oy).toBe(Math.round(-318.64 * 1.5 + vh / 2));
    const projected = worldToScreen(0, 0, rounded.snappedCamera, vw, vh);
    expect(projected.sx).toBeCloseTo(rounded.ox, 6);
    expect(projected.sy).toBeCloseTo(rounded.oy, 6);
  });
});

describe("Zod save persistence hardening (src/core/persistence.ts)", () => {
  it("round-trips a full GameSessionState cleanly through GameSessionSchema", () => {
    const base = makeSession();
    const saved = {
      ...base,
      saveVersion: 2,
      day: 4,
      gold: 215,
      level: 3,
      xp: 310,
      unspentAttributePoints: 4,
      completedQuestIds: ["escape_cellar", "first_shaping"],
    };

    const json = serializeSession(saved);
    expect(GameSessionSchema.safeParse(JSON.parse(json)).success).toBe(true);

    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.session.day).toBe(4);
    expect(loaded.session.gold).toBe(215);
    expect(loaded.session.level).toBe(3);
    expect(loaded.session.xp).toBe(310);
    expect(loaded.session.completedQuestIds).toEqual([
      "escape_cellar",
      "first_shaping",
    ]);
  });

  it("migrates legacy pre-0.11 through pre-0.15 saves via schema defaults", () => {
    const base = makeSession();
    const legacy = JSON.parse(serializeSession(base)) as Record<string, unknown>;
    delete legacy.day;
    delete legacy.zoneStatesById;
    delete legacy.mode;
    delete legacy.zoneTheme;
    delete legacy.zoneCleared;
    delete legacy.zoneClearReason;
    delete legacy.surfaces;
    delete legacy.props;
    delete legacy.fog;
    delete legacy.facingByUnitId;
    delete legacy.playerClassId;
    delete legacy.playerClassName;
    delete legacy.combatBreathRegen;
    delete legacy.attributes;
    delete legacy.level;
    delete legacy.xp;
    delete legacy.gold;
    delete legacy.completedQuestIds;
    delete legacy.unspentAttributePoints;
    delete legacy.clearedBonusZones;
    delete legacy.inventory;
    delete legacy.equippedItemIds;
    delete legacy.equippedSkillIds;
    delete legacy.skills;
    delete legacy.selectedUnitId;
    delete legacy.activeDialogue;
    delete legacy.activePedestal;
    delete legacy.cooldownsByUnitId;
    delete legacy.debuffsByUnitId;
    delete legacy.buffsByUnitId;

    const factions = legacy.factions as {
      standings: Record<string, Record<string, unknown>>;
    };
    for (const standing of Object.values(factions.standings)) {
      delete standing.hostileLocked;
    }

    const loaded = deserializeSession(JSON.stringify(legacy));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.day).toBe(1);
    expect(loaded.session.zoneStatesById).toEqual({});
    expect(loaded.session.mode).toBe("exploration");
    expect(loaded.session.playerClassId).toBe("artificer");
    expect(loaded.session.combatBreathRegen).toBe(COMBAT_BREATH_REGEN);
    expect(loaded.session.attributes).toEqual(EMPTY_ATTRIBUTE_ALLOCATION);
    expect(loaded.session.level).toBe(1);
    expect(loaded.session.xp).toBe(0);
    expect(loaded.session.gold).toBe(STARTING_GOLD);
    expect(loaded.session.completedQuestIds).toEqual([]);
    expect(loaded.session.unspentAttributePoints).toBe(0);
    expect(loaded.session.clearedBonusZones).toEqual([]);
    expect(loaded.session.inventory).toEqual(STARTER_INVENTORY);
    expect(loaded.session.equippedItemIds).toEqual(EMPTY_EQUIPPED_ITEMS);
    expect(loaded.session.equippedSkillIds).toEqual(DEFAULT_EQUIPPED_SKILL_IDS);
    expect(loaded.session.selectedUnitId).toBe("player");
    expect(loaded.session.activeDialogue).toBeNull();
    expect(loaded.session.activePedestal).toBeNull();
    expect(loaded.session.cooldownsByUnitId).toEqual({});
    expect(loaded.session.debuffsByUnitId).toEqual({});
    expect(loaded.session.buffsByUnitId).toEqual({});
    expect(loaded.session.surfaces).toHaveLength(12);
    expect(loaded.session.fog).toHaveLength(12);
  });

  it("rejects corrupted, malformed, and invariant-violating save payloads gracefully", () => {
    const valid = JSON.parse(serializeSession(makeSession())) as Record<
      string,
      unknown
    >;

    const badPayloads: unknown[] = [
      "{not valid json",
      "[]",
      '"hello"',
      "42",
      "null",
      "{}",
      JSON.stringify({ ...valid, zoneId: "" }),
      JSON.stringify({ ...valid, mode: "flying" }),
      JSON.stringify({ ...valid, gold: -10 }),
      JSON.stringify({ ...valid, level: 0 }),
      JSON.stringify({ ...valid, xp: "lots" }),
      JSON.stringify({ ...valid, inventory: [{ itemId: "potion", quantity: -2 }] }),
      JSON.stringify({ ...valid, equippedItemIds: { weapon: 123, armor: null, relic: null } }),
      JSON.stringify({
        ...valid,
        factions: { ...(valid.factions as object), corruption: 150 },
      }),
      JSON.stringify({
        ...valid,
        combat: { ...(valid.combat as object), units: [] },
      }),
      JSON.stringify({
        ...valid,
        combat: {
          ...(valid.combat as object),
          units: (valid.combat as { units: Record<string, unknown>[] }).units.map(
            (u, i) => (i === 0 ? { ...u, hp: 99999 } : u)
          ),
        },
      }),
      JSON.stringify({
        ...valid,
        combat: {
          ...(valid.combat as object),
          bindingState: {
            ...(valid.combat as { bindingState: Record<string, unknown> }).bindingState,
            currentSoulBreath: 9999,
          },
        },
      }),
      JSON.stringify({
        ...valid,
        combat: {
          ...(valid.combat as object),
          grid: { width: 4, height: 4, tiles: [["floor"]] },
        },
      }),
      JSON.stringify({ ...valid, fog: [[9]] }),
    ];

    for (const payload of badPayloads) {
      const res = deserializeSession(payload as string);
      expect(res.ok, `Expected rejection for ${String(payload).slice(0, 80)}`).toBe(
        false
      );
      if (!res.ok) {
        expect(res.error.code).toBe("INVALID_SAVE");
        expect(res.error.message.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("Unified worldMap.json unlock rules & dynamic zone logs", () => {
  it("derives getUnlockedZoneIds, getZoneLockReason, and canTravelToZone from worldMap catalog", () => {
    const start = makeSession(
      makeTestZone({ id: "foundry_quarters", name: "Apprentice Quarters" })
    );

    for (const node of DEFAULT_WORLD_MAP_CATALOG.nodes) {
      const unlockedByDefault =
        node.id === DEFAULT_WORLD_MAP_CATALOG.startZoneId ||
        (node.unlockedAtStart &&
          node.unlockRequiresClearedZoneId === null &&
          node.unlockRequiresQuestId === null);
      if (unlockedByDefault) {
        expect(getUnlockedZoneIds(start).has(node.id)).toBe(true);
        expect(getZoneLockReason(start, node.id)).toBeNull();
      } else {
        expect(getUnlockedZoneIds(start).has(node.id)).toBe(false);
        expect(getZoneLockReason(start, node.id)).toBe(node.lockReason);
        expect(canTravelToZone(start, node.id)).toBe(false);
      }
    }

    // Custom catalog proves unlock rules are data-driven, never hardcoded
    const customMap = createWorldMapCatalog({
      regionName: "Test Region",
      startZoneId: "alpha",
      nodes: [
        {
          id: "alpha",
          name: "Alpha",
          regionLabel: "Start",
          description: "",
          x: 0.2,
          y: 0.5,
          neighbors: ["beta"],
          unlockedAtStart: true,
          unlockRequiresClearedZoneId: null,
          unlockRequiresQuestId: null,
          lockReason: null,
        },
        {
          id: "beta",
          name: "Beta",
          regionLabel: "End",
          description: "",
          x: 0.8,
          y: 0.5,
          neighbors: ["alpha"],
          unlockRequiresClearedZoneId: "alpha",
          unlockRequiresQuestId: "custom_alpha_quest",
          lockReason: "Custom lock reason from JSON.",
        },
      ],
    });
    const alphaSession = makeSession(
      makeTestZone({
        id: "alpha",
        name: "Alpha",
        enemies: [
          {
            id: "alpha_guard",
            name: "Alpha Guard",
            position: { x: 11, y: 11 },
            hp: 20,
            maxHp: 20,
            maxAp: 6,
            initiative: 5,
            armor: 0,
            accuracy: 0,
            evasion: 0,
            critChance: 10,
            critMultiplier: 1.5,
            attack: { type: "melee", damage: "1d6", range: 1, apCost: 4 },
          },
        ],
      })
    );
    expect(getZoneLockReason(alphaSession, "beta", customMap)).toBe(
      "Custom lock reason from JSON."
    );
    expect(canTravelToZone(alphaSession, "beta", customMap)).toBe(false);

    const questUnlocked: GameSessionState = {
      ...alphaSession,
      completedQuestIds: ["custom_alpha_quest"],
    };
    expect(getUnlockedZoneIds(questUnlocked, customMap).has("beta")).toBe(true);
    expect(canTravelToZone(questUnlocked, "beta", customMap)).toBe(true);

    // Rejects unknown or self-referencing unlockRequiresClearedZoneId
    expect(() =>
      createWorldMapCatalog({
        ...rawWorldMap,
        nodes: rawWorldMap.nodes.map((n, i) =>
          i === 0 ? { ...n, unlockRequiresClearedZoneId: n.id } : n
        ),
      })
    ).toThrow(/itself/);
    expect(() =>
      createWorldMapCatalog({
        ...rawWorldMap,
        nodes: rawWorldMap.nodes.map((n, i) =>
          i === 1 ? { ...n, unlockRequiresClearedZoneId: "does_not_exist" } : n
        ),
      })
    ).toThrow(/cleared-zone prerequisite/);
  });

  it("uses dynamic active zone name in victory, defeat, and exit Chronicle logs", () => {
    expect(formatExitReachedLog("The Sunken Cistern")).toContain(
      "The Sunken Cistern Exit Gate"
    );
    expect(formatGuardsDefeatedLog("Warden's Gate")).toContain(
      "Warden's Gate guards defeated"
    );
    expect(formatPlayerDefeatedLog("Iron Warden", "The Crucible Sanctum")).toBe(
      "Your Iron Warden fell in The Crucible Sanctum. Load a save or start a New Game."
    );

    // Exit gate in exploration (no adjacent hostile auto-triggering combat)
    const exitWalk = stepUnitInExploration(
      makeSession(makeTestZone({ enemies: [] })),
      "player",
      { x: 3, y: 2 }
    );
    expect(exitWalk.ok).toBe(true);
    if (exitWalk.ok) {
      const joined = exitWalk.session.log.join("\n");
      expect(joined).toContain("The Sunken Cistern Exit Gate");
      expect(joined).not.toContain("Foundry Exit Gate");
    }

    // Exit gate in combat move
    const inCombat = toggleCombatMode(makeSession(), "combat");
    expect(inCombat.ok).toBe(true);
    if (!inCombat.ok) return;
    const combatMove = moveUnitInSession(inCombat.session, "player", { x: 3, y: 2 });
    expect(combatMove.ok).toBe(true);
    if (combatMove.ok) {
      const joined = combatMove.session.log.join("\n");
      expect(joined).toContain("The Sunken Cistern Exit Gate");
      expect(joined).not.toContain("Foundry Exit Gate");
    }

    // Victory via attackUnitInSession
    const victoryAttack = attackUnitInSession(
      inCombat.session,
      "player",
      "cistern_guard",
      itemCatalog,
      questCatalog
    );
    expect(victoryAttack.ok).toBe(true);
    if (victoryAttack.ok) {
      const joined = victoryAttack.session.log.join("\n");
      expect(joined).toContain("The Sunken Cistern guards defeated");
      expect(joined).not.toContain("Foundry guards defeated");
    }

    // Victory via useSkill (tile_aoe)
    const aoeVictory = useSkill(
      inCombat.session,
      "player",
      "shatter_hex",
      { position: { x: 2, y: 3 } },
      skillCatalog,
      itemCatalog,
      questCatalog
    );
    expect(aoeVictory.ok).toBe(true);
    if (aoeVictory.ok) {
      const joined = aoeVictory.session.log.join("\n");
      expect(joined).toContain("The Sunken Cistern guards defeated");
      expect(joined).not.toContain("Foundry guards defeated");
    }

    // Defeat via attackUnitInSession (enemy kills player)
    const weakPlayer: GameSessionState = {
      ...inCombat.session,
      combat: {
        ...inCombat.session.combat,
        activeSide: "enemy",
        units: inCombat.session.combat.units.map((u) =>
          u.isPlayer ? { ...u, hp: 1, armor: 0, evasion: -100 } : u
        ),
      },
    };
    const defeatAttack = attackUnitInSession(
      weakPlayer,
      "cistern_guard",
      "player"
    );
    expect(defeatAttack.ok).toBe(true);
    if (defeatAttack.ok) {
      const joined = defeatAttack.session.log.join("\n");
      expect(joined).toContain("fell in The Sunken Cistern");
      expect(joined).not.toContain("Your Artificer fell.");
    }
  });
});
