import {
  Color,
  Container,
  Graphics,
  RenderTexture,
  Sprite,
  Texture,
  type Renderer,
} from "pixi.js";
import {
  ISO_LIGHT_SCALE_Y,
  collectZoneLightSources,
  computeDoorStateSignature,
  computeOrganicFlameVariation,
  computePlayableTileBounds,
  computeVisibilityPolygon,
  extractOccluderSegments,
  isFlameBloomOccludedByForegroundWall,
  isPointWithinTileBounds,
  pxRadiusToTileRadius,
  type DynamicLightKind,
  type DynamicLightSource,
  type OccluderSegment,
  type PlayableTileBounds,
  type Point2D,
  type ZoneLightingPreset,
} from "../core/lighting";
import type { GameSessionState } from "../core/session";
import type { CameraState } from "./camera";
import type { IsoRenderOptions } from "./canvasRenderer";
import { gridToScreen, gridToWorld } from "./isoProjection";

/** Half-resolution offscreen lightmap scale for silky linear gradients with sharp pixel art. */
export const LIGHTMAP_SCALE = 0.5;

/**
 * Blends white (1, 1, 1) toward `ambientTintHex` by `darknessOpacity` so a
 * `"multiply"` composite darkens unlit areas proportionally while preserving color tint.
 */
export function computeAmbientMultiplyColor(
  ambientTintHex: string,
  darknessOpacity: number
): number {
  const clamped = Math.max(
    0,
    Math.min(0.9, Number.isFinite(darknessOpacity) ? darknessOpacity : 0)
  );
  let tintNum = 0x0c1222;
  try {
    tintNum = new Color(ambientTintHex).toNumber();
  } catch {
    tintNum = 0x0c1222;
  }
  const tr = ((tintNum >> 16) & 0xff) / 255;
  const tg = ((tintNum >> 8) & 0xff) / 255;
  const tb = (tintNum & 0xff) / 255;

  const r = Math.round((1 - clamped * (1 - tr)) * 255);
  const g = Math.round((1 - clamped * (1 - tg)) * 255);
  const b = Math.round((1 - clamped * (1 - tb)) * 255);
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function hexNumberToCss(hexNum: number): string {
  return `#${(hexNum & 0xffffff).toString(16).padStart(6, "0")}`;
}

function parseHexNumber(hex: string, fallback = 0xffcb84): number {
  try {
    return new Color(hex).toNumber();
  } catch {
    return fallback;
  }
}

function isHotFlameCoreKind(kind: DynamicLightKind): boolean {
  return (
    kind === "brazier" ||
    kind === "bonfire" ||
    kind === "forge" ||
    kind === "torch" ||
    kind === "lantern"
  );
}

interface CachedLightEntry {
  readonly id: string;
  readonly wrapper: Container;
  readonly sprite: Sprite;
  readonly maskGraphics: Graphics;
  readonly isDynamic: boolean;
  cachedZoneId: string;
  cachedDoorSig: string;
  cachedTileX: number;
  cachedTileY: number;
  cachedRadiusPx: number;
  polygon: readonly Point2D[];
  lastSeenFrame: number;
}

/**
 * Manages the GPU offscreen half-resolution multiplicative lightmap (`RenderTexture`
 * with `scaleMode: "linear"`) rendered via PixiJS v8 options syntax
 * `renderer.render({ container, target, clear: true, clearColor })`, composited
 * over world geometry with standard GPU `blendMode = "multiply"`, plus cached 2D
 * visibility-polygon stencil masks (walls, pillars, closed doors), 2:1 isometric
 * floor light projection, and a restrained low-alpha `"add"` pass for hot flame cores.
 */
export class DynamicLightingSystem {
  private lightmapRT: RenderTexture | null = null;
  private lightStage: Container | null = null;
  private worldLightContainer: Container | null = null;
  private readonly cachedLights = new Map<string, CachedLightEntry>();

  private lightmapSprite: Sprite | null = null;
  private flameGlowContainer: Container | null = null;
  private readonly flameGlowSprites: Sprite[] = [];

  private lightmapActive = false;
  private lastLmW = 0;
  private lastLmH = 0;
  private lastActiveLightCount = 0;
  private lastRenderTargetAllocCount = 0;

  // Cached occluder geometry & frame-prepared lights
  private cachedZoneId = "";
  private cachedDoorSig = "";
  private cachedGridRef: GameSessionState["combat"]["grid"] | null = null;
  private cachedPropsRef: GameSessionState["props"] | null = null;
  private activeOccluders: OccluderSegment[] = [];
  private activePlayableBounds: PlayableTileBounds | null = null;
  private activeLights: DynamicLightSource[] = [];
  private frameCounter = 0;
  private staticMaskRebuildCount = 0;
  private dynamicMaskRebuildCount = 0;

  public attach(lightingLayer: Container): void {
    this.detachAndDestroy();

    this.lightStage = new Container({ label: "offscreenLightmapStage" });
    this.worldLightContainer = new Container({ label: "worldSpaceLightMasks" });
    this.lightStage.addChild(this.worldLightContainer);

    this.lightmapSprite = new Sprite({ texture: Texture.EMPTY, roundPixels: false });
    this.lightmapSprite.label = "multiplicativeLightmapSprite";
    this.lightmapSprite.blendMode = "multiply";
    this.lightmapSprite.visible = false;

    this.flameGlowContainer = new Container({ label: "flameCoreBloomPass" });

    lightingLayer.addChildAt(this.lightmapSprite, 0);
    lightingLayer.addChildAt(this.flameGlowContainer, 1);
  }

  public getLastActiveLightCount(): number {
    return this.lastActiveLightCount;
  }

  public isLightmapActive(): boolean {
    return this.lightmapActive;
  }

  public getLightmapTexture(): RenderTexture | null {
    return this.lightmapRT;
  }

  public getLightmapDimensions(): { readonly width: number; readonly height: number } {
    return { width: this.lastLmW, height: this.lastLmH };
  }

  public getRenderTargetAllocationCount(): number {
    return this.lastRenderTargetAllocCount;
  }

  public getStaticMaskRebuildCount(): number {
    return this.staticMaskRebuildCount;
  }

  public getDynamicMaskRebuildCount(): number {
    return this.dynamicMaskRebuildCount;
  }

  public getCachedMaskCount(): number {
    return this.cachedLights.size;
  }

  public getActiveLights(): readonly DynamicLightSource[] {
    return this.activeLights;
  }

  public getActiveOccluders(): readonly OccluderSegment[] {
    return this.activeOccluders;
  }

  /**
   * Returns cached light wrapper/mask pairs for deterministic teardown verification in tests.
   */
  public getCachedMaskBindings(): ReadonlyArray<{
    readonly id: string;
    readonly wrapper: Container;
    readonly maskGraphics: Graphics;
    readonly isDynamic: boolean;
    readonly polygon: readonly Point2D[];
  }> {
    const out: Array<{
      readonly id: string;
      readonly wrapper: Container;
      readonly maskGraphics: Graphics;
      readonly isDynamic: boolean;
      readonly polygon: readonly Point2D[];
    }> = [];
    for (const entry of this.cachedLights.values()) {
      out.push({
        id: entry.id,
        wrapper: entry.wrapper,
        maskGraphics: entry.maskGraphics,
        isDynamic: entry.isDynamic,
        polygon: entry.polygon,
      });
    }
    return out;
  }

  /**
   * Refreshes cached zone occluder segments (ONLY on zone change, geometry change,
   * or door open/close toggle) and collects active light sources for the frame so
   * both entity directional shadows and the lightmap share the same snapshot.
   */
  public prepareFrame(
    session: GameSessionState,
    options: Pick<IsoRenderOptions, "relics" | "unitRenderPos">,
    preset: ZoneLightingPreset
  ): {
    readonly lights: readonly DynamicLightSource[];
    readonly occluders: readonly OccluderSegment[];
  } {
    const doorSig = computeDoorStateSignature(session.doors);
    const occludersDirty =
      this.cachedZoneId !== session.zoneId ||
      this.cachedDoorSig !== doorSig ||
      this.cachedGridRef !== session.combat.grid ||
      this.cachedPropsRef !== session.props;

    if (occludersDirty) {
      if (this.cachedZoneId !== "" && this.cachedZoneId !== session.zoneId) {
        this.clearAllCachedLights();
      }
      this.cachedZoneId = session.zoneId;
      this.cachedDoorSig = doorSig;
      this.cachedGridRef = session.combat.grid;
      this.cachedPropsRef = session.props;
      this.activeOccluders = extractOccluderSegments({
        grid: session.combat.grid,
        doors: session.doors,
        props: session.props,
      });
      this.activePlayableBounds = computePlayableTileBounds(
        session.combat.grid,
        0.15
      );
    }

    if (
      preset.lightingMode === "daylight" ||
      preset.lightingMode === "overcast"
    ) {
      this.activeLights = [];
      return { lights: this.activeLights, occluders: this.activeOccluders };
    }

    this.activeLights = collectZoneLightSources(session, preset, {
      relics: options.relics,
      unitRenderPos: options.unitRenderPos,
      occluders: this.activeOccluders,
    });
    return { lights: this.activeLights, occluders: this.activeOccluders };
  }

  /**
   * Explicitly destroys and recreates the offscreen half-resolution RenderTexture
   * whenever the viewport dimensions change so zero GPU framebuffers leak.
   */
  public resize(vw: number, vh: number): void {
    const targetW = Math.max(16, Math.ceil(vw * LIGHTMAP_SCALE));
    const targetH = Math.max(16, Math.ceil(vh * LIGHTMAP_SCALE));
    if (this.lightmapRT && this.lastLmW === targetW && this.lastLmH === targetH) {
      return;
    }
    this.releaseRenderTexture();
    if (!this.lightmapSprite) {
      return;
    }
    this.lightmapRT = RenderTexture.create({
      width: targetW,
      height: targetH,
      scaleMode: "linear",
      resolution: 1,
      antialias: false,
    });
    this.lightmapSprite.texture = this.lightmapRT;
    this.lastLmW = targetW;
    this.lastLmH = targetH;
    this.lastRenderTargetAllocCount++;
  }

  private releaseRenderTexture(): void {
    if (this.lightmapSprite) {
      this.lightmapSprite.texture = Texture.EMPTY;
    }
    if (this.lightmapRT) {
      this.lightmapRT.destroy(true);
      this.lightmapRT = null;
    }
    this.lastLmW = 0;
    this.lastLmH = 0;
  }

  /**
   * Strict PixiJS v8 mask cleanup: ALWAYS detaches `wrapper.mask = null` BEFORE
   * destroying the mask Graphics and light container so PixiJS never logs
   * destroyed-mask warnings.
   */
  private destroyLightEntry(entry: CachedLightEntry): void {
    entry.wrapper.mask = null;
    if (entry.maskGraphics.parent) {
      entry.maskGraphics.parent.removeChild(entry.maskGraphics);
    }
    if (entry.wrapper.parent) {
      entry.wrapper.parent.removeChild(entry.wrapper);
    }
    entry.maskGraphics.destroy();
    entry.wrapper.destroy({ children: true });
  }

  private clearAllCachedLights(): void {
    for (const entry of this.cachedLights.values()) {
      this.destroyLightEntry(entry);
    }
    this.cachedLights.clear();
  }

  private rebuildEntryMaskGeometry(
    entry: CachedLightEntry,
    originGx: number,
    originGy: number,
    radiusPx: number
  ): void {
    // Allow generous margin for organic flame flicker peak (1 + 0.16) so the
    // cached visibility polygon never clips the outer feather during flicker
    const radiusTiles = pxRadiusToTileRadius(radiusPx * 1.18);
    const polygon = computeVisibilityPolygon(
      { x: originGx, y: originGy },
      radiusTiles,
      this.activeOccluders
    );
    entry.polygon = polygon;

    const g = entry.maskGraphics;
    g.clear();
    if (polygon.length >= 3) {
      const flatWorldPts: number[] = new Array(polygon.length * 2);
      for (let i = 0; i < polygon.length; i++) {
        const wp = gridToWorld(polygon[i].x, polygon[i].y);
        flatWorldPts[i * 2] = wp.wx;
        flatWorldPts[i * 2 + 1] = wp.wy;
      }
      g.poly(flatWorldPts, true).fill(0xffffff);
    }

    if (entry.isDynamic) {
      this.dynamicMaskRebuildCount++;
    } else {
      this.staticMaskRebuildCount++;
    }
  }

  public update(
    renderer: Renderer,
    session: GameSessionState,
    options: IsoRenderOptions,
    preset: ZoneLightingPreset,
    camera: CameraState,
    vw: number,
    vh: number,
    softCircleTexture: Texture,
    lightingOptions?: {
      readonly darknessScale?: number;
      readonly allowHalos?: boolean;
      readonly preparedFrame?: boolean;
    }
  ): void {
    if (
      !this.lightmapSprite ||
      !this.flameGlowContainer ||
      !this.lightStage ||
      !this.worldLightContainer
    ) {
      return;
    }

    // Complete bypass in open-air daylight and overcast modes (no cave darkness multiply pass)
    if (
      preset.lightingMode === "daylight" ||
      preset.lightingMode === "overcast"
    ) {
      this.lightmapSprite.visible = false;
      this.lightmapActive = false;
      for (const entry of this.cachedLights.values()) {
        entry.wrapper.visible = false;
      }
      this.hideUnusedSprites(this.flameGlowSprites, 0);
      this.lastActiveLightCount = 0;
      return;
    }

    const darknessScale = Math.max(
      0,
      Math.min(1, lightingOptions?.darknessScale ?? 1)
    );
    const allowHalos = lightingOptions?.allowHalos ?? true;
    const darkness = Math.max(
      0,
      Math.min(0.9, preset.darknessOpacity * darknessScale)
    );

    if (darkness <= 0.01) {
      this.lightmapSprite.visible = false;
      this.lightmapActive = false;
      for (const entry of this.cachedLights.values()) {
        entry.wrapper.visible = false;
      }
      this.hideUnusedSprites(this.flameGlowSprites, 0);
      this.lastActiveLightCount = 0;
      return;
    }

    this.lightmapActive = true;
    this.resize(vw, vh);

    if (!this.lightmapRT) {
      this.lightmapSprite.visible = false;
      this.lightmapActive = false;
      return;
    }

    if (!lightingOptions?.preparedFrame) {
      this.prepareFrame(session, options, preset);
    }

    const lights = this.activeLights;
    this.lastActiveLightCount = lights.length;
    this.frameCounter++;

    const zoom = camera.zoom;
    const time = options.timeSeconds;
    const camOriginX = vw / 2 - camera.x * zoom;
    const camOriginY = vh / 2 - camera.y * zoom;

    // Position world-space light container once per frame so cached world-space
    // static masks follow camera pan/zoom with ZERO .clear() or geometry rebuilds
    this.worldLightContainer.position.set(
      camOriginX * LIGHTMAP_SCALE,
      camOriginY * LIGHTMAP_SCALE
    );
    this.worldLightContainer.scale.set(
      zoom * LIGHTMAP_SCALE,
      zoom * LIGHTMAP_SCALE
    );

    let usedFlameGlows = 0;

    for (let i = 0; i < lights.length; i++) {
      const light: DynamicLightSource = lights[i];
      const screen = gridToScreen(light.gx, light.gy, camera, vw, vh);
      const sx = screen.sx;
      const syGround = screen.sy;
      const syFlame = screen.sy - light.liftPx * zoom;

      const { radiusScale: radiusFlicker, intensityScale: intensityFlicker } =
        computeOrganicFlameVariation(
          time,
          light.phase,
          light.flickerAmp,
          light.flickerSpeed
        );
      const radiusScreenX = light.radiusPx * zoom * radiusFlicker;
      const radiusScreenY = radiusScreenX * ISO_LIGHT_SCALE_Y;

      const inView = !(
        sx + radiusScreenX < 0 ||
        sx - radiusScreenX > vw ||
        syGround + radiusScreenY < 0 ||
        syGround - radiusScreenY > vh
      );

      let entry = this.cachedLights.get(light.id);
      if (!entry) {
        const wrapper = new Container({ label: `lightWrap:${light.id}` });
        const sprite = new Sprite({ texture: softCircleTexture, roundPixels: false });
        sprite.anchor.set(0.5, 0.5);
        sprite.blendMode = "add";
        wrapper.addChild(sprite);

        const maskGraphics = new Graphics({ roundPixels: false });
        maskGraphics.label = `lightMask:${light.id}`;

        // Add BOTH maskGraphics and wrapper to the display list before binding mask
        this.worldLightContainer.addChild(maskGraphics);
        this.worldLightContainer.addChild(wrapper);
        wrapper.mask = maskGraphics;

        entry = {
          id: light.id,
          wrapper,
          sprite,
          maskGraphics,
          isDynamic: Boolean(light.isDynamic),
          cachedZoneId: "",
          cachedDoorSig: "",
          cachedTileX: Number.NaN,
          cachedTileY: Number.NaN,
          cachedRadiusPx: Number.NaN,
          polygon: [],
          lastSeenFrame: this.frameCounter,
        };
        this.cachedLights.set(light.id, entry);
      }

      entry.lastSeenFrame = this.frameCounter;
      if (entry.sprite.texture !== softCircleTexture) {
        entry.sprite.texture = softCircleTexture;
      }

      const tileX = Math.round(light.gx);
      const tileY = Math.round(light.gy);
      const needsMaskRebuild = entry.isDynamic
        ? entry.cachedZoneId !== this.cachedZoneId ||
          entry.cachedDoorSig !== this.cachedDoorSig ||
          entry.cachedTileX !== tileX ||
          entry.cachedTileY !== tileY ||
          Math.abs(entry.cachedRadiusPx - light.radiusPx) > 1
        : entry.cachedZoneId !== this.cachedZoneId ||
          entry.cachedDoorSig !== this.cachedDoorSig ||
          Math.abs(entry.cachedRadiusPx - light.radiusPx) > 1;

      if (needsMaskRebuild) {
        this.rebuildEntryMaskGeometry(
          entry,
          entry.isDynamic ? tileX : light.gx,
          entry.isDynamic ? tileY : light.gy,
          light.radiusPx
        );
        entry.cachedZoneId = this.cachedZoneId;
        entry.cachedDoorSig = this.cachedDoorSig;
        entry.cachedTileX = tileX;
        entry.cachedTileY = tileY;
        entry.cachedRadiusPx = light.radiusPx;
      }

      if (!inView) {
        entry.wrapper.visible = false;
        continue;
      }

      const colorNum = parseHexNumber(light.color, 0xffcb84);
      const wp = gridToWorld(light.gx, light.gy);

      // 1. Project floor light gradient as a 2:1 isometric ellipse (scaleY = 0.5)
      //    lying flat on the ground plane, masked by the cached visibility polygon
      entry.wrapper.visible = true;
      entry.sprite.position.set(wp.wx, wp.wy);
      const diamWorldX = Math.max(8, light.radiusPx * 2 * radiusFlicker);
      entry.sprite.width = diamWorldX;
      entry.sprite.height = Math.max(4, diamWorldX * ISO_LIGHT_SCALE_Y);
      entry.sprite.tint = colorNum;
      entry.sprite.alpha = Math.max(
        0,
        Math.min(0.95, light.intensity * intensityFlicker)
      );

      // 2. Restrained low-alpha "add" core glow strictly for hot flame cores
      //    contained inside interior playable bounds and not occluded by foreground walls
      const flameContained =
        (!this.activePlayableBounds ||
          isPointWithinTileBounds(
            { x: light.gx, y: light.gy },
            this.activePlayableBounds
          )) &&
        !isFlameBloomOccludedByForegroundWall(
          light.gx,
          light.gy,
          session.combat.grid
        );
      if (
        allowHalos &&
        darkness >= 0.18 &&
        isHotFlameCoreKind(light.kind) &&
        flameContained
      ) {
        let fg = this.flameGlowSprites[usedFlameGlows];
        if (!fg) {
          fg = new Sprite({ texture: softCircleTexture, roundPixels: false });
          fg.anchor.set(0.5, 0.5);
          fg.blendMode = "add";
          this.flameGlowSprites.push(fg);
          this.flameGlowContainer.addChild(fg);
        } else if (fg.texture !== softCircleTexture) {
          fg.texture = softCircleTexture;
        }
        usedFlameGlows++;
        fg.visible = true;
        fg.position.set(Math.round(sx), Math.round(syFlame));
        const coreDiam = Math.max(10, Math.min(46 * zoom, radiusScreenX * 0.2));
        fg.width = coreDiam;
        fg.height = coreDiam;
        fg.tint = colorNum;
        fg.alpha =
          Math.min(0.075, 0.025 + darkness * 0.055) *
          light.intensity *
          intensityFlicker;
      }
    }

    // Prune lights that disappeared (e.g., absorbed relic, dismissed construct, lantern suppressed)
    for (const [id, entry] of this.cachedLights) {
      if (entry.lastSeenFrame !== this.frameCounter) {
        this.destroyLightEntry(entry);
        this.cachedLights.delete(id);
      }
    }

    this.hideUnusedSprites(this.flameGlowSprites, usedFlameGlows);

    // Clear offscreen lightmapRT to the zone's deep dark ambient shadow color and accumulate masked lights
    const ambientColorHex = computeAmbientMultiplyColor(preset.ambientTint, darkness);
    renderer.render({
      container: this.lightStage,
      target: this.lightmapRT,
      clear: true,
      clearColor: hexNumberToCss(ambientColorHex),
    });

    this.lightmapSprite.visible = true;
    this.lightmapSprite.position.set(0, 0);
    this.lightmapSprite.width = vw;
    this.lightmapSprite.height = vh;
    this.lightmapSprite.alpha = 1;
  }

  private hideUnusedSprites(pool: Sprite[], used: number): void {
    for (let i = used; i < pool.length; i++) {
      pool[i].visible = false;
    }
  }

  public detachAndDestroy(): void {
    // Detach every container mask BEFORE destroying masks, containers, or RenderTexture
    this.clearAllCachedLights();
    this.releaseRenderTexture();
    if (this.lightStage) {
      this.lightStage.destroy({ children: true });
      this.lightStage = null;
    }
    this.worldLightContainer = null;
    this.lightmapSprite = null;
    this.flameGlowContainer = null;
    this.flameGlowSprites.length = 0;
    this.lightmapActive = false;
    this.lastActiveLightCount = 0;
    this.activeLights = [];
    this.activeOccluders = [];
    this.activePlayableBounds = null;
    this.cachedZoneId = "";
    this.cachedDoorSig = "";
    this.cachedGridRef = null;
    this.cachedPropsRef = null;
  }
}
