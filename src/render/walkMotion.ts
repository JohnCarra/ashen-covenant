import type { Position } from "../core/grid";
import type { FacingDirection } from "../core/session";
import type { FigureKind } from "./sprites";

/** Maximum frame delta in milliseconds (clamps tab-switch spikes to 50ms / 0.05s). */
export const MAX_FRAME_DELTA_MS = 50;

/** Default movement speeds in grid tiles per second. */
export const DEFAULT_UNIT_WALK_SPEED_TILES_PER_SEC = 6.2;
export const DEFAULT_NPC_WALK_SPEED_TILES_PER_SEC = 3.2;

/** Maximum grid distance before snapping directly instead of interpolating (e.g. zone transition/teleport). */
export const WALK_SNAP_DISTANCE_TILES = 4.5;

/** Fixed pool size for low-opacity footstep dust puffs (zero per-frame allocations). */
export const MAX_FOOTSTEP_DUST_PUFFS = 28;

export type IsometricFacingPose =
  | "front_left"
  | "front_right"
  | "back_left"
  | "back_right";

export interface WalkActorMotion {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  isMoving: boolean;
  stridePhase: number;
  hopOffsetPx: number;
  leanRad: number;
  facing: FacingDirection;
  stepCounter: number;
}

export interface FootstepDustPuff {
  active: boolean;
  gx: number;
  gy: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  radius: number;
  ageSec: number;
  lifetimeSec: number;
  alpha: number;
}

export interface WalkMotionUpdateOptions {
  readonly deltaMS: number;
  readonly units: readonly {
    readonly id: string;
    readonly position: Position;
    readonly hp: number;
  }[];
  readonly npcs: readonly {
    readonly id: string;
    readonly position: Position;
  }[];
  readonly facingByUnitId: Readonly<Record<string, FacingDirection>>;
  readonly unitRenderPos: Map<string, { x: number; y: number }>;
  readonly npcRenderPos: Map<string, { x: number; y: number }>;
  readonly effectsReduced?: boolean;
  readonly frozen?: boolean;
}

export interface WalkMotionUpdateResult {
  readonly dtSec: number;
  readonly footstepTriggered: boolean;
  readonly activeDustCount: number;
}

/**
 * Converts a frame delta in milliseconds (`ticker.deltaMS`) into seconds,
 * strictly clamping against negative, non-finite, or tab-switch spike values.
 * Never mix Pixi normalized `deltaTime` with per-second rates.
 */
export function clampDeltaSeconds(
  deltaMS: number,
  maxDeltaMs: number = MAX_FRAME_DELTA_MS
): number {
  if (!Number.isFinite(deltaMS) || deltaMS <= 0) {
    return 0;
  }
  const safeMax =
    Number.isFinite(maxDeltaMs) && maxDeltaMs > 0
      ? maxDeltaMs
      : MAX_FRAME_DELTA_MS;
  return Math.min(deltaMS, safeMax) / 1000;
}

/**
 * Maps a grid-space movement or target vector `(dx, dy)` into the 4 isometric
 * facing directions (`sw`, `se`, `nw`, `ne`) matching isometric screen projection
 * (`screenDx = dx - dy`, `screenDy = dx + dy`).
 */
export function resolveFacingFromVector(
  dx: number,
  dy: number,
  fallback: FacingDirection = "se"
): FacingDirection {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    return fallback;
  }
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
    return fallback;
  }
  const screenDx = dx - dy;
  const screenDy = dx + dy;
  if (screenDy >= 0) {
    return screenDx < 0 ? "sw" : "se";
  }
  return screenDx < 0 ? "nw" : "ne";
}

/**
 * Maps a grid facing direction to its semantic isometric pose name.
 */
export function facingToIsometricPose(
  facing: FacingDirection
): IsometricFacingPose {
  switch (facing) {
    case "sw":
      return "front_left";
    case "se":
      return "front_right";
    case "nw":
      return "back_left";
    case "ne":
    default:
      return "back_right";
  }
}

/**
 * Resolves the `data/animations.json` entity key for a given actor kind and
 * facing direction. Playable classes (`artificer`, `player_iron_warden`,
 * `ash_hexer`) switch between `front_left`, `front_right`, and `back_left`
 * (horizontally mirrored for the opposite back quadrant) strips.
 */
export function resolveDirectionalAnimationEntityKey(
  kind: FigureKind,
  facing: FacingDirection
): string {
  if (
    kind === "artificer" ||
    kind === "player_iron_warden" ||
    kind === "ash_hexer"
  ) {
    if (facing === "se") {
      return `${kind}_front_right`;
    }
    if (facing === "nw" || facing === "ne") {
      return `${kind}_back_left`;
    }
    return kind;
  }
  return kind;
}

/**
 * Maps a resolved NPC sprite asset key (e.g. `npcs/blacksmith.png` or
 * `sprites/magister_veylan.png`) to its `data/animations.json` entity key.
 */
export function resolveNpcAnimationEntityKey(spriteKey: string): string {
  if (spriteKey === "sprites/magister_veylan.png") {
    return "veylan";
  }
  const npcMatch = /^npcs\/([A-Za-z0-9_-]+)\.png$/.exec(spriteKey);
  if (npcMatch) {
    return `npc_${npcMatch[1]}`;
  }
  const factionGuardMatch = /^sprites\/(faction_guard_[A-Za-z0-9_-]+)\.png$/.exec(spriteKey);
  if (factionGuardMatch) {
    return factionGuardMatch[1];
  }
  const creatureMatch = /^creatures\/([A-Za-z0-9_-]+)\.png$/.exec(spriteKey);
  if (creatureMatch) {
    return creatureMatch[1];
  }
  return "veylan";
}

/**
 * Pure frame-rate-independent tile-to-tile step helper driven strictly by
 * clamped seconds (`deltaMS / 1000`).
 */
export function stepPositionTowards(
  curX: number,
  curY: number,
  targetX: number,
  targetY: number,
  speedTilesPerSec: number,
  dtSec: number
): {
  readonly x: number;
  readonly y: number;
  readonly arrived: boolean;
  readonly movedDist: number;
} {
  const dx = targetX - curX;
  const dy = targetY - curY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.002 || dist > WALK_SNAP_DISTANCE_TILES) {
    return { x: targetX, y: targetY, arrived: true, movedDist: 0 };
  }
  const maxStep = Math.max(0, speedTilesPerSec * dtSec);
  if (maxStep >= dist) {
    return { x: targetX, y: targetY, arrived: true, movedDist: dist };
  }
  const ratio = maxStep / dist;
  return {
    x: curX + dx * ratio,
    y: curY + dy * ratio,
    arrived: false,
    movedDist: maxStep,
  };
}

/**
 * Manages smooth tile-to-tile walk interpolation, rhythmic step-hop, subtle
 * forward lean, travel facing, and pooled footstep dust puffs for combat units
 * and strolling town NPCs. Driven strictly by clamped `deltaMS / 1000`.
 */
export class WalkMotionSystem {
  private readonly unitMotion = new Map<string, WalkActorMotion>();
  private readonly npcMotion = new Map<string, WalkActorMotion>();
  private readonly dustPool: FootstepDustPuff[] = [];
  private dustCursor = 0;
  private footstepCooldownSec = 0;

  constructor() {
    for (let i = 0; i < MAX_FOOTSTEP_DUST_PUFFS; i++) {
      this.dustPool.push({
        active: false,
        gx: 0,
        gy: 0,
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0,
        radius: 3.5,
        ageSec: 0,
        lifetimeSec: 0.36,
        alpha: 0,
      });
    }
  }

  public getUnitMotion(unitId: string): WalkActorMotion | undefined {
    return this.unitMotion.get(unitId);
  }

  public getNpcMotion(npcId: string): WalkActorMotion | undefined {
    return this.npcMotion.get(npcId);
  }

  public getDustPool(): readonly FootstepDustPuff[] {
    return this.dustPool;
  }

  public syncPositionsImmediate(
    units: readonly { readonly id: string; readonly position: Position }[],
    npcs: readonly { readonly id: string; readonly position: Position }[],
    facingByUnitId: Readonly<Record<string, FacingDirection>> = {}
  ): void {
    this.unitMotion.clear();
    this.npcMotion.clear();
    this.clearDustPool();
    this.footstepCooldownSec = 0;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      this.unitMotion.set(u.id, {
        x: u.position.x,
        y: u.position.y,
        targetX: u.position.x,
        targetY: u.position.y,
        isMoving: false,
        stridePhase: 0,
        hopOffsetPx: 0,
        leanRad: 0,
        facing: facingByUnitId[u.id] ?? "se",
        stepCounter: 0,
      });
    }
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      this.npcMotion.set(n.id, {
        x: n.position.x,
        y: n.position.y,
        targetX: n.position.x,
        targetY: n.position.y,
        isMoving: false,
        stridePhase: 0,
        hopOffsetPx: 0,
        leanRad: 0,
        facing: facingByUnitId[n.id] ?? "se",
        stepCounter: 0,
      });
    }
  }

  public clear(): void {
    this.unitMotion.clear();
    this.npcMotion.clear();
    this.clearDustPool();
    this.footstepCooldownSec = 0;
  }

  private clearDustPool(): void {
    for (let i = 0; i < this.dustPool.length; i++) {
      this.dustPool[i].active = false;
      this.dustPool[i].alpha = 0;
    }
    this.dustCursor = 0;
  }

  private spawnDustPuff(gx: number, gy: number, dirX: number, dirY: number): void {
    const puff = this.dustPool[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % this.dustPool.length;
    const screenDx = dirX - dirY;
    const screenDy = dirX + dirY;
    const len = Math.hypot(screenDx, screenDy) || 1;
    const ux = screenDx / len;
    const uy = screenDy / len;
    const jitter = ((this.dustCursor % 5) - 2) * 1.4;

    puff.active = true;
    puff.gx = gx;
    puff.gy = gy;
    puff.ox = -ux * 4 + jitter;
    puff.oy = 1 - uy * 2;
    puff.vx = -ux * 14 + jitter * 3;
    puff.vy = -12 - (this.dustCursor % 3) * 4;
    puff.radius = 2.6 + (this.dustCursor % 3) * 0.9;
    puff.ageSec = 0;
    puff.lifetimeSec = 0.34 + (this.dustCursor % 3) * 0.05;
    puff.alpha = 0.28;
  }

  public update(options: WalkMotionUpdateOptions): WalkMotionUpdateResult {
    const dtSec = options.frozen ? 0 : clampDeltaSeconds(options.deltaMS);
    const effectsReduced = Boolean(options.effectsReduced);
    let footstepTriggered = false;

    if (this.footstepCooldownSec > 0 && dtSec > 0) {
      this.footstepCooldownSec = Math.max(0, this.footstepCooldownSec - dtSec);
    }

    // 1. Update combat & exploration units
    for (let i = 0; i < options.units.length; i++) {
      const unit = options.units[i];
      const existing = this.unitMotion.get(unit.id);
      const fallbackFacing = options.facingByUnitId[unit.id] ?? "se";

      if (!existing) {
        const created: WalkActorMotion = {
          x: unit.position.x,
          y: unit.position.y,
          targetX: unit.position.x,
          targetY: unit.position.y,
          isMoving: false,
          stridePhase: 0,
          hopOffsetPx: 0,
          leanRad: 0,
          facing: fallbackFacing,
          stepCounter: 0,
        };
        this.unitMotion.set(unit.id, created);
        const renderEntry = options.unitRenderPos.get(unit.id);
        if (renderEntry) {
          renderEntry.x = created.x;
          renderEntry.y = created.y;
        } else {
          options.unitRenderPos.set(unit.id, { x: created.x, y: created.y });
        }
        continue;
      }

      existing.targetX = unit.position.x;
      existing.targetY = unit.position.y;

      const dx = existing.targetX - existing.x;
      const dy = existing.targetY - existing.y;
      const dist = Math.hypot(dx, dy);

      if (unit.hp <= 0 || dist < 0.002 || dist > WALK_SNAP_DISTANCE_TILES) {
        existing.x = unit.position.x;
        existing.y = unit.position.y;
        existing.isMoving = false;
        existing.facing = fallbackFacing;
        if (dtSec > 0) {
          const settle = Math.min(1, dtSec * 18);
          existing.hopOffsetPx *= 1 - settle;
          existing.leanRad *= 1 - settle;
          if (Math.abs(existing.hopOffsetPx) < 0.05) existing.hopOffsetPx = 0;
          if (Math.abs(existing.leanRad) < 0.002) existing.leanRad = 0;
        }
      } else if (dtSec > 0) {
        const step = stepPositionTowards(
          existing.x,
          existing.y,
          existing.targetX,
          existing.targetY,
          DEFAULT_UNIT_WALK_SPEED_TILES_PER_SEC,
          dtSec
        );
        existing.facing = resolveFacingFromVector(dx, dy, fallbackFacing);
        existing.x = step.x;
        existing.y = step.y;
        existing.isMoving = !step.arrived;

        const prevHalfCycle = Math.floor(existing.stridePhase / Math.PI);
        existing.stridePhase += Math.max(step.movedDist * Math.PI * 1.15, dtSec * 18);
        const nextHalfCycle = Math.floor(existing.stridePhase / Math.PI);

        const strideWave = Math.abs(Math.sin(existing.stridePhase));
        existing.hopOffsetPx = strideWave * (effectsReduced ? 1.8 : 3.2);
        const screenDirX = dx - dy >= 0 ? 1 : -1;
        existing.leanRad =
          screenDirX *
          (effectsReduced ? 0.025 : 0.045 + strideWave * 0.024);

        if (nextHalfCycle > prevHalfCycle) {
          existing.stepCounter += 1;
          if (!effectsReduced) {
            this.spawnDustPuff(existing.x, existing.y, dx, dy);
          }
          if (this.footstepCooldownSec <= 0) {
            footstepTriggered = true;
            this.footstepCooldownSec = 0.145;
          }
        }
      }

      const renderEntry = options.unitRenderPos.get(unit.id);
      if (renderEntry) {
        renderEntry.x = existing.x;
        renderEntry.y = existing.y;
      } else {
        options.unitRenderPos.set(unit.id, { x: existing.x, y: existing.y });
      }
    }

    // 2. Update strolling town NPCs
    for (let i = 0; i < options.npcs.length; i++) {
      const npc = options.npcs[i];
      const existing = this.npcMotion.get(npc.id);
      const fallbackFacing = options.facingByUnitId[npc.id] ?? "se";

      if (!existing) {
        const created: WalkActorMotion = {
          x: npc.position.x,
          y: npc.position.y,
          targetX: npc.position.x,
          targetY: npc.position.y,
          isMoving: false,
          stridePhase: 0,
          hopOffsetPx: 0,
          leanRad: 0,
          facing: fallbackFacing,
          stepCounter: 0,
        };
        this.npcMotion.set(npc.id, created);
        const renderEntry = options.npcRenderPos.get(npc.id);
        if (renderEntry) {
          renderEntry.x = created.x;
          renderEntry.y = created.y;
        } else {
          options.npcRenderPos.set(npc.id, { x: created.x, y: created.y });
        }
        continue;
      }

      existing.targetX = npc.position.x;
      existing.targetY = npc.position.y;
      const dx = existing.targetX - existing.x;
      const dy = existing.targetY - existing.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 0.002 || dist > WALK_SNAP_DISTANCE_TILES) {
        existing.x = npc.position.x;
        existing.y = npc.position.y;
        existing.isMoving = false;
        if (options.facingByUnitId[npc.id]) {
          existing.facing = options.facingByUnitId[npc.id];
        }
        if (dtSec > 0) {
          const settle = Math.min(1, dtSec * 14);
          existing.hopOffsetPx *= 1 - settle;
          existing.leanRad *= 1 - settle;
          if (Math.abs(existing.hopOffsetPx) < 0.05) existing.hopOffsetPx = 0;
          if (Math.abs(existing.leanRad) < 0.002) existing.leanRad = 0;
        }
      } else if (dtSec > 0) {
        const step = stepPositionTowards(
          existing.x,
          existing.y,
          existing.targetX,
          existing.targetY,
          DEFAULT_NPC_WALK_SPEED_TILES_PER_SEC,
          dtSec
        );
        existing.facing = resolveFacingFromVector(dx, dy, existing.facing);
        existing.x = step.x;
        existing.y = step.y;
        existing.isMoving = !step.arrived;

        const prevHalfCycle = Math.floor(existing.stridePhase / Math.PI);
        existing.stridePhase += Math.max(step.movedDist * Math.PI * 1.05, dtSec * 11.5);
        const nextHalfCycle = Math.floor(existing.stridePhase / Math.PI);

        const strideWave = Math.abs(Math.sin(existing.stridePhase));
        existing.hopOffsetPx = strideWave * (effectsReduced ? 1.0 : 2.1);
        const screenDirX = dx - dy >= 0 ? 1 : -1;
        existing.leanRad = screenDirX * (effectsReduced ? 0.015 : 0.032);

        if (nextHalfCycle > prevHalfCycle) {
          existing.stepCounter += 1;
          if (!effectsReduced) {
            this.spawnDustPuff(existing.x, existing.y, dx, dy);
          }
        }
      }

      const renderEntry = options.npcRenderPos.get(npc.id);
      if (renderEntry) {
        renderEntry.x = existing.x;
        renderEntry.y = existing.y;
      } else {
        options.npcRenderPos.set(npc.id, { x: existing.x, y: existing.y });
      }
    }

    // 3. Advance pooled footstep dust puffs
    let activeDustCount = 0;
    for (let i = 0; i < this.dustPool.length; i++) {
      const puff = this.dustPool[i];
      if (!puff.active) continue;
      if (effectsReduced) {
        puff.active = false;
        puff.alpha = 0;
        continue;
      }
      if (dtSec > 0) {
        puff.ageSec += dtSec;
        if (puff.ageSec >= puff.lifetimeSec) {
          puff.active = false;
          puff.alpha = 0;
          continue;
        }
        const t = puff.ageSec / Math.max(0.01, puff.lifetimeSec);
        puff.ox += puff.vx * dtSec;
        puff.oy += puff.vy * dtSec;
        puff.vx *= Math.max(0, 1 - dtSec * 3.5);
        puff.vy *= Math.max(0, 1 - dtSec * 2.5);
        puff.radius += dtSec * 5.2;
        puff.alpha = 0.28 * (1 - t * t);
      }
      activeDustCount++;
    }

    return {
      dtSec,
      footstepTriggered,
      activeDustCount,
    };
  }
}
