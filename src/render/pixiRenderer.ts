import {
  Application,
  Color,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  TilingSprite,
  type BLEND_MODES,
} from "pixi.js";
import rawAnimationRegistry from "../../data/animations.json";
import {
  PixiAnimatedEntityManager,
  createAnimationRegistry,
  resolveAnimationState,
} from "./animationPipeline";
import type { Combatant } from "../core/combat";
import { isInBounds, manhattanDistance } from "../core/grid";
import {
  DEFAULT_ACTOR_MIN_BRIGHTNESS,
  DEFAULT_LIGHTING_PRESET,
  computeActorBrightnessFloor,
  computeAmbientLuminance,
  computeDaylightSunShadowVector,
  computeDirectionalShadowVector,
  computeOrganicFlameVariation,
  computeOvercastShadowVector,
  computePlayableTileBounds,
  estimateActorTileIllumination,
  isFlameBloomOccludedByForegroundWall,
  type DirectionalShadowVector,
  type DynamicLightSource,
  type LightingMode,
  type OccluderSegment,
  type PlayableTileBounds,
  type ZoneLightingPreset,
} from "../core/lighting";
import {
  getChestFlagId,
  type FacingDirection,
  type GameSessionState,
  type NpcQuestMarker,
  type ZoneDoor,
  type ZoneExit,
  type ZoneForge,
  type ZoneLever,
  type ZoneNpc,
  type ZoneTrap,
} from "../core/session";
import {
  getAshCorruptionTier,
  getRelicResolution,
  type RelicResolutionStatus,
} from "../core/relics";
import {
  ELDER_NPC_SPRITE_KEY,
  FACTION_BANNER_PROP_KEYS,
  FIRE_BURST_VFX_KEY,
  OPTIONAL_PROP_TILE_KEYS,
  TOWN_PROP_KEYS,
  getOutdoorTreeAssetKey,
  getPropAssetKey,
  getVfxAssetKey,
  requestNpcSpriteOverride,
  resolveOutdoorTreeVariant,
  shouldFlipExitArchway,
  shouldFlipOutdoorTree,
  type WallDrawSpec,
} from "./assetLoader";
import {
  applyCameraShakeOffset,
  clampCameraToBounds,
  getZoneWorldBounds,
  roundCameraScreenOrigin,
  type CameraState,
} from "./camera";
import {
  MAX_CANVAS_BACKING_DIM,
  computeWorldLabelHudVisibility,
  isWallOccludingActor,
  resolveCanvasNpcForRender,
  subscribeFloorCacheInvalidation,
  type FloatingNpcBark,
  type FloatingText,
  type HudExclusionRect,
  type IsoRenderOptions,
  type SpellVfxEvent,
} from "./canvasRenderer";
import type {
  ActiveAshParticle,
  ActiveCombatSweep,
  ActiveParticle,
  ActiveProjectile,
  ActiveVfxBurst,
  DeathFadeEffect,
  FloatingCombatPopup,
} from "./combatAnimations";
import {
  resolveDirectionalAnimationEntityKey,
  resolveNpcAnimationEntityKey,
  type FootstepDustPuff,
  type WalkMotionSystem,
} from "./walkMotion";
import {
  HALF_TILE_H,
  HALF_TILE_W,
  gridToScreen,
  screenToWorld,
  worldToGrid,
} from "./isoProjection";
import {
  AtmosphericEffectsSystem,
  resolveEffectsProfile,
  type ResolvedEffectsProfile,
  type ScreenFireEmitter,
} from "./pixiEffects";
import {
  DynamicLightingSystem,
  computeAmbientMultiplyColor,
} from "./pixiLighting";
import {
  LIGHTING_PALETTES,
  PixiTextureAtlas,
  configurePixelArtDefaults,
  type ZoneStaticData,
} from "./pixiTextures";
import {
  NPC_SPRITE_DRAW_HEIGHT,
  getFigureBarHeight,
  inferFigureKind,
  resolveEntitySprite,
  resolveNpcFigureKind,
  resolveNpcSpriteKey,
  type EntitySpritePose,
  type FigureDrawAnimOptions,
  type FigureKind,
} from "./sprites";

const WALL_OCCLUDED_ALPHA = 0.35;
const TILE_IMG_SCALE = HALF_TILE_W / 32; // 1.125

/** Flattened isometric vertical aspect ratio for selection rings and contact shadows. */
export const ISO_SELECTION_RING_SCALE_Y = 0.5;

export function computeSelectionRingRadii(
  baseRadius: number,
  zoom: number
): { readonly rx: number; readonly ry: number } {
  const rx = baseRadius * zoom;
  return {
    rx,
    ry: rx * ISO_SELECTION_RING_SCALE_Y,
  };
}

export interface SceneGraphLayers {
  readonly groundLayer: Container;
  readonly tacticalFloorLayer: Container;
  readonly ySortedEntitiesLayer: Container;
  readonly lightingLayer: Container;
  readonly vfxLayer: Container;
  readonly worldOverlayLayer: Container;
}

export interface PixiRendererStats {
  readonly initialized: boolean;
  readonly disposed: boolean;
  readonly backend: string;
  readonly activeZoneId: string | null;
  readonly zoneTeardownCount: number;
  readonly cachedAssetTextureCount: number;
  readonly activeDynamicLightCount: number;
}

const enum DrawableKind {
  Wall = 0,
  Brazier = 1,
  Vial = 2,
  ExitArch = 3,
  Npc = 4,
  Corpse = 5,
  Unit = 6,
  Chest = 7,
  DeathFade = 8,
  Door = 9,
  Lever = 10,
  Forge = 11,
  AshTree = 12,
  Boulder = 13,
  MarketStall = 14,
  Bonfire = 15,
  SupplyCrates = 16,
  TownGate = 17,
  AshRelic = 18,
  FactionBanner = 19,
}

interface DrawableEntry {
  kind: DrawableKind;
  sortKey: number;
  sx: number;
  sy: number;
  gx: number;
  gy: number;
  vis: number;
  flag: number;
  extra: number;
  specs: readonly WallDrawSpec[] | null;
  specKey: string | null;
  unit: Combatant | null;
  npc: ZoneNpc | null;
  deathFade: DeathFadeEffect | null;
  door: ZoneDoor | null;
  lever: ZoneLever | null;
  forge: ZoneForge | null;
  exit: ZoneExit | null;
}

interface EntityLabelEntry {
  readonly container: Container;
  readonly pill: Graphics;
  readonly text: Text;
  lastPillSig: string;
}

interface BarkDisplayEntry {
  readonly container: Container;
  readonly bg: Graphics;
  readonly text: Text;
  readonly lastText: string;
  readonly lastFontSize: number;
}

class SpritePool {
  private readonly items: Sprite[] = [];
  private cursor = 0;

  constructor(private readonly parent: Container) {}

  public beginFrame(): void {
    this.cursor = 0;
  }

  public acquire(texture: Texture, zIndex = 0): Sprite {
    let sprite = this.items[this.cursor];
    if (!sprite) {
      sprite = new Sprite({ texture, roundPixels: true });
      this.items.push(sprite);
      this.parent.addChild(sprite);
    } else if (sprite.texture !== texture) {
      sprite.texture = texture;
    }
    this.cursor++;
    sprite.visible = true;
    sprite.alpha = 1;
    sprite.tint = 0xffffff;
    sprite.rotation = 0;
    sprite.blendMode = "normal";
    sprite.anchor.set(0, 0);
    sprite.scale.set(1, 1);
    if (sprite.zIndex !== zIndex) {
      sprite.zIndex = zIndex;
    }
    return sprite;
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.items.length; i++) {
      this.items[i].visible = false;
    }
  }

  public clearReferences(): void {
    this.items.length = 0;
    this.cursor = 0;
  }
}

class GraphicsPool {
  private readonly items: Graphics[] = [];
  private cursor = 0;

  constructor(private readonly parent: Container) {}

  public beginFrame(): void {
    this.cursor = 0;
  }

  public acquire(zIndex = 0): Graphics {
    let g = this.items[this.cursor];
    if (!g) {
      g = new Graphics({ roundPixels: true });
      this.items.push(g);
      this.parent.addChild(g);
    } else {
      g.clear();
    }
    this.cursor++;
    g.visible = true;
    g.alpha = 1;
    g.tint = 0xffffff;
    g.rotation = 0;
    g.position.set(0, 0);
    g.scale.set(1, 1);
    g.blendMode = "normal";
    g.zIndex = zIndex;
    return g;
  }

  public endFrame(): void {
    for (let i = this.cursor; i < this.items.length; i++) {
      this.items[i].visible = false;
    }
  }

  public clearReferences(): void {
    this.items.length = 0;
    this.cursor = 0;
  }
}

function hashNpcVariant(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function parseColorHex(cssColor: string, fallback = 0xffffff): number {
  try {
    return new Color(cssColor).toNumber();
  } catch {
    return fallback;
  }
}

function drawDiamondPath(
  g: Graphics,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): void {
  g.moveTo(cx, cy - hh);
  g.lineTo(cx + hw, cy);
  g.lineTo(cx, cy + hh);
  g.lineTo(cx - hw, cy);
  g.closePath();
}

function drawDashedLine(
  g: Graphics,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dashLen: number,
  gapLen: number
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5) return;
  const step = Math.max(2, dashLen + gapLen);
  const ux = dx / dist;
  const uy = dy / dist;
  for (let d = 0; d < dist; d += step) {
    const end = Math.min(dist, d + dashLen);
    g.moveTo(x0 + ux * d, y0 + uy * d);
    g.lineTo(x0 + ux * end, y0 + uy * end);
  }
}

function drawDashedDiamond(
  g: Graphics,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  dashLen: number,
  gapLen: number
): void {
  drawDashedLine(g, cx, cy - hh, cx + hw, cy, dashLen, gapLen);
  drawDashedLine(g, cx + hw, cy, cx, cy + hh, dashLen, gapLen);
  drawDashedLine(g, cx, cy + hh, cx - hw, cy, dashLen, gapLen);
  drawDashedLine(g, cx - hw, cy, cx, cy - hh, dashLen, gapLen);
}

function drawDashedEllipse(
  g: Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 16
): void {
  for (let i = 0; i < segments; i += 2) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    g.moveTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry);
    g.lineTo(cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry);
  }
}

const SOFTWARE_WEBGL_PATTERN = /swiftshader|llvmpipe|softpipe|software rasterizer|mesa offscreen/i;

export function isSoftwareWebGLRendererString(rendererStr: string): boolean {
  return SOFTWARE_WEBGL_PATTERN.test(rendererStr);
}

/**
 * Probes whether WebGL is backed by a slow CPU software emulator (e.g. SwiftShader
 * or llvmpipe on headless Linux CI runners) so PixiJS v8 can cleanly use its
 * built-in CanvasRenderer fallback instead of stalling on software rasterization.
 */
function isSoftwareWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const gl = (probe.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      probe.getContext("webgl", { failIfMajorPerformanceCaveat: true })) as
      | WebGLRenderingContext
      | WebGL2RenderingContext
      | null;
    if (!gl) return true;
    let rendererStr = String(gl.getParameter(gl.RENDERER) ?? "");
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      const unmasked = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === "string" && unmasked.length > 0) {
        rendererStr = `${rendererStr} ${unmasked}`;
      }
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return isSoftwareWebGLRendererString(rendererStr);
  } catch {
    return false;
  }
}

/**
 * PixiJS v8 isometric renderer maintaining 1:1 visual and behavioral parity
 * with the game's headless `src/core/` snapshot contract and structured 5-layer scene graph.
 */
export class PixiIsometricRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly app = new Application();
  private readonly atlas = new PixiTextureAtlas();
  private readonly lightingSystem = new DynamicLightingSystem();
  private readonly effectsSystem = new AtmosphericEffectsSystem();
  private readonly unsubscribeFloorInvalidation: () => void;

  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private disposed = false;
  private backendName = "uninitialized";

  // Root & 5-layer structured scene graph
  private worldRoot: Container | null = null;
  private layers: SceneGraphLayers | null = null;

  // Persistent child nodes inside the 5 layers (rebuilt cleanly on zone transition)
  private backdropBg: Graphics | null = null;
  private backdropSprite: Sprite | null = null;
  private floorSprite: Sprite | null = null;
  private waterShimmerGraphics: Graphics | null = null;
  private sunShadowGraphics: Graphics | null = null;
  private fogGraphics: Graphics | null = null;
  private exitFloorGraphics: Graphics | null = null;
  private trapOverlayGraphics: Graphics | null = null;
  private floorOverlayGraphics: Graphics | null = null;

  private entityGroundGraphics: Graphics | null = null;
  private entityTelegraphGraphics: Graphics | null = null;
  private entitySpritePool: SpritePool | null = null;
  private entityGraphicsPool: GraphicsPool | null = null;
  private actorReadabilitySpritePool: SpritePool | null = null;
  private entityHudGraphics: Graphics | null = null;
  private entityHudSpritePool: SpritePool | null = null;
  private entityLabelGroup: Container | null = null;

  private vfxSpritePool: SpritePool | null = null;
  private vfxGraphics: Graphics | null = null;
  private vfxAdditiveGraphics: Graphics | null = null;
  private footstepDustGraphics: Graphics | null = null;

  private glazeGraphics: Graphics | null = null;
  private vignetteSprite: Sprite | null = null;
  private cloudShadowSprite: TilingSprite | null = null;

  // Geometry dirty-check caches so static Graphics aren't re-tessellated every frame
  private lastBackdropKey = "";
  private lastGlazeKey = "";
  private lastFogRef: GameSessionState["fog"] | null = null;
  private lastFogLighting = "";
  private lastSunShadowFogRef: GameSessionState["fog"] | null = null;
  private lastSunShadowKey = "";
  private lastExitFloorFogRef: GameSessionState["fog"] | null = null;
  private lastExitFloorZoneId = "";
  private lastPlayableBoundsGridRef: GameSessionState["combat"]["grid"] | null = null;
  private cachedPlayableBounds: PlayableTileBounds | null = null;
  private waterShimmerDirty = false;
  private trapOverlayDirty = false;
  private floorOverlayDirty = false;
  private entityGroundDirty = false;
  private entityTelegraphDirty = false;
  private entityHudDirty = false;
  private vfxGraphicsDirty = false;
  private vfxAdditiveGraphicsDirty = false;
  private footstepDustDirty = false;
  private currentUseAdditiveVfx = true;

  // Cached Text/Bark displays (destroyed promptly on expiry or zone transition)
  private readonly entityLabelTexts = new Map<string, EntityLabelEntry>();
  private readonly activeEntityLabelKeys = new Set<string>();
  private readonly popupTexts = new Map<string, Text>();
  private readonly activePopupKeys = new Set<string>();
  private readonly barkBubbles = new Map<number, BarkDisplayEntry>();
  private readonly activeBarkIds = new Set<number>();

  // Zone lifecycle & teardown telemetry
  private activeZoneId: string | null = null;
  private zoneTeardownCount = 0;
  private readonly animatedEntities = new PixiAnimatedEntityManager(
    createAnimationRegistry(rawAnimationRegistry)
  );

  // Cached viewport dimensions, DPR & HUD exclusion rects for world-label culling
  private lastVw = 0;
  private lastVh = 0;
  private lastDpr = 1;
  private currentHudExclusionRects: readonly HudExclusionRect[] = [];

  // Pooled per-frame sorting buffers (zero per-frame array allocations)
  private readonly drawablePool: DrawableEntry[] = [];
  private drawableCount = 0;
  private readonly visibleActorPool: { x: number; y: number }[] = [];
  private visibleActorCount = 0;
  private readonly fireEmitterPool: {
    sx: number;
    sy: number;
    phase: number;
    liftPx: number;
    spreadPx: number;
  }[] = [];
  private fireEmitterCount = 0;
  private readonly cachedAttackableSet = new Set<string>();
  private readonly activeDeathFadeIds = new Set<string>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    if (this.canvas && "style" in this.canvas && this.canvas.style) {
      this.canvas.style.imageRendering = "pixelated";
    }
    configurePixelArtDefaults();
    this.unsubscribeFloorInvalidation = subscribeFloorCacheInvalidation(() => {
      this.atlas.releaseZoneStatic();
    });
  }

  public init(initialWidth?: number, initialHeight?: number): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = this.performInit(initialWidth, initialHeight);
    return this.initPromise;
  }

  private async performInit(
    initialWidth?: number,
    initialHeight?: number
  ): Promise<void> {
    configurePixelArtDefaults();
    const vw = Math.max(1, Math.round(initialWidth ?? (window.innerWidth || 1280)));
    const vh = Math.max(1, Math.round(initialHeight ?? (window.innerHeight || 720)));
    const dpr = this.computeClampedDpr(vw, vh);

    const baseInitOptions = {
      canvas: this.canvas,
      width: vw,
      height: vh,
      resolution: dpr,
      autoDensity: true,
      autoStart: false,
      roundPixels: true,
      antialias: false,
      backgroundColor: 0x07080c,
      powerPreference: "high-performance" as const,
      failIfMajorPerformanceCaveat: true,
    };

    const preferredBackend = isSoftwareWebGL() ? "canvas" : "webgl";

    try {
      await this.app.init({
        ...baseInitOptions,
        preference: preferredBackend,
      });
    } catch {
      // Headless CI / software-only fallback if WebGL context creation throws
      await this.app.init({
        ...baseInitOptions,
        preference: "canvas",
      });
    }

    if (this.disposed) {
      this.app.destroy({ removeView: false, releaseGlobalResources: true }, { children: true });
      return;
    }

    if (this.canvas && "style" in this.canvas && this.canvas.style) {
      this.canvas.style.imageRendering = "pixelated";
    }

    this.lastVw = vw;
    this.lastVh = vh;
    this.lastDpr = dpr;
    this.backendName = this.app.renderer.name;
    this.initialized = true;

    this.worldRoot = new Container({ label: "worldRoot" });
    this.app.stage.addChild(this.worldRoot);
    this.buildSceneGraphLayers();
  }

  private computeClampedDpr(vw: number, vh: number): number {
    const rawDpr =
      typeof window !== "undefined" &&
      Number.isFinite(window.devicePixelRatio) &&
      window.devicePixelRatio > 0
        ? window.devicePixelRatio
        : 1;
    const maxDprByBounds = Math.min(
      MAX_CANVAS_BACKING_DIM / Math.max(1, vw),
      MAX_CANVAS_BACKING_DIM / Math.max(1, vh)
    );
    return Math.max(0.5, Math.min(rawDpr, 2, maxDprByBounds));
  }

  private buildSceneGraphLayers(): void {
    if (!this.worldRoot) return;

    const groundLayer = new Container({ label: "groundLayer" });
    const tacticalFloorLayer = new Container({ label: "tacticalFloorLayer" });
    const ySortedEntitiesLayer = new Container({
      label: "ySortedEntitiesLayer",
      sortableChildren: true,
    });
    const lightingLayer = new Container({ label: "lightingLayer" });
    const vfxLayer = new Container({ label: "vfxLayer" });
    const worldOverlayLayer = new Container({ label: "worldOverlayLayer" });

    this.worldRoot.addChild(
      groundLayer,
      tacticalFloorLayer,
      ySortedEntitiesLayer,
      lightingLayer,
      vfxLayer,
      worldOverlayLayer
    );
    this.layers = {
      groundLayer,
      tacticalFloorLayer,
      ySortedEntitiesLayer,
      lightingLayer,
      vfxLayer,
      worldOverlayLayer,
    };

    // Ground layer children (affected by dynamic multiplicative lighting)
    this.backdropBg = new Graphics({ roundPixels: true });
    this.backdropSprite = new Sprite({ texture: Texture.EMPTY, roundPixels: true });
    this.backdropSprite.visible = false;
    this.floorSprite = new Sprite({ texture: Texture.EMPTY, roundPixels: true });
    this.floorSprite.visible = false;
    this.waterShimmerGraphics = new Graphics({ roundPixels: true });
    this.sunShadowGraphics = new Graphics({ roundPixels: false });
    this.sunShadowGraphics.visible = false;
    this.fogGraphics = new Graphics({ roundPixels: true });
    this.exitFloorGraphics = new Graphics({ roundPixels: true });
    this.trapOverlayGraphics = new Graphics({ roundPixels: true });
    groundLayer.addChild(
      this.backdropBg,
      this.backdropSprite,
      this.floorSprite,
      this.waterShimmerGraphics,
      this.sunShadowGraphics,
      this.fogGraphics,
      this.exitFloorGraphics,
      this.trapOverlayGraphics
    );

    // Tactical floor layer (strictly ABOVE groundLayer and BELOW ySortedEntitiesLayer so
    // movement diamonds, tile highlights, telegraphs & selection ellipses never draw over actors)
    this.floorOverlayGraphics = new Graphics({ roundPixels: true });
    this.entityGroundGraphics = new Graphics({ roundPixels: true });
    this.entityGroundGraphics.eventMode = "none";
    this.entityTelegraphGraphics = new Graphics({ roundPixels: true });
    this.entityTelegraphGraphics.blendMode = "add";
    this.entityTelegraphGraphics.eventMode = "none";
    tacticalFloorLayer.addChild(
      this.floorOverlayGraphics,
      this.entityGroundGraphics,
      this.entityTelegraphGraphics
    );

    // Y-sorted entities layer children (contact shadows, walls, props, actors)
    this.entitySpritePool = new SpritePool(ySortedEntitiesLayer);
    this.entityGraphicsPool = new GraphicsPool(ySortedEntitiesLayer);

    // Lighting layer children (composites multiplicative lightmap over ground + tacticalFloor + entities)
    this.glazeGraphics = new Graphics({ roundPixels: true });
    this.vignetteSprite = new Sprite({ texture: Texture.EMPTY, roundPixels: true });
    this.vignetteSprite.visible = false;
    this.cloudShadowSprite = new TilingSprite({
      texture: Texture.EMPTY,
      width: 1,
      height: 1,
    });
    this.cloudShadowSprite.label = "daylightCloudShadows";
    this.cloudShadowSprite.visible = false;
    lightingLayer.addChild(this.glazeGraphics, this.vignetteSprite, this.cloudShadowSprite);
    this.lightingSystem.attach(lightingLayer);
    // Dedicated batch-friendly actor readability lift container strictly AFTER
    // the multiplicative lightmap, flame bloom, glaze, AND screen vignette so
    // actors in unlit dungeon corners genuinely retain >= 65-70% readability
    // without floor spotlights or per-actor blend breaks inside ySortedEntitiesLayer.
    const actorReadabilityGroup = new Container({
      label: "actorReadabilityLiftLayer",
    });
    lightingLayer.addChild(actorReadabilityGroup);
    this.actorReadabilitySpritePool = new SpritePool(actorReadabilityGroup);

    // VFX layer children (luminous spell bursts, slash/spell sweeps, dust puffs, embers & ambient particles)
    this.effectsSystem.attachParticles(vfxLayer, this.atlas.getSoftCircleTexture());
    this.footstepDustGraphics = new Graphics({ roundPixels: true });
    this.footstepDustGraphics.eventMode = "none";
    this.vfxSpritePool = new SpritePool(vfxLayer);
    this.vfxGraphics = new Graphics({ roundPixels: true });
    this.vfxGraphics.eventMode = "none";
    this.vfxAdditiveGraphics = new Graphics({ roundPixels: true });
    this.vfxAdditiveGraphics.blendMode = "add";
    this.vfxAdditiveGraphics.eventMode = "none";
    vfxLayer.addChild(
      this.footstepDustGraphics,
      this.vfxGraphics,
      this.vfxAdditiveGraphics
    );

    // World overlay layer children (strictly ABOVE lightingLayer so HP bars,
    // status badges, quest markers, world labels & floating popups stay crisp)
    const entityHudSpriteGroup = new Container({ label: "entityHudBars" });
    this.entityHudGraphics = new Graphics({ roundPixels: true });
    this.entityLabelGroup = new Container({ label: "entityLabels" });
    worldOverlayLayer.addChild(
      entityHudSpriteGroup,
      this.entityHudGraphics,
      this.entityLabelGroup
    );
    this.entityHudSpritePool = new SpritePool(entityHudSpriteGroup);
  }

  /**
   * Explicitly destroys transient zone containers and baked zone floor textures
   * on zone transition to prevent GPU/VRAM leaks, then recreates clean scene layers.
   */
  public teardownZoneResources(): void {
    this.lightingSystem.detachAndDestroy();
    this.effectsSystem.detachParticles();
    this.animatedEntities.teardownForZoneTransition();
    this.atlas.releaseZoneStatic();

    if (this.layers) {
      const {
        groundLayer,
        tacticalFloorLayer,
        ySortedEntitiesLayer,
        lightingLayer,
        vfxLayer,
        worldOverlayLayer,
      } = this.layers;

      groundLayer.destroy({ children: true });
      tacticalFloorLayer.destroy({ children: true });
      ySortedEntitiesLayer.destroy({ children: true });
      lightingLayer.destroy({ children: true });
      vfxLayer.destroy({ children: true });
      worldOverlayLayer.destroy({ children: true });
      this.layers = null;
    }

    this.backdropBg = null;
    this.backdropSprite = null;
    this.floorSprite = null;
    this.waterShimmerGraphics = null;
    this.sunShadowGraphics = null;
    this.fogGraphics = null;
    this.exitFloorGraphics = null;
    this.trapOverlayGraphics = null;
    this.floorOverlayGraphics = null;
    this.entityGroundGraphics = null;
    this.entityTelegraphGraphics = null;
    this.entitySpritePool?.clearReferences();
    this.entitySpritePool = null;
    this.entityGraphicsPool?.clearReferences();
    this.entityGraphicsPool = null;
    this.actorReadabilitySpritePool?.clearReferences();
    this.actorReadabilitySpritePool = null;
    this.entityHudGraphics = null;
    this.entityHudSpritePool?.clearReferences();
    this.entityHudSpritePool = null;
    this.entityLabelGroup = null;
    this.vfxSpritePool?.clearReferences();
    this.vfxSpritePool = null;
    this.vfxGraphics = null;
    this.vfxAdditiveGraphics = null;
    this.footstepDustGraphics = null;
    this.glazeGraphics = null;
    this.vignetteSprite = null;
    this.cloudShadowSprite = null;

    this.lastBackdropKey = "";
    this.lastGlazeKey = "";
    this.lastFogRef = null;
    this.lastFogLighting = "";
    this.lastSunShadowFogRef = null;
    this.lastSunShadowKey = "";
    this.lastExitFloorFogRef = null;
    this.lastExitFloorZoneId = "";
    this.lastPlayableBoundsGridRef = null;
    this.cachedPlayableBounds = null;
    this.waterShimmerDirty = false;
    this.trapOverlayDirty = false;
    this.floorOverlayDirty = false;
    this.entityGroundDirty = false;
    this.entityTelegraphDirty = false;
    this.entityHudDirty = false;
    this.vfxGraphicsDirty = false;
    this.vfxAdditiveGraphicsDirty = false;
    this.footstepDustDirty = false;

    this.entityLabelTexts.clear();
    this.activeEntityLabelKeys.clear();
    this.popupTexts.clear();
    this.activePopupKeys.clear();
    this.barkBubbles.clear();
    this.activeBarkIds.clear();

    this.zoneTeardownCount++;

    if (this.initialized && !this.disposed && this.worldRoot) {
      this.buildSceneGraphLayers();
    }
  }

  public onZoneTransition(nextZoneId?: string): void {
    this.teardownZoneResources();
    this.activeZoneId = nextZoneId ?? null;
  }

  public resize(width: number, height: number): void {
    if (!this.initialized || this.disposed) return;
    const vw = Math.max(1, Math.round(width));
    const vh = Math.max(1, Math.round(height));
    const dpr = this.computeClampedDpr(vw, vh);
    if (vw === this.lastVw && vh === this.lastVh && dpr === this.lastDpr) {
      return;
    }
    this.lastVw = vw;
    this.lastVh = vh;
    this.lastDpr = dpr;
    this.app.renderer.resize(vw, vh, dpr);
    if (this.lightingSystem.isLightmapActive()) {
      this.lightingSystem.resize(vw, vh);
    }
  }

  public getLayers(): SceneGraphLayers | null {
    return this.layers;
  }

  public getStats(): PixiRendererStats {
    return {
      initialized: this.initialized,
      disposed: this.disposed,
      backend: this.backendName,
      activeZoneId: this.activeZoneId,
      zoneTeardownCount: this.zoneTeardownCount,
      cachedAssetTextureCount: this.atlas.getAssetTextureCount(),
      activeDynamicLightCount: this.lightingSystem.getLastActiveLightCount(),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeFloorInvalidation();

    const finishDestroy = (): void => {
      this.lightingSystem.detachAndDestroy();
      this.effectsSystem.disposeAll(this.worldRoot);
      if (this.layers) {
        const {
          groundLayer,
          tacticalFloorLayer,
          ySortedEntitiesLayer,
          lightingLayer,
          vfxLayer,
          worldOverlayLayer,
        } = this.layers;
        groundLayer.destroy({ children: true });
        tacticalFloorLayer.destroy({ children: true });
        ySortedEntitiesLayer.destroy({ children: true });
        lightingLayer.destroy({ children: true });
        vfxLayer.destroy({ children: true });
        worldOverlayLayer.destroy({ children: true });
        this.layers = null;
      }
      if (this.worldRoot) {
        this.worldRoot.destroy({ children: true });
        this.worldRoot = null;
      }
      this.atlas.disposeAll();
      if (this.initialized) {
        this.app.destroy(
          { removeView: false, releaseGlobalResources: true },
          { children: true }
        );
      }
    };

    if (this.initialized) {
      finishDestroy();
    } else if (this.initPromise) {
      void this.initPromise.then(() => {
        this.atlas.disposeAll();
      });
    } else {
      this.atlas.disposeAll();
    }
  }

  private pushVisibleActor(x: number, y: number): void {
    let entry = this.visibleActorPool[this.visibleActorCount];
    if (!entry) {
      entry = { x, y };
      this.visibleActorPool.push(entry);
    } else {
      entry.x = x;
      entry.y = y;
    }
    this.visibleActorCount++;
  }

  private pushFireEmitter(
    sx: number,
    sy: number,
    phase: number,
    liftPx: number,
    spreadPx: number
  ): void {
    let entry = this.fireEmitterPool[this.fireEmitterCount];
    if (!entry) {
      entry = { sx, sy, phase, liftPx, spreadPx };
      this.fireEmitterPool.push(entry);
    } else {
      entry.sx = sx;
      entry.sy = sy;
      entry.phase = phase;
      entry.liftPx = liftPx;
      entry.spreadPx = spreadPx;
    }
    this.fireEmitterCount++;
  }

  private pushDrawable(
    kind: DrawableKind,
    sortKey: number,
    sx: number,
    sy: number,
    vis: number,
    flag: number,
    extra: number,
    specs: readonly WallDrawSpec[] | null,
    specKey: string | null,
    unit: Combatant | null,
    npc: ZoneNpc | null,
    gx = 0,
    gy = 0,
    deathFade: DeathFadeEffect | null = null,
    door: ZoneDoor | null = null,
    lever: ZoneLever | null = null,
    forge: ZoneForge | null = null,
    exit: ZoneExit | null = null
  ): void {
    let entry = this.drawablePool[this.drawableCount];
    if (!entry) {
      entry = {
        kind,
        sortKey,
        sx,
        sy,
        gx,
        gy,
        vis,
        flag,
        extra,
        specs,
        specKey,
        unit,
        npc,
        deathFade,
        door,
        lever,
        forge,
        exit,
      };
      this.drawablePool.push(entry);
    } else {
      entry.kind = kind;
      entry.sortKey = sortKey;
      entry.sx = sx;
      entry.sy = sy;
      entry.gx = gx;
      entry.gy = gy;
      entry.vis = vis;
      entry.flag = flag;
      entry.extra = extra;
      entry.specs = specs;
      entry.specKey = specKey;
      entry.unit = unit;
      entry.npc = npc;
      entry.deathFade = deathFade;
      entry.door = door;
      entry.lever = lever;
      entry.forge = forge;
      entry.exit = exit;
    }
    this.drawableCount++;
  }

  private sortDrawables(): void {
    for (let i = 1; i < this.drawableCount; i++) {
      const current = this.drawablePool[i];
      const key = current.sortKey;
      let j = i - 1;
      while (j >= 0 && this.drawablePool[j].sortKey > key) {
        this.drawablePool[j + 1] = this.drawablePool[j];
        j--;
      }
      this.drawablePool[j + 1] = current;
    }
  }

  public render(session: GameSessionState, options: IsoRenderOptions): void {
    if (!this.initialized || this.disposed) return;

    // Detect zone transitions automatically and release previous zone VRAM
    if (this.activeZoneId !== null && this.activeZoneId !== session.zoneId) {
      this.teardownZoneResources();
    }
    this.activeZoneId = session.zoneId;

    if (
      !this.layers ||
      !this.backdropBg ||
      !this.backdropSprite ||
      !this.floorSprite ||
      !this.waterShimmerGraphics ||
      !this.sunShadowGraphics ||
      !this.fogGraphics ||
      !this.exitFloorGraphics ||
      !this.trapOverlayGraphics ||
      !this.floorOverlayGraphics ||
      !this.entityGroundGraphics ||
      !this.entityTelegraphGraphics ||
      !this.entitySpritePool ||
      !this.entityGraphicsPool ||
      !this.actorReadabilitySpritePool ||
      !this.entityHudGraphics ||
      !this.entityHudSpritePool ||
      !this.entityLabelGroup ||
      !this.vfxSpritePool ||
      !this.vfxGraphics ||
      !this.vfxAdditiveGraphics ||
      !this.footstepDustGraphics ||
      !this.glazeGraphics ||
      !this.vignetteSprite ||
      !this.cloudShadowSprite
    ) {
      return;
    }

    const vw = Math.max(
      1,
      Math.round(options.viewportWidth ?? (window.innerWidth || 1280))
    );
    const vh = Math.max(
      1,
      Math.round(options.viewportHeight ?? (window.innerHeight || 720))
    );
    this.resize(vw, vh);
    this.currentHudExclusionRects = options.hudExclusionRects ?? [];

    const activeLightingPreset = options.lightingPreset ?? DEFAULT_LIGHTING_PRESET;
    const lighting = activeLightingPreset.lightingMode ?? session.zoneLighting ?? "dungeon";
    const palette = LIGHTING_PALETTES[lighting];
    const { grid } = session.combat;
    const w = grid.width;
    const h = grid.height;
    const { timeSeconds } = options;

    const baseCamera = clampCameraToBounds(
      options.camera,
      getZoneWorldBounds(w, h)
    );
    const shake = options.combatAnim?.cameraShake;
    const rawCamera =
      shake && (shake.offsetX !== 0 || shake.offsetY !== 0)
        ? applyCameraShakeOffset(baseCamera, shake.offsetX, shake.offsetY)
        : baseCamera;
    const { ox: camOriginX, oy: camOriginY, snappedCamera: camera } =
      roundCameraScreenOrigin(rawCamera, vw, vh);
    const zoom = camera.zoom;
    const hw = HALF_TILE_W * zoom;
    const hh = HALF_TILE_H * zoom;

    const preparedLighting = this.lightingSystem.prepareFrame(
      session,
      options,
      activeLightingPreset
    );
    const corruptionTier = getAshCorruptionTier(session.factions.corruption);
    const effectsProfile = resolveEffectsProfile({
      quality: options.effectsQuality ?? "high",
      corruptionTier,
      ambientStyle: activeLightingPreset.ambientParticles,
      heatShimmer: activeLightingPreset.heatShimmer,
      isWebGL: this.backendName === "webgl",
      lightingMode: lighting,
    });
    this.currentUseAdditiveVfx = effectsProfile.useAdditiveVfx;
    this.entityTelegraphGraphics.blendMode = effectsProfile.useAdditiveVfx
      ? "add"
      : "normal";
    this.vfxAdditiveGraphics.blendMode = effectsProfile.useAdditiveVfx
      ? "add"
      : "normal";

    // --- 1. Ground Layer ---
    const backdropTex = this.atlas.getBackdropTexture(vw, vh, lighting);
    if (backdropTex) {
      this.backdropBg.visible = false;
      this.backdropSprite.visible = true;
      if (this.backdropSprite.texture !== backdropTex) {
        this.backdropSprite.texture = backdropTex;
      }
      this.backdropSprite.position.set(0, 0);
      this.backdropSprite.width = vw;
      this.backdropSprite.height = vh;
    } else {
      this.backdropSprite.visible = false;
      this.backdropBg.visible = true;
      const bgKey = `${vw}x${vh}:${palette.voidBgHex}`;
      if (this.lastBackdropKey !== bgKey) {
        this.backdropBg.clear();
        this.backdropBg.rect(0, 0, vw, vh).fill(palette.voidBgHex);
        this.lastBackdropKey = bgKey;
      }
    }

    const cache = this.atlas.getOrBuildZoneStatic(session, lighting);
    if (this.floorSprite.texture !== cache.floorTexture) {
      this.floorSprite.texture = cache.floorTexture;
    }
    this.floorSprite.visible = true;
    this.floorSprite.position.set(
      Math.round(cache.originX * zoom) + camOriginX,
      Math.round(cache.originY * zoom) + camOriginY
    );
    this.floorSprite.scale.set(zoom, zoom);

    if (this.lastPlayableBoundsGridRef !== grid || !this.cachedPlayableBounds) {
      this.cachedPlayableBounds = computePlayableTileBounds(grid, 0.2);
      this.lastPlayableBoundsGridRef = grid;
    }

    // Viewport frustum in world coordinates
    const visTL = screenToWorld(0, 0, camera, vw, vh);
    const visBR = screenToWorld(vw, vh, camera, vw, vh);
    const gTL = worldToGrid(visTL.wx, visTL.wy);
    const gTR = worldToGrid(visBR.wx, visTL.wy);
    const gBL = worldToGrid(visTL.wx, visBR.wy);
    const gBR = worldToGrid(visBR.wx, visBR.wy);
    const minGx = Math.max(0, Math.floor(Math.min(gTL.gx, gTR.gx, gBL.gx, gBR.gx)) - 3);
    const maxGx = Math.min(w - 1, Math.ceil(Math.max(gTL.gx, gTR.gx, gBL.gx, gBR.gx)) + 3);
    const minGy = Math.max(0, Math.floor(Math.min(gTL.gy, gTR.gy, gBL.gy, gBR.gy)) - 3);
    const maxGy = Math.min(h - 1, Math.ceil(Math.max(gTL.gy, gTR.gy, gBL.gy, gBR.gy)) + 5);

    const cullLeft = -hw * 2.5;
    const cullRight = vw + hw * 2.5;
    const cullTop = -hh * 4;
    const cullBottom = vh + Math.max(hh * 5, 160 * zoom);

    // Subtle animated water shimmer/displacement in groundLayer (skipped in Effects: Reduced)
    this.renderWaterShimmer(
      this.waterShimmerGraphics,
      session,
      cache,
      camOriginX,
      camOriginY,
      hw,
      hh,
      zoom,
      timeSeconds,
      lighting,
      effectsProfile.useWaterShimmer,
      cullLeft,
      cullRight,
      cullTop,
      cullBottom
    );

    // Cached world-space unified directional sun shadows for daylight zones (below fog so
    // unentered closed building interiors remain properly shadowed until doors open)
    this.syncDaylightSunShadows(
      this.sunShadowGraphics,
      session,
      cache,
      activeLightingPreset,
      camOriginX,
      camOriginY,
      zoom
    );

    // World-space cached Fog-of-War overlay (re-tessellated ONLY when fog changes)
    this.syncFogLayer(
      this.fogGraphics,
      session,
      camOriginX,
      camOriginY,
      zoom,
      lighting,
      palette.voidBgHex,
      palette.fogExploredFill,
      palette.fogExploredAlpha
    );

    // World-space cached Exit Floor pulse (re-tessellated ONLY when fog/zone changes)
    this.syncExitFloorLayer(
      this.exitFloorGraphics,
      session,
      camOriginX,
      camOriginY,
      zoom,
      timeSeconds
    );

    // Detected traps in groundLayer; tactical tile grid in tacticalFloorLayer below actors
    this.renderFloorOverlays(
      this.trapOverlayGraphics,
      this.floorOverlayGraphics,
      session,
      options,
      camera,
      camOriginX,
      camOriginY,
      vw,
      vh,
      hw,
      hh,
      zoom,
      cullLeft,
      cullRight,
      cullTop,
      cullBottom
    );

    // --- 2. Y-Sorted Entities Layer ---
    if (this.entityGroundDirty) {
      this.entityGroundGraphics.clear();
      this.entityGroundDirty = false;
    }
    if (this.entityTelegraphDirty) {
      this.entityTelegraphGraphics.clear();
      this.entityTelegraphDirty = false;
    }
    if (this.entityHudDirty) {
      this.entityHudGraphics.clear();
      this.entityHudDirty = false;
    }
    this.entitySpritePool.beginFrame();
    this.entityGraphicsPool.beginFrame();
    this.actorReadabilitySpritePool.beginFrame();
    this.entityHudSpritePool.beginFrame();
    this.animatedEntities.beginFrame();
    this.activeEntityLabelKeys.clear();

    const effectiveDarkness =
      activeLightingPreset.darknessOpacity * effectsProfile.ambientDarknessScale;

    this.collectAndRenderEntities(
      session,
      options,
      cache,
      camera,
      camOriginX,
      camOriginY,
      vw,
      vh,
      hw,
      hh,
      zoom,
      minGx,
      maxGx,
      minGy,
      maxGy,
      cullLeft,
      cullRight,
      cullTop,
      cullBottom,
      activeLightingPreset,
      preparedLighting.lights,
      preparedLighting.occluders,
      effectiveDarkness
    );

    this.entitySpritePool.endFrame();
    this.entityGraphicsPool.endFrame();
    this.actorReadabilitySpritePool.endFrame();
    this.entityHudSpritePool.endFrame();
    this.animatedEntities.endFrame();
    this.pruneEntityLabels();

    // --- 3. VFX Layer (Additive combat bloom + pooled ambient particles, embers & mist) ---
    this.effectsSystem.updateParticles(
      effectsProfile,
      timeSeconds,
      vw,
      vh,
      effectiveDarkness,
      this.cachedPlayableBounds
        ? {
            grid,
            bounds: this.cachedPlayableBounds,
            fog: session.fog,
            camera,
          }
        : undefined
    );
    this.effectsSystem.updateBrazierEmbers(
      this.fireEmitterPool as readonly ScreenFireEmitter[],
      this.fireEmitterCount,
      effectsProfile,
      timeSeconds,
      zoom
    );
    this.vfxSpritePool.beginFrame();
    if (this.vfxGraphicsDirty) {
      this.vfxGraphics.clear();
      this.vfxGraphicsDirty = false;
    }
    if (this.vfxAdditiveGraphicsDirty) {
      this.vfxAdditiveGraphics.clear();
      this.vfxAdditiveGraphicsDirty = false;
    }
    if (this.footstepDustDirty) {
      this.footstepDustGraphics.clear();
      this.footstepDustDirty = false;
    }
    this.renderVfxLayer(options, camera, vw, vh, hw, hh, zoom, effectsProfile);
    this.vfxSpritePool.endFrame();

    // --- 4. Lighting Layer (Offscreen GPU Multiplicative Lightmap + Vignette) ---
    const effectiveVignetteAlpha = palette.vignetteAlpha * effectsProfile.vignetteStrength;
    this.lightingSystem.update(
      this.app.renderer,
      session,
      options,
      activeLightingPreset,
      camera,
      vw,
      vh,
      this.atlas.getLightFalloffTexture(),
      {
        darknessScale: effectsProfile.ambientDarknessScale,
        allowHalos: effectsProfile.useLightHalos,
        preparedFrame: true,
      }
    );

    const lightmapActive = this.lightingSystem.isLightmapActive();
    if (lightmapActive || lighting === "daylight") {
      // Ambient tint is carried by the offscreen multiplicative lightmap (or bypassed in daylight)
      this.glazeGraphics.visible = false;
    } else if (lighting === "overcast") {
      // Evenly lit open-air cool ash-sky cast (~85% ambient brightness, zero cave shadows)
      const overcastColor = computeAmbientMultiplyColor(
        activeLightingPreset.ambientTint,
        effectiveDarkness
      );
      this.glazeGraphics.visible = true;
      this.glazeGraphics.blendMode = "multiply";
      const glazeKey = `overcast:${vw}x${vh}:${overcastColor}`;
      if (this.lastGlazeKey !== glazeKey) {
        this.glazeGraphics.clear();
        this.glazeGraphics.rect(0, 0, vw, vh).fill({ color: overcastColor, alpha: 1 });
        this.lastGlazeKey = glazeKey;
      }
    } else {
      this.glazeGraphics.visible = true;
      this.glazeGraphics.blendMode = "normal";
      const glazeKey = `${vw}x${vh}:${palette.atmosphereGlazeColor ?? "none"}:${palette.atmosphereGlazeAlpha}`;
      if (this.lastGlazeKey !== glazeKey) {
        this.glazeGraphics.clear();
        if (palette.atmosphereGlazeColor !== null && palette.atmosphereGlazeAlpha > 0) {
          this.glazeGraphics
            .rect(0, 0, vw, vh)
            .fill({ color: palette.atmosphereGlazeColor, alpha: palette.atmosphereGlazeAlpha });
        }
        this.lastGlazeKey = glazeKey;
      }
    }

    // Subtle slow-drifting procedural cloud shadow overlay in sunlit daylight zones
    // (cleanly bypassed on Effects: Reduced, Canvas fallback, or dungeon/twilight zones)
    const cloudOpacity = Math.max(
      0,
      Math.min(0.12, activeLightingPreset.cloudShadowOpacity ?? 0.065)
    );
    if (
      lighting === "daylight" &&
      effectsProfile.useCloudShadows &&
      cloudOpacity > 0.005
    ) {
      const cloudTex = this.atlas.getCloudShadowTexture();
      if (cloudTex !== Texture.EMPTY) {
        if (this.cloudShadowSprite.texture !== cloudTex) {
          this.cloudShadowSprite.texture = cloudTex;
        }
        this.cloudShadowSprite.visible = true;
        this.cloudShadowSprite.position.set(0, 0);
        this.cloudShadowSprite.width = vw;
        this.cloudShadowSprite.height = vh;
        this.cloudShadowSprite.tileScale.set(2.4 * zoom, 1.35 * zoom);
        this.cloudShadowSprite.tilePosition.set(
          camOriginX + timeSeconds * 11,
          camOriginY + timeSeconds * 5.5
        );
        this.cloudShadowSprite.alpha = cloudOpacity;
      } else {
        this.cloudShadowSprite.visible = false;
      }
    } else {
      this.cloudShadowSprite.visible = false;
    }

    if (effectiveVignetteAlpha > 0.01 && lighting !== "daylight") {
      const vigTex = this.atlas.getVignetteTexture(vw, vh);
      if (this.vignetteSprite.texture !== vigTex) {
        this.vignetteSprite.texture = vigTex;
      }
      this.vignetteSprite.visible = true;
      this.vignetteSprite.alpha = effectiveVignetteAlpha;
      this.vignetteSprite.position.set(0, 0);
      this.vignetteSprite.width = vw;
      this.vignetteSprite.height = vh;
    } else {
      this.vignetteSprite.visible = false;
    }

    // --- 5. World Overlay Layer (Floating Popups & NPC Speech Barks) ---
    this.renderWorldOverlayLayer(session, options, camera, vw, vh, zoom);

    // Single-pass GLSL ES 3.0 dark-fantasy color-grading filter unified with Corruption tier
    if (this.worldRoot) {
      this.effectsSystem.syncPostProcessing(
        this.worldRoot,
        this.app.screen,
        effectsProfile,
        corruptionTier,
        timeSeconds
      );
    }

    // Flush the PixiJS stage synchronously to the canvas
    this.app.renderer.render({ container: this.app.stage });
  }

  private renderWaterShimmer(
    g: Graphics,
    session: GameSessionState,
    cache: ZoneStaticData,
    ox: number,
    oy: number,
    hw: number,
    hh: number,
    zoom: number,
    timeSeconds: number,
    lighting: LightingMode,
    enabled: boolean,
    cullLeft: number,
    cullRight: number,
    cullTop: number,
    cullBottom: number
  ): void {
    if (!enabled || cache.waterTiles.length === 0) {
      if (this.waterShimmerDirty) {
        g.clear();
        this.waterShimmerDirty = false;
      }
      return;
    }

    g.clear();
    let drewAny = false;
    const isOutdoor = lighting === "daylight" || lighting === "overcast";
    const highlightColor = isOutdoor ? 0x6ba2b0 : 0x3b6c7a;
    const strokeW = Math.max(1, 1.3 * zoom);

    // Collect visible nearby fire sources (braziers, bonfires, forges) for subtle warm water glints
    const fireSources: { x: number; y: number; phase: number }[] = [];
    for (let i = 0; i < session.props.length; i++) {
      const prop = session.props[i];
      if (prop.type !== "brazier" && prop.type !== "bonfire") continue;
      if ((session.fog[prop.position.y]?.[prop.position.x] ?? 0) === 0) continue;
      fireSources.push({
        x: prop.position.x,
        y: prop.position.y,
        phase: prop.position.x * 1.7 + prop.position.y * 1.13,
      });
    }
    for (let i = 0; i < session.forges.length; i++) {
      const forge = session.forges[i];
      if ((session.fog[forge.y]?.[forge.x] ?? 0) === 0) continue;
      fireSources.push({
        x: forge.x,
        y: forge.y,
        phase: forge.x * 1.4 + forge.y * 0.9,
      });
    }

    for (let i = 0; i < cache.waterTiles.length; i++) {
      const tile = cache.waterTiles[i];
      const vis = session.fog[tile.y]?.[tile.x] ?? 0;
      if (vis === 0) continue;
      const sx = (tile.x - tile.y) * hw + ox;
      const sy = (tile.x + tile.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;

      const phase = tile.x * 1.43 + tile.y * 2.17;
      const driftA = Math.sin(timeSeconds * 1.9 + phase) * 5.5 * zoom;
      const driftB = Math.cos(timeSeconds * 1.45 + phase * 1.3) * 4.5 * zoom;
      const shimmerAlpha =
        (vis === 2 ? 0.18 : 0.08) *
        (0.65 + 0.35 * Math.sin(timeSeconds * 2.4 + phase * 0.9));

      const y1 = sy - hh * 0.22 + Math.sin(timeSeconds * 1.6 + phase) * 1.5 * zoom;
      const y2 = sy + hh * 0.24 + Math.cos(timeSeconds * 1.3 + phase) * 1.5 * zoom;
      const span1 = hw * 0.28;
      const span2 = hw * 0.22;

      g.moveTo(sx - span1 + driftA, y1)
        .lineTo(sx + span1 + driftA, y1)
        .moveTo(sx - span2 + driftB, y2)
        .lineTo(sx + span2 + driftB, y2)
        .stroke({ color: highlightColor, alpha: shimmerAlpha, width: strokeW });

      // Subtle flickering warm firelight glint on water near braziers/bonfires/forges
      if (fireSources.length > 0 && vis === 2) {
        let bestWarmth = 0;
        let glintPhase = phase;
        for (let f = 0; f < fireSources.length; f++) {
          const fs = fireSources[f];
          const dist = Math.hypot(tile.x - fs.x, tile.y - fs.y);
          if (dist < 5.5) {
            const warmth = 1 - dist / 5.5;
            if (warmth > bestWarmth) {
              bestWarmth = warmth;
              glintPhase = fs.phase;
            }
          }
        }
        if (bestWarmth > 0.05) {
          const fireWave =
            0.55 +
            0.3 * Math.sin(timeSeconds * 5.8 + glintPhase + phase) +
            0.15 * Math.sin(timeSeconds * 9.3 + phase * 1.7);
          const glintAlpha = Math.min(0.32, bestWarmth * 0.34 * fireWave);
          const glintY = sy + Math.sin(timeSeconds * 2.1 + phase) * 1.8 * zoom;
          const glintSpan = hw * (0.14 + bestWarmth * 0.14);
          const glintDrift = Math.sin(timeSeconds * 2.8 + phase) * 4 * zoom;
          g.moveTo(sx - glintSpan + glintDrift, glintY)
            .lineTo(sx + glintSpan + glintDrift, glintY)
            .stroke({ color: 0xffa652, alpha: glintAlpha, width: Math.max(1, 1.45 * zoom) });
        }
      }
      drewAny = true;
    }

    this.waterShimmerDirty = drewAny;
  }

  private syncDaylightSunShadows(
    g: Graphics,
    session: GameSessionState,
    cache: ZoneStaticData,
    preset: ZoneLightingPreset,
    ox: number,
    oy: number,
    zoom: number
  ): void {
    if (
      preset.lightingMode !== "daylight" &&
      preset.lightingMode !== "overcast"
    ) {
      g.visible = false;
      return;
    }

    const isOvercast = preset.lightingMode === "overcast";
    g.visible = true;
    g.position.set(ox, oy);
    g.scale.set(zoom, zoom);

    const sunVec = isOvercast
      ? computeOvercastShadowVector(preset.sunVector)
      : computeDaylightSunShadowVector(preset.sunVector);
    const key = `${session.zoneId}:${preset.lightingMode}:${sunVec.screenDx.toFixed(3)},${sunVec.screenDy.toFixed(3)}`;
    if (this.lastSunShadowFogRef === session.fog && this.lastSunShadowKey === key) {
      return;
    }
    this.lastSunShadowFogRef = session.fog;
    this.lastSunShadowKey = key;

    g.clear();
    const { grid } = session.combat;
    const w = grid.width;
    const h = grid.height;
    const hw = HALF_TILE_W;
    const hh = HALF_TILE_H;
    const dx = sunVec.screenDx;
    const dy = sunVec.screenDy;
    const lengthScale = isOvercast ? 0.65 : 1;
    // Perpendicular unit vector for shadow beam thickness
    const px = -dy;
    const py = dx;

    let drewVisible = false;
    let drewExplored = false;

    const emitProjectedQuad = (
      cx: number,
      cy: number,
      halfSpan: number,
      length: number
    ): void => {
      const scaledLen = length * lengthScale;
      const bx0 = cx + px * halfSpan;
      const by0 = cy + py * halfSpan * 0.52;
      const bx1 = cx - px * halfSpan;
      const by1 = cy - py * halfSpan * 0.52;
      const tx1 = bx1 + dx * scaledLen;
      const ty1 = by1 + dy * scaledLen;
      const tx0 = bx0 + dx * scaledLen;
      const ty0 = by0 + dy * scaledLen;
      g.poly([bx0, by0, bx1, by1, tx1, ty1, tx0, ty0]);
    };

    // Pass 1: Actively visible walls, buildings, pillars, and tall outdoor props
    for (let y = 0; y < h; y++) {
      const fogRow = session.fog[y];
      const tileRow = grid.tiles[y];
      for (let x = 0; x < w; x++) {
        if ((fogRow?.[x] ?? 0) !== 2) continue;
        if (tileRow[x] !== "wall") continue;
        const idx = y * w + x;
        const cx = (x - y) * hw;
        const cy = (x + y) * hh;
        const isPillar = cache.pillarMask[idx] === 1;
        const style = cache.wallStyleMask[idx];
        const length = isPillar ? 34 : style === 2 ? 42 : style === 1 ? 38 : 38;
        const halfSpan = isPillar ? 14 : 26;
        emitProjectedQuad(cx, cy + 2, halfSpan, length);
        drewVisible = true;
      }
    }
    for (let i = 0; i < session.props.length; i++) {
      const prop = session.props[i];
      if ((session.fog[prop.position.y]?.[prop.position.x] ?? 0) !== 2) continue;
      if (
        prop.type !== "ash_tree" &&
        prop.type !== "market_stall" &&
        prop.type !== "boulder" &&
        prop.type !== "supply_crates" &&
        prop.type !== "town_gate" &&
        prop.type !== "faction_banner_order" &&
        prop.type !== "faction_banner_frontier" &&
        prop.type !== "faction_banner_rebel"
      ) {
        continue;
      }
      const cx = (prop.position.x - prop.position.y) * hw;
      const cy = (prop.position.x + prop.position.y) * hh;
      if (prop.type === "ash_tree") {
        // Soft angled canopy shadow calibrated to the deterministic biome tree species
        const treeVariant = resolveOutdoorTreeVariant(
          session.zoneId,
          prop.position.x,
          prop.position.y
        );
        if (treeVariant === "oak_tree") {
          emitProjectedQuad(cx, cy + 4, 17, 38);
          g.ellipse(cx + dx * 34 * lengthScale, cy + 4 + dy * 34 * lengthScale, 30, 15);
        } else if (treeVariant === "pine_tree") {
          emitProjectedQuad(cx, cy + 4, 13, 42);
          g.ellipse(cx + dx * 34 * lengthScale, cy + 4 + dy * 34 * lengthScale, 21, 11);
        } else if (treeVariant === "cinder_snag") {
          emitProjectedQuad(cx, cy + 4, 11, 30);
          g.ellipse(cx + dx * 26 * lengthScale, cy + 4 + dy * 26 * lengthScale, 15, 8);
        } else {
          emitProjectedQuad(cx, cy + 4, 15, 36);
          g.ellipse(cx + dx * 32 * lengthScale, cy + 4 + dy * 32 * lengthScale, 26, 13);
        }
      } else if (prop.type === "market_stall" || prop.type === "town_gate") {
        emitProjectedQuad(cx, cy + 4, 24, 34);
      } else {
        emitProjectedQuad(cx, cy + 3, 18, 22);
      }
      drewVisible = true;
    }
    if (drewVisible) {
      g.fill({ color: 0x141c24, alpha: isOvercast ? 0.12 : 0.22 });
    }

    // Pass 2: Dimmed explored-tile sun shadows (keeps explored terrain cohesive)
    for (let y = 0; y < h; y++) {
      const fogRow = session.fog[y];
      const tileRow = grid.tiles[y];
      for (let x = 0; x < w; x++) {
        if ((fogRow?.[x] ?? 0) !== 1) continue;
        if (tileRow[x] !== "wall") continue;
        const idx = y * w + x;
        const cx = (x - y) * hw;
        const cy = (x + y) * hh;
        const isPillar = cache.pillarMask[idx] === 1;
        const style = cache.wallStyleMask[idx];
        const length = isPillar ? 34 : style === 2 ? 42 : style === 1 ? 38 : 38;
        const halfSpan = isPillar ? 14 : 26;
        emitProjectedQuad(cx, cy + 2, halfSpan, length);
        drewExplored = true;
      }
    }
    if (drewExplored) {
      g.fill({ color: 0x141c24, alpha: isOvercast ? 0.06 : 0.1 });
    }
  }

  private syncFogLayer(
    g: Graphics,
    session: GameSessionState,
    ox: number,
    oy: number,
    zoom: number,
    lighting: string,
    voidBgHex: number,
    fogExploredFill: number,
    fogExploredAlpha: number
  ): void {
    g.position.set(ox, oy);
    g.scale.set(zoom, zoom);

    if (this.lastFogRef === session.fog && this.lastFogLighting === lighting) {
      return;
    }
    this.lastFogRef = session.fog;
    this.lastFogLighting = lighting;

    g.clear();
    const { width, height } = session.combat.grid;
    const hw = HALF_TILE_W;
    const hh = HALF_TILE_H;

    let hasUnexplored = false;
    for (let y = 0; y < height; y++) {
      const fogRow = session.fog[y];
      for (let x = 0; x < width; x++) {
        if ((fogRow?.[x] ?? 0) !== 0) continue;
        drawDiamondPath(g, (x - y) * hw, (x + y) * hh, hw + 0.85, hh + 0.85);
        hasUnexplored = true;
      }
    }
    if (hasUnexplored) {
      g.fill(voidBgHex);
    }

    let hasExplored = false;
    for (let y = 0; y < height; y++) {
      const fogRow = session.fog[y];
      for (let x = 0; x < width; x++) {
        if ((fogRow?.[x] ?? 0) !== 1) continue;
        drawDiamondPath(g, (x - y) * hw, (x + y) * hh, hw + 0.5, hh + 0.5);
        hasExplored = true;
      }
    }
    if (hasExplored) {
      g.fill({ color: fogExploredFill, alpha: fogExploredAlpha });
    }
  }

  private syncExitFloorLayer(
    g: Graphics,
    session: GameSessionState,
    ox: number,
    oy: number,
    zoom: number,
    timeSeconds: number
  ): void {
    g.position.set(ox, oy);
    g.scale.set(zoom, zoom);
    g.alpha = 0.78 + Math.sin(timeSeconds * 3.5) * 0.22;

    if (
      this.lastExitFloorFogRef === session.fog &&
      this.lastExitFloorZoneId === session.zoneId
    ) {
      return;
    }
    this.lastExitFloorFogRef = session.fog;
    this.lastExitFloorZoneId = session.zoneId;

    g.clear();
    const hw = HALF_TILE_W;
    const hh = HALF_TILE_H;
    const namedExits = session.exits;
    const exitTileCoveredByNamed = namedExits.some(
      (ex) => ex.x === session.exitTile.x && ex.y === session.exitTile.y
    );
    const showLegacyExitTile =
      namedExits.length === 0 || (!session.isTown && !exitTileCoveredByNamed);

    let drewAny = false;
    for (let i = 0; i < namedExits.length; i++) {
      const ex = namedExits[i];
      if ((session.fog[ex.y]?.[ex.x] ?? 0) === 0) continue;
      drawDiamondPath(g, (ex.x - ex.y) * hw, (ex.x + ex.y) * hh, hw * 0.9, hh * 0.9);
      drewAny = true;
    }
    if (showLegacyExitTile) {
      const exitVis = session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0;
      if (exitVis > 0) {
        drawDiamondPath(
          g,
          (session.exitTile.x - session.exitTile.y) * hw,
          (session.exitTile.x + session.exitTile.y) * hh,
          hw * 0.9,
          hh * 0.9
        );
        drewAny = true;
      }
    }
    if (drewAny) {
      g.fill({ color: 0x58c47a, alpha: 0.3 }).stroke({ color: 0x8ce8a5, width: 2 });
    }
  }

  private renderFloorOverlays(
    trapG: Graphics,
    g: Graphics,
    session: GameSessionState,
    options: IsoRenderOptions,
    camera: CameraState,
    ox: number,
    oy: number,
    vw: number,
    vh: number,
    hw: number,
    hh: number,
    zoom: number,
    cullLeft: number,
    cullRight: number,
    cullTop: number,
    cullBottom: number
  ): void {
    const { timeSeconds } = options;
    const { grid } = session.combat;

    // Detected traps in groundLayer (lit in world space)
    const hasTraps = session.traps.some((tr) => tr.detected);
    if (!hasTraps) {
      if (this.trapOverlayDirty) {
        trapG.clear();
        this.trapOverlayDirty = false;
      }
    } else {
      trapG.clear();
      this.trapOverlayDirty = true;
      for (let i = 0; i < session.traps.length; i++) {
        const trap = session.traps[i];
        if (!trap.detected) continue;
        const vis = session.fog[trap.y]?.[trap.x] ?? 0;
        if (vis === 0) continue;
        const sx = (trap.x - trap.y) * hw + ox;
        const sy = (trap.x + trap.y) * hh + oy;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
        this.drawDetectedTrap(trapG, sx, sy, hw, hh, zoom, timeSeconds, trap, vis === 2);
      }
    }

    const hasHighlights =
      (options.summonValidTiles && options.summonValidTiles.length > 0) ||
      Boolean(options.previewSkill ?? options.armedSkill) ||
      options.reachableTiles.length > 0;
    const hasWalk = options.walkPath.length > 0;
    const hasHover =
      options.hoveredTile !== null &&
      (session.fog[options.hoveredTile.y]?.[options.hoveredTile.x] ?? 0) > 0;

    if (!hasHighlights && !hasWalk && !hasHover) {
      if (this.floorOverlayDirty) {
        g.clear();
        this.floorOverlayDirty = false;
      }
      return;
    }

    g.clear();
    this.floorOverlayDirty = true;

    // Tile highlights: summon placement OR move tiles OR skill range grid + AoE preview
    const summonTiles = options.summonValidTiles;
    const summonKeys = options.summonValidTileKeys;
    const armedSkill = options.armedSkill;
    const rangeSkill = options.previewSkill ?? armedSkill;

    if (summonTiles && summonTiles.length > 0) {
      let drewAny = false;
      for (let i = 0; i < summonTiles.length; i++) {
        const tile = summonTiles[i];
        if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
        const sx = (tile.x - tile.y) * hw + ox;
        const sy = (tile.x + tile.y) * hh + oy;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
        drawDiamondPath(g, sx, sy, hw * 0.9, hh * 0.9);
        drewAny = true;
      }
      if (drewAny) {
        g.fill({ color: 0xf5b841, alpha: 0.24 }).stroke({
          color: 0xffd666,
          alpha: 0.85,
          width: 1.6,
        });
      }
      if (
        options.hoveredTile &&
        summonKeys?.has(`${options.hoveredTile.x},${options.hoveredTile.y}`)
      ) {
        const { sx, sy } = gridToScreen(
          options.hoveredTile.x,
          options.hoveredTile.y,
          camera,
          vw,
          vh
        );
        const pulse = 0.42 + Math.sin(timeSeconds * 7) * 0.08;
        drawDiamondPath(g, sx, sy, hw * 0.93, hh * 0.93);
        g.fill({ color: 0xffd45c, alpha: pulse }).stroke({ color: 0xfff0b3, width: 2.6 });
      }
    } else if (!rangeSkill) {
      if (options.reachableTiles.length > 0) {
        let drewAny = false;
        for (let i = 0; i < options.reachableTiles.length; i++) {
          const tile = options.reachableTiles[i];
          if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
          const sx = (tile.x - tile.y) * hw + ox;
          const sy = (tile.x + tile.y) * hh + oy;
          if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
          drawDiamondPath(g, sx, sy, hw * 0.9, hh * 0.9);
          drewAny = true;
        }
        if (drewAny) {
          g.fill({ color: 0x3bbab2, alpha: 0.26 }).stroke({
            color: 0x60e0d7,
            alpha: 0.8,
            width: 1.5,
          });
        }
      }
    } else {
      const isSupport = rangeSkill.targetType === "ally";
      const isAoe = rangeSkill.targetType === "tile_aoe";
      const rangeTiles = options.skillRangeTiles;

      if (rangeTiles && rangeTiles.length > 0) {
        // Pass 1: Clear-LoS non-target tiles
        let drewPass1 = false;
        for (let i = 0; i < rangeTiles.length; i++) {
          const tile = rangeTiles[i];
          if (!tile.hasLineOfSight) continue;
          const vis = session.fog[tile.y]?.[tile.x] ?? 0;
          if (vis === 0) continue;
          const showAsTarget = tile.isValidTarget && (isSupport || vis === 2);
          if (showAsTarget) continue;
          const sx = (tile.x - tile.y) * hw + ox;
          const sy = (tile.x + tile.y) * hh + oy;
          if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
          drawDiamondPath(g, sx, sy, hw * 0.9, hh * 0.9);
          drewPass1 = true;
        }
        if (drewPass1) {
          g.fill({ color: isSupport ? 0x30c676 : 0xdc3838, alpha: 0.22 }).stroke({
            color: isSupport ? 0x5eec9e : 0xf86060,
            alpha: isSupport ? 0.74 : 0.72,
            width: 1.4,
          });
        }

        // Pass 2: Blocked-LoS tiles (muted fill + dashed outline)
        let drewPass2 = false;
        for (let i = 0; i < rangeTiles.length; i++) {
          const tile = rangeTiles[i];
          if (tile.hasLineOfSight) continue;
          if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
          const sx = (tile.x - tile.y) * hw + ox;
          const sy = (tile.x + tile.y) * hh + oy;
          if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
          drawDiamondPath(g, sx, sy, hw * 0.88, hh * 0.88);
          drewPass2 = true;
        }
        if (drewPass2) {
          g.fill({ color: isSupport ? 0x164a30 : 0x5c181c, alpha: isSupport ? 0.24 : 0.26 });
          const dashLen = Math.max(3, 5 * zoom);
          const gapLen = Math.max(2, 4 * zoom);
          for (let i = 0; i < rangeTiles.length; i++) {
            const tile = rangeTiles[i];
            if (tile.hasLineOfSight) continue;
            if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
            const sx = (tile.x - tile.y) * hw + ox;
            const sy = (tile.x + tile.y) * hh + oy;
            if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
            drawDashedDiamond(g, sx, sy, hw * 0.88, hh * 0.88, dashLen, gapLen);
          }
          g.stroke({
            color: isSupport ? 0x4a946c : 0x9c4448,
            alpha: isSupport ? 0.45 : 0.48,
            width: 1.1,
          });
        }

        // Pass 3: Bright valid target tiles
        let drewPass3 = false;
        for (let i = 0; i < rangeTiles.length; i++) {
          const tile = rangeTiles[i];
          if (!tile.hasLineOfSight || !tile.isValidTarget) continue;
          const vis = session.fog[tile.y]?.[tile.x] ?? 0;
          if (vis === 0 || (!isSupport && vis !== 2)) continue;
          const sx = (tile.x - tile.y) * hw + ox;
          const sy = (tile.x + tile.y) * hh + oy;
          if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
          drawDiamondPath(g, sx, sy, hw * 0.91, hh * 0.91);
          drewPass3 = true;
        }
        if (drewPass3) {
          g.fill({ color: isSupport ? 0x54ec92 : 0xff5656, alpha: isSupport ? 0.36 : 0.4 }).stroke({
            color: isSupport ? 0xc4ffd6 : 0xffc08c,
            alpha: 0.96,
            width: 2.2,
          });
        }
      } else {
        let drewFallback = false;
        if (options.skillTargetTiles) {
          for (let i = 0; i < options.skillTargetTiles.length; i++) {
            const tile = options.skillTargetTiles[i];
            if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
            const sx = (tile.x - tile.y) * hw + ox;
            const sy = (tile.x + tile.y) * hh + oy;
            if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
            drawDiamondPath(g, sx, sy, hw * 0.9, hh * 0.9);
            drewFallback = true;
          }
        } else {
          for (const key of options.skillTargetTileKeys) {
            const comma = key.indexOf(",");
            const tx = Number(key.slice(0, comma));
            const ty = Number(key.slice(comma + 1));
            if ((session.fog[ty]?.[tx] ?? 0) === 0) continue;
            const sx = (tx - ty) * hw + ox;
            const sy = (tx + ty) * hh + oy;
            if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
            drawDiamondPath(g, sx, sy, hw * 0.9, hh * 0.9);
            drewFallback = true;
          }
        }
        if (drewFallback) {
          g.fill({ color: isSupport ? 0x30c676 : 0xdc3838, alpha: 0.22 }).stroke({
            color: isSupport ? 0x5eec9e : 0xf86060,
            alpha: isSupport ? 0.74 : 0.72,
            width: 1.4,
          });
        }
      }

      // AoE preview cluster
      if (
        isAoe &&
        armedSkill &&
        !options.previewSkill &&
        options.hoveredTile &&
        options.skillTargetTileKeys.has(`${options.hoveredTile.x},${options.hoveredTile.y}`)
      ) {
        const r = armedSkill.aoeRadius;
        const pulse = 0.32 + Math.sin(timeSeconds * 7) * 0.1;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > r) continue;
            const ax = options.hoveredTile.x + dx;
            const ay = options.hoveredTile.y + dy;
            if (!isInBounds(grid, { x: ax, y: ay })) continue;
            const { sx, sy } = gridToScreen(ax, ay, camera, vw, vh);
            drawDiamondPath(g, sx, sy, hw * 0.92, hh * 0.92);
            g.fill({ color: 0xcc80ff, alpha: pulse }).stroke({
              color: dx === 0 && dy === 0 ? 0xffe09a : 0xe1b2ff,
              width: dx === 0 && dy === 0 ? 2.4 : 1.8,
            });
          }
        }
      }
    }

    // Exploration walk path dots
    if (options.walkPath.length > 0) {
      const dotR = Math.max(2, 3 * zoom);
      for (let i = 0; i < options.walkPath.length; i++) {
        const step = options.walkPath[i];
        const sx = (step.x - step.y) * hw + ox;
        const sy = (step.x + step.y) * hh + oy;
        g.circle(sx, sy, dotR);
      }
      g.fill({ color: 0xebc876, alpha: 0.55 });
    }

    // Hovered tile highlight
    if (
      options.hoveredTile &&
      (session.fog[options.hoveredTile.y]?.[options.hoveredTile.x] ?? 0) > 0
    ) {
      const sx = (options.hoveredTile.x - options.hoveredTile.y) * hw + ox;
      const sy = (options.hoveredTile.x + options.hoveredTile.y) * hh + oy;
      drawDiamondPath(g, sx, sy, hw * 0.94, hh * 0.94);
      g.stroke({ color: 0xf5dea6, alpha: 0.85, width: 2 });
    }
  }

  private drawDetectedTrap(
    g: Graphics,
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    zoom: number,
    time: number,
    trap: ZoneTrap,
    visible: boolean
  ): void {
    const dim = visible ? 1 : 0.5;
    if (!trap.armed) {
      drawDiamondPath(g, cx, cy, hw * 0.52, hh * 0.52);
      g.fill({ color: 0x383432, alpha: 0.55 * dim }).stroke({
        color: 0x827a72,
        alpha: 0.55 * dim,
        width: Math.max(1, 1.3 * zoom),
      });
      return;
    }

    const palette =
      trap.effect === "poison"
        ? { glow: 0x74e85a, stroke: 0x8ef274, core: 0xd2ffba }
        : trap.effect === "snare"
          ? { glow: 0xf0c15a, stroke: 0xf5c85c, core: 0xfff0b8 }
          : trap.effect === "blast"
            ? { glow: 0xc476ff, stroke: 0xd99cff, core: 0xf3dcff }
            : { glow: 0xff7030, stroke: 0xff8c42, core: 0xffe2a8 };

    const pulse = (0.24 + Math.sin(time * 5.2 + trap.x * 1.3 + trap.y) * 0.12) * dim;
    drawDiamondPath(g, cx, cy, hw * 0.78, hh * 0.78);
    g.fill({ color: palette.glow, alpha: pulse }).stroke({
      color: palette.stroke,
      alpha: dim,
      width: Math.max(1.2, 1.8 * zoom),
    });

    drawDiamondPath(g, cx, cy, hw * 0.44, hh * 0.44);
    g.fill({ color: 0x1c1616, alpha: 0.85 * dim }).stroke({
      color: palette.core,
      alpha: dim,
      width: Math.max(1, 1.4 * zoom),
    });

    const pr = 6.5 * zoom;
    g.moveTo(cx - pr, cy - pr * 0.5)
      .lineTo(cx + pr, cy + pr * 0.5)
      .moveTo(cx + pr, cy - pr * 0.5)
      .lineTo(cx - pr, cy + pr * 0.5)
      .stroke({ color: palette.stroke, alpha: dim, width: Math.max(1.2, 1.6 * zoom) });
  }

  private emitContactShadow(
    cx: number,
    cy: number,
    radiusX: number,
    zoom: number,
    alpha: number,
    zIndex: number,
    offsetY = 2,
    shadowVec?: DirectionalShadowVector | null
  ): void {
    const tex = this.atlas.getDropShadowTexture();
    const clampedAlpha = Math.max(0, Math.min(1, alpha));

    if (shadowVec && shadowVec.hasDirectionalLight && shadowVec.offsetPx > 0.25) {
      // 1. Soft directional cast shadow projected away from the light source / sun
      const castShadow = this.entitySpritePool!.acquire(tex, zIndex);
      castShadow.anchor.set(0.5, 0.5);
      const shiftX = shadowVec.screenDx * shadowVec.offsetPx * zoom;
      const shiftY = shadowVec.screenDy * shadowVec.offsetPx * zoom;
      castShadow.position.set(
        Math.round(cx + shiftX),
        Math.round(cy + offsetY * zoom + shiftY)
      );
      const castW = Math.max(8, Math.round(radiusX * 2 * shadowVec.stretch));
      const castH = Math.max(4, Math.round(radiusX * 2 * ISO_SELECTION_RING_SCALE_Y * 0.92));
      castShadow.width = castW;
      castShadow.height = castH;
      castShadow.rotation = Math.atan2(shadowVec.screenDy, shadowVec.screenDx);
      castShadow.alpha = Math.min(0.82, clampedAlpha * 0.72 * shadowVec.alphaScale);

      // 2. Tighter grounded contact shadow directly under the feet
      const baseShadow = this.entitySpritePool!.acquire(tex, zIndex);
      baseShadow.anchor.set(0.5, 0.5);
      baseShadow.position.set(Math.round(cx), Math.round(cy + offsetY * zoom));
      const baseW = Math.max(6, Math.round(radiusX * 1.72));
      const baseH = Math.max(3, Math.round(baseW * ISO_SELECTION_RING_SCALE_Y));
      baseShadow.width = baseW;
      baseShadow.height = baseH;
      baseShadow.alpha = clampedAlpha * 0.68;
      return;
    }

    const shadow = this.entitySpritePool!.acquire(tex, zIndex);
    shadow.anchor.set(0.5, 0.5);
    shadow.position.set(Math.round(cx), Math.round(cy + offsetY * zoom));
    const diameterX = Math.max(6, Math.round(radiusX * 2));
    const diameterY = Math.max(3, Math.round(diameterX * ISO_SELECTION_RING_SCALE_Y));
    shadow.width = diameterX;
    shadow.height = diameterY;
    shadow.alpha = clampedAlpha;
  }

  private collectAndRenderEntities(
    session: GameSessionState,
    options: IsoRenderOptions,
    cache: ZoneStaticData,
    camera: CameraState,
    ox: number,
    oy: number,
    vw: number,
    vh: number,
    hw: number,
    hh: number,
    zoom: number,
    minGx: number,
    maxGx: number,
    minGy: number,
    maxGy: number,
    cullLeft: number,
    cullRight: number,
    cullTop: number,
    cullBottom: number,
    lightingPreset: ZoneLightingPreset,
    activeLights: readonly DynamicLightSource[],
    activeOccluders: readonly OccluderSegment[],
    effectiveDarkness: number
  ): void {
    const { grid } = session.combat;
    const w = grid.width;
    const h = grid.height;
    const { timeSeconds } = options;
    const lighting = lightingPreset.lightingMode ?? session.zoneLighting ?? "dungeon";
    const armedSkill = options.armedSkill;
    const rangeSkill = options.previewSkill ?? armedSkill;
    const combatAnim = options.combatAnim;

    this.drawableCount = 0;
    this.visibleActorCount = 0;
    this.fireEmitterCount = 0;

    let attackableSet: ReadonlySet<string>;
    if (options.attackableSet) {
      attackableSet = options.attackableSet;
    } else {
      this.cachedAttackableSet.clear();
      for (let i = 0; i < options.attackableIds.length; i++) {
        this.cachedAttackableSet.add(options.attackableIds[i]);
      }
      attackableSet = this.cachedAttackableSet;
    }

    // Walls
    for (let y = minGy; y <= maxGy; y++) {
      const fogRow = session.fog[y];
      const tileRow = grid.tiles[y];
      for (let x = minGx; x <= maxGx; x++) {
        if (tileRow[x] !== "wall") continue;
        const vis = fogRow?.[x] ?? 0;
        if (vis === 0) continue;
        const sx = (x - y) * hw + ox;
        const sy = (x + y) * hh + oy;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
        const idx = y * w + x;
        this.pushDrawable(
          DrawableKind.Wall,
          x + y + 0.01,
          sx,
          sy,
          vis,
          cache.pillarMask[idx],
          cache.wallStyleMask[idx],
          cache.wallSpecs[idx],
          cache.wallSpecKeys[idx],
          null,
          null,
          x,
          y
        );
      }
    }

    // Props
    for (let i = 0; i < session.props.length; i++) {
      const prop = session.props[i];
      if (
        prop.type === "pillar" ||
        prop.type === "doorway" ||
        prop.type === "ruined_wall" ||
        prop.type === "timber_wall"
      ) {
        continue;
      }
      const vis = session.fog[prop.position.y]?.[prop.position.x] ?? 0;
      if (vis === 0) continue;
      const sx = (prop.position.x - prop.position.y) * hw + ox;
      const sy = (prop.position.x + prop.position.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;

      if (prop.type === "brazier") {
        this.pushDrawable(
          DrawableKind.Brazier,
          prop.position.x + prop.position.y + 0.25,
          sx,
          sy,
          vis,
          0,
          prop.position.x * 1.7 + prop.position.y,
          null,
          null,
          null,
          null,
          prop.position.x,
          prop.position.y
        );
      } else if (prop.type === "vial_pedestal") {
        const drained =
          prop.flagId !== undefined && session.factions.flags[prop.flagId] === true;
        this.pushDrawable(
          DrawableKind.Vial,
          prop.position.x + prop.position.y + 0.3,
          sx,
          sy,
          vis,
          drained ? 1 : 0,
          0,
          null,
          null,
          null,
          null
        );
      } else if (prop.type === "chest") {
        const opened = session.factions.flags[getChestFlagId(prop)] === true;
        this.pushDrawable(
          DrawableKind.Chest,
          prop.position.x + prop.position.y + 0.28,
          sx,
          sy,
          vis,
          opened ? 1 : 0,
          prop.isOwned ? 1 : 0,
          null,
          null,
          null,
          null
        );
      } else if (prop.type === "ash_tree") {
        this.pushDrawable(
          DrawableKind.AshTree,
          prop.position.x + prop.position.y + 0.34,
          sx,
          sy,
          vis,
          0,
          prop.position.x * 1.3 + prop.position.y * 0.9,
          null,
          null,
          null,
          null,
          prop.position.x,
          prop.position.y
        );
      } else if (prop.type === "boulder") {
        this.pushDrawable(
          DrawableKind.Boulder,
          prop.position.x + prop.position.y + 0.27,
          sx,
          sy,
          vis,
          0,
          0,
          null,
          null,
          null,
          null
        );
      } else if (prop.type === "market_stall") {
        this.pushDrawable(
          DrawableKind.MarketStall,
          prop.position.x + prop.position.y + 0.32,
          sx,
          sy,
          vis,
          0,
          0,
          null,
          null,
          null,
          null
        );
      } else if (prop.type === "bonfire") {
        this.pushDrawable(
          DrawableKind.Bonfire,
          prop.position.x + prop.position.y + 0.26,
          sx,
          sy,
          vis,
          0,
          prop.position.x * 1.7 + prop.position.y,
          null,
          null,
          null,
          null,
          prop.position.x,
          prop.position.y
        );
      } else if (prop.type === "supply_crates") {
        this.pushDrawable(
          DrawableKind.SupplyCrates,
          prop.position.x + prop.position.y + 0.28,
          sx,
          sy,
          vis,
          0,
          0,
          null,
          null,
          null,
          null
        );
      } else if (prop.type === "town_gate") {
        const gx = prop.position.x;
        const gy = prop.position.y;
        const flip = shouldFlipExitArchway({
          n: gy > 0 && cache.wallMask[(gy - 1) * w + gx] === 1,
          s: gy + 1 < h && cache.wallMask[(gy + 1) * w + gx] === 1,
          w: gx > 0 && cache.wallMask[gy * w + (gx - 1)] === 1,
          e: gx + 1 < w && cache.wallMask[gy * w + (gx + 1)] === 1,
        });
        this.pushDrawable(
          DrawableKind.TownGate,
          gx + gy + 0.2,
          sx,
          sy,
          vis,
          flip ? 1 : 0,
          0,
          null,
          null,
          null,
          null
        );
      } else if (
        prop.type === "faction_banner_order" ||
        prop.type === "faction_banner_frontier" ||
        prop.type === "faction_banner_rebel"
      ) {
        this.pushDrawable(
          DrawableKind.FactionBanner,
          prop.position.x + prop.position.y + 0.29,
          sx,
          sy,
          vis,
          0,
          0,
          null,
          FACTION_BANNER_PROP_KEYS[prop.type],
          null,
          null
        );
      }
    }

    // Ash Relics
    if (options.relics && options.relics.length > 0) {
      for (let i = 0; i < options.relics.length; i++) {
        const relic = options.relics[i];
        if (relic.zoneId !== session.zoneId) continue;
        const vis = session.fog[relic.position.y]?.[relic.position.x] ?? 0;
        if (vis === 0) continue;
        const sx = (relic.position.x - relic.position.y) * hw + ox;
        const sy = (relic.position.x + relic.position.y) * hh + oy;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
        const status: RelicResolutionStatus = getRelicResolution(session, relic.id);
        const statusCode = status === "absorbed" ? 1 : status === "sealed" ? 2 : 0;
        const spriteCode = relic.propSprite === "brazier" ? 1 : 0;
        this.pushDrawable(
          DrawableKind.AshRelic,
          relic.position.x + relic.position.y + 0.31,
          sx,
          sy,
          vis,
          statusCode,
          spriteCode,
          null,
          null,
          null,
          null,
          relic.position.x,
          relic.position.y
        );
      }
    }

    // Doors
    for (let i = 0; i < session.doors.length; i++) {
      const door = session.doors[i];
      const vis = session.fog[door.y]?.[door.x] ?? 0;
      if (vis === 0) continue;
      const sx = (door.x - door.y) * hw + ox;
      const sy = (door.x + door.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
      const wallN = door.y > 0 && cache.wallMask[(door.y - 1) * w + door.x] === 1;
      const wallS = door.y + 1 < h && cache.wallMask[(door.y + 1) * w + door.x] === 1;
      const wallW = door.x > 0 && cache.wallMask[door.y * w + (door.x - 1)] === 1;
      const wallE = door.x + 1 < w && cache.wallMask[door.y * w + (door.x + 1)] === 1;
      const spanAlongY = (wallN || wallS) && !(wallW || wallE) ? 1 : 0;
      const timberN = door.y > 0 && cache.wallStyleMask[(door.y - 1) * w + door.x] === 2;
      const timberS = door.y + 1 < h && cache.wallStyleMask[(door.y + 1) * w + door.x] === 2;
      const timberW = door.x > 0 && cache.wallStyleMask[door.y * w + (door.x - 1)] === 2;
      const timberE = door.x + 1 < w && cache.wallStyleMask[door.y * w + (door.x + 1)] === 2;
      const isTimberDoor =
        !door.linkedLeverId &&
        (timberN || timberS || timberW || timberE || Boolean(session.isTown))
          ? 1
          : 0;
      this.pushDrawable(
        DrawableKind.Door,
        door.x + door.y + (door.isOpen ? 0.08 : 0.26),
        sx,
        sy,
        vis,
        spanAlongY,
        isTimberDoor,
        null,
        null,
        null,
        null,
        door.x,
        door.y,
        null,
        door
      );
    }

    // Levers
    for (let i = 0; i < session.levers.length; i++) {
      const lever = session.levers[i];
      const vis = session.fog[lever.y]?.[lever.x] ?? 0;
      if (vis === 0) continue;
      const sx = (lever.x - lever.y) * hw + ox;
      const sy = (lever.x + lever.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
      this.pushDrawable(
        DrawableKind.Lever,
        lever.x + lever.y + 0.24,
        sx,
        sy,
        vis,
        0,
        0,
        null,
        null,
        null,
        null,
        lever.x,
        lever.y,
        null,
        null,
        lever
      );
    }

    // Forges
    for (let i = 0; i < session.forges.length; i++) {
      const forge = session.forges[i];
      const vis = session.fog[forge.y]?.[forge.x] ?? 0;
      if (vis === 0) continue;
      const sx = (forge.x - forge.y) * hw + ox;
      const sy = (forge.x + forge.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
      this.pushDrawable(
        DrawableKind.Forge,
        forge.x + forge.y + 0.29,
        sx,
        sy,
        vis,
        0,
        0,
        null,
        null,
        null,
        null,
        forge.x,
        forge.y,
        null,
        null,
        null,
        forge
      );
    }

    // Exits
    const namedExits = session.exits;
    const exitTileCoveredByNamed = namedExits.some(
      (ex) => ex.x === session.exitTile.x && ex.y === session.exitTile.y
    );
    const showLegacyExitTile =
      namedExits.length === 0 || (!session.isTown && !exitTileCoveredByNamed);

    if (namedExits.length > 0) {
      for (let i = 0; i < namedExits.length; i++) {
        const ex = namedExits[i];
        const vis = session.fog[ex.y]?.[ex.x] ?? 0;
        if (vis === 0) continue;
        const exSx = (ex.x - ex.y) * hw + ox;
        const exSy = (ex.x + ex.y) * hh + oy;
        if (exSx < cullLeft || exSx > cullRight || exSy < cullTop || exSy > cullBottom) {
          continue;
        }
        const flip = shouldFlipExitArchway({
          n: ex.y > 0 && cache.wallMask[(ex.y - 1) * w + ex.x] === 1,
          s: ex.y + 1 < h && cache.wallMask[(ex.y + 1) * w + ex.x] === 1,
          w: ex.x > 0 && cache.wallMask[ex.y * w + (ex.x - 1)] === 1,
          e: ex.x + 1 < w && cache.wallMask[ex.y * w + (ex.x + 1)] === 1,
        });
        this.pushDrawable(
          DrawableKind.ExitArch,
          ex.x + ex.y + 0.2,
          exSx,
          exSy,
          vis,
          flip ? 1 : 0,
          0,
          null,
          null,
          null,
          null,
          ex.x,
          ex.y,
          null,
          null,
          null,
          null,
          ex
        );
      }
    }
    if (showLegacyExitTile) {
      const exitVis = session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0;
      const exitSx = (session.exitTile.x - session.exitTile.y) * hw + ox;
      const exitSy = (session.exitTile.x + session.exitTile.y) * hh + oy;
      if (
        exitVis > 0 &&
        exitSx >= cullLeft &&
        exitSx <= cullRight &&
        exitSy >= cullTop &&
        exitSy <= cullBottom
      ) {
        this.pushDrawable(
          DrawableKind.ExitArch,
          session.exitTile.x + session.exitTile.y + 0.2,
          exitSx,
          exitSy,
          exitVis,
          cache.exitFlipX ? 1 : 0,
          0,
          null,
          null,
          null,
          null,
          session.exitTile.x,
          session.exitTile.y
        );
      }
    }

    // NPCs
    for (let i = 0; i < session.npcs.length; i++) {
      const npc = session.npcs[i];
      const vis = session.fog[npc.position.y]?.[npc.position.x] ?? 0;
      if (vis === 0) continue;
      const renderPos = options.npcRenderPos?.get(npc.id) ?? npc.position;
      this.pushVisibleActor(npc.position.x, npc.position.y);
      const sx = (renderPos.x - renderPos.y) * hw + ox;
      const sy = (renderPos.x + renderPos.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
      this.pushDrawable(
        DrawableKind.Npc,
        renderPos.x + renderPos.y + 0.4,
        sx,
        sy,
        vis,
        0,
        0,
        null,
        null,
        null,
        npc,
        renderPos.x,
        renderPos.y
      );
    }

    // Death fades
    const hoverAoeActive =
      armedSkill !== null &&
      !options.previewSkill &&
      armedSkill.targetType === "tile_aoe" &&
      options.hoveredTile !== null &&
      options.skillTargetTileKeys.has(`${options.hoveredTile.x},${options.hoveredTile.y}`);

    this.activeDeathFadeIds.clear();
    if (combatAnim && combatAnim.deathFades.length > 0) {
      for (let i = 0; i < combatAnim.deathFades.length; i++) {
        const df = combatAnim.deathFades[i];
        this.activeDeathFadeIds.add(df.unitId);
        const vis = session.fog[Math.round(df.gy)]?.[Math.round(df.gx)] ?? 2;
        if (vis === 0) continue;
        const sx = (df.gx - df.gy) * hw + ox;
        const sy = (df.gx + df.gy) * hh + oy;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;
        this.pushDrawable(
          DrawableKind.DeathFade,
          df.gx + df.gy + 0.42,
          sx,
          sy,
          vis,
          0,
          0,
          null,
          null,
          null,
          null,
          df.gx,
          df.gy,
          df
        );
      }
    }

    // Combat units & corpses
    for (let i = 0; i < session.combat.units.length; i++) {
      const unit = session.combat.units[i];
      const renderPos = options.unitRenderPos.get(unit.id) ?? unit.position;
      const tileVis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
      const displayedHp = combatAnim?.pendingHpByUnitId.get(unit.id) ?? unit.hp;
      if (unit.faction === "enemy" && displayedHp > 0 && tileVis !== 2) continue;
      if (tileVis === 0) continue;

      if (displayedHp > 0) {
        this.pushVisibleActor(renderPos.x, renderPos.y);
      }

      const sx = (renderPos.x - renderPos.y) * hw + ox;
      const sy = (renderPos.x + renderPos.y) * hh + oy;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) continue;

      if (displayedHp <= 0) {
        if (this.activeDeathFadeIds.has(unit.id)) continue;
        this.pushDrawable(
          DrawableKind.Corpse,
          renderPos.x + renderPos.y + 0.05,
          sx,
          sy,
          tileVis,
          0,
          0,
          null,
          null,
          unit,
          null
        );
        continue;
      }

      const isSelected = unit.id === session.selectedUnitId;
      const isSkillTarget = rangeSkill !== null && options.skillTargetUnitIds.has(unit.id);
      const inAoePreview =
        hoverAoeActive &&
        unit.faction === "enemy" &&
        manhattanDistance(unit.position, options.hoveredTile!) <= armedSkill!.aoeRadius;
      const isAttackable =
        rangeSkill === null
          ? attackableSet.has(unit.id)
          : rangeSkill.targetType !== "ally" && (isSkillTarget || inAoePreview);
      const isHealable =
        rangeSkill !== null && rangeSkill.targetType === "ally" && isSkillTarget;
      const actionAnim = options.actionAnimByUnitId?.get(unit.id);
      const animOverride = combatAnim?.actorOverrides.get(unit.id);
      const isActing =
        (actionAnim !== undefined &&
          options.nowMs >= actionAnim.startedAt &&
          options.nowMs - actionAnim.startedAt <= actionAnim.durationMs) ||
        animOverride?.pose === "attack" ||
        animOverride?.pose === "cast";

      const bits =
        (isAttackable ? 1 : 0) |
        (isHealable ? 2 : 0) |
        (inAoePreview ? 4 : 0) |
        (isActing ? 8 : 0);

      this.pushDrawable(
        DrawableKind.Unit,
        renderPos.x + renderPos.y + 0.45,
        sx,
        sy,
        tileVis,
        isSelected ? 1 : 0,
        bits,
        null,
        null,
        unit,
        null,
        renderPos.x,
        renderPos.y
      );
    }

    this.sortDrawables();

    const isDaylightMode = lightingPreset.lightingMode === "daylight";
    const isOvercastMode = lightingPreset.lightingMode === "overcast";
    const isOutdoorMode = isDaylightMode || isOvercastMode;
    const daylightShadowVec = isDaylightMode
      ? computeDaylightSunShadowVector(lightingPreset.sunVector)
      : isOvercastMode
        ? computeOvercastShadowVector(lightingPreset.sunVector)
        : null;
    const applyActorReadabilityFloor =
      !isOutdoorMode && effectiveDarkness > 0.01;
    const dungeonAmbientLuma = applyActorReadabilityFloor
      ? computeAmbientLuminance(lightingPreset.ambientTint, effectiveDarkness)
      : 1;

    const computeActorBoost = (gx: number, gy: number): number => {
      if (!applyActorReadabilityFloor) return 0;
      const rawIllum = estimateActorTileIllumination(
        { x: gx, y: gy },
        dungeonAmbientLuma,
        activeLights,
        activeOccluders
      );
      const { normalLiftAlpha } = computeActorBrightnessFloor(
        rawIllum,
        DEFAULT_ACTOR_MIN_BRIGHTNESS
      );
      if (normalLiftAlpha <= 0.01) return 0;
      // Preserve Y-sorted cutaway wall/pillar occlusion attenuation ONLY when an
      // immediate foreground wall/pillar stands directly in front of the actor
      const ax = Math.round(gx);
      const ay = Math.round(gy);
      const immediateForeground =
        (ax + 1 < w && (cache.wallMask[ay * w + (ax + 1)] === 1 || cache.pillarMask[ay * w + (ax + 1)] === 1)) ||
        (ay + 1 < h && (cache.wallMask[(ay + 1) * w + ax] === 1 || cache.pillarMask[(ay + 1) * w + ax] === 1)) ||
        (ax + 1 < w && ay + 1 < h && (cache.wallMask[(ay + 1) * w + (ax + 1)] === 1 || cache.pillarMask[(ay + 1) * w + (ax + 1)] === 1));
      return immediateForeground
        ? normalLiftAlpha * (1 - WALL_OCCLUDED_ALPHA)
        : normalLiftAlpha;
    };

    // Render all Y-sorted entries with strictly increasing zIndex
    let zCursor = 1;
    const gGround = this.entityGroundGraphics!;
    const gHud = this.entityHudGraphics!;

    for (let i = 0; i < this.drawableCount; i++) {
      const entry = this.drawablePool[i];
      const baseZ = zCursor;
      zCursor += 6;

      switch (entry.kind) {
        case DrawableKind.Wall: {
          const occluded =
            this.visibleActorCount > 0 &&
            isWallOccludingActor(
              entry.gx,
              entry.gy,
              this.visibleActorPool,
              this.visibleActorCount
            );
          this.emitWallSprite(
            entry.sx,
            entry.sy,
            zoom,
            entry.flag === 1,
            entry.vis === 1,
            occluded,
            entry.specs,
            entry.specKey,
            entry.extra,
            baseZ
          );
          break;
        }
        case DrawableKind.Brazier:
          this.emitBrazier(
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            entry.vis === 2,
            entry.extra,
            baseZ,
            isOutdoorMode,
            isFlameBloomOccludedByForegroundWall(entry.gx, entry.gy, grid)
          );
          break;
        case DrawableKind.Vial:
          this.emitVialPedestal(
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            entry.flag === 1,
            entry.vis === 2,
            baseZ
          );
          break;
        case DrawableKind.Chest: {
          const opened = entry.flag === 1;
          const isOwned = entry.extra === 1;
          const visible = entry.vis === 2;
          if (!opened && visible) {
            const pulse = 0.22 + Math.sin(timeSeconds * 4.2) * 0.12;
            const glowG = this.entityGraphicsPool!.acquire(baseZ);
            glowG
              .ellipse(entry.sx, entry.sy - 10 * zoom, 22 * zoom, 11 * zoom)
              .fill({ color: isOwned ? 0xe85c4a : 0xf4c65c, alpha: isOwned ? pulse + 0.08 : pulse });
          }
          const tex = this.atlas.getChestTexture(opened, isOwned);
          const sp = this.entitySpritePool!.acquire(tex, baseZ + 1);
          sp.anchor.set(0.5, 48 / 64);
          sp.position.set(Math.round(entry.sx), Math.round(entry.sy));
          sp.scale.set(zoom, zoom);
          sp.alpha = visible ? 1 : 0.5;
          break;
        }
        case DrawableKind.AshTree: {
          const treeVariant = resolveOutdoorTreeVariant(session.zoneId, entry.gx, entry.gy);
          const treeKey = getOutdoorTreeAssetKey(session.zoneId, entry.gx, entry.gy);
          const flipX = shouldFlipOutdoorTree(session.zoneId, entry.gx, entry.gy);
          const shadowRadius =
            treeVariant === "oak_tree"
              ? 29
              : treeVariant === "pine_tree"
                ? 23
                : treeVariant === "cinder_snag"
                  ? 20
                  : 26;
          this.emitContactShadow(
            entry.sx,
            entry.sy,
            shadowRadius * zoom,
            zoom,
            entry.vis === 2 ? 0.42 : 0.22,
            baseZ,
            3,
            daylightShadowVec
          );
          this.emitTownProp(
            treeKey,
            entry.sx,
            entry.sy,
            90,
            14,
            zoom,
            flipX,
            entry.vis === 2,
            baseZ + 1
          );
          break;
        }
        case DrawableKind.Boulder:
          this.emitContactShadow(entry.sx, entry.sy, 22 * zoom, zoom, entry.vis === 2 ? 0.44 : 0.22, baseZ, 3, daylightShadowVec);
          this.emitTownProp(
            TOWN_PROP_KEYS.boulder,
            entry.sx,
            entry.sy,
            58,
            11,
            zoom,
            false,
            entry.vis === 2,
            baseZ + 1
          );
          break;
        case DrawableKind.MarketStall:
          this.emitContactShadow(entry.sx, entry.sy, 28 * zoom, zoom, entry.vis === 2 ? 0.44 : 0.22, baseZ, 4, daylightShadowVec);
          this.emitTownProp(
            TOWN_PROP_KEYS.market_stall,
            entry.sx,
            entry.sy,
            78,
            12,
            zoom,
            false,
            entry.vis === 2,
            baseZ + 1
          );
          break;
        case DrawableKind.Bonfire: {
          const visible = entry.vis === 2;
          this.emitContactShadow(entry.sx, entry.sy, 22 * zoom, zoom, visible ? 0.36 : 0.2, baseZ, 3);
          if (visible) {
            const { radiusScale, intensityScale } = computeOrganicFlameVariation(
              timeSeconds,
              entry.extra,
              0.15,
              7.2
            );
            const frontWallOccluded = isFlameBloomOccludedByForegroundWall(
              entry.gx,
              entry.gy,
              grid
            );
            const glow = this.entitySpritePool!.acquire(this.atlas.getBrazierGlowTexture(), baseZ + 1);
            glow.anchor.set(0.5, 0.5);
            glow.position.set(Math.round(entry.sx), Math.round(entry.sy - 26 * zoom));
            const baseGlowPx = isDaylightMode ? 58 : isOvercastMode ? 70 : 92;
            const glowSize = Math.round(
              baseGlowPx * zoom * radiusScale * (frontWallOccluded ? 0.62 : 1)
            );
            glow.width = glowSize;
            glow.height = glowSize;
            const baseAlpha = isDaylightMode ? 0.42 : isOvercastMode ? 0.5 : 0.58;
            glow.alpha = Math.min(
              0.84,
              baseAlpha * intensityScale * (frontWallOccluded ? 0.65 : 1)
            );
            this.pushFireEmitter(entry.sx, entry.sy, entry.extra, 22, 14);
          }
          this.emitTownProp(
            TOWN_PROP_KEYS.bonfire,
            entry.sx,
            entry.sy,
            66,
            12,
            zoom,
            false,
            visible,
            baseZ + 2
          );
          break;
        }
        case DrawableKind.SupplyCrates:
          this.emitContactShadow(entry.sx, entry.sy, 21 * zoom, zoom, entry.vis === 2 ? 0.42 : 0.22, baseZ, 3, daylightShadowVec);
          this.emitTownProp(
            TOWN_PROP_KEYS.supply_crates,
            entry.sx,
            entry.sy,
            58,
            11,
            zoom,
            false,
            entry.vis === 2,
            baseZ + 1
          );
          break;
        case DrawableKind.TownGate:
          this.emitContactShadow(entry.sx, entry.sy, 28 * zoom, zoom, entry.vis === 2 ? 0.4 : 0.2, baseZ, 4, daylightShadowVec);
          this.emitTownProp(
            TOWN_PROP_KEYS.town_gate,
            entry.sx,
            entry.sy,
            82,
            13,
            zoom,
            entry.flag === 1,
            entry.vis === 2,
            baseZ + 1
          );
          break;
        case DrawableKind.FactionBanner:
          this.emitContactShadow(entry.sx, entry.sy, 14 * zoom, zoom, entry.vis === 2 ? 0.44 : 0.22, baseZ, 2, daylightShadowVec);
          this.emitTownProp(
            entry.specKey ?? FACTION_BANNER_PROP_KEYS.faction_banner_order,
            entry.sx,
            entry.sy,
            78,
            12,
            zoom,
            false,
            entry.vis === 2,
            baseZ + 1
          );
          break;
        case DrawableKind.AshRelic: {
          const statusCode = entry.flag;
          const isBrazier = entry.extra === 1;
          const visible = entry.vis === 2;
          if (visible && statusCode === 0) {
            const pulse = 0.52 + Math.sin(timeSeconds * 4.8) * 0.25;
            gGround
              .ellipse(entry.sx, entry.sy, 21 * zoom, 10.5 * zoom)
              .stroke({ color: 0xd580ff, alpha: pulse, width: Math.max(1.6, 2.4 * zoom) });
            this.entityGroundDirty = true;
          } else if (visible && statusCode === 2) {
            gGround
              .ellipse(entry.sx, entry.sy, 19 * zoom, 9.5 * zoom)
              .stroke({ color: 0x7de0a8, alpha: 0.58, width: Math.max(1.4, 2 * zoom) });
            this.entityGroundDirty = true;
          }
          if (isBrazier) {
            if (statusCode === 0 && visible) {
              const glow = this.entitySpritePool!.acquire(this.atlas.getVialGlowTexture(), baseZ);
              glow.anchor.set(0.5, 0.5);
              glow.position.set(Math.floor(entry.sx), Math.floor(entry.sy - 32 * zoom));
              const glowSize = Math.floor(96 * zoom);
              glow.width = glowSize;
              glow.height = glowSize;
              glow.alpha = 0.55 + Math.sin(timeSeconds * 4.2) * 0.2;
            }
            this.emitBrazier(
              entry.sx,
              entry.sy,
              zoom,
              timeSeconds,
              visible && statusCode === 0,
              entry.gx * 1.9 + entry.gy,
              baseZ + 1,
              isOutdoorMode,
              isFlameBloomOccludedByForegroundWall(entry.gx, entry.gy, grid)
            );
          } else {
            this.emitVialPedestal(
              entry.sx,
              entry.sy,
              zoom,
              timeSeconds,
              statusCode !== 0,
              visible,
              baseZ
            );
          }
          break;
        }
        case DrawableKind.Door:
          if (entry.door) {
            this.emitDoor(
              entry.sx,
              entry.sy,
              hw,
              hh,
              zoom,
              timeSeconds,
              entry.door,
              entry.vis === 2,
              entry.flag === 1,
              entry.extra === 1,
              baseZ
            );
          }
          break;
        case DrawableKind.Lever:
          if (entry.lever) {
            this.emitLever(
              entry.sx,
              entry.sy,
              zoom,
              timeSeconds,
              entry.lever,
              entry.vis === 2,
              baseZ
            );
          }
          break;
        case DrawableKind.Forge: {
          const visible = entry.vis === 2;
          this.emitContactShadow(entry.sx, entry.sy, 24 * zoom, zoom, visible ? 0.44 : 0.22, baseZ, 3, daylightShadowVec);
          if (visible) {
            const forgePhase = entry.gx * 1.4 + entry.gy * 0.9;
            const { radiusScale, intensityScale } = computeOrganicFlameVariation(
              timeSeconds,
              forgePhase,
              0.13,
              6.1
            );
            const frontWallOccluded = isFlameBloomOccludedByForegroundWall(
              entry.gx,
              entry.gy,
              grid
            );
            const glow = this.entitySpritePool!.acquire(this.atlas.getBrazierGlowTexture(), baseZ + 1);
            glow.anchor.set(0.5, 0.5);
            glow.position.set(Math.round(entry.sx), Math.round(entry.sy - 32 * zoom));
            const baseGlowPx = isDaylightMode ? 54 : isOvercastMode ? 66 : 84;
            const glowSize = Math.round(
              baseGlowPx * zoom * radiusScale * (frontWallOccluded ? 0.62 : 1)
            );
            glow.width = glowSize;
            glow.height = glowSize;
            const baseAlpha = isDaylightMode ? 0.42 : isOvercastMode ? 0.48 : 0.56;
            glow.alpha = Math.min(
              0.82,
              baseAlpha * intensityScale * (frontWallOccluded ? 0.65 : 1)
            );
            this.pushFireEmitter(entry.sx, entry.sy, forgePhase, 30, 11);
          }
          this.emitTownProp(
            TOWN_PROP_KEYS.forge,
            entry.sx,
            entry.sy,
            70,
            11,
            zoom,
            false,
            visible,
            baseZ + 2
          );
          break;
        }
        case DrawableKind.ExitArch:
          this.emitExitArch(
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            entry.flag === 1,
            entry.exit?.name ?? "GATE",
            Boolean(session.isTown || lighting !== "dungeon"),
            `exit:${entry.gx},${entry.gy}`,
            baseZ
          );
          break;
        case DrawableKind.Npc:
          if (entry.npc) {
            const renderNpc = resolveCanvasNpcForRender(entry.npc);
            const npcWalk = options.walkMotion?.getNpcMotion(renderNpc.id);
            const npcFacing =
              npcWalk?.facing ?? session.facingByUnitId[renderNpc.id] ?? "se";
            const questMarker = options.npcQuestMarkers?.get(renderNpc.id) ?? null;
            const npcShadowVec = isOutdoorMode
              ? daylightShadowVec
              : computeDirectionalShadowVector(
                  { x: entry.gx, y: entry.gy },
                  activeLights,
                  activeOccluders
                );
            this.emitNpc(
              renderNpc,
              entry.sx,
              entry.sy,
              zoom,
              npcFacing,
              timeSeconds,
              entry.vis === 1 ? 0.55 : 1,
              questMarker,
              baseZ,
              npcShadowVec,
              npcWalk?.hopOffsetPx ?? 0,
              npcWalk?.leanRad ?? 0,
              npcWalk?.isMoving ?? false,
              computeActorBoost(entry.gx, entry.gy)
            );
          }
          break;
        case DrawableKind.Corpse: {
          const corpseG = this.entityGraphicsPool!.acquire(baseZ);
          corpseG
            .ellipse(Math.round(entry.sx), Math.round(entry.sy), 12 * zoom, 6 * zoom)
            .fill({ color: 0x544c44, alpha: 0.58 });
          break;
        }
        case DrawableKind.DeathFade:
          if (entry.deathFade) {
            const df = entry.deathFade;
            this.emitIsometricFigure(
              df.kind,
              entry.sx,
              entry.sy,
              zoom,
              df.facing,
              timeSeconds,
              false,
              {
                pose: "dead",
                offsetX: df.offsetX,
                offsetY: df.offsetY,
                scaleX: df.scaleX,
                scaleY: df.scaleY,
                alpha: df.alpha,
                dissolveProgress: df.dissolveProgress,
                hitFlashAlpha:
                  df.progress < 0.22 ? (1 - df.progress / 0.22) * 0.78 : 0,
                hitFlashColor: df.progress < 0.12 ? "#ffffff" : "#ffb8a8",
              },
              baseZ
            );
          }
          break;
        case DrawableKind.Unit: {
          const unit = entry.unit;
          if (!unit) break;
          const sx = entry.sx;
          const sy = entry.sy;
          const isSelected = entry.flag === 1;
          const isAttackable = (entry.extra & 1) !== 0;
          const isHealable = (entry.extra & 2) !== 0;
          const inAoePreview = (entry.extra & 4) !== 0;
          const isActing = (entry.extra & 8) !== 0;
          const override = combatAnim?.actorOverrides.get(unit.id);

          if (isHealable) {
            const pulse = 0.72 + Math.sin(timeSeconds * 6) * 0.24;
            const ring = computeSelectionRingRadii(21, zoom);
            gGround
              .ellipse(sx, sy, ring.rx, ring.ry)
              .stroke({ color: 0x74ee9e, alpha: pulse, width: 2.6 });
            this.entityGroundDirty = true;
          } else if (isSelected) {
            const ring = computeSelectionRingRadii(20, zoom);
            gGround
              .ellipse(sx, sy, ring.rx + 1.5 * zoom, ring.ry + 0.75 * zoom)
              .stroke({ color: 0x62e6de, alpha: 0.24, width: 3.4 });
            gGround
              .ellipse(sx, sy, ring.rx, ring.ry)
              .stroke({ color: 0x6ef2ea, alpha: 0.96, width: 2.2 });
            this.entityGroundDirty = true;
          } else if (isAttackable) {
            const pulse = 0.68 + Math.sin(timeSeconds * 6) * 0.28;
            const ring = computeSelectionRingRadii(20, zoom);
            gGround
              .ellipse(sx, sy, ring.rx, ring.ry)
              .stroke({
                color: inAoePreview ? 0xe284ff : 0xf55c5c,
                alpha: pulse,
                width: inAoePreview ? 3.0 : 2.5,
              });
            this.entityGroundDirty = true;
          }

          const unitDebuffs = session.debuffsByUnitId[unit.id] ?? [];
          const hasAcid = unitDebuffs.some((d) => d.statusKind === "acid");
          const hasStun = Boolean(unit.isStunned);
          const hasSnare = Boolean(unit.isSnared);

          if (hasSnare) {
            drawDashedEllipse(gGround, sx, sy + 1 * zoom, 16 * zoom, 8 * zoom, 18);
            gGround.stroke({
              color: 0xf5c656,
              alpha: 0.85,
              width: Math.max(1.5, 2.2 * zoom),
            });
            this.entityGroundDirty = true;
          }
          if (hasAcid) {
            const acidPulse = 0.28 + Math.sin(timeSeconds * 6.5) * 0.12;
            gGround
              .ellipse(sx, sy + 2 * zoom, 15 * zoom, 7.5 * zoom)
              .fill({ color: 0x80f058, alpha: acidPulse });
            this.entityGroundDirty = true;
          }

          const unitWalk = options.walkMotion?.getUnitMotion(unit.id);
          const facing =
            unitWalk?.isMoving
              ? unitWalk.facing
              : session.facingByUnitId[unit.id] ?? unitWalk?.facing ?? "se";
          const kind = inferFigureKind(unit.name, {
            isPlayer: unit.isPlayer,
            playerClassId: session.playerClassId,
          });
          const renderPos = options.unitRenderPos?.get(unit.id);
          const isMoving = Boolean(
            unitWalk?.isMoving ||
              (renderPos &&
                (Math.abs(renderPos.x - unit.position.x) > 0.02 ||
                  Math.abs(renderPos.y - unit.position.y) > 0.02))
          );

          const walkHopY = unitWalk ? -unitWalk.hopOffsetPx : 0;
          const walkLeanRad = unitWalk ? unitWalk.leanRad : 0;
          const effectiveAnim: FigureDrawAnimOptions | undefined =
            override || walkHopY !== 0 || walkLeanRad !== 0
              ? {
                  ...override,
                  offsetY: (override?.offsetY ?? 0) + walkHopY,
                  rotation: isActing ? 0 : walkLeanRad,
                }
              : undefined;

          const unitShadowVec = isOutdoorMode
            ? daylightShadowVec
            : computeDirectionalShadowVector(
                { x: entry.gx, y: entry.gy },
                activeLights,
                activeOccluders
              );

          this.emitIsometricFigure(
            kind,
            sx,
            sy,
            zoom,
            facing,
            timeSeconds,
            isActing,
            effectiveAnim,
            baseZ,
            unit.id,
            isMoving,
            unitShadowVec,
            computeActorBoost(entry.gx, entry.gy)
          );

          // HP bar & tactical status badges
          const barW = Math.round(30 * zoom);
          const barH = Math.max(3, Math.round(4 * zoom));
          const barOffsetY = getFigureBarHeight(kind);
          const animOffX = (override?.offsetX ?? 0) * zoom;
          const animOffY = (override?.offsetY ?? 0) * zoom;
          const barY = Math.floor(sy + animOffY - barOffsetY * zoom);
          const barX = Math.floor(sx + animOffX - barW / 2);
          const displayedHp = combatAnim?.pendingHpByUnitId.get(unit.id) ?? unit.hp;
          const hpRatio = Math.max(0, Math.min(1, displayedHp / unit.maxHp));

          const hpBg = this.entityHudSpritePool!.acquire(Texture.WHITE);
          hpBg.position.set(barX - 1, barY - 1);
          hpBg.width = barW + 2;
          hpBg.height = barH + 2;
          hpBg.tint = 0x000000;
          hpBg.alpha = 0.78;
          const fillW = Math.floor(barW * hpRatio);
          if (fillW > 0) {
            const hpFill = this.entityHudSpritePool!.acquire(Texture.WHITE);
            hpFill.position.set(barX, barY);
            hpFill.width = fillW;
            hpFill.height = barH;
            hpFill.tint = unit.faction === "enemy" ? 0xdf5b5b : 0x62c97a;
          }

          if ((unit.bonusDamageTaken ?? 0) > 0) {
            this.entityHudDirty = true;
            const pulse = 0.72 + Math.sin(timeSeconds * 8) * 0.25;
            const badgeX = sx + animOffX + barW / 2 + 6 * zoom;
            const badgeY = barY + barH / 2;
            gHud
              .poly([
                badgeX,
                badgeY - 4.5 * zoom,
                badgeX + 4 * zoom,
                badgeY,
                badgeX,
                badgeY + 4.5 * zoom,
                badgeX - 4 * zoom,
                badgeY,
              ])
              .fill({ color: 0xcc80ff, alpha: pulse })
              .stroke({ color: 0x2b123d, width: 1 });
          }

          if ((unit.bonusArmor ?? 0) > 0) {
            this.entityHudDirty = true;
            const pulse = 0.78 + Math.sin(timeSeconds * 5) * 0.2;
            const badgeX = sx + animOffX - barW / 2 - 6 * zoom;
            const badgeY = barY + barH / 2;
            gHud
              .poly([
                badgeX,
                badgeY - 4.5 * zoom,
                badgeX + 4 * zoom,
                badgeY - 1.5 * zoom,
                badgeX + 2.8 * zoom,
                badgeY + 3.2 * zoom,
                badgeX,
                badgeY + 5 * zoom,
                badgeX - 2.8 * zoom,
                badgeY + 3.2 * zoom,
                badgeX - 4 * zoom,
                badgeY - 1.5 * zoom,
              ])
              .fill({ color: 0x74cef5, alpha: pulse })
              .stroke({ color: 0x123447, width: 1 });
          }

          let statusOffsetIdx = 0;
          const statusRowY = barY - 8 * zoom;
          if (hasAcid) {
            this.entityHudDirty = true;
            const ax = sx + animOffX + (statusOffsetIdx - 0.5) * 11 * zoom;
            gHud
              .moveTo(ax, statusRowY - 4.5 * zoom)
              .quadraticCurveTo(ax + 4 * zoom, statusRowY + 1 * zoom, ax, statusRowY + 4 * zoom)
              .quadraticCurveTo(ax - 4 * zoom, statusRowY + 1 * zoom, ax, statusRowY - 4.5 * zoom)
              .fill(0x8ef264)
              .stroke({ color: 0x163810, width: 1 });
            statusOffsetIdx++;
          }
          if (hasSnare) {
            this.entityHudDirty = true;
            const rx = sx + animOffX + (statusOffsetIdx - 0.5) * 11 * zoom;
            gHud
              .moveTo(rx - 3.5 * zoom, statusRowY - 3.5 * zoom)
              .lineTo(rx + 3.5 * zoom, statusRowY + 3.5 * zoom)
              .moveTo(rx + 3.5 * zoom, statusRowY - 3.5 * zoom)
              .lineTo(rx - 3.5 * zoom, statusRowY + 3.5 * zoom)
              .stroke({ color: 0xf5c85c, width: Math.max(1.4, 1.8 * zoom) });
            statusOffsetIdx++;
          }
          if (hasStun) {
            this.entityHudDirty = true;
            const orbitCy = barY - 10 * zoom;
            for (let sIdx = 0; sIdx < 3; sIdx++) {
              const ang = timeSeconds * 4.5 + (sIdx * Math.PI * 2) / 3;
              const ox2 = sx + animOffX + Math.cos(ang) * 10 * zoom;
              const oy2 = orbitCy + Math.sin(ang) * 3.5 * zoom;
              gHud
                .circle(ox2, oy2, 2.4 * zoom)
                .fill(0xffe57a)
                .stroke({ color: 0x3a2806, width: 1 });
            }
          }
          break;
        }
      }
    }

    // Translucent summon ghost preview
    if (
      options.summonPreviewKind &&
      options.hoveredTile &&
      options.summonValidTileKeys?.has(`${options.hoveredTile.x},${options.hoveredTile.y}`)
    ) {
      const { sx, sy } = gridToScreen(
        options.hoveredTile.x,
        options.hoveredTile.y,
        camera,
        vw,
        vh
      );
      const playerFacing = session.facingByUnitId.player ?? "se";
      this.emitIsometricFigure(
        options.summonPreviewKind,
        sx,
        sy,
        zoom,
        playerFacing,
        timeSeconds,
        false,
        { alpha: 0.65 },
        zCursor + 10
      );
    }
  }

  private emitWallSprite(
    cx: number,
    cy: number,
    zoom: number,
    isPillar: boolean,
    dimmed: boolean,
    occluded: boolean,
    specs: readonly WallDrawSpec[] | null,
    specKey: string | null,
    wallStyle: number,
    zIndex: number
  ): void {
    const wallAlpha = occluded ? WALL_OCCLUDED_ALPHA : dimmed ? 0.45 : 1;

    if (!isPillar && (wallStyle === 1 || wallStyle === 2)) {
      const optKey =
        wallStyle === 1
          ? OPTIONAL_PROP_TILE_KEYS.ruined_wall
          : OPTIONAL_PROP_TILE_KEYS.timber_wall;
      const optTex = optKey ? this.atlas.getAssetTexture(optKey) : null;
      if (optTex) {
        const s = TILE_IMG_SCALE * zoom;
        const sp = this.entitySpritePool!.acquire(optTex, zIndex);
        sp.anchor.set(0.5, 1);
        sp.position.set(Math.round(cx), Math.round(cy + HALF_TILE_H * zoom));
        sp.scale.set(s, s);
        sp.alpha = wallAlpha;
        return;
      }
      const proc = this.atlas.getProceduralWallTexture(wallStyle, false, dimmed);
      const sp = this.entitySpritePool!.acquire(proc.texture, zIndex);
      sp.anchor.set(proc.anchorX / proc.width, proc.anchorY / proc.height);
      sp.position.set(Math.round(cx), Math.round(cy));
      sp.scale.set(zoom, zoom);
      sp.alpha = occluded ? WALL_OCCLUDED_ALPHA : 1;
      return;
    }

    if (isPillar) {
      const pillarTex = this.atlas.getAssetTexture(getPropAssetKey("pillar"));
      if (pillarTex) {
        const s = TILE_IMG_SCALE * zoom;
        const sp = this.entitySpritePool!.acquire(pillarTex, zIndex);
        sp.anchor.set(0.5, 0);
        sp.position.set(Math.round(cx), Math.round(cy - 54 * s));
        sp.scale.set(s, s);
        sp.alpha = wallAlpha;
        return;
      }
    } else if (specs && specKey) {
      const baked = this.atlas.getBakedWallTexture(specKey, specs);
      if (baked) {
        const sp = this.entitySpritePool!.acquire(baked.texture, zIndex);
        sp.anchor.set(baked.anchorX / baked.width, baked.anchorY / baked.height);
        sp.position.set(Math.round(cx), Math.round(cy));
        sp.scale.set(zoom, zoom);
        sp.alpha = wallAlpha;
        return;
      }
    }

    const fallback = this.atlas.getProceduralWallTexture(0, isPillar, dimmed);
    const sp = this.entitySpritePool!.acquire(fallback.texture, zIndex);
    sp.anchor.set(fallback.anchorX / fallback.width, fallback.anchorY / fallback.height);
    sp.position.set(Math.round(cx), Math.round(cy));
    sp.scale.set(zoom, zoom);
    sp.alpha = occluded ? WALL_OCCLUDED_ALPHA : 1;
  }

  private emitBrazier(
    cx: number,
    cy: number,
    zoom: number,
    time: number,
    visible: boolean,
    phase: number,
    zIndex: number,
    isOutdoorMode = false,
    frontWallOccluded = false
  ): void {
    this.emitContactShadow(cx, cy, 17 * zoom, zoom, visible ? 0.42 : 0.22, zIndex, 2);
    if (visible) {
      const { radiusScale, intensityScale } = computeOrganicFlameVariation(
        time,
        phase,
        0.14,
        6.8
      );
      const glow = this.entitySpritePool!.acquire(this.atlas.getBrazierGlowTexture(), zIndex + 1);
      glow.anchor.set(0.5, 0.5);
      glow.position.set(Math.round(cx), Math.round(cy - 36 * zoom));
      const baseGlowPx = isOutdoorMode ? 52 : 76;
      const glowSize = Math.round(
        baseGlowPx * zoom * radiusScale * (frontWallOccluded ? 0.58 : 1)
      );
      glow.width = glowSize;
      glow.height = glowSize;
      const baseAlpha = isOutdoorMode ? 0.44 : 0.58;
      glow.alpha = Math.min(
        0.84,
        baseAlpha * intensityScale * (frontWallOccluded ? 0.55 : 1)
      );
      this.pushFireEmitter(cx, cy, phase, 34, 8);
    }
    const tex = this.atlas.getAssetTexture(getPropAssetKey("brazier"));
    if (tex) {
      const s = TILE_IMG_SCALE * zoom;
      const sp = this.entitySpritePool!.acquire(tex, zIndex + 2);
      sp.anchor.set(0.5, 0);
      sp.position.set(Math.round(cx), Math.round(cy - 54 * s));
      sp.scale.set(s, s);
      sp.alpha = visible ? 1 : 0.45;
      return;
    }
    const g = this.entityGraphicsPool!.acquire(zIndex + 2);
    g.position.set(Math.round(cx), Math.round(cy));
    g.scale.set(zoom, zoom);
    g.alpha = visible ? 1 : 0.45;
    g.rect(-5, -14, 10, 14).fill(0x2b2f38);
    if (visible) {
      const { radiusScale } = computeOrganicFlameVariation(time, phase, 0.16, 7.2);
      g.circle(0, -18 + (radiusScale - 1) * 8, 5 * radiusScale).fill(0xff8c2b);
    }
  }

  private emitVialPedestal(
    cx: number,
    cy: number,
    zoom: number,
    time: number,
    drained: boolean,
    visible: boolean,
    zIndex: number
  ): void {
    this.emitContactShadow(cx, cy, 18 * zoom, zoom, visible ? 0.44 : 0.22, zIndex, 2);
    if (!drained && visible) {
      const pulse = 0.54 + Math.sin(time * 4.2) * 0.18;
      const glow = this.entitySpritePool!.acquire(this.atlas.getVialGlowTexture(), zIndex + 1);
      glow.anchor.set(0.5, 0.5);
      glow.position.set(Math.round(cx), Math.round(cy - 34 * zoom));
      const glowSize = Math.round(82 * zoom);
      glow.width = glowSize;
      glow.height = glowSize;
      glow.alpha = pulse;
    }
    const tex = this.atlas.getAssetTexture(getPropAssetKey("vial_pedestal", drained));
    if (tex) {
      const s = TILE_IMG_SCALE * zoom;
      const anchorY = drained ? 30 : 47;
      const sp = this.entitySpritePool!.acquire(tex, zIndex + 2);
      sp.anchor.set(0.5, 0);
      sp.position.set(Math.round(cx), Math.round(cy - anchorY * s));
      sp.scale.set(s, s);
      sp.alpha = visible ? 1 : 0.45;
      return;
    }
    const g = this.entityGraphicsPool!.acquire(zIndex + 2);
    g.position.set(Math.round(cx), Math.round(cy));
    g.scale.set(zoom, zoom);
    g.alpha = visible ? 1 : 0.45;
    g.rect(-10, -18, 20, 18).fill(0x4d4c52);
    g.rect(-5, -34, 10, 15).fill(drained ? 0x2e2e36 : 0x8b46d9);
  }

  private emitTownProp(
    assetKey: string,
    cx: number,
    cy: number,
    baseHeightPx: number,
    footOffsetPx: number,
    zoom: number,
    flipX: boolean,
    visible: boolean,
    zIndex: number
  ): void {
    const tex = this.atlas.getAssetTexture(assetKey);
    if (tex) {
      const drawH = Math.max(1, Math.round(baseHeightPx * zoom));
      const scale = drawH / Math.max(1, tex.height);
      const sp = this.entitySpritePool!.acquire(tex, zIndex);
      sp.anchor.set(0.5, 1);
      sp.position.set(Math.round(cx), Math.round(cy + footOffsetPx * zoom));
      sp.scale.set(flipX ? -scale : scale, scale);
      sp.alpha = visible ? 1 : 0.5;
      return;
    }
    // Minimal fallback while PNG loads
    const g = this.entityGraphicsPool!.acquire(zIndex);
    g.position.set(Math.round(cx), Math.round(cy));
    g.scale.set(zoom, zoom);
    g.alpha = visible ? 1 : 0.5;
    g.ellipse(0, 4, 18, 8).fill({ color: 0x000000, alpha: 0.36 });
    g.roundRect(-14, -34, 28, 34, 6).fill(0x6b5c4d).stroke({ color: 0x2a231c, width: 1.5 });
  }

  private emitExitArch(
    cx: number,
    cy: number,
    zoom: number,
    time: number,
    flipX: boolean,
    label: string,
    useTownGate: boolean,
    labelKey: string,
    zIndex: number
  ): void {
    this.emitContactShadow(cx, cy, 24 * zoom, zoom, 0.36, zIndex, 3);
    const pulse = (useTownGate ? 0.45 : 0.55) + Math.sin(time * 3.0) * 0.2;
    const glow = this.entitySpritePool!.acquire(this.atlas.getExitGlowTexture(), zIndex + 1);
    glow.anchor.set(0.5, 0.5);
    glow.position.set(Math.round(cx), Math.round(cy - 28 * zoom));
    const glowSize = Math.round(88 * zoom);
    glow.width = glowSize;
    glow.height = glowSize;
    glow.alpha = pulse;

    let labelY = Math.round(cy - 54 * zoom);
    const townGateTex = useTownGate
      ? this.atlas.getAssetTexture(TOWN_PROP_KEYS.town_gate)
      : null;
    if (townGateTex) {
      const drawH = Math.max(1, Math.round(82 * zoom));
      const scale = drawH / Math.max(1, townGateTex.height);
      const sp = this.entitySpritePool!.acquire(townGateTex, zIndex + 2);
      sp.anchor.set(0.5, 1);
      sp.position.set(Math.round(cx), Math.round(cy + 13 * zoom));
      sp.scale.set(flipX ? -scale : scale, scale);
      labelY = Math.round(cy - drawH + 9 * zoom);
    } else {
      const archTex = this.atlas.getAssetTexture(getPropAssetKey("exit_archway"));
      if (archTex) {
        const s = 1.2 * zoom;
        const sp = this.entitySpritePool!.acquire(archTex, zIndex + 2);
        sp.anchor.set(0.5, 0);
        sp.position.set(Math.round(cx), Math.round(cy - 52 * s));
        sp.scale.set(flipX ? -s : s, s);
        labelY = Math.round(cy - 58 * s);
      } else {
        const g = this.entityGraphicsPool!.acquire(zIndex + 2);
        g.position.set(Math.round(cx), Math.round(cy));
        g.scale.set(zoom, zoom);
        g.arc(0, -20, 16, Math.PI, Math.PI * 2)
          .lineTo(16, 2)
          .moveTo(-16, -20)
          .lineTo(-16, 2)
          .stroke({ color: 0x8ce8a5, width: 3 });
        labelY = Math.round(cy - 42 * zoom);
      }
    }

    this.placeEntityLabel(
      labelKey,
      label.toUpperCase(),
      Math.round(cx),
      labelY,
      useTownGate ? "#f2ffe8" : "#d9ffe3",
      9,
      "Georgia, serif",
      2,
      {
        withPill: true,
        borderColor: useTownGate ? 0xc2d8a6 : 0x7cd49c,
      }
    );
  }

  private emitDoor(
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    zoom: number,
    time: number,
    door: ZoneDoor,
    visible: boolean,
    spanAlongY: boolean,
    isTimberDoor: boolean,
    zIndex: number
  ): void {
    if (isTimberDoor) {
      this.emitTimberDoor(cx, cy, hw, hh, zoom, time, door, visible, spanAlongY, zIndex);
      return;
    }

    const g = this.entityGraphicsPool!.acquire(zIndex);
    g.alpha = visible ? 1 : 0.5;

    const dx = spanAlongY ? -hw * 0.58 : hw * 0.58;
    const dy = hh * 0.58;
    const ax = cx - dx;
    const ay = cy - dy;
    const bx = cx + dx;
    const by = cy + dy;

    g.moveTo(ax, ay + 2 * zoom)
      .lineTo(bx, by + 2 * zoom)
      .stroke({ color: 0x12100f, alpha: 0.75, width: Math.max(3, 5 * zoom) });

    const postH = (door.isOpen ? 26 : 44) * zoom;
    const postW = Math.max(3, 5.5 * zoom);

    g.rect(ax - postW / 2, ay - postH, postW, postH)
      .fill(0x4c505c)
      .stroke({ color: 0x1c1f26, width: Math.max(1, 1.2 * zoom) });

    if (!door.isOpen) {
      const isPortcullis = Boolean(door.linkedLeverId);
      if (isPortcullis) {
        g.poly([ax, ay, bx, by, bx, by - postH + 4 * zoom, ax, ay - postH + 4 * zoom]).fill({
          color: 0x12161c,
          alpha: 0.58,
        });
        const bars = 4;
        for (let i = 1; i <= bars; i++) {
          const t = i / (bars + 1);
          const px = ax + (bx - ax) * t;
          const py = ay + (by - ay) * t;
          g.moveTo(px, py).lineTo(px, py - postH + 5 * zoom);
        }
        for (const hFrac of [0.32, 0.68]) {
          const yOff = postH * hFrac;
          g.moveTo(ax, ay - yOff).lineTo(bx, by - yOff);
        }
        g.stroke({ color: 0x8a94a6, width: Math.max(1.5, 2.2 * zoom) });
      } else {
        g.poly([ax, ay, bx, by, bx, by - postH + 4 * zoom, ax, ay - postH + 4 * zoom])
          .fill(door.locked ? 0x5c3b24 : 0x6c482d)
          .stroke({ color: 0x26180f, width: Math.max(1.2, 1.6 * zoom) });
        for (const hFrac of [0.25, 0.72]) {
          const yOff = postH * hFrac;
          g.moveTo(ax, ay - yOff).lineTo(bx, by - yOff);
        }
        g.stroke({ color: 0x7a8290, width: Math.max(1.5, 2.4 * zoom) });
      }

      g.moveTo(ax - 2 * zoom, ay - postH)
        .lineTo(bx + 2 * zoom, by - postH)
        .stroke({ color: 0x6c7282, width: Math.max(3, 5 * zoom) });

      const midX = (ax + bx) / 2;
      const midY = (ay + by) / 2 - postH * 0.48;
      if (door.locked) {
        const pulse = 0.72 + Math.sin(time * 4.5) * 0.25;
        const isLeverSeal = Boolean(door.linkedLeverId && door.lockDifficulty <= 0);
        g.circle(midX, midY, 5.2 * zoom)
          .fill({ color: isLeverSeal ? 0x62e6de : 0xf5c85c, alpha: pulse })
          .stroke({ color: 0x161412, width: Math.max(1, 1.4 * zoom) });
      } else {
        g.circle(midX, midY, 3.2 * zoom).fill(0xc9a56b);
      }
    } else {
      g.moveTo(ax, ay)
        .lineTo(bx, by)
        .stroke({ color: 0xb09872, alpha: 0.65, width: Math.max(1.4, 2 * zoom) });
    }

    g.rect(bx - postW / 2, by - postH, postW, postH)
      .fill(0x5c6170)
      .stroke({ color: 0x1c1f26, width: Math.max(1, 1.2 * zoom) });
  }

  private emitTimberDoor(
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    zoom: number,
    time: number,
    door: ZoneDoor,
    visible: boolean,
    spanAlongY: boolean,
    zIndex: number
  ): void {
    const g = this.entityGraphicsPool!.acquire(zIndex);
    g.alpha = visible ? 1 : 0.5;
    const strokeW = Math.max(1, 1.2 * zoom);
    const isoPoint = (gx: number, gy: number, elevPx = 0): [number, number] => [
      cx + (gx - gy) * hw,
      cy + (gx + gy) * hh - elevPx,
    ];

    const drawIsoBox = (
      ox: number,
      oy: number,
      rx: number,
      ry: number,
      baseElev: number,
      boxH: number,
      leftColor: number,
      rightColor: number,
      topColor: number,
      outlineColor = 0x26160b
    ): void => {
      const [tx, ty] = isoPoint(ox - rx, oy - ry, baseElev);
      const [rxp, ryp] = isoPoint(ox + rx, oy - ry, baseElev);
      const [bxp, byp] = isoPoint(ox + rx, oy + ry, baseElev);
      const [lxp, lyp] = isoPoint(ox - rx, oy + ry, baseElev);

      // SW-facing (front-left) vertical face
      g.poly([lxp, lyp, bxp, byp, bxp, byp - boxH, lxp, lyp - boxH])
        .fill(leftColor)
        .stroke({ color: outlineColor, width: strokeW });
      // SE-facing (front-right) vertical face
      g.poly([bxp, byp, rxp, ryp, rxp, ryp - boxH, bxp, byp - boxH])
        .fill(rightColor)
        .stroke({ color: outlineColor, width: strokeW });
      // Top cap
      g.poly([tx, ty - boxH, rxp, ryp - boxH, bxp, byp - boxH, lxp, lyp - boxH])
        .fill(topColor)
        .stroke({ color: outlineColor, width: strokeW });
    };

    const drawOrientedBox = (
      alongPos: number,
      acrossPos: number,
      alongHalf: number,
      acrossHalf: number,
      baseElev: number,
      boxH: number,
      leftColor: number,
      rightColor: number,
      topColor: number
    ): void => {
      if (spanAlongY) {
        drawIsoBox(
          acrossPos,
          alongPos,
          acrossHalf,
          alongHalf,
          baseElev,
          boxH,
          leftColor,
          rightColor,
          topColor
        );
      } else {
        drawIsoBox(
          alongPos,
          acrossPos,
          alongHalf,
          acrossHalf,
          baseElev,
          boxH,
          leftColor,
          rightColor,
          topColor
        );
      }
    };

    // Ground contact shadow beneath doorway sill
    const [shA, shB, shC, shD] = spanAlongY
      ? [
          isoPoint(-0.28, -0.52, -1.5 * zoom),
          isoPoint(0.28, -0.52, -1.5 * zoom),
          isoPoint(0.28, 0.52, -1.5 * zoom),
          isoPoint(-0.28, 0.52, -1.5 * zoom),
        ]
      : [
          isoPoint(-0.52, -0.28, -1.5 * zoom),
          isoPoint(0.52, -0.28, -1.5 * zoom),
          isoPoint(0.52, 0.28, -1.5 * zoom),
          isoPoint(-0.52, 0.28, -1.5 * zoom),
        ];
    g.poly([shA[0], shA[1], shB[0], shB[1], shC[0], shC[1], shD[0], shD[1]]).fill({
      color: 0x120b06,
      alpha: 0.42,
    });

    // Warm weathered wooden threshold sill
    drawOrientedBox(0, 0, 0.52, 0.24, 0, 2.6 * zoom, 0x765031, 0x563820, 0x8d6541);

    const jambH = (door.isOpen ? 24 : 38) * zoom;

    // Back timber doorjamb (flush with NW or NE flanking timber_wall)
    drawOrientedBox(-0.44, 0, 0.11, 0.25, 0, jambH, 0x7c5534, 0x563820, 0x9b7048);

    if (!door.isOpen) {
      // Closed weathered dark-brown wooden plank door leaf recessed cleanly inside the jambs
      const doorH = 34 * zoom;
      const leafLeft = door.locked ? 0x59381f : 0x6d4729;
      const leafRight = door.locked ? 0x452a16 : 0x54351d;
      const leafTop = door.locked ? 0x6b4528 : 0x825937;
      drawOrientedBox(0, 0, 0.35, 0.11, 2.2 * zoom, doorH, leafLeft, leafRight, leafTop);

      // Vertical wooden plank seams + horizontal timber cross-braces on the viewer-facing side
      const faceAcross = 0.11;
      for (const frac of [-0.21, -0.07, 0.07, 0.21]) {
        const [pBotX, pBotY] = spanAlongY
          ? isoPoint(faceAcross, frac, 2.5 * zoom)
          : isoPoint(frac, faceAcross, 2.5 * zoom);
        const [pTopX, pTopY] = spanAlongY
          ? isoPoint(faceAcross, frac, 2.5 * zoom + doorH - 1 * zoom)
          : isoPoint(frac, faceAcross, 2.5 * zoom + doorH - 1 * zoom);
        g.moveTo(pBotX, pBotY)
          .lineTo(pTopX, pTopY)
          .stroke({ color: 0x2b190d, alpha: 0.72, width: Math.max(1, 1.1 * zoom) });
      }

      for (const braceFrac of [0.24, 0.72]) {
        const elev = 2.5 * zoom + doorH * braceFrac;
        const [bAx, bAy] = spanAlongY
          ? isoPoint(faceAcross + 0.01, -0.34, elev)
          : isoPoint(-0.34, faceAcross + 0.01, elev);
        const [bBx, bBy] = spanAlongY
          ? isoPoint(faceAcross + 0.01, 0.34, elev)
          : isoPoint(0.34, faceAcross + 0.01, elev);
        g.moveTo(bAx, bAy)
          .lineTo(bBx, bBy)
          .stroke({ color: 0x422a17, width: Math.max(2, 3.2 * zoom) });
        // Wrought-iron strap hinge near the back jamb
        const [hEndX, hEndY] = spanAlongY
          ? isoPoint(faceAcross + 0.01, -0.1, elev)
          : isoPoint(-0.1, faceAcross + 0.01, elev);
        g.moveTo(bAx, bAy)
          .lineTo(hEndX, hEndY)
          .stroke({ color: 0x3b3633, width: Math.max(1.5, 2.2 * zoom) });
      }

      // Antique brass handle or lock seal
      const [latchX, latchY] = spanAlongY
        ? isoPoint(faceAcross + 0.02, 0.16, 2.5 * zoom + doorH * 0.46)
        : isoPoint(0.16, faceAcross + 0.02, 2.5 * zoom + doorH * 0.46);
      if (door.locked) {
        const pulse = 0.74 + Math.sin(time * 4.5) * 0.24;
        g.circle(latchX, latchY, 4.4 * zoom)
          .fill({ color: 0xf5c85c, alpha: pulse })
          .stroke({ color: 0x1d120a, width: Math.max(1, 1.3 * zoom) });
      } else {
        g.circle(latchX, latchY, 2.6 * zoom)
          .fill(0xc8a060)
          .stroke({ color: 0x2a1a0e, width: Math.max(1, 1.0 * zoom) });
      }
    } else {
      // Swung-open wooden door leaf tucked neatly behind the back jamb into the building
      drawOrientedBox(-0.34, -0.28, 0.08, 0.25, 1.8 * zoom, 22 * zoom, 0x694427, 0x4d301a, 0x825937);
    }

    // Front timber doorjamb (flush with SE or SW flanking timber_wall)
    drawOrientedBox(0.44, 0, 0.11, 0.25, 0, jambH, 0x7c5534, 0x563820, 0x9b7048);

    if (!door.isOpen) {
      // Heavy overhead timber lintel beam connecting both jambs flush with timber_wall height
      drawOrientedBox(0, 0, 0.56, 0.27, 33 * zoom, 6.5 * zoom, 0x765031, 0x53351d, 0x9e734a);
    }
  }

  private emitLever(
    cx: number,
    cy: number,
    zoom: number,
    time: number,
    lever: ZoneLever,
    visible: boolean,
    zIndex: number
  ): void {
    const g = this.entityGraphicsPool!.acquire(zIndex);
    g.position.set(Math.floor(cx), Math.floor(cy));
    g.scale.set(zoom, zoom);
    g.alpha = visible ? 1 : 0.5;

    g.ellipse(0, 3, 13, 6).fill({ color: 0x000000, alpha: 0.42 });

    if (visible) {
      const pulse = 0.22 + Math.sin(time * 4.4) * 0.1;
      g.ellipse(0, -10, 16, 11).fill({
        color: lever.pulled ? 0x6ce6b8 : 0x62d4ff,
        alpha: pulse,
      });
    }

    g.poly([-10, 0, 0, 5, 10, 0, 10, -8, 0, -3, -10, -8]).fill(0x484d59);
    g.poly([0, -13, 10, -8, 0, -3, -10, -8]).fill(0x626878);

    const tipX = lever.pulled ? 11 : -11;
    const tipY = -27;
    g.moveTo(0, -8)
      .lineTo(tipX, tipY)
      .stroke({ color: 0xb8c2d1, width: 3, cap: "round" });

    g.circle(tipX, tipY, 4.5)
      .fill(lever.pulled ? 0x6ce6b8 : 0xf5c258)
      .stroke({ color: 0x1d1a16, width: 1.4 });
  }

  private emitActorReadabilityLift(
    texture: Texture,
    anchorX: number,
    anchorY: number,
    x: number,
    y: number,
    scaleX: number,
    scaleY: number,
    rotation: number,
    alpha: number,
    readabilityBoost: number
  ): void {
    if (readabilityBoost <= 0.01 || alpha <= 0.01 || !this.actorReadabilitySpritePool) {
      return;
    }
    const lift = this.actorReadabilitySpritePool.acquire(texture);
    lift.anchor.set(anchorX, anchorY);
    lift.position.set(x, y);
    lift.scale.set(scaleX, scaleY);
    lift.rotation = rotation;
    lift.tint = 0xffffff;
    lift.blendMode = "normal";
    lift.alpha = Math.min(0.82, readabilityBoost * alpha);
  }

  private emitNpc(
    npc: ZoneNpc,
    screenX: number,
    screenY: number,
    zoom: number,
    facing: FacingDirection,
    time: number,
    alpha: number,
    questMarker: NpcQuestMarker,
    zIndex: number,
    shadowVec?: DirectionalShadowVector | null,
    hopOffsetPx = 0,
    leanRad = 0,
    isMoving = false,
    readabilityBoost = 0
  ): void {
    const anchorX = Math.floor(screenX);
    const anchorY = Math.floor(screenY);
    const facesLeft = facing === "nw" || facing === "sw";
    const resolvedKey = resolveNpcSpriteKey(npc);
    const npcInstanceId = `npc:${npc.id}`;

    const resolvedFigureKind = resolveNpcFigureKind(resolvedKey);
    if (resolvedFigureKind !== null) {
      this.emitIsometricFigure(
        resolvedFigureKind,
        screenX,
        screenY,
        zoom,
        facing,
        time,
        false,
        {
          alpha,
          offsetY: -hopOffsetPx,
          rotation: leanRad,
        },
        zIndex,
        npcInstanceId,
        isMoving,
        shadowVec,
        readabilityBoost
      );
      if (questMarker) {
        this.emitNpcQuestMarker(npc.id, anchorX, anchorY - 67 * zoom, questMarker, zoom, time);
      }
      return;
    }

    // Attempt baked 4-frame staggered idle animation strip for town NPCs
    const npcEntityKey = resolveNpcAnimationEntityKey(resolvedKey);
    const resolvedNpcAnim = this.animatedEntities.resolveClip(npcEntityKey, "idle");
    const npcAnimBaseTex =
      resolvedNpcAnim && this.layers
        ? this.atlas.getAssetTexture(resolvedNpcAnim.assetKey)
        : null;
    const activeNpcAnim =
      resolvedNpcAnim && npcAnimBaseTex && this.layers
        ? this.animatedEntities.acquireOrUpdate(
            npcInstanceId,
            resolvedNpcAnim,
            npcAnimBaseTex,
            this.layers.ySortedEntitiesLayer,
            zIndex + 1
          )
        : null;

    if (activeNpcAnim && resolvedNpcAnim) {
      this.emitContactShadow(anchorX, anchorY, 15 * zoom, zoom, 0.46 * alpha, zIndex, 2, shadowVec);
      const targetH = NPC_SPRITE_DRAW_HEIGHT * zoom;
      const scale = targetH / Math.max(1, resolvedNpcAnim.clip.frameHeight);
      const drawY = Math.round(anchorY + (2 - hopOffsetPx) * zoom);
      const drawScaleX = facesLeft ? -scale : scale;
      activeNpcAnim.position.set(anchorX, drawY);
      activeNpcAnim.scale.set(drawScaleX, scale);
      activeNpcAnim.rotation = leanRad;
      activeNpcAnim.alpha = alpha;

      this.emitActorReadabilityLift(
        activeNpcAnim.texture,
        resolvedNpcAnim.entry.anchorX,
        resolvedNpcAnim.entry.anchorY,
        anchorX,
        drawY,
        drawScaleX,
        scale,
        leanRad,
        alpha,
        readabilityBoost
      );

      if (questMarker) {
        this.emitNpcQuestMarker(npc.id, anchorX, anchorY - 64 * zoom, questMarker, zoom, time);
      }
      return;
    }

    // Ensure lazy drop-in override loads if needed
    const bobPx = isMoving
      ? -Math.round(hopOffsetPx * zoom)
      : Math.floor(Math.sin(time * 2.9 + (hashNpcVariant(npc.id) % 7)) * 0.8 * zoom);
    let tex = this.atlas.getAssetTexture(resolvedKey);
    if (!tex) {
      requestNpcSpriteOverride(npc.spriteId ?? resolvedKey.replace(/^npcs\//, ""));
      tex = this.atlas.getAssetTexture(resolvedKey);
    }

    if (tex) {
      this.emitContactShadow(anchorX, anchorY, 15 * zoom, zoom, 0.46 * alpha, zIndex, 2, shadowVec);

      const targetH = NPC_SPRITE_DRAW_HEIGHT * zoom;
      const scale = targetH / Math.max(1, tex.height);
      const drawY = Math.round(anchorY + 2 * zoom + bobPx);
      const drawScaleX = facesLeft ? -scale : scale;
      const sp = this.entitySpritePool!.acquire(tex, zIndex + 1);
      sp.anchor.set(0.5, 1);
      sp.position.set(anchorX, drawY);
      sp.scale.set(drawScaleX, scale);
      sp.rotation = leanRad;
      sp.alpha = alpha;

      this.emitActorReadabilityLift(
        tex,
        0.5,
        1,
        anchorX,
        drawY,
        drawScaleX,
        scale,
        leanRad,
        alpha,
        readabilityBoost
      );

      if (questMarker) {
        this.emitNpcQuestMarker(npc.id, anchorX, anchorY - 64 * zoom, questMarker, zoom, time);
      }
      return;
    }

    // Fallback to pixel-art elder figure while NPC asset loads
    this.emitIsometricFigure(
      "veylan",
      screenX,
      screenY,
      zoom,
      facing,
      time,
      false,
      { alpha, offsetY: -hopOffsetPx, rotation: leanRad },
      zIndex,
      npcInstanceId,
      isMoving,
      shadowVec,
      readabilityBoost
    );
    if (questMarker) {
      this.emitNpcQuestMarker(npc.id, anchorX, anchorY - 67 * zoom, questMarker, zoom, time);
    }
  }

  private emitNpcQuestMarker(
    npcId: string,
    x: number,
    y: number,
    marker: Exclude<NpcQuestMarker, null>,
    zoom: number,
    time: number
  ): void {
    const glyph = marker === "turn_in" ? "?" : "!";
    const fill = marker === "turn_in" ? "#ffe680" : "#ffd24d";
    const bob = Math.floor(Math.sin(time * 4.5) * 2.5 * zoom);
    const fontSize = Math.max(12, Math.round(14 * zoom));
    this.placeEntityLabel(
      `quest:${npcId}:${glyph}`,
      glyph,
      Math.round(x),
      Math.round(y + bob),
      fill,
      fontSize,
      'ui-monospace, "Cascadia Mono", Consolas, monospace',
      Math.max(3.5, 4.2 * zoom)
    );
  }

  private placeEntityLabel(
    key: string,
    content: string,
    x: number,
    y: number,
    fill: string,
    fontSize: number,
    fontFamily: string,
    strokeWidth: number,
    pillOptions?: {
      readonly withPill?: boolean;
      readonly borderColor?: number;
    }
  ): void {
    this.activeEntityLabelKeys.add(key);
    const withPill = pillOptions?.withPill ?? false;
    const borderColor = pillOptions?.borderColor ?? 0xcfb682;

    let entry = this.entityLabelTexts.get(key);
    if (!entry) {
      const container = new Container();
      const pill = new Graphics({ roundPixels: true });
      const text = new Text({
        text: content,
        style: {
          fontFamily,
          fontSize,
          fontWeight: "900",
          fill,
          stroke: { color: "#09080c", width: strokeWidth, join: "round" },
          padding: 4,
        },
        anchor: 0.5,
        roundPixels: true,
      });
      container.addChild(pill, text);
      this.entityLabelGroup!.addChild(container);
      entry = { container, pill, text, lastPillSig: "" };
      this.entityLabelTexts.set(key, entry);
    } else {
      if (entry.text.text !== content) entry.text.text = content;
      if (entry.text.style.fontSize !== fontSize) entry.text.style.fontSize = fontSize;
      if (entry.text.style.fill !== fill) entry.text.style.fill = fill;
    }

    const pillSig = withPill ? `${content}:${fontSize}:${borderColor}` : "none";
    if (entry.lastPillSig !== pillSig) {
      entry.lastPillSig = pillSig;
      entry.pill.clear();
      if (withPill) {
        const padX = 7;
        const padY = 3;
        const textW = Math.max(24, Math.ceil(entry.text.width));
        const textH = Math.max(fontSize + 2, Math.ceil(entry.text.height));
        const boxW = textW + padX * 2;
        const boxH = textH + padY * 2;
        const radius = Math.min(6, Math.floor(boxH / 2));
        entry.pill
          .roundRect(Math.round(-boxW / 2), Math.round(-boxH / 2), boxW, boxH, radius)
          .fill({ color: 0x0b0d14, alpha: 0.78 })
          .stroke({ color: borderColor, alpha: 0.62, width: 1 });
        entry.pill.visible = true;
      } else {
        entry.pill.visible = false;
      }
    }

    const padX = withPill ? 7 : 4;
    const padY = withPill ? 3 : 2;
    const boxW = Math.max(24, Math.ceil(entry.text.width)) + padX * 2;
    const boxH = Math.max(fontSize + 2, Math.ceil(entry.text.height)) + padY * 2;
    const hudVisibility = computeWorldLabelHudVisibility(
      {
        left: x - boxW / 2,
        top: y - boxH / 2,
        right: x + boxW / 2,
        bottom: y + boxH / 2,
      },
      this.currentHudExclusionRects,
      {
        viewportWidth: this.lastVw > 0 ? this.lastVw : undefined,
        viewportHeight: this.lastVh > 0 ? this.lastVh : undefined,
      }
    );

    entry.container.visible = hudVisibility > 0.02;
    entry.container.alpha = hudVisibility;
    entry.container.position.set(x, y);
  }

  private pruneEntityLabels(): void {
    for (const [key, entry] of this.entityLabelTexts) {
      if (!this.activeEntityLabelKeys.has(key)) {
        entry.container.destroy({ children: true });
        this.entityLabelTexts.delete(key);
      }
    }
  }

  private emitIsometricFigure(
    kind: FigureKind,
    screenX: number,
    screenY: number,
    zoom: number,
    facing: FacingDirection,
    time: number,
    isActing = false,
    anim?: FigureDrawAnimOptions,
    zIndex = 1,
    entityInstanceId?: string,
    isMoving = false,
    shadowVec?: DirectionalShadowVector | null,
    readabilityBoost = 0
  ): void {
    const effectiveAction: boolean | EntitySpritePose =
      anim?.pose && anim.pose !== "idle" ? anim.pose : isActing;
    const actingActive =
      effectiveAction === true ||
      effectiveAction === "attack" ||
      effectiveAction === "cast";
    const primarySpec = resolveEntitySprite(kind, facing, effectiveAction);
    const primaryTex = this.atlas.getAssetTexture(primarySpec.key);
    const spec =
      !primaryTex && actingActive
        ? resolveEntitySprite(kind, facing, false)
        : primarySpec;
    const tex = primaryTex ?? this.atlas.getAssetTexture(spec.key);
    const animState = resolveAnimationState({
      pose: anim?.pose,
      isActing,
      isMoving,
    });
    const animEntityKey = resolveDirectionalAnimationEntityKey(kind, facing);
    const resolvedAnim = entityInstanceId
      ? this.animatedEntities.resolveClip(animEntityKey, animState)
      : null;
    const useAnimatedClip = Boolean(resolvedAnim && this.layers);
    const animBaseTex =
      useAnimatedClip && resolvedAnim
        ? this.atlas.getAssetTexture(resolvedAnim.assetKey)
        : null;

    const animOffsetX = (anim?.offsetX ?? 0) * zoom;
    const animOffsetY = (anim?.offsetY ?? 0) * zoom;
    const animRotation = anim?.rotation ?? 0;
    const scaleX = anim?.scaleX ?? 1;
    const scaleY = anim?.scaleY ?? 1;
    const spriteAlpha = anim?.alpha ?? 1;
    const dissolveProgress = anim?.dissolveProgress ?? 0;
    const hitFlashAlpha = anim?.hitFlashAlpha ?? 0;
    const hitFlashColor = anim?.hitFlashColor ?? "#ff665c";
    const telegraphAlpha = anim?.telegraphAlpha ?? 0;
    const telegraphColor = anim?.telegraphColor ?? "#ffd966";
    const summonProgress = anim?.summonProgress ?? null;

    const baseAnchorX = Math.round(screenX);
    const baseAnchorY = Math.round(screenY);
    const anchorX = Math.round(screenX + animOffsetX);
    const anchorY = Math.round(screenY + animOffsetY);

    let bobPx = 0;
    let shadowAlpha = 0.44;
    let shadowRx = 15 * zoom;
    if (kind === "lantern_wisp" || kind === "cinder_weaver") {
      bobPx = Math.floor((Math.sin(time * 4.0) * 3 - 4) * zoom);
      shadowAlpha = 0.28;
      shadowRx = 12 * zoom;
    } else if (actingActive || anim?.pose === "dead" || anim?.pose === "hit" || isMoving) {
      bobPx = 0;
    } else if (kind === "ironback_boar") {
      bobPx = Math.floor(Math.sin(time * 2.6) * 0.7 * zoom);
      shadowRx = 20 * zoom;
    } else if (kind === "ash_stalker" || kind === "bile_crawler") {
      bobPx = Math.floor(Math.sin(time * 3.0) * 0.7 * zoom);
      shadowRx = 19 * zoom;
    } else if (kind === "ash_golem" || kind === "obsidian_sentinel") {
      bobPx = Math.floor(Math.sin(time * 2.1) * 0.6 * zoom);
      shadowRx = kind === "obsidian_sentinel" ? 24 * zoom : 23 * zoom;
    } else if (kind === "clay_hound") {
      bobPx = Math.floor(Math.sin(time * 3.2) * 0.7 * zoom);
      shadowRx = 18 * zoom;
    } else if (kind === "gate_captain_varek" || kind === "arch_warden_malakor") {
      bobPx = Math.floor(Math.sin(time * 2.4) * 0.6 * zoom);
      shadowRx = 22 * zoom;
    } else {
      bobPx = Math.floor(Math.sin(time * 3.1) * 0.8 * zoom);
    }

    const gGround = this.entityGroundGraphics!;

    if (telegraphAlpha > 0.01) {
      const col = parseColorHex(telegraphColor, 0xffd966);
      const gTele = this.entityTelegraphGraphics!;
      const teleRing = computeSelectionRingRadii(22, zoom);
      gTele
        .ellipse(baseAnchorX, baseAnchorY, teleRing.rx, teleRing.ry)
        .fill({ color: col, alpha: Math.min(0.32, telegraphAlpha * 0.3) })
        .stroke({ color: col, alpha: Math.min(1, telegraphAlpha), width: Math.max(1.8, 2.8 * zoom) });
      this.entityTelegraphDirty = true;
    }

    const clampedAlpha = Math.max(0, Math.min(1, spriteAlpha));
    const drawH = Math.max(1, Math.round(spec.drawHeight * zoom));

    const activeAnimSprite =
      entityInstanceId && useAnimatedClip && resolvedAnim && animBaseTex && this.layers
        ? this.animatedEntities.acquireOrUpdate(
            entityInstanceId,
            resolvedAnim,
            animBaseTex,
            this.layers.ySortedEntitiesLayer,
            zIndex + 2
          )
        : null;

    const effectiveShadowAlpha =
      (spec.hasBakedShadow ? shadowAlpha * 0.58 : shadowAlpha) * clampedAlpha;

    // Preserve foot-locked crispness: baked 4-frame idle strips already carry torso breathing / hover motion.
    const effectiveBobPx =
      activeAnimSprite && resolvedAnim && resolvedAnim.clip.frameCount > 1
        ? 0
        : bobPx;

    // Charcoal ash desaturation tint during death dissolve
    let bodyTint = 0xffffff;
    if (dissolveProgress > 0.01) {
      const c = Math.max(0.38, 1 - dissolveProgress * 0.62);
      const r = Math.round(255 * c);
      const gCol = Math.round(255 * c * 0.94);
      const b = Math.round(255 * c * 0.9);
      bodyTint = (r << 16) | (gCol << 8) | b;
    }

    if (activeAnimSprite && resolvedAnim) {
      const targetHeight = resolvedAnim.entry.drawHeight ?? spec.drawHeight;
      const scale =
        (targetHeight * zoom) / Math.max(1, resolvedAnim.clip.frameHeight);
      const footLift = Math.round(
        (resolvedAnim.entry.feetOffsetY ?? spec.feetOffsetY) * zoom
      );
      const flipX = spec.flipX;

      this.emitContactShadow(
        anchorX,
        baseAnchorY,
        shadowRx * scaleX,
        zoom,
        effectiveShadowAlpha,
        zIndex,
        2,
        shadowVec
      );

      if (kind === "lantern_wisp" || kind === "cinder_weaver") {
        const haloSize = Math.round(56 * zoom);
        const haloY = Math.round(anchorY - drawH * 0.36 + effectiveBobPx);
        const haloTex =
          kind === "cinder_weaver"
            ? this.atlas.getCinderWeaverGlowTexture()
            : this.atlas.getWispGlowTexture();
        const halo = this.entitySpritePool!.acquire(haloTex, zIndex + 1);
        halo.anchor.set(0.5, 0.5);
        halo.position.set(anchorX, haloY);
        halo.width = haloSize;
        halo.height = haloSize;
        halo.alpha = clampedAlpha * 0.78;
      } else if (kind === "obsidian_sentinel") {
        const auraRing = computeSelectionRingRadii(22, zoom);
        gGround
          .ellipse(anchorX, baseAnchorY, auraRing.rx, auraRing.ry)
          .stroke({
            color: 0x6bf4ff,
            alpha: 0.48 * clampedAlpha,
            width: Math.max(1.2, 2 * zoom),
          });
        this.entityGroundDirty = true;
      }

      const drawY = Math.round(anchorY + footLift + effectiveBobPx);
      const drawScaleX = (flipX ? -scaleX : scaleX) * scale;
      const drawScaleY = scaleY * scale;
      activeAnimSprite.position.set(anchorX, drawY);
      activeAnimSprite.scale.set(drawScaleX, drawScaleY);
      activeAnimSprite.rotation = animRotation;
      activeAnimSprite.tint = bodyTint;
      activeAnimSprite.alpha = clampedAlpha;

      this.emitActorReadabilityLift(
        activeAnimSprite.texture,
        resolvedAnim.entry.anchorX,
        resolvedAnim.entry.anchorY,
        anchorX,
        drawY,
        drawScaleX,
        drawScaleY,
        animRotation,
        clampedAlpha * (1 - dissolveProgress),
        readabilityBoost
      );

      if (hitFlashAlpha > 0.02) {
        const flashTint = parseColorHex(hitFlashColor, 0xffffff);
        const flashSp = this.entitySpritePool!.acquire(activeAnimSprite.texture, zIndex + 3);
        flashSp.anchor.set(resolvedAnim.entry.anchorX, resolvedAnim.entry.anchorY);
        flashSp.position.set(anchorX, drawY);
        flashSp.scale.set(drawScaleX, drawScaleY);
        flashSp.rotation = animRotation;
        flashSp.tint = flashTint;
        flashSp.blendMode = this.currentUseAdditiveVfx ? "add" : "screen";
        flashSp.alpha = Math.max(0, Math.min(1, hitFlashAlpha * clampedAlpha));
      }
    } else if (tex) {
      const scale = (spec.drawHeight * zoom) / Math.max(1, tex.height);
      const footLift = Math.round(spec.feetOffsetY * zoom);

      this.emitContactShadow(
        anchorX,
        baseAnchorY,
        shadowRx * scaleX,
        zoom,
        effectiveShadowAlpha,
        zIndex,
        2,
        shadowVec
      );

      if (kind === "lantern_wisp" || kind === "cinder_weaver") {
        const haloSize = Math.round(56 * zoom);
        const haloY = Math.round(anchorY - drawH * 0.36 + bobPx);
        const haloTex =
          kind === "cinder_weaver"
            ? this.atlas.getCinderWeaverGlowTexture()
            : this.atlas.getWispGlowTexture();
        const halo = this.entitySpritePool!.acquire(haloTex, zIndex + 1);
        halo.anchor.set(0.5, 0.5);
        halo.position.set(anchorX, haloY);
        halo.width = haloSize;
        halo.height = haloSize;
        halo.alpha = clampedAlpha * 0.78;
      } else if (kind === "obsidian_sentinel") {
        const auraRing = computeSelectionRingRadii(22, zoom);
        gGround
          .ellipse(anchorX, baseAnchorY, auraRing.rx, auraRing.ry)
          .stroke({
            color: 0x6bf4ff,
            alpha: 0.48 * clampedAlpha,
            width: Math.max(1.2, 2 * zoom),
          });
        this.entityGroundDirty = true;
      }

      const drawY = Math.round(anchorY + footLift + bobPx);
      const drawScaleX = (spec.flipX ? -scaleX : scaleX) * scale;
      const drawScaleY = scaleY * scale;
      const sp = this.entitySpritePool!.acquire(tex, zIndex + 2);
      sp.anchor.set(0.5, 1);
      sp.position.set(anchorX, drawY);
      sp.scale.set(drawScaleX, drawScaleY);
      sp.rotation = animRotation;
      sp.tint = bodyTint;
      sp.alpha = clampedAlpha;

      this.emitActorReadabilityLift(
        tex,
        0.5,
        1,
        anchorX,
        drawY,
        drawScaleX,
        drawScaleY,
        animRotation,
        clampedAlpha * (1 - dissolveProgress),
        readabilityBoost
      );

      // Hit-flash additive GPU overlay
      if (hitFlashAlpha > 0.02) {
        const flashTint = parseColorHex(hitFlashColor, 0xffffff);
        const flashSp = this.entitySpritePool!.acquire(tex, zIndex + 3);
        flashSp.anchor.set(0.5, 1);
        flashSp.position.set(anchorX, drawY);
        flashSp.scale.set(drawScaleX, drawScaleY);
        flashSp.rotation = animRotation;
        flashSp.tint = flashTint;
        flashSp.blendMode = this.currentUseAdditiveVfx ? "add" : "screen";
        flashSp.alpha = Math.max(0, Math.min(1, hitFlashAlpha * clampedAlpha));
      }
    } else {
      // Fallback silhouette sprite while PNG loads
      this.emitContactShadow(
        anchorX,
        baseAnchorY,
        shadowRx * scaleX,
        zoom,
        shadowAlpha * clampedAlpha,
        zIndex,
        2,
        shadowVec
      );

      const drawY = Math.round(anchorY + bobPx);
      const fbTex = this.atlas.getFallbackSilhouetteTexture(kind);
      const sp = this.entitySpritePool!.acquire(fbTex, zIndex + 2);
      sp.anchor.set(0.5, 74 / 84);
      sp.position.set(anchorX, drawY);
      sp.scale.set(scaleX * zoom, scaleY * zoom);
      sp.alpha = clampedAlpha;
      if (hitFlashAlpha > 0.02) {
        sp.tint = parseColorHex(hitFlashColor, 0xff665c);
      }

      this.emitActorReadabilityLift(
        fbTex,
        0.5,
        74 / 84,
        anchorX,
        drawY,
        scaleX * zoom,
        scaleY * zoom,
        0,
        clampedAlpha * (1 - dissolveProgress),
        readabilityBoost
      );
    }

    if (summonProgress !== null) {
      const alpha = Math.max(0, 1 - summonProgress * summonProgress);
      const baseRx = (18 + summonProgress * 14) * zoom;
      const baseRy = baseRx * 0.48;
      const gSummon = this.vfxAdditiveGraphics!;
      this.vfxAdditiveGraphicsDirty = true;
      gSummon
        .ellipse(baseAnchorX, baseAnchorY, baseRx, baseRy)
        .stroke({ color: 0x6eeee6, alpha: alpha * 0.95, width: Math.max(1.5, 2.8 * zoom) });
      gSummon
        .ellipse(baseAnchorX, baseAnchorY, baseRx * 0.65, baseRy * 0.65)
        .stroke({ color: 0xffda6c, alpha: alpha * 0.85, width: Math.max(1.2, 2 * zoom) });
      const scanY = baseAnchorY - summonProgress * drawH * 0.92;
      const scanRx = (16 - summonProgress * 5) * zoom;
      gSummon
        .ellipse(baseAnchorX, scanY, scanRx, scanRx * 0.42)
        .stroke({ color: 0x9cfff8, alpha, width: Math.max(1.6, 2.6 * zoom) });
    }
  }

  private renderVfxLayer(
    options: IsoRenderOptions,
    camera: CameraState,
    vw: number,
    vh: number,
    hw: number,
    hh: number,
    zoom: number,
    profile: ResolvedEffectsProfile
  ): void {
    const g = this.vfxGraphics!;
    const gAdd = this.vfxAdditiveGraphics!;
    const gDust = this.footstepDustGraphics!;
    const pool = this.vfxSpritePool!;
    const additiveMode: BLEND_MODES = profile.useAdditiveVfx ? "add" : "screen";
    const screenMode: BLEND_MODES = "screen";

    // Pooled low-opacity footstep dust puffs (eventMode = "none", skipped under Effects: Reduced)
    if (options.walkMotion && profile.quality === "high") {
      const dustPool: readonly FootstepDustPuff[] = options.walkMotion.getDustPool();
      for (let i = 0; i < dustPool.length; i++) {
        const puff = dustPool[i];
        if (!puff.active || puff.alpha <= 0.01) continue;
        const base = gridToScreen(puff.gx, puff.gy, camera, vw, vh);
        const px = base.sx + puff.ox * zoom;
        const py = base.sy + puff.oy * zoom;
        const rx = Math.max(1.5, puff.radius * zoom);
        gDust
          .ellipse(px, py, rx, rx * 0.56)
          .fill({ color: 0xcbc2b4, alpha: puff.alpha });
        this.footstepDustDirty = true;
      }
    }

    // Legacy spellVfx
    for (let i = 0; i < options.spellVfx.length; i++) {
      this.vfxAdditiveGraphicsDirty = true;
      const fx = options.spellVfx[i];
      const fxBlend =
        fx.vfx === "heal_shimmer" || fx.vfx === "ward_shield"
          ? screenMode
          : additiveMode;
      this.renderLegacySpellVfx(gAdd, pool, fx, options.nowMs, camera, vw, vh, hw, hh, zoom, fxBlend);
    }

    // Combat animation timeline sweeps, projectiles, bursts, particles & ash-dissolve embers
    const combatAnim = options.combatAnim;
    if (combatAnim) {
      if (combatAnim.sweeps.length > 0) {
        this.vfxAdditiveGraphicsDirty = true;
        for (let i = 0; i < combatAnim.sweeps.length; i++) {
          this.renderCombatSweep(gAdd, combatAnim.sweeps[i], camera, vw, vh, zoom);
        }
      }
      for (let i = 0; i < combatAnim.projectiles.length; i++) {
        const proj = combatAnim.projectiles[i];
        const isPhysical = proj.style === "crossbow_bolt";
        if (isPhysical) {
          this.vfxGraphicsDirty = true;
        } else {
          this.vfxAdditiveGraphicsDirty = true;
        }
        this.renderCombatProjectile(
          isPhysical ? g : gAdd,
          pool,
          proj,
          camera,
          vw,
          vh,
          zoom,
          isPhysical ? "normal" : additiveMode,
          profile.useVfxBloomHalos && !isPhysical
        );
      }
      for (let i = 0; i < combatAnim.vfxBursts.length; i++) {
        const burst = combatAnim.vfxBursts[i];
        const isSoftScreen =
          burst.style === "heal_shimmer" || burst.style === "ward_shield";
        this.vfxAdditiveGraphicsDirty = true;
        this.renderCombatVfxBurst(
          gAdd,
          pool,
          burst,
          camera,
          vw,
          vh,
          zoom,
          hw,
          isSoftScreen ? screenMode : additiveMode,
          profile.useVfxBloomHalos
        );
      }
      if (combatAnim.particles.length > 0) {
        this.vfxAdditiveGraphicsDirty = true;
        for (let i = 0; i < combatAnim.particles.length; i++) {
          this.renderCombatParticle(gAdd, combatAnim.particles[i], camera, vw, vh, zoom);
        }
      }
      for (let i = 0; i < combatAnim.ashParticles.length; i++) {
        const ap = combatAnim.ashParticles[i];
        if (!ap.active || ap.alpha <= 0.01) continue;
        if (ap.isEmber) {
          this.vfxAdditiveGraphicsDirty = true;
          this.renderAshDissolveParticle(gAdd, ap, camera, vw, vh, zoom);
        } else {
          this.vfxGraphicsDirty = true;
          this.renderAshDissolveParticle(g, ap, camera, vw, vh, zoom);
        }
      }
    }
  }

  private renderLegacySpellVfx(
    g: Graphics,
    pool: SpritePool,
    fx: SpellVfxEvent,
    nowMs: number,
    camera: CameraState,
    vw: number,
    vh: number,
    hw: number,
    hh: number,
    zoom: number,
    blendMode: BLEND_MODES
  ): void {
    const age = nowMs - fx.startedAt;
    if (age < 0 || age > fx.durationMs) return;
    const t = age / fx.durationMs;
    const from = gridToScreen(fx.fromGx, fx.fromGy, camera, vw, vh);
    const to = gridToScreen(fx.toGx, fx.toGy, camera, vw, vh);
    const vfxKey = getVfxAssetKey(fx.vfx);
    const vfxTex = vfxKey ? this.atlas.getAssetTexture(vfxKey) : null;

    if (fx.vfx === "ember_bolt") {
      const fx0 = from.sx;
      const fy0 = from.sy - 36 * zoom;
      const fx1 = to.sx;
      const fy1 = to.sy - 32 * zoom;
      const travel = Math.min(1, t / 0.72);
      const px = fx0 + (fx1 - fx0) * travel;
      const py = fy0 + (fy1 - fy0) * travel;

      if (vfxTex) {
        if (t < 0.76) {
          const sp = pool.acquire(vfxTex);
          sp.anchor.set(0.5, 0.5);
          sp.position.set(Math.floor(px), Math.floor(py));
          sp.rotation = Math.atan2(fy1 - fy0, fx1 - fx0);
          const boltSize = Math.floor(46 * zoom);
          sp.width = boltSize;
          sp.height = boltSize;
          sp.blendMode = blendMode;
        }
        const burstTex = this.atlas.getAssetTexture(FIRE_BURST_VFX_KEY);
        if (t >= 0.62 && burstTex) {
          const bt = (t - 0.62) / 0.38;
          const sp = pool.acquire(burstTex);
          sp.anchor.set(0.5, 0.5);
          sp.position.set(Math.floor(fx1), Math.floor(fy1));
          const burstSize = Math.floor((36 + bt * 56) * zoom);
          sp.width = burstSize;
          sp.height = burstSize;
          sp.alpha = Math.max(0, 1 - bt);
          sp.blendMode = blendMode;
        }
      } else {
        const tailT = Math.max(0, travel - 0.34);
        const tx = fx0 + (fx1 - fx0) * tailT;
        const ty = fy0 + (fy1 - fy0) * tailT;
        g.moveTo(tx, ty)
          .lineTo(px, py)
          .stroke({ color: 0xffa644, alpha: 0.85, width: Math.max(2, 4.5 * zoom), cap: "round" });
        g.circle(px, py, Math.max(2.5, 5 * zoom)).fill(0xfff1b8);
        if (t >= 0.65) {
          const bt = (t - 0.65) / 0.35;
          g.circle(fx1, fy1, (8 + bt * 24) * zoom).stroke({
            color: 0xffa842,
            alpha: 1 - bt,
            width: 2.5 * zoom,
          });
        }
      }
    } else if (fx.vfx === "arcane_pulse") {
      const alpha = 1 - t;
      if (vfxTex) {
        const span = Math.floor(hw * 2 * (0.85 + t * (fx.aoeRadius + 0.65)));
        const sp = pool.acquire(vfxTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy));
        sp.width = span;
        sp.height = Math.max(1, Math.floor(span * 0.56));
        sp.alpha = Math.max(0, alpha);
        sp.blendMode = blendMode;
      } else {
        const scale = 0.35 + t * (fx.aoeRadius + 0.9);
        drawDiamondPath(g, to.sx, to.sy, hw * scale * 1.45, hh * scale * 1.45);
        g.fill({ color: 0xb05eff, alpha: alpha * 0.25 }).stroke({
          color: 0xe8a6ff,
          alpha,
          width: Math.max(1.5, 3 * zoom * (1 - t * 0.4)),
        });
      }
    } else if (fx.vfx === "heal_shimmer") {
      const alpha = 1 - t * t;
      if (vfxTex) {
        const size = Math.floor((56 + t * 20) * zoom);
        const sp = pool.acquire(vfxTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy - (28 + t * 38) * zoom));
        sp.width = size;
        sp.height = size;
        sp.alpha = Math.max(0, alpha);
        sp.blendMode = blendMode;
      } else {
        const ringY = to.sy - t * 34 * zoom;
        g.ellipse(to.sx, ringY, (16 + t * 8) * zoom, (8 + t * 4) * zoom).stroke({
          color: 0x74f09c,
          alpha,
          width: Math.max(1.5, 2.5 * zoom),
        });
      }
    } else if (fx.vfx === "ward_shield") {
      const alpha = 1 - t * t;
      if (vfxTex) {
        const size = Math.floor((48 + t * 34) * zoom);
        const sp = pool.acquire(vfxTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy - 36 * zoom));
        sp.width = size;
        sp.height = size;
        sp.alpha = Math.max(0, alpha);
        sp.blendMode = blendMode;
      } else {
        g.ellipse(to.sx, to.sy - 18 * zoom, (15 + t * 12) * zoom, (20 + t * 10) * zoom).stroke({
          color: 0x7ed6ff,
          alpha,
          width: Math.max(1.8, 3 * zoom * (1 - t * 0.4)),
        });
      }
    } else if (fx.vfx === "blight_dart") {
      const fx0 = from.sx;
      const fy0 = from.sy - 36 * zoom;
      const fx1 = to.sx;
      const fy1 = to.sy - 28 * zoom;
      const travel = Math.min(1, t / 0.56);
      const px = fx0 + (fx1 - fx0) * travel;
      const py = fy0 + (fy1 - fy0) * travel - Math.sin(travel * Math.PI) * 12 * zoom;
      if (t < 0.62) {
        const tailT = Math.max(0, travel - 0.28);
        g.moveTo(fx0 + (fx1 - fx0) * tailT, fy0 + (fy1 - fy0) * tailT)
          .lineTo(px, py)
          .stroke({ color: 0x94f27c, alpha: 0.85, width: Math.max(2, 3 * zoom) });
        g.circle(px, py, Math.max(2.5, 4 * zoom)).fill(0xdcffaa);
      }
      if (vfxTex && t >= 0.42) {
        const bt = (t - 0.42) / 0.58;
        const size = Math.floor((42 + bt * 34) * zoom);
        const sp = pool.acquire(vfxTex);
        sp.anchor.set(0.5, 1);
        sp.position.set(Math.floor(fx1), Math.floor(to.sy + 6 * zoom));
        sp.width = size;
        sp.height = size;
        sp.alpha = Math.max(0, 1 - bt * bt);
        sp.blendMode = blendMode;
      }
    } else {
      const alpha = 1 - t;
      g.arc(
        to.sx,
        to.sy - 32 * zoom,
        22 * zoom,
        -Math.PI * 0.75 + t * 0.6,
        Math.PI * 0.15 + t * 0.6
      ).stroke({ color: 0xffe2a8, alpha, width: Math.max(2, 3 * zoom) });
    }
  }

  private renderCombatProjectile(
    g: Graphics,
    pool: SpritePool,
    proj: ActiveProjectile,
    camera: CameraState,
    vw: number,
    vh: number,
    zoom: number,
    blendMode: BLEND_MODES,
    emitBloomHalo = false
  ): void {
    const from = gridToScreen(proj.fromGx, proj.fromGy, camera, vw, vh);
    const to = gridToScreen(proj.toGx, proj.toGy, camera, vw, vh);
    const muzzleOff = (proj.muzzleOffsetPx ?? 0) * zoom;
    const fx0 = from.sx + Math.cos(proj.angleRad) * muzzleOff;
    const fy0 = from.sy - 34 * zoom + Math.sin(proj.angleRad) * muzzleOff * 0.6;
    const fx1 = to.sx;
    const fy1 = to.sy - 30 * zoom;
    const t = proj.progress;
    const arcLift = Math.sin(t * Math.PI) * proj.arcHeightPx * zoom;
    const px = fx0 + (fx1 - fx0) * t;
    const py = fy0 + (fy1 - fy0) * t - arcLift;

    const tailT = Math.max(0, t - (proj.style === "crossbow_bolt" ? 0.28 : 0.34));
    const tailLift = Math.sin(tailT * Math.PI) * proj.arcHeightPx * zoom;
    const tx = fx0 + (fx1 - fx0) * tailT;
    const ty = fy0 + (fy1 - fy0) * tailT - tailLift;
    const angle = Math.atan2(py - ty || fy1 - fy0, px - tx || fx1 - fx0);

    if (proj.style === "crossbow_bolt") {
      // Faint tapered slipstream trail behind high-speed bolt
      g.moveTo(tx, ty)
        .lineTo(px, py)
        .stroke({ color: 0xeaf2fc, alpha: 0.36, width: Math.max(1.2, 2.0 * zoom), cap: "round" });
      const midT = Math.max(0, t - 0.12);
      const mx = fx0 + (fx1 - fx0) * midT;
      const my = fy0 + (fy1 - fy0) * midT - Math.sin(midT * Math.PI) * proj.arcHeightPx * zoom;
      g.moveTo(mx, my)
        .lineTo(px, py)
        .stroke({ color: 0xfff5d6, alpha: 0.58, width: Math.max(1.0, 1.4 * zoom), cap: "round" });

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const rotX = (lx: number, ly: number) => px + lx * cos - ly * sin;
      const rotY = (lx: number, ly: number) => py + lx * sin + ly * cos;

      g.moveTo(rotX(-12 * zoom, 0), rotY(-12 * zoom, 0))
        .lineTo(rotX(7 * zoom, 0), rotY(7 * zoom, 0))
        .stroke({ color: 0xcfd8e3, width: Math.max(1.8, 2.6 * zoom) });

      g.poly([
        rotX(10 * zoom, 0),
        rotY(10 * zoom, 0),
        rotX(4 * zoom, -3 * zoom),
        rotY(4 * zoom, -3 * zoom),
        rotX(4 * zoom, 3 * zoom),
        rotY(4 * zoom, 3 * zoom),
      ]).fill(0xffffff);

      g.moveTo(rotX(-10 * zoom, 0), rotY(-10 * zoom, 0))
        .lineTo(rotX(-14 * zoom, -3.5 * zoom), rotY(-14 * zoom, -3.5 * zoom))
        .moveTo(rotX(-10 * zoom, 0), rotY(-10 * zoom, 0))
        .lineTo(rotX(-14 * zoom, 3.5 * zoom), rotY(-14 * zoom, 3.5 * zoom))
        .stroke({ color: 0xf2c15a, width: Math.max(1.2, 1.6 * zoom) });
      return;
    }

    const trailHex = parseColorHex(proj.trailColor, 0xffa644);
    g.moveTo(tx, ty)
      .lineTo(px, py)
      .stroke({
        color: trailHex,
        alpha: 0.78,
        width: Math.max(2, (proj.style === "blight_dart" ? 3 : 4.2) * zoom),
        cap: "round",
      });

    if (emitBloomHalo) {
      const bloom = pool.acquire(this.atlas.getSoftCircleTexture());
      bloom.anchor.set(0.5, 0.5);
      bloom.position.set(Math.floor(px), Math.floor(py));
      const bloomSize = Math.floor(54 * zoom);
      bloom.width = bloomSize;
      bloom.height = bloomSize;
      bloom.tint = parseColorHex(proj.color, 0xffa644);
      bloom.blendMode = "add";
      bloom.alpha = 0.42;
    }

    const spriteTex = proj.spriteKey ? this.atlas.getAssetTexture(proj.spriteKey) : null;
    if (spriteTex) {
      const size = Math.floor((proj.style === "lantern_bolt" ? 38 : 46) * zoom);
      const sp = pool.acquire(spriteTex);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(Math.floor(px), Math.floor(py));
      sp.rotation = angle;
      sp.width = size;
      sp.height = size;
      sp.blendMode = blendMode;

      if (proj.style === "lantern_bolt") {
        g.circle(px, py, Math.max(3, 5.5 * zoom)).fill({ color: 0x82fff6, alpha: 0.72 });
      }
      return;
    }

    g.circle(px, py, Math.max(3, 5.2 * zoom)).fill(parseColorHex(proj.color, 0xffa644));
    g.circle(px, py, Math.max(1.6, 2.5 * zoom)).fill(0xffffff);
  }

  private renderCombatVfxBurst(
    g: Graphics,
    pool: SpritePool,
    burst: ActiveVfxBurst,
    camera: CameraState,
    vw: number,
    vh: number,
    zoom: number,
    hw: number,
    blendMode: BLEND_MODES,
    emitBloomHalo = false
  ): void {
    const t = burst.progress;
    const alpha = Math.max(0, 1 - t * t);
    const to = gridToScreen(burst.gx, burst.gy, camera, vw, vh);
    const from = gridToScreen(burst.fromGx, burst.fromGy, camera, vw, vh);
    const impactAngle = Math.atan2(to.sy - from.sy, to.sx - from.sx);
    const cx = to.sx;
    const cy = to.sy - 30 * zoom;
    const primaryTex = burst.spriteKey ? this.atlas.getAssetTexture(burst.spriteKey) : null;
    const accentTex = burst.accentSpriteKey
      ? this.atlas.getAssetTexture(burst.accentSpriteKey)
      : null;

    if (emitBloomHalo) {
      const bloom = pool.acquire(this.atlas.getSoftCircleTexture());
      bloom.anchor.set(0.5, 0.5);
      bloom.position.set(Math.floor(cx), Math.floor(cy));
      const bloomSize = Math.floor((64 + t * 52) * zoom);
      bloom.width = bloomSize;
      bloom.height = bloomSize;
      bloom.tint = parseColorHex(burst.color, 0xffb85c);
      bloom.blendMode = "add";
      bloom.alpha = Math.max(0, (1 - t) * 0.45);
    }

    if (primaryTex) {
      if (
        burst.style === "arcane_pulse" ||
        burst.style === "boss_arcane_ash" ||
        burst.style === "spectral_burst"
      ) {
        const span = Math.floor(
          hw *
            2 *
            (0.75 +
              t *
                (burst.aoeRadius > 0
                  ? burst.aoeRadius + 0.7
                  : burst.style === "boss_arcane_ash"
                    ? 1.15
                    : 0.65))
        );
        const sp = pool.acquire(primaryTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy - 6 * zoom));
        sp.width = span;
        sp.height = Math.max(1, Math.floor(span * 0.56));
        sp.alpha = alpha;
        sp.blendMode = blendMode;
      } else if (burst.style === "heal_shimmer" || burst.style === "summon_ring") {
        const size = Math.floor((52 + t * 22) * zoom);
        const sp = pool.acquire(primaryTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy - (26 + t * 34) * zoom));
        sp.width = size;
        sp.height = size;
        sp.alpha = alpha;
        sp.blendMode = blendMode;
      } else if (burst.style === "ward_shield") {
        const size = Math.floor((48 + t * 32) * zoom);
        const sp = pool.acquire(primaryTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy - 36 * zoom));
        sp.width = size;
        sp.height = size;
        sp.alpha = alpha;
        sp.blendMode = blendMode;
      } else if (burst.style === "blight_burst") {
        const size = Math.floor((42 + t * 34) * zoom);
        const sp = pool.acquire(primaryTex);
        sp.anchor.set(0.5, 1);
        sp.position.set(Math.floor(to.sx), Math.floor(to.sy + 6 * zoom));
        sp.width = size;
        sp.height = size;
        sp.alpha = alpha;
        sp.blendMode = blendMode;
      } else {
        const size = Math.floor((38 + t * 58) * zoom);
        const sp = pool.acquire(primaryTex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.floor(cx), Math.floor(cy));
        sp.width = size;
        sp.height = size;
        sp.alpha = Math.max(0, 1 - t);
        sp.blendMode = blendMode;
      }
    }

    if (accentTex) {
      const size = Math.floor((36 + t * 52) * zoom);
      const sp = pool.acquire(accentTex);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(Math.floor(cx), Math.floor(cy));
      sp.width = size;
      sp.height = size;
      sp.alpha = Math.max(0, (1 - t) * 0.85);
      sp.blendMode = blendMode;
    }

    const col1 = parseColorHex(burst.color, 0xffe2a8);
    const col2 = parseColorHex(burst.secondaryColor, 0xff9b4a);

    if (
      burst.style === "melee_slash" ||
      burst.style === "metallic_sparks" ||
      burst.style === "boss_cleave" ||
      burst.style === "boss_arcane_ash"
    ) {
      const isBoss = burst.style === "boss_cleave" || burst.style === "boss_arcane_ash";
      const radius = (isBoss ? 30 : 22) * zoom;
      const sweepStart = impactAngle - Math.PI * 0.65 + t * 0.45;
      const sweepEnd = impactAngle + Math.PI * 0.35 + t * 0.45;
      g.arc(cx, cy, radius, sweepStart, sweepEnd).stroke({
        color: col1,
        alpha,
        width: Math.max(2, (isBoss ? 5.2 : 3.2) * zoom * (1 - t * 0.45)),
        cap: "round",
      });
      if (isBoss || burst.style === "metallic_sparks") {
        g.arc(cx, cy, radius * 0.72, sweepStart + 0.15, sweepEnd - 0.1).stroke({
          color: col2,
          alpha,
          width: Math.max(1.5, 2.2 * zoom),
          cap: "round",
        });
      }
    } else if (burst.style === "thrust_pierce") {
      // Narrow linear metallic thrust flash strictly along impactAngle (never a curved slash)
      const ux = Math.cos(impactAngle);
      const uy = Math.sin(impactAngle);
      const px = -uy;
      const py = ux;
      const halfLen = (12 + t * 18) * zoom;
      const halfW = Math.max(1.4, (3.8 * (1 - t * 0.55)) * zoom);
      g.poly([
        cx + ux * halfLen,
        cy + uy * halfLen,
        cx + px * halfW,
        cy + py * halfW,
        cx - ux * (halfLen * 0.65),
        cy - uy * (halfLen * 0.65),
        cx - px * halfW,
        cy - py * halfW,
      ]).fill({ color: 0xffffff, alpha: alpha * 0.9 });
      g.moveTo(cx - ux * halfLen * 0.7, cy - uy * halfLen * 0.7)
        .lineTo(cx + ux * (halfLen * 1.15), cy + uy * (halfLen * 1.15))
        .stroke({
          color: col1,
          alpha,
          width: Math.max(1.8, 3.0 * zoom * (1 - t * 0.45)),
          cap: "round",
        });
      // Crisp metallic contact cross-spark
      const sparkR = (5 + t * 10) * zoom;
      g.moveTo(cx + px * sparkR, cy + py * sparkR)
        .lineTo(cx - px * sparkR, cy - py * sparkR)
        .stroke({ color: col2, alpha: alpha * 0.85, width: Math.max(1.2, 1.8 * zoom) });
    } else if (burst.style === "claw_slash") {
      for (let s = -1; s <= 1; s++) {
        const off = s * 6 * zoom;
        const len = (10 + t * 14) * zoom;
        g.moveTo(cx - len + off, cy - len * 0.7 + off * 0.5).lineTo(
          cx + len + off,
          cy + len * 0.7 + off * 0.5
        );
      }
      g.stroke({
        color: col1,
        alpha,
        width: Math.max(1.6, 2.6 * zoom * (1 - t * 0.35)),
        cap: "round",
      });
    } else if (burst.style === "bolt_impact") {
      const r = (6 + t * 18) * zoom;
      g.moveTo(cx - r, cy)
        .lineTo(cx + r, cy)
        .moveTo(cx, cy - r * 0.75)
        .lineTo(cx, cy + r * 0.75)
        .stroke({ color: col1, alpha, width: Math.max(1.5, 2.4 * zoom) });
    } else if (
      burst.style === "hammer_slam" ||
      burst.style === "ash_shockwave" ||
      burst.style === "dust_impact"
    ) {
      const isShock =
        burst.style === "ash_shockwave" || burst.style === "hammer_slam";
      const expand = 0.42 + t * (isShock ? 1.45 : 0.95);
      const hh = (HALF_TILE_H / HALF_TILE_W) * hw;
      g.ellipse(to.sx, to.sy, hw * expand, hh * expand).stroke({
        color: col1,
        alpha,
        width: Math.max(2, (isShock ? 3.8 : 3.0) * zoom * (1 - t * 0.4)),
      });
      if (isShock) {
        g.ellipse(to.sx, to.sy, hw * expand * 0.62, hh * expand * 0.62).stroke({
          color: col2,
          alpha: alpha * 0.9,
          width: Math.max(1.4, 2.4 * zoom),
        });
        // Ground impact dust ring fill pulsing outward on slam
        g.ellipse(to.sx, to.sy, hw * expand * 0.82, hh * expand * 0.82).fill({
          color: col2,
          alpha: alpha * 0.16,
        });
      }
    } else if (!primaryTex) {
      const rx = (14 + t * (burst.aoeRadius > 0 ? hw * 1.4 : 20)) * zoom;
      g.ellipse(to.sx, to.sy - 12 * zoom, rx, rx * 0.52).stroke({
        color: col1,
        alpha,
        width: Math.max(1.6, 2.8 * zoom),
      });
    }
  }

  private renderCombatSweep(
    g: Graphics,
    sweep: ActiveCombatSweep,
    camera: CameraState,
    vw: number,
    vh: number,
    zoom: number
  ): void {
    const t = sweep.progress;
    const alpha = Math.max(0, Math.sin(t * Math.PI) * (1 - t * 0.35));
    if (alpha <= 0.02) return;

    const from = gridToScreen(sweep.fromGx, sweep.fromGy, camera, vw, vh);
    const to = gridToScreen(sweep.toGx, sweep.toGy, camera, vw, vh);
    const blendFactor = sweep.style === "slash_arc" ? 0.52 : 0.24;
    const cx = from.sx + (to.sx - from.sx) * blendFactor;
    const cy = from.sy + (to.sy - from.sy) * blendFactor - 30 * zoom;
    const colPrimary = parseColorHex(sweep.color, 0xffe2a8);
    const colSecondary = parseColorHex(sweep.secondaryColor, 0xffa644);
    const radius = sweep.radiusPx * zoom * (0.85 + t * 0.25);

    if (sweep.style === "thrust_streak") {
      // Narrow tapered linear metallic halberd/spear thrust streak along exact vector (NEVER a wide curved arc)
      const ux = Math.cos(sweep.angleRad);
      const uy = Math.sin(sweep.angleRad);
      const px = -uy;
      const py = ux;
      const originX = from.sx + (to.sx - from.sx) * (0.2 + t * 0.38);
      const originY = from.sy - 31 * zoom + (to.sy - from.sy) * (0.2 + t * 0.38);
      const forwardLen = (18 + t * 24) * zoom;
      const backLen = (16 - t * 6) * zoom;
      const halfW = Math.max(1.5, (4.0 * (1 - t * 0.55)) * zoom);

      g.poly([
        originX + ux * forwardLen,
        originY + uy * forwardLen,
        originX + px * halfW,
        originY + py * halfW,
        originX - ux * backLen,
        originY - uy * backLen,
        originX - px * halfW,
        originY - py * halfW,
      ]).fill({ color: colSecondary, alpha: alpha * 0.72 });

      const coreW = Math.max(1, halfW * 0.48);
      g.poly([
        originX + ux * (forwardLen * 1.06),
        originY + uy * (forwardLen * 1.06),
        originX + px * coreW,
        originY + py * coreW,
        originX - ux * (backLen * 0.72),
        originY - uy * (backLen * 0.72),
        originX - px * coreW,
        originY - py * coreW,
      ]).fill({ color: 0xffffff, alpha: alpha * 0.94 });
    } else if (sweep.style === "bowstring_puff") {
      // Subtle crisp crossbow muzzle/string puff at release point
      const ux = Math.cos(sweep.angleRad);
      const uy = Math.sin(sweep.angleRad);
      const px = -uy;
      const py = ux;
      const mx = from.sx + ux * 18 * zoom;
      const my = from.sy - 34 * zoom + uy * 11 * zoom;
      const puffR = (4 + t * 10) * zoom;
      g.ellipse(mx, my, puffR, puffR * 0.65).stroke({
        color: colPrimary,
        alpha: alpha * 0.62,
        width: Math.max(1.2, 2.0 * zoom * (1 - t * 0.5)),
      });
      const wing = (5 + t * 7) * zoom;
      g.moveTo(mx + px * wing, my + py * wing)
        .lineTo(mx - px * wing, my - py * wing)
        .stroke({ color: colSecondary, alpha: alpha * 0.7, width: Math.max(1, 1.5 * zoom) });
    } else if (sweep.style === "slam_arc") {
      // Heavy overhead downward warhammer / golem slam trail into ground tile
      const impactX = to.sx;
      const impactY = to.sy - 8 * zoom;
      const startY = impactY - (42 - t * 30) * zoom;
      const startX = from.sx + (to.sx - from.sx) * 0.62;
      const strokeW = Math.max(3.2, 7.2 * zoom * (1 - t * 0.4));
      g.moveTo(startX, startY)
        .quadraticCurveTo(
          (startX + impactX) * 0.5 + (impactX - from.sx) * 0.14,
          startY - 12 * zoom,
          impactX,
          impactY
        )
        .stroke({ color: colSecondary, alpha: alpha * 0.78, width: strokeW * 1.35, cap: "round" });
      g.moveTo(startX, startY + 2 * zoom)
        .quadraticCurveTo(
          (startX + impactX) * 0.5 + (impactX - from.sx) * 0.1,
          startY - 8 * zoom,
          impactX,
          impactY
        )
        .stroke({ color: colPrimary, alpha: alpha * 0.94, width: strokeW * 0.72, cap: "round" });
    } else if (sweep.style === "bite_lunge") {
      // Fast forward twin/triple beast claw or tusk lunge streaks
      const ux = Math.cos(sweep.angleRad);
      const uy = Math.sin(sweep.angleRad);
      const px = -uy;
      const py = ux;
      const midX = from.sx + (to.sx - from.sx) * (0.45 + t * 0.35);
      const midY = from.sy - 26 * zoom + (to.sy - from.sy) * (0.45 + t * 0.35);
      const len = (14 + t * 14) * zoom;
      const spacing = (sweep.isHeavy ? 6.5 : 5.0) * zoom;
      for (let s = -1; s <= 1; s++) {
        const ox = px * s * spacing;
        const oy = py * s * spacing;
        g.moveTo(midX - ux * len * 0.65 + ox, midY - uy * len * 0.65 + oy)
          .lineTo(midX + ux * len * 0.75 + ox, midY + uy * len * 0.75 + oy);
      }
      g.stroke({
        color: colPrimary,
        alpha: alpha * 0.92,
        width: Math.max(1.8, (sweep.isHeavy ? 3.4 : 2.6) * zoom * (1 - t * 0.4)),
        cap: "round",
      });
    } else if (sweep.style === "slash_arc") {
      // Snappy directional crescent blade smear with bright white leading core
      const sweepSpan = sweep.isHeavy ? Math.PI * 0.96 : Math.PI * 0.78;
      const startAngle = sweep.angleRad - sweepSpan * 0.65 + t * 0.55;
      const endAngle = startAngle + sweepSpan * (0.45 + Math.sin(t * Math.PI) * 0.55);
      const outerWidth = Math.max(2.4, (sweep.isHeavy ? 6.4 : 4.2) * zoom * (1 - t * 0.45));
      g.arc(cx, cy, radius, startAngle, endAngle).stroke({
        color: colSecondary,
        alpha: alpha * 0.72,
        width: outerWidth * 1.45,
        cap: "round",
      });
      g.arc(cx, cy, radius * 0.94, startAngle + 0.06, endAngle).stroke({
        color: colPrimary,
        alpha: alpha * 0.95,
        width: outerWidth,
        cap: "round",
      });
      g.arc(cx, cy, radius * 0.88, startAngle + 0.14, endAngle - 0.04).stroke({
        color: 0xffffff,
        alpha: alpha * 0.88,
        width: Math.max(1.2, outerWidth * 0.42),
        cap: "round",
      });
    } else {
      // Luminous spell-cast ribbon smear arcing forward from caster's hands
      const span = Math.PI * 0.85;
      const startAngle = sweep.angleRad - span * 0.5 - t * 0.3;
      const endAngle = sweep.angleRad + span * 0.5 + t * 0.3;
      const strokeW = Math.max(2, (sweep.isHeavy ? 4.8 : 3.4) * zoom * (1 - t * 0.4));
      g.arc(cx, cy, radius, startAngle, endAngle).stroke({
        color: colPrimary,
        alpha: alpha * 0.85,
        width: strokeW,
        cap: "round",
      });
      g.arc(cx, cy, radius * 0.72, startAngle + 0.2, endAngle - 0.2).stroke({
        color: colSecondary,
        alpha: alpha * 0.7,
        width: Math.max(1.4, strokeW * 0.65),
        cap: "round",
      });
    }
  }

  private renderAshDissolveParticle(
    g: Graphics,
    particle: ActiveAshParticle,
    camera: CameraState,
    vw: number,
    vh: number,
    zoom: number
  ): void {
    const base = gridToScreen(particle.gx, particle.gy, camera, vw, vh);
    const px = base.sx + particle.ox * zoom;
    const py = base.sy + particle.oy * zoom;
    const size = Math.max(1.5, Math.round(particle.size * zoom));
    g.rect(Math.floor(px - size / 2), Math.floor(py - size / 2), size, size).fill({
      color: parseColorHex(particle.color, 0xc7bfb6),
      alpha: particle.alpha,
    });
  }

  private renderCombatParticle(
    g: Graphics,
    particle: ActiveParticle,
    camera: CameraState,
    vw: number,
    vh: number,
    zoom: number
  ): void {
    if (particle.alpha <= 0.01) return;
    const base = gridToScreen(particle.gx, particle.gy, camera, vw, vh);
    const px = base.sx + particle.ox * zoom;
    const py = base.sy + particle.oy * zoom;
    const size = Math.max(1.5, particle.size * zoom);
    g.rect(Math.floor(px - size / 2), Math.floor(py - size / 2), Math.ceil(size), Math.ceil(size))
      .fill({ color: parseColorHex(particle.color, 0xffffff), alpha: particle.alpha });
  }

  private renderWorldOverlayLayer(
    session: GameSessionState,
    options: IsoRenderOptions,
    camera: CameraState,
    vw: number,
    vh: number,
    zoom: number
  ): void {
    const overlay = this.layers!.worldOverlayLayer;
    this.activePopupKeys.clear();
    this.activeBarkIds.clear();

    // Combat timeline popups
    if (options.combatAnim) {
      for (let i = 0; i < options.combatAnim.popups.length; i++) {
        const ft: FloatingCombatPopup = options.combatAnim.popups[i];
        if (ft.alpha <= 0.01) continue;
        const key = `c:${ft.id}`;
        const { sx, sy } = gridToScreen(ft.gx, ft.gy, camera, vw, vh);
        const fontSize = Math.round((ft.kind === "crit" ? 16 : 14) * Math.max(0.95, zoom));
        const px = Math.round(sx + ft.jitterPx * zoom);
        const py = Math.round(sy - 98 * zoom - ft.risePx * zoom);
        this.placePopupText(overlay, key, ft.text, ft.color, fontSize, px, py, ft.scale, ft.alpha);
      }
    }

    // Legacy floating texts
    for (let i = 0; i < options.floatingTexts.length; i++) {
      const ft: FloatingText = options.floatingTexts[i];
      const age = options.nowMs - ft.startedAt;
      if (age < 0 || age > ft.durationMs) continue;
      const t = age / ft.durationMs;
      const { sx, sy } = gridToScreen(ft.gx, ft.gy, camera, vw, vh);
      const popScale =
        t < 0.14
          ? 0.85 + (t / 0.14) * 0.35
          : t < 0.28
            ? 1.2 - ((t - 0.14) / 0.14) * 0.2
            : 1;
      const alpha = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
      const fontSize = Math.round(14 * Math.max(0.95, zoom));
      const py = Math.round(sy - 98 * zoom - t * 32);
      this.placePopupText(
        overlay,
        `f:${ft.id}`,
        ft.text,
        ft.color,
        fontSize,
        Math.round(sx),
        py,
        popScale,
        alpha
      );
    }

    for (const [key, txt] of this.popupTexts) {
      if (!this.activePopupKeys.has(key)) {
        txt.destroy();
        this.popupTexts.delete(key);
      }
    }

    // NPC Speech-Bark Bubbles
    if (options.npcBarks && options.npcBarks.length > 0) {
      for (let i = 0; i < options.npcBarks.length; i++) {
        const bark: FloatingNpcBark = options.npcBarks[i];
        const age = options.nowMs - bark.startedAt;
        if (age < 0 || age > bark.durationMs) continue;
        const liveNpc = session.npcs.find((n) => n.id === bark.npcId);
        const anchor =
          options.npcRenderPos?.get(bark.npcId) ??
          liveNpc?.position ?? { x: bark.gx, y: bark.gy };
        const vis = session.fog[Math.round(anchor.y)]?.[Math.round(anchor.x)] ?? 0;
        if (vis === 0) continue;

        const t = age / bark.durationMs;
        const fadeIn = t < 0.12 ? t / 0.12 : 1;
        const fadeOut = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
        const alpha = Math.min(fadeIn, fadeOut) * 0.94;
        if (alpha <= 0.02) continue;

        const { sx, sy } = gridToScreen(anchor.x, anchor.y, camera, vw, vh);
        const fontSize = Math.max(
          10,
          Math.round(11.5 * Math.max(0.85, Math.min(1.15, zoom)))
        );
        this.placeBarkBubble(overlay, bark, sx, sy, zoom, t, fontSize, alpha);
      }
    }

    for (const [id, entry] of this.barkBubbles) {
      if (!this.activeBarkIds.has(id)) {
        entry.container.destroy({ children: true });
        this.barkBubbles.delete(id);
      }
    }
  }

  private placePopupText(
    parent: Container,
    key: string,
    text: string,
    color: string,
    fontSize: number,
    x: number,
    y: number,
    scale: number,
    alpha: number
  ): void {
    this.activePopupKeys.add(key);
    let label = this.popupTexts.get(key);
    if (!label) {
      label = new Text({
        text,
        style: {
          fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
          fontSize,
          fontWeight: "900",
          fill: color,
          stroke: {
            color: "#060608",
            width: Math.max(4, Math.round(fontSize * 0.3)),
            join: "round",
          },
          dropShadow: {
            color: "#060608",
            alpha: 1,
            blur: 0,
            distance: 2,
            angle: Math.PI / 3,
          },
          padding: 6,
        },
        anchor: 0.5,
        roundPixels: true,
      });
      parent.addChild(label);
      this.popupTexts.set(key, label);
    } else if (label.text !== text) {
      label.text = text;
    }
    label.position.set(x, y);
    label.scale.set(scale, scale);
    label.alpha = alpha;
  }

  private placeBarkBubble(
    parent: Container,
    bark: FloatingNpcBark,
    sx: number,
    sy: number,
    zoom: number,
    t: number,
    fontSize: number,
    alpha: number
  ): void {
    this.activeBarkIds.add(bark.id);
    let entry = this.barkBubbles.get(bark.id);
    const maxTextW = Math.round(210 * Math.max(0.9, zoom));
    const padX = 10;
    const padY = 6;

    if (!entry) {
      const container = new Container();
      const bg = new Graphics({ roundPixels: true });
      const text = new Text({
        text: bark.text,
        style: {
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize,
          fontWeight: "600",
          fill: "#f5e9cf",
          align: "center",
          wordWrap: true,
          wordWrapWidth: maxTextW,
          lineHeight: Math.round(fontSize * 1.28),
          padding: 2,
        },
        anchor: { x: 0.5, y: 0 },
        roundPixels: true,
      });

      const boxW = Math.ceil(text.width + padX * 2);
      const boxH = Math.ceil(text.height + padY * 2);
      const bx = Math.round(-boxW / 2);
      const by = Math.round(-boxH);
      const r = 6;

      bg.moveTo(bx + r, by)
        .lineTo(bx + boxW - r, by)
        .quadraticCurveTo(bx + boxW, by, bx + boxW, by + r)
        .lineTo(bx + boxW, by + boxH - r)
        .quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH)
        .lineTo(5, by + boxH)
        .lineTo(0, by + boxH + 6)
        .lineTo(-5, by + boxH)
        .lineTo(bx + r, by + boxH)
        .quadraticCurveTo(bx, by + boxH, bx, by + boxH - r)
        .lineTo(bx, by + r)
        .quadraticCurveTo(bx, by, bx + r, by)
        .closePath()
        .fill({ color: 0x191612, alpha: 0.88 })
        .stroke({ color: 0xe2c484, alpha: 0.78, width: 1.4 });

      text.position.set(0, by + padY);
      container.addChild(bg, text);
      parent.addChild(container);
      entry = { container, bg, text, lastText: bark.text, lastFontSize: fontSize };
      this.barkBubbles.set(bark.id, entry);
    }

    const bx = Math.round(sx);
    const by = Math.round(sy - 78 * zoom - t * 6);
    const bWidth = Math.ceil(entry.text.width + padX * 2);
    const bHeight = Math.ceil(entry.text.height + padY * 2);
    const hudVis = computeWorldLabelHudVisibility(
      {
        left: bx - bWidth / 2,
        top: by - bHeight,
        right: bx + bWidth / 2,
        bottom: by + 6,
      },
      this.currentHudExclusionRects,
      {
        viewportWidth: this.lastVw > 0 ? this.lastVw : undefined,
        viewportHeight: this.lastVh > 0 ? this.lastVh : undefined,
      }
    );
    entry.container.position.set(bx, by);
    entry.container.visible = alpha * hudVis > 0.02;
    entry.container.alpha = alpha * hudVis;
  }
}

export function createPixiIsometricRenderer(
  canvas: HTMLCanvasElement
): PixiIsometricRenderer {
  return new PixiIsometricRenderer(canvas);
}
