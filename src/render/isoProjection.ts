export const BASE_TILE_W = 72;
export const BASE_TILE_H = 36;
export const HALF_TILE_W = BASE_TILE_W / 2;
export const HALF_TILE_H = BASE_TILE_H / 2;

export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 2.0;
export const DEFAULT_ZOOM = 1.0;

export interface CameraState {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface WorldPoint {
  readonly wx: number;
  readonly wy: number;
}

export interface ScreenPoint {
  readonly sx: number;
  readonly sy: number;
}

export interface FloatGridPoint {
  readonly gx: number;
  readonly gy: number;
}

export interface TilePoint {
  readonly x: number;
  readonly y: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return DEFAULT_ZOOM;
  }
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function gridToWorld(gx: number, gy: number): WorldPoint {
  return {
    wx: (gx - gy) * HALF_TILE_W,
    wy: (gx + gy) * HALF_TILE_H,
  };
}

export function worldToGrid(wx: number, wy: number): FloatGridPoint {
  return {
    gx: (wx / HALF_TILE_W + wy / HALF_TILE_H) / 2,
    gy: (wy / HALF_TILE_H - wx / HALF_TILE_W) / 2,
  };
}

export function worldToScreen(
  wx: number,
  wy: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): ScreenPoint {
  return {
    sx: (wx - camera.x) * camera.zoom + viewportWidth / 2,
    sy: (wy - camera.y) * camera.zoom + viewportHeight / 2,
  };
}

export function screenToWorld(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): WorldPoint {
  const safeZoom = camera.zoom > 0 ? camera.zoom : DEFAULT_ZOOM;
  return {
    wx: (sx - viewportWidth / 2) / safeZoom + camera.x,
    wy: (sy - viewportHeight / 2) / safeZoom + camera.y,
  };
}

export function gridToScreen(
  gx: number,
  gy: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): ScreenPoint {
  const { wx, wy } = gridToWorld(gx, gy);
  return worldToScreen(wx, wy, camera, viewportWidth, viewportHeight);
}

export function screenToTile(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  gridWidth: number,
  gridHeight: number
): TilePoint | null {
  const { wx, wy } = screenToWorld(sx, sy, camera, viewportWidth, viewportHeight);
  const { gx, gy } = worldToGrid(wx, wy);
  const x = Math.floor(gx + 0.5);
  const y = Math.floor(gy + 0.5);
  if (x < 0 || y < 0 || x >= gridWidth || y >= gridHeight) {
    return null;
  }
  return { x, y };
}
