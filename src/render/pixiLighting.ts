import {
  CanvasSource,
  Color,
  Container,
  Sprite,
  Texture,
  type Renderer,
} from "pixi.js";
import {
  collectZoneLightSources,
  computeFlickerMultiplier,
  type DynamicLightSource,
  type ZoneLightingPreset,
} from "../core/lighting";
import type { GameSessionState } from "../core/session";
import type { CameraState } from "./camera";
import type { IsoRenderOptions } from "./canvasRenderer";
import { gridToScreen } from "./isoProjection";

const LIGHTMAP_SCALE = 0.2;
const LIGHTMAP_FLICKER_INTERVAL_MS = 40;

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
  let tintNum = 0x121828;
  try {
    tintNum = new Color(ambientTintHex).toNumber();
  } catch {
    tintNum = 0x121828;
  }
  const tr = ((tintNum >> 16) & 0xff) / 255;
  const tg = ((tintNum >> 8) & 0xff) / 255;
  const tb = (tintNum & 0xff) / 255;

  const r = Math.round((1 - clamped * (1 - tr)) * 255);
  const g = Math.round((1 - clamped * (1 - tg)) * 255);
  const b = Math.round((1 - clamped * (1 - tb)) * 255);
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function hexToCssRgb(hexNum: number): string {
  const r = (hexNum >> 16) & 0xff;
  const g = (hexNum >> 8) & 0xff;
  const b = hexNum & 0xff;
  return `rgb(${r}, ${g}, ${b})`;
}

function parseHexNumber(hex: string, fallback = 0xffcb84): number {
  try {
    return new Color(hex).toNumber();
  } catch {
    return fallback;
  }
}

/**
 * Manages the low-resolution multiplicative ambient darkness texture and soft
 * flickering radial point-light cutouts inside `lightingLayer` in a single GPU pass
 * (zero extra FBO switches, full WebGL + CanvasRenderer compatibility).
 */
export class DynamicLightingSystem {
  private lightmapCanvas: HTMLCanvasElement | null = null;
  private lightmapCtx: CanvasRenderingContext2D | null = null;
  private lightmapTexture: Texture | null = null;
  private lightmapSprite: Sprite | null = null;

  private haloContainer: Container | null = null;
  private readonly haloSprites: Sprite[] = [];
  private readonly radialBrushCache = new Map<string, HTMLCanvasElement>();
  private vignetteMaskCanvas: { w: number; h: number; alpha: number; canvas: HTMLCanvasElement } | null = null;
  private lightmapActive = false;

  private lastLmW = 0;
  private lastLmH = 0;
  private lastActiveLightCount = 0;
  private lastUpdateMs = -1;
  private lastCamX = Number.NaN;
  private lastCamY = Number.NaN;
  private lastCamZoom = Number.NaN;
  private lastDarknessScale = 1;
  private lastAllowHalos = true;
  private lastVignetteAlpha = -1;
  private lastSessionRef: GameSessionState | null = null;

  public attach(lightingLayer: Container): void {
    this.detachAndDestroy();

    this.lightmapSprite = new Sprite({ texture: Texture.EMPTY, roundPixels: false });
    this.lightmapSprite.blendMode = "multiply";
    this.lightmapSprite.visible = false;

    this.haloContainer = new Container({ label: "dynamicLightHalos" });
    lightingLayer.addChildAt(this.lightmapSprite, 0);
    lightingLayer.addChildAt(this.haloContainer, 1);
  }

  public getLastActiveLightCount(): number {
    return this.lastActiveLightCount;
  }

  public isLightmapActive(): boolean {
    return this.lightmapActive;
  }

  private getVignetteMask(w: number, h: number, vignetteAlpha: number): HTMLCanvasElement {
    if (
      this.vignetteMaskCanvas &&
      this.vignetteMaskCanvas.w === w &&
      this.vignetteMaskCanvas.h === h &&
      Math.abs(this.vignetteMaskCanvas.alpha - vignetteAlpha) < 0.01
    ) {
      return this.vignetteMaskCanvas.canvas;
    }
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.28,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.76
      );
      grad.addColorStop(0, "rgba(6, 9, 18, 0)");
      grad.addColorStop(0.58, "rgba(6, 9, 18, 0)");
      grad.addColorStop(0.84, `rgba(6, 9, 18, ${(0.22 * vignetteAlpha).toFixed(3)})`);
      grad.addColorStop(1, `rgba(4, 6, 14, ${(0.56 * vignetteAlpha).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    this.vignetteMaskCanvas = { w, h, alpha: vignetteAlpha, canvas: c };
    return c;
  }

  private getRadialLightBrush(hexColor: string): HTMLCanvasElement {
    const key = hexColor.toLowerCase();
    const cached = this.radialBrushCache.get(key);
    if (cached) return cached;

    const size = 96;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (ctx) {
      const hexNum = parseHexNumber(hexColor, 0xffcb84);
      const r = (hexNum >> 16) & 0xff;
      const g = (hexNum >> 8) & 0xff;
      const b = hexNum & 0xff;
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.88)`);
      grad.addColorStop(0.42, `rgba(${r}, ${g}, ${b}, 0.56)`);
      grad.addColorStop(0.76, `rgba(${r}, ${g}, ${b}, 0.16)`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    if (this.radialBrushCache.size >= 32) {
      this.radialBrushCache.clear();
    }
    this.radialBrushCache.set(key, c);
    return c;
  }

  public update(
    _renderer: Renderer,
    session: GameSessionState,
    options: IsoRenderOptions,
    preset: ZoneLightingPreset,
    camera: CameraState,
    vw: number,
    vh: number,
    softCircleTexture: Texture,
    vignetteAlpha = 0,
    lightingOptions?: {
      readonly darknessScale?: number;
      readonly allowHalos?: boolean;
    }
  ): void {
    if (!this.lightmapSprite || !this.haloContainer) {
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
      this.hideUnusedSprites(this.haloSprites, 0);
      this.lastActiveLightCount = 0;
      return;
    }
    this.lightmapActive = true;

    const lmW = Math.max(16, Math.ceil(vw * LIGHTMAP_SCALE));
    const lmH = Math.max(16, Math.ceil(vh * LIGHTMAP_SCALE));
    let resized = false;
    if (!this.lightmapCanvas || !this.lightmapTexture || this.lastLmW !== lmW || this.lastLmH !== lmH) {
      if (this.lightmapTexture) {
        this.lightmapTexture.destroy(true);
        this.lightmapTexture = null;
      }
      this.lightmapCanvas = document.createElement("canvas");
      this.lightmapCanvas.width = lmW;
      this.lightmapCanvas.height = lmH;
      this.lightmapCtx = this.lightmapCanvas.getContext("2d");
      const source = new CanvasSource({
        resource: this.lightmapCanvas,
        scaleMode: "linear",
        autoGenerateMipmaps: false,
      });
      this.lightmapTexture = new Texture({ source });
      this.lightmapSprite.texture = this.lightmapTexture;
      this.lastLmW = lmW;
      this.lastLmH = lmH;
      resized = true;
    }

    const cameraMoved =
      Math.abs(camera.x - this.lastCamX) > 0.25 ||
      Math.abs(camera.y - this.lastCamY) > 0.25 ||
      camera.zoom !== this.lastCamZoom;
    const settingsChanged =
      Math.abs(darknessScale - this.lastDarknessScale) > 0.005 ||
      allowHalos !== this.lastAllowHalos ||
      Math.abs(vignetteAlpha - this.lastVignetteAlpha) > 0.005;

    if (
      !resized &&
      !cameraMoved &&
      !settingsChanged &&
      this.lastSessionRef === session &&
      this.lastUpdateMs >= 0 &&
      options.nowMs - this.lastUpdateMs < LIGHTMAP_FLICKER_INTERVAL_MS
    ) {
      this.lightmapSprite.visible = true;
      return;
    }

    this.lastCamX = camera.x;
    this.lastCamY = camera.y;
    this.lastCamZoom = camera.zoom;
    this.lastDarknessScale = darknessScale;
    this.lastAllowHalos = allowHalos;
    this.lastVignetteAlpha = vignetteAlpha;
    this.lastSessionRef = session;
    this.lastUpdateMs = options.nowMs;

    const lights = collectZoneLightSources(session, preset, {
      relics: options.relics,
      unitRenderPos: options.unitRenderPos,
    });
    this.lastActiveLightCount = lights.length;

    const ctx = this.lightmapCtx;
    if (!ctx) {
      this.lightmapSprite.visible = false;
      return;
    }

    const ambientColor = computeAmbientMultiplyColor(preset.ambientTint, darkness);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = hexToCssRgb(ambientColor);
    ctx.fillRect(0, 0, lmW, lmH);

    // Additive radial light cutouts soften and punch through the ambient darkness
    ctx.globalCompositeOperation = "lighter";

    const zoom = camera.zoom;
    const time = options.timeSeconds;
    let usedHalos = 0;

    for (let i = 0; i < lights.length; i++) {
      const light: DynamicLightSource = lights[i];
      const screen = gridToScreen(light.gx, light.gy, camera, vw, vh);
      const sx = screen.sx;
      const sy = screen.sy - light.liftPx * zoom;
      const flicker = computeFlickerMultiplier(
        time,
        light.phase,
        light.flickerAmp,
        light.flickerSpeed
      );
      const radiusScreen = light.radiusPx * zoom * flicker;

      if (
        sx + radiusScreen < 0 ||
        sx - radiusScreen > vw ||
        sy + radiusScreen < 0 ||
        sy - radiusScreen > vh
      ) {
        continue;
      }

      const brush = this.getRadialLightBrush(light.color);
      const rLm = Math.max(2, radiusScreen * LIGHTMAP_SCALE);
      const cxLm = sx * LIGHTMAP_SCALE;
      const cyLm = sy * LIGHTMAP_SCALE;
      ctx.globalAlpha = Math.max(0, Math.min(0.86, light.intensity * flicker));
      ctx.drawImage(brush, cxLm - rLm, cyLm - rLm, rLm * 2, rLm * 2);

      // Restrained warm/arcane atmospheric halo so flame bowls glow without bleaching stone textures
      if (allowHalos && darkness >= 0.2 && light.kind !== "player_lantern") {
        let hs = this.haloSprites[usedHalos];
        if (!hs) {
          hs = new Sprite({ texture: softCircleTexture });
          hs.anchor.set(0.5, 0.5);
          hs.blendMode = "add";
          this.haloSprites.push(hs);
          this.haloContainer.addChild(hs);
        } else if (hs.texture !== softCircleTexture) {
          hs.texture = softCircleTexture;
        }
        usedHalos++;
        hs.visible = true;
        hs.position.set(Math.round(sx), Math.round(sy));
        const haloDiam = Math.max(8, radiusScreen * 0.52);
        hs.width = haloDiam;
        hs.height = haloDiam;
        hs.tint = parseHexNumber(light.color, 0xffb866);
        hs.alpha = Math.min(0.055, 0.02 + darkness * 0.045) * light.intensity * flicker;
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (vignetteAlpha > 0.01) {
      ctx.drawImage(this.getVignetteMask(lmW, lmH, vignetteAlpha), 0, 0);
    }
    this.lightmapTexture.source.update();

    this.hideUnusedSprites(this.haloSprites, usedHalos);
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
    if (this.lightmapTexture) {
      this.lightmapTexture.destroy(true);
      this.lightmapTexture = null;
    }
    this.lightmapCanvas = null;
    this.lightmapCtx = null;
    this.lightmapSprite = null;
    this.haloContainer = null;
    this.haloSprites.length = 0;
    this.radialBrushCache.clear();
    this.vignetteMaskCanvas = null;
    this.lightmapActive = false;
    this.lastLmW = 0;
    this.lastLmH = 0;
    this.lastActiveLightCount = 0;
    this.lastUpdateMs = -1;
    this.lastCamX = Number.NaN;
    this.lastCamY = Number.NaN;
    this.lastCamZoom = Number.NaN;
    this.lastDarknessScale = 1;
    this.lastAllowHalos = true;
    this.lastVignetteAlpha = -1;
    this.lastSessionRef = null;
  }
}
