import type { Combatant } from "../core/combat";
import { isInBounds, manhattanDistance, type Position } from "../core/grid";
import {
  getChestFlagId,
  type GameSessionState,
  type NpcQuestMarker,
  type ReachableTile,
  type SurfaceType,
  type ZoneDoor,
  type ZoneExit,
  type ZoneForge,
  type ZoneLever,
  type ZoneLighting,
  type ZoneNpc,
  type ZoneTrap,
} from "../core/session";
import type { AshRelicDefinition, RelicResolutionStatus } from "../core/relics";
import { getRelicResolution } from "../core/relics";
import type { SkillDefinition, SkillRangeTile, SkillVfx } from "../core/skills";
import {
  FIRE_BURST_VFX_KEY,
  OPTIONAL_PROP_TILE_KEYS,
  TOWN_PROP_KEYS,
  WALL_TILE_KEYS,
  getAsset,
  getFloorAssetVersion,
  getFloorTileKey,
  getPropAssetKey,
  getVfxAssetKey,
  selectWallDrawSpecs,
  shouldFlipExitArchway,
  type WallDrawSpec,
} from "./assetLoader";
import {
  applyCameraShakeOffset,
  clampCameraToBounds,
  getZoneWorldBounds,
  type CameraState,
} from "./camera";
import type {
  ActiveParticle,
  ActiveProjectile,
  ActiveVfxBurst,
  CombatAnimationTimeline,
  DeathFadeEffect,
  FloatingCombatPopup,
} from "./combatAnimations";
import {
  HALF_TILE_H,
  HALF_TILE_W,
  gridToScreen,
  gridToWorld,
  screenToWorld,
  worldToGrid,
} from "./isoProjection";
import {
  drawIsometricFigure,
  drawNpcSprite,
  getFigureBarHeight,
  inferFigureKind,
  type FigureKind,
} from "./sprites";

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

export interface IsoRenderOptions {
  readonly camera: CameraState;
  readonly reachableTiles: readonly ReachableTile[];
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
  readonly npcQuestMarkers?: ReadonlyMap<string, NpcQuestMarker>;
  readonly npcBarks?: readonly FloatingNpcBark[];
  readonly relics?: readonly AshRelicDefinition[];
  readonly actionAnimByUnitId?: ReadonlyMap<string, ActionAnimState>;
  readonly spellVfx: readonly SpellVfxEvent[];
  readonly floatingTexts: readonly FloatingText[];
  readonly combatAnim?: CombatAnimationTimeline;
  readonly timeSeconds: number;
  readonly nowMs: number;
  readonly viewportWidth?: number;
  readonly viewportHeight?: number;
}

const WALL_HEIGHT = 44;
const WALL_TIER_OFFSET_PX = 26; // Matches ~0.42 * wall PNG height so 2 tiers stack seamlessly
const WALL_OCCLUDED_ALPHA = 0.35;
const TILE_IMG_SCALE = HALF_TILE_W / 32; // 72 / 64 = 1.125
const WALL_IMG_SCALE = HALF_TILE_W / 48; // 36 / 48 = 0.75
const VOID_BG_COLOR = "#07080c";

interface LightingPalette {
  readonly voidBg: string;
  readonly horizonTop: string | null;
  readonly horizonMid: string | null;
  readonly horizonBottom: string | null;
  readonly fogExploredFill: string;
  readonly atmosphereGlaze: string | null;
  readonly vignetteAlpha: number;
}

const LIGHTING_PALETTES: Readonly<Record<ZoneLighting, LightingPalette>> = {
  dungeon: {
    voidBg: VOID_BG_COLOR,
    horizonTop: null,
    horizonMid: null,
    horizonBottom: null,
    fogExploredFill: "rgba(6, 7, 10, 0.56)",
    atmosphereGlaze: null,
    vignetteAlpha: 1.0,
  },
  twilight: {
    voidBg: "#222536",
    horizonTop: "#332e47",
    horizonMid: "#282b3f",
    horizonBottom: "#1d2130",
    fogExploredFill: "rgba(22, 26, 40, 0.44)",
    atmosphereGlaze: "rgba(176, 152, 224, 0.08)",
    vignetteAlpha: 0.42,
  },
  daylight: {
    voidBg: "#7b8c61",
    horizonTop: "#bfd0a9",
    horizonMid: "#8fa174",
    horizonBottom: "#67794e",
    fogExploredFill: "rgba(48, 56, 44, 0.34)",
    atmosphereGlaze: "rgba(255, 240, 196, 0.11)",
    vignetteAlpha: 0.14,
  },
};

interface BackdropCache {
  vw: number;
  vh: number;
  lighting: ZoneLighting;
  canvas: HTMLCanvasElement;
}

let backdropCache: BackdropCache | null = null;

function getOrBuildBackdropCanvas(
  vw: number,
  vh: number,
  lighting: ZoneLighting,
  palette: LightingPalette
): HTMLCanvasElement {
  if (
    backdropCache &&
    backdropCache.vw === vw &&
    backdropCache.vh === vh &&
    backdropCache.lighting === lighting
  ) {
    return backdropCache.canvas;
  }
  const c =
    backdropCache && backdropCache.canvas.width === vw && backdropCache.canvas.height === vh
      ? backdropCache.canvas
      : document.createElement("canvas");
  if (c.width !== vw) c.width = vw;
  if (c.height !== vh) c.height = vh;
  const bctx = c.getContext("2d");
  if (bctx && palette.horizonTop && palette.horizonMid && palette.horizonBottom) {
    const grad = bctx.createLinearGradient(0, 0, 0, vh);
    grad.addColorStop(0, palette.horizonTop);
    grad.addColorStop(0.45, palette.horizonMid);
    grad.addColorStop(1, palette.horizonBottom);
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, vw, vh);

    if (lighting === "daylight") {
      const sunGrad = bctx.createRadialGradient(
        vw * 0.22,
        vh * 0.12,
        10,
        vw * 0.22,
        vh * 0.12,
        Math.max(vw, vh) * 0.65
      );
      sunGrad.addColorStop(0, "rgba(255, 246, 206, 0.34)");
      sunGrad.addColorStop(0.5, "rgba(255, 232, 174, 0.1)");
      sunGrad.addColorStop(1, "rgba(255, 232, 174, 0)");
      bctx.fillStyle = sunGrad;
      bctx.fillRect(0, 0, vw, vh);

      bctx.fillStyle = "rgba(86, 106, 62, 0.14)";
      for (let y = 0; y < vh + 90; y += 90) {
        bctx.beginPath();
        bctx.moveTo(0, y + 36);
        bctx.bezierCurveTo(vw * 0.3, y + 12, vw * 0.7, y + 58, vw, y + 28);
        bctx.lineTo(vw, y + 90);
        bctx.lineTo(0, y + 90);
        bctx.closePath();
        bctx.fill();
      }
    } else if (lighting === "twilight") {
      const duskGrad = bctx.createRadialGradient(
        vw * 0.5,
        vh * 0.15,
        10,
        vw * 0.5,
        vh * 0.15,
        Math.max(vw, vh) * 0.7
      );
      duskGrad.addColorStop(0, "rgba(224, 152, 108, 0.16)");
      duskGrad.addColorStop(1, "rgba(224, 152, 108, 0)");
      bctx.fillStyle = duskGrad;
      bctx.fillRect(0, 0, vw, vh);
    }
  }
  backdropCache = { vw, vh, lighting, canvas: c };
  return c;
}

function drawZoneBackdrop(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  lighting: ZoneLighting,
  palette: LightingPalette,
  _camera: CameraState
): void {
  if (!palette.horizonTop || !palette.horizonMid || !palette.horizonBottom) {
    ctx.fillStyle = palette.voidBg;
    ctx.fillRect(0, 0, vw, vh);
    return;
  }
  ctx.drawImage(getOrBuildBackdropCanvas(vw, vh, lighting, palette), 0, 0, vw, vh);
}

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

export interface OccluderActorPos {
  readonly x: number;
  readonly y: number;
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

interface ZoneStaticCache {
  zoneId: string;
  zoneLighting: ZoneLighting;
  gridWidth: number;
  gridHeight: number;
  floorAssetVersion: number;
  surfacesRef: GameSessionState["surfaces"];
  propsRef: GameSessionState["props"];
  exitX: number;
  exitY: number;
  originX: number;
  originY: number;
  floorCanvas: HTMLCanvasElement;
  wallMask: Uint8Array;
  wallStyleMask: Uint8Array; // 0 = standard, 1 = ruined_wall, 2 = timber_wall
  pillarMask: Uint8Array;
  doorwayMask: Uint8Array;
  wallSpecs: (readonly WallDrawSpec[] | null)[];
  exitFlipX: boolean;
}

let zoneCache: ZoneStaticCache | null = null;

interface VignetteCache {
  vw: number;
  vh: number;
  canvas: HTMLCanvasElement;
}

let vignetteCache: VignetteCache | null = null;
let brazierGlowCache: HTMLCanvasElement | null = null;
let vialGlowCache: HTMLCanvasElement | null = null;
let exitGlowCache: HTMLCanvasElement | null = null;
let wallScratchCanvas: HTMLCanvasElement | null = null;
const cachedAttackableSet = new Set<string>();
const activeDeathFadeIdsPool = new Set<string>();
interface BarkTextLayout {
  readonly lines: readonly string[];
  readonly boxW: number;
  readonly boxH: number;
  readonly lineHeight: number;
}
const barkTextLayoutCache = new Map<string, BarkTextLayout>();
const visibleActorPool: { x: number; y: number }[] = [];
let visibleActorCount = 0;

function pushVisibleActor(x: number, y: number): void {
  let entry = visibleActorPool[visibleActorCount];
  if (!entry) {
    entry = { x, y };
    visibleActorPool.push(entry);
  } else {
    entry.x = x;
    entry.y = y;
  }
  visibleActorCount++;
}

export function invalidateFloorCache(): void {
  zoneCache = null;
}

function createGlowCanvas(
  size: number,
  stops: readonly (readonly [number, string])[]
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const r = size / 2;
  const grad = ctx.createRadialGradient(r, r, 2, r, r, r);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function getBrazierGlowCanvas(): HTMLCanvasElement {
  if (!brazierGlowCache) {
    brazierGlowCache = createGlowCanvas(112, [
      [0, "rgba(255, 168, 68, 0.34)"],
      [0.5, "rgba(220, 112, 34, 0.12)"],
      [1, "rgba(220, 112, 34, 0)"],
    ]);
  }
  return brazierGlowCache;
}

function getVialGlowCanvas(): HTMLCanvasElement {
  if (!vialGlowCache) {
    vialGlowCache = createGlowCanvas(96, [
      [0, "rgba(88, 224, 212, 0.5)"],
      [0.5, "rgba(148, 108, 240, 0.24)"],
      [1, "rgba(74, 212, 205, 0)"],
    ]);
  }
  return vialGlowCache;
}

function getExitGlowCanvas(): HTMLCanvasElement {
  if (!exitGlowCache) {
    exitGlowCache = createGlowCanvas(104, [
      [0, "rgba(116, 232, 148, 0.42)"],
      [1, "rgba(116, 232, 148, 0)"],
    ]);
  }
  return exitGlowCache;
}

function getVignetteCanvas(vw: number, vh: number): HTMLCanvasElement {
  if (vignetteCache && vignetteCache.vw === vw && vignetteCache.vh === vh) {
    return vignetteCache.canvas;
  }
  const c = document.createElement("canvas");
  c.width = vw;
  c.height = vh;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(
      vw / 2,
      vh / 2,
      vw * 0.16,
      vw / 2,
      vh / 2,
      Math.max(vw, vh) * 0.72
    );
    grad.addColorStop(0, "rgba(18, 20, 26, 0)");
    grad.addColorStop(1, "rgba(5, 6, 8, 0.52)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, vw, vh);
  }
  vignetteCache = { vw, vh, canvas: c };
  return c;
}

function appendDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): void {
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function traceDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): void {
  ctx.beginPath();
  appendDiamond(ctx, cx, cy, hw, hh);
}

function tileHash(gx: number, gy: number, salt: number): number {
  let n = Math.imul(gx * 374761393 + gy * 668265263 + salt * 1442695041, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return (n & 0xffff) / 0xffff;
}

function drawStaticFloorTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  gx: number,
  gy: number,
  surface: SurfaceType,
  isDoorway: boolean,
  lighting: ZoneLighting
): void {
  const hw = HALF_TILE_W;
  const hh = HALF_TILE_H;
  const tileImg = getAsset(getFloorTileKey(surface, isDoorway));
  if (tileImg) {
    const drawW = Math.ceil(hw * 2) + 1;
    const drawH = Math.ceil((tileImg.height * (hw * 2)) / tileImg.width);
    ctx.drawImage(
      tileImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - hh),
      drawW,
      drawH
    );
    if (lighting === "daylight" && (surface === "cobblestone" || surface === "flagstone")) {
      ctx.fillStyle = "rgba(255, 232, 184, 0.14)";
      traceDiamond(ctx, cx, cy, hw, hh);
      ctx.fill();
    }
    return;
  }

  // Crisp procedural isometric outdoor & fallback floor tiles (drop-in PNGs auto-replace above)
  if (surface === "grass") {
    const h0 = tileHash(gx, gy, 1);
    const isLight = (gx + gy) % 2 === 0;
    ctx.fillStyle = isLight ? "#5b7346" : "#51693e";
    traceDiamond(ctx, cx, cy, hw, hh);
    ctx.fill();
    // Sunlit olive moss patch
    ctx.fillStyle = h0 > 0.5 ? "rgba(134, 158, 92, 0.28)" : "rgba(74, 92, 54, 0.24)";
    traceDiamond(ctx, cx + (h0 - 0.5) * 8, cy + (tileHash(gx, gy, 2) - 0.5) * 4, hw * 0.52, hh * 0.52);
    ctx.fill();
    // Subtle grass tuft strokes
    ctx.strokeStyle = "rgba(156, 182, 108, 0.45)";
    ctx.lineWidth = 1;
    for (let t = 0; t < 3; t++) {
      const tx = cx + (tileHash(gx, gy, 10 + t) - 0.5) * hw * 0.9;
      const ty = cy + (tileHash(gx, gy, 20 + t) - 0.5) * hh * 0.8;
      ctx.beginPath();
      ctx.moveTo(tx, ty + 2);
      ctx.lineTo(tx - 1.5, ty - 2);
      ctx.moveTo(tx, ty + 2);
      ctx.lineTo(tx + 2, ty - 1.5);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(38, 52, 28, 0.34)";
    ctx.lineWidth = 1;
    traceDiamond(ctx, cx, cy, hw, hh);
    ctx.stroke();
    return;
  }

  if (surface === "dirt_road") {
    const isLight = (gx + gy) % 2 === 0;
    ctx.fillStyle = isLight ? "#8d7452" : "#826a4a";
    traceDiamond(ctx, cx, cy, hw, hh);
    ctx.fill();
    // Packed earth & warm sunlight grain
    ctx.fillStyle = "rgba(176, 146, 102, 0.26)";
    traceDiamond(ctx, cx, cy, hw * 0.72, hh * 0.72);
    ctx.fill();
    // Scattered road pebbles
    ctx.fillStyle = "rgba(74, 56, 36, 0.45)";
    for (let p = 0; p < 4; p++) {
      const px = cx + (tileHash(gx, gy, 30 + p) - 0.5) * hw * 0.95;
      const py = cy + (tileHash(gx, gy, 40 + p) - 0.5) * hh * 0.85;
      ctx.fillRect(Math.round(px), Math.round(py), 2, 1.5);
    }
    ctx.strokeStyle = "rgba(68, 50, 30, 0.36)";
    ctx.lineWidth = 1;
    traceDiamond(ctx, cx, cy, hw, hh);
    ctx.stroke();
    return;
  }

  // Minimal flat-diamond fallback while dungeon tile PNGs are loading
  if (surface === "water") {
    ctx.fillStyle = lighting === "daylight" ? "#2e6478" : "#1a3442";
  } else if (surface === "ash") {
    ctx.fillStyle =
      lighting === "daylight"
        ? (gx + gy) % 2 === 0
          ? "#5a554f"
          : "#504b46"
        : (gx + gy) % 2 === 0
          ? "#2c2927"
          : "#252220";
  } else if (surface === "flagstone") {
    ctx.fillStyle =
      lighting === "daylight"
        ? (gx + gy) % 2 === 0
          ? "#8b8578"
          : "#7f796d"
        : (gx + gy) % 2 === 0
          ? "#3c3b3a"
          : "#363533";
  } else {
    ctx.fillStyle =
      lighting === "daylight"
        ? (gx + gy) % 2 === 0
          ? "#7c7568"
          : "#706a5e"
        : (gx + gy) % 2 === 0
          ? "#302e2d"
          : "#2b2928";
  }
  traceDiamond(ctx, cx, cy, hw, hh);
  ctx.fill();
  ctx.strokeStyle =
    surface === "water" ? "rgba(110, 185, 200, 0.28)" : "rgba(14, 12, 10, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (isDoorway) {
    ctx.fillStyle = "rgba(125, 92, 54, 0.42)";
    traceDiamond(ctx, cx, cy, hw * 0.85, hh * 0.85);
    ctx.fill();
  }
}

function getOrBuildZoneCache(session: GameSessionState): ZoneStaticCache {
  const { grid } = session.combat;
  const w = grid.width;
  const h = grid.height;
  const floorVer = getFloorAssetVersion();

  if (
    zoneCache &&
    zoneCache.zoneId === session.zoneId &&
    zoneCache.zoneLighting === session.zoneLighting &&
    zoneCache.gridWidth === w &&
    zoneCache.gridHeight === h &&
    zoneCache.floorAssetVersion === floorVer &&
    zoneCache.surfacesRef === session.surfaces &&
    zoneCache.propsRef === session.props &&
    zoneCache.exitX === session.exitTile.x &&
    zoneCache.exitY === session.exitTile.y
  ) {
    return zoneCache;
  }

  const total = w * h;
  const pillarMask = new Uint8Array(total);
  const doorwayMask = new Uint8Array(total);
  const wallStyleMask = new Uint8Array(total);
  for (let i = 0; i < session.props.length; i++) {
    const prop = session.props[i];
    const px = prop.position.x;
    const py = prop.position.y;
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    const idx = py * w + px;
    if (prop.type === "pillar") {
      pillarMask[idx] = 1;
    } else if (prop.type === "doorway") {
      doorwayMask[idx] = 1;
    } else if (prop.type === "ruined_wall") {
      wallStyleMask[idx] = 1;
    } else if (prop.type === "timber_wall") {
      wallStyleMask[idx] = 2;
    }
  }

  const wallMask = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (grid.tiles[y][x] === "wall" && pillarMask[idx] === 0) {
        wallMask[idx] = 1;
      }
    }
  }

  const wallSpecs: (readonly WallDrawSpec[] | null)[] = new Array(total).fill(null);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (wallMask[idx] === 0) continue;
      wallSpecs[idx] = selectWallDrawSpecs({
        n: y > 0 && wallMask[(y - 1) * w + x] === 1,
        s: y + 1 < h && wallMask[(y + 1) * w + x] === 1,
        w: x > 0 && wallMask[y * w + (x - 1)] === 1,
        e: x + 1 < w && wallMask[y * w + (x + 1)] === 1,
        seFloor:
          x + 1 < w && y + 1 < h && grid.tiles[y + 1][x + 1] !== "wall",
      });
    }
  }

  const originX = -(h - 1) * HALF_TILE_W - HALF_TILE_W - 8;
  const originY = -HALF_TILE_H - 8;
  const canvasW = Math.max(1, Math.ceil((w + h) * HALF_TILE_W + 16));
  const canvasH = Math.max(1, Math.ceil((w + h) * HALF_TILE_H + 28));

  const floorCanvas =
    zoneCache &&
    zoneCache.floorCanvas.width === canvasW &&
    zoneCache.floorCanvas.height === canvasH
      ? zoneCache.floorCanvas
      : document.createElement("canvas");
  if (floorCanvas.width !== canvasW) floorCanvas.width = canvasW;
  if (floorCanvas.height !== canvasH) floorCanvas.height = canvasH;

  const fctx = floorCanvas.getContext("2d");
  if (fctx) {
    fctx.clearRect(0, 0, canvasW, canvasH);
    fctx.imageSmoothingEnabled = false;
    // Strict painter's order (x + y ascending) so slab bevel lips tuck cleanly
    const maxSum = w + h - 2;
    for (let sum = 0; sum <= maxSum; sum++) {
      const startX = Math.max(0, sum - (h - 1));
      const endX = Math.min(w - 1, sum);
      for (let x = startX; x <= endX; x++) {
        const y = sum - x;
        const idx = y * w + x;
        const rawSurface = session.surfaces[y]?.[x] ?? "cobblestone";
        const floorSurface =
          wallMask[idx] === 1 && rawSurface === "water"
            ? "cobblestone"
            : rawSurface;
        const wp = gridToWorld(x, y);
        drawStaticFloorTile(
          fctx,
          wp.wx - originX,
          wp.wy - originY,
          x,
          y,
          floorSurface,
          doorwayMask[idx] === 1,
          session.zoneLighting
        );
      }
    }
  }

  const ex = session.exitTile.x;
  const ey = session.exitTile.y;
  const exitFlipX = shouldFlipExitArchway({
    n: ey > 0 && wallMask[(ey - 1) * w + ex] === 1,
    s: ey + 1 < h && wallMask[(ey + 1) * w + ex] === 1,
    w: ex > 0 && wallMask[ey * w + (ex - 1)] === 1,
    e: ex + 1 < w && wallMask[ey * w + (ex + 1)] === 1,
  });

  zoneCache = {
    zoneId: session.zoneId,
    zoneLighting: session.zoneLighting,
    gridWidth: w,
    gridHeight: h,
    floorAssetVersion: floorVer,
    surfacesRef: session.surfaces,
    propsRef: session.props,
    exitX: ex,
    exitY: ey,
    originX,
    originY,
    floorCanvas,
    wallMask,
    wallStyleMask,
    pillarMask,
    doorwayMask,
    wallSpecs,
    exitFlipX,
  };
  return zoneCache;
}

function drawWallImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  key: string,
  cx: number,
  cy: number,
  zoom: number,
  flipX: boolean,
  tierOffsetY = 0
): void {
  const s = WALL_IMG_SCALE * zoom;
  const drawW = Math.max(1, Math.ceil(img.width * s));
  const drawH = Math.max(1, Math.ceil(img.height * s));
  const anchorY =
    key === WALL_TILE_KEYS.straight
      ? 56
      : key === WALL_TILE_KEYS.cross
        ? 57
        : 48;
  const drawY = Math.floor(cy - anchorY * s - tierOffsetY);

  if (flipX) {
    ctx.save();
    ctx.translate(Math.floor(cx), drawY);
    ctx.scale(-1, 1);
    ctx.drawImage(img, Math.floor(-drawW / 2), 0, drawW, drawH);
    ctx.restore();
    return;
  }
  ctx.drawImage(img, Math.floor(cx - drawW / 2), drawY, drawW, drawH);
}

function drawWallTiers(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  specs: readonly WallDrawSpec[]
): void {
  const tierOffsetY = Math.round(WALL_TIER_OFFSET_PX * zoom);
  // Tier 0 (base), then Tier 1 stacked seamlessly above to match actor height
  for (let tier = 0; tier < 2; tier++) {
    const dy = tier === 0 ? 0 : tierOffsetY;
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      const img = getAsset(spec.key);
      if (img) {
        drawWallImage(ctx, img, spec.key, cx, cy, zoom, spec.flipX, dy);
      }
    }
  }
}

function drawWallBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  zoom: number,
  isPillar: boolean,
  dimmed: boolean,
  occluded: boolean,
  specs: readonly WallDrawSpec[] | null,
  wallStyle = 0
): void {
  const wallAlpha = occluded ? WALL_OCCLUDED_ALPHA : dimmed ? 0.45 : 1;

  if (!isPillar && (wallStyle === 1 || wallStyle === 2)) {
    const optKey =
      wallStyle === 1
        ? OPTIONAL_PROP_TILE_KEYS.ruined_wall
        : OPTIONAL_PROP_TILE_KEYS.timber_wall;
    const optImg = optKey ? getAsset(optKey) : null;
    if (optImg) {
      const s = TILE_IMG_SCALE * zoom;
      const drawW = Math.max(1, Math.ceil(optImg.width * s));
      const drawH = Math.max(1, Math.ceil(optImg.height * s));
      if (wallAlpha !== 1) ctx.globalAlpha = wallAlpha;
      ctx.drawImage(
        optImg,
        Math.floor(cx - drawW / 2),
        Math.floor(cy - 54 * s),
        drawW,
        drawH
      );
      if (wallAlpha !== 1) ctx.globalAlpha = 1;
      return;
    }

    // Crisp procedural daylight ruined_wall (1) and timber_wall (2)
    const h = (wallStyle === 1 ? WALL_HEIGHT * 1.15 : WALL_HEIGHT * 1.38) * zoom;
    const w = hw;
    const d = hh;
    if (wallAlpha !== 1) ctx.globalAlpha = wallAlpha;

    const leftFill =
      wallStyle === 2
        ? dimmed
          ? "#3b2c20"
          : "#7c5838"
        : dimmed
          ? "#34322e"
          : "#787266";
    const rightFill =
      wallStyle === 2
        ? dimmed
          ? "#2c2017"
          : "#614228"
        : dimmed
          ? "#282623"
          : "#5c574d";
    const topFill =
      wallStyle === 2
        ? dimmed
          ? "#4b3827"
          : "#99704b"
        : dimmed
          ? "#46423c"
          : "#968f80";

    // Left face
    ctx.fillStyle = leftFill;
    ctx.beginPath();
    ctx.moveTo(cx - w, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx, cy + d - h);
    ctx.lineTo(cx - w, cy - h);
    ctx.closePath();
    ctx.fill();

    // Right face
    ctx.fillStyle = rightFill;
    ctx.beginPath();
    ctx.moveTo(cx, cy + d);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx + w, cy - h);
    ctx.lineTo(cx, cy + d - h);
    ctx.closePath();
    ctx.fill();

    // Top face
    ctx.fillStyle = topFill;
    traceDiamond(ctx, cx, cy - h, w, d);
    ctx.fill();

    if (wallStyle === 2) {
      // Timber beams, dark cross-brace accents & subtle warm roof-eave cap highlight
      ctx.strokeStyle = dimmed ? "#1f150d" : "#3a2515";
      ctx.lineWidth = Math.max(1.2, 2.2 * zoom);
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.5, cy + d * 0.5);
      ctx.lineTo(cx - w * 0.5, cy + d * 0.5 - h);
      ctx.moveTo(cx + w * 0.5, cy + d * 0.5);
      ctx.lineTo(cx + w * 0.5, cy + d * 0.5 - h);
      ctx.moveTo(cx - w, cy - h * 0.45);
      ctx.lineTo(cx, cy + d - h * 0.45);
      ctx.lineTo(cx + w, cy - h * 0.45);
      ctx.stroke();

      // Shingled timber eave cap along wall top
      ctx.fillStyle = dimmed ? "#553b27" : "#ad7446";
      traceDiamond(ctx, cx, cy - h - 2 * zoom, w * 0.88, d * 0.88);
      ctx.fill();
      ctx.strokeStyle = dimmed ? "#2d1d12" : "#5e381d";
      ctx.lineWidth = Math.max(1, 1.3 * zoom);
      ctx.stroke();
    } else {
      // Ruined masonry course lines & moss highlight
      ctx.strokeStyle = dimmed ? "#1d1b18" : "#403c35";
      ctx.lineWidth = Math.max(1, 1.4 * zoom);
      ctx.beginPath();
      ctx.moveTo(cx - w, cy - h * 0.35);
      ctx.lineTo(cx, cy + d - h * 0.35);
      ctx.lineTo(cx + w, cy - h * 0.35);
      ctx.moveTo(cx - w, cy - h * 0.7);
      ctx.lineTo(cx, cy + d - h * 0.7);
      ctx.lineTo(cx + w, cy - h * 0.7);
      ctx.stroke();
      if (!dimmed) {
        ctx.fillStyle = "rgba(104, 128, 72, 0.42)";
        traceDiamond(ctx, cx - w * 0.15, cy - h, w * 0.45, d * 0.45);
        ctx.fill();
      }
    }

    if (wallAlpha !== 1) ctx.globalAlpha = 1;
    return;
  }

  if (isPillar) {
    const pillarImg = getAsset(getPropAssetKey("pillar"));
    if (pillarImg) {
      const s = TILE_IMG_SCALE * zoom;
      const drawW = Math.max(1, Math.ceil(pillarImg.width * s));
      const drawH = Math.max(1, Math.ceil(pillarImg.height * s));
      if (wallAlpha !== 1) ctx.globalAlpha = wallAlpha;
      ctx.drawImage(
        pillarImg,
        Math.floor(cx - drawW / 2),
        Math.floor(cy - 54 * s),
        drawW,
        drawH
      );
      if (wallAlpha !== 1) ctx.globalAlpha = 1;
      return;
    }
  } else if (specs && specs.length > 0) {
    const firstImg = getAsset(specs[0].key);
    if (firstImg) {
      if (occluded) {
        // Composite both tiers opaque first so the 0.35 cutaway has no double-blended seam
        const scratchW = Math.max(64, Math.ceil(116 * zoom));
        const scratchH = Math.max(96, Math.ceil(140 * zoom));
        if (!wallScratchCanvas) {
          wallScratchCanvas = document.createElement("canvas");
        }
        if (wallScratchCanvas.width < scratchW) {
          wallScratchCanvas.width = scratchW;
        }
        if (wallScratchCanvas.height < scratchH) {
          wallScratchCanvas.height = scratchH;
        }
        const sctx = wallScratchCanvas.getContext("2d");
        if (sctx) {
          const anchorX = Math.floor(scratchW / 2);
          const anchorY = Math.floor(scratchH - 28 * zoom);
          sctx.clearRect(0, 0, scratchW, scratchH);
          sctx.imageSmoothingEnabled = false;
          drawWallTiers(sctx, anchorX, anchorY, zoom, specs);
          ctx.globalAlpha = WALL_OCCLUDED_ALPHA;
          ctx.drawImage(
            wallScratchCanvas,
            0,
            0,
            scratchW,
            scratchH,
            Math.floor(cx - anchorX),
            Math.floor(cy - anchorY),
            scratchW,
            scratchH
          );
          ctx.globalAlpha = 1;
          return;
        }
      }
      if (wallAlpha !== 1) ctx.globalAlpha = wallAlpha;
      drawWallTiers(ctx, cx, cy, zoom, specs);
      if (wallAlpha !== 1) ctx.globalAlpha = 1;
      return;
    }
  }

  // Minimal block fallback while wall/pillar PNGs are loading
  const h = (isPillar ? WALL_HEIGHT * 1.12 : WALL_HEIGHT * 1.6) * zoom;
  const s = isPillar ? 0.66 : 1.0;
  const w = hw * s;
  const d = hh * s;

  if (wallAlpha !== 1) ctx.globalAlpha = wallAlpha;

  ctx.fillStyle = dimmed ? "#1a1c22" : isPillar ? "#3c3b3d" : "#2f323b";
  ctx.beginPath();
  ctx.moveTo(cx - w, cy);
  ctx.lineTo(cx, cy + d);
  ctx.lineTo(cx, cy + d - h);
  ctx.lineTo(cx - w, cy - h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = dimmed ? "#14161b" : isPillar ? "#2e2e30" : "#23262e";
  ctx.beginPath();
  ctx.moveTo(cx, cy + d);
  ctx.lineTo(cx + w, cy);
  ctx.lineTo(cx + w, cy - h);
  ctx.lineTo(cx, cy + d - h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = dimmed ? "#262830" : isPillar ? "#5c5955" : "#4b505d";
  traceDiamond(ctx, cx, cy - h, w, d);
  ctx.fill();

  if (wallAlpha !== 1) ctx.globalAlpha = 1;
}

function drawBrazier(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  visible: boolean,
  phase: number
): void {
  const img = getAsset(getPropAssetKey("brazier"));
  if (img) {
    if (visible) {
      const flick = 0.78 + Math.sin(time * 8 + phase) * 0.22;
      const glowSize = Math.floor(104 * zoom);
      const half = Math.floor(glowSize / 2);
      ctx.globalAlpha = flick;
      ctx.drawImage(
        getBrazierGlowCanvas(),
        Math.floor(cx - half),
        Math.floor(cy - 36 * zoom - half),
        glowSize,
        glowSize
      );
      ctx.globalAlpha = 1;
    }
    const s = TILE_IMG_SCALE * zoom;
    const drawW = Math.max(1, Math.ceil(img.width * s));
    const drawH = Math.max(1, Math.ceil(img.height * s));
    if (!visible) ctx.globalAlpha = 0.45;
    ctx.drawImage(
      img,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - 54 * s),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  // Minimal fallback while brazier PNG is loading
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (visible) {
    ctx.drawImage(getBrazierGlowCanvas(), -44, -60, 88, 88);
  }
  ctx.fillStyle = "#2b2f38";
  ctx.fillRect(-5, -14, 10, 14);
  if (visible) {
    const flick = Math.sin(time * 8 + phase) * 1.4;
    ctx.fillStyle = "#ff8c2b";
    ctx.beginPath();
    ctx.arc(0, -18 + flick, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVialPedestal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  drained: boolean,
  visible: boolean
): void {
  const img = getAsset(getPropAssetKey("vial_pedestal", drained));
  if (img) {
    if (!drained && visible) {
      const pulse = 0.68 + Math.sin(time * 4.2) * 0.25;
      const glowSize = Math.floor(92 * zoom);
      const half = Math.floor(glowSize / 2);
      ctx.globalAlpha = pulse;
      ctx.drawImage(
        getVialGlowCanvas(),
        Math.floor(cx - half),
        Math.floor(cy - 34 * zoom - half),
        glowSize,
        glowSize
      );
      ctx.globalAlpha = 1;
    }
    const s = TILE_IMG_SCALE * zoom;
    const drawW = Math.max(1, Math.ceil(img.width * s));
    const drawH = Math.max(1, Math.ceil(img.height * s));
    const anchorY = drained ? 30 : 47;
    if (!visible) ctx.globalAlpha = 0.45;
    ctx.drawImage(
      img,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - anchorY * s),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  // Minimal fallback while pedestal PNG is loading
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!drained && visible) {
    ctx.drawImage(getVialGlowCanvas(), -38, -68, 76, 76);
  }
  ctx.fillStyle = "#4d4c52";
  ctx.fillRect(-10, -18, 20, 18);
  ctx.fillStyle = drained ? "#2e2e36" : "#8b46d9";
  ctx.fillRect(-5, -34, 10, 15);
  ctx.restore();
}

function drawExitArch(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  flipX: boolean,
  label = "GATE",
  useTownGate = false
): void {
  const townGateImg = useTownGate ? getAsset(TOWN_PROP_KEYS.town_gate) : null;
  if (townGateImg) {
    const pulse = 0.55 + Math.sin(time * 3.0) * 0.22;
    const glowSize = Math.floor(96 * zoom);
    const half = Math.floor(glowSize / 2);
    ctx.globalAlpha = pulse;
    ctx.drawImage(
      getExitGlowCanvas(),
      Math.floor(cx - half),
      Math.floor(cy - 28 * zoom - half),
      glowSize,
      glowSize
    );
    ctx.globalAlpha = 1;

    // 96x96 town_gate PNG calibrated to ~82px tall (matches prop_exit_archway proportions)
    const drawH = Math.max(1, Math.round(82 * zoom));
    const drawW = Math.max(1, Math.round((townGateImg.width * drawH) / townGateImg.height));
    const drawY = Math.floor(cy - drawH + 13 * zoom);
    if (flipX) {
      ctx.save();
      ctx.translate(Math.floor(cx), drawY);
      ctx.scale(-1, 1);
      ctx.drawImage(townGateImg, Math.floor(-drawW / 2), 0, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(townGateImg, Math.floor(cx - drawW / 2), drawY, drawW, drawH);
    }

    ctx.fillStyle = "#f2ffe8";
    ctx.font = "bold 9px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(label.toUpperCase(), Math.floor(cx), Math.floor(drawY - 4 * zoom));
    return;
  }

  const img = getAsset(getPropAssetKey("exit_archway"));
  if (img) {
    const pulse = 0.65 + Math.sin(time * 3.0) * 0.28;
    const glowSize = Math.floor(96 * zoom);
    const half = Math.floor(glowSize / 2);
    ctx.globalAlpha = pulse;
    ctx.drawImage(
      getExitGlowCanvas(),
      Math.floor(cx - half),
      Math.floor(cy - 28 * zoom - half),
      glowSize,
      glowSize
    );
    ctx.globalAlpha = 1;

    const s = 1.2 * zoom;
    const drawW = Math.max(1, Math.ceil(img.width * s));
    const drawH = Math.max(1, Math.ceil(img.height * s));
    const drawY = Math.floor(cy - 52 * s);
    if (flipX) {
      ctx.save();
      ctx.translate(Math.floor(cx), drawY);
      ctx.scale(-1, 1);
      ctx.drawImage(img, Math.floor(-drawW / 2), 0, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(img, Math.floor(cx - drawW / 2), drawY, drawW, drawH);
    }

    ctx.fillStyle = "#d9ffe3";
    ctx.font = "bold 9px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(label.toUpperCase(), Math.floor(cx), Math.floor(cy - 58 * s));
    return;
  }

  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);

  const pulse = 0.72 + Math.sin(time * 3.0) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.drawImage(getExitGlowCanvas(), -46, -68, 92, 92);
  ctx.globalAlpha = 1;

  ctx.strokeStyle = "#8ce8a5";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -20, 16, Math.PI, Math.PI * 2);
  ctx.lineTo(16, 2);
  ctx.moveTo(-16, -20);
  ctx.lineTo(-16, 2);
  ctx.stroke();

  ctx.fillStyle = "#d9ffe3";
  ctx.font = "bold 9px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(label.toUpperCase(), 0, -42);
  ctx.restore();
}

function drawLootChest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  opened: boolean,
  visible: boolean,
  isOwned = false
): void {
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;

  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(0, 3, 18, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft gold shimmer (or subtle crimson ownership ring for owned chests)
  if (!opened && visible) {
    const pulse = 0.22 + Math.sin(time * 4.2) * 0.12;
    ctx.fillStyle = isOwned
      ? `rgba(232, 92, 74, ${pulse + 0.08})`
      : `rgba(244, 198, 92, ${pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, -10, 22, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chest body (wood + iron banding)
  const wood = opened ? "#4a3322" : "#6b472b";
  const woodDark = opened ? "#362417" : "#4d321e";
  const trim = opened ? "#6e655a" : "#d9b055";

  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.moveTo(-14, -1);
  ctx.lineTo(0, 6);
  ctx.lineTo(0, -11);
  ctx.lineTo(-14, -18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = woodDark;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(14, -1);
  ctx.lineTo(14, -18);
  ctx.lineTo(0, -11);
  ctx.closePath();
  ctx.fill();

  if (opened) {
    // Dark hollow interior + propped lid
    ctx.fillStyle = "#1a1310";
    ctx.beginPath();
    ctx.moveTo(0, -25);
    ctx.lineTo(14, -18);
    ctx.lineTo(0, -11);
    ctx.lineTo(-14, -18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = woodDark;
    ctx.beginPath();
    ctx.moveTo(-14, -18);
    ctx.lineTo(0, -25);
    ctx.lineTo(0, -34);
    ctx.lineTo(-14, -27);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else {
    // Closed arched lid
    ctx.fillStyle = "#7d5533";
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(14, -19);
    ctx.lineTo(0, -12);
    ctx.lineTo(-14, -19);
    ctx.closePath();
    ctx.fill();

    // Brass clasp & trim straps
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, -18);
    ctx.lineTo(0, -11);
    ctx.lineTo(14, -18);
    ctx.stroke();

    ctx.fillStyle = isOwned ? "#f06e58" : "#f2cf74";
    ctx.fillRect(4, -13, 5, 5);
  }

  ctx.restore();
}

function drawAshTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  phase: number,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.ash_tree);
  if (propImg) {
    // 96x96 ash_tree PNG calibrated to ~86px tall, bottom-center anchored on tile diamond
    const drawH = Math.max(1, Math.round(86 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    if (!visible) ctx.globalAlpha = 0.5;
    ctx.drawImage(
      propImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - drawH + 14 * zoom),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  const sway = visible ? Math.sin(time * 1.7 + phase) * 1.6 : 0;
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;

  // Ground shadow
  ctx.fillStyle = "rgba(12, 16, 10, 0.38)";
  ctx.beginPath();
  ctx.ellipse(2, 4, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gnarled bark trunk
  ctx.fillStyle = "#4d3a2b";
  ctx.beginPath();
  ctx.moveTo(-6, 3);
  ctx.lineTo(-4, -28);
  ctx.lineTo(4, -28);
  ctx.lineTo(7, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#2b1f16";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Layered sunlit ashen-olive & russet canopy clusters
  ctx.fillStyle = "#3f5334";
  ctx.beginPath();
  ctx.ellipse(-9 + sway * 0.6, -34, 15, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(10 + sway * 0.6, -33, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#5b7346";
  ctx.beginPath();
  ctx.ellipse(sway, -44, 19, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#8a9a62";
  ctx.beginPath();
  ctx.ellipse(-3 + sway * 1.1, -48, 12, 7, -0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawBoulder(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.boulder);
  if (propImg) {
    // 96x96 boulder PNG calibrated to ~58px tall, bottom-center anchored on tile diamond
    const drawH = Math.max(1, Math.round(58 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    if (!visible) ctx.globalAlpha = 0.5;
    ctx.drawImage(
      propImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - drawH + 11 * zoom),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;

  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.ellipse(0, 4, 20, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main faceted granite boulder
  ctx.fillStyle = "#6f6c64";
  ctx.beginPath();
  ctx.moveTo(-17, 1);
  ctx.lineTo(-14, -14);
  ctx.lineTo(-2, -22);
  ctx.lineTo(13, -15);
  ctx.lineTo(18, 0);
  ctx.lineTo(4, 6);
  ctx.closePath();
  ctx.fill();

  // Shaded right facet
  ctx.fillStyle = "#52504a";
  ctx.beginPath();
  ctx.moveTo(-2, -22);
  ctx.lineTo(13, -15);
  ctx.lineTo(18, 0);
  ctx.lineTo(4, 6);
  ctx.lineTo(1, -9);
  ctx.closePath();
  ctx.fill();

  // Sunlit top bevel
  ctx.fillStyle = "#979286";
  ctx.beginPath();
  ctx.moveTo(-14, -14);
  ctx.lineTo(-2, -22);
  ctx.lineTo(10, -15);
  ctx.lineTo(-1, -10);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#312f2b";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

function drawMarketStall(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.market_stall);
  if (propImg) {
    // 96x96 market_stall PNG calibrated to ~78px tall, bottom-center anchored on tile diamond
    const drawH = Math.max(1, Math.round(78 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    if (!visible) ctx.globalAlpha = 0.5;
    ctx.drawImage(
      propImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - drawH + 12 * zoom),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;

  // Shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.ellipse(0, 5, 25, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wooden counter base
  ctx.fillStyle = "#7a5332";
  ctx.beginPath();
  ctx.moveTo(-18, -1);
  ctx.lineTo(0, 8);
  ctx.lineTo(0, -6);
  ctx.lineTo(-18, -15);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#5c3d22";
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(18, -1);
  ctx.lineTo(18, -15);
  ctx.lineTo(0, -6);
  ctx.closePath();
  ctx.fill();

  // Goods crates/jars on counter
  ctx.fillStyle = "#d9a95c";
  ctx.fillRect(-10, -14, 7, 6);
  ctx.fillStyle = "#8aa5ad";
  ctx.fillRect(3, -13, 6, 5);

  // Corner timber posts
  ctx.strokeStyle = "#462e19";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-17, -14);
  ctx.lineTo(-17, -36);
  ctx.moveTo(17, -14);
  ctx.lineTo(17, -36);
  ctx.moveTo(0, -5);
  ctx.lineTo(0, -28);
  ctx.stroke();

  // Striped burgundy & cream awning canopy
  ctx.fillStyle = "#8c2f27";
  ctx.beginPath();
  ctx.moveTo(0, -47);
  ctx.lineTo(22, -36);
  ctx.lineTo(0, -25);
  ctx.lineTo(-22, -36);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#e8dcc2";
  ctx.beginPath();
  ctx.moveTo(-7, -43.5);
  ctx.lineTo(15, -32.5);
  ctx.lineTo(8, -29);
  ctx.lineTo(-14, -40);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#4a1b16";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -47);
  ctx.lineTo(22, -36);
  ctx.lineTo(0, -25);
  ctx.lineTo(-22, -36);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

function drawBonfire(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  phase: number,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.bonfire);
  if (propImg) {
    if (visible) {
      const flick = 0.78 + Math.sin(time * 7.5 + phase) * 0.2;
      const glowSize = Math.floor(118 * zoom);
      const half = Math.floor(glowSize / 2);
      ctx.globalAlpha = flick;
      ctx.drawImage(
        getBrazierGlowCanvas(),
        Math.floor(cx - half),
        Math.floor(cy - 26 * zoom - half),
        glowSize,
        glowSize
      );
      ctx.globalAlpha = 1;
    }
    const drawH = Math.max(1, Math.round(66 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    if (!visible) ctx.globalAlpha = 0.5;
    ctx.drawImage(
      propImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - drawH + 12 * zoom),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  // Procedural campfire fallback while bonfire PNG is loading
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;
  if (visible) {
    ctx.drawImage(getBrazierGlowCanvas(), -52, -62, 104, 104);
  }
  ctx.fillStyle = "#5c5750";
  ctx.beginPath();
  ctx.ellipse(0, 2, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#4d321c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-10, 4);
  ctx.lineTo(10, -4);
  ctx.moveTo(-10, -4);
  ctx.lineTo(10, 4);
  ctx.stroke();
  if (visible) {
    const flick = Math.sin(time * 8 + phase) * 2;
    ctx.fillStyle = "#ff8c2b";
    ctx.beginPath();
    ctx.arc(0, -10 + flick, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe082";
    ctx.beginPath();
    ctx.arc(0, -12 + flick, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSupplyCrates(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.supply_crates);
  if (propImg) {
    const drawH = Math.max(1, Math.round(58 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    if (!visible) ctx.globalAlpha = 0.5;
    ctx.drawImage(
      propImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - drawH + 11 * zoom),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  // Procedural stacked wooden crate & barrel fallback
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;
  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.ellipse(0, 4, 20, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7a5332";
  ctx.fillRect(-14, -20, 18, 18);
  ctx.strokeStyle = "#3f2814";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-14, -20, 18, 18);
  ctx.fillStyle = "#664326";
  ctx.beginPath();
  ctx.ellipse(9, -9, 7, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawTownGateProp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  flipX: boolean,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.town_gate);
  if (propImg) {
    const drawH = Math.max(1, Math.round(82 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    const drawY = Math.floor(cy - drawH + 13 * zoom);
    if (!visible) ctx.globalAlpha = 0.5;
    if (flipX) {
      ctx.save();
      ctx.translate(Math.floor(cx), drawY);
      ctx.scale(-1, 1);
      ctx.drawImage(propImg, Math.floor(-drawW / 2), 0, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(propImg, Math.floor(cx - drawW / 2), drawY, drawW, drawH);
    }
    if (!visible) ctx.globalAlpha = 1;
    return;
  }
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;
  ctx.strokeStyle = "#787266";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -24, 16, Math.PI, Math.PI * 2);
  ctx.lineTo(16, 2);
  ctx.moveTo(-16, -24);
  ctx.lineTo(-16, 2);
  ctx.stroke();
  ctx.restore();
}

function drawDetectedTrap(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  zoom: number,
  time: number,
  trap: ZoneTrap,
  visible: boolean
): void {
  ctx.save();
  if (!visible) ctx.globalAlpha = 0.5;

  if (!trap.armed) {
    // Disarmed / sprung floor plate
    traceDiamond(ctx, cx, cy, hw * 0.52, hh * 0.52);
    ctx.fillStyle = "rgba(56, 52, 50, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "rgba(130, 122, 114, 0.55)";
    ctx.lineWidth = Math.max(1, 1.3 * zoom);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const palette =
    trap.effect === "poison"
      ? { glow: "rgba(116, 232, 90, ", stroke: "#8ef274", core: "#d2ffba" }
      : trap.effect === "snare"
        ? { glow: "rgba(240, 193, 90, ", stroke: "#f5c85c", core: "#fff0b8" }
        : trap.effect === "blast"
          ? { glow: "rgba(196, 118, 255, ", stroke: "#d99cff", core: "#f3dcff" }
          : { glow: "rgba(255, 112, 48, ", stroke: "#ff8c42", core: "#ffe2a8" };

  const pulse = 0.24 + Math.sin(time * 5.2 + trap.x * 1.3 + trap.y) * 0.12;
  traceDiamond(ctx, cx, cy, hw * 0.78, hh * 0.78);
  ctx.fillStyle = `${palette.glow}${pulse})`;
  ctx.fill();
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
  ctx.stroke();

  // Inner iron pressure plate / rune seal
  traceDiamond(ctx, cx, cy, hw * 0.44, hh * 0.44);
  ctx.fillStyle = "rgba(28, 22, 22, 0.85)";
  ctx.fill();
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = Math.max(1, 1.4 * zoom);
  ctx.stroke();

  // Hazard cross prongs
  const pr = 6.5 * zoom;
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = Math.max(1.2, 1.6 * zoom);
  ctx.beginPath();
  ctx.moveTo(cx - pr, cy - pr * 0.5);
  ctx.lineTo(cx + pr, cy + pr * 0.5);
  ctx.moveTo(cx + pr, cy - pr * 0.5);
  ctx.lineTo(cx - pr, cy + pr * 0.5);
  ctx.stroke();

  ctx.restore();
}

function drawDoor(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  zoom: number,
  time: number,
  door: ZoneDoor,
  visible: boolean,
  spanAlongY: boolean
): void {
  ctx.save();
  if (!visible) ctx.globalAlpha = 0.5;

  // Compute isometric span endpoints matching neighboring walls
  const dx = spanAlongY ? -hw * 0.58 : hw * 0.58;
  const dy = hh * 0.58;
  const ax = cx - dx;
  const ay = cy - dy;
  const bx = cx + dx;
  const by = cy + dy;

  // Stone threshold sill
  ctx.strokeStyle = "rgba(18, 16, 15, 0.75)";
  ctx.lineWidth = Math.max(3, 5 * zoom);
  ctx.beginPath();
  ctx.moveTo(ax, ay + 2 * zoom);
  ctx.lineTo(bx, by + 2 * zoom);
  ctx.stroke();

  const postH = (door.isOpen ? 26 : 44) * zoom;
  const postW = Math.max(3, 5.5 * zoom);

  // Back post
  ctx.fillStyle = "#4c505c";
  ctx.fillRect(ax - postW / 2, ay - postH, postW, postH);
  ctx.strokeStyle = "#1c1f26";
  ctx.lineWidth = Math.max(1, 1.2 * zoom);
  ctx.strokeRect(ax - postW / 2, ay - postH, postW, postH);

  if (!door.isOpen) {
    const isPortcullis = Boolean(door.linkedLeverId);
    if (isPortcullis) {
      // Iron portcullis bars + crossbeams
      ctx.fillStyle = "rgba(18, 22, 28, 0.58)";
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx, by - postH + 4 * zoom);
      ctx.lineTo(ax, ay - postH + 4 * zoom);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#8a94a6";
      ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
      const bars = 4;
      for (let i = 1; i <= bars; i++) {
        const t = i / (bars + 1);
        const px = ax + (bx - ax) * t;
        const py = ay + (by - ay) * t;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py - postH + 5 * zoom);
        ctx.stroke();
      }
      // Horizontal iron crossbars
      for (const hFrac of [0.32, 0.68]) {
        const yOff = postH * hFrac;
        ctx.beginPath();
        ctx.moveTo(ax, ay - yOff);
        ctx.lineTo(bx, by - yOff);
        ctx.stroke();
      }
    } else {
      // Heavy iron-banded oak door slab
      ctx.fillStyle = door.locked ? "#5c3b24" : "#6c482d";
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx, by - postH + 4 * zoom);
      ctx.lineTo(ax, ay - postH + 4 * zoom);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#26180f";
      ctx.lineWidth = Math.max(1.2, 1.6 * zoom);
      ctx.stroke();

      // Iron reinforcement bands
      ctx.strokeStyle = "#7a8290";
      ctx.lineWidth = Math.max(1.5, 2.4 * zoom);
      for (const hFrac of [0.25, 0.72]) {
        const yOff = postH * hFrac;
        ctx.beginPath();
        ctx.moveTo(ax, ay - yOff);
        ctx.lineTo(bx, by - yOff);
        ctx.stroke();
      }
    }

    // Top stone/iron lintel
    ctx.strokeStyle = "#6c7282";
    ctx.lineWidth = Math.max(3, 5 * zoom);
    ctx.beginPath();
    ctx.moveTo(ax - 2 * zoom, ay - postH);
    ctx.lineTo(bx + 2 * zoom, by - postH);
    ctx.stroke();

    // Lock / lever seal emblem at center
    const midX = (ax + bx) / 2;
    const midY = (ay + by) / 2 - postH * 0.48;
    if (door.locked) {
      const pulse = 0.72 + Math.sin(time * 4.5) * 0.25;
      const isLeverSeal = Boolean(door.linkedLeverId && door.lockDifficulty <= 0);
      ctx.fillStyle = isLeverSeal
        ? `rgba(98, 230, 222, ${pulse})`
        : `rgba(245, 200, 92, ${pulse})`;
      ctx.strokeStyle = "#161412";
      ctx.lineWidth = Math.max(1, 1.4 * zoom);
      ctx.beginPath();
      ctx.arc(midX, midY, 5.2 * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = "#c9a56b";
      ctx.beginPath();
      ctx.arc(midX, midY, 3.2 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Open doorway threshold markers
    ctx.strokeStyle = "rgba(176, 152, 114, 0.65)";
    ctx.lineWidth = Math.max(1.4, 2 * zoom);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  // Front post
  ctx.fillStyle = "#5c6170";
  ctx.fillRect(bx - postW / 2, by - postH, postW, postH);
  ctx.strokeStyle = "#1c1f26";
  ctx.lineWidth = Math.max(1, 1.2 * zoom);
  ctx.strokeRect(bx - postW / 2, by - postH, postW, postH);

  ctx.restore();
}

function drawLever(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  lever: ZoneLever,
  visible: boolean
): void {
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;

  // Ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  ctx.beginPath();
  ctx.ellipse(0, 3, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle interactive halo when visible
  if (visible) {
    const pulse = 0.22 + Math.sin(time * 4.4) * 0.1;
    ctx.fillStyle = lever.pulled
      ? `rgba(108, 230, 184, ${pulse})`
      : `rgba(98, 212, 255, ${pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, -10, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stone/iron pedestal base
  ctx.fillStyle = "#484d59";
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(0, 5);
  ctx.lineTo(10, 0);
  ctx.lineTo(10, -8);
  ctx.lineTo(0, -3);
  ctx.lineTo(-10, -8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#626878";
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(10, -8);
  ctx.lineTo(0, -3);
  ctx.lineTo(-10, -8);
  ctx.closePath();
  ctx.fill();

  // Lever shaft angled left (unpulled) or right (pulled)
  const tipX = lever.pulled ? 11 : -11;
  const tipY = -27;
  ctx.strokeStyle = "#b8c2d1";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Glowing pommel knob
  ctx.fillStyle = lever.pulled ? "#6ce6b8" : "#f5c258";
  ctx.strokeStyle = "#1d1a16";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawForge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number,
  _forge: ZoneForge,
  visible: boolean
): void {
  const propImg = getAsset(TOWN_PROP_KEYS.forge);
  if (propImg) {
    if (visible) {
      const flick = 0.72 + Math.sin(time * 6.5) * 0.2;
      const glowSize = Math.floor(104 * zoom);
      const half = Math.floor(glowSize / 2);
      ctx.globalAlpha = flick;
      ctx.drawImage(
        getBrazierGlowCanvas(),
        Math.floor(cx - half),
        Math.floor(cy - 32 * zoom - half),
        glowSize,
        glowSize
      );
      ctx.globalAlpha = 1;
    }
    // 96x96 forge PNG calibrated to ~70px tall, bottom-center anchored on tile diamond
    const drawH = Math.max(1, Math.round(70 * zoom));
    const drawW = Math.max(1, Math.round((propImg.width * drawH) / propImg.height));
    if (!visible) ctx.globalAlpha = 0.5;
    ctx.drawImage(
      propImg,
      Math.floor(cx - drawW / 2),
      Math.floor(cy - drawH + 11 * zoom),
      drawW,
      drawH
    );
    if (!visible) ctx.globalAlpha = 1;
    return;
  }

  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(zoom, zoom);
  if (!visible) ctx.globalAlpha = 0.5;

  // Ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.48)";
  ctx.beginPath();
  ctx.ellipse(0, 4, 21, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm forge hearth glow
  if (visible) {
    const flick = 0.72 + Math.sin(time * 6.5) * 0.2;
    ctx.globalAlpha = flick;
    ctx.drawImage(getBrazierGlowCanvas(), -48, -56, 96, 96);
    ctx.globalAlpha = 1;
  }

  // Stone hearth block
  ctx.fillStyle = "#3f3b3c";
  ctx.beginPath();
  ctx.moveTo(-17, -1);
  ctx.lineTo(0, 7);
  ctx.lineTo(0, -10);
  ctx.lineTo(-17, -18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#2d2a2d";
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.lineTo(17, -1);
  ctx.lineTo(17, -18);
  ctx.lineTo(0, -10);
  ctx.closePath();
  ctx.fill();

  // Top hearth lip
  ctx.fillStyle = "#565154";
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(17, -18);
  ctx.lineTo(0, -10);
  ctx.lineTo(-17, -18);
  ctx.closePath();
  ctx.fill();

  // Glowing ember coal bed
  const emberPulse = 0.8 + Math.sin(time * 7.8) * 0.2;
  ctx.fillStyle = `rgba(255, 118, 36, ${emberPulse})`;
  ctx.beginPath();
  ctx.moveTo(0, -23);
  ctx.lineTo(11, -18);
  ctx.lineTo(0, -13);
  ctx.lineTo(-11, -18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffe388";
  ctx.beginPath();
  ctx.ellipse(0, -18, 5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Heavy dark-iron anvil perched atop the hearth
  ctx.fillStyle = "#48515e";
  ctx.strokeStyle = "#181c22";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-13, -24);
  ctx.lineTo(9, -24);
  ctx.lineTo(14, -27);
  ctx.lineTo(9, -30);
  ctx.lineTo(-11, -30);
  ctx.lineTo(-15, -27);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Anvil waist & highlight edge
  ctx.fillStyle = "#313844";
  ctx.fillRect(-5, -24, 10, 6);
  ctx.strokeStyle = "#a9b7ca";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-11, -29);
  ctx.lineTo(9, -29);
  ctx.stroke();

  ctx.restore();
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
}

interface DrawableEntry {
  kind: DrawableKind;
  sortKey: number;
  sx: number;
  sy: number;
  gx: number;
  gy: number;
  vis: number;
  flag: number; // isPillar / drained / isSelected / doorSpanAlongY / exitFlipX
  extra: number; // phase / bitmask (1=attackable, 2=healable, 4=inAoe, 8=acting) / wallStyle / isOwned
  specs: readonly WallDrawSpec[] | null;
  unit: Combatant | null;
  npc: ZoneNpc | null;
  deathFade: DeathFadeEffect | null;
  door: ZoneDoor | null;
  lever: ZoneLever | null;
  forge: ZoneForge | null;
  exit: ZoneExit | null;
}

const drawablePool: DrawableEntry[] = [];
let drawableCount = 0;

function pushDrawable(
  kind: DrawableKind,
  sortKey: number,
  sx: number,
  sy: number,
  vis: number,
  flag: number,
  extra: number,
  specs: readonly WallDrawSpec[] | null,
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
  let entry = drawablePool[drawableCount];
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
      unit,
      npc,
      deathFade,
      door,
      lever,
      forge,
      exit,
    };
    drawablePool.push(entry);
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
    entry.unit = unit;
    entry.npc = npc;
    entry.deathFade = deathFade;
    entry.door = door;
    entry.lever = lever;
    entry.forge = forge;
    entry.exit = exit;
  }
  drawableCount++;
}

function insertionSortDrawables(count: number): void {
  for (let i = 1; i < count; i++) {
    const current = drawablePool[i];
    const key = current.sortKey;
    let j = i - 1;
    while (j >= 0 && drawablePool[j].sortKey > key) {
      drawablePool[j + 1] = drawablePool[j];
      j--;
    }
    drawablePool[j + 1] = current;
  }
}

export const MAX_CANVAS_BACKING_DIM = 8192;

export function renderIsometricCanvas(
  canvas: HTMLCanvasElement,
  session: GameSessionState,
  options: IsoRenderOptions
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const vw = Math.max(
    1,
    Math.round(options.viewportWidth ?? (window.innerWidth || 1280))
  );
  const vh = Math.max(
    1,
    Math.round(options.viewportHeight ?? (window.innerHeight || 720))
  );
  const rawDpr =
    Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;
  const maxDprByBounds = Math.min(
    MAX_CANVAS_BACKING_DIM / vw,
    MAX_CANVAS_BACKING_DIM / vh
  );
  const dpr = Math.max(0.5, Math.min(rawDpr, 2, maxDprByBounds));

  const targetWidth = Math.max(
    1,
    Math.min(MAX_CANVAS_BACKING_DIM, Math.round(vw * dpr))
  );
  const targetHeight = Math.max(
    1,
    Math.min(MAX_CANVAS_BACKING_DIM, Math.round(vh * dpr))
  );

  if (canvas.width !== targetWidth) {
    canvas.width = targetWidth;
  }
  if (canvas.height !== targetHeight) {
    canvas.height = targetHeight;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const lighting = session.zoneLighting ?? "dungeon";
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
  const camera =
    shake && (shake.offsetX !== 0 || shake.offsetY !== 0)
      ? applyCameraShakeOffset(baseCamera, shake.offsetX, shake.offsetY)
      : baseCamera;
  drawZoneBackdrop(ctx, vw, vh, lighting, palette, camera);
  const zoom = camera.zoom;
  const hw = HALF_TILE_W * zoom;
  const hh = HALF_TILE_H * zoom;

  const cache = getOrBuildZoneCache(session);

  // Viewport frustum in world coordinates
  const visTL = screenToWorld(0, 0, camera, vw, vh);
  const visBR = screenToWorld(vw, vh, camera, vw, vh);
  const visMinWx = visTL.wx;
  const visMaxWx = visBR.wx;
  const visMinWy = visTL.wy;
  const visMaxWy = visBR.wy;

  // Blit only the visible viewport slice of the pre-baked static floor canvas
  const fc = cache.floorCanvas;
  const srcX = Math.max(0, Math.floor(visMinWx - cache.originX - HALF_TILE_W));
  const srcY = Math.max(0, Math.floor(visMinWy - cache.originY - HALF_TILE_H));
  const srcR = Math.min(
    fc.width,
    Math.ceil(visMaxWx - cache.originX + HALF_TILE_W)
  );
  const srcB = Math.min(
    fc.height,
    Math.ceil(visMaxWy - cache.originY + HALF_TILE_H)
  );
  if (srcR > srcX && srcB > srcY) {
    const srcW = srcR - srcX;
    const srcH = srcB - srcY;
    const dstX = Math.floor((srcX + cache.originX - camera.x) * zoom + vw / 2);
    const dstY = Math.floor((srcY + cache.originY - camera.y) * zoom + vh / 2);
    const dstW = Math.ceil(srcW * zoom);
    const dstH = Math.ceil(srcH * zoom);
    ctx.drawImage(fc, srcX, srcY, srcW, srcH, dstX, dstY, dstW, dstH);
  }

  // Compute tight visible grid index range from the 4 screen corners
  const gTL = worldToGrid(visMinWx, visMinWy);
  const gTR = worldToGrid(visMaxWx, visMinWy);
  const gBL = worldToGrid(visMinWx, visMaxWy);
  const gBR = worldToGrid(visMaxWx, visMaxWy);
  const minGx = Math.max(
    0,
    Math.floor(Math.min(gTL.gx, gTR.gx, gBL.gx, gBR.gx)) - 3
  );
  const maxGx = Math.min(
    w - 1,
    Math.ceil(Math.max(gTL.gx, gTR.gx, gBL.gx, gBR.gx)) + 3
  );
  const minGy = Math.max(
    0,
    Math.floor(Math.min(gTL.gy, gTR.gy, gBL.gy, gBR.gy)) - 3
  );
  const maxGy = Math.min(
    h - 1,
    Math.ceil(Math.max(gTL.gy, gTR.gy, gBL.gy, gBR.gy)) + 5
  );

  const cullLeft = -hw * 2.5;
  const cullRight = vw + hw * 2.5;
  const cullTop = -hh * 4;
  const cullBottom = vh + Math.max(hh * 5, 160 * zoom);

  // Layer 1.5: Batched Fog-of-War overlay (covers floor underlays beneath walls too)
  ctx.beginPath();
  for (let y = minGy; y <= maxGy; y++) {
    const fogRow = session.fog[y];
    for (let x = minGx; x <= maxGx; x++) {
      if ((fogRow?.[x] ?? 0) !== 0) continue;
      const sx = (x - y) * hw - camera.x * zoom + vw / 2;
      const sy = (x + y) * hh - camera.y * zoom + vh / 2;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
        continue;
      }
      appendDiamond(ctx, sx, sy, hw + 0.85, hh + 0.85);
    }
  }
  ctx.fillStyle = palette.voidBg;
  ctx.fill();

  ctx.beginPath();
  for (let y = minGy; y <= maxGy; y++) {
    const fogRow = session.fog[y];
    for (let x = minGx; x <= maxGx; x++) {
      if ((fogRow?.[x] ?? 0) !== 1) continue;
      const sx = (x - y) * hw - camera.x * zoom + vw / 2;
      const sy = (x + y) * hh - camera.y * zoom + vh / 2;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
        continue;
      }
      appendDiamond(ctx, sx, sy, hw + 0.5, hh + 0.5);
    }
  }
  ctx.fillStyle = palette.fogExploredFill;
  ctx.fill();

  // Layer 1.75: Detected floor traps (rendered beneath actors & walls)
  for (let i = 0; i < session.traps.length; i++) {
    const trap = session.traps[i];
    if (!trap.detected) continue;
    const vis = session.fog[trap.y]?.[trap.x] ?? 0;
    if (vis === 0) continue;
    const sx = (trap.x - trap.y) * hw - camera.x * zoom + vw / 2;
    const sy = (trap.x + trap.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }
    drawDetectedTrap(ctx, sx, sy, hw, hh, zoom, timeSeconds, trap, vis === 2);
  }

  // Animated exit floor pulse (supports named multi-exits + any distinct primary exitTile)
  const namedExits = session.exits;
  const exitTileCoveredByNamed = namedExits.some(
    (ex) => ex.x === session.exitTile.x && ex.y === session.exitTile.y
  );
  const showLegacyExitTile =
    namedExits.length === 0 || (!session.isTown && !exitTileCoveredByNamed);
  if (namedExits.length > 0) {
    const pulse = 0.24 + Math.sin(timeSeconds * 3.5) * 0.1;
    for (let i = 0; i < namedExits.length; i++) {
      const ex = namedExits[i];
      if ((session.fog[ex.y]?.[ex.x] ?? 0) === 0) continue;
      const exSx = (ex.x - ex.y) * hw - camera.x * zoom + vw / 2;
      const exSy = (ex.x + ex.y) * hh - camera.y * zoom + vh / 2;
      if (exSx < cullLeft || exSx > cullRight || exSy < cullTop || exSy > cullBottom) {
        continue;
      }
      traceDiamond(ctx, exSx, exSy, hw * 0.9, hh * 0.9);
      ctx.fillStyle = `rgba(88, 196, 122, ${pulse})`;
      ctx.fill();
      ctx.strokeStyle = "#8ce8a5";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  if (showLegacyExitTile) {
    const exitVis = session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0;
    const exitSx =
      (session.exitTile.x - session.exitTile.y) * hw - camera.x * zoom + vw / 2;
    const exitSy =
      (session.exitTile.x + session.exitTile.y) * hh - camera.y * zoom + vh / 2;
    const exitInView =
      exitSx >= cullLeft &&
      exitSx <= cullRight &&
      exitSy >= cullTop &&
      exitSy <= cullBottom;
    if (exitVis > 0 && exitInView) {
      const pulse = 0.22 + Math.sin(timeSeconds * 3.5) * 0.1;
      traceDiamond(ctx, exitSx, exitSy, hw * 0.9, hh * 0.9);
      ctx.fillStyle = `rgba(88, 196, 122, ${pulse})`;
      ctx.fill();
      ctx.strokeStyle = "#8ce8a5";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Layer 2: Tile highlights (summon placement OR move tiles OR armed/hovered skill range grid + AoE preview)
  const summonTiles = options.summonValidTiles;
  const summonKeys = options.summonValidTileKeys;
  const armedSkill = options.armedSkill;
  const rangeSkill = options.previewSkill ?? armedSkill;
  if (summonTiles && summonTiles.length > 0) {
    ctx.beginPath();
    for (let i = 0; i < summonTiles.length; i++) {
      const tile = summonTiles[i];
      if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
      const sx = (tile.x - tile.y) * hw - camera.x * zoom + vw / 2;
      const sy = (tile.x + tile.y) * hh - camera.y * zoom + vh / 2;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
        continue;
      }
      appendDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
    }
    ctx.fillStyle = "rgba(245, 184, 65, 0.24)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 214, 102, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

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
      traceDiamond(ctx, sx, sy, hw * 0.93, hh * 0.93);
      ctx.fillStyle = `rgba(255, 212, 92, ${pulse})`;
      ctx.fill();
      ctx.strokeStyle = "#fff0b3";
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
  } else if (!rangeSkill) {
    if (options.reachableTiles.length > 0) {
      ctx.beginPath();
      for (let i = 0; i < options.reachableTiles.length; i++) {
        const tile = options.reachableTiles[i];
        if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
        const sx = (tile.x - tile.y) * hw - camera.x * zoom + vw / 2;
        const sy = (tile.x + tile.y) * hh - camera.y * zoom + vh / 2;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
          continue;
        }
        appendDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
      }
      ctx.fillStyle = "rgba(59, 186, 178, 0.22)";
      ctx.fill();
      ctx.strokeStyle = "rgba(96, 224, 215, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  } else {
    const isSupport = rangeSkill.targetType === "ally";
    const isAoe = rangeSkill.targetType === "tile_aoe";
    const rangeTiles = options.skillRangeTiles;

    if (rangeTiles && rangeTiles.length > 0) {
      // Pass 1: Clear-LoS non-target tiles (crimson offensive / emerald support)
      ctx.beginPath();
      for (let i = 0; i < rangeTiles.length; i++) {
        const tile = rangeTiles[i];
        if (!tile.hasLineOfSight) continue;
        const vis = session.fog[tile.y]?.[tile.x] ?? 0;
        if (vis === 0) continue;
        const showAsTarget = tile.isValidTarget && (isSupport || vis === 2);
        if (showAsTarget) continue;
        const sx = (tile.x - tile.y) * hw - camera.x * zoom + vw / 2;
        const sy = (tile.x + tile.y) * hh - camera.y * zoom + vh / 2;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
          continue;
        }
        appendDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
      }
      ctx.fillStyle = isSupport
        ? "rgba(48, 198, 118, 0.22)"
        : "rgba(220, 56, 56, 0.22)";
      ctx.fill();
      ctx.strokeStyle = isSupport
        ? "rgba(94, 236, 158, 0.74)"
        : "rgba(248, 96, 96, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Pass 2: In-range tiles blocked by walls/pillars (muted & dashed)
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < rangeTiles.length; i++) {
        const tile = rangeTiles[i];
        if (tile.hasLineOfSight) continue;
        if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
        const sx = (tile.x - tile.y) * hw - camera.x * zoom + vw / 2;
        const sy = (tile.x + tile.y) * hh - camera.y * zoom + vh / 2;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
          continue;
        }
        appendDiamond(ctx, sx, sy, hw * 0.88, hh * 0.88);
      }
      ctx.fillStyle = isSupport
        ? "rgba(22, 74, 48, 0.24)"
        : "rgba(92, 24, 28, 0.26)";
      ctx.fill();
      ctx.setLineDash([Math.max(3, 5 * zoom), Math.max(2, 4 * zoom)]);
      ctx.strokeStyle = isSupport
        ? "rgba(74, 148, 108, 0.45)"
        : "rgba(156, 68, 72, 0.48)";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();

      // Pass 3: Bright highlight on valid target tiles (fog-safe for enemies)
      ctx.beginPath();
      for (let i = 0; i < rangeTiles.length; i++) {
        const tile = rangeTiles[i];
        if (!tile.hasLineOfSight || !tile.isValidTarget) continue;
        const vis = session.fog[tile.y]?.[tile.x] ?? 0;
        if (vis === 0 || (!isSupport && vis !== 2)) continue;
        const sx = (tile.x - tile.y) * hw - camera.x * zoom + vw / 2;
        const sy = (tile.x + tile.y) * hh - camera.y * zoom + vh / 2;
        if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
          continue;
        }
        appendDiamond(ctx, sx, sy, hw * 0.91, hh * 0.91);
      }
      ctx.fillStyle = isSupport
        ? "rgba(84, 236, 146, 0.36)"
        : "rgba(255, 86, 86, 0.40)";
      ctx.fill();
      ctx.strokeStyle = isSupport
        ? "rgba(196, 255, 214, 0.96)"
        : "rgba(255, 192, 140, 0.96)";
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else {
      const fill = isSupport
        ? "rgba(48, 198, 118, 0.22)"
        : "rgba(220, 56, 56, 0.22)";
      const stroke = isSupport
        ? "rgba(94, 236, 158, 0.74)"
        : "rgba(248, 96, 96, 0.72)";

      ctx.beginPath();
      if (options.skillTargetTiles) {
        for (let i = 0; i < options.skillTargetTiles.length; i++) {
          const tile = options.skillTargetTiles[i];
          if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
          const sx = (tile.x - tile.y) * hw - camera.x * zoom + vw / 2;
          const sy = (tile.x + tile.y) * hh - camera.y * zoom + vh / 2;
          if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
            continue;
          }
          appendDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
        }
      } else {
        for (const key of options.skillTargetTileKeys) {
          const comma = key.indexOf(",");
          const tx = Number(key.slice(0, comma));
          const ty = Number(key.slice(comma + 1));
          if ((session.fog[ty]?.[tx] ?? 0) === 0) continue;
          const sx = (tx - ty) * hw - camera.x * zoom + vw / 2;
          const sy = (tx + ty) * hh - camera.y * zoom + vh / 2;
          if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
            continue;
          }
          appendDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
        }
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    if (
      isAoe &&
      armedSkill &&
      !options.previewSkill &&
      options.hoveredTile &&
      options.skillTargetTileKeys.has(
        `${options.hoveredTile.x},${options.hoveredTile.y}`
      )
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
          traceDiamond(ctx, sx, sy, hw * 0.92, hh * 0.92);
          ctx.fillStyle = `rgba(204, 128, 255, ${pulse})`;
          ctx.fill();
          ctx.strokeStyle = dx === 0 && dy === 0 ? "#ffe09a" : "#e1b2ff";
          ctx.lineWidth = dx === 0 && dy === 0 ? 2.4 : 1.8;
          ctx.stroke();
        }
      }
    }
  }

  if (options.walkPath.length > 0) {
    ctx.fillStyle = "rgba(235, 200, 118, 0.55)";
    const dotR = Math.max(2, 3 * zoom);
    ctx.beginPath();
    for (let i = 0; i < options.walkPath.length; i++) {
      const step = options.walkPath[i];
      const sx = (step.x - step.y) * hw - camera.x * zoom + vw / 2;
      const sy = (step.x + step.y) * hh - camera.y * zoom + vh / 2;
      ctx.moveTo(sx + dotR, sy);
      ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  if (
    options.hoveredTile &&
    (session.fog[options.hoveredTile.y]?.[options.hoveredTile.x] ?? 0) > 0
  ) {
    const sx =
      (options.hoveredTile.x - options.hoveredTile.y) * hw -
      camera.x * zoom +
      vw / 2;
    const sy =
      (options.hoveredTile.x + options.hoveredTile.y) * hh -
      camera.y * zoom +
      vh / 2;
    traceDiamond(ctx, sx, sy, hw * 0.94, hh * 0.94);
    ctx.strokeStyle = "rgba(245, 222, 166, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Layer 3: Strict painter's order (x + y ascending), viewport-culled, pooled entries
  drawableCount = 0;
  visibleActorCount = 0;
  let attackableSet: ReadonlySet<string>;
  if (options.attackableSet) {
    attackableSet = options.attackableSet;
  } else {
    cachedAttackableSet.clear();
    for (let i = 0; i < options.attackableIds.length; i++) {
      cachedAttackableSet.add(options.attackableIds[i]);
    }
    attackableSet = cachedAttackableSet;
  }

  for (let y = minGy; y <= maxGy; y++) {
    const fogRow = session.fog[y];
    const tileRow = grid.tiles[y];
    for (let x = minGx; x <= maxGx; x++) {
      if (tileRow[x] !== "wall") continue;
      const vis = fogRow?.[x] ?? 0;
      if (vis === 0) continue;

      const sx = (x - y) * hw - camera.x * zoom + vw / 2;
      const sy = (x + y) * hh - camera.y * zoom + vh / 2;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
        continue;
      }

      const idx = y * w + x;
      pushDrawable(
        DrawableKind.Wall,
        x + y + 0.01,
        sx,
        sy,
        vis,
        cache.pillarMask[idx],
        cache.wallStyleMask[idx],
        cache.wallSpecs[idx],
        null,
        null,
        x,
        y
      );
    }
  }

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

    const sx =
      (prop.position.x - prop.position.y) * hw - camera.x * zoom + vw / 2;
    const sy =
      (prop.position.x + prop.position.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }

    if (prop.type === "brazier") {
      pushDrawable(
        DrawableKind.Brazier,
        prop.position.x + prop.position.y + 0.25,
        sx,
        sy,
        vis,
        0,
        prop.position.x * 1.7 + prop.position.y,
        null,
        null,
        null
      );
    } else if (prop.type === "vial_pedestal") {
      const drained =
        prop.flagId !== undefined && session.factions.flags[prop.flagId] === true;
      pushDrawable(
        DrawableKind.Vial,
        prop.position.x + prop.position.y + 0.3,
        sx,
        sy,
        vis,
        drained ? 1 : 0,
        0,
        null,
        null,
        null
      );
    } else if (prop.type === "chest") {
      const opened = session.factions.flags[getChestFlagId(prop)] === true;
      pushDrawable(
        DrawableKind.Chest,
        prop.position.x + prop.position.y + 0.28,
        sx,
        sy,
        vis,
        opened ? 1 : 0,
        prop.isOwned ? 1 : 0,
        null,
        null,
        null
      );
    } else if (prop.type === "ash_tree") {
      pushDrawable(
        DrawableKind.AshTree,
        prop.position.x + prop.position.y + 0.34,
        sx,
        sy,
        vis,
        0,
        prop.position.x * 1.3 + prop.position.y * 0.9,
        null,
        null,
        null
      );
    } else if (prop.type === "boulder") {
      pushDrawable(
        DrawableKind.Boulder,
        prop.position.x + prop.position.y + 0.27,
        sx,
        sy,
        vis,
        0,
        0,
        null,
        null,
        null
      );
    } else if (prop.type === "market_stall") {
      pushDrawable(
        DrawableKind.MarketStall,
        prop.position.x + prop.position.y + 0.32,
        sx,
        sy,
        vis,
        0,
        0,
        null,
        null,
        null
      );
    } else if (prop.type === "bonfire") {
      pushDrawable(
        DrawableKind.Bonfire,
        prop.position.x + prop.position.y + 0.26,
        sx,
        sy,
        vis,
        0,
        prop.position.x * 1.7 + prop.position.y,
        null,
        null,
        null
      );
    } else if (prop.type === "supply_crates") {
      pushDrawable(
        DrawableKind.SupplyCrates,
        prop.position.x + prop.position.y + 0.28,
        sx,
        sy,
        vis,
        0,
        0,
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
      pushDrawable(
        DrawableKind.TownGate,
        gx + gy + 0.2,
        sx,
        sy,
        vis,
        flip ? 1 : 0,
        0,
        null,
        null,
        null
      );
    }
  }

  // Unstable Ash Relics (rendered with existing vial_pedestal / brazier art + status aura)
  if (options.relics && options.relics.length > 0) {
    for (let i = 0; i < options.relics.length; i++) {
      const relic = options.relics[i];
      if (relic.zoneId !== session.zoneId) continue;
      const vis = session.fog[relic.position.y]?.[relic.position.x] ?? 0;
      if (vis === 0) continue;
      const sx =
        (relic.position.x - relic.position.y) * hw - camera.x * zoom + vw / 2;
      const sy =
        (relic.position.x + relic.position.y) * hh - camera.y * zoom + vh / 2;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
        continue;
      }
      const status: RelicResolutionStatus = getRelicResolution(session, relic.id);
      const statusCode =
        status === "absorbed" ? 1 : status === "sealed" ? 2 : 0;
      const spriteCode = relic.propSprite === "brazier" ? 1 : 0;
      pushDrawable(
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
        relic.position.x,
        relic.position.y
      );
    }
  }

  // Doors & Levers (painter-sorted alongside walls and actors)
  for (let i = 0; i < session.doors.length; i++) {
    const door = session.doors[i];
    const vis = session.fog[door.y]?.[door.x] ?? 0;
    if (vis === 0) continue;
    const sx = (door.x - door.y) * hw - camera.x * zoom + vw / 2;
    const sy = (door.x + door.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }
    const wallN = door.y > 0 && cache.wallMask[(door.y - 1) * w + door.x] === 1;
    const wallS =
      door.y + 1 < h && cache.wallMask[(door.y + 1) * w + door.x] === 1;
    const wallW = door.x > 0 && cache.wallMask[door.y * w + (door.x - 1)] === 1;
    const wallE =
      door.x + 1 < w && cache.wallMask[door.y * w + (door.x + 1)] === 1;
    const spanAlongY = (wallN || wallS) && !(wallW || wallE) ? 1 : 0;
    pushDrawable(
      DrawableKind.Door,
      door.x + door.y + (door.isOpen ? 0.08 : 0.26),
      sx,
      sy,
      vis,
      spanAlongY,
      0,
      null,
      null,
      null,
      door.x,
      door.y,
      null,
      door,
      null
    );
  }

  for (let i = 0; i < session.levers.length; i++) {
    const lever = session.levers[i];
    const vis = session.fog[lever.y]?.[lever.x] ?? 0;
    if (vis === 0) continue;
    const sx = (lever.x - lever.y) * hw - camera.x * zoom + vw / 2;
    const sy = (lever.x + lever.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }
    pushDrawable(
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
      lever.x,
      lever.y,
      null,
      null,
      lever
    );
  }

  for (let i = 0; i < session.forges.length; i++) {
    const forge = session.forges[i];
    const vis = session.fog[forge.y]?.[forge.x] ?? 0;
    if (vis === 0) continue;
    const sx = (forge.x - forge.y) * hw - camera.x * zoom + vw / 2;
    const sy = (forge.x + forge.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }
    pushDrawable(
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
      forge.x,
      forge.y,
      null,
      null,
      null,
      forge
    );
  }

  if (namedExits.length > 0) {
    for (let i = 0; i < namedExits.length; i++) {
      const ex = namedExits[i];
      const vis = session.fog[ex.y]?.[ex.x] ?? 0;
      if (vis === 0) continue;
      const exSx = (ex.x - ex.y) * hw - camera.x * zoom + vw / 2;
      const exSy = (ex.x + ex.y) * hh - camera.y * zoom + vh / 2;
      if (exSx < cullLeft || exSx > cullRight || exSy < cullTop || exSy > cullBottom) {
        continue;
      }
      const flip = shouldFlipExitArchway({
        n: ex.y > 0 && cache.wallMask[(ex.y - 1) * w + ex.x] === 1,
        s: ex.y + 1 < h && cache.wallMask[(ex.y + 1) * w + ex.x] === 1,
        w: ex.x > 0 && cache.wallMask[ex.y * w + (ex.x - 1)] === 1,
        e: ex.x + 1 < w && cache.wallMask[ex.y * w + (ex.x + 1)] === 1,
      });
      pushDrawable(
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
    const exitSx =
      (session.exitTile.x - session.exitTile.y) * hw - camera.x * zoom + vw / 2;
    const exitSy =
      (session.exitTile.x + session.exitTile.y) * hh - camera.y * zoom + vh / 2;
    const exitInView =
      exitSx >= cullLeft &&
      exitSx <= cullRight &&
      exitSy >= cullTop &&
      exitSy <= cullBottom;
    if (exitVis > 0 && exitInView) {
      pushDrawable(
        DrawableKind.ExitArch,
        session.exitTile.x + session.exitTile.y + 0.2,
        exitSx,
        exitSy,
        exitVis,
        cache.exitFlipX ? 1 : 0,
        0,
        null,
        null,
        null
      );
    }
  }

  for (let i = 0; i < session.npcs.length; i++) {
    const npc = session.npcs[i];
    const vis = session.fog[npc.position.y]?.[npc.position.x] ?? 0;
    if (vis === 0) continue;
    const renderPos = options.npcRenderPos?.get(npc.id) ?? npc.position;
    pushVisibleActor(npc.position.x, npc.position.y);
    const sx = (renderPos.x - renderPos.y) * hw - camera.x * zoom + vw / 2;
    const sy = (renderPos.x + renderPos.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }
    pushDrawable(
      DrawableKind.Npc,
      renderPos.x + renderPos.y + 0.4,
      sx,
      sy,
      vis,
      0,
      0,
      null,
      null,
      npc
    );
  }

  const hoverAoeActive =
    armedSkill !== null &&
    !options.previewSkill &&
    armedSkill.targetType === "tile_aoe" &&
    options.hoveredTile !== null &&
    options.skillTargetTileKeys.has(
      `${options.hoveredTile.x},${options.hoveredTile.y}`
    );

  if (activeDeathFadeIdsPool.size > 0) {
    activeDeathFadeIdsPool.clear();
  }
  const activeDeathFadeIds = activeDeathFadeIdsPool;
  const combatAnim = options.combatAnim;
  if (combatAnim && combatAnim.deathFades.length > 0) {
    for (let i = 0; i < combatAnim.deathFades.length; i++) {
      const df = combatAnim.deathFades[i];
      activeDeathFadeIds.add(df.unitId);
      const vis =
        session.fog[Math.round(df.gy)]?.[Math.round(df.gx)] ?? 2;
      if (vis === 0) continue;
      const sx = (df.gx - df.gy) * hw - camera.x * zoom + vw / 2;
      const sy = (df.gx + df.gy) * hh - camera.y * zoom + vh / 2;
      if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
        continue;
      }
      pushDrawable(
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
        df.gx,
        df.gy,
        df
      );
    }
  }

  for (let i = 0; i < session.combat.units.length; i++) {
    const unit = session.combat.units[i];
    const renderPos = options.unitRenderPos.get(unit.id) ?? unit.position;
    const tileVis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
    const displayedHp =
      combatAnim?.pendingHpByUnitId.get(unit.id) ?? unit.hp;
    if (unit.faction === "enemy" && displayedHp > 0 && tileVis !== 2) {
      continue;
    }
    if (tileVis === 0) continue;

    if (displayedHp > 0) {
      pushVisibleActor(renderPos.x, renderPos.y);
    }

    const sx = (renderPos.x - renderPos.y) * hw - camera.x * zoom + vw / 2;
    const sy = (renderPos.x + renderPos.y) * hh - camera.y * zoom + vh / 2;
    if (sx < cullLeft || sx > cullRight || sy < cullTop || sy > cullBottom) {
      continue;
    }

    if (displayedHp <= 0) {
      if (activeDeathFadeIds.has(unit.id)) {
        continue;
      }
      pushDrawable(
        DrawableKind.Corpse,
        renderPos.x + renderPos.y + 0.05,
        sx,
        sy,
        tileVis,
        0,
        0,
        null,
        unit,
        null
      );
      continue;
    }

    const isSelected = unit.id === session.selectedUnitId;
    const isSkillTarget =
      rangeSkill !== null && options.skillTargetUnitIds.has(unit.id);
    const inAoePreview =
      hoverAoeActive &&
      unit.faction === "enemy" &&
      manhattanDistance(unit.position, options.hoveredTile!) <=
        armedSkill!.aoeRadius;
    const isAttackable =
      rangeSkill === null
        ? attackableSet.has(unit.id)
        : rangeSkill.targetType !== "ally" && (isSkillTarget || inAoePreview);
    const isHealable =
      rangeSkill !== null &&
      rangeSkill.targetType === "ally" &&
      isSkillTarget;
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

    pushDrawable(
      DrawableKind.Unit,
      renderPos.x + renderPos.y + 0.45,
      sx,
      sy,
      tileVis,
      isSelected ? 1 : 0,
      bits,
      null,
      unit,
      null
    );
  }

  insertionSortDrawables(drawableCount);

  for (let i = 0; i < drawableCount; i++) {
    const entry = drawablePool[i];
    switch (entry.kind) {
      case DrawableKind.Wall: {
        const occluded =
          visibleActorCount > 0 &&
          isWallOccludingActor(
            entry.gx,
            entry.gy,
            visibleActorPool,
            visibleActorCount
          );
        drawWallBlock(
          ctx,
          entry.sx,
          entry.sy,
          hw,
          hh,
          zoom,
          entry.flag === 1,
          entry.vis === 1,
          occluded,
          entry.specs,
          entry.extra
        );
        break;
      }
      case DrawableKind.Brazier:
        drawBrazier(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          timeSeconds,
          entry.vis === 2,
          entry.extra
        );
        break;
      case DrawableKind.Vial:
        drawVialPedestal(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          timeSeconds,
          entry.flag === 1,
          entry.vis === 2
        );
        break;
      case DrawableKind.Chest:
        drawLootChest(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          timeSeconds,
          entry.flag === 1,
          entry.vis === 2,
          entry.extra === 1
        );
        break;
      case DrawableKind.AshTree:
        drawAshTree(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          timeSeconds,
          entry.extra,
          entry.vis === 2
        );
        break;
      case DrawableKind.Boulder:
        drawBoulder(ctx, entry.sx, entry.sy, zoom, entry.vis === 2);
        break;
      case DrawableKind.MarketStall:
        drawMarketStall(ctx, entry.sx, entry.sy, zoom, entry.vis === 2);
        break;
      case DrawableKind.Bonfire:
        drawBonfire(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          timeSeconds,
          entry.extra,
          entry.vis === 2
        );
        break;
      case DrawableKind.SupplyCrates:
        drawSupplyCrates(ctx, entry.sx, entry.sy, zoom, entry.vis === 2);
        break;
      case DrawableKind.TownGate:
        drawTownGateProp(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          entry.flag === 1,
          entry.vis === 2
        );
        break;
      case DrawableKind.AshRelic: {
        const statusCode = entry.flag; // 0 = unclaimed, 1 = absorbed, 2 = sealed
        const isBrazier = entry.extra === 1;
        const visible = entry.vis === 2;
        if (visible && statusCode === 0) {
          const pulse = 0.52 + Math.sin(timeSeconds * 4.8) * 0.25;
          ctx.save();
          ctx.strokeStyle = `rgba(213, 128, 255, ${pulse})`;
          ctx.lineWidth = Math.max(1.6, 2.4 * zoom);
          ctx.beginPath();
          ctx.ellipse(
            entry.sx,
            entry.sy,
            21 * zoom,
            10.5 * zoom,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        } else if (visible && statusCode === 2) {
          ctx.save();
          ctx.strokeStyle = "rgba(125, 224, 168, 0.58)";
          ctx.lineWidth = Math.max(1.4, 2 * zoom);
          ctx.beginPath();
          ctx.ellipse(
            entry.sx,
            entry.sy,
            19 * zoom,
            9.5 * zoom,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        }
        if (isBrazier) {
          if (statusCode === 0 && visible) {
            const glowSize = Math.floor(96 * zoom);
            const half = Math.floor(glowSize / 2);
            ctx.globalAlpha = 0.55 + Math.sin(timeSeconds * 4.2) * 0.2;
            ctx.drawImage(
              getVialGlowCanvas(),
              Math.floor(entry.sx - half),
              Math.floor(entry.sy - 32 * zoom - half),
              glowSize,
              glowSize
            );
            ctx.globalAlpha = 1;
          }
          drawBrazier(
            ctx,
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            visible && statusCode === 0,
            entry.gx * 1.9 + entry.gy
          );
        } else {
          drawVialPedestal(
            ctx,
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            statusCode !== 0,
            visible
          );
        }
        break;
      }
      case DrawableKind.Door:
        if (entry.door) {
          drawDoor(
            ctx,
            entry.sx,
            entry.sy,
            hw,
            hh,
            zoom,
            timeSeconds,
            entry.door,
            entry.vis === 2,
            entry.flag === 1
          );
        }
        break;
      case DrawableKind.Lever:
        if (entry.lever) {
          drawLever(
            ctx,
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            entry.lever,
            entry.vis === 2
          );
        }
        break;
      case DrawableKind.Forge:
        if (entry.forge) {
          drawForge(
            ctx,
            entry.sx,
            entry.sy,
            zoom,
            timeSeconds,
            entry.forge,
            entry.vis === 2
          );
        }
        break;
      case DrawableKind.ExitArch:
        drawExitArch(
          ctx,
          entry.sx,
          entry.sy,
          zoom,
          timeSeconds,
          entry.flag === 1,
          entry.exit?.name ?? "GATE",
          Boolean(session.isTown || lighting !== "dungeon")
        );
        break;
      case DrawableKind.Npc:
        if (entry.npc) {
          if (entry.vis === 1) ctx.globalAlpha = 0.55;
          const renderNpc = resolveCanvasNpcForRender(entry.npc);
          const npcFacing = session.facingByUnitId[renderNpc.id] ?? "se";
          const questMarker =
            options.npcQuestMarkers?.get(renderNpc.id) ?? null;
          drawNpcSprite(
            ctx,
            renderNpc,
            entry.sx,
            entry.sy,
            zoom,
            npcFacing,
            timeSeconds,
            questMarker
          );
          if (entry.vis === 1) ctx.globalAlpha = 1;
        }
        break;
      case DrawableKind.Corpse:
        ctx.fillStyle = "rgba(84, 76, 68, 0.58)";
        ctx.beginPath();
        ctx.ellipse(entry.sx, entry.sy, 12 * zoom, 6 * zoom, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case DrawableKind.DeathFade:
        if (entry.deathFade) {
          const df = entry.deathFade;
          drawIsometricFigure(
            ctx,
            df.kind,
            entry.sx,
            entry.sy,
            zoom,
            df.facing,
            timeSeconds,
            false,
            {
              pose: "dead",
              offsetY: df.offsetY,
              scaleX: df.scaleX,
              scaleY: df.scaleY,
              alpha: df.alpha,
              hitFlashAlpha: df.progress < 0.25 ? (1 - df.progress / 0.25) * 0.6 : 0,
              hitFlashColor: "#ffb8a8",
            }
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
          const pulse = 0.7 + Math.sin(timeSeconds * 6) * 0.28;
          ctx.strokeStyle = `rgba(116, 238, 158, ${pulse})`;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.ellipse(sx, sy, 20 * zoom, 10 * zoom, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (isSelected) {
          ctx.strokeStyle = "#62e6de";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(sx, sy, 18 * zoom, 9 * zoom, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (isAttackable) {
          const pulse = 0.65 + Math.sin(timeSeconds * 6) * 0.3;
          ctx.strokeStyle = inAoePreview
            ? `rgba(226, 132, 255, ${pulse})`
            : `rgba(245, 92, 92, ${pulse})`;
          ctx.lineWidth = inAoePreview ? 3.2 : 2.6;
          ctx.beginPath();
          ctx.ellipse(sx, sy, 19 * zoom, 9.5 * zoom, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        const unitDebuffs = session.debuffsByUnitId[unit.id] ?? [];
        const hasAcid = unitDebuffs.some((d) => d.statusKind === "acid");
        const hasStun = Boolean(unit.isStunned);
        const hasSnare = Boolean(unit.isSnared);

        // Ground tactical status rings (Snare root web & Acid corrosive pool)
        if (hasSnare) {
          ctx.save();
          ctx.strokeStyle = "rgba(245, 198, 86, 0.85)";
          ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
          ctx.setLineDash([4 * zoom, 3 * zoom]);
          ctx.beginPath();
          ctx.ellipse(sx, sy + 1 * zoom, 16 * zoom, 8 * zoom, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        if (hasAcid) {
          const acidPulse = 0.28 + Math.sin(timeSeconds * 6.5) * 0.12;
          ctx.fillStyle = `rgba(128, 240, 88, ${acidPulse})`;
          ctx.beginPath();
          ctx.ellipse(sx, sy + 2 * zoom, 15 * zoom, 7.5 * zoom, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        const facing = session.facingByUnitId[unit.id] ?? "se";
        const kind = inferFigureKind(unit.name, {
          isPlayer: unit.isPlayer,
          playerClassId: session.playerClassId,
        });

        drawIsometricFigure(
          ctx,
          kind,
          sx,
          sy,
          zoom,
          facing,
          timeSeconds,
          isActing,
          override
        );

        const barW = Math.round(30 * zoom);
        const barH = Math.max(3, Math.round(4 * zoom));
        // Calibrated in sprites.ts against uniform 128x104 (68px), 104x80 (48px), and boss (74px) draw heights
        const barOffsetY = getFigureBarHeight(kind);
        const animOffX = (override?.offsetX ?? 0) * zoom;
        const animOffY = (override?.offsetY ?? 0) * zoom;
        const barY = Math.floor(sy + animOffY - barOffsetY * zoom);
        const barX = Math.floor(sx + animOffX - barW / 2);
        const displayedHp =
          combatAnim?.pendingHpByUnitId.get(unit.id) ?? unit.hp;
        const hpRatio = Math.max(0, Math.min(1, displayedHp / unit.maxHp));
        ctx.fillStyle = "rgba(0,0,0,0.78)";
        ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        ctx.fillStyle = unit.faction === "enemy" ? "#df5b5b" : "#62c97a";
        ctx.fillRect(barX, barY, Math.floor(barW * hpRatio), barH);

        if ((unit.bonusDamageTaken ?? 0) > 0) {
          const pulse = 0.72 + Math.sin(timeSeconds * 8) * 0.25;
          const badgeX = sx + animOffX + barW / 2 + 6 * zoom;
          const badgeY = barY + barH / 2;
          ctx.fillStyle = `rgba(204, 128, 255, ${pulse})`;
          ctx.strokeStyle = "#2b123d";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(badgeX, badgeY - 4.5 * zoom);
          ctx.lineTo(badgeX + 4 * zoom, badgeY);
          ctx.lineTo(badgeX, badgeY + 4.5 * zoom);
          ctx.lineTo(badgeX - 4 * zoom, badgeY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        if ((unit.bonusArmor ?? 0) > 0) {
          const pulse = 0.78 + Math.sin(timeSeconds * 5) * 0.2;
          const badgeX = sx + animOffX - barW / 2 - 6 * zoom;
          const badgeY = barY + barH / 2;
          ctx.fillStyle = `rgba(116, 206, 245, ${pulse})`;
          ctx.strokeStyle = "#123447";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(badgeX, badgeY - 4.5 * zoom);
          ctx.lineTo(badgeX + 4 * zoom, badgeY - 1.5 * zoom);
          ctx.lineTo(badgeX + 2.8 * zoom, badgeY + 3.2 * zoom);
          ctx.lineTo(badgeX, badgeY + 5 * zoom);
          ctx.lineTo(badgeX - 2.8 * zoom, badgeY + 3.2 * zoom);
          ctx.lineTo(badgeX - 4 * zoom, badgeY - 1.5 * zoom);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Tactical status icons above HP bar (Acid droplet, Stun orbiting stars, Snare chain mark)
        let statusOffsetIdx = 0;
        const statusRowY = barY - 8 * zoom;
        if (hasAcid) {
          const ax = sx + animOffX + (statusOffsetIdx - 0.5) * 11 * zoom;
          ctx.fillStyle = "#8ef264";
          ctx.strokeStyle = "#163810";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(ax, statusRowY - 4.5 * zoom);
          ctx.quadraticCurveTo(
            ax + 4 * zoom,
            statusRowY + 1 * zoom,
            ax,
            statusRowY + 4 * zoom
          );
          ctx.quadraticCurveTo(
            ax - 4 * zoom,
            statusRowY + 1 * zoom,
            ax,
            statusRowY - 4.5 * zoom
          );
          ctx.fill();
          ctx.stroke();
          statusOffsetIdx++;
        }
        if (hasSnare) {
          const rx = sx + animOffX + (statusOffsetIdx - 0.5) * 11 * zoom;
          ctx.strokeStyle = "#f5c85c";
          ctx.lineWidth = Math.max(1.4, 1.8 * zoom);
          ctx.beginPath();
          ctx.moveTo(rx - 3.5 * zoom, statusRowY - 3.5 * zoom);
          ctx.lineTo(rx + 3.5 * zoom, statusRowY + 3.5 * zoom);
          ctx.moveTo(rx + 3.5 * zoom, statusRowY - 3.5 * zoom);
          ctx.lineTo(rx - 3.5 * zoom, statusRowY + 3.5 * zoom);
          ctx.stroke();
          statusOffsetIdx++;
        }
        if (hasStun) {
          const orbitCy = barY - 10 * zoom;
          for (let sIdx = 0; sIdx < 3; sIdx++) {
            const ang = timeSeconds * 4.5 + (sIdx * Math.PI * 2) / 3;
            const ox = sx + animOffX + Math.cos(ang) * 10 * zoom;
            const oy = orbitCy + Math.sin(ang) * 3.5 * zoom;
            ctx.fillStyle = "#ffe57a";
            ctx.strokeStyle = "#3a2806";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(ox, oy, 2.4 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        break;
      }
    }
  }

  // Layer 3.25: Translucent ghost preview of the construct being summoned
  if (
    options.summonPreviewKind &&
    options.hoveredTile &&
    options.summonValidTileKeys?.has(
      `${options.hoveredTile.x},${options.hoveredTile.y}`
    )
  ) {
    const { sx, sy } = gridToScreen(
      options.hoveredTile.x,
      options.hoveredTile.y,
      camera,
      vw,
      vh
    );
    const playerFacing = session.facingByUnitId.player ?? "se";
    ctx.save();
    ctx.globalAlpha = 0.65;
    drawIsometricFigure(
      ctx,
      options.summonPreviewKind,
      sx,
      sy,
      zoom,
      playerFacing,
      timeSeconds,
      false
    );
    ctx.restore();
  }

  // Layer 3.5: Spell VFX
  for (let i = 0; i < options.spellVfx.length; i++) {
    const fx = options.spellVfx[i];
    const age = options.nowMs - fx.startedAt;
    if (age < 0 || age > fx.durationMs) continue;
    const t = age / fx.durationMs;
    const from = gridToScreen(fx.fromGx, fx.fromGy, camera, vw, vh);
    const to = gridToScreen(fx.toGx, fx.toGy, camera, vw, vh);
    const vfxKey = getVfxAssetKey(fx.vfx);
    const vfxImg = vfxKey ? getAsset(vfxKey) : null;

    ctx.save();
    if (fx.vfx === "ember_bolt") {
      const fx0 = from.sx;
      const fy0 = from.sy - 36 * zoom;
      const fx1 = to.sx;
      const fy1 = to.sy - 32 * zoom;
      const travel = Math.min(1, t / 0.72);
      const px = fx0 + (fx1 - fx0) * travel;
      const py = fy0 + (fy1 - fy0) * travel;

      if (vfxImg) {
        if (t < 0.76) {
          const angle = Math.atan2(fy1 - fy0, fx1 - fx0);
          const boltSize = Math.floor(46 * zoom);
          const half = Math.floor(boltSize / 2);
          ctx.save();
          ctx.translate(Math.floor(px), Math.floor(py));
          ctx.rotate(angle);
          ctx.drawImage(vfxImg, -half, -half, boltSize, boltSize);
          ctx.restore();
        }
        const burstImg = getAsset(FIRE_BURST_VFX_KEY);
        if (t >= 0.62 && burstImg) {
          const bt = (t - 0.62) / 0.38;
          const burstSize = Math.floor((36 + bt * 56) * zoom);
          const bh = Math.floor(burstSize / 2);
          ctx.globalAlpha = Math.max(0, 1 - bt);
          ctx.drawImage(
            burstImg,
            Math.floor(fx1 - bh),
            Math.floor(fy1 - bh),
            burstSize,
            burstSize
          );
        }
      } else {
        const tailT = Math.max(0, travel - 0.34);
        const tx = fx0 + (fx1 - fx0) * tailT;
        const ty = fy0 + (fy1 - fy0) * tailT;
        ctx.strokeStyle = "rgba(255, 166, 68, 0.85)";
        ctx.lineWidth = Math.max(2, 4.5 * zoom);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.stroke();

        ctx.fillStyle = "#fff1b8";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.5, 5 * zoom), 0, Math.PI * 2);
        ctx.fill();

        if (t >= 0.65) {
          const bt = (t - 0.65) / 0.35;
          ctx.strokeStyle = `rgba(255, 168, 66, ${1 - bt})`;
          ctx.lineWidth = 2.5 * zoom;
          ctx.beginPath();
          ctx.arc(fx1, fy1, (8 + bt * 24) * zoom, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (fx.vfx === "arcane_pulse") {
      const alpha = 1 - t;
      if (vfxImg) {
        const span = Math.floor(hw * 2 * (0.85 + t * (fx.aoeRadius + 0.65)));
        const half = Math.floor(span / 2);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.translate(Math.floor(to.sx), Math.floor(to.sy));
        ctx.scale(1, 0.56);
        ctx.drawImage(vfxImg, -half, -half, span, span);
      } else {
        const scale = 0.35 + t * (fx.aoeRadius + 0.9);
        traceDiamond(ctx, to.sx, to.sy, hw * scale * 1.45, hh * scale * 1.45);
        ctx.fillStyle = `rgba(176, 94, 255, ${alpha * 0.25})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(232, 166, 255, ${alpha})`;
        ctx.lineWidth = Math.max(1.5, 3 * zoom * (1 - t * 0.4));
        ctx.stroke();

        const innerScale = Math.max(0.2, scale - 0.45);
        traceDiamond(
          ctx,
          to.sx,
          to.sy,
          hw * innerScale * 1.45,
          hh * innerScale * 1.45
        );
        ctx.strokeStyle = `rgba(255, 224, 152, ${alpha * 0.85})`;
        ctx.lineWidth = Math.max(1, 2 * zoom);
        ctx.stroke();
      }
    } else if (fx.vfx === "heal_shimmer") {
      const alpha = 1 - t * t;
      if (vfxImg) {
        const size = Math.floor((56 + t * 20) * zoom);
        const half = Math.floor(size / 2);
        const drawY = Math.floor(to.sy - (28 + t * 38) * zoom - half);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.drawImage(vfxImg, Math.floor(to.sx - half), drawY, size, size);
      } else {
        const ringY = to.sy - t * 34 * zoom;
        ctx.strokeStyle = `rgba(116, 240, 156, ${alpha})`;
        ctx.lineWidth = Math.max(1.5, 2.5 * zoom);
        ctx.beginPath();
        ctx.ellipse(
          to.sx,
          ringY,
          (16 + t * 8) * zoom,
          (8 + t * 4) * zoom,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
    } else if (fx.vfx === "ward_shield") {
      const alpha = 1 - t * t;
      if (vfxImg) {
        const size = Math.floor((48 + t * 34) * zoom);
        const half = Math.floor(size / 2);
        const cy = Math.floor(to.sy - 36 * zoom - half);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.drawImage(vfxImg, Math.floor(to.sx - half), cy, size, size);
      } else {
        const rx = (15 + t * 12) * zoom;
        const ry = (20 + t * 10) * zoom;
        const cy = to.sy - 18 * zoom;
        ctx.strokeStyle = `rgba(126, 214, 255, ${alpha})`;
        ctx.lineWidth = Math.max(1.8, 3 * zoom * (1 - t * 0.4));
        ctx.beginPath();
        ctx.ellipse(to.sx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (fx.vfx === "blight_dart") {
      const fx0 = from.sx;
      const fy0 = from.sy - 36 * zoom;
      const fx1 = to.sx;
      const fy1 = to.sy - 28 * zoom;
      const travel = Math.min(1, t / 0.56);
      const px = fx0 + (fx1 - fx0) * travel;
      const py =
        fy0 + (fy1 - fy0) * travel - Math.sin(travel * Math.PI) * 12 * zoom;
      if (t < 0.62) {
        ctx.strokeStyle = "rgba(148, 242, 124, 0.85)";
        ctx.lineWidth = Math.max(2, 3 * zoom);
        ctx.beginPath();
        ctx.moveTo(
          fx0 + (fx1 - fx0) * Math.max(0, travel - 0.28),
          fy0 + (fy1 - fy0) * Math.max(0, travel - 0.28)
        );
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = "#dcffaa";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.5, 4 * zoom), 0, Math.PI * 2);
        ctx.fill();
      }
      if (vfxImg) {
        if (t >= 0.42) {
          const bt = (t - 0.42) / 0.58;
          const size = Math.floor((42 + bt * 34) * zoom);
          const half = Math.floor(size / 2);
          ctx.globalAlpha = Math.max(0, 1 - bt * bt);
          ctx.drawImage(
            vfxImg,
            Math.floor(fx1 - half),
            Math.floor(to.sy - size + 6 * zoom),
            size,
            size
          );
        }
      } else if (t >= 0.7) {
        const bt = (t - 0.7) / 0.3;
        ctx.strokeStyle = `rgba(128, 232, 112, ${1 - bt})`;
        ctx.lineWidth = 2 * zoom;
        ctx.beginPath();
        ctx.arc(fx1, fy1, (6 + bt * 18) * zoom, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const alpha = 1 - t;
      const cx = to.sx;
      const cy = to.sy - 32 * zoom;
      ctx.strokeStyle = `rgba(255, 226, 168, ${alpha})`;
      ctx.lineWidth = Math.max(2, 3 * zoom);
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        22 * zoom,
        -Math.PI * 0.75 + t * 0.6,
        Math.PI * 0.15 + t * 0.6
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Layer 3.6: Combat Animation Projectiles, VFX Bursts & Procedural Particles
  if (combatAnim) {
    for (let i = 0; i < combatAnim.projectiles.length; i++) {
      drawCombatProjectile(
        ctx,
        combatAnim.projectiles[i],
        camera,
        vw,
        vh,
        zoom
      );
    }
    for (let i = 0; i < combatAnim.vfxBursts.length; i++) {
      drawCombatVfxBurst(
        ctx,
        combatAnim.vfxBursts[i],
        camera,
        vw,
        vh,
        zoom,
        hw,
        hh
      );
    }
    for (let i = 0; i < combatAnim.particles.length; i++) {
      drawCombatParticle(ctx, combatAnim.particles[i], camera, vw, vh, zoom);
    }
  }

  // Layer 4: Bold black-outlined floating combat popups raised cleanly above tall sprites
  if (combatAnim) {
    for (let i = 0; i < combatAnim.popups.length; i++) {
      drawCombatPopup(ctx, combatAnim.popups[i], camera, vw, vh, zoom);
    }
  }
  for (let i = 0; i < options.floatingTexts.length; i++) {
    const ft = options.floatingTexts[i];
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
    const py = sy - 98 * zoom - t * 32;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(sx), Math.round(py));
    ctx.scale(popScale, popScale);
    ctx.font = `900 ${fontSize}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(4, Math.round(4.5 * Math.max(0.95, zoom)));
    ctx.strokeStyle = "#060608";
    ctx.fillStyle = "#060608";
    ctx.fillText(ft.text, 1, 2);
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);
    ctx.restore();
  }

  // Layer 4.2: Softly fading floating ambient NPC speech-bark bubbles
  if (options.npcBarks && options.npcBarks.length > 0) {
    for (let i = 0; i < options.npcBarks.length; i++) {
      const bark = options.npcBarks[i];
      const age = options.nowMs - bark.startedAt;
      if (age < 0 || age > bark.durationMs) continue;
      const liveNpc = session.npcs.find((n) => n.id === bark.npcId);
      const anchor =
        options.npcRenderPos?.get(bark.npcId) ??
        liveNpc?.position ?? { x: bark.gx, y: bark.gy };
      const vis =
        session.fog[Math.round(anchor.y)]?.[Math.round(anchor.x)] ?? 0;
      if (vis === 0) continue;

      const t = age / bark.durationMs;
      const fadeIn = t < 0.12 ? t / 0.12 : 1;
      const fadeOut = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
      const alpha = Math.min(fadeIn, fadeOut) * 0.94;
      if (alpha <= 0.02) continue;

      const { sx, sy } = gridToScreen(anchor.x, anchor.y, camera, vw, vh);
      const fontSize = Math.max(10, Math.round(11.5 * Math.max(0.85, Math.min(1.15, zoom))));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `600 ${fontSize}px Georgia, "Times New Roman", serif`;
      const maxTextW = Math.round(210 * Math.max(0.9, zoom));
      const padX = 10;
      const padY = 6;
      const cacheKey = `${bark.text}|${fontSize}|${maxTextW}`;
      let layout = barkTextLayoutCache.get(cacheKey);
      if (!layout) {
        const lineHeight = Math.round(fontSize * 1.28);
        const words = bark.text.split(/\s+/);
        const lines: string[] = [];
        let current = "";
        for (const word of words) {
          const candidate = current ? `${current} ${word}` : word;
          if (ctx.measureText(candidate).width <= maxTextW || !current) {
            current = candidate;
          } else {
            lines.push(current);
            current = word;
          }
        }
        if (current) lines.push(current);

        let widest = 0;
        for (const line of lines) {
          widest = Math.max(widest, ctx.measureText(line).width);
        }
        layout = {
          lines,
          boxW: Math.ceil(widest + padX * 2),
          boxH: Math.ceil(lines.length * lineHeight + padY * 2),
          lineHeight,
        };
        if (barkTextLayoutCache.size >= 64) {
          barkTextLayoutCache.clear();
        }
        barkTextLayoutCache.set(cacheKey, layout);
      }

      const { lines, boxW, boxH, lineHeight } = layout;
      const bx = Math.round(sx - boxW / 2);
      const by = Math.round(sy - 78 * zoom - boxH - t * 6);
      const radius = 6;

      // Warm parchment-toned bubble with dark charcoal border & pointer tail
      ctx.fillStyle = "rgba(25, 22, 18, 0.88)";
      ctx.strokeStyle = "rgba(226, 196, 132, 0.78)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx + radius, by);
      ctx.lineTo(bx + boxW - radius, by);
      ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + radius);
      ctx.lineTo(bx + boxW, by + boxH - radius);
      ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - radius, by + boxH);
      ctx.lineTo(sx + 5, by + boxH);
      ctx.lineTo(sx, by + boxH + 6);
      ctx.lineTo(sx - 5, by + boxH);
      ctx.lineTo(bx + radius, by + boxH);
      ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - radius);
      ctx.lineTo(bx, by + radius);
      ctx.quadraticCurveTo(bx, by, bx + radius, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f5e9cf";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], Math.round(sx), by + padY + li * lineHeight);
      }
      ctx.restore();
    }
  }

  // Ambient daylight/twilight glaze & lighting-tuned edge vignette
  if (palette.atmosphereGlaze) {
    ctx.fillStyle = palette.atmosphereGlaze;
    ctx.fillRect(0, 0, vw, vh);
  }
  if (palette.vignetteAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = palette.vignetteAlpha;
    ctx.drawImage(getVignetteCanvas(vw, vh), 0, 0, vw, vh);
    ctx.restore();
  }
}

function drawCombatProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ActiveProjectile,
  camera: CameraState,
  vw: number,
  vh: number,
  zoom: number
): void {
  const from = gridToScreen(proj.fromGx, proj.fromGy, camera, vw, vh);
  const to = gridToScreen(proj.toGx, proj.toGy, camera, vw, vh);
  const fx0 = from.sx;
  const fy0 = from.sy - 34 * zoom;
  const fx1 = to.sx;
  const fy1 = to.sy - 30 * zoom;
  const t = proj.progress;
  const arcLift = Math.sin(t * Math.PI) * proj.arcHeightPx * zoom;
  const px = fx0 + (fx1 - fx0) * t;
  const py = fy0 + (fy1 - fy0) * t - arcLift;

  const tailT = Math.max(0, t - (proj.style === "crossbow_bolt" ? 0.24 : 0.34));
  const tailLift = Math.sin(tailT * Math.PI) * proj.arcHeightPx * zoom;
  const tx = fx0 + (fx1 - fx0) * tailT;
  const ty = fy0 + (fy1 - fy0) * tailT - tailLift;
  const angle = Math.atan2(py - ty || fy1 - fy0, px - tx || fx1 - fx0);

  ctx.save();
  if (proj.style === "crossbow_bolt") {
    // Crisp speed streak + metallic bolt shaft & golden fletching
    ctx.strokeStyle = "rgba(255, 240, 196, 0.55)";
    ctx.lineWidth = Math.max(1.4, 2.2 * zoom);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.translate(Math.floor(px), Math.floor(py));
    ctx.rotate(angle);
    // Shaft
    ctx.strokeStyle = "#cfd8e3";
    ctx.lineWidth = Math.max(1.8, 2.6 * zoom);
    ctx.beginPath();
    ctx.moveTo(-12 * zoom, 0);
    ctx.lineTo(7 * zoom, 0);
    ctx.stroke();
    // Steel broadhead tip
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(10 * zoom, 0);
    ctx.lineTo(4 * zoom, -3 * zoom);
    ctx.lineTo(4 * zoom, 3 * zoom);
    ctx.closePath();
    ctx.fill();
    // Fletching
    ctx.strokeStyle = "#f2c15a";
    ctx.lineWidth = Math.max(1.2, 1.6 * zoom);
    ctx.beginPath();
    ctx.moveTo(-10 * zoom, 0);
    ctx.lineTo(-14 * zoom, -3.5 * zoom);
    ctx.moveTo(-10 * zoom, 0);
    ctx.lineTo(-14 * zoom, 3.5 * zoom);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Luminous trail for elemental / arcane projectiles
  ctx.strokeStyle = proj.trailColor;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = Math.max(2, (proj.style === "blight_dart" ? 3 : 4.2) * zoom);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(px, py);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const spriteImg = proj.spriteKey ? getAsset(proj.spriteKey) : null;
  if (spriteImg) {
    const size = Math.floor(
      (proj.style === "lantern_bolt" ? 38 : 46) * zoom
    );
    const half = Math.floor(size / 2);
    ctx.translate(Math.floor(px), Math.floor(py));
    ctx.rotate(angle);
    ctx.drawImage(spriteImg, -half, -half, size, size);
    if (proj.style === "lantern_bolt") {
      // Spectral teal core glow over lantern wisp bolt
      ctx.fillStyle = "rgba(130, 255, 246, 0.72)";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(3, 5.5 * zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Procedural glowing core fallback (used for blight_dart, arcane_orb, or unloaded sprites)
  ctx.fillStyle = proj.color;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, 5.2 * zoom), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(px, py, Math.max(1.6, 2.5 * zoom), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCombatVfxBurst(
  ctx: CanvasRenderingContext2D,
  burst: ActiveVfxBurst,
  camera: CameraState,
  vw: number,
  vh: number,
  zoom: number,
  hw: number,
  hh: number
): void {
  const t = burst.progress;
  const alpha = Math.max(0, 1 - t * t);
  const to = gridToScreen(burst.gx, burst.gy, camera, vw, vh);
  const from = gridToScreen(burst.fromGx, burst.fromGy, camera, vw, vh);
  const impactAngle = Math.atan2(to.sy - from.sy, to.sx - from.sx);
  const cx = to.sx;
  const cy = to.sy - 30 * zoom;
  const primaryImg = burst.spriteKey ? getAsset(burst.spriteKey) : null;
  const accentImg = burst.accentSpriteKey
    ? getAsset(burst.accentSpriteKey)
    : null;

  ctx.save();

  // 1. Sprite-based VFX layer (all public/assets/vfx/*.png sprites)
  if (primaryImg) {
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
      const half = Math.floor(span / 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(Math.floor(to.sx), Math.floor(to.sy - 6 * zoom));
      ctx.scale(1, 0.56);
      ctx.drawImage(primaryImg, -half, -half, span, span);
      ctx.restore();
    } else if (burst.style === "heal_shimmer" || burst.style === "summon_ring") {
      const size = Math.floor((52 + t * 22) * zoom);
      const half = Math.floor(size / 2);
      const drawY = Math.floor(to.sy - (26 + t * 34) * zoom - half);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(primaryImg, Math.floor(to.sx - half), drawY, size, size);
      ctx.restore();
    } else if (burst.style === "ward_shield") {
      const size = Math.floor((48 + t * 32) * zoom);
      const half = Math.floor(size / 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        primaryImg,
        Math.floor(to.sx - half),
        Math.floor(to.sy - 36 * zoom - half),
        size,
        size
      );
      ctx.restore();
    } else if (burst.style === "blight_burst") {
      const size = Math.floor((42 + t * 34) * zoom);
      const half = Math.floor(size / 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        primaryImg,
        Math.floor(to.sx - half),
        Math.floor(to.sy - size + 6 * zoom),
        size,
        size
      );
      ctx.restore();
    } else {
      // fire_burst, ash_shockwave, boss_cleave
      const size = Math.floor((38 + t * 58) * zoom);
      const half = Math.floor(size / 2);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.drawImage(primaryImg, Math.floor(cx - half), Math.floor(cy - half), size, size);
      ctx.restore();
    }
  }

  if (accentImg) {
    const size = Math.floor((36 + t * 52) * zoom);
    const half = Math.floor(size / 2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - t) * 0.85);
    ctx.drawImage(accentImg, Math.floor(cx - half), Math.floor(cy - half), size, size);
    ctx.restore();
  }

  // 2. Procedural combat arcs, shockwaves, and fallback accents
  if (
    burst.style === "melee_slash" ||
    burst.style === "metallic_sparks" ||
    burst.style === "boss_cleave" ||
    burst.style === "boss_arcane_ash"
  ) {
    const isBoss =
      burst.style === "boss_cleave" || burst.style === "boss_arcane_ash";
    const radius = (isBoss ? 30 : 22) * zoom;
    const sweepStart = impactAngle - Math.PI * 0.65 + t * 0.45;
    const sweepEnd = impactAngle + Math.PI * 0.35 + t * 0.45;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = Math.max(2, (isBoss ? 5.2 : 3.2) * zoom * (1 - t * 0.45));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, sweepStart, sweepEnd);
    ctx.stroke();

    if (isBoss || burst.style === "metallic_sparks") {
      ctx.strokeStyle = burst.secondaryColor;
      ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.72, sweepStart + 0.15, sweepEnd - 0.1);
      ctx.stroke();
    }
  } else if (burst.style === "claw_slash") {
    // Triple diagonal claw marks across target
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = Math.max(1.6, 2.6 * zoom * (1 - t * 0.35));
    ctx.lineCap = "round";
    for (let s = -1; s <= 1; s++) {
      const off = s * 6 * zoom;
      const len = (10 + t * 14) * zoom;
      ctx.beginPath();
      ctx.moveTo(cx - len + off, cy - len * 0.7 + off * 0.5);
      ctx.lineTo(cx + len + off, cy + len * 0.7 + off * 0.5);
      ctx.stroke();
    }
  } else if (burst.style === "bolt_impact") {
    // Crisp piercing star burst
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = Math.max(1.5, 2.4 * zoom);
    const r = (6 + t * 18) * zoom;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r * 0.75);
    ctx.lineTo(cx, cy + r * 0.75);
    ctx.stroke();
  } else if (
    burst.style === "ash_shockwave" ||
    burst.style === "dust_impact"
  ) {
    const expand = 0.45 + t * (burst.style === "ash_shockwave" ? 1.35 : 0.95);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = Math.max(1.8, 3.4 * zoom * (1 - t * 0.4));
    ctx.beginPath();
    ctx.ellipse(
      to.sx,
      to.sy,
      hw * expand,
      hh * expand,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    if (burst.style === "ash_shockwave") {
      ctx.strokeStyle = burst.secondaryColor;
      ctx.lineWidth = Math.max(1.2, 2 * zoom);
      ctx.beginPath();
      ctx.ellipse(
        to.sx,
        to.sy,
        hw * expand * 0.65,
        hh * expand * 0.65,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
  } else if (!primaryImg) {
    // Procedural fallback when spell/heal/ward/summon PNG is not yet loaded
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = Math.max(1.6, 2.8 * zoom);
    const rx = (14 + t * (burst.aoeRadius > 0 ? hw * 1.4 : 20)) * zoom;
    const ry = rx * 0.52;
    ctx.beginPath();
    ctx.ellipse(to.sx, to.sy - 12 * zoom, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCombatParticle(
  ctx: CanvasRenderingContext2D,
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

  ctx.save();
  ctx.globalAlpha = particle.alpha;
  ctx.fillStyle = particle.color;
  ctx.fillRect(
    Math.floor(px - size / 2),
    Math.floor(py - size / 2),
    Math.ceil(size),
    Math.ceil(size)
  );
  ctx.restore();
}

function drawCombatPopup(
  ctx: CanvasRenderingContext2D,
  ft: FloatingCombatPopup,
  camera: CameraState,
  vw: number,
  vh: number,
  zoom: number
): void {
  if (ft.alpha <= 0.01) return;
  const { sx, sy } = gridToScreen(ft.gx, ft.gy, camera, vw, vh);
  const fontSize = Math.round(
    (ft.kind === "crit" ? 16 : 14) * Math.max(0.95, zoom)
  );
  const px = sx + ft.jitterPx * zoom;
  const py = sy - 98 * zoom - ft.risePx * zoom;

  ctx.save();
  ctx.globalAlpha = ft.alpha;
  ctx.translate(Math.round(px), Math.round(py));
  ctx.scale(ft.scale, ft.scale);
  ctx.font = `900 ${fontSize}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.lineWidth = Math.max(4, Math.round(4.5 * Math.max(0.95, zoom)));
  ctx.strokeStyle = "#060608";
  ctx.fillStyle = "#060608";
  ctx.fillText(ft.text, 1, 2);
  ctx.strokeText(ft.text, 0, 0);
  ctx.fillStyle = ft.color;
  ctx.fillText(ft.text, 0, 0);
  ctx.restore();
}
