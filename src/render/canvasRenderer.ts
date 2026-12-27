import type { Position } from "../core/grid";
import type { ZoneLightingPreset } from "../core/lighting";
import type { NpcQuestMarker, ZoneNpc } from "../core/session";
import type { AshRelicDefinition } from "../core/relics";
import type { SkillDefinition, SkillRangeTile, SkillVfx } from "../core/skills";
import type { CameraState } from "./camera";
import type { CombatAnimationTimeline } from "./combatAnimations";
import type { EffectsQuality } from "./pixiEffects";
import type { FigureKind } from "./sprites";
import type { WalkMotionSystem } from "./walkMotion";

export interface ActionAnimState {
  readonly startedAt: number;
  readonly durationMs: number;
}

export interface FloatingText {
  readonly id: number;
  readonly text: string;
  readonly gx: number;
  readonly gy: number;
  readonly color: string;
  readonly startedAt: number;
  readonly durationMs: number;
}

export interface FloatingNpcBark {
  readonly id: number;
  readonly npcId: string;
  readonly text: string;
  readonly gx: number;
  readonly gy: number;
  readonly startedAt: number;
  readonly durationMs: number;
}

export interface SpellVfxEvent {
  readonly id: number;
  readonly vfx: SkillVfx;
  readonly fromGx: number;
  readonly fromGy: number;
  readonly toGx: number;
  readonly toGy: number;
  readonly aoeRadius: number;
  readonly startedAt: number;
  readonly durationMs: number;
}

export interface HudExclusionRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface IsoRenderOptions {
  readonly camera: CameraState;
  readonly reachableTiles: readonly import("../core/session").ReachableTile[];
  readonly attackableIds: readonly string[];
  readonly attackableSet?: ReadonlySet<string>;
  readonly armedSkill: SkillDefinition | null;
  readonly previewSkill?: SkillDefinition | null;
  readonly skillRangeTiles?: readonly SkillRangeTile[];
  readonly skillTargetTileKeys: ReadonlySet<string>;
  readonly skillTargetTiles?: readonly Position[];
  readonly skillTargetUnitIds: ReadonlySet<string>;
  readonly summonValidTiles?: readonly Position[];
  readonly summonValidTileKeys?: ReadonlySet<string>;
  readonly summonPreviewKind?: FigureKind | null;
  readonly hoveredTile: Position | null;
  readonly walkPath: readonly Position[];
  readonly unitRenderPos: ReadonlyMap<string, Position>;
  readonly npcRenderPos?: ReadonlyMap<string, Position>;
  readonly walkMotion?: WalkMotionSystem;
  readonly npcQuestMarkers?: ReadonlyMap<string, NpcQuestMarker>;
  readonly npcBarks?: readonly FloatingNpcBark[];
  readonly relics?: readonly AshRelicDefinition[];
  readonly lightingPreset?: ZoneLightingPreset;
  readonly effectsQuality?: EffectsQuality;
  readonly actionAnimByUnitId?: ReadonlyMap<string, ActionAnimState>;
  readonly spellVfx: readonly SpellVfxEvent[];
  readonly floatingTexts: readonly FloatingText[];
  readonly combatAnim?: CombatAnimationTimeline;
  readonly hudExclusionRects?: readonly HudExclusionRect[];
  readonly timeSeconds: number;
  readonly nowMs: number;
  readonly viewportWidth?: number;
  readonly viewportHeight?: number;
}

export interface OccluderActorPos {
  readonly x: number;
  readonly y: number;
}

export const MAX_CANVAS_BACKING_DIM = 8192;

/**
 * Normalizes an NPC before isometric rendering so role `"elder"` or an unset `spriteId`
 * always resolves to a pixel-art sprite (falling back to `"elder"` -> pixel-art elder PNG)
 * rather than a flat procedural silhouette.
 */
export function resolveCanvasNpcForRender(npc: ZoneNpc): ZoneNpc {
  const rawSpriteId = npc.spriteId?.trim();
  if (rawSpriteId && rawSpriteId.length > 0) {
    return npc;
  }
  if (npc.role && npc.role !== "elder") {
    return { ...npc, spriteId: npc.role };
  }
  return { ...npc, spriteId: "elder" };
}

/**
 * Pure screen-space HUD-overlap visibility helper for floating world labels
 * (e.g., exit signs, quest markers, bark bubbles) in `worldOverlayLayer`.
 * Returns `0` when the label box overlaps any HUD panel (plus `marginPx`) or
 * clips past the viewport edge, smoothly fades in `(0, 1)` within `fadeBandPx`
 * of a panel border, and returns `1` when completely clear of UI chrome.
 */
export function computeWorldLabelHudVisibility(
  labelRect: HudExclusionRect,
  hudRects: readonly HudExclusionRect[],
  options: {
    readonly viewportWidth?: number;
    readonly viewportHeight?: number;
    readonly marginPx?: number;
    readonly fadeBandPx?: number;
  } = {}
): number {
  const margin = Math.max(0, options.marginPx ?? 6);
  const fadeBand = Math.max(0, options.fadeBandPx ?? 14);

  if (
    options.viewportWidth !== undefined &&
    options.viewportHeight !== undefined
  ) {
    if (
      labelRect.left < 2 ||
      labelRect.top < 2 ||
      labelRect.right > options.viewportWidth - 2 ||
      labelRect.bottom > options.viewportHeight - 2
    ) {
      return 0;
    }
  }

  let visibility = 1;
  for (let i = 0; i < hudRects.length; i++) {
    const hud = hudRects[i];
    if (hud.right <= hud.left || hud.bottom <= hud.top) continue;

    const dx = Math.max(
      hud.left - margin - labelRect.right,
      labelRect.left - (hud.right + margin),
      0
    );
    const dy = Math.max(
      hud.top - margin - labelRect.bottom,
      labelRect.top - (hud.bottom + margin),
      0
    );
    const edgeDist = Math.hypot(dx, dy);
    if (edgeDist <= 0) {
      return 0;
    }
    if (fadeBand > 0 && edgeDist < fadeBand) {
      const localAlpha = edgeDist / fadeBand;
      if (localAlpha < visibility) {
        visibility = localAlpha;
      }
    }
  }

  return visibility;
}

/**
 * Pure helper returning true when any living visible actor stands behind the wall
 * tile at (wx, wy) in isometric painter's order (ax + ay < wx + wy within 2 tiles).
 */
export function isWallOccludingActor(
  wx: number,
  wy: number,
  actors: readonly OccluderActorPos[],
  actorCount = actors.length
): boolean {
  for (let i = 0; i < actorCount; i++) {
    const a = actors[i];
    const dx = wx - a.x;
    const dy = wy - a.y;
    if (dx >= 0 && dx <= 2 && dy >= 0 && dy <= 2 && a.x + a.y < wx + wy) {
      return true;
    }
  }
  return false;
}

const floorCacheInvalidationListeners = new Set<() => void>();

export function subscribeFloorCacheInvalidation(listener: () => void): () => void {
  floorCacheInvalidationListeners.add(listener);
  return () => {
    floorCacheInvalidationListeners.delete(listener);
  };
}

export function invalidateFloorCache(): void {
  for (const listener of floorCacheInvalidationListeners) {
    listener();
  }
}
