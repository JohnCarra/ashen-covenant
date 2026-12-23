export interface Position {
  readonly x: number;
  readonly y: number;
}

export type TileType = "floor" | "wall";

export interface GridMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly TileType[])[];
}

const ORTHOGONAL_DIRS: readonly Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function posKey(pos: Position): string {
  return `${pos.x},${pos.y}`;
}

export function positionsEqual(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y;
}

export function isInBounds(grid: GridMap, pos: Position): boolean {
  return (
    Number.isInteger(pos.x) &&
    Number.isInteger(pos.y) &&
    pos.x >= 0 &&
    pos.y >= 0 &&
    pos.x < grid.width &&
    pos.y < grid.height
  );
}

export function isWalkable(grid: GridMap, pos: Position): boolean {
  return isInBounds(grid, pos) && grid.tiles[pos.y][pos.x] !== "wall";
}

export function manhattanDistance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function createGridMap(
  width: number,
  height: number,
  walls: readonly Position[] = []
): GridMap {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError(
      `Grid dimensions must be positive integers, received: ${width}x${height}`
    );
  }

  const tiles: TileType[][] = Array.from({ length: height }, () =>
    Array.from<TileType>({ length: width }).fill("floor")
  );

  const grid: GridMap = { width, height, tiles };

  for (const wall of walls) {
    if (!isInBounds(grid, wall)) {
      throw new RangeError(
        `Wall position (${wall.x}, ${wall.y}) is out of bounds for ${width}x${height} grid`
      );
    }
    tiles[wall.y][wall.x] = "wall";
  }

  return grid;
}

/**
 * Bresenham line-of-sight check between two grid positions.
 * Returns false if either endpoint is out of bounds or any strictly
 * intermediate tile is a "wall". Units never block LoS.
 */
export function hasLineOfSight(
  grid: GridMap,
  from: Position,
  to: Position
): boolean {
  if (!isInBounds(grid, from) || !isInBounds(grid, to)) {
    return false;
  }

  if (positionsEqual(from, to)) {
    return true;
  }

  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }

    if (x0 === x1 && y0 === y1) {
      return true;
    }

    if (grid.tiles[y0][x0] === "wall") {
      return false;
    }
  }
}

/**
 * 4-directional shortest-path BFS around walls and blocked positions.
 * Returns the sequence of tiles to step onto (excluding start, including goal),
 * [] when start === goal, or null when unreachable.
 */
export function findShortestPath(
  grid: GridMap,
  start: Position,
  goal: Position,
  blockedPositions: readonly Position[] = []
): readonly Position[] | null {
  if (!isInBounds(grid, start) || !isWalkable(grid, goal)) {
    return null;
  }

  if (positionsEqual(start, goal)) {
    return [];
  }

  const blocked = new Set<string>();
  for (const pos of blockedPositions) {
    blocked.add(posKey(pos));
  }

  if (blocked.has(posKey(goal))) {
    return null;
  }

  const startKey = posKey(start);
  const goalKey = posKey(goal);
  const visited = new Set<string>([startKey]);
  const parent = new Map<string, Position>();
  const queue: Position[] = [start];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];

    for (const dir of ORTHOGONAL_DIRS) {
      const next: Position = { x: current.x + dir.x, y: current.y + dir.y };
      const key = posKey(next);

      if (visited.has(key) || !isWalkable(grid, next) || blocked.has(key)) {
        continue;
      }

      visited.add(key);
      parent.set(key, current);

      if (key === goalKey) {
        const path: Position[] = [];
        let cursor: Position = next;
        while (!positionsEqual(cursor, start)) {
          path.push(cursor);
          cursor = parent.get(posKey(cursor))!;
        }
        path.reverse();
        return path;
      }

      queue.push(next);
    }
  }

  return null;
}
