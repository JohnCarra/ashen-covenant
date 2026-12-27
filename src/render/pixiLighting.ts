import {
  Color,
  Container,
  RenderTexture,
  Sprite,
  Texture,
  type Renderer,
} from "pixi.js";
import {
  collectZoneLightSources,
  computeFlickerMultiplier,
  type DynamicLightKind,
  type DynamicLightSource,
  type ZoneLightingPreset,
} from "../core/lighting";
import type { GameSessionState } from "../core/session";
import type { CameraState } from "./camera";
import type { IsoRenderOptions } from "./canvasRenderer";
import { gridToScreen } from "./isoProjection";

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

/**
 * Manages the GPU offscreen half-resolution multiplicative lightmap (`RenderTexture`
 * with `scaleMode: "linear"`) rendered via PixiJS v8 options syntax
 * `renderer.render({ container, target, clear: true, clearColor })`, composited
 * over world geometry with standard GPU `blendMode = "multiply"`, plus a separate
 * restrained low-alpha `"add"` pass for hot flame cores and sparks.
 */
export class DynamicLightingSystem {
  private lightmapRT: RenderTexture | null = null;
  private lightStage: Container | null = null;
  private readonly lightSprites: Sprite[] = [];

  private lightmapSprite: Sprite | null = null;
  private flameGlowContainer: Container | null = null;
  private readonly flameGlowSprites: Sprite[] = [];

  private lightmapActive = false;
  private lastLmW = 0;
  private lastLmH = 0;
  private lastActiveLightCount = 0;
  private lastRenderTargetAllocCount = 0;

  public attach(lightingLayer: Container): void {
    this.detachAndDestroy();

    this.lightStage = new Container({ label: "offscreenLightmapStage" });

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
    }
  ): void {
    if (!this.lightmapSprite || !this.flameGlowContainer || !this.lightStage) {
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
      this.hideUnusedSprites(this.lightSprites, 0);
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

    const lights = collectZoneLightSources(session, preset, {
      relics: options.relics,
      unitRenderPos: options.unitRenderPos,
    });
    this.lastActiveLightCount = lights.length;

    const zoom = camera.zoom;
    const time = options.timeSeconds;
    let usedLights = 0;
    let usedFlameGlows = 0;

    for (let i = 0; i < lights.length; i++) {
      const light: DynamicLightSource = lights[i];
      const screen = gridToScreen(light.gx, light.gy, camera, vw, vh);
      const sx = screen.sx;
      const sy = screen.sy - light.liftPx * zoom;

      const radiusFlicker = computeFlickerMultiplier(
        time,
        light.phase,
        light.flickerAmp,
        light.flickerSpeed
      );
      const intensityFlicker = computeFlickerMultiplier(
        time,
        light.phase + 1.13,
        light.flickerAmp * 0.85,
        light.flickerSpeed * 1.21
      );
      const radiusScreen = light.radiusPx * zoom * radiusFlicker;

      if (
        sx + radiusScreen < 0 ||
        sx - radiusScreen > vw ||
        sy + radiusScreen < 0 ||
        sy - radiusScreen > vh
      ) {
        continue;
      }

      const colorNum = parseHexNumber(light.color, 0xffcb84);

      // 1. Accumulate warm/cool radial light into offscreen lightmapRT with blendMode = "add"
      let ls = this.lightSprites[usedLights];
      if (!ls) {
        ls = new Sprite({ texture: softCircleTexture, roundPixels: false });
        ls.anchor.set(0.5, 0.5);
        ls.blendMode = "add";
        this.lightSprites.push(ls);
        this.lightStage.addChild(ls);
      } else if (ls.texture !== softCircleTexture) {
        ls.texture = softCircleTexture;
      }
      usedLights++;
      ls.visible = true;
      ls.position.set(sx * LIGHTMAP_SCALE, sy * LIGHTMAP_SCALE);
      const diamLm = Math.max(4, radiusScreen * 2 * LIGHTMAP_SCALE);
      ls.width = diamLm;
      ls.height = diamLm;
      ls.tint = colorNum;
      ls.alpha = Math.max(0, Math.min(0.95, light.intensity * intensityFlicker));

      // 2. Restrained low-alpha "add" core glow strictly for hot flame cores (never bleaching floor stonework)
      if (allowHalos && darkness >= 0.18 && isHotFlameCoreKind(light.kind)) {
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
        fg.position.set(Math.round(sx), Math.round(sy));
        const coreDiam = Math.max(10, radiusScreen * 0.34);
        fg.width = coreDiam;
        fg.height = coreDiam;
        fg.tint = colorNum;
        fg.alpha =
          Math.min(0.085, 0.03 + darkness * 0.065) *
          light.intensity *
          intensityFlicker;
      }
    }

    this.hideUnusedSprites(this.lightSprites, usedLights);
    this.hideUnusedSprites(this.flameGlowSprites, usedFlameGlows);

    // Clear offscreen lightmapRT to the zone's deep dark ambient shadow color and accumulate lights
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
    this.releaseRenderTexture();
    if (this.lightStage) {
      this.lightStage.destroy({ children: true });
      this.lightStage = null;
    }
    this.lightSprites.length = 0;
    this.lightmapSprite = null;
    this.flameGlowContainer = null;
    this.flameGlowSprites.length = 0;
    this.lightmapActive = false;
    this.lastActiveLightCount = 0;
  }
}
