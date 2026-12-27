import {
  DEFAULT_ZOOM,
  HALF_TILE_H,
  HALF_TILE_W,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  gridToWorld,
  screenToWorld,
  type CameraState,
} from "./isoProjection";

export { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, clampZoom, type CameraState };

export const DOM_DELTA_PIXEL = 0;
export const DOM_DELTA_LINE = 1;
export const DOM_DELTA_PAGE = 2;

export const LINE_HEIGHT_PX = 16;
export const DEFAULT_PAGE_HEIGHT_PX = 800;
export const MAX_WHEEL_DELTA_PX = 120;

export const WHEEL_ZOOM_SENSITIVITY = 0.0018;
export const PINCH_ZOOM_SENSITIVITY = 0.008;
export const ZOOM_BUTTON_FACTOR = 1.15;

/** Clean pixel-friendly zoom stops (100%, 150%, 200%) for sharp diagonal isometric edges. */
export const CRISP_ZOOM_PRESETS: readonly number[] = Object.freeze([1.0, 1.5, 2.0]);

export const CAMERA_BOUNDS_MARGIN_PX = 120;
export const DRAG_DEADZONE_PX = 6;
export const PAN_SPEED_PX_PER_SEC = 480;

export interface WorldBounds {
  readonly minWx: number;
  readonly maxWx: number;
  readonly minWy: number;
  readonly maxWy: number;
}

export interface WheelZoomInput {
  readonly deltaY: number;
  readonly deltaMode?: number;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
}

export interface CameraDragState {
  readonly active: boolean;
  readonly pointerId: number | null;
  readonly button: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly lastClientX: number;
  readonly lastClientY: number;
  readonly movedPastDeadzone: boolean;
}

/**
 * Normalizes WheelEvent.deltaY across pixel, line, and page deltaModes and
 * clamps per-event step magnitude so mouse wheels and trackpads feel consistent.
 */
export function normalizeWheelDelta(
  deltaY: number,
  deltaMode = DOM_DELTA_PIXEL,
  pageHeightPx = DEFAULT_PAGE_HEIGHT_PX
): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return 0;
  }

  let px = deltaY;
  if (deltaMode === DOM_DELTA_LINE) {
    px = deltaY * LINE_HEIGHT_PX;
  } else if (deltaMode === DOM_DELTA_PAGE) {
    const safePageHeight =
      Number.isFinite(pageHeightPx) && pageHeightPx > 0
        ? pageHeightPx
        : DEFAULT_PAGE_HEIGHT_PX;
    px = deltaY * safePageHeight;
  }

  return Math.max(-MAX_WHEEL_DELTA_PX, Math.min(MAX_WHEEL_DELTA_PX, px));
}

/**
 * Computes a symmetric exponential zoom multiplier from a wheel/pinch event.
 * Equal and opposite deltas multiply to exactly 1.0 (zero ratchet drift).
 */
export function computeWheelZoomFactor(
  input: WheelZoomInput,
  pageHeightPx = DEFAULT_PAGE_HEIGHT_PX
): number {
  const normalized = normalizeWheelDelta(
    input.deltaY,
    input.deltaMode ?? DOM_DELTA_PIXEL,
    pageHeightPx
  );
  if (normalized === 0) {
    return 1;
  }
  const sensitivity =
    input.ctrlKey || input.metaKey
      ? PINCH_ZOOM_SENSITIVITY
      : WHEEL_ZOOM_SENSITIVITY;
  return Math.exp(-normalized * sensitivity);
}

/**
 * Computes the isometric world-space bounding box of an active zone grid,
 * expanded by outer tile extents and a visual margin.
 */
export function getZoneWorldBounds(
  gridWidth: number,
  gridHeight: number,
  marginPx = CAMERA_BOUNDS_MARGIN_PX
): WorldBounds {
  const safeMargin = Number.isFinite(marginPx) ? Math.max(0, marginPx) : 0;
  const safeW = Number.isFinite(gridWidth) && gridWidth > 0 ? gridWidth : 1;
  const safeH = Number.isFinite(gridHeight) && gridHeight > 0 ? gridHeight : 1;

  const top = gridToWorld(0, 0);
  const right = gridToWorld(safeW - 1, 0);
  const left = gridToWorld(0, safeH - 1);
  const bottom = gridToWorld(safeW - 1, safeH - 1);

  return {
    minWx: Math.min(top.wx, right.wx, left.wx, bottom.wx) - HALF_TILE_W - safeMargin,
    maxWx: Math.max(top.wx, right.wx, left.wx, bottom.wx) + HALF_TILE_W + safeMargin,
    minWy: Math.min(top.wy, right.wy, left.wy, bottom.wy) - HALF_TILE_H - safeMargin,
    maxWy: Math.max(top.wy, right.wy, left.wy, bottom.wy) + HALF_TILE_H + safeMargin,
  };
}

/**
 * Clamps camera zoom into [MIN_ZOOM, MAX_ZOOM] and offsets into the given world bounds.
 */
export function clampCameraToBounds(
  camera: CameraState,
  bounds: WorldBounds
): CameraState {
  const zoom = clampZoom(camera.zoom);
  const centerX = (bounds.minWx + bounds.maxWx) / 2;
  const centerY = (bounds.minWy + bounds.maxWy) / 2;

  let x = Number.isFinite(camera.x) ? camera.x : centerX;
  let y = Number.isFinite(camera.y) ? camera.y : centerY;

  if (bounds.minWx > bounds.maxWx) {
    x = centerX;
  } else {
    x = Math.max(bounds.minWx, Math.min(bounds.maxWx, x));
  }

  if (bounds.minWy > bounds.maxWy) {
    y = centerY;
  } else {
    y = Math.max(bounds.minWy, Math.min(bounds.maxWy, y));
  }

  return { x, y, zoom };
}

/**
 * Zooms the camera to `nextZoom` (clamped to [MIN_ZOOM, MAX_ZOOM]) while pinning
 * the world point under `(cursorSx, cursorSy)` strictly beneath the cursor.
 */
export function zoomCameraAtScreenPoint(
  camera: CameraState,
  nextZoom: number,
  cursorSx: number,
  cursorSy: number,
  viewportWidth: number,
  viewportHeight: number,
  bounds?: WorldBounds
): CameraState {
  const currentZoom = clampZoom(camera.zoom);
  const safeZoom = clampZoom(nextZoom);

  if (safeZoom === currentZoom) {
    const unchanged: CameraState = {
      x: camera.x,
      y: camera.y,
      zoom: currentZoom,
    };
    return bounds ? clampCameraToBounds(unchanged, bounds) : unchanged;
  }

  const anchor = screenToWorld(
    cursorSx,
    cursorSy,
    { x: camera.x, y: camera.y, zoom: currentZoom },
    viewportWidth,
    viewportHeight
  );

  const nextCamera: CameraState = {
    x: anchor.wx - (cursorSx - viewportWidth / 2) / safeZoom,
    y: anchor.wy - (cursorSy - viewportHeight / 2) / safeZoom,
    zoom: safeZoom,
  };

  return bounds ? clampCameraToBounds(nextCamera, bounds) : nextCamera;
}

/**
 * Steps camera zoom in or out anchored strictly at the viewport center.
 */
export function stepCameraZoom(
  camera: CameraState,
  direction: 1 | -1,
  viewportWidth: number,
  viewportHeight: number,
  factor = ZOOM_BUTTON_FACTOR,
  bounds?: WorldBounds
): CameraState {
  const safeFactor =
    Number.isFinite(factor) && factor > 1 ? factor : ZOOM_BUTTON_FACTOR;
  const targetZoom =
    direction === 1 ? camera.zoom * safeFactor : camera.zoom / safeFactor;
  return zoomCameraAtScreenPoint(
    camera,
    targetZoom,
    viewportWidth / 2,
    viewportHeight / 2,
    viewportWidth,
    viewportHeight,
    bounds
  );
}

/**
 * Snaps an arbitrary zoom value to the closest pixel-friendly zoom preset.
 */
export function snapZoomToPreset(
  zoom: number,
  presets: readonly number[] = CRISP_ZOOM_PRESETS
): number {
  if (presets.length === 0) {
    return clampZoom(zoom);
  }
  if (!Number.isFinite(zoom)) {
    return presets[0];
  }
  let best = presets[0];
  let bestDiff = Math.abs(zoom - best);
  for (let i = 1; i < presets.length; i++) {
    const diff = Math.abs(zoom - presets[i]);
    if (diff < bestDiff) {
      best = presets[i];
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Steps camera zoom cleanly between pixel-friendly presets (100%, 150%, 200%),
 * anchored at the cursor or viewport center so isometric tile edges remain crisp.
 */
export function stepCameraZoomPreset(
  camera: CameraState,
  direction: 1 | -1,
  viewportWidth: number,
  viewportHeight: number,
  bounds?: WorldBounds,
  anchorSx?: number,
  anchorSy?: number,
  presets: readonly number[] = CRISP_ZOOM_PRESETS
): CameraState {
  if (presets.length === 0) {
    return bounds ? clampCameraToBounds(camera, bounds) : camera;
  }
  const currentZoom = clampZoom(camera.zoom);
  let nearestIdx = 0;
  let nearestDiff = Math.abs(currentZoom - presets[0]);
  for (let i = 1; i < presets.length; i++) {
    const diff = Math.abs(currentZoom - presets[i]);
    if (diff < nearestDiff) {
      nearestIdx = i;
      nearestDiff = diff;
    }
  }
  const nextIdx = Math.max(0, Math.min(presets.length - 1, nearestIdx + direction));
  const targetZoom = presets[nextIdx];
  const sx =
    anchorSx !== undefined && Number.isFinite(anchorSx)
      ? anchorSx
      : viewportWidth / 2;
  const sy =
    anchorSy !== undefined && Number.isFinite(anchorSy)
      ? anchorSy
      : viewportHeight / 2;
  return zoomCameraAtScreenPoint(
    camera,
    targetZoom,
    sx,
    sy,
    viewportWidth,
    viewportHeight,
    bounds
  );
}

export interface RoundedCameraOrigin {
  readonly ox: number;
  readonly oy: number;
  readonly snappedCamera: CameraState;
}

/**
 * Integer-rounds the world-to-screen camera origin `(ox, oy)` via `Math.round`
 * so pixel-art floor tiles, walls, and overlays never land on fractional subpixels.
 */
export function roundCameraScreenOrigin(
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): RoundedCameraOrigin {
  const zoom = clampZoom(camera.zoom);
  const ox = Math.round(-camera.x * zoom + viewportWidth / 2);
  const oy = Math.round(-camera.y * zoom + viewportHeight / 2);
  const snappedCamera: CameraState = {
    x: (viewportWidth / 2 - ox) / zoom,
    y: (viewportHeight / 2 - oy) / zoom,
    zoom,
  };
  return { ox, oy, snappedCamera };
}

/**
 * Pans camera opposite to pointer drag delta `(screenDx, screenDy)` in pixels.
 */
export function panCamera(
  camera: CameraState,
  screenDx: number,
  screenDy: number,
  bounds?: WorldBounds
): CameraState {
  const safeZoom = clampZoom(camera.zoom);
  const dx = Number.isFinite(screenDx) ? screenDx : 0;
  const dy = Number.isFinite(screenDy) ? screenDy : 0;
  const nextCamera: CameraState = {
    x: camera.x - dx / safeZoom,
    y: camera.y - dy / safeZoom,
    zoom: safeZoom,
  };
  return bounds ? clampCameraToBounds(nextCamera, bounds) : nextCamera;
}

/**
 * Pans camera smoothly along a 360° directional input vector (normalized so
 * diagonal movement matches cardinal speed).
 */
export function panCameraByDirection(
  camera: CameraState,
  dirX: number,
  dirY: number,
  speedPxPerSec: number,
  dtSec: number,
  bounds?: WorldBounds
): CameraState {
  const len = Math.hypot(dirX, dirY);
  if (len === 0 || !Number.isFinite(dtSec) || dtSec <= 0) {
    return bounds ? clampCameraToBounds(camera, bounds) : camera;
  }
  const safeZoom = clampZoom(camera.zoom);
  const stepPx = speedPxPerSec * dtSec;
  const nextCamera: CameraState = {
    x: camera.x + ((dirX / len) * stepPx) / safeZoom,
    y: camera.y + ((dirY / len) * stepPx) / safeZoom,
    zoom: safeZoom,
  };
  return bounds ? clampCameraToBounds(nextCamera, bounds) : nextCamera;
}

/**
 * Centers the camera cleanly on a world coordinate, optionally resetting zoom.
 */
export function centerCameraOnWorldPoint(
  camera: CameraState,
  wx: number,
  wy: number,
  options?: { readonly zoom?: number; readonly bounds?: WorldBounds }
): CameraState {
  const nextZoom =
    options?.zoom !== undefined
      ? clampZoom(options.zoom)
      : clampZoom(camera.zoom);
  const nextCamera: CameraState = {
    x: Number.isFinite(wx) ? wx : camera.x,
    y: Number.isFinite(wy) ? wy : camera.y,
    zoom: nextZoom,
  };
  return options?.bounds
    ? clampCameraToBounds(nextCamera, options.bounds)
    : nextCamera;
}

/**
 * Applies a transient screen-space shake offset `(screenOffsetX, screenOffsetY)`
 * to produce a render-only camera snapshot without mutating or drifting the
 * authoritative camera target.
 */
export function applyCameraShakeOffset(
  camera: CameraState,
  screenOffsetX: number,
  screenOffsetY: number
): CameraState {
  const safeZoom = clampZoom(camera.zoom);
  const dx = Number.isFinite(screenOffsetX) ? screenOffsetX : 0;
  const dy = Number.isFinite(screenOffsetY) ? screenOffsetY : 0;
  if (dx === 0 && dy === 0) {
    return camera;
  }
  return {
    x: camera.x - dx / safeZoom,
    y: camera.y - dy / safeZoom,
    zoom: safeZoom,
  };
}

export function createIdleDragState(): CameraDragState {
  return {
    active: false,
    pointerId: null,
    button: -1,
    startClientX: 0,
    startClientY: 0,
    lastClientX: 0,
    lastClientY: 0,
    movedPastDeadzone: false,
  };
}

export function beginPointerDrag(
  pointerId: number,
  button: number,
  clientX: number,
  clientY: number
): CameraDragState {
  // All buttons wait until actual movement past their deadzone so plain clicks
  // (left select/move, right cancel armed skill) are never swallowed as drags.
  return {
    active: true,
    pointerId,
    button,
    startClientX: clientX,
    startClientY: clientY,
    lastClientX: clientX,
    lastClientY: clientY,
    movedPastDeadzone: false,
  };
}

export interface DragUpdateResult {
  readonly state: CameraDragState;
  readonly dx: number;
  readonly dy: number;
  readonly shouldPan: boolean;
}

export function updatePointerDrag(
  drag: CameraDragState,
  pointerId: number,
  clientX: number,
  clientY: number,
  deadzonePx?: number
): DragUpdateResult {
  if (!drag.active || drag.pointerId !== pointerId) {
    return { state: drag, dx: 0, dy: 0, shouldPan: false };
  }

  const effectiveDeadzone =
    deadzonePx !== undefined
      ? deadzonePx
      : drag.button === 1
        ? 0
        : drag.button === 2
          ? 4
          : DRAG_DEADZONE_PX;
  const distFromStart = Math.hypot(
    clientX - drag.startClientX,
    clientY - drag.startClientY
  );
  const crossedDeadzone =
    drag.movedPastDeadzone ||
    (effectiveDeadzone === 0
      ? distFromStart > 0
      : distFromStart >= effectiveDeadzone);

  if (!crossedDeadzone) {
    return {
      state: {
        ...drag,
        lastClientX: clientX,
        lastClientY: clientY,
      },
      dx: 0,
      dy: 0,
      shouldPan: false,
    };
  }

  // First frame crossing deadzone on left-drag consumes delta from start so there is no jump
  const dx = drag.movedPastDeadzone
    ? clientX - drag.lastClientX
    : clientX - drag.startClientX;
  const dy = drag.movedPastDeadzone
    ? clientY - drag.lastClientY
    : clientY - drag.startClientY;

  return {
    state: {
      ...drag,
      lastClientX: clientX,
      lastClientY: clientY,
      movedPastDeadzone: true,
    },
    dx,
    dy,
    shouldPan: dx !== 0 || dy !== 0,
  };
}
