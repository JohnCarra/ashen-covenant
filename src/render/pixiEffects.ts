import {
  ColorMatrixFilter,
  Container,
  Filter,
  Particle,
  ParticleContainer,
  Rectangle,
  Texture,
  defaultFilterVert,
} from "pixi.js";
import type { AmbientParticleStyle } from "../core/lighting";
import type { AshCorruptionTier } from "../core/relics";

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
  readonly applyCorruptionFilter: boolean;
  readonly corruptionGradeAlpha: number;
  readonly applyHeatShimmer: boolean;
  readonly ambientParticleCount: number;
  readonly ambientStyle: AmbientParticleStyle;
}

export function resolveEffectsProfile(options: {
  readonly quality: EffectsQuality;
  readonly corruptionTier: AshCorruptionTier;
  readonly ambientStyle: AmbientParticleStyle;
  readonly heatShimmer: boolean;
  readonly isWebGL: boolean;
}): ResolvedEffectsProfile {
  const isHigh = options.quality === "high";
  const canUseFilters = isHigh && options.isWebGL;

  let corruptionGradeAlpha = 0;
  if (canUseFilters && options.corruptionTier !== "unblemished") {
    switch (options.corruptionTier) {
      case "ashen":
        corruptionGradeAlpha = 0.22;
        break;
      case "frayed":
        corruptionGradeAlpha = 0.36;
        break;
      case "consumed":
        corruptionGradeAlpha = 0.5;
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
    useLightHalos: isHigh,
    useWaterShimmer: isHigh,
    ambientDarknessScale: isHigh ? 1.0 : 0.72,
    vignetteStrength: isHigh ? 1.0 : 0.4,
    applyCorruptionFilter: corruptionGradeAlpha > 0,
    corruptionGradeAlpha,
    applyHeatShimmer: canUseFilters && options.heatShimmer,
    ambientParticleCount,
    ambientStyle: options.ambientStyle,
  };
}

const HEAT_SHIMMER_FRAG = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec4 uInputClamp;
uniform float uTime;
uniform float uStrength;

void main() {
  vec2 local = vTextureCoord * uInputSize.xy / uOutputFrame.zw;
  float wave = sin(local.y * 34.0 - uTime * 3.8 + local.x * 8.0) * 0.65
             + cos(local.y * 56.0 - uTime * 5.2) * 0.35;
  float edgeMask = smoothstep(0.0, 0.2, local.y) * smoothstep(1.0, 0.72, local.y);
  vec2 offset = vec2(wave * uStrength * edgeMask, 0.0) * uInputSize.zw;
  vec2 uv = clamp(vTextureCoord + offset, uInputClamp.xy, uInputClamp.zw);
  finalColor = texture(uTexture, uv);
}
`;

interface AmbientParticleState {
  readonly particle: Particle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  baseAlpha: number;
  swayAmp: number;
  swayFreq: number;
}

const MAX_AMBIENT_PARTICLES = 44;

function deterministicHash(seed: number): number {
  let n = Math.imul(seed * 1597334677 + 1013904223, 2246822519);
  n = (n ^ (n >>> 15)) >>> 0;
  return (n & 0xffff) / 0xffff;
}

/**
 * Manages GPU post-processing filters (Corruption-tier ColorMatrixFilter and
 * optional furnace heat shimmer) and a pooled ParticleContainer for ambient
 * ash motes, forge embers, and cellar dust.
 */
export class AtmosphericEffectsSystem {
  private corruptionFilter: ColorMatrixFilter | null = null;
  private heatShimmerFilter: Filter | null = null;
  private lastCorruptionTier: AshCorruptionTier | null = null;
  private lastFilterSignature = "";

  private particleContainer: ParticleContainer<Particle> | null = null;
  private readonly pool: AmbientParticleState[] = [];
  private activeStyle: AmbientParticleStyle = "none";
  private lastTimeSec = -1;
  private lastVw = 0;
  private lastVh = 0;

  public attachParticles(vfxLayer: Container, particleTexture: Texture): void {
    this.detachParticles();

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
  }

  public getActivePoolCount(): number {
    return this.pool.length;
  }

  private configureStyle(style: AmbientParticleStyle, vw: number, vh: number): void {
    this.activeStyle = style;
    if (!this.particleContainer) return;

    this.particleContainer.blendMode = style === "embers" ? "add" : "normal";
    for (let i = 0; i < this.pool.length; i++) {
      const st = this.pool[i];
      const h1 = deterministicHash(i * 17 + 3);
      const h2 = deterministicHash(i * 23 + 9);
      const h3 = deterministicHash(i * 37 + 15);
      st.x = h1 * vw;
      st.y = h2 * vh;

      if (style === "embers") {
        st.vx = -6 + h3 * 18;
        st.vy = -(16 + h1 * 24);
        st.baseAlpha = 0.42 + h2 * 0.42;
        st.particle.tint = h3 > 0.45 ? 0xff9a3c : 0xffe082;
      } else if (style === "ash") {
        st.vx = 10 + h3 * 16;
        st.vy = 7 + h1 * 12;
        st.baseAlpha = 0.2 + h2 * 0.28;
        st.particle.tint = h3 > 0.5 ? 0xd9d2c8 : 0xa6a09a;
      } else {
        // cellar dust
        st.vx = -4 + h3 * 8;
        st.vy = -3 + h1 * 6;
        st.baseAlpha = 0.16 + h2 * 0.22;
        st.particle.tint = h3 > 0.5 ? 0xc2ccd8 : 0xdfd4be;
      }
    }
    this.particleContainer.update();
  }

  public updateParticles(
    profile: ResolvedEffectsProfile,
    timeSeconds: number,
    vw: number,
    vh: number
  ): void {
    if (!this.particleContainer) return;

    const count = Math.min(MAX_AMBIENT_PARTICLES, profile.ambientParticleCount);
    if (count <= 0 || profile.ambientStyle === "none") {
      this.particleContainer.visible = false;
      this.lastTimeSec = timeSeconds;
      return;
    }

    this.particleContainer.visible = true;
    if (this.lastVw !== vw || this.lastVh !== vh) {
      this.particleContainer.boundsArea = new Rectangle(0, 0, vw, vh);
      this.lastVw = vw;
      this.lastVh = vh;
    }
    if (this.activeStyle !== profile.ambientStyle) {
      this.configureStyle(profile.ambientStyle, vw, vh);
    }

    const dt =
      this.lastTimeSec < 0
        ? 0.016
        : Math.max(0, Math.min(0.08, timeSeconds - this.lastTimeSec));
    this.lastTimeSec = timeSeconds;

    for (let i = 0; i < this.pool.length; i++) {
      const st = this.pool[i];
      if (i >= count) {
        st.particle.alpha = 0;
        continue;
      }

      st.x += (st.vx + Math.sin(timeSeconds * st.swayFreq + st.phase) * st.swayAmp) * dt;
      st.y += st.vy * dt;

      if (st.x < -16) st.x = vw + 12;
      if (st.x > vw + 16) st.x = -12;
      if (st.y < -16) st.y = vh + 12;
      if (st.y > vh + 16) st.y = -12;

      st.particle.x = st.x;
      st.particle.y = st.y;
      const pulse = 0.72 + Math.sin(timeSeconds * 2.2 + st.phase) * 0.28;
      st.particle.alpha = st.baseAlpha * pulse;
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
    const wantCorruption = profile.applyCorruptionFilter && canCompileShaders;
    const wantShimmer = profile.applyHeatShimmer && canCompileShaders;
    const sig = `${wantCorruption ? corruptionTier : "none"}:${wantShimmer ? 1 : 0}`;

    if (wantCorruption) {
      if (!this.corruptionFilter) {
        this.corruptionFilter = new ColorMatrixFilter();
        this.corruptionFilter.resolution = "inherit";
      }
      if (this.lastCorruptionTier !== corruptionTier) {
        this.corruptionFilter.reset();
        if (corruptionTier === "ashen") {
          // Subtle cool-ash desaturation with a faint purple shadow bias
          this.corruptionFilter.matrix = [
            0.96, 0.02, 0.02, 0, 0,
            0.03, 0.91, 0.04, 0, 0,
            0.04, 0.02, 1.0, 0, 0.01,
            0, 0, 0, 1, 0,
          ];
        } else if (corruptionTier === "frayed") {
          // Stronger desaturated violet-ash grade
          this.corruptionFilter.matrix = [
            0.94, 0.04, 0.06, 0, 0.01,
            0.04, 0.84, 0.06, 0, -0.01,
            0.08, 0.04, 1.04, 0, 0.02,
            0, 0, 0, 1, 0,
          ];
        } else if (corruptionTier === "consumed") {
          // Stark crimson-violet Marrow-ash tint & deep contrast
          this.corruptionFilter.matrix = [
            1.04, 0.05, 0.07, 0, 0.02,
            0.04, 0.76, 0.06, 0, -0.02,
            0.09, 0.04, 1.02, 0, 0.02,
            0, 0, 0, 1, 0,
          ];
        }
        this.lastCorruptionTier = corruptionTier;
      }
      this.corruptionFilter.alpha = profile.corruptionGradeAlpha;
    }

    if (wantShimmer) {
      if (!this.heatShimmerFilter) {
        this.heatShimmerFilter = Filter.from({
          gl: {
            vertex: defaultFilterVert,
            fragment: HEAT_SHIMMER_FRAG,
          },
          resources: {
            shimmerUniforms: {
              uTime: { value: 0, type: "f32" },
              uStrength: { value: 1.4, type: "f32" },
            },
          },
          resolution: "inherit",
        });
      }
      const uniforms = this.heatShimmerFilter.resources.shimmerUniforms as {
        uniforms: { uTime: number };
      };
      uniforms.uniforms.uTime = timeSeconds;
    }

    if (this.lastFilterSignature !== sig) {
      this.lastFilterSignature = sig;
      const nextFilters: Filter[] = [];
      if (wantCorruption && this.corruptionFilter) {
        nextFilters.push(this.corruptionFilter);
      }
      if (wantShimmer && this.heatShimmerFilter) {
        nextFilters.push(this.heatShimmerFilter);
      }
      if (nextFilters.length > 0) {
        worldRoot.filterArea = screenRect;
        worldRoot.filters = nextFilters;
      } else {
        worldRoot.filters = null;
        worldRoot.filterArea = undefined;
      }
    } else if (worldRoot.filters && worldRoot.filters.length > 0) {
      worldRoot.filterArea = screenRect;
    }
  }

  public detachParticles(): void {
    this.particleContainer = null;
    this.pool.length = 0;
    this.activeStyle = "none";
    this.lastTimeSec = -1;
    this.lastVw = 0;
    this.lastVh = 0;
  }

  public disposeFilters(worldRoot?: Container | null): void {
    if (worldRoot) {
      worldRoot.filters = null;
      worldRoot.filterArea = undefined;
    }
    this.corruptionFilter?.destroy();
    this.corruptionFilter = null;
    this.heatShimmerFilter?.destroy();
    this.heatShimmerFilter = null;
    this.lastCorruptionTier = null;
    this.lastFilterSignature = "";
  }

  public disposeAll(worldRoot?: Container | null): void {
    this.detachParticles();
    this.disposeFilters(worldRoot);
  }
}
