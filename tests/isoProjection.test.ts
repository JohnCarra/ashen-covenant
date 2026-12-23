import { describe, expect, it } from "vitest";
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  gridToScreen,
  gridToWorld,
  screenToTile,
  screenToWorld,
  worldToGrid,
  worldToScreen,
} from "../src/render/isoProjection";

describe("isoProjection", () => {
  it("clamps zoom into [0.75, 2.0] and falls back cleanly on non-finite input", () => {
    expect(clampZoom(0.2)).toBe(MIN_ZOOM);
    expect(clampZoom(1.25)).toBe(1.25);
    expect(clampZoom(5)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(DEFAULT_ZOOM);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(DEFAULT_ZOOM);
  });

  it("round-trips gridToWorld and worldToGrid accurately", () => {
    for (const [gx, gy] of [
      [0, 0],
      [4, 18],
      [15.5, 12.25],
      [29, 15],
    ]) {
      const world = gridToWorld(gx, gy);
      const back = worldToGrid(world.wx, world.wy);
      expect(back.gx).toBeCloseTo(gx, 6);
      expect(back.gy).toBeCloseTo(gy, 6);
    }
  });

  it("round-trips worldToScreen and screenToWorld across zoom levels and camera offsets", () => {
    const zooms = [MIN_ZOOM, 1.0, 1.5, MAX_ZOOM];
    for (const zoom of zooms) {
      const camera = { x: 180, y: -90, zoom };
      const world = { wx: -42, wy: 310 };
      const screen = worldToScreen(world.wx, world.wy, camera, 1280, 720);
      const back = screenToWorld(screen.sx, screen.sy, camera, 1280, 720);
      expect(back.wx).toBeCloseTo(world.wx, 6);
      expect(back.wy).toBeCloseTo(world.wy, 6);
    }
  });

  it("hits exact isometric diamonds with screenToTile and rejects out-of-bounds", () => {
    const camera = { x: 0, y: 300, zoom: 1.25 };
    const vw = 1280;
    const vh = 720;

    for (const [gx, gy] of [
      [0, 0],
      [4, 18],
      [20, 10],
      [29, 15],
    ]) {
      const screen = gridToScreen(gx, gy, camera, vw, vh);
      expect(screenToTile(screen.sx, screen.sy, camera, vw, vh, 30, 30)).toEqual({
        x: gx,
        y: gy,
      });
    }

    const outside = gridToScreen(-1, 5, camera, vw, vh);
    expect(screenToTile(outside.sx, outside.sy, camera, vw, vh, 30, 30)).toBeNull();
    const far = gridToScreen(30, 15, camera, vw, vh);
    expect(screenToTile(far.sx, far.sy, camera, vw, vh, 30, 30)).toBeNull();
  });
});
