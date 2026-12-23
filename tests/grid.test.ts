import { describe, expect, it } from "vitest";
import {
  createGridMap,
  findShortestPath,
  hasLineOfSight,
  isInBounds,
  isWalkable,
  manhattanDistance,
} from "../src/core";

describe("grid helpers", () => {
  it("creates maps with walls and validates bounds", () => {
    const grid = createGridMap(5, 4, [{ x: 2, y: 1 }]);

    expect(isInBounds(grid, { x: 0, y: 0 })).toBe(true);
    expect(isInBounds(grid, { x: 5, y: 0 })).toBe(false);
    expect(isInBounds(grid, { x: 1.5, y: 0 })).toBe(false);
    expect(isWalkable(grid, { x: 2, y: 1 })).toBe(false);
    expect(isWalkable(grid, { x: 1, y: 1 })).toBe(true);

    expect(() => createGridMap(0, 4)).toThrow(RangeError);
    expect(() => createGridMap(4, 4, [{ x: 4, y: 0 }])).toThrow(RangeError);
  });

  it("computes Manhattan distance", () => {
    expect(manhattanDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(7);
    expect(manhattanDistance({ x: 2, y: 2 }, { x: 2, y: 2 })).toBe(0);
  });

  it("checks Bresenham line of sight across walls and open tiles", () => {
    const grid = createGridMap(6, 5, [
      { x: 2, y: 2 },
      { x: 3, y: 0 },
    ]);

    expect(hasLineOfSight(grid, { x: 0, y: 2 }, { x: 4, y: 2 })).toBe(false);
    expect(hasLineOfSight(grid, { x: 0, y: 1 }, { x: 4, y: 1 })).toBe(true);
    expect(hasLineOfSight(grid, { x: 1, y: 1 }, { x: 3, y: 3 })).toBe(false);
    expect(hasLineOfSight(grid, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    expect(hasLineOfSight(grid, { x: -1, y: 0 }, { x: 1, y: 0 })).toBe(false);
  });

  it("finds 4-directional shortest path around walls and respects doorway blocking", () => {
    // Vertical wall at x=2 with a single doorway at (2, 1)
    const grid = createGridMap(5, 3, [
      { x: 2, y: 0 },
      { x: 2, y: 2 },
    ]);

    const openPath = findShortestPath(grid, { x: 0, y: 1 }, { x: 4, y: 1 });
    expect(openPath).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ]);

    // A single living unit at (2, 1) seals the doorway
    const blockedPath = findShortestPath(
      grid,
      { x: 0, y: 1 },
      { x: 4, y: 1 },
      [{ x: 2, y: 1 }]
    );
    expect(blockedPath).toBeNull();

    expect(findShortestPath(grid, { x: 1, y: 1 }, { x: 1, y: 1 })).toEqual([]);
    expect(findShortestPath(grid, { x: 0, y: 1 }, { x: 2, y: 0 })).toBeNull();
    expect(findShortestPath(grid, { x: 0, y: 1 }, { x: 9, y: 9 })).toBeNull();
  });
});
