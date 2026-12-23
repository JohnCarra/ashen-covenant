import {
  isInBounds,
  manhattanDistance,
  type Position,
} from "../core/grid";
import type {
  GameSessionState,
  ReachableTile,
  SurfaceType,
  ZoneProp,
} from "../core/session";
import type { SkillDefinition, SkillVfx } from "../core/skills";
import {
  FIRE_BURST_VFX_KEY,
  WALL_TILE_KEYS,
  getAsset,
  getFloorTileKey,
  getPropAssetKey,
  getVfxAssetKey,
  selectWallDrawSpecs,
} from "./assetLoader";
import {
  HALF_TILE_H,
  HALF_TILE_W,
  gridToScreen,
  type CameraState,
} from "./isoProjection";
import {
  drawIsometricFigure,
  getFigureBarHeight,
  inferFigureKind,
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
  readonly armedSkill: SkillDefinition | null;
  readonly skillTargetTileKeys: ReadonlySet<string>;
  readonly skillTargetUnitIds: ReadonlySet<string>;
  readonly hoveredTile: Position | null;
  readonly walkPath: readonly Position[];
  readonly unitRenderPos: ReadonlyMap<string, Position>;
  readonly actionAnimByUnitId?: ReadonlyMap<string, ActionAnimState>;
  readonly spellVfx: readonly SpellVfxEvent[];
  readonly floatingTexts: readonly FloatingText[];
  readonly timeSeconds: number;
  readonly nowMs: number;
}

const WALL_HEIGHT = 44;
const TILE_IMG_SCALE = HALF_TILE_W / 32; // 72 / 64 = 1.125
const WALL_IMG_SCALE = HALF_TILE_W / 48; // 36 / 48 = 0.75

function traceDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function drawFloorTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  gx: number,
  gy: number,
  surface: SurfaceType,
  time: number,
  isExit: boolean,
  isDoorway: boolean
): void {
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

    if (isExit) {
      const pulse = 0.24 + Math.sin(time * 3.5) * 0.1;
      ctx.fillStyle = `rgba(88, 196, 122, ${pulse})`;
      traceDiamond(ctx, cx, cy, hw * 0.9, hh * 0.9);
      ctx.fill();
      ctx.strokeStyle = "#8ce8a5";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    return;
  }

  const hash = (gx * 37 + gy * 17) & 7;

  if (surface === "water") {
    const wave = Math.sin(time * 2.4 + gx * 0.9 + gy * 0.6) * 0.08;
    ctx.fillStyle = `rgb(${26 + Math.round(wave * 40)}, ${52 + Math.round(wave * 55)}, ${66 + Math.round(wave * 60)})`;
  } else if (surface === "ash") {
    ctx.fillStyle = hash % 2 === 0 ? "#2c2927" : "#252220";
  } else if (surface === "flagstone") {
    ctx.fillStyle = (gx + gy) % 2 === 0 ? "#3c3b3a" : "#363533";
  } else {
    ctx.fillStyle = (gx + gy) % 2 === 0 ? "#302e2d" : "#2b2928";
  }

  traceDiamond(ctx, cx, cy, hw, hh);
  ctx.fill();

  ctx.strokeStyle =
    surface === "water"
      ? "rgba(110, 185, 200, 0.22)"
      : "rgba(14, 12, 10, 0.38)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (surface === "water") {
    ctx.strokeStyle = "rgba(155, 225, 240, 0.24)";
    ctx.beginPath();
    const ox = Math.sin(time * 1.8 + gy) * hw * 0.2;
    ctx.moveTo(cx - hw * 0.28 + ox, cy);
    ctx.lineTo(cx + hw * 0.22 + ox, cy);
    ctx.stroke();
  } else if (surface === "cobblestone" && hash < 4) {
    ctx.strokeStyle = "rgba(255, 242, 220, 0.05)";
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.35, cy);
    ctx.lineTo(cx, cy - hh * 0.35);
    ctx.lineTo(cx + hw * 0.35, cy);
    ctx.stroke();
  } else if (surface === "ash" && hash === 2) {
    ctx.fillStyle = "rgba(220, 118, 45, 0.35)";
    ctx.beginPath();
    ctx.arc(cx + 3, cy + 1, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isDoorway) {
    ctx.fillStyle = "rgba(125, 92, 54, 0.42)";
    traceDiamond(ctx, cx, cy, hw * 0.85, hh * 0.85);
    ctx.fill();
  }

  if (isExit) {
    const pulse = 0.28 + Math.sin(time * 3.5) * 0.1;
    ctx.fillStyle = `rgba(88, 196, 122, ${pulse})`;
    traceDiamond(ctx, cx, cy, hw * 0.92, hh * 0.92);
    ctx.fill();
    ctx.strokeStyle = "#8ce8a5";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawWallImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  key: string,
  cx: number,
  cy: number,
  zoom: number,
  flipX: boolean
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
  const drawY = Math.floor(cy - anchorY * s);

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

function drawWallBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  zoom: number,
  isPillar: boolean,
  dimmed: boolean,
  neighbors?: { n: boolean; s: boolean; w: boolean; e: boolean; seFloor: boolean }
): void {
  if (isPillar) {
    const pillarImg = getAsset(getPropAssetKey("pillar"));
    if (pillarImg) {
      const s = TILE_IMG_SCALE * zoom;
      const drawW = Math.max(1, Math.ceil(pillarImg.width * s));
      const drawH = Math.max(1, Math.ceil(pillarImg.height * s));
      if (dimmed) ctx.globalAlpha = 0.45;
      ctx.drawImage(
        pillarImg,
        Math.floor(cx - drawW / 2),
        Math.floor(cy - 54 * s),
        drawW,
        drawH
      );
      if (dimmed) ctx.globalAlpha = 1;
      return;
    }
  } else if (neighbors) {
    const specs = selectWallDrawSpecs(neighbors);
    const firstImg = getAsset(specs[0].key);
    if (firstImg) {
      if (dimmed) ctx.globalAlpha = 0.45;
      drawWallImage(ctx, firstImg, specs[0].key, cx, cy, zoom, specs[0].flipX);
      for (let i = 1; i < specs.length; i++) {
        const extra = getAsset(specs[i].key);
        if (extra) {
          drawWallImage(ctx, extra, specs[i].key, cx, cy, zoom, specs[i].flipX);
        }
      }
      if (dimmed) ctx.globalAlpha = 1;
      return;
    }
  }

  const h = (isPillar ? WALL_HEIGHT * 1.12 : WALL_HEIGHT) * zoom;
  const s = isPillar ? 0.66 : 1.0;
  const w = hw * s;
  const d = hh * s;

  // Left shaded masonry face
  ctx.fillStyle = isPillar ? "#3c3b3d" : "#2f323b";
  ctx.beginPath();
  ctx.moveTo(cx - w, cy);
  ctx.lineTo(cx, cy + d);
  ctx.lineTo(cx, cy + d - h);
  ctx.lineTo(cx - w, cy - h);
  ctx.closePath();
  ctx.fill();

  // Right deeper shadow face
  ctx.fillStyle = isPillar ? "#2e2e30" : "#23262e";
  ctx.beginPath();
  ctx.moveTo(cx, cy + d);
  ctx.lineTo(cx + w, cy);
  ctx.lineTo(cx + w, cy - h);
  ctx.lineTo(cx, cy + d - h);
  ctx.closePath();
  ctx.fill();

  // Mortar courses
  ctx.strokeStyle = "rgba(0, 0, 0, 0.3)";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 2; i++) {
    const off = (h * i) / 3;
    ctx.beginPath();
    ctx.moveTo(cx - w, cy - off);
    ctx.lineTo(cx, cy + d - off);
    ctx.lineTo(cx + w, cy - off);
    ctx.stroke();
  }

  // Lit top cap
  ctx.fillStyle = isPillar ? "#5c5955" : "#4b505d";
  traceDiamond(ctx, cx, cy - h, w, d);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 240, 210, 0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (isPillar) {
    ctx.strokeStyle = "#8a7554";
    ctx.lineWidth = Math.max(1.5, 2 * zoom);
    ctx.beginPath();
    ctx.moveTo(cx - w, cy - h * 0.55);
    ctx.lineTo(cx, cy + d - h * 0.55);
    ctx.lineTo(cx + w, cy - h * 0.55);
    ctx.stroke();
  }

  if (dimmed) {
    ctx.fillStyle = "rgba(6, 7, 10, 0.58)";
    ctx.beginPath();
    ctx.moveTo(cx, cy - d - h);
    ctx.lineTo(cx + w, cy - h);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - w, cy);
    ctx.lineTo(cx - w, cy - h);
    ctx.closePath();
    ctx.fill();
  }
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
      const flick = 0.85 + Math.sin(time * 8 + phase) * 0.15;
      const glow = ctx.createRadialGradient(
        cx,
        cy - 36 * zoom,
        2,
        cx,
        cy - 36 * zoom,
        52 * zoom
      );
      glow.addColorStop(0, `rgba(255, 168, 68, ${0.3 * flick})`);
      glow.addColorStop(0.5, `rgba(220, 112, 34, ${0.1 * flick})`);
      glow.addColorStop(1, "rgba(220, 112, 34, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy - 36 * zoom, 52 * zoom, 0, Math.PI * 2);
      ctx.fill();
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

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);

  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(0, 1, 10, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#353942";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-7, 1);
  ctx.lineTo(-3, -12);
  ctx.moveTo(7, 1);
  ctx.lineTo(3, -12);
  ctx.moveTo(0, 3);
  ctx.lineTo(0, -12);
  ctx.stroke();

  ctx.fillStyle = "#2b2f38";
  ctx.beginPath();
  ctx.ellipse(0, -12, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (visible) {
    const flick = Math.sin(time * 8 + phase) * 1.6;
    const glow = ctx.createRadialGradient(0, -16, 2, 0, -16, 54);
    glow.addColorStop(0, "rgba(255, 168, 68, 0.34)");
    glow.addColorStop(0.5, "rgba(220, 112, 34, 0.12)");
    glow.addColorStop(1, "rgba(220, 112, 34, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -16, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ff8c2b";
    ctx.beginPath();
    ctx.moveTo(-6, -13);
    ctx.quadraticCurveTo(-2, -26 + flick, 0, -28 + flick);
    ctx.quadraticCurveTo(3, -24 - flick, 6, -13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffe58f";
    ctx.beginPath();
    ctx.moveTo(-3, -13);
    ctx.quadraticCurveTo(0, -21 + flick * 0.6, 3, -13);
    ctx.closePath();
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
      const aura = ctx.createRadialGradient(
        cx,
        cy - 34 * zoom,
        2,
        cx,
        cy - 34 * zoom,
        46 * zoom
      );
      aura.addColorStop(0, `rgba(88, 224, 212, ${pulse * 0.48})`);
      aura.addColorStop(0.5, `rgba(148, 108, 240, ${pulse * 0.24})`);
      aura.addColorStop(1, "rgba(74, 212, 205, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy - 34 * zoom, 46 * zoom, 0, Math.PI * 2);
      ctx.fill();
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

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(0, 2, 14, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#4d4c52";
  ctx.fillRect(-10, -18, 20, 19);
  ctx.fillStyle = "#696770";
  ctx.beginPath();
  ctx.ellipse(0, -18, 12, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#2b2a30";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-10, -18, 20, 19);

  if (!drained && visible) {
    const pulse = 0.68 + Math.sin(time * 4.2) * 0.25;
    const aura = ctx.createRadialGradient(0, -29, 2, 0, -29, 44);
    aura.addColorStop(0, `rgba(182, 118, 255, ${pulse * 0.65})`);
    aura.addColorStop(0.45, `rgba(74, 212, 205, ${pulse * 0.35})`);
    aura.addColorStop(1, "rgba(74, 212, 205, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -29, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = drained ? "#2e2e36" : "#8b46d9";
  ctx.beginPath();
  ctx.roundRect(-5, -36, 10, 16, 4);
  ctx.fill();
  ctx.strokeStyle = drained ? "#5d5c66" : "#a8fff8";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (!drained) {
    ctx.fillStyle = "#cffffb";
    ctx.fillRect(-2, -33, 2, 10);
  }

  ctx.fillStyle = drained ? "#5a5347" : "#d8b058";
  ctx.fillRect(-6, -38, 12, 3);

  ctx.restore();
}

function drawExitArch(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  time: number
): void {
  const img = getAsset(getPropAssetKey("exit_archway"));
  if (img) {
    const pulse = 0.28 + Math.sin(time * 3.0) * 0.12;
    const glow = ctx.createRadialGradient(
      cx,
      cy - 28 * zoom,
      4,
      cx,
      cy - 28 * zoom,
      48 * zoom
    );
    glow.addColorStop(0, `rgba(116, 232, 148, ${pulse})`);
    glow.addColorStop(1, "rgba(116, 232, 148, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy - 28 * zoom, 48 * zoom, 0, Math.PI * 2);
    ctx.fill();

    const s = 1.25 * zoom;
    const drawW = Math.max(1, Math.ceil(img.width * s));
    const drawH = Math.max(1, Math.ceil(img.height * s));
    ctx.drawImage(
      img,
      Math.floor(cx - 21 * s),
      Math.floor(cy - 52 * s),
      drawW,
      drawH
    );

    ctx.fillStyle = "#d9ffe3";
    ctx.font = "bold 9px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("GATE", Math.floor(cx), Math.floor(cy - 58 * s));
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);

  const pulse = 0.35 + Math.sin(time * 3.0) * 0.14;
  const glow = ctx.createRadialGradient(0, -22, 4, 0, -22, 46);
  glow.addColorStop(0, `rgba(116, 232, 148, ${pulse})`);
  glow.addColorStop(1, "rgba(116, 232, 148, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -22, 46, 0, Math.PI * 2);
  ctx.fill();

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
  ctx.fillText("GATE", 0, -42);
  ctx.restore();
}

interface DepthDrawable {
  readonly sortKey: number;
  readonly draw: () => void;
}

export const MAX_CANVAS_BACKING_DIM = 8192;

export function renderIsometricCanvas(
  canvas: HTMLCanvasElement,
  session: GameSessionState,
  options: IsoRenderOptions
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const vw = Math.max(1, Math.round(window.innerWidth || 1280));
  const vh = Math.max(1, Math.round(window.innerHeight || 720));
  const rawDpr = Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
    ? window.devicePixelRatio
    : 1;
  const maxDprByBounds = Math.min(
    MAX_CANVAS_BACKING_DIM / vw,
    MAX_CANVAS_BACKING_DIM / vh
  );
  const dpr = Math.max(0.5, Math.min(rawDpr, 2, maxDprByBounds));

  const targetWidth = Math.max(1, Math.min(MAX_CANVAS_BACKING_DIM, Math.round(vw * dpr)));
  const targetHeight = Math.max(1, Math.min(MAX_CANVAS_BACKING_DIM, Math.round(vh * dpr)));

  if (canvas.width !== targetWidth) {
    canvas.width = targetWidth;
  }
  if (canvas.height !== targetHeight) {
    canvas.height = targetHeight;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.save();

  const bg = ctx.createRadialGradient(
    vw / 2,
    vh / 2,
    vw * 0.1,
    vw / 2,
    vh / 2,
    Math.max(vw, vh) * 0.72
  );
  bg.addColorStop(0, "#12141a");
  bg.addColorStop(1, "#050608");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, vw, vh);

  const { grid } = session.combat;
  const { camera, timeSeconds } = options;
  const hw = HALF_TILE_W * camera.zoom;
  const hh = HALF_TILE_H * camera.zoom;

  const propsByKey = new Map<string, ZoneProp[]>();
  const doorwaySet = new Set<string>();
  for (const prop of session.props) {
    const k = `${prop.position.x},${prop.position.y}`;
    if (prop.type === "doorway") {
      doorwaySet.add(k);
    } else {
      const list = propsByKey.get(k) ?? [];
      list.push(prop);
      propsByKey.set(k, list);
    }
  }

  // Layer 1: Ground floor diamonds
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const vis = session.fog[y]?.[x] ?? 0;
      if (vis === 0) continue;

      if (grid.tiles[y][x] === "wall") {
        const keyWall = `${x},${y}`;
        const hasPillar =
          propsByKey.get(keyWall)?.some((p) => p.type === "pillar") ?? false;
        if (!hasPillar) continue;
      }

      const { sx, sy } = gridToScreen(x, y, camera, vw, vh);
      if (sx < -hw * 2 || sx > vw + hw * 2 || sy < -hh * 4 || sy > vh + hh * 4) {
        continue;
      }

      const key = `${x},${y}`;
      const isExit = x === session.exitTile.x && y === session.exitTile.y;
      drawFloorTile(
        ctx,
        sx,
        sy,
        hw,
        hh,
        x,
        y,
        session.surfaces[y]?.[x] ?? "cobblestone",
        timeSeconds,
        isExit,
        doorwaySet.has(key)
      );

      if (vis === 1) {
        ctx.fillStyle = "rgba(6, 7, 10, 0.56)";
        traceDiamond(ctx, sx, sy, hw, hh);
        ctx.fill();
      }
    }
  }

  // Layer 2: Tile highlights (move tiles OR armed skill targeting + AoE preview)
  const armedSkill = options.armedSkill;
  if (!armedSkill) {
    for (const tile of options.reachableTiles) {
      if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) continue;
      const { sx, sy } = gridToScreen(tile.x, tile.y, camera, vw, vh);
      traceDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
      ctx.fillStyle = "rgba(59, 186, 178, 0.22)";
      ctx.fill();
      ctx.strokeStyle = "rgba(96, 224, 215, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  } else {
    const isHeal = armedSkill.targetType === "ally";
    const isAoe = armedSkill.targetType === "tile_aoe";
    const fill = isHeal
      ? "rgba(86, 214, 134, 0.26)"
      : isAoe
        ? "rgba(176, 108, 255, 0.22)"
        : "rgba(232, 82, 82, 0.26)";
    const stroke = isHeal
      ? "rgba(126, 240, 168, 0.85)"
      : isAoe
        ? "rgba(206, 152, 255, 0.72)"
        : "rgba(255, 118, 118, 0.85)";

    for (const key of options.skillTargetTileKeys) {
      const [xs, ys] = key.split(",");
      const tx = Number(xs);
      const ty = Number(ys);
      if ((session.fog[ty]?.[tx] ?? 0) === 0) continue;
      const { sx, sy } = gridToScreen(tx, ty, camera, vw, vh);
      traceDiamond(ctx, sx, sy, hw * 0.9, hh * 0.9);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    if (
      isAoe &&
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

  for (const step of options.walkPath) {
    const { sx, sy } = gridToScreen(step.x, step.y, camera, vw, vh);
    ctx.fillStyle = "rgba(235, 200, 118, 0.55)";
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(2, 3 * camera.zoom), 0, Math.PI * 2);
    ctx.fill();
  }

  if (
    options.hoveredTile &&
    (session.fog[options.hoveredTile.y]?.[options.hoveredTile.x] ?? 0) > 0
  ) {
    const { sx, sy } = gridToScreen(
      options.hoveredTile.x,
      options.hoveredTile.y,
      camera,
      vw,
      vh
    );
    traceDiamond(ctx, sx, sy, hw * 0.94, hh * 0.94);
    ctx.strokeStyle = "rgba(245, 222, 166, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Layer 3: Strict painter's order (x + y ascending)
  const drawables: DepthDrawable[] = [];
  const attackableSet = new Set(options.attackableIds);

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (grid.tiles[y][x] !== "wall") continue;
      const vis = session.fog[y]?.[x] ?? 0;
      if (vis === 0) continue;

      const { sx, sy } = gridToScreen(x, y, camera, vw, vh);
      if (sx < -hw * 2 || sx > vw + hw * 2 || sy < -hh * 6 || sy > vh + hh * 6) {
        continue;
      }

      const key = `${x},${y}`;
      const isPillar =
        propsByKey.get(key)?.some((p) => p.type === "pillar") ?? false;
      const isStructuralWall = (wx: number, wy: number): boolean => {
        if (!isInBounds(grid, { x: wx, y: wy })) return false;
        if (grid.tiles[wy][wx] !== "wall") return false;
        return !(
          propsByKey.get(`${wx},${wy}`)?.some((p) => p.type === "pillar") ??
          false
        );
      };
      const neighbors = {
        n: isStructuralWall(x, y - 1),
        s: isStructuralWall(x, y + 1),
        w: isStructuralWall(x - 1, y),
        e: isStructuralWall(x + 1, y),
        seFloor:
          isInBounds(grid, { x: x + 1, y: y + 1 }) &&
          grid.tiles[y + 1][x + 1] !== "wall",
      };
      drawables.push({
        sortKey: x + y + 0.01,
        draw: () =>
          drawWallBlock(
            ctx,
            sx,
            sy,
            hw,
            hh,
            camera.zoom,
            isPillar,
            vis === 1,
            neighbors
          ),
      });
    }
  }

  for (const prop of session.props) {
    if (prop.type === "pillar" || prop.type === "doorway") continue;
    const vis = session.fog[prop.position.y]?.[prop.position.x] ?? 0;
    if (vis === 0) continue;

    const { sx, sy } = gridToScreen(
      prop.position.x,
      prop.position.y,
      camera,
      vw,
      vh
    );
    if (prop.type === "brazier") {
      drawables.push({
        sortKey: prop.position.x + prop.position.y + 0.25,
        draw: () =>
          drawBrazier(
            ctx,
            sx,
            sy,
            camera.zoom,
            timeSeconds,
            vis === 2,
            prop.position.x * 1.7 + prop.position.y
          ),
      });
    } else if (prop.type === "vial_pedestal") {
      const drained =
        prop.flagId !== undefined && session.factions.flags[prop.flagId] === true;
      drawables.push({
        sortKey: prop.position.x + prop.position.y + 0.3,
        draw: () =>
          drawVialPedestal(
            ctx,
            sx,
            sy,
            camera.zoom,
            timeSeconds,
            drained,
            vis === 2
          ),
      });
    }
  }

  const exitVis = session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0;
  if (exitVis > 0) {
    const { sx, sy } = gridToScreen(
      session.exitTile.x,
      session.exitTile.y,
      camera,
      vw,
      vh
    );
    drawables.push({
      sortKey: session.exitTile.x + session.exitTile.y + 0.2,
      draw: () => drawExitArch(ctx, sx, sy, camera.zoom, timeSeconds),
    });
  }

  for (const npc of session.npcs) {
    const vis = session.fog[npc.position.y]?.[npc.position.x] ?? 0;
    if (vis === 0) continue;
    const { sx, sy } = gridToScreen(
      npc.position.x,
      npc.position.y,
      camera,
      vw,
      vh
    );
    drawables.push({
      sortKey: npc.position.x + npc.position.y + 0.4,
      draw: () => {
        ctx.save();
        if (vis === 1) ctx.globalAlpha = 0.55;
        drawIsometricFigure(
          ctx,
          inferFigureKind(npc.name, { isNpc: true }),
          sx,
          sy,
          camera.zoom,
          "se",
          timeSeconds
        );
        ctx.restore();
      },
    });
  }

  for (const unit of session.combat.units) {
    const renderPos = options.unitRenderPos.get(unit.id) ?? unit.position;
    const tileVis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
    if (unit.faction === "enemy" && unit.hp > 0 && tileVis !== 2) {
      continue;
    }
    if (tileVis === 0) continue;

    const { sx, sy } = gridToScreen(renderPos.x, renderPos.y, camera, vw, vh);
    if (unit.hp <= 0) {
      drawables.push({
        sortKey: renderPos.x + renderPos.y + 0.05,
        draw: () => {
          ctx.save();
          ctx.fillStyle = "rgba(84, 76, 68, 0.58)";
          ctx.beginPath();
          ctx.ellipse(
            sx,
            sy,
            12 * camera.zoom,
            6 * camera.zoom,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();
        },
      });
      continue;
    }

    const isSelected = unit.id === session.selectedUnitId;
    const isSkillTarget =
      armedSkill !== null && options.skillTargetUnitIds.has(unit.id);
    const inAoePreview =
      armedSkill !== null &&
      armedSkill.targetType === "tile_aoe" &&
      unit.faction === "enemy" &&
      options.hoveredTile !== null &&
      options.skillTargetTileKeys.has(
        `${options.hoveredTile.x},${options.hoveredTile.y}`
      ) &&
      manhattanDistance(unit.position, options.hoveredTile) <=
        armedSkill.aoeRadius;
    const isAttackable =
      armedSkill === null
        ? attackableSet.has(unit.id)
        : armedSkill.targetType !== "ally" && (isSkillTarget || inAoePreview);
    const isHealable =
      armedSkill !== null &&
      armedSkill.targetType === "ally" &&
      isSkillTarget;
    const facing = session.facingByUnitId[unit.id] ?? "se";
    const kind = inferFigureKind(unit.name, {
      isPlayer: unit.isPlayer,
      playerClassId: session.playerClassId,
    });
    const actionAnim = options.actionAnimByUnitId?.get(unit.id);
    const isActing =
      actionAnim !== undefined &&
      options.nowMs >= actionAnim.startedAt &&
      options.nowMs - actionAnim.startedAt <= actionAnim.durationMs;

    drawables.push({
      sortKey: renderPos.x + renderPos.y + 0.45,
      draw: () => {
        if (isHealable) {
          const pulse = 0.7 + Math.sin(timeSeconds * 6) * 0.28;
          ctx.save();
          ctx.strokeStyle = `rgba(116, 238, 158, ${pulse})`;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.ellipse(
            sx,
            sy,
            20 * camera.zoom,
            10 * camera.zoom,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        } else if (isSelected) {
          ctx.save();
          ctx.strokeStyle = "#62e6de";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(
            sx,
            sy,
            18 * camera.zoom,
            9 * camera.zoom,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        } else if (isAttackable) {
          const pulse = 0.65 + Math.sin(timeSeconds * 6) * 0.3;
          ctx.save();
          ctx.strokeStyle = inAoePreview
            ? `rgba(226, 132, 255, ${pulse})`
            : `rgba(245, 92, 92, ${pulse})`;
          ctx.lineWidth = inAoePreview ? 3.2 : 2.6;
          ctx.beginPath();
          ctx.ellipse(
            sx,
            sy,
            19 * camera.zoom,
            9.5 * camera.zoom,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        }

        drawIsometricFigure(
          ctx,
          kind,
          sx,
          sy,
          camera.zoom,
          facing,
          timeSeconds,
          isActing
        );

        const barW = Math.round(30 * camera.zoom);
        const barH = Math.max(3, Math.round(4 * camera.zoom));
        const barOffsetY = getFigureBarHeight(kind);
        const barY = Math.floor(sy - barOffsetY * camera.zoom);
        const barX = Math.floor(sx - barW / 2);
        const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
        ctx.fillStyle = "rgba(0,0,0,0.78)";
        ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        ctx.fillStyle = unit.faction === "enemy" ? "#df5b5b" : "#62c97a";
        ctx.fillRect(barX, barY, Math.floor(barW * hpRatio), barH);

        if ((unit.bonusDamageTaken ?? 0) > 0) {
          const pulse = 0.72 + Math.sin(timeSeconds * 8) * 0.25;
          const badgeX = sx + barW / 2 + 6 * camera.zoom;
          const badgeY = barY + barH / 2;
          ctx.save();
          ctx.fillStyle = `rgba(204, 128, 255, ${pulse})`;
          ctx.strokeStyle = "#2b123d";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(badgeX, badgeY - 4.5 * camera.zoom);
          ctx.lineTo(badgeX + 4 * camera.zoom, badgeY);
          ctx.lineTo(badgeX, badgeY + 4.5 * camera.zoom);
          ctx.lineTo(badgeX - 4 * camera.zoom, badgeY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        if ((unit.bonusArmor ?? 0) > 0) {
          const pulse = 0.78 + Math.sin(timeSeconds * 5) * 0.2;
          const badgeX = sx - barW / 2 - 6 * camera.zoom;
          const badgeY = barY + barH / 2;
          ctx.save();
          ctx.fillStyle = `rgba(116, 206, 245, ${pulse})`;
          ctx.strokeStyle = "#123447";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(badgeX, badgeY - 4.5 * camera.zoom);
          ctx.lineTo(badgeX + 4 * camera.zoom, badgeY - 1.5 * camera.zoom);
          ctx.lineTo(badgeX + 2.8 * camera.zoom, badgeY + 3.2 * camera.zoom);
          ctx.lineTo(badgeX, badgeY + 5 * camera.zoom);
          ctx.lineTo(badgeX - 2.8 * camera.zoom, badgeY + 3.2 * camera.zoom);
          ctx.lineTo(badgeX - 4 * camera.zoom, badgeY - 1.5 * camera.zoom);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      },
    });
  }

  drawables.sort((a, b) => a.sortKey - b.sortKey);
  for (const item of drawables) {
    item.draw();
  }

  // Layer 3.5: Spell VFX
  for (const fx of options.spellVfx) {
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
      const fy0 = from.sy - 36 * camera.zoom;
      const fx1 = to.sx;
      const fy1 = to.sy - 32 * camera.zoom;
      const travel = Math.min(1, t / 0.72);
      const px = fx0 + (fx1 - fx0) * travel;
      const py = fy0 + (fy1 - fy0) * travel;

      if (vfxImg) {
        if (t < 0.76) {
          const angle = Math.atan2(fy1 - fy0, fx1 - fx0);
          const boltSize = Math.floor(46 * camera.zoom);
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
          const burstSize = Math.floor((36 + bt * 56) * camera.zoom);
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
        const grad = ctx.createLinearGradient(tx, ty, px, py);
        grad.addColorStop(0, "rgba(255, 110, 30, 0)");
        grad.addColorStop(0.6, "rgba(255, 146, 48, 0.8)");
        grad.addColorStop(1, "rgba(255, 240, 175, 1)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(2, 4.5 * camera.zoom);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.stroke();

        ctx.fillStyle = "#fff1b8";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.5, 5 * camera.zoom), 0, Math.PI * 2);
        ctx.fill();

        if (t >= 0.65) {
          const bt = (t - 0.65) / 0.35;
          ctx.strokeStyle = `rgba(255, 168, 66, ${1 - bt})`;
          ctx.lineWidth = 2.5 * camera.zoom;
          ctx.beginPath();
          ctx.arc(fx1, fy1, (8 + bt * 24) * camera.zoom, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (fx.vfx === "arcane_pulse") {
      const alpha = 1 - t;
      if (vfxImg) {
        const span = Math.floor(
          hw * 2 * (0.85 + t * (fx.aoeRadius + 0.65))
        );
        const half = Math.floor(span / 2);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.translate(Math.floor(to.sx), Math.floor(to.sy));
        ctx.scale(1, 0.56);
        ctx.drawImage(vfxImg, -half, -half, span, span);
        ctx.restore();
      } else {
        const scale = 0.35 + t * (fx.aoeRadius + 0.9);
        const ringW = hw * scale * 1.45;
        const ringH = hh * scale * 1.45;
        traceDiamond(ctx, to.sx, to.sy, ringW, ringH);
        ctx.fillStyle = `rgba(176, 94, 255, ${alpha * 0.25})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(232, 166, 255, ${alpha})`;
        ctx.lineWidth = Math.max(1.5, 3 * camera.zoom * (1 - t * 0.4));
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
        ctx.lineWidth = Math.max(1, 2 * camera.zoom);
        ctx.stroke();
      }
    } else if (fx.vfx === "heal_shimmer") {
      const alpha = 1 - t * t;
      if (vfxImg) {
        const size = Math.floor((56 + t * 20) * camera.zoom);
        const half = Math.floor(size / 2);
        const drawY = Math.floor(to.sy - (28 + t * 38) * camera.zoom - half);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.drawImage(vfxImg, Math.floor(to.sx - half), drawY, size, size);
      } else {
        const ringY = to.sy - t * 34 * camera.zoom;
        ctx.strokeStyle = `rgba(116, 240, 156, ${alpha})`;
        ctx.lineWidth = Math.max(1.5, 2.5 * camera.zoom);
        ctx.beginPath();
        ctx.ellipse(
          to.sx,
          ringY,
          (16 + t * 8) * camera.zoom,
          (8 + t * 4) * camera.zoom,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();

        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + t * 2.2;
          const sx = to.sx + Math.cos(ang) * 14 * camera.zoom;
          const sy = to.sy - (8 + t * 40 + (i % 2) * 8) * camera.zoom;
          ctx.fillStyle =
            i % 2 === 0
              ? `rgba(136, 255, 178, ${alpha})`
              : `rgba(255, 232, 148, ${alpha})`;
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.5, 2.6 * camera.zoom), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (fx.vfx === "ward_shield") {
      const alpha = 1 - t * t;
      if (vfxImg) {
        const size = Math.floor((48 + t * 34) * camera.zoom);
        const half = Math.floor(size / 2);
        const cy = Math.floor(to.sy - 36 * camera.zoom - half);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.drawImage(vfxImg, Math.floor(to.sx - half), cy, size, size);
      } else {
        const rx = (15 + t * 12) * camera.zoom;
        const ry = (20 + t * 10) * camera.zoom;
        const cy = to.sy - 18 * camera.zoom;
        ctx.strokeStyle = `rgba(126, 214, 255, ${alpha})`;
        ctx.lineWidth = Math.max(1.8, 3 * camera.zoom * (1 - t * 0.4));
        ctx.beginPath();
        ctx.ellipse(to.sx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(116, 198, 255, ${alpha * 0.2})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(240, 212, 134, ${alpha * 0.9})`;
        ctx.lineWidth = Math.max(1, 1.8 * camera.zoom);
        ctx.beginPath();
        ctx.ellipse(to.sx, cy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (fx.vfx === "blight_dart") {
      const fx0 = from.sx;
      const fy0 = from.sy - 36 * camera.zoom;
      const fx1 = to.sx;
      const fy1 = to.sy - 28 * camera.zoom;
      const travel = Math.min(1, t / 0.56);
      const px = fx0 + (fx1 - fx0) * travel;
      const py =
        fy0 + (fy1 - fy0) * travel - Math.sin(travel * Math.PI) * 12 * camera.zoom;
      if (t < 0.62) {
        ctx.strokeStyle = "rgba(148, 242, 124, 0.85)";
        ctx.lineWidth = Math.max(2, 3 * camera.zoom);
        ctx.beginPath();
        ctx.moveTo(
          fx0 + (fx1 - fx0) * Math.max(0, travel - 0.28),
          fy0 + (fy1 - fy0) * Math.max(0, travel - 0.28)
        );
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = "#dcffaa";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.5, 4 * camera.zoom), 0, Math.PI * 2);
        ctx.fill();
      }
      if (vfxImg) {
        if (t >= 0.42) {
          const bt = (t - 0.42) / 0.58;
          const size = Math.floor((42 + bt * 34) * camera.zoom);
          const half = Math.floor(size / 2);
          ctx.globalAlpha = Math.max(0, 1 - bt * bt);
          ctx.drawImage(
            vfxImg,
            Math.floor(fx1 - half),
            Math.floor(to.sy - size + 6 * camera.zoom),
            size,
            size
          );
        }
      } else if (t >= 0.7) {
        const bt = (t - 0.7) / 0.3;
        ctx.strokeStyle = `rgba(128, 232, 112, ${1 - bt})`;
        ctx.lineWidth = 2 * camera.zoom;
        ctx.beginPath();
        ctx.arc(fx1, fy1, (6 + bt * 18) * camera.zoom, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const alpha = 1 - t;
      const cx = to.sx;
      const cy = to.sy - 32 * camera.zoom;
      ctx.strokeStyle = `rgba(255, 226, 168, ${alpha})`;
      ctx.lineWidth = Math.max(2, 3 * camera.zoom);
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        22 * camera.zoom,
        -Math.PI * 0.75 + t * 0.6,
        Math.PI * 0.15 + t * 0.6
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Layer 4: Bold black-outlined floating combat popups raised cleanly above tall sprites
  for (const ft of options.floatingTexts) {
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
    const fontSize = Math.round(14 * Math.max(0.95, camera.zoom));
    const py = sy - 98 * camera.zoom - t * 32;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(sx), Math.round(py));
    ctx.scale(popScale, popScale);
    ctx.font = `900 ${fontSize}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(4, Math.round(4.5 * Math.max(0.95, camera.zoom)));
    ctx.strokeStyle = "#060608";
    ctx.fillStyle = "#060608";
    ctx.fillText(ft.text, 1, 2);
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}
