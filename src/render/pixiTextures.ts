import { CanvasSource, Filter, ImageSource, Texture, TextureStyle } from "pixi.js";
import type { GameSessionState, SurfaceType, ZoneLighting } from "../core/session";
import {
  WALL_TILE_KEYS,
  getAsset,
  getFloorAssetVersion,
  getFloorTileKey,
  selectWallDrawSpecs,
  shouldFlipExitArchway,
  type WallDrawSpec,
} from "./assetLoader";
import { HALF_TILE_H, HALF_TILE_W, gridToWorld } from "./isoProjection";
import type { FigureKind } from "./sprites";

const WALL_HEIGHT = 44;
const WALL_TIER_OFFSET_PX = 26;
const WALL_IMG_SCALE = HALF_TILE_W / 48; // 0.75

export interface LightingPalette {
  readonly voidBg: string;
  readonly voidBgHex: number;
  readonly horizonTop: string | null;
  readonly horizonMid: string | null;
  readonly horizonBottom: string | null;
  readonly fogExploredFill: number;
  readonly fogExploredAlpha: number;
  readonly atmosphereGlazeColor: number | null;
  readonly atmosphereGlazeAlpha: number;
  readonly vignetteAlpha: number;
}

export const LIGHTING_PALETTES: Readonly<Record<ZoneLighting, LightingPalette>> = {
  dungeon: {
    voidBg: "#04060c",
    voidBgHex: 0x04060c,
    horizonTop: null,
    horizonMid: null,
    horizonBottom: null,
    fogExploredFill: 0x0e1522,
    fogExploredAlpha: 0.44,
    atmosphereGlazeColor: null,
    atmosphereGlazeAlpha: 0,
    vignetteAlpha: 0.62,
  },
  twilight: {
    voidBg: "#121626",
    voidBgHex: 0x121626,
    horizonTop: "#202036",
    horizonMid: "#181d30",
    horizonBottom: "#101422",
    fogExploredFill: 0x0c1120,
    fogExploredAlpha: 0.5,
    atmosphereGlazeColor: 0x7e72b8,
    atmosphereGlazeAlpha: 0.06,
    vignetteAlpha: 0.46,
  },
  overcast: {
    voidBg: "#1b2028",
    voidBgHex: 0x1b2028,
    horizonTop: "#545d6a",
    horizonMid: "#3c4450",
    horizonBottom: "#282e38",
    fogExploredFill: 0x181e28,
    fogExploredAlpha: 0.44,
    atmosphereGlazeColor: 0xd8dfe8,
    atmosphereGlazeAlpha: 1,
    vignetteAlpha: 0.22,
  },
  daylight: {
    voidBg: "#5d684f",
    voidBgHex: 0x5d684f,
    horizonTop: "#9aa58a",
    horizonMid: "#778366",
    horizonBottom: "#556046",
    fogExploredFill: 0x222820,
    fogExploredAlpha: 0.42,
    atmosphereGlazeColor: null,
    atmosphereGlazeAlpha: 0,
    vignetteAlpha: 0,
  },
};

let pixelArtConfigured = false;

/**
 * Configures global PixiJS v8 texture scaling to nearest-neighbor and filter
 * resolution inheritance before texture loads so isometric tiles and pixel-art
 * sprites stay sharp at every zoom preset and HiDPI resolution.
 */
export function configurePixelArtDefaults(): void {
  TextureStyle.defaultOptions.scaleMode = "nearest";
  Filter.defaultOptions.resolution = "inherit";
  pixelArtConfigured = true;
}

export function isPixelArtConfigured(): boolean {
  return (
    pixelArtConfigured &&
    TextureStyle.defaultOptions.scaleMode === "nearest" &&
    Filter.defaultOptions.resolution === "inherit"
  );
}

export interface ZoneStaticData {
  readonly zoneId: string;
  readonly zoneLighting: ZoneLighting;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly floorAssetVersion: number;
  readonly surfacesRef: GameSessionState["surfaces"];
  readonly propsRef: GameSessionState["props"];
  readonly exitX: number;
  readonly exitY: number;
  readonly originX: number;
  readonly originY: number;
  readonly floorTexture: Texture;
  readonly wallMask: Uint8Array;
  readonly wallStyleMask: Uint8Array; // 0 = standard, 1 = ruined_wall, 2 = timber_wall
  readonly pillarMask: Uint8Array;
  readonly doorwayMask: Uint8Array;
  readonly wallSpecs: (readonly WallDrawSpec[] | null)[];
  readonly wallSpecKeys: (string | null)[];
  readonly waterTiles: readonly { readonly x: number; readonly y: number }[];
  readonly exitFlipX: boolean;
}

export interface BakedWallTextureEntry {
  readonly texture: Texture;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly width: number;
  readonly height: number;
}

function tileHash(gx: number, gy: number, salt: number): number {
  let n = Math.imul(gx * 374761393 + gy * 668265263 + salt * 1442695041, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return (n & 0xffff) / 0xffff;
}

/**
 * Deterministic per-tile tint variation in [-0.045, +0.045] (±4.5%) so stone
 * flagstones and cobblestones break up grid repetition organically.
 */
export function computeTileTintJitter(gx: number, gy: number): number {
  return (tileHash(gx, gy, 91) * 2 - 1) * 0.045;
}

function applyTileTintJitter2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  gx: number,
  gy: number,
  surface: SurfaceType
): void {
  if (surface === "water") return;
  const jitter = computeTileTintJitter(gx, gy);
  if (Math.abs(jitter) < 0.004) return;
  ctx.fillStyle =
    jitter > 0
      ? `rgba(255, 244, 224, ${jitter.toFixed(4)})`
      : `rgba(8, 12, 22, ${(-jitter).toFixed(4)})`;
  traceDiamond2D(ctx, cx, cy, HALF_TILE_W, HALF_TILE_H);
  ctx.fill();
}

/**
 * Bakes a darkened recessed stone lip along inner edges of a water tile
 * bordering non-water floor or walls so basins sit visibly below the floor plane.
 */
function drawWaterInnerLip2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  shoreN: boolean,
  shoreE: boolean,
  shoreS: boolean,
  shoreW: boolean
): void {
  const hw = HALF_TILE_W;
  const hh = HALF_TILE_H;
  const topX = cx;
  const topY = cy - hh;
  const rightX = cx + hw;
  const rightY = cy;
  const bottomX = cx;
  const bottomY = cy + hh;
  const leftX = cx - hw;
  const leftY = cy;

  ctx.save();
  traceDiamond2D(ctx, cx, cy, hw, hh);
  ctx.clip();

  // Deepen recessed water interior strongly along stone shoreline edges
  if (shoreW) {
    // Top-left shore (x - 1, y) casts the strongest recessed stone lip shadow
    ctx.beginPath();
    ctx.moveTo(leftX, leftY);
    ctx.lineTo(topX, topY);
    ctx.lineTo(topX, topY + 8.5);
    ctx.lineTo(leftX + 13, leftY + 1.5);
    ctx.closePath();
    ctx.fillStyle = "rgba(2, 6, 12, 0.74)";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(leftX, leftY);
    ctx.lineTo(topX, topY);
    ctx.strokeStyle = "rgba(2, 4, 9, 0.88)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  if (shoreN) {
    // Top-right shore (x, y - 1) casts recessed stone lip shadow
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, rightY);
    ctx.lineTo(rightX - 13, rightY + 1.5);
    ctx.lineTo(topX, topY + 8.5);
    ctx.closePath();
    ctx.fillStyle = "rgba(2, 6, 12, 0.68)";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, rightY);
    ctx.strokeStyle = "rgba(2, 4, 9, 0.84)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  if (shoreE) {
    // Bottom-right shore (x + 1, y) darkened recessed rim
    ctx.beginPath();
    ctx.moveTo(rightX, rightY);
    ctx.lineTo(bottomX, bottomY);
    ctx.lineTo(bottomX, bottomY - 4.8);
    ctx.lineTo(rightX - 9, rightY);
    ctx.closePath();
    ctx.fillStyle = "rgba(3, 9, 16, 0.5)";
    ctx.fill();
  }
  if (shoreS) {
    // Bottom-left shore (x, y + 1) darkened recessed rim
    ctx.beginPath();
    ctx.moveTo(bottomX, bottomY);
    ctx.lineTo(leftX, leftY);
    ctx.lineTo(leftX + 9, leftY);
    ctx.lineTo(bottomX, bottomY - 4.8);
    ctx.closePath();
    ctx.fillStyle = "rgba(3, 9, 16, 0.5)";
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Bakes deepened ambient occlusion strips along floor tile edges touching walls
 * and a rich contact base shadow beneath pillars so architecture pops in low light.
 */
function drawWallAndPillarBaseAo2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  wallN: boolean,
  wallE: boolean,
  wallS: boolean,
  wallW: boolean,
  isPillarTile: boolean
): void {
  const hw = HALF_TILE_W;
  const hh = HALF_TILE_H;

  if (isPillarTile) {
    ctx.save();
    ctx.translate(cx, cy + 2);
    ctx.scale(1, 0.5);
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 29);
    grad.addColorStop(0, "rgba(2, 4, 10, 0.68)");
    grad.addColorStop(0.55, "rgba(2, 4, 10, 0.3)");
    grad.addColorStop(1, "rgba(2, 4, 10, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (!wallN && !wallE && !wallS && !wallW) return;

  const topX = cx;
  const topY = cy - hh;
  const rightX = cx + hw;
  const rightY = cy;
  const bottomX = cx;
  const bottomY = cy + hh;
  const leftX = cx - hw;
  const leftY = cy;

  ctx.save();
  traceDiamond2D(ctx, cx, cy, hw, hh);
  ctx.clip();

  if (wallW) {
    // Wall to top-left casts deepened inward AO strip
    const grad = ctx.createLinearGradient(
      (leftX + topX) / 2,
      (leftY + topY) / 2,
      cx,
      cy
    );
    grad.addColorStop(0, "rgba(3, 5, 12, 0.54)");
    grad.addColorStop(0.58, "rgba(3, 5, 12, 0.18)");
    grad.addColorStop(1, "rgba(3, 5, 12, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(leftX, leftY);
    ctx.lineTo(topX, topY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fill();
  }
  if (wallN) {
    // Wall to top-right casts deepened inward AO strip
    const grad = ctx.createLinearGradient(
      (topX + rightX) / 2,
      (topY + rightY) / 2,
      cx,
      cy
    );
    grad.addColorStop(0, "rgba(3, 5, 12, 0.5)");
    grad.addColorStop(0.58, "rgba(3, 5, 12, 0.16)");
    grad.addColorStop(1, "rgba(3, 5, 12, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(rightX, rightY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fill();
  }
  if (wallE) {
    const grad = ctx.createLinearGradient(
      (rightX + bottomX) / 2,
      (rightY + bottomY) / 2,
      cx,
      cy
    );
    grad.addColorStop(0, "rgba(3, 5, 12, 0.36)");
    grad.addColorStop(0.5, "rgba(3, 5, 12, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(rightX, rightY);
    ctx.lineTo(bottomX, bottomY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fill();
  }
  if (wallS) {
    const grad = ctx.createLinearGradient(
      (bottomX + leftX) / 2,
      (bottomY + leftY) / 2,
      cx,
      cy
    );
    grad.addColorStop(0, "rgba(3, 5, 12, 0.36)");
    grad.addColorStop(0.5, "rgba(3, 5, 12, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bottomX, bottomY);
    ctx.lineTo(leftX, leftY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function traceDiamond2D(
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

function drawStaticFloorTile2D(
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
    if (surface === "water") {
      // Shift bright aqua water assets into dark murky slate-teal basins
      ctx.save();
      traceDiamond2D(ctx, cx, cy, hw, hh);
      ctx.clip();
      ctx.fillStyle =
        lighting === "daylight"
          ? "rgba(12, 32, 40, 0.44)"
          : lighting === "overcast"
            ? "rgba(14, 30, 38, 0.5)"
            : "rgba(6, 18, 26, 0.62)";
      ctx.fillRect(cx - hw - 1, cy - hh - 1, hw * 2 + 2, hh * 2 + 2);
      const depthGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, hw * 0.9);
      depthGrad.addColorStop(
        0,
        lighting === "daylight"
          ? "rgba(8, 22, 30, 0.14)"
          : lighting === "overcast"
            ? "rgba(8, 20, 28, 0.18)"
            : "rgba(4, 10, 16, 0.24)"
      );
      depthGrad.addColorStop(1, "rgba(3, 8, 14, 0.04)");
      ctx.fillStyle = depthGrad;
      ctx.fillRect(cx - hw - 1, cy - hh - 1, hw * 2 + 2, hh * 2 + 2);
      ctx.restore();
    } else if (lighting === "daylight" && (surface === "cobblestone" || surface === "flagstone")) {
      ctx.fillStyle = "rgba(255, 232, 184, 0.1)";
      traceDiamond2D(ctx, cx, cy, hw, hh);
      ctx.fill();
    }
    applyTileTintJitter2D(ctx, cx, cy, gx, gy, surface);
    return;
  }

  if (surface === "grass") {
    const h0 = tileHash(gx, gy, 1);
    const isLight = (gx + gy) % 2 === 0;
    ctx.fillStyle = isLight ? "#5b7346" : "#51693e";
    traceDiamond2D(ctx, cx, cy, hw, hh);
    ctx.fill();
    ctx.fillStyle = h0 > 0.5 ? "rgba(134, 158, 92, 0.28)" : "rgba(74, 92, 54, 0.24)";
    traceDiamond2D(
      ctx,
      cx + (h0 - 0.5) * 8,
      cy + (tileHash(gx, gy, 2) - 0.5) * 4,
      hw * 0.52,
      hh * 0.52
    );
    ctx.fill();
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
    traceDiamond2D(ctx, cx, cy, hw, hh);
    ctx.stroke();
    return;
  }

  if (surface === "dirt_road") {
    const isLight = (gx + gy) % 2 === 0;
    ctx.fillStyle = isLight ? "#8d7452" : "#826a4a";
    traceDiamond2D(ctx, cx, cy, hw, hh);
    ctx.fill();
    ctx.fillStyle = "rgba(176, 146, 102, 0.26)";
    traceDiamond2D(ctx, cx, cy, hw * 0.72, hh * 0.72);
    ctx.fill();
    ctx.fillStyle = "rgba(74, 56, 36, 0.45)";
    for (let p = 0; p < 4; p++) {
      const px = cx + (tileHash(gx, gy, 30 + p) - 0.5) * hw * 0.95;
      const py = cy + (tileHash(gx, gy, 40 + p) - 0.5) * hh * 0.85;
      ctx.fillRect(Math.round(px), Math.round(py), 2, 1.5);
    }
    ctx.strokeStyle = "rgba(68, 50, 30, 0.36)";
    ctx.lineWidth = 1;
    traceDiamond2D(ctx, cx, cy, hw, hh);
    ctx.stroke();
    return;
  }

  if (surface === "water") {
    ctx.fillStyle =
      lighting === "daylight"
        ? "#1e424e"
        : lighting === "overcast"
          ? "#1a3642"
          : "#10242e";
  } else if (surface === "ash") {
    ctx.fillStyle =
      lighting === "daylight"
        ? (gx + gy) % 2 === 0
          ? "#5a554f"
          : "#504b46"
        : lighting === "overcast"
          ? (gx + gy) % 2 === 0
            ? "#4e5054"
            : "#45474b"
          : (gx + gy) % 2 === 0
            ? "#2c2927"
            : "#252220";
  } else if (surface === "flagstone") {
    ctx.fillStyle =
      lighting === "daylight"
        ? (gx + gy) % 2 === 0
          ? "#8b8578"
          : "#7f796d"
        : lighting === "overcast"
          ? (gx + gy) % 2 === 0
            ? "#74787e"
            : "#6a6e74"
          : (gx + gy) % 2 === 0
            ? "#3c3b3a"
            : "#363533";
  } else {
    ctx.fillStyle =
      lighting === "daylight"
        ? (gx + gy) % 2 === 0
          ? "#7c7568"
          : "#706a5e"
        : lighting === "overcast"
          ? (gx + gy) % 2 === 0
            ? "#656970"
            : "#5c6067"
          : (gx + gy) % 2 === 0
            ? "#302e2d"
            : "#2b2928";
  }
  traceDiamond2D(ctx, cx, cy, hw, hh);
  ctx.fill();
  ctx.strokeStyle =
    surface === "water" ? "rgba(44, 86, 98, 0.22)" : "rgba(14, 12, 10, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (isDoorway) {
    ctx.fillStyle = "rgba(125, 92, 54, 0.42)";
    traceDiamond2D(ctx, cx, cy, hw * 0.85, hh * 0.85);
    ctx.fill();
  }
  applyTileTintJitter2D(ctx, cx, cy, gx, gy, surface);
}

function wallSpecsSignature(specs: readonly WallDrawSpec[]): string {
  let sig = "";
  for (let i = 0; i < specs.length; i++) {
    if (i > 0) sig += "|";
    sig += `${specs[i].key}:${specs[i].flipX ? "1" : "0"}`;
  }
  return sig;
}

function makeCanvasTexture(
  canvas: HTMLCanvasElement,
  scaleMode: "nearest" | "linear" = "nearest"
): Texture {
  const source = new CanvasSource({
    resource: canvas,
    scaleMode,
    autoGenerateMipmaps: false,
  });
  return new Texture({ source });
}

function createRadialGlowTexture(
  size: number,
  stops: readonly (readonly [number, string])[]
): Texture {
  if (typeof document === "undefined") {
    return Texture.WHITE;
  }
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const r = size / 2;
    const grad = ctx.createRadialGradient(r, r, 2, r, r, r);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return makeCanvasTexture(c, "linear");
}

const FALLBACK_COLORS: Readonly<Record<FigureKind, { body: string; accent: string; tall: boolean }>> = {
  artificer: { body: "#3c5e8a", accent: "#e0ad48", tall: true },
  player_iron_warden: { body: "#8f98a8", accent: "#b82e34", tall: true },
  ash_hexer: { body: "#64338a", accent: "#df7dff", tall: true },
  clay_hound: { body: "#b37b56", accent: "#f0b446", tall: false },
  lantern_wisp: { body: "#e3b856", accent: "#6cf7ef", tall: true },
  ironback_boar: { body: "#6b7382", accent: "#f2e6cc", tall: false },
  ash_golem: { body: "#504a46", accent: "#ff7e29", tall: true },
  obsidian_sentinel: { body: "#262838", accent: "#6bf4ff", tall: true },
  cinder_weaver: { body: "#5e2b38", accent: "#8ef26b", tall: true },
  ash_stalker: { body: "#4b4a4d", accent: "#ff7e29", tall: false },
  outlands_raider: { body: "#694a36", accent: "#c99b52", tall: true },
  bile_crawler: { body: "#3f4d36", accent: "#8ef264", tall: false },
  veylan: { body: "#7d2c3c", accent: "#e3bc5b", tall: true },
  gate_captain_varek: { body: "#5b6270", accent: "#c93838", tall: true },
  arch_warden_malakor: { body: "#353138", accent: "#ff7226", tall: true },
  iron_warden: { body: "#7c8494", accent: "#8c262c", tall: true },
  vigil_arbalest: { body: "#80262d", accent: "#d9b459", tall: true },
  town_guard: { body: "#7e2a2c", accent: "#9aa7b5", tall: true },
  faction_guard_order: { body: "#8a272d", accent: "#d9b45b", tall: true },
  faction_guard_frontier: { body: "#4c6b48", accent: "#68b8d8", tall: true },
  faction_guard_rebel: { body: "#3c3047", accent: "#e06d53", tall: true },
  forge_warden_automaton: { body: "#575a62", accent: "#ff9a36", tall: true },
  hearth_ward_mastiff: { body: "#7d543e", accent: "#6bf4ff", tall: false },
  pyre_reaver: { body: "#2e2a33", accent: "#ff6b26", tall: true },
};

/**
 * Owns shared PixiJS Textures (wrapping loaded asset PNGs and cached procedural sprites)
 * alongside zone-scoped floor/backdrop/vignette textures with explicit VRAM cleanup.
 */
export class PixiTextureAtlas {
  private readonly assetTextures = new Map<string, { img: HTMLImageElement; texture: Texture }>();
  private readonly bakedWallTextures = new Map<string, BakedWallTextureEntry>();
  private readonly proceduralWallTextures = new Map<string, BakedWallTextureEntry>();
  private readonly chestTextures = new Map<string, Texture>();
  private readonly fallbackUnitTextures = new Map<FigureKind, Texture>();

  private brazierGlowTex: Texture | null = null;
  private vialGlowTex: Texture | null = null;
  private exitGlowTex: Texture | null = null;
  private wispGlowTex: Texture | null = null;
  private cinderGlowTex: Texture | null = null;
  private softCircleTex: Texture | null = null;
  private lightFalloffTex: Texture | null = null;
  private dropShadowTex: Texture | null = null;
  private cloudShadowTex: Texture | null = null;

  private backdropTex: { vw: number; vh: number; lighting: ZoneLighting; texture: Texture } | null =
    null;
  private vignetteTex: { vw: number; vh: number; texture: Texture } | null = null;
  private zoneStatic: ZoneStaticData | null = null;

  public getAssetTextureCount(): number {
    return this.assetTextures.size;
  }

  public getAssetTexture(key: string): Texture | null {
    const img = getAsset(key);
    if (!img) return null;
    const cached = this.assetTextures.get(key);
    if (cached && cached.img === img) {
      return cached.texture;
    }
    if (cached) {
      cached.texture.destroy(true);
    }
    const source = new ImageSource({
      resource: img,
      scaleMode: "nearest",
      autoGenerateMipmaps: false,
    });
    const texture = new Texture({ source });
    this.assetTextures.set(key, { img, texture });
    return texture;
  }

  public getBrazierGlowTexture(): Texture {
    if (!this.brazierGlowTex) {
      this.brazierGlowTex = createRadialGlowTexture(96, [
        [0, "rgba(255, 152, 52, 0.18)"],
        [0.45, "rgba(218, 98, 28, 0.07)"],
        [1, "rgba(218, 98, 28, 0)"],
      ]);
    }
    return this.brazierGlowTex;
  }

  public getVialGlowTexture(): Texture {
    if (!this.vialGlowTex) {
      this.vialGlowTex = createRadialGlowTexture(96, [
        [0, "rgba(88, 224, 212, 0.5)"],
        [0.5, "rgba(148, 108, 240, 0.24)"],
        [1, "rgba(74, 212, 205, 0)"],
      ]);
    }
    return this.vialGlowTex;
  }

  public getExitGlowTexture(): Texture {
    if (!this.exitGlowTex) {
      this.exitGlowTex = createRadialGlowTexture(104, [
        [0, "rgba(116, 232, 148, 0.42)"],
        [1, "rgba(116, 232, 148, 0)"],
      ]);
    }
    return this.exitGlowTex;
  }

  public getWispGlowTexture(): Texture {
    if (!this.wispGlowTex) {
      this.wispGlowTex = createRadialGlowTexture(64, [
        [0, "rgba(140, 250, 240, 0.5)"],
        [0.5, "rgba(65, 198, 192, 0.2)"],
        [1, "rgba(65, 198, 192, 0)"],
      ]);
    }
    return this.wispGlowTex;
  }

  public getCinderWeaverGlowTexture(): Texture {
    if (!this.cinderGlowTex) {
      this.cinderGlowTex = createRadialGlowTexture(64, [
        [0, "rgba(164, 245, 118, 0.56)"],
        [0.55, "rgba(255, 118, 62, 0.28)"],
        [1, "rgba(255, 118, 62, 0)"],
      ]);
    }
    return this.cinderGlowTex;
  }

  public getSoftCircleTexture(): Texture {
    if (!this.softCircleTex) {
      this.softCircleTex = createRadialGlowTexture(128, [
        [0, "rgba(255, 255, 255, 1)"],
        [0.45, "rgba(255, 255, 255, 0.68)"],
        [0.8, "rgba(255, 255, 255, 0.18)"],
        [1, "rgba(255, 255, 255, 0)"],
      ]);
    }
    return this.softCircleTex;
  }

  /**
   * Smooth, gentle radial falloff texture for dungeon point lights so overlapping
   * braziers and torches fill chamber centers warmly without harsh ring edges.
   */
  public getLightFalloffTexture(): Texture {
    if (!this.lightFalloffTex) {
      this.lightFalloffTex = createRadialGlowTexture(192, [
        [0, "rgba(255, 255, 255, 1)"],
        [0.24, "rgba(255, 255, 255, 0.92)"],
        [0.48, "rgba(255, 255, 255, 0.68)"],
        [0.72, "rgba(255, 255, 255, 0.36)"],
        [0.88, "rgba(255, 255, 255, 0.13)"],
        [1, "rgba(255, 255, 255, 0)"],
      ]);
    }
    return this.lightFalloffTex;
  }

  public getDropShadowTexture(): Texture {
    if (!this.dropShadowTex) {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 32;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.translate(32, 16);
        ctx.scale(1, 0.5);
        const grad = ctx.createRadialGradient(0, 0, 3, 0, 0, 28);
        grad.addColorStop(0, "rgba(4, 6, 12, 0.92)");
        grad.addColorStop(0.55, "rgba(4, 6, 12, 0.52)");
        grad.addColorStop(0.85, "rgba(4, 6, 12, 0.14)");
        grad.addColorStop(1, "rgba(4, 6, 12, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      this.dropShadowTex = makeCanvasTexture(c, "linear");
    }
    return this.dropShadowTex;
  }

  /**
   * Generates a seamless tileable procedural cloud shadow texture (256x256,
   * linear scaleMode) for slow-drifting low-opacity outdoor cloud shadows in
   * `"daylight"` zones without requiring any external sprite asset.
   */
  public getCloudShadowTexture(): Texture {
    if (this.cloudShadowTex) {
      return this.cloudShadowTex;
    }
    if (typeof document === "undefined") {
      return Texture.EMPTY;
    }
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (ctx) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      const twoPi = Math.PI * 2;
      for (let y = 0; y < size; y++) {
        const ny = (y / size) * twoPi;
        for (let x = 0; x < size; x++) {
          const nx = (x / size) * twoPi;
          // Seamless periodic layered cloud wisps (guaranteed wrap-around continuity)
          const n1 = Math.sin(nx + Math.cos(ny) * 0.85) * Math.cos(ny - Math.sin(nx) * 0.65);
          const n2 =
            Math.sin(nx * 2 + ny + 1.3) * 0.55 +
            Math.cos(ny * 2 - nx + 0.7) * 0.45;
          const n3 = Math.sin(nx * 3 - ny * 2 + 2.1) * 0.35;
          const combined = (n1 * 0.52 + n2 * 0.34 + n3 * 0.14 + 1) * 0.5;
          // Soft cloud patches with clear sunlit openings between them
          const cloud = Math.max(0, Math.min(1, (combined - 0.42) / 0.44));
          const smooth = cloud * cloud * (3 - 2 * cloud);
          const idx = (y * size + x) * 4;
          data[idx] = 18;
          data[idx + 1] = 24;
          data[idx + 2] = 34;
          data[idx + 3] = Math.round(smooth * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    this.cloudShadowTex = makeCanvasTexture(c, "linear");
    return this.cloudShadowTex;
  }

  public getBackdropTexture(
    vw: number,
    vh: number,
    lighting: ZoneLighting
  ): Texture | null {
    const palette = LIGHTING_PALETTES[lighting];
    if (!palette.horizonTop || !palette.horizonMid || !palette.horizonBottom) {
      return null;
    }
    if (
      this.backdropTex &&
      this.backdropTex.vw === vw &&
      this.backdropTex.vh === vh &&
      this.backdropTex.lighting === lighting
    ) {
      return this.backdropTex.texture;
    }
    if (this.backdropTex) {
      this.backdropTex.texture.destroy(true);
      this.backdropTex = null;
    }
    const c = document.createElement("canvas");
    c.width = Math.max(1, vw);
    c.height = Math.max(1, vh);
    const bctx = c.getContext("2d");
    if (bctx) {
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
      } else if (lighting === "overcast") {
        const ashSkyGrad = bctx.createRadialGradient(
          vw * 0.36,
          vh * 0.14,
          12,
          vw * 0.36,
          vh * 0.14,
          Math.max(vw, vh) * 0.72
        );
        ashSkyGrad.addColorStop(0, "rgba(182, 192, 206, 0.2)");
        ashSkyGrad.addColorStop(0.55, "rgba(140, 150, 166, 0.08)");
        ashSkyGrad.addColorStop(1, "rgba(120, 130, 146, 0)");
        bctx.fillStyle = ashSkyGrad;
        bctx.fillRect(0, 0, vw, vh);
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
    const texture = makeCanvasTexture(c, "linear");
    this.backdropTex = { vw, vh, lighting, texture };
    return texture;
  }

  public getVignetteTexture(vw: number, vh: number): Texture {
    if (this.vignetteTex && this.vignetteTex.vw === vw && this.vignetteTex.vh === vh) {
      return this.vignetteTex.texture;
    }
    if (this.vignetteTex) {
      this.vignetteTex.texture.destroy(true);
      this.vignetteTex = null;
    }
    const tw = Math.max(32, Math.ceil(vw / 2));
    const th = Math.max(32, Math.ceil(vh / 2));
    const c = document.createElement("canvas");
    c.width = tw;
    c.height = th;
    const ctx = c.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(
        tw / 2,
        th / 2,
        Math.min(tw, th) * 0.28,
        tw / 2,
        th / 2,
        Math.max(tw, th) * 0.76
      );
      grad.addColorStop(0, "rgba(6, 9, 18, 0)");
      grad.addColorStop(0.58, "rgba(6, 9, 18, 0)");
      grad.addColorStop(0.84, "rgba(6, 9, 18, 0.22)");
      grad.addColorStop(1, "rgba(4, 6, 14, 0.56)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, tw, th);
    }
    const texture = makeCanvasTexture(c, "linear");
    this.vignetteTex = { vw, vh, texture };
    return texture;
  }

  /**
   * Returns a pre-composited 2-tier wall texture at 1.0x world scale so occluded
   * cutaway walls render cleanly at 0.35 alpha with zero double-blended seam.
   */
  public getBakedWallTexture(
    specKey: string,
    specs: readonly WallDrawSpec[]
  ): BakedWallTextureEntry | null {
    const existing = this.bakedWallTextures.get(specKey);
    if (existing) return existing;

    // Require all referenced wall PNGs to be loaded before baking
    for (let i = 0; i < specs.length; i++) {
      if (!getAsset(specs[i].key)) return null;
    }

    const w = 116;
    const h = 140;
    const anchorX = Math.floor(w / 2);
    const anchorY = Math.floor(h - 28);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;

    for (let tier = 0; tier < 2; tier++) {
      const tierOffsetY = tier === 0 ? 0 : WALL_TIER_OFFSET_PX;
      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i];
        const img = getAsset(spec.key);
        if (!img) continue;
        const s = WALL_IMG_SCALE;
        const drawW = Math.max(1, Math.ceil(img.width * s));
        const drawH = Math.max(1, Math.ceil(img.height * s));
        const anchorImgY =
          spec.key === WALL_TILE_KEYS.straight
            ? 56
            : spec.key === WALL_TILE_KEYS.cross
              ? 57
              : 48;
        const drawY = Math.floor(anchorY - anchorImgY * s - tierOffsetY);
        if (spec.flipX) {
          ctx.save();
          ctx.translate(anchorX, drawY);
          ctx.scale(-1, 1);
          ctx.drawImage(img, Math.floor(-drawW / 2), 0, drawW, drawH);
          ctx.restore();
        } else {
          ctx.drawImage(img, Math.floor(anchorX - drawW / 2), drawY, drawW, drawH);
        }
      }
    }

    // Subtly darken wall cutaway tops so architecture silhouettes read crisply in low light
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    const capGrad = ctx.createLinearGradient(0, 10, 0, anchorY - 12);
    capGrad.addColorStop(0, "rgba(6, 9, 16, 0.38)");
    capGrad.addColorStop(0.38, "rgba(6, 9, 16, 0.16)");
    capGrad.addColorStop(1, "rgba(6, 9, 16, 0)");
    ctx.fillStyle = capGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    const entry: BakedWallTextureEntry = {
      texture: makeCanvasTexture(c, "nearest"),
      anchorX,
      anchorY,
      width: w,
      height: h,
    };
    this.bakedWallTextures.set(specKey, entry);
    return entry;
  }

  /**
   * Cached procedural isometric wall textures (standard fallback, pillar fallback,
   * ruined_wall, timber_wall) for crisp GPU-batched Sprite rendering.
   */
  public getProceduralWallTexture(
    wallStyle: number,
    isPillar: boolean,
    dimmed: boolean
  ): BakedWallTextureEntry {
    const key = `${wallStyle}:${isPillar ? 1 : 0}:${dimmed ? 1 : 0}`;
    const cached = this.proceduralWallTextures.get(key);
    if (cached) return cached;

    const w = 96;
    const h = 128;
    const cx = Math.floor(w / 2);
    const cy = Math.floor(h - 24);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (ctx) {
      const hw = HALF_TILE_W;
      const hh = HALF_TILE_H;
      if (!isPillar && (wallStyle === 1 || wallStyle === 2)) {
        const bh = wallStyle === 1 ? WALL_HEIGHT * 1.15 : WALL_HEIGHT * 1.38;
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
              ? "#3b2c1e"
              : "#7a5738"
            : dimmed
              ? "#34302b"
              : "#706a5e";

        ctx.fillStyle = leftFill;
        ctx.beginPath();
        ctx.moveTo(cx - hw, cy);
        ctx.lineTo(cx, cy + hh);
        ctx.lineTo(cx, cy + hh - bh);
        ctx.lineTo(cx - hw, cy - bh);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = rightFill;
        ctx.beginPath();
        ctx.moveTo(cx, cy + hh);
        ctx.lineTo(cx + hw, cy);
        ctx.lineTo(cx + hw, cy - bh);
        ctx.lineTo(cx, cy + hh - bh);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = topFill;
        traceDiamond2D(ctx, cx, cy - bh, hw, hh);
        ctx.fill();

        if (wallStyle === 2) {
          ctx.strokeStyle = dimmed ? "#1f150d" : "#3a2515";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(cx - hw * 0.5, cy + hh * 0.5);
          ctx.lineTo(cx - hw * 0.5, cy + hh * 0.5 - bh);
          ctx.moveTo(cx + hw * 0.5, cy + hh * 0.5);
          ctx.lineTo(cx + hw * 0.5, cy + hh * 0.5 - bh);
          ctx.moveTo(cx - hw, cy - bh * 0.45);
          ctx.lineTo(cx, cy + hh - bh * 0.45);
          ctx.lineTo(cx + hw, cy - bh * 0.45);
          ctx.stroke();

          ctx.fillStyle = dimmed ? "#553b27" : "#ad7446";
          traceDiamond2D(ctx, cx, cy - bh - 2, hw * 0.88, hh * 0.88);
          ctx.fill();
          ctx.strokeStyle = dimmed ? "#2d1d12" : "#5e381d";
          ctx.lineWidth = 1.3;
          ctx.stroke();
        } else {
          ctx.strokeStyle = dimmed ? "#1d1b18" : "#403c35";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - hw, cy - bh * 0.35);
          ctx.lineTo(cx, cy + hh - bh * 0.35);
          ctx.lineTo(cx + hw, cy - bh * 0.35);
          ctx.moveTo(cx - hw, cy - bh * 0.7);
          ctx.lineTo(cx, cy + hh - bh * 0.7);
          ctx.lineTo(cx + hw, cy - bh * 0.7);
          ctx.stroke();
          if (!dimmed) {
            ctx.fillStyle = "rgba(104, 128, 72, 0.42)";
            traceDiamond2D(ctx, cx - hw * 0.15, cy - bh, hw * 0.45, hh * 0.45);
            ctx.fill();
          }
        }
      } else {
        const bh = isPillar ? WALL_HEIGHT * 1.12 : WALL_HEIGHT * 1.6;
        const sc = isPillar ? 0.66 : 1.0;
        const bw = hw * sc;
        const bd = hh * sc;

        ctx.fillStyle = dimmed ? "#1a1c22" : isPillar ? "#3c3b3d" : "#2f323b";
        ctx.beginPath();
        ctx.moveTo(cx - bw, cy);
        ctx.lineTo(cx, cy + bd);
        ctx.lineTo(cx, cy + bd - bh);
        ctx.lineTo(cx - bw, cy - bh);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = dimmed ? "#14161b" : isPillar ? "#2e2e30" : "#23262e";
        ctx.beginPath();
        ctx.moveTo(cx, cy + bd);
        ctx.lineTo(cx + bw, cy);
        ctx.lineTo(cx + bw, cy - bh);
        ctx.lineTo(cx, cy + bd - bh);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = dimmed ? "#1b1d24" : isPillar ? "#454341" : "#343844";
        traceDiamond2D(ctx, cx, cy - bh, bw, bd);
        ctx.fill();
      }
    }

    const entry: BakedWallTextureEntry = {
      texture: makeCanvasTexture(c, "nearest"),
      anchorX: cx,
      anchorY: cy,
      width: w,
      height: h,
    };
    this.proceduralWallTextures.set(key, entry);
    return entry;
  }

  public getChestTexture(opened: boolean, isOwned: boolean): Texture {
    const key = `${opened ? 1 : 0}:${isOwned ? 1 : 0}`;
    const existing = this.chestTextures.get(key);
    if (existing) return existing;

    const w = 64;
    const h = 64;
    const cx = 32;
    const cy = 48;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.translate(cx, cy);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(0, 3, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();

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
        ctx.fillStyle = "#7d5533";
        ctx.beginPath();
        ctx.moveTo(0, -26);
        ctx.lineTo(14, -19);
        ctx.lineTo(0, -12);
        ctx.lineTo(-14, -19);
        ctx.closePath();
        ctx.fill();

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
    }
    const tex = makeCanvasTexture(c, "nearest");
    this.chestTextures.set(key, tex);
    return tex;
  }

  public getFallbackSilhouetteTexture(kind: FigureKind): Texture {
    const cached = this.fallbackUnitTextures.get(kind);
    if (cached) return cached;

    const style = FALLBACK_COLORS[kind];
    const sizeBoost = kind === "ash_golem" ? 1.32 : 1;
    const w = 72;
    const h = 84;
    const cx = 36;
    const cy = 74;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (ctx) {
      const bw = Math.max(12, Math.round((style.tall ? 24 : 32) * sizeBoost));
      const bh = Math.max(14, Math.round((style.tall ? 44 : 26) * sizeBoost));
      const halfW = Math.round(bw / 2);

      ctx.fillStyle = style.body;
      ctx.strokeStyle = "#111015";
      ctx.lineWidth = 2;
      if (style.tall) {
        ctx.beginPath();
        ctx.roundRect(cx - halfW, cy - bh, bw, bh, Math.round(bw * 0.35));
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = style.accent;
        ctx.beginPath();
        ctx.arc(cx, cy - Math.round(bh * 0.72), Math.max(3, Math.round(bw * 0.24)), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(cx, cy - Math.round(bh * 0.48), halfW, Math.round(bh * 0.46), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = style.accent;
        ctx.fillRect(
          cx - Math.round(bw * 0.22),
          cy - Math.round(bh * 0.6),
          Math.round(bw * 0.44),
          Math.max(3, Math.round(bh * 0.18))
        );
      }
    }
    const tex = makeCanvasTexture(c, "nearest");
    this.fallbackUnitTextures.set(kind, tex);
    return tex;
  }

  public getOrBuildZoneStatic(
    session: GameSessionState,
    effectiveLighting: ZoneLighting = session.zoneLighting
  ): ZoneStaticData {
    const { grid } = session.combat;
    const w = grid.width;
    const h = grid.height;
    const floorVer = getFloorAssetVersion();

    if (
      this.zoneStatic &&
      this.zoneStatic.zoneId === session.zoneId &&
      this.zoneStatic.zoneLighting === effectiveLighting &&
      this.zoneStatic.gridWidth === w &&
      this.zoneStatic.gridHeight === h &&
      this.zoneStatic.floorAssetVersion === floorVer &&
      this.zoneStatic.surfacesRef === session.surfaces &&
      this.zoneStatic.propsRef === session.props &&
      this.zoneStatic.exitX === session.exitTile.x &&
      this.zoneStatic.exitY === session.exitTile.y
    ) {
      return this.zoneStatic;
    }

    this.releaseZoneStatic();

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
    const wallSpecKeys: (string | null)[] = new Array(total).fill(null);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (wallMask[idx] === 0) continue;
        const specs = selectWallDrawSpecs({
          n: y > 0 && wallMask[(y - 1) * w + x] === 1,
          s: y + 1 < h && wallMask[(y + 1) * w + x] === 1,
          w: x > 0 && wallMask[y * w + (x - 1)] === 1,
          e: x + 1 < w && wallMask[y * w + (x + 1)] === 1,
          seFloor: x + 1 < w && y + 1 < h && grid.tiles[y + 1][x + 1] !== "wall",
        });
        wallSpecs[idx] = specs;
        wallSpecKeys[idx] = wallSpecsSignature(specs);
      }
    }

    const originX = -(h - 1) * HALF_TILE_W - HALF_TILE_W - 8;
    const originY = -HALF_TILE_H - 8;
    const canvasW = Math.max(1, Math.ceil((w + h) * HALF_TILE_W + 16));
    const canvasH = Math.max(1, Math.ceil((w + h) * HALF_TILE_H + 28));

    const waterMask = new Uint8Array(total);
    const waterTiles: { readonly x: number; readonly y: number }[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const rawSurface = session.surfaces[y]?.[x] ?? "cobblestone";
        if (wallMask[idx] === 0 && rawSurface === "water") {
          waterMask[idx] = 1;
          waterTiles.push({ x, y });
        }
      }
    }

    const floorCanvas = document.createElement("canvas");
    floorCanvas.width = canvasW;
    floorCanvas.height = canvasH;
    const fctx = floorCanvas.getContext("2d");
    if (fctx) {
      fctx.clearRect(0, 0, canvasW, canvasH);
      fctx.imageSmoothingEnabled = false;
      const maxSum = w + h - 2;
      for (let sum = 0; sum <= maxSum; sum++) {
        const startX = Math.max(0, sum - (h - 1));
        const endX = Math.min(w - 1, sum);
        for (let x = startX; x <= endX; x++) {
          const y = sum - x;
          const idx = y * w + x;
          const rawSurface = session.surfaces[y]?.[x] ?? "cobblestone";
          const floorSurface =
            wallMask[idx] === 1 && rawSurface === "water" ? "cobblestone" : rawSurface;
          const wp = gridToWorld(x, y);
          const tileCx = wp.wx - originX;
          const tileCy = wp.wy - originY;
          drawStaticFloorTile2D(
            fctx,
            tileCx,
            tileCy,
            x,
            y,
            floorSurface,
            doorwayMask[idx] === 1,
            effectiveLighting
          );

          // Recessed darkened inner border lip on water tiles bordering stone/walls
          if (waterMask[idx] === 1) {
            const shoreN = y === 0 || waterMask[(y - 1) * w + x] === 0;
            const shoreE = x + 1 >= w || waterMask[y * w + (x + 1)] === 0;
            const shoreS = y + 1 >= h || waterMask[(y + 1) * w + x] === 0;
            const shoreW = x === 0 || waterMask[y * w + (x - 1)] === 0;
            drawWaterInnerLip2D(fctx, tileCx, tileCy, shoreN, shoreE, shoreS, shoreW);
          }

          // Subtle wall & pillar base ambient occlusion baked onto the floor plane
          if (wallMask[idx] === 0) {
            const isSolidAt = (nx: number, ny: number): boolean => {
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) return false;
              const nIdx = ny * w + nx;
              return wallMask[nIdx] === 1 || pillarMask[nIdx] === 1;
            };
            drawWallAndPillarBaseAo2D(
              fctx,
              tileCx,
              tileCy,
              isSolidAt(x, y - 1),
              isSolidAt(x + 1, y),
              isSolidAt(x, y + 1),
              isSolidAt(x - 1, y),
              pillarMask[idx] === 1
            );
          }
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

    const floorTexture = makeCanvasTexture(floorCanvas, "nearest");
    this.zoneStatic = {
      zoneId: session.zoneId,
      zoneLighting: effectiveLighting,
      gridWidth: w,
      gridHeight: h,
      floorAssetVersion: floorVer,
      surfacesRef: session.surfaces,
      propsRef: session.props,
      exitX: ex,
      exitY: ey,
      originX,
      originY,
      floorTexture,
      wallMask,
      wallStyleMask,
      pillarMask,
      doorwayMask,
      wallSpecs,
      wallSpecKeys,
      waterTiles,
      exitFlipX,
    };
    return this.zoneStatic;
  }

  public releaseZoneStatic(): void {
    if (this.zoneStatic) {
      this.zoneStatic.floorTexture.destroy(true);
      this.zoneStatic = null;
    }
  }

  public disposeAll(): void {
    this.releaseZoneStatic();
    if (this.backdropTex) {
      this.backdropTex.texture.destroy(true);
      this.backdropTex = null;
    }
    if (this.vignetteTex) {
      this.vignetteTex.texture.destroy(true);
      this.vignetteTex = null;
    }
    for (const entry of this.assetTextures.values()) {
      entry.texture.destroy(true);
    }
    this.assetTextures.clear();
    for (const entry of this.bakedWallTextures.values()) {
      entry.texture.destroy(true);
    }
    this.bakedWallTextures.clear();
    for (const entry of this.proceduralWallTextures.values()) {
      entry.texture.destroy(true);
    }
    this.proceduralWallTextures.clear();
    for (const tex of this.chestTextures.values()) {
      tex.destroy(true);
    }
    this.chestTextures.clear();
    for (const tex of this.fallbackUnitTextures.values()) {
      tex.destroy(true);
    }
    this.fallbackUnitTextures.clear();

    const glows = [
      this.brazierGlowTex,
      this.vialGlowTex,
      this.exitGlowTex,
      this.wispGlowTex,
      this.cinderGlowTex,
      this.softCircleTex,
      this.lightFalloffTex,
      this.dropShadowTex,
      this.cloudShadowTex,
    ];
    for (const g of glows) {
      g?.destroy(true);
    }
    this.brazierGlowTex = null;
    this.vialGlowTex = null;
    this.exitGlowTex = null;
    this.wispGlowTex = null;
    this.cinderGlowTex = null;
    this.softCircleTex = null;
    this.lightFalloffTex = null;
    this.dropShadowTex = null;
    this.cloudShadowTex = null;
  }
}
