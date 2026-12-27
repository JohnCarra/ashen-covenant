import { z } from "zod";
import type { GridMap, Position } from "./grid";
import type { AshRelicDefinition } from "./relics";
import { getRelicResolution } from "./relics";
import type { GameSessionState, ZoneDoor, ZoneProp } from "./session";

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const AmbientParticleStyleSchema = z.enum(["none", "ash", "embers", "dust"]);
export type AmbientParticleStyle = z.infer<typeof AmbientParticleStyleSchema>;

export const LightingModeSchema = z.enum([
  "dungeon",
  "twilight",
  "overcast",
  "daylight",
]);
export type LightingMode = z.infer<typeof LightingModeSchema>;

export const PlayerLanternModeSchema = z.enum(["auto", "always", "off"]);
export type PlayerLanternMode = z.infer<typeof PlayerLanternModeSchema>;

export const SunVectorSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type SunVector = z.infer<typeof SunVectorSchema>;

/** 2:1 isometric ground-plane ellipse vertical scale ratio. */
export const ISO_LIGHT_SCALE_Y = 0.5;

/**
 * Exact ratio between a horizontal screen-space light radius at 1.0x zoom
 * (HALF_TILE_W = 36) and its equivalent circular radius in 2D tile coordinates:
 * a tile-space circle of radius R projects to a 2:1 isometric ellipse with
 * horizontal radius R * sqrt(2) * 36 and vertical radius R * sqrt(2) * 18.
 */
export const ISO_TILE_RADIUS_PX_FACTOR = Math.SQRT2 * 36;

/** Default northwest ~35° sun shadow vector used by sunlit daylight zones. */
export const DEFAULT_DAYLIGHT_SUN_VECTOR: Readonly<SunVector> = Object.freeze({
  x: -0.82,
  y: -0.57,
});

/** Minimum readable brightness floor for actors in darkened dungeon rooms. */
export const DEFAULT_ACTOR_MIN_BRIGHTNESS = 0.72;

export interface PlayableTileBounds {
  readonly minGx: number;
  readonly maxGx: number;
  readonly minGy: number;
  readonly maxGy: number;
}

export interface ActorBrightnessResult {
  readonly rawBrightness: number;
  readonly effectiveBrightness: number;
  readonly boostDelta: number;
  readonly normalLiftAlpha: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface OccluderSegment {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
}

export interface OccluderSourceInput {
  readonly grid: GridMap;
  readonly doors?: readonly Pick<ZoneDoor, "x" | "y" | "isOpen">[];
  readonly props?: readonly Pick<ZoneProp, "type" | "position">[];
}

export interface DirectionalShadowVector {
  readonly tileDx: number;
  readonly tileDy: number;
  readonly screenDx: number;
  readonly screenDy: number;
  readonly stretch: number;
  readonly offsetPx: number;
  readonly alphaScale: number;
  readonly hasDirectionalLight: boolean;
}

export const ZoneLightingPresetSchema = z.object({
  zoneId: z.string().trim().min(1, "zoneId must be a non-empty string"),
  lightingMode: LightingModeSchema.default("dungeon"),
  ambientTint: z
    .string()
    .regex(HEX_COLOR_PATTERN, "ambientTint must be a #RRGGBB hex color"),
  darknessOpacity: z.number().min(0).max(0.9),
  playerLantern: z.boolean().default(true),
  playerLanternMode: PlayerLanternModeSchema.default("auto"),
  playerLanternRadius: z.number().min(48).max(420).default(142),
  playerLanternColor: z
    .string()
    .regex(HEX_COLOR_PATTERN, "playerLanternColor must be a #RRGGBB hex color")
    .default("#ffd099"),
  ambientParticles: AmbientParticleStyleSchema.default("none"),
  heatShimmer: z.boolean().default(false),
  sunVector: SunVectorSchema.optional(),
  cloudShadowOpacity: z.number().min(0).max(0.25).optional(),
});

export const ZoneLightingListSchema = z.array(ZoneLightingPresetSchema).min(1);

export type ZoneLightingPreset = z.infer<typeof ZoneLightingPresetSchema>;

export interface LightingCatalog {
  readonly list: readonly ZoneLightingPreset[];
  readonly byZoneId: Readonly<Record<string, ZoneLightingPreset>>;
}

export const DEFAULT_LIGHTING_PRESET: ZoneLightingPreset = Object.freeze({
  zoneId: "_default",
  lightingMode: "dungeon",
  ambientTint: "#1a2538",
  darknessOpacity: 0.68,
  playerLantern: true,
  playerLanternMode: "auto",
  playerLanternRadius: 142,
  playerLanternColor: "#ffd099",
  ambientParticles: "ash",
  heatShimmer: false,
});

export function createLightingCatalog(
  rawLighting: unknown,
  knownZoneIds?: readonly string[]
): LightingCatalog {
  const parsed = ZoneLightingListSchema.parse(rawLighting);
  const byZoneId: Record<string, ZoneLightingPreset> = {};

  for (const preset of parsed) {
    if (Object.hasOwn(byZoneId, preset.zoneId)) {
      throw new Error(`Duplicate zone lighting preset for zone "${preset.zoneId}"`);
    }
    byZoneId[preset.zoneId] = Object.freeze({ ...preset });
  }

  if (knownZoneIds) {
    const knownSet = new Set(knownZoneIds);
    for (const zoneId of knownZoneIds) {
      if (!Object.hasOwn(byZoneId, zoneId)) {
        throw new Error(`Missing data/lighting.json preset for zone "${zoneId}"`);
      }
    }
    for (const preset of parsed) {
      if (!knownSet.has(preset.zoneId)) {
        throw new Error(
          `data/lighting.json preset references unknown zone "${preset.zoneId}"`
        );
      }
    }
  }

  return Object.freeze({
    list: Object.freeze(parsed.map((p) => byZoneId[p.zoneId])),
    byZoneId: Object.freeze(byZoneId),
  });
}

export function getZoneLightingPreset(
  catalog: LightingCatalog | undefined,
  zoneId: string
): ZoneLightingPreset {
  if (catalog && Object.hasOwn(catalog.byZoneId, zoneId)) {
    return catalog.byZoneId[zoneId];
  }
  return DEFAULT_LIGHTING_PRESET;
}

export type DynamicLightKind =
  | "brazier"
  | "bonfire"
  | "torch"
  | "lantern"
  | "forge"
  | "vial_pedestal"
  | "exit_beacon"
  | "player_lantern"
  | "ash_relic"
  | "construct_aura";

export interface DynamicLightSource {
  readonly id: string;
  readonly kind: DynamicLightKind;
  readonly gx: number;
  readonly gy: number;
  readonly liftPx: number;
  readonly radiusPx: number;
  readonly color: string;
  readonly intensity: number;
  readonly flickerAmp: number;
  readonly flickerSpeed: number;
  readonly phase: number;
  readonly isDynamic?: boolean;
}

/**
 * Converts a horizontal screen-space light radius (at zoom = 1.0) into its exact
 * equivalent tile-space circular radius for 2D visibility raycasting.
 */
export function pxRadiusToTileRadius(radiusPx: number): number {
  if (!Number.isFinite(radiusPx) || radiusPx <= 0) {
    return 0;
  }
  return radiusPx / ISO_TILE_RADIUS_PX_FACTOR;
}

/**
 * Produces a lightweight deterministic signature of door open/closed states so
 * static light visibility polygons and masks rebuild ONLY when a door toggles.
 */
export function computeDoorStateSignature(
  doors?: readonly Pick<ZoneDoor, "id" | "isOpen">[]
): string {
  if (!doors || doors.length === 0) {
    return "";
  }
  let sig = "";
  for (let i = 0; i < doors.length; i++) {
    if (i > 0) sig += ",";
    sig += `${doors[i].id}:${doors[i].isOpen ? "1" : "0"}`;
  }
  return sig;
}

/**
 * Extracts merged 2D tile-space occluder edge segments from solid wall tiles,
 * pillars, and closed doors. Tile (x, y) occupies [x - 0.5, x + 0.5] x [y - 0.5, y + 0.5],
 * matching isometric diamond edges 1:1. Open doors emit no segments so light spills cleanly.
 */
export function extractOccluderSegments(
  input: OccluderSourceInput
): OccluderSegment[] {
  const { grid, doors, props } = input;
  const w = grid.width;
  const h = grid.height;
  const solid = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const row = grid.tiles[y];
    for (let x = 0; x < w; x++) {
      if (row[x] === "wall") {
        solid[y * w + x] = 1;
      }
    }
  }

  if (props) {
    for (let i = 0; i < props.length; i++) {
      const prop = props[i];
      if (prop.type !== "pillar") continue;
      const px = prop.position.x;
      const py = prop.position.y;
      if (px >= 0 && py >= 0 && px < w && py < h) {
        solid[py * w + px] = 1;
      }
    }
  }

  if (doors) {
    for (let i = 0; i < doors.length; i++) {
      const door = doors[i];
      if (door.isOpen) continue;
      if (door.x >= 0 && door.y >= 0 && door.x < w && door.y < h) {
        solid[door.y * w + door.x] = 1;
      }
    }
  }

  const isSolid = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return solid[y * w + x] === 1;
  };

  const segments: OccluderSegment[] = [];

  // Merge collinear horizontal exposed edges (top y - 0.5, bottom y + 0.5)
  for (let y = 0; y < h; y++) {
    let topStart = -1;
    let botStart = -1;
    for (let x = 0; x <= w; x++) {
      const curSolid = x < w && isSolid(x, y);
      const hasTop = curSolid && !isSolid(x, y - 1);
      const hasBot = curSolid && !isSolid(x, y + 1);

      if (hasTop) {
        if (topStart === -1) topStart = x;
      } else if (topStart !== -1) {
        segments.push({
          ax: topStart - 0.5,
          ay: y - 0.5,
          bx: x - 0.5,
          by: y - 0.5,
        });
        topStart = -1;
      }

      if (hasBot) {
        if (botStart === -1) botStart = x;
      } else if (botStart !== -1) {
        segments.push({
          ax: botStart - 0.5,
          ay: y + 0.5,
          bx: x - 0.5,
          by: y + 0.5,
        });
        botStart = -1;
      }
    }
  }

  // Merge collinear vertical exposed edges (left x - 0.5, right x + 0.5)
  for (let x = 0; x < w; x++) {
    let leftStart = -1;
    let rightStart = -1;
    for (let y = 0; y <= h; y++) {
      const curSolid = y < h && isSolid(x, y);
      const hasLeft = curSolid && !isSolid(x - 1, y);
      const hasRight = curSolid && !isSolid(x + 1, y);

      if (hasLeft) {
        if (leftStart === -1) leftStart = y;
      } else if (leftStart !== -1) {
        segments.push({
          ax: x - 0.5,
          ay: leftStart - 0.5,
          bx: x - 0.5,
          by: y - 0.5,
        });
        leftStart = -1;
      }

      if (hasRight) {
        if (rightStart === -1) rightStart = y;
      } else if (rightStart !== -1) {
        segments.push({
          ax: x + 0.5,
          ay: rightStart - 0.5,
          bx: x + 0.5,
          by: y - 0.5,
        });
        rightStart = -1;
      }
    }
  }

  return segments;
}

function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a < -Math.PI) a += Math.PI * 2;
  while (a >= Math.PI) a -= Math.PI * 2;
  return a;
}

/**
 * Checks whether the open line segment between `a` and `b` is unobstructed by
 * any 2D occluder segment.
 */
export function hasSegmentLineOfSight(
  a: Point2D,
  b: Point2D,
  segments: readonly OccluderSegment[]
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  if (distSq <= 1e-10) return true;

  const minX = Math.min(a.x, b.x) - 1e-5;
  const maxX = Math.max(a.x, b.x) + 1e-5;
  const minY = Math.min(a.y, b.y) - 1e-5;
  const maxY = Math.max(a.y, b.y) + 1e-5;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (
      Math.max(seg.ax, seg.bx) < minX ||
      Math.min(seg.ax, seg.bx) > maxX ||
      Math.max(seg.ay, seg.by) < minY ||
      Math.min(seg.ay, seg.by) > maxY
    ) {
      continue;
    }
    const sx = seg.bx - seg.ax;
    const sy = seg.by - seg.ay;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-10) continue;

    const qpx = seg.ax - a.x;
    const qpy = seg.ay - a.y;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t > 1e-5 && t < 1 - 1e-5 && u >= -1e-5 && u <= 1 + 1e-5) {
      return false;
    }
  }
  return true;
}

/**
 * Standard even-odd ray-casting point-in-polygon test in 2D tile space
 * (treats points directly on polygon edges as inside).
 */
export function isPointInPolygon(
  point: Point2D,
  polygon: readonly Point2D[]
): boolean {
  const n = polygon.length;
  if (n < 3) return false;

  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    // Boundary check
    const dx = xj - xi;
    const dy = yj - yi;
    const lenSq = dx * dx + dy * dy;
    if (lenSq > 1e-10) {
      const proj = ((point.x - xi) * dx + (point.y - yi) * dy) / lenSq;
      if (proj >= -1e-5 && proj <= 1 + 1e-5) {
        const px = xi + proj * dx;
        const py = yi + proj * dy;
        if (Math.hypot(point.x - px, point.y - py) <= 1e-4) {
          return true;
        }
      }
    }

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Filters 2D occluder segments down to only those whose bounding box and closest
 * point intersect a light source's effective circular radius (`radiusTiles`).
 * Keeps raycast visibility-polygon computation fast on large 36x36-40x40 maps.
 */
export function filterOccluderSegmentsInRadius(
  origin: Point2D,
  radiusTiles: number,
  segments: readonly OccluderSegment[]
): OccluderSegment[] {
  if (!Number.isFinite(radiusTiles) || radiusTiles <= 1e-4 || segments.length === 0) {
    return [];
  }

  const ox = origin.x;
  const oy = origin.y;
  const r = radiusTiles;
  const rSq = r * r;
  const minX = ox - r;
  const maxX = ox + r;
  const minY = oy - r;
  const maxY = oy + r;

  const localSegments: OccluderSegment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (
      Math.max(seg.ax, seg.bx) < minX ||
      Math.min(seg.ax, seg.bx) > maxX ||
      Math.max(seg.ay, seg.by) < minY ||
      Math.min(seg.ay, seg.by) > maxY
    ) {
      continue;
    }
    const sx = seg.bx - seg.ax;
    const sy = seg.by - seg.ay;
    const segLenSq = sx * sx + sy * sy;
    if (segLenSq < 1e-10) continue;

    // Exact closest-point distance check culls diagonal out-of-range segments inside AABB corners
    const t = Math.max(
      0,
      Math.min(1, ((ox - seg.ax) * sx + (oy - seg.ay) * sy) / segLenSq)
    );
    const closestX = seg.ax + t * sx;
    const closestY = seg.ay + t * sy;
    const dx = closestX - ox;
    const dy = closestY - oy;
    if (dx * dx + dy * dy > rSq + 1e-6) {
      continue;
    }

    localSegments.push(seg);
  }

  return localSegments;
}

/**
 * Deterministic 2D raycast visibility-polygon solver. Casts rays toward every
 * nearby occluder segment endpoint and segment-circle intersection with ±epsilon
 * angular offsets (plus uniform perimeter rays), sorted by angle and strictly
 * clamped to `radiusTiles`.
 */
export function computeVisibilityPolygon(
  origin: Point2D,
  radiusTiles: number,
  segments: readonly OccluderSegment[],
  options: {
    readonly perimeterSteps?: number;
    readonly epsilon?: number;
  } = {}
): Point2D[] {
  if (!Number.isFinite(radiusTiles) || radiusTiles <= 1e-4) {
    return [];
  }

  const ox = origin.x;
  const oy = origin.y;
  const r = radiusTiles;
  const rSq = r * r;
  const eps = options.epsilon ?? 0.00015;
  const perimeterSteps = Math.max(8, Math.floor(options.perimeterSteps ?? 24));

  const localSegments = filterOccluderSegmentsInRadius(origin, r, segments);

  const angles: number[] = [];
  for (let i = 0; i < perimeterSteps; i++) {
    angles.push(-Math.PI + (i * Math.PI * 2) / perimeterSteps);
  }

  const pushEndpointAngles = (px: number, py: number): void => {
    const dx = px - ox;
    const dy = py - oy;
    if (dx * dx + dy * dy < 1e-10) return;
    const base = Math.atan2(dy, dx);
    angles.push(
      normalizeAngleRad(base - eps),
      normalizeAngleRad(base),
      normalizeAngleRad(base + eps)
    );
  };

  for (let i = 0; i < localSegments.length; i++) {
    const seg = localSegments[i];
    pushEndpointAngles(seg.ax, seg.ay);
    pushEndpointAngles(seg.bx, seg.by);

    // Include exact circle-segment intersections so long walls clip cleanly at light radius
    const fx = seg.ax - ox;
    const fy = seg.ay - oy;
    const dx = seg.bx - seg.ax;
    const dy = seg.by - seg.ay;
    const a = dx * dx + dy * dy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - rSq;
    const disc = b * b - 4 * a * c;
    if (disc >= 0 && a > 1e-10) {
      const sqrtDisc = Math.sqrt(disc);
      const u1 = (-b - sqrtDisc) / (2 * a);
      const u2 = (-b + sqrtDisc) / (2 * a);
      if (u1 > 1e-5 && u1 < 1 - 1e-5) {
        pushEndpointAngles(seg.ax + u1 * dx, seg.ay + u1 * dy);
      }
      if (u2 > 1e-5 && u2 < 1 - 1e-5) {
        pushEndpointAngles(seg.ax + u2 * dx, seg.ay + u2 * dy);
      }
    }
  }

  angles.sort((a, b) => a - b);

  const rawPoints: Point2D[] = [];
  let lastAngle = -Infinity;
  for (let i = 0; i < angles.length; i++) {
    const angle = angles[i];
    if (angle - lastAngle < 1e-6) continue;
    lastAngle = angle;

    const rdx = Math.cos(angle);
    const rdy = Math.sin(angle);
    let minT = r;

    for (let s = 0; s < localSegments.length; s++) {
      const seg = localSegments[s];
      const sx = seg.bx - seg.ax;
      const sy = seg.by - seg.ay;
      const denom = rdx * sy - rdy * sx;
      if (Math.abs(denom) < 1e-10) continue;

      const qpx = seg.ax - ox;
      const qpy = seg.ay - oy;
      const t = (qpx * sy - qpy * sx) / denom;
      const u = (qpx * rdy - qpy * rdx) / denom;
      if (t >= 1e-6 && t < minT && u >= -1e-6 && u <= 1 + 1e-6) {
        minT = t;
      }
    }

    rawPoints.push({
      x: ox + rdx * minT,
      y: oy + rdy * minT,
    });
  }

  // Prune consecutive near-duplicate vertices so Graphics triangulation stays clean
  const points: Point2D[] = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    const prev = points[points.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1e-4) {
      continue;
    }
    points.push(pt);
  }
  while (
    points.length > 2 &&
    Math.hypot(
      points[0].x - points[points.length - 1].x,
      points[0].y - points[points.length - 1].y
    ) < 1e-4
  ) {
    points.pop();
  }

  return points;
}

const CENTERED_SHADOW_VECTOR: DirectionalShadowVector = Object.freeze({
  tileDx: 0,
  tileDy: 0,
  screenDx: 0,
  screenDy: 0,
  stretch: 1,
  offsetPx: 0,
  alphaScale: 1,
  hasDirectionalLight: false,
});

/**
 * Computes a smooth directional ground shadow projection vector pointing away
 * from the nearest unoccluded active light sources in indoor/twilight zones.
 * Falls back smoothly to a centered contact shadow when unlit.
 */
export function computeDirectionalShadowVector(
  actorPos: Point2D,
  lights: readonly DynamicLightSource[],
  occluders?: readonly OccluderSegment[],
  options: {
    readonly maxStretch?: number;
    readonly maxOffsetPx?: number;
  } = {}
): DirectionalShadowVector {
  if (lights.length === 0) {
    return CENTERED_SHADOW_VECTOR;
  }

  let sumTx = 0;
  let sumTy = 0;
  let totalWeight = 0;
  let peakWeight = 0;

  for (let i = 0; i < lights.length; i++) {
    const light = lights[i];
    if (light.intensity <= 0.02) continue;

    const tx = actorPos.x - light.gx;
    const ty = actorPos.y - light.gy;
    const dist = Math.hypot(tx, ty);
    if (dist < 0.22) continue;

    const radiusTiles = pxRadiusToTileRadius(light.radiusPx) * 1.15;
    if (radiusTiles <= 0 || dist >= radiusTiles) continue;

    if (
      occluders &&
      occluders.length > 0 &&
      !hasSegmentLineOfSight({ x: light.gx, y: light.gy }, actorPos, occluders)
    ) {
      continue;
    }

    const falloff = 1 - dist / radiusTiles;
    const weight = light.intensity * Math.pow(falloff, 1.35);
    if (weight <= 0.02) continue;

    sumTx += (tx / dist) * weight;
    sumTy += (ty / dist) * weight;
    totalWeight += weight;
    if (weight > peakWeight) {
      peakWeight = weight;
    }
  }

  if (totalWeight <= 0.04) {
    return CENTERED_SHADOW_VECTOR;
  }

  const mag = Math.hypot(sumTx, sumTy);
  if (mag < 1e-4) {
    return CENTERED_SHADOW_VECTOR;
  }

  const tileDx = sumTx / mag;
  const tileDy = sumTy / mag;

  // Project tile vector onto the 2:1 isometric ground plane
  const rawSx = tileDx - tileDy;
  const rawSy = (tileDx + tileDy) * ISO_LIGHT_SCALE_Y;
  const isoMag = Math.hypot(rawSx, rawSy);
  if (isoMag < 1e-4) {
    return CENTERED_SHADOW_VECTOR;
  }

  const strength = Math.min(1, peakWeight * 1.2);
  const maxStretch = options.maxStretch ?? 0.55;
  const maxOffsetPx = options.maxOffsetPx ?? 7.5;

  return {
    tileDx,
    tileDy,
    screenDx: rawSx / isoMag,
    screenDy: rawSy / isoMag,
    stretch: 1 + strength * maxStretch,
    offsetPx: strength * maxOffsetPx,
    alphaScale: 0.86 + strength * 0.28,
    hasDirectionalLight: true,
  };
}

/**
 * Computes a unified angled directional shadow vector for sunlit daylight zones
 * from a configured sun shadow direction (default northwest ~35°).
 */
export function computeDaylightSunShadowVector(
  sunVector?: SunVector
): DirectionalShadowVector {
  const vx =
    sunVector && Number.isFinite(sunVector.x)
      ? sunVector.x
      : DEFAULT_DAYLIGHT_SUN_VECTOR.x;
  const vy =
    sunVector && Number.isFinite(sunVector.y)
      ? sunVector.y
      : DEFAULT_DAYLIGHT_SUN_VECTOR.y;
  const mag = Math.hypot(vx, vy);
  const screenDx = mag > 1e-4 ? vx / mag : DEFAULT_DAYLIGHT_SUN_VECTOR.x;
  const screenDy = mag > 1e-4 ? vy / mag : DEFAULT_DAYLIGHT_SUN_VECTOR.y;

  // Inverse isometric mapping back to unit tile direction for reference
  const rawTx = screenDx + screenDy / ISO_LIGHT_SCALE_Y;
  const rawTy = screenDy / ISO_LIGHT_SCALE_Y - screenDx;
  const tMag = Math.hypot(rawTx, rawTy) || 1;

  return {
    tileDx: rawTx / tMag,
    tileDy: rawTy / tMag,
    screenDx,
    screenDy,
    stretch: 1.55,
    offsetPx: 9,
    alphaScale: 1,
    hasDirectionalLight: true,
  };
}

/**
 * Computes the effective perceptual luminance (0..1) of a zone's multiplicative
 * ambient shadow floor from its `#RRGGBB` ambient tint and `darknessOpacity`.
 */
export function computeAmbientLuminance(
  ambientTintHex: string,
  darknessOpacity: number
): number {
  const clamped = Math.max(
    0,
    Math.min(0.9, Number.isFinite(darknessOpacity) ? darknessOpacity : 0)
  );
  let tr = 0.08;
  let tg = 0.11;
  let tb = 0.17;
  if (HEX_COLOR_PATTERN.test(ambientTintHex)) {
    const num = Number.parseInt(ambientTintHex.slice(1), 16);
    tr = ((num >> 16) & 0xff) / 255;
    tg = ((num >> 8) & 0xff) / 255;
    tb = (num & 0xff) / 255;
  }
  const r = 1 - clamped * (1 - tr);
  const g = 1 - clamped * (1 - tg);
  const b = 1 - clamped * (1 - tb);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Computes the interior playable tile bounding box of a zone grid so drifting
 * ambient particles (ash, embers, dust, mist) stay strictly inside playable
 * walls and never spawn or drift in outer black viewport margins.
 */
export function computePlayableTileBounds(
  grid: Pick<GridMap, "width" | "height" | "tiles">,
  inset = 0.2
): PlayableTileBounds {
  const w = Math.max(1, grid.width);
  const h = Math.max(1, grid.height);
  const safeInset = Number.isFinite(inset) ? Math.max(0, inset) : 0.2;

  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  // Prefer interior non-wall floor tiles (excluding perimeter exit cutouts)
  const startX = w > 2 ? 1 : 0;
  const endX = w > 2 ? w - 2 : w - 1;
  const startY = h > 2 ? 1 : 0;
  const endY = h > 2 ? h - 2 : h - 1;

  for (let y = startY; y <= endY; y++) {
    const row = grid.tiles[y];
    if (!row) continue;
    for (let x = startX; x <= endX; x++) {
      if (row[x] !== "wall") {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fallback to all non-wall tiles if interior scan was empty
  if (maxX < minX || maxY < minY) {
    for (let y = 0; y < h; y++) {
      const row = grid.tiles[y];
      if (!row) continue;
      for (let x = 0; x < w; x++) {
        if (row[x] !== "wall") {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  // Fallback to full grid bounds if map has no open tiles
  if (maxX < minX || maxY < minY) {
    minX = 0;
    maxX = w - 1;
    minY = 0;
    maxY = h - 1;
  }

  const insetX = Math.min(safeInset, Math.max(0, (maxX - minX) * 0.25));
  const insetY = Math.min(safeInset, Math.max(0, (maxY - minY) * 0.25));

  return {
    minGx: minX + insetX,
    maxGx: maxX - insetX,
    minGy: minY + insetY,
    maxGy: maxY - insetY,
  };
}

/**
 * Tests whether a 2D tile coordinate falls strictly inside playable map bounds.
 */
export function isPointWithinTileBounds(
  point: Point2D,
  bounds: PlayableTileBounds
): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return false;
  }
  return (
    point.x >= bounds.minGx &&
    point.x <= bounds.maxGx &&
    point.y >= bounds.minGy &&
    point.y <= bounds.maxGy
  );
}

/**
 * Clamps a 2D tile coordinate strictly within playable map bounds.
 */
export function clampPointToTileBounds(
  point: Point2D,
  bounds: PlayableTileBounds
): Point2D {
  const cx = (bounds.minGx + bounds.maxGx) * 0.5;
  const cy = (bounds.minGy + bounds.maxGy) * 0.5;
  const rawX = Number.isFinite(point.x) ? point.x : cx;
  const rawY = Number.isFinite(point.y) ? point.y : cy;
  return {
    x: Math.max(bounds.minGx, Math.min(bounds.maxGx, rawX)),
    y: Math.max(bounds.minGy, Math.min(bounds.maxGy, rawY)),
  };
}

/**
 * Wraps a drifting 2D tile coordinate continuously within playable map bounds
 * so ambient particles circulate evenly without escaping into the screen margin.
 */
export function wrapPointInTileBounds(
  point: Point2D,
  bounds: PlayableTileBounds
): Point2D {
  const spanX = bounds.maxGx - bounds.minGx;
  const spanY = bounds.maxGy - bounds.minGy;
  const cx = (bounds.minGx + bounds.maxGx) * 0.5;
  const cy = (bounds.minGy + bounds.maxGy) * 0.5;

  const rawX = Number.isFinite(point.x) ? point.x : cx;
  const rawY = Number.isFinite(point.y) ? point.y : cy;

  const wrappedX =
    spanX <= 1e-4
      ? bounds.minGx
      : bounds.minGx + ((((rawX - bounds.minGx) % spanX) + spanX) % spanX);
  const wrappedY =
    spanY <= 1e-4
      ? bounds.minGy
      : bounds.minGy + ((((rawY - bounds.minGy) % spanY) + spanY) % spanY);

  return { x: wrappedX, y: wrappedY };
}

/**
 * Checks whether an ambient particle at tile coordinate `point` sits over a
 * playable, non-wall, explored tile (rejecting outer black margins, solid walls,
 * and unexplored Fog-of-War tiles).
 */
export function isPlayableAmbientParticleTile(
  point: Point2D,
  grid: Pick<GridMap, "width" | "height" | "tiles">,
  bounds: PlayableTileBounds,
  fog?: readonly (readonly number[])[]
): boolean {
  if (!isPointWithinTileBounds(point, bounds)) {
    return false;
  }
  const tx = Math.round(point.x);
  const ty = Math.round(point.y);
  if (tx < 0 || ty < 0 || tx >= grid.width || ty >= grid.height) {
    return false;
  }
  if (grid.tiles[ty]?.[tx] === "wall") {
    return false;
  }
  if (fog && (fog[ty]?.[tx] ?? 0) === 0) {
    return false;
  }
  return true;
}

/**
 * Checks whether a fire/brazier/bonfire tile is immediately behind a foreground
 * south-west `(x, y + 1)` or south-east `(x + 1, y)` wall tile in isometric
 * projection so additive flame bloom never bleeds over exterior wall faces.
 */
export function isFlameBloomOccludedByForegroundWall(
  gx: number,
  gy: number,
  grid: Pick<GridMap, "width" | "height" | "tiles">
): boolean {
  const tx = Math.round(gx);
  const ty = Math.round(gy);
  const wallSW =
    ty + 1 < grid.height &&
    tx >= 0 &&
    tx < grid.width &&
    grid.tiles[ty + 1]?.[tx] === "wall";
  const wallSE =
    tx + 1 < grid.width &&
    ty >= 0 &&
    ty < grid.height &&
    grid.tiles[ty]?.[tx + 1] === "wall";
  return wallSW || wallSE;
}

/**
 * Computes a softer angled directional shadow vector for open-air overcast zones
 * with reduced stretch, offset, and shadow opacity compared to direct sunlight.
 */
export function computeOvercastShadowVector(
  sunVector?: SunVector
): DirectionalShadowVector {
  const base = computeDaylightSunShadowVector(sunVector);
  return {
    tileDx: base.tileDx,
    tileDy: base.tileDy,
    screenDx: base.screenDx,
    screenDy: base.screenDy,
    stretch: 1.24,
    offsetPx: 4.5,
    alphaScale: 0.62,
    hasDirectionalLight: true,
  };
}

/**
 * Pure actor minimum-brightness floor helper: clamps an actor's effective
 * brightness to at least `minFloor` (default 0.72) while preserving full warm
 * light illumination up to 1.0, returning both the luminance delta (`boostDelta`)
 * and exact normal-blend compositing alpha `normalLiftAlpha = (F - L) / (1 - L)`
 * so actors retain >= 65-70% visual readability even in unlit dungeon corners.
 */
export function computeActorBrightnessFloor(
  rawBrightness: number,
  minFloor = DEFAULT_ACTOR_MIN_BRIGHTNESS
): ActorBrightnessResult {
  const safeMin = Number.isFinite(minFloor)
    ? Math.max(0, Math.min(1, minFloor))
    : DEFAULT_ACTOR_MIN_BRIGHTNESS;
  const raw = Number.isFinite(rawBrightness)
    ? Math.max(0, Math.min(1, rawBrightness))
    : 0;
  const effectiveBrightness = Math.max(safeMin, raw);
  const boostDelta = Math.max(0, effectiveBrightness - raw);
  const normalLiftAlpha =
    boostDelta <= 1e-4 ? 0 : Math.min(0.82, boostDelta / Math.max(0.05, 1 - raw));
  return {
    rawBrightness: raw,
    effectiveBrightness,
    boostDelta,
    normalLiftAlpha,
  };
}

function computeHexColorLuminance(hex: string): number {
  if (!HEX_COLOR_PATTERN.test(hex)) {
    return 0.85;
  }
  const num = Number.parseInt(hex.slice(1), 16);
  const r = ((num >> 16) & 0xff) / 255;
  const g = ((num >> 8) & 0xff) / 255;
  const b = (num & 0xff) / 255;
  return Math.max(0.35, 0.299 * r + 0.587 * g + 0.114 * b);
}

function sampleTilePointIllumination(
  point: Point2D,
  ambientLuminance: number,
  lights: readonly DynamicLightSource[],
  occluders?: readonly OccluderSegment[]
): number {
  let illum = Number.isFinite(ambientLuminance)
    ? Math.max(0, Math.min(1, ambientLuminance))
    : 0;

  for (let i = 0; i < lights.length; i++) {
    const light = lights[i];
    if (light.intensity <= 0.01) continue;
    const radiusTiles = pxRadiusToTileRadius(light.radiusPx);
    if (radiusTiles <= 0) continue;
    const dist = Math.hypot(point.x - light.gx, point.y - light.gy);
    if (dist >= radiusTiles) continue;
    if (
      occluders &&
      occluders.length > 0 &&
      !hasSegmentLineOfSight({ x: light.gx, y: light.gy }, point, occluders)
    ) {
      continue;
    }
    const falloff = Math.pow(Math.max(0, 1 - dist / radiusTiles), 1.45);
    const colorLuma = computeHexColorLuminance(light.color);
    illum += light.intensity * colorLuma * falloff;
    if (illum >= 1) {
      return 1;
    }
  }

  return Math.max(0, Math.min(1, illum));
}

/**
 * Estimates the unoccluded tile-space illumination reaching an actor at `actorPos`
 * from the zone's multiplicative ambient floor plus all active unoccluded point lights.
 * Samples both the actor's feet and their upper-torso isometric screen overhang
 * `(x - 0.55, y - 0.55)` so actors standing near dark north/corner walls never have
 * their upper bodies crushed outside floor-level lightmap visibility polygons.
 */
export function estimateActorTileIllumination(
  actorPos: Point2D,
  ambientLuminance: number,
  lights: readonly DynamicLightSource[],
  occluders?: readonly OccluderSegment[]
): number {
  const feetIllum = sampleTilePointIllumination(
    actorPos,
    ambientLuminance,
    lights,
    occluders
  );
  const torsoIllum = sampleTilePointIllumination(
    { x: actorPos.x - 0.55, y: actorPos.y - 0.55 },
    ambientLuminance,
    lights,
    occluders
  );
  return Math.min(feetIllum, torsoIllum);
}

/**
 * Deterministic multi-frequency flicker factor centered at 1.0, combining a slow
 * thermal breath, a primary flame wave, and a crisp high-frequency flutter so
 * braziers and torches feel organic without mechanical repetition.
 */
export function computeFlickerMultiplier(
  timeSeconds: number,
  phase: number,
  amplitude: number,
  speed: number
): number {
  if (!Number.isFinite(amplitude) || amplitude <= 0) {
    return 1;
  }
  const slowBreath = Math.sin(timeSeconds * speed * 0.53 + phase * 0.71) * 0.45;
  const primary = Math.sin(timeSeconds * speed + phase) * 0.38;
  const flutter = Math.sin(timeSeconds * speed * 2.37 + phase * 1.93) * 0.17;
  const normalized = slowBreath + primary + flutter;
  return Math.max(0.4, 1 + normalized * amplitude);
}

/**
 * Computes independent organic radius and intensity flicker multipliers for
 * firelight sources so flame pools breathe and shimmer naturally.
 */
export function computeOrganicFlameVariation(
  timeSeconds: number,
  phase: number,
  amplitude: number,
  speed: number
): { readonly radiusScale: number; readonly intensityScale: number } {
  const radiusScale = computeFlickerMultiplier(
    timeSeconds,
    phase,
    amplitude,
    speed * 0.92
  );
  const intensityScale = computeFlickerMultiplier(
    timeSeconds,
    phase + 1.47,
    amplitude * 1.15,
    speed * 1.18
  );
  return { radiusScale, intensityScale };
}

function classifyConstructLight(unitName: string): {
  readonly color: string;
  readonly radiusPx: number;
  readonly intensity: number;
} {
  const lower = unitName.toLowerCase();
  if (lower.includes("wisp") || lower.includes("lantern")) {
    return { color: "#74f7ee", radiusPx: 145, intensity: 0.92 };
  }
  if (lower.includes("golem")) {
    return { color: "#ff8e3c", radiusPx: 125, intensity: 0.78 };
  }
  if (lower.includes("obsidian") || lower.includes("sentinel")) {
    return { color: "#6bf4ff", radiusPx: 122, intensity: 0.78 };
  }
  if (lower.includes("cinder") || lower.includes("weaver")) {
    return { color: "#a6f26b", radiusPx: 122, intensity: 0.76 };
  }
  return { color: "#6ee8de", radiusPx: 108, intensity: 0.68 };
}

/**
 * Auto-binds point lights to existing Tiled props (braziers, bonfires, forges,
 * vials, lanterns/torches, Exit Gate beacons) and live entities (player lantern,
 * glowing Ash Relics, Soul-Breath construct auras) without any map re-authoring.
 */
export function collectZoneLightSources(
  session: GameSessionState,
  preset: ZoneLightingPreset,
  options: {
    readonly relics?: readonly AshRelicDefinition[];
    readonly unitRenderPos?: ReadonlyMap<string, Position>;
    readonly occluders?: readonly OccluderSegment[];
  } = {}
): DynamicLightSource[] {
  const lights: DynamicLightSource[] = [];

  // 1. Tiled props (braziers, bonfires, vials, and any torch/lantern prop IDs)
  for (let i = 0; i < session.props.length; i++) {
    const prop = session.props[i];
    const vis = session.fog[prop.position.y]?.[prop.position.x] ?? 0;
    if (vis === 0) continue;
    const visScale = vis === 2 ? 1 : 0.38;
    const phase = prop.position.x * 1.7 + prop.position.y * 1.13;
    const lowerId = prop.id.toLowerCase();

    if (prop.type === "brazier") {
      lights.push({
        id: `prop:${prop.id}`,
        kind: "brazier",
        gx: prop.position.x,
        gy: prop.position.y,
        liftPx: 30,
        radiusPx: 268,
        color: "#ff9d47",
        intensity: 0.96 * visScale,
        flickerAmp: 0.11,
        flickerSpeed: 6.4,
        phase,
        isDynamic: false,
      });
    } else if (prop.type === "bonfire") {
      lights.push({
        id: `prop:${prop.id}`,
        kind: "bonfire",
        gx: prop.position.x,
        gy: prop.position.y,
        liftPx: 24,
        radiusPx: 348,
        color: "#ff903a",
        intensity: 1.0 * visScale,
        flickerAmp: 0.13,
        flickerSpeed: 7.2,
        phase,
        isDynamic: false,
      });
    } else if (prop.type === "vial_pedestal") {
      const drained =
        prop.flagId !== undefined && session.factions.flags[prop.flagId] === true;
      if (!drained) {
        lights.push({
          id: `prop:${prop.id}`,
          kind: "vial_pedestal",
          gx: prop.position.x,
          gy: prop.position.y,
          liftPx: 30,
          radiusPx: 168,
          color: "#6cf2e8",
          intensity: 0.85 * visScale,
          flickerAmp: 0.08,
          flickerSpeed: 4.1,
          phase,
          isDynamic: false,
        });
      }
    } else if (lowerId.includes("torch") || lowerId.includes("lantern")) {
      lights.push({
        id: `prop:${prop.id}`,
        kind: lowerId.includes("lantern") ? "lantern" : "torch",
        gx: prop.position.x,
        gy: prop.position.y,
        liftPx: 28,
        radiusPx: 216,
        color: "#ffb866",
        intensity: 0.9 * visScale,
        flickerAmp: 0.1,
        flickerSpeed: 5.8,
        phase,
        isDynamic: false,
      });
    }
  }

  // 2. Forges
  for (let i = 0; i < session.forges.length; i++) {
    const forge = session.forges[i];
    const vis = session.fog[forge.y]?.[forge.x] ?? 0;
    if (vis === 0) continue;
    const visScale = vis === 2 ? 1 : 0.38;
    lights.push({
      id: `forge:${forge.id}`,
      kind: "forge",
      gx: forge.x,
      gy: forge.y,
      liftPx: 28,
      radiusPx: 284,
      color: "#ff7e2e",
      intensity: 0.98 * visScale,
      flickerAmp: 0.11,
      flickerSpeed: 6.1,
      phase: forge.x * 1.4 + forge.y * 0.9,
      isDynamic: false,
    });
  }

  // 3. Exit Gate beacons (named exits + primary exitTile if distinct)
  const coveredExitKeys = new Set<string>();
  for (let i = 0; i < session.exits.length; i++) {
    const ex = session.exits[i];
    coveredExitKeys.add(`${ex.x},${ex.y}`);
    const vis = session.fog[ex.y]?.[ex.x] ?? 0;
    if (vis === 0) continue;
    const visScale = vis === 2 ? 1 : 0.45;
    lights.push({
      id: `exit:${ex.id}`,
      kind: "exit_beacon",
      gx: ex.x,
      gy: ex.y,
      liftPx: 28,
      radiusPx: 188,
      color: "#7ee8a4",
      intensity: 0.84 * visScale,
      flickerAmp: 0.06,
      flickerSpeed: 3.1,
      phase: ex.x + ex.y,
      isDynamic: false,
    });
  }
  const primaryExitKey = `${session.exitTile.x},${session.exitTile.y}`;
  if (
    !coveredExitKeys.has(primaryExitKey) &&
    (session.exits.length === 0 || !session.isTown)
  ) {
    const vis = session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0;
    if (vis > 0) {
      lights.push({
        id: "exit:primary",
        kind: "exit_beacon",
        gx: session.exitTile.x,
        gy: session.exitTile.y,
        liftPx: 28,
        radiusPx: 188,
        color: "#7ee8a4",
        intensity: 0.84 * (vis === 2 ? 1 : 0.45),
        flickerAmp: 0.06,
        flickerSpeed: 3.1,
        phase: session.exitTile.x + session.exitTile.y,
        isDynamic: false,
      });
    }
  }

  // 4. Glowing Ash Relics
  if (options.relics && options.relics.length > 0) {
    for (let i = 0; i < options.relics.length; i++) {
      const relic = options.relics[i];
      if (relic.zoneId !== session.zoneId) continue;
      const vis = session.fog[relic.position.y]?.[relic.position.x] ?? 0;
      if (vis === 0) continue;
      const status = getRelicResolution(session, relic.id);
      if (status === "absorbed") continue;
      const visScale = vis === 2 ? 1 : 0.4;
      const isSealed = status === "sealed";
      lights.push({
        id: `relic:${relic.id}`,
        kind: "ash_relic",
        gx: relic.position.x,
        gy: relic.position.y,
        liftPx: 28,
        radiusPx: isSealed ? 96 : 152,
        color: isSealed ? "#7de0a8" : "#d580ff",
        intensity: (isSealed ? 0.52 : 0.92) * visScale,
        flickerAmp: isSealed ? 0.04 : 0.1,
        flickerSpeed: isSealed ? 2.6 : 4.8,
        phase: relic.position.x * 2.1 + relic.position.y,
        isDynamic: false,
      });
    }
  }

  const staticLightCount = lights.length;

  // 5. Live entities: Player lantern (suppressed in daylight, twilight, and already-lit rooms)
  //    & Soul-Breath construct auras
  for (let i = 0; i < session.combat.units.length; i++) {
    const unit = session.combat.units[i];
    if (unit.hp <= 0) continue;
    const renderPos = options.unitRenderPos?.get(unit.id) ?? unit.position;
    if (unit.isPlayer) {
      const lanternMode = preset.playerLanternMode ?? "auto";
      const lanternAllowed =
        preset.lightingMode !== "daylight" &&
        preset.lightingMode !== "overcast" &&
        preset.playerLantern &&
        lanternMode !== "off";

      if (lanternAllowed) {
        let lanternFactor = 1;
        if (lanternMode === "auto") {
          // Disable player halo in lit rooms and twilight hubs to prevent muddy olive tints
          if (preset.lightingMode !== "dungeon" || preset.darknessOpacity < 0.6) {
            lanternFactor = 0;
          } else {
            let roomIllum = 0;
            for (let s = 0; s < staticLightCount; s++) {
              const sl = lights[s];
              const radiusTiles = pxRadiusToTileRadius(sl.radiusPx);
              if (radiusTiles <= 0) continue;
              const dist = Math.hypot(renderPos.x - sl.gx, renderPos.y - sl.gy);
              if (dist >= radiusTiles) continue;
              if (
                options.occluders &&
                options.occluders.length > 0 &&
                !hasSegmentLineOfSight(
                  { x: sl.gx, y: sl.gy },
                  { x: renderPos.x, y: renderPos.y },
                  options.occluders
                )
              ) {
                continue;
              }
              roomIllum += sl.intensity * (1 - dist / radiusTiles);
            }
            if (roomIllum >= 0.52) {
              lanternFactor = 0;
            } else {
              lanternFactor = 1 - roomIllum / 0.52;
            }
          }
        }

        if (lanternFactor > 0.04) {
          const shortRangeRadius = Math.min(preset.playerLanternRadius, 148);
          lights.push({
            id: `unit:player_lantern`,
            kind: "player_lantern",
            gx: renderPos.x,
            gy: renderPos.y,
            liftPx: 30,
            radiusPx: shortRangeRadius,
            color: preset.playerLanternColor,
            intensity: 0.62 * lanternFactor,
            flickerAmp: 0.04,
            flickerSpeed: 4.2,
            phase: 0.4,
            isDynamic: true,
          });
        }
      }
      continue;
    }

    if (unit.faction === "player") {
      const tileVis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
      if (tileVis === 0) continue;
      const aura = classifyConstructLight(unit.name);
      lights.push({
        id: `construct:${unit.id}`,
        kind: "construct_aura",
        gx: renderPos.x,
        gy: renderPos.y,
        liftPx: 28,
        radiusPx: aura.radiusPx,
        color: aura.color,
        intensity: aura.intensity,
        flickerAmp: 0.07,
        flickerSpeed: 4.0,
        phase: i * 1.9 + 0.7,
        isDynamic: true,
      });
    }
  }

  return lights;
}
