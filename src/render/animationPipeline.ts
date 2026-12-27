import { AnimatedSprite, Container, Rectangle, Texture } from "pixi.js";
import { z } from "zod";
import type { EntitySpritePose } from "./sprites";

const SHEET_PATH_PATTERN = /^assets\/[A-Za-z0-9_/-]+\.(?:png|webp)$/;

export const ANIMATION_STATES = [
  "idle",
  "walk",
  "attack",
  "cast",
  "hit",
  "death",
] as const;

export const AnimationStateSchema = z.enum(ANIMATION_STATES);
export type AnimationState = z.infer<typeof AnimationStateSchema>;

export const AnimationSheetPathSchema = z
  .string()
  .trim()
  .regex(
    SHEET_PATH_PATTERN,
    'Animation sheet path must be a safe relative path under "assets/" ending in .png or .webp'
  );

export const AnimationClipSchema = z.object({
  sheet: AnimationSheetPathSchema,
  frameWidth: z.number().int().min(1),
  frameHeight: z.number().int().min(1),
  frameCount: z.number().int().min(1).default(1),
  row: z.number().int().min(0).default(0),
  startCol: z.number().int().min(0).default(0),
  fps: z.number().gt(0).max(120).default(8),
  loop: z.boolean().default(true),
});

export const EntityAnimationStatesSchema = z
  .object({
    idle: AnimationClipSchema.optional(),
    walk: AnimationClipSchema.optional(),
    attack: AnimationClipSchema.optional(),
    cast: AnimationClipSchema.optional(),
    hit: AnimationClipSchema.optional(),
    death: AnimationClipSchema.optional(),
  })
  .strict()
  .refine((states) => Object.values(states).some((clip) => clip !== undefined), {
    message: "Entity animation entry must define at least one clip state",
  });

export const EntityAnimationEntrySchema = z.object({
  anchorX: z.number().min(0).max(1).default(0.5),
  anchorY: z.number().min(0).max(1).default(1),
  drawHeight: z.number().int().min(1).optional(),
  feetOffsetY: z.number().optional(),
  states: EntityAnimationStatesSchema,
});

export const AnimationRegistrySchema = z.object({
  version: z.number().int().min(1).default(1),
  entities: z.record(z.string().trim().min(1), EntityAnimationEntrySchema),
});

export type AnimationClip = z.infer<typeof AnimationClipSchema>;
export type EntityAnimationEntry = z.infer<typeof EntityAnimationEntrySchema>;
export type AnimationRegistry = z.infer<typeof AnimationRegistrySchema>;

export interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ResolvedAnimationClip {
  readonly entityKey: string;
  readonly resolvedState: AnimationState;
  readonly entry: EntityAnimationEntry;
  readonly clip: AnimationClip;
  readonly clipKey: string;
  readonly assetKey: string;
}

export function createAnimationRegistry(raw: unknown): AnimationRegistry {
  return AnimationRegistrySchema.parse(raw);
}

export function getAllAnimationSheetPaths(
  registry: AnimationRegistry
): readonly string[] {
  const unique = new Set<string>();
  for (const entity of Object.values(registry.entities)) {
    for (const clip of Object.values(entity.states)) {
      if (clip) {
        unique.add(clip.sheet);
      }
    }
  }
  return [...unique].sort();
}

/**
 * Deterministically maps an entity instance ID to an initial animation frame
 * index in `[0, frameCount - 1]` using FNV-1a hashing so townsfolk and enemy
 * groups never breathe in lockstep while remaining reproducible across runs.
 */
export function computeDeterministicStartFrame(
  instanceId: string,
  frameCount: number
): number {
  if (!Number.isFinite(frameCount) || frameCount <= 1) {
    return 0;
  }
  const safeCount = Math.floor(frameCount);
  let hash = 2166136261;
  for (let i = 0; i < instanceId.length; i++) {
    hash ^= instanceId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % safeCount;
}

/**
 * PixiJS v8 `AnimatedSprite.animationSpeed` advances frames relative to a 60 FPS
 * ticker delta, so `fps / 60` maps target frames-per-second directly to playback speed.
 */
export function fpsToAnimationSpeed(fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0) {
    return 0;
  }
  return Math.min(120, fps) / 60;
}

export function computeStripFrameRects(
  clip: AnimationClip,
  sheetWidth?: number,
  sheetHeight?: number
): readonly FrameRect[] {
  const rects: FrameRect[] = [];
  const y = clip.row * clip.frameHeight;
  for (let i = 0; i < clip.frameCount; i++) {
    const x = (clip.startCol + i) * clip.frameWidth;
    if (
      sheetWidth !== undefined &&
      sheetHeight !== undefined &&
      (x + clip.frameWidth > sheetWidth || y + clip.frameHeight > sheetHeight)
    ) {
      break;
    }
    rects.push({
      x,
      y,
      width: clip.frameWidth,
      height: clip.frameHeight,
    });
  }
  return rects;
}

export function resolveAnimationState(options: {
  readonly pose?: EntitySpritePose;
  readonly isActing?: boolean;
  readonly isMoving?: boolean;
}): AnimationState {
  if (options.pose === "dead") {
    return "death";
  }
  if (options.pose === "hit") {
    return "hit";
  }
  if (options.pose === "cast") {
    return "cast";
  }
  if (options.pose === "attack") {
    return "attack";
  }
  if (options.isActing) {
    return "attack";
  }
  if (options.isMoving) {
    return "walk";
  }
  return "idle";
}

export function resolveClipWithFallback(
  registry: AnimationRegistry,
  entityKey: string,
  requestedState: AnimationState
): ResolvedAnimationClip | null {
  if (!Object.hasOwn(registry.entities, entityKey)) {
    return null;
  }
  const entry = registry.entities[entityKey];
  let resolvedState: AnimationState | null = null;
  let clip: AnimationClip | undefined = entry.states[requestedState];

  if (clip) {
    resolvedState = requestedState;
  } else if (requestedState === "walk" && entry.states.idle) {
    resolvedState = "idle";
    clip = entry.states.idle;
  } else if (requestedState === "cast" && entry.states.attack) {
    resolvedState = "attack";
    clip = entry.states.attack;
  } else if (requestedState === "attack" && entry.states.cast) {
    resolvedState = "cast";
    clip = entry.states.cast;
  }

  if (!clip || !resolvedState) {
    return null;
  }

  const assetKey = clip.sheet.replace(/^assets\//, "");
  const clipKey = `${entityKey}:${resolvedState}:${clip.sheet}:${clip.row}:${clip.startCol}:${clip.frameWidth}x${clip.frameHeight}x${clip.frameCount}`;
  return {
    entityKey,
    resolvedState,
    entry,
    clip,
    clipKey,
    assetKey,
  };
}

interface ActiveAnimatedSpriteEntry {
  readonly sprite: AnimatedSprite;
  entityKey: string;
  clipKey: string;
  state: AnimationState;
}

export interface AnimatedEntityManagerStats {
  readonly activeSpriteCount: number;
  readonly cachedClipCount: number;
  readonly teardownCount: number;
}

/**
 * Manages PixiJS v8 `AnimatedSprite` instances and sliced sub-textures backed by
 * `data/animations.json`. Preserves nearest-neighbor pixel scaling and performs
 * explicit GPU/VRAM teardown on zone transitions.
 */
export class PixiAnimatedEntityManager {
  private readonly registry: AnimationRegistry;
  private readonly slicedFramesByClipKey = new Map<string, Texture[]>();
  private readonly spritesByInstanceId = new Map<string, ActiveAnimatedSpriteEntry>();
  private readonly usedThisFrame = new Set<string>();
  private teardownCount = 0;

  constructor(registry: AnimationRegistry) {
    this.registry = registry;
  }

  public getRegistry(): AnimationRegistry {
    return this.registry;
  }

  public resolveClip(
    entityKey: string,
    requestedState: AnimationState
  ): ResolvedAnimationClip | null {
    return resolveClipWithFallback(this.registry, entityKey, requestedState);
  }

  public beginFrame(): void {
    this.usedThisFrame.clear();
  }

  public endFrame(): void {
    for (const [instanceId, active] of this.spritesByInstanceId) {
      if (!this.usedThisFrame.has(instanceId)) {
        active.sprite.visible = false;
      }
    }
  }

  public acquireOrUpdate(
    instanceId: string,
    resolved: ResolvedAnimationClip,
    baseTexture: Texture | null,
    parentLayer: Container,
    zIndex: number
  ): AnimatedSprite | null {
    if (!baseTexture) {
      return null;
    }

    const frames = this.getOrSliceFrames(resolved, baseTexture);
    if (!frames || frames.length === 0) {
      return null;
    }

    const speed = fpsToAnimationSpeed(resolved.clip.fps);
    let active = this.spritesByInstanceId.get(instanceId);
    if (!active) {
      const sprite = new AnimatedSprite({
        textures: frames,
        autoUpdate: typeof requestAnimationFrame === "function",
      });
      sprite.anchor.set(resolved.entry.anchorX, resolved.entry.anchorY);
      sprite.animationSpeed = speed;
      sprite.loop = resolved.clip.loop;
      sprite.zIndex = zIndex;
      const startFrame =
        resolved.clip.loop && resolved.resolvedState === "idle" && frames.length > 1
          ? computeDeterministicStartFrame(instanceId, frames.length)
          : 0;
      if (frames.length > 1) {
        sprite.gotoAndPlay(startFrame);
      } else {
        sprite.gotoAndStop(0);
      }
      parentLayer.addChild(sprite);
      active = {
        sprite,
        entityKey: resolved.entityKey,
        clipKey: resolved.clipKey,
        state: resolved.resolvedState,
      };
      this.spritesByInstanceId.set(instanceId, active);
    } else {
      if (active.sprite.parent !== parentLayer) {
        parentLayer.addChild(active.sprite);
      }
      if (active.clipKey !== resolved.clipKey || active.state !== resolved.resolvedState) {
        active.sprite.textures = frames;
        active.sprite.anchor.set(resolved.entry.anchorX, resolved.entry.anchorY);
        active.sprite.animationSpeed = speed;
        active.sprite.loop = resolved.clip.loop;
        active.entityKey = resolved.entityKey;
        active.clipKey = resolved.clipKey;
        active.state = resolved.resolvedState;
        const startFrame =
          resolved.clip.loop && resolved.resolvedState === "idle" && frames.length > 1
            ? computeDeterministicStartFrame(instanceId, frames.length)
            : 0;
        if (frames.length > 1) {
          active.sprite.gotoAndPlay(startFrame);
        } else {
          active.sprite.gotoAndStop(0);
        }
      } else {
        active.sprite.animationSpeed = speed;
        active.sprite.loop = resolved.clip.loop;
      }
      active.sprite.zIndex = zIndex;
    }

    active.sprite.visible = true;
    this.usedThisFrame.add(instanceId);
    return active.sprite;
  }

  public getStats(): AnimatedEntityManagerStats {
    return {
      activeSpriteCount: this.spritesByInstanceId.size,
      cachedClipCount: this.slicedFramesByClipKey.size,
      teardownCount: this.teardownCount,
    };
  }

  /**
   * Explicitly stops and destroys all live AnimatedSprites and sliced sub-Textures
   * on zone transitions so zero transient frame references leak in GPU/VRAM.
   */
  public teardownForZoneTransition(): void {
    for (const active of this.spritesByInstanceId.values()) {
      try {
        active.sprite.stop();
        if (active.sprite.parent) {
          active.sprite.parent.removeChild(active.sprite);
        }
        active.sprite.destroy({
          children: false,
          texture: false,
          textureSource: false,
        });
      } catch {
        // Ignore already-destroyed sprite in headless teardown.
      }
    }
    this.spritesByInstanceId.clear();
    this.usedThisFrame.clear();

    for (const frames of this.slicedFramesByClipKey.values()) {
      for (const tex of frames) {
        try {
          tex.destroy(false);
        } catch {
          // Ignore already-destroyed sub-texture.
        }
      }
    }
    this.slicedFramesByClipKey.clear();
    this.teardownCount += 1;
  }

  public dispose(): void {
    this.teardownForZoneTransition();
  }

  private getOrSliceFrames(
    resolved: ResolvedAnimationClip,
    baseTexture: Texture
  ): Texture[] | null {
    const cached = this.slicedFramesByClipKey.get(resolved.clipKey);
    if (cached && cached.length > 0 && cached[0].source === baseTexture.source) {
      return cached;
    }
    if (cached) {
      for (const tex of cached) {
        try {
          tex.destroy(false);
        } catch {
          // Ignore stale texture destroy error.
        }
      }
      this.slicedFramesByClipKey.delete(resolved.clipKey);
    }

    // Preserve crisp nearest-neighbor pixel-art scaling on the source
    if (baseTexture.source && baseTexture.source.style) {
      baseTexture.source.style.scaleMode = "nearest";
    }

    const sheetW = baseTexture.width > 0 ? baseTexture.width : undefined;
    const sheetH = baseTexture.height > 0 ? baseTexture.height : undefined;
    const rects = computeStripFrameRects(resolved.clip, sheetW, sheetH);
    if (rects.length === 0) {
      return null;
    }

    const frames = rects.map(
      (rect) =>
        new Texture({
          source: baseTexture.source,
          frame: new Rectangle(rect.x, rect.y, rect.width, rect.height),
        })
    );
    this.slicedFramesByClipKey.set(resolved.clipKey, frames);
    return frames;
  }
}
