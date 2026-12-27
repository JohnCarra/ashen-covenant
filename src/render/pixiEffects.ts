import {
  Container,
  Filter,
  GlProgram,
  Particle,
  ParticleContainer,
  Rectangle,
  Texture,
  defaultFilterVert,
} from "pixi.js";
import type { GridMap } from "../core/grid";
import {
  isPlayableAmbientParticleTile,
  wrapPointInTileBounds,
  type AmbientParticleStyle,
  type LightingMode,
  type PlayableTileBounds,
} from "../core/lighting";
import type { AshCorruptionTier } from "../core/relics";
import type { CameraState } from "./camera";
import { gridToScreen } from "./isoProjection";

export type EffectsQuality = "high" | "reduced";

export const EFFECTS_QUALITY_STORAGE_KEY = "ashen_covenant_effects_quality_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadEffectsQuality(storage?: StorageLike | null): EffectsQuality {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== "undefined"
          ? window.localStorage
          : null;
    if (!store) return "high";
    const raw = store.getItem(EFFECTS_QUALITY_STORAGE_KEY);
    return raw === "reduced" ? "reduced" : "high";
  } catch {
    return "high";
  }
}

export function saveEffectsQuality(
  quality: EffectsQuality,
  storage?: StorageLike | null
): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== "undefined"
          ? window.localStorage
          : null;
    if (!store) return;
    store.setItem(EFFECTS_QUALITY_STORAGE_KEY, quality);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function toggleEffectsQuality(current: EffectsQuality): EffectsQuality {
  return current === "high" ? "reduced" : "high";
}

export interface ResolvedEffectsProfile {
  readonly quality: EffectsQuality;
  readonly useAdditiveVfx: boolean;
  readonly useVfxBloomHalos: boolean;
  readonly useLightHalos: boolean;
  readonly useWaterShimmer: boolean;
  readonly ambientDarknessScale: number;
  readonly vignetteStrength: number;
  readonly applyGrimdarkGrade: boolean;
  readonly applyCorruptionFilter: boolean;
  readonly corruptionGradeAlpha: number;
  readonly applyHeatShimmer: boolean;
  readonly useCloudShadows: boolean;
  readonly ambientParticleCount: number;
  readonly brazierEmbersPerSource: number;
  readonly shadowMistCount: number;
  readonly ambientStyle: AmbientParticleStyle;
}

export function resolveEffectsProfile(options: {
  readonly quality: EffectsQuality;
  readonly corruptionTier: AshCorruptionTier;
  readonly ambientStyle: AmbientParticleStyle;
  readonly heatShimmer: boolean;
  readonly isWebGL: boolean;
  readonly lightingMode?: LightingMode;
}): ResolvedEffectsProfile {
  const isHigh = options.quality === "high";
  const canUseFilters = isHigh && options.isWebGL;
  const isDaylight = options.lightingMode === "daylight";
  const isOvercast = options.lightingMode === "overcast";
  const isOutdoor = isDaylight || isOvercast;

  let corruptionGradeAlpha = 0;
  if (canUseFilters && options.corruptionTier !== "unblemished") {
    switch (options.corruptionTier) {
      case "ashen":
        // Keep bright sunlit towns/Outlands crisp at low Corruption; apply subtly in overcast
        corruptionGradeAlpha = isDaylight ? 0 : isOvercast ? 0.14 : 0.22;
        break;
      case "frayed":
        corruptionGradeAlpha = isDaylight ? 0.28 : isOvercast ? 0.3 : 0.36;
        break;
      case "consumed":
        corruptionGradeAlpha = isDaylight ? 0.44 : isOvercast ? 0.46 : 0.5;
        break;
      default:
        corruptionGradeAlpha = 0;
        break;
    }
  }

  let ambientParticleCount = 0;
  if (options.ambientStyle !== "none") {
    if (options.ambientStyle === "embers") {
      ambientParticleCount = isHigh ? 42 : 12;
    } else if (options.ambientStyle === "ash") {
      ambientParticleCount = isHigh ? 36 : 12;
    } else {
      // cellar dust
      ambientParticleCount = isHigh ? 30 : 10;
    }
  }

  return {
    quality: options.quality,
    useAdditiveVfx: isHigh,
    useVfxBloomHalos: isHigh,
    useLightHalos: isHigh && !isOutdoor,
    useWaterShimmer: isHigh,
    ambientDarknessScale: isDaylight ? 0 : isOvercast ? 1.0 : isHigh ? 1.0 : 0.72,
    vignetteStrength: isDaylight
      ? 0
      : isOvercast
        ? isHigh
          ? 0.85
          : 0.4
        : isHigh
          ? 1.0
          : 0.4,
    applyGrimdarkGrade: canUseFilters && !isOutdoor,
    applyCorruptionFilter: corruptionGradeAlpha > 0,
    corruptionGradeAlpha,
    applyHeatShimmer: canUseFilters && options.heatShimmer,
    useCloudShadows: isDaylight && canUseFilters,
    ambientParticleCount,
    brazierEmbersPerSource: isHigh ? 5 : 1,
    shadowMistCount: isOutdoor ? 0 : isHigh ? 14 : 4,
    ambientStyle: options.ambientStyle,
  };
}

/**
 * Single-pass GLSL ES 3.0 dark-fantasy color-grading shader unifying:
 * 1. Optional furnace heat shimmer UV displacement
 * 2. Subtle crushed blacks + gentle S-curve contrast
 * 3. Cold-shadow / warm-highlight split-toning
 * 4. Unified Ash-Corruption tier desaturation & hue shift
 * Premultiplied-alpha safe throughout so zero alpha fringes appear.
 */
export const GRIMDARK_GRADE_FRAG = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec4 uInputClamp;
uniform float uTime;
uniform float uShimmerStrength;
uniform float uShadowCrush;
uniform float uContrast;
uniform float uSplitTone;
uniform float uCorruptionIntensity;
uniform float uCorruptionDesat;
uniform float uCorruptR;
uniform float uCorruptG;
uniform float uCorruptB;

void main() {
  vec2 uv = vTextureCoord;
  if (uShimmerStrength > 0.001) {
    vec2 local = vTextureCoord * uInputSize.xy / max(uOutputFrame.zw, vec2(1.0));
    float wave = sin(local.y * 34.0 - uTime * 3.8 + local.x * 8.0) * 0.65
               + cos(local.y * 56.0 - uTime * 5.2) * 0.35;
    float edgeMask = smoothstep(0.0, 0.2, local.y) * smoothstep(1.0, 0.72, local.y);
    vec2 offset = vec2(wave * uShimmerStrength * edgeMask, 0.0) * uInputSize.zw;
    uv = clamp(vTextureCoord + offset, uInputClamp.xy, uInputClamp.zw);
  }

  vec4 tex = texture(uTexture, uv);
  if (tex.a <= 0.0001) {
    finalColor = vec4(0.0);
    return;
  }

  // Unpremultiply cleanly before tonal transforms
  vec3 rgb = clamp(tex.rgb / tex.a, 0.0, 1.0);

  // Subtle shadow crush to deepen unlit darks without burying midtones
  rgb = clamp((rgb - vec3(uShadowCrush)) / max(1.0 - uShadowCrush, 0.001), 0.0, 1.0);

  // Gentle S-curve contrast blend
  vec3 sCurve = rgb * rgb * (3.0 - 2.0 * rgb);
  rgb = mix(rgb, sCurve, uContrast);

  // Cold-shadow / warm-highlight split-toning
  float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
  float shadowWeight = smoothstep(0.54, 0.06, luma);
  float highWeight = smoothstep(0.46, 0.92, luma);
  vec3 shadowBias = vec3(-0.022, -0.006, 0.036) * shadowWeight * uSplitTone;
  vec3 highBias = vec3(0.038, 0.016, -0.022) * highWeight * uSplitTone;
  rgb = clamp(rgb + shadowBias + highBias, 0.0, 1.0);

  // Unified Ash-Corruption tier grading (avoids stacking multiple full-screen filters)
  if (uCorruptionIntensity > 0.001) {
    float cLuma = dot(rgb, vec3(0.299, 0.587, 0.114));
    vec3 desat = mix(rgb, vec3(cLuma), uCorruptionDesat * uCorruptionIntensity);
    vec3 corruptTint = vec3(uCorruptR, uCorruptG, uCorruptB);
    rgb = clamp(mix(desat, desat * corruptTint, uCorruptionIntensity), 0.0, 1.0);
  }

  // Re-premultiply alpha for PixiJS v8 output
  finalColor = vec4(rgb * tex.a, tex.a);
}
`;

export interface CorruptionGradeParams {
  readonly desat: number;
  readonly tintR: number;
  readonly tintG: number;
  readonly tintB: number;
}

export function resolveCorruptionGradeParams(
  tier: AshCorruptionTier
): CorruptionGradeParams {
  switch (tier) {
    case "ashen":
      return { desat: 0.28, tintR: 0.95, tintG: 0.91, tintB: 1.02 };
    case "frayed":
      return { desat: 0.44, tintR: 0.94, tintG: 0.83, tintB: 1.05 };
    case "consumed":
      return { desat: 0.56, tintR: 1.06, tintG: 0.74, tintB: 1.03 };
    default:
      return { desat: 0, tintR: 1, tintG: 1, tintB: 1 };
  }
}

export interface ScreenFireEmitter {
  readonly sx: number;
  readonly sy: number;
  readonly phase: number;
  readonly liftPx: number;
  readonly spreadPx: number;
}

export interface AmbientParticleMapContext {
  readonly grid: Pick<GridMap, "width" | "height" | "tiles">;
  readonly bounds: PlayableTileBounds;
  readonly fog: readonly (readonly number[])[];
  readonly camera: CameraState;
}

interface AmbientParticleState {
  readonly particle: Particle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gx: number;
  gy: number;
  vgx: number;
  vgy: number;
  liftPx: number;
  phase: number;
  baseAlpha: number;
  swayAmp: number;
  swayFreq: number;
}

interface ShadowMistState {
  readonly particle: Particle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gx: number;
  gy: number;
  vgx: number;
  vgy: number;
  phase: number;
  baseAlpha: number;
}

const MAX_AMBIENT_PARTICLES = 44;
const MAX_BRAZIER_EMBERS = 64;
const MAX_SHADOW_MIST = 16;

function deterministicHash(seed: number): number {
  let n = Math.imul(seed * 1597334677 + 1013904223, 2246822519);
  n = (n ^ (n >>> 15)) >>> 0;
  return (n & 0xffff) / 0xffff;
}

/**
 * Manages the single-pass GLSL ES 3.0 dark-fantasy color-grading Filter (unified
 * with Corruption-tier grading and optional furnace heat shimmer) alongside pooled
 * ParticleContainers for ambient ash/dust, rising brazier ember sparks, and subtle
 * drifting shadow mist.
 */
export class AtmosphericEffectsSystem {
  private grimdarkFilter: Filter | null = null;
  private filterApplied = false;

  private particleContainer: ParticleContainer<Particle> | null = null;
  private readonly pool: AmbientParticleState[] = [];
  private activeStyle: AmbientParticleStyle = "none";

  private emberContainer: ParticleContainer<Particle> | null = null;
  private readonly emberPool: Particle[] = [];

  private mistContainer: ParticleContainer<Particle> | null = null;
  private readonly mistPool: ShadowMistState[] = [];
  private mistConfigured = false;
  private activeBoundsSig = "";
  private activeMistBoundsSig = "";

  private lastTimeSec = -1;
  private lastVw = 0;
  private lastVh = 0;

  public attachParticles(vfxLayer: Container, particleTexture: Texture): void {
    this.detachParticles();

    // 1. Subtle drifting shadow mist in shadowed areas (behind crisp sparks)
    const mistContainer = new ParticleContainer<Particle>({
      texture: particleTexture,
      dynamicProperties: {
        position: true,
        color: true,
        vertex: false,
        rotation: false,
        uvs: false,
      },
      boundsArea: new Rectangle(0, 0, 1280, 720),
    });
    mistContainer.label = "shadowMistPool";
    mistContainer.blendMode = "normal";

    const mistParticles: Particle[] = [];
    for (let i = 0; i < MAX_SHADOW_MIST; i++) {
      const scale = 1.25 + deterministicHash(i * 19 + 11) * 1.15;
      const p = new Particle({
        texture: particleTexture,
        x: -200,
        y: -200,
        scaleX: scale,
        scaleY: scale * 0.48,
        anchorX: 0.5,
        anchorY: 0.5,
        tint: i % 2 === 0 ? 0x1b2436 : 0x282b34,
        alpha: 0,
      });
      mistParticles.push(p);
      this.mistPool.push({
        particle: p,
        x: deterministicHash(i * 29 + 5),
        y: deterministicHash(i * 43 + 7),
        vx: 7 + deterministicHash(i * 59 + 3) * 11,
        vy: -2 + deterministicHash(i * 67 + 9) * 4,
        gx: 0,
        gy: 0,
        vgx: 0.14 + deterministicHash(i * 59 + 3) * 0.22,
        vgy: -0.06 + deterministicHash(i * 67 + 9) * 0.12,
        phase: deterministicHash(i * 37 + 1) * Math.PI * 2,
        baseAlpha: 0.045 + deterministicHash(i * 53 + 13) * 0.045,
      });
    }
    mistContainer.addParticle(...mistParticles);
    vfxLayer.addChild(mistContainer);
    this.mistContainer = mistContainer;
    this.mistConfigured = false;

    // 2. Zone-wide ambient particles (ash / embers / cellar dust)
    const container = new ParticleContainer<Particle>({
      texture: particleTexture,
      dynamicProperties: {
        position: true,
        color: true,
        vertex: false,
        rotation: false,
        uvs: false,
      },
      boundsArea: new Rectangle(0, 0, 1280, 720),
    });
    container.label = "ambientParticlePool";

    const particles: Particle[] = [];
    for (let i = 0; i < MAX_AMBIENT_PARTICLES; i++) {
      const s = 0.045 + deterministicHash(i * 13 + 7) * 0.055;
      const p = new Particle({
        texture: particleTexture,
        x: -100,
        y: -100,
        scaleX: s,
        scaleY: s,
        anchorX: 0.5,
        anchorY: 0.5,
        tint: 0xd8d0c4,
        alpha: 0,
      });
      particles.push(p);
      this.pool.push({
        particle: p,
        x: deterministicHash(i * 31 + 1),
        y: deterministicHash(i * 47 + 3),
        vx: 0,
        vy: 0,
        gx: 0,
        gy: 0,
        vgx: 0,
        vgy: 0,
        liftPx: 8 + deterministicHash(i * 61 + 19) * 32,
        phase: deterministicHash(i * 19 + 5) * Math.PI * 2,
        baseAlpha: 0.25 + deterministicHash(i * 29 + 11) * 0.35,
        swayAmp: 6 + deterministicHash(i * 41 + 13) * 14,
        swayFreq: 0.8 + deterministicHash(i * 53 + 17) * 1.4,
      });
    }
    container.addParticle(...particles);
    vfxLayer.addChild(container);
    this.particleContainer = container;
    this.activeStyle = "none";

    // 3. Pooled rising amber ember sparks over active braziers/bonfires/forges
    const emberContainer = new ParticleContainer<Particle>({
      texture: particleTexture,
      dynamicProperties: {
        position: true,
        color: true,
        vertex: false,
        rotation: false,
        uvs: false,
      },
      boundsArea: new Rectangle(0, 0, 1280, 720),
    });
    emberContainer.label = "brazierEmberPool";
    emberContainer.blendMode = "add";

    const emberParticles: Particle[] = [];
    for (let i = 0; i < MAX_BRAZIER_EMBERS; i++) {
      const s = 0.024 + deterministicHash(i * 23 + 3) * 0.022;
      const huePick = deterministicHash(i * 41 + 7);
      const tint =
        huePick > 0.65 ? 0xffe08a : huePick > 0.25 ? 0xffa63e : 0xff7b29;
      const p = new Particle({
        texture: particleTexture,
        x: -100,
        y: -100,
        scaleX: s,
        scaleY: s,
        anchorX: 0.5,
        anchorY: 0.5,
        tint,
        alpha: 0,
      });
      emberParticles.push(p);
      this.emberPool.push(p);
    }
    emberContainer.addParticle(...emberParticles);
    vfxLayer.addChild(emberContainer);
    this.emberContainer = emberContainer;
  }

  public getActivePoolCount(): number {
    return this.pool.length;
  }

  public getBrazierEmberPoolCount(): number {
    return this.emberPool.length;
  }

  public getShadowMistPoolCount(): number {
    return this.mistPool.length;
  }

  public isGrimdarkFilterApplied(): boolean {
    return this.filterApplied;
  }

  private configureStyle(
    style: AmbientParticleStyle,
    vw: number,
    vh: number,
    bounds?: PlayableTileBounds
  ): void {
    this.activeStyle = style;
    this.activeBoundsSig = bounds
      ? `${bounds.minGx.toFixed(2)},${bounds.maxGx.toFixed(2)},${bounds.minGy.toFixed(2)},${bounds.maxGy.toFixed(2)}`
      : "";
    if (!this.particleContainer) return;

    const spanX = bounds ? Math.max(0, bounds.maxGx - bounds.minGx) : 0;
    const spanY = bounds ? Math.max(0, bounds.maxGy - bounds.minGy) : 0;

    this.particleContainer.blendMode = style === "embers" ? "add" : "normal";
    for (let i = 0; i < this.pool.length; i++) {
      const st = this.pool[i];
      const h1 = deterministicHash(i * 17 + 3);
      const h2 = deterministicHash(i * 23 + 9);
      const h3 = deterministicHash(i * 37 + 15);
      st.x = h1 * vw;
      st.y = h2 * vh;
      if (bounds) {
        st.gx = bounds.minGx + h1 * spanX;
        st.gy = bounds.minGy + h2 * spanY;
      }

      if (style === "embers") {
        st.vx = -6 + h3 * 18;
        st.vy = -(16 + h1 * 24);
        st.vgx = -0.18 + h3 * 0.36;
        st.vgy = -(0.24 + h1 * 0.32);
        st.liftPx = 6 + h2 * 38;
        st.baseAlpha = 0.42 + h2 * 0.42;
        st.particle.tint = h3 > 0.45 ? 0xff9a3c : 0xffe082;
      } else if (style === "ash") {
        st.vx = 10 + h3 * 16;
        st.vy = 7 + h1 * 12;
        st.vgx = 0.22 + h3 * 0.28;
        st.vgy = 0.14 + h1 * 0.2;
        st.liftPx = 10 + h2 * 36;
        st.baseAlpha = 0.2 + h2 * 0.26;
        st.particle.tint = h3 > 0.5 ? 0xd0c9bf : 0x99938d;
      } else {
        // cellar dust
        st.vx = -4 + h3 * 8;
        st.vy = -3 + h1 * 6;
        st.vgx = -0.12 + h3 * 0.24;
        st.vgy = -0.1 + h1 * 0.2;
        st.liftPx = 8 + h2 * 30;
        st.baseAlpha = 0.16 + h2 * 0.2;
        st.particle.tint = h3 > 0.5 ? 0xb4bfcc : 0xd0c6b2;
      }
    }
    this.particleContainer.update();
  }

  public updateParticles(
    profile: ResolvedEffectsProfile,
    timeSeconds: number,
    vw: number,
    vh: number,
    darknessOpacity = 0,
    mapContext?: AmbientParticleMapContext
  ): void {
    const dt =
      this.lastTimeSec < 0
        ? 0.016
        : Math.max(0, Math.min(0.08, timeSeconds - this.lastTimeSec));
    this.lastTimeSec = timeSeconds;

    const resized = this.lastVw !== vw || this.lastVh !== vh;
    if (resized) {
      const rect = new Rectangle(0, 0, vw, vh);
      if (this.particleContainer) this.particleContainer.boundsArea = rect;
      if (this.mistContainer) this.mistContainer.boundsArea = rect;
      if (this.emberContainer) this.emberContainer.boundsArea = rect;
      this.lastVw = vw;
      this.lastVh = vh;
    }

    const boundsSig = mapContext
      ? `${mapContext.bounds.minGx.toFixed(2)},${mapContext.bounds.maxGx.toFixed(2)},${mapContext.bounds.minGy.toFixed(2)},${mapContext.bounds.maxGy.toFixed(2)}`
      : "";

    // 1. Zone ambient particles (strictly contained in playable map tile bounds when mapContext is supplied)
    if (this.particleContainer) {
      const count = Math.min(MAX_AMBIENT_PARTICLES, profile.ambientParticleCount);
      if (count <= 0 || profile.ambientStyle === "none") {
        this.particleContainer.visible = false;
      } else {
        this.particleContainer.visible = true;
        if (
          this.activeStyle !== profile.ambientStyle ||
          (mapContext && this.activeBoundsSig !== boundsSig)
        ) {
          this.configureStyle(profile.ambientStyle, vw, vh, mapContext?.bounds);
        }
        this.particleContainer.blendMode =
          profile.ambientStyle === "embers" && profile.useAdditiveVfx
            ? "add"
            : "normal";

        for (let i = 0; i < this.pool.length; i++) {
          const st = this.pool[i];
          if (i >= count) {
            st.particle.alpha = 0;
            continue;
          }

          if (mapContext) {
            const swayTile =
              Math.sin(timeSeconds * st.swayFreq + st.phase) *
              (st.swayAmp / 72);
            const wrapped = wrapPointInTileBounds(
              {
                x: st.gx + (st.vgx + swayTile) * dt,
                y: st.gy + st.vgy * dt,
              },
              mapContext.bounds
            );
            st.gx = wrapped.x;
            st.gy = wrapped.y;

            if (
              !isPlayableAmbientParticleTile(
                { x: st.gx, y: st.gy },
                mapContext.grid,
                mapContext.bounds,
                mapContext.fog
              )
            ) {
              st.particle.alpha = 0;
              continue;
            }

            const screen = gridToScreen(
              st.gx,
              st.gy,
              mapContext.camera,
              vw,
              vh
            );
            const floatLift =
              (st.liftPx + Math.sin(timeSeconds * 1.4 + st.phase) * 6) *
              mapContext.camera.zoom;
            const px = screen.sx;
            const py = screen.sy - floatLift;
            if (px < -16 || px > vw + 16 || py < -16 || py > vh + 16) {
              st.particle.alpha = 0;
              continue;
            }
            st.particle.x = px;
            st.particle.y = py;
          } else {
            st.x +=
              (st.vx + Math.sin(timeSeconds * st.swayFreq + st.phase) * st.swayAmp) *
              dt;
            st.y += st.vy * dt;

            if (st.x < -16) st.x = vw + 12;
            if (st.x > vw + 16) st.x = -12;
            if (st.y < -16) st.y = vh + 12;
            if (st.y > vh + 16) st.y = -12;

            st.particle.x = st.x;
            st.particle.y = st.y;
          }

          const pulse = 0.72 + Math.sin(timeSeconds * 2.2 + st.phase) * 0.28;
          st.particle.alpha = st.baseAlpha * pulse;
        }
      }
    }

    // 2. Subtle drifting shadow mist in dark areas (also clamped inside playable map bounds)
    if (this.mistContainer) {
      const mistCount =
        darknessOpacity >= 0.32
          ? Math.min(MAX_SHADOW_MIST, profile.shadowMistCount)
          : 0;
      if (mistCount <= 0) {
        this.mistContainer.visible = false;
      } else {
        this.mistContainer.visible = true;
        if (
          !this.mistConfigured ||
          (mapContext && this.activeMistBoundsSig !== boundsSig)
        ) {
          const spanX = mapContext
            ? Math.max(0, mapContext.bounds.maxGx - mapContext.bounds.minGx)
            : 0;
          const spanY = mapContext
            ? Math.max(0, mapContext.bounds.maxGy - mapContext.bounds.minGy)
            : 0;
          for (let i = 0; i < this.mistPool.length; i++) {
            const m = this.mistPool[i];
            const h1 = deterministicHash(i * 29 + 5);
            const h2 = deterministicHash(i * 43 + 7);
            m.x = h1 * vw;
            m.y = h2 * vh;
            if (mapContext) {
              m.gx = mapContext.bounds.minGx + h1 * spanX;
              m.gy = mapContext.bounds.minGy + h2 * spanY;
            }
          }
          this.mistConfigured = true;
          this.activeMistBoundsSig = boundsSig;
        }
        const darknessFactor = Math.min(1, (darknessOpacity - 0.25) / 0.55);
        const qualityAlphaScale = profile.quality === "high" ? 1 : 0.55;
        for (let i = 0; i < this.mistPool.length; i++) {
          const m = this.mistPool[i];
          if (i >= mistCount) {
            m.particle.alpha = 0;
            continue;
          }

          if (mapContext) {
            const wrapped = wrapPointInTileBounds(
              {
                x: m.gx + (m.vgx + Math.sin(timeSeconds * 0.35 + m.phase) * 0.08) * dt,
                y: m.gy + (m.vgy + Math.cos(timeSeconds * 0.28 + m.phase) * 0.06) * dt,
              },
              mapContext.bounds
            );
            m.gx = wrapped.x;
            m.gy = wrapped.y;

            if (
              !isPlayableAmbientParticleTile(
                { x: m.gx, y: m.gy },
                mapContext.grid,
                mapContext.bounds,
                mapContext.fog
              )
            ) {
              m.particle.alpha = 0;
              continue;
            }

            const screen = gridToScreen(
              m.gx,
              m.gy,
              mapContext.camera,
              vw,
              vh
            );
            if (
              screen.sx < -140 ||
              screen.sx > vw + 140 ||
              screen.sy < -100 ||
              screen.sy > vh + 100
            ) {
              m.particle.alpha = 0;
              continue;
            }
            m.particle.x = screen.sx;
            m.particle.y = screen.sy - 8 * mapContext.camera.zoom;
          } else {
            m.x += (m.vx + Math.sin(timeSeconds * 0.35 + m.phase) * 4) * dt;
            m.y += (m.vy + Math.cos(timeSeconds * 0.28 + m.phase) * 2.5) * dt;
            if (m.x > vw + 140) m.x = -140;
            if (m.x < -140) m.x = vw + 140;
            if (m.y > vh + 100) m.y = -100;
            if (m.y < -100) m.y = vh + 100;

            m.particle.x = m.x;
            m.particle.y = m.y;
          }

          const wave = 0.72 + 0.28 * Math.sin(timeSeconds * 0.75 + m.phase);
          m.particle.alpha = m.baseAlpha * darknessFactor * qualityAlphaScale * wave;
        }
      }
    }
  }

  /**
   * Updates pooled rising amber ember sparks above visible braziers, bonfires,
   * and forges using deterministic lifecycle progression (zero per-frame allocations).
   */
  public updateBrazierEmbers(
    emitters: readonly ScreenFireEmitter[],
    emitterCount: number,
    profile: ResolvedEffectsProfile,
    timeSeconds: number,
    zoom: number
  ): void {
    if (!this.emberContainer) return;

    const perSource = profile.brazierEmbersPerSource;
    if (emitterCount <= 0 || perSource <= 0) {
      this.emberContainer.visible = false;
      return;
    }

    this.emberContainer.visible = true;
    this.emberContainer.blendMode = profile.useAdditiveVfx ? "add" : "normal";
    const alphaScale = profile.quality === "high" ? 0.88 : 0.52;

    let cursor = 0;
    for (let e = 0; e < emitterCount && cursor < MAX_BRAZIER_EMBERS; e++) {
      const em = emitters[e];
      for (let s = 0; s < perSource && cursor < MAX_BRAZIER_EMBERS; s++) {
        const p = this.emberPool[cursor++];
        const seed = em.phase * 13.7 + s * 4.31;
        const speed = 0.36 + (deterministicHash(Math.floor(seed * 100) + s) * 0.34);
        const life = (timeSeconds * speed + deterministicHash(s * 31 + Math.floor(em.phase * 17))) % 1;
        const sway =
          Math.sin(timeSeconds * (2.6 + (s % 3) * 0.9) + seed) *
          (em.spreadPx * (0.35 + life * 0.9)) *
          zoom;
        const driftX = (deterministicHash(s * 19 + 5) - 0.5) * em.spreadPx * zoom;
        const risePx = (em.liftPx + life * 48) * zoom;

        p.x = em.sx + driftX + sway;
        p.y = em.sy - risePx;

        // Smooth fade in right above flame bowl, twinkle, then fade out aloft
        const fadeIn = Math.min(1, life / 0.16);
        const fadeOut = Math.max(0, 1 - Math.max(0, (life - 0.42) / 0.58));
        const twinkle = 0.72 + 0.28 * Math.sin(timeSeconds * 11.5 + seed * 2.1);
        p.alpha = fadeIn * fadeOut * twinkle * alphaScale;
      }
    }

    for (let i = cursor; i < this.emberPool.length; i++) {
      this.emberPool[i].alpha = 0;
    }
  }

  public syncPostProcessing(
    worldRoot: Container,
    screenRect: Rectangle,
    profile: ResolvedEffectsProfile,
    corruptionTier: AshCorruptionTier,
    timeSeconds: number
  ): void {
    const canCompileShaders = typeof document !== "undefined";
    const wantFilter =
      (profile.applyGrimdarkGrade || profile.applyCorruptionFilter) &&
      canCompileShaders;

    if (!wantFilter) {
      if (this.filterApplied || worldRoot.filters !== null) {
        worldRoot.filters = null;
        worldRoot.filterArea = undefined;
        this.filterApplied = false;
      }
      return;
    }

    if (!this.grimdarkFilter) {
      const glProgram = GlProgram.from({
        vertex: defaultFilterVert,
        fragment: GRIMDARK_GRADE_FRAG,
        name: "ashen-grimdark-grade-filter",
      });
      this.grimdarkFilter = new Filter({
        glProgram,
        resources: {
          gradeUniforms: {
            uTime: { value: 0, type: "f32" },
            uShimmerStrength: { value: 0, type: "f32" },
            uShadowCrush: { value: 0.028, type: "f32" },
            uContrast: { value: 0.16, type: "f32" },
            uSplitTone: { value: 1.0, type: "f32" },
            uCorruptionIntensity: { value: 0, type: "f32" },
            uCorruptionDesat: { value: 0, type: "f32" },
            uCorruptR: { value: 1, type: "f32" },
            uCorruptG: { value: 1, type: "f32" },
            uCorruptB: { value: 1, type: "f32" },
          },
        },
        resolution: "inherit",
      });
    }

    const corrupt = resolveCorruptionGradeParams(corruptionTier);
    const gradeUniforms = (
      this.grimdarkFilter.resources.gradeUniforms as {
        uniforms: {
          uTime: number;
          uShimmerStrength: number;
          uShadowCrush: number;
          uContrast: number;
          uSplitTone: number;
          uCorruptionIntensity: number;
          uCorruptionDesat: number;
          uCorruptR: number;
          uCorruptG: number;
          uCorruptB: number;
        };
      }
    ).uniforms;

    gradeUniforms.uTime = timeSeconds;
    gradeUniforms.uShimmerStrength = profile.applyHeatShimmer ? 1.4 : 0;
    gradeUniforms.uShadowCrush = profile.applyGrimdarkGrade ? 0.012 : 0;
    gradeUniforms.uContrast = profile.applyGrimdarkGrade ? 0.1 : 0;
    gradeUniforms.uSplitTone = profile.applyGrimdarkGrade ? 1.0 : 0;
    gradeUniforms.uCorruptionIntensity = profile.applyCorruptionFilter
      ? profile.corruptionGradeAlpha
      : 0;
    gradeUniforms.uCorruptionDesat = corrupt.desat;
    gradeUniforms.uCorruptR = corrupt.tintR;
    gradeUniforms.uCorruptG = corrupt.tintG;
    gradeUniforms.uCorruptB = corrupt.tintB;

    worldRoot.filterArea = screenRect;
    if (!this.filterApplied) {
      worldRoot.filters = [this.grimdarkFilter];
      this.filterApplied = true;
    }
  }

  public detachParticles(): void {
    this.particleContainer = null;
    this.pool.length = 0;
    this.activeStyle = "none";
    this.emberContainer = null;
    this.emberPool.length = 0;
    this.mistContainer = null;
    this.mistPool.length = 0;
    this.mistConfigured = false;
    this.activeBoundsSig = "";
    this.activeMistBoundsSig = "";
    this.lastTimeSec = -1;
    this.lastVw = 0;
    this.lastVh = 0;
  }

  public disposeFilters(worldRoot?: Container | null): void {
    if (worldRoot) {
      worldRoot.filters = null;
      worldRoot.filterArea = undefined;
    }
    this.grimdarkFilter?.destroy();
    this.grimdarkFilter = null;
    this.filterApplied = false;
  }

  public disposeAll(worldRoot?: Container | null): void {
    this.detachParticles();
    this.disposeFilters(worldRoot);
  }
}
