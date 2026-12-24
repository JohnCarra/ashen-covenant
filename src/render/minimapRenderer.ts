import { getChestFlagId, type GameSessionState } from "../core/session";
import { screenToWorld, worldToGrid, type CameraState } from "./isoProjection";

export function minimapPointerToGrid(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  gridWidth: number,
  gridHeight: number
): { readonly gx: number; readonly gy: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const gx = Math.max(
    0,
    Math.min(gridWidth - 1, ((clientX - rect.left) / rect.width) * gridWidth)
  );
  const gy = Math.max(
    0,
    Math.min(gridHeight - 1, ((clientY - rect.top) / rect.height) * gridHeight)
  );
  return { gx, gy };
}

export function renderMinimapCanvas(
  canvas: HTMLCanvasElement,
  session: GameSessionState,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { grid } = session.combat;
  const cw = canvas.width;
  const ch = canvas.height;
  const tw = cw / grid.width;
  const th = ch / grid.height;

  ctx.fillStyle = "#06070a";
  ctx.fillRect(0, 0, cw, ch);

  // Terrain & FoW
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const vis = session.fog[y]?.[x] ?? 0;
      if (vis === 0) continue;

      const isWall = grid.tiles[y][x] === "wall";
      const surface = session.surfaces[y]?.[x];
      if (isWall) {
        ctx.fillStyle = vis === 2 ? "#5e626e" : "#30333b";
      } else if (surface === "water") {
        ctx.fillStyle = vis === 2 ? "#35667e" : "#1d3847";
      } else {
        ctx.fillStyle = vis === 2 ? "#2d2a27" : "#1b1918";
      }
      ctx.fillRect(x * tw, y * th, Math.ceil(tw), Math.ceil(th));
    }
  }

  // Exit tile
  if ((session.fog[session.exitTile.y]?.[session.exitTile.x] ?? 0) > 0) {
    ctx.fillStyle = "#6ee892";
    ctx.fillRect(
      session.exitTile.x * tw - 1,
      session.exitTile.y * th - 1,
      tw + 2,
      th + 2
    );
  }

  // Forbidden Vial pedestal & Loot Chests
  for (const prop of session.props) {
    if (prop.type !== "vial_pedestal" && prop.type !== "chest") continue;
    if ((session.fog[prop.position.y]?.[prop.position.x] ?? 0) === 0) continue;
    if (prop.type === "chest") {
      const opened = session.factions.flags[getChestFlagId(prop)] === true;
      ctx.fillStyle = opened ? "#6b5d4c" : "#f0c15a";
      const s = Math.max(4, tw * 0.9);
      ctx.fillRect(
        (prop.position.x + 0.5) * tw - s / 2,
        (prop.position.y + 0.5) * th - s / 2,
        s,
        s
      );
      continue;
    }
    const drained =
      prop.flagId !== undefined && session.factions.flags[prop.flagId] === true;
    ctx.fillStyle = drained ? "#656170" : "#c785ff";
    ctx.beginPath();
    ctx.arc(
      (prop.position.x + 0.5) * tw,
      (prop.position.y + 0.5) * th,
      Math.max(2.5, tw * 0.55),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Doors, Levers, and Detected Traps
  for (const door of session.doors) {
    if ((session.fog[door.y]?.[door.x] ?? 0) === 0) continue;
    ctx.fillStyle = door.isOpen
      ? "#7f7b72"
      : door.locked
        ? "#e88b48"
        : "#b89058";
    ctx.fillRect(door.x * tw, door.y * th, Math.ceil(tw), Math.ceil(th));
  }
  for (const lever of session.levers) {
    if ((session.fog[lever.y]?.[lever.x] ?? 0) === 0) continue;
    ctx.fillStyle = lever.pulled ? "#6ce6b8" : "#62d4ff";
    ctx.beginPath();
    ctx.arc(
      (lever.x + 0.5) * tw,
      (lever.y + 0.5) * th,
      Math.max(2.2, tw * 0.45),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  for (const trap of session.traps) {
    if (!trap.detected || !trap.armed) continue;
    if ((session.fog[trap.y]?.[trap.x] ?? 0) === 0) continue;
    const cx = (trap.x + 0.5) * tw;
    const cy = (trap.y + 0.5) * th;
    const r = Math.max(2.4, tw * 0.48);
    ctx.fillStyle = "#ff5c4a";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
  }
  for (const forge of session.forges) {
    if ((session.fog[forge.y]?.[forge.x] ?? 0) === 0) continue;
    const s = Math.max(4, tw * 0.92);
    ctx.fillStyle = "#ff9642";
    ctx.fillRect(
      (forge.x + 0.5) * tw - s / 2,
      (forge.y + 0.5) * th - s / 2,
      s,
      s
    );
  }

  // NPCs
  for (const npc of session.npcs) {
    if ((session.fog[npc.position.y]?.[npc.position.x] ?? 0) === 0) continue;
    ctx.fillStyle = "#ecc968";
    ctx.beginPath();
    ctx.arc(
      (npc.position.x + 0.5) * tw,
      (npc.position.y + 0.5) * th,
      Math.max(2.3, tw * 0.5),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Units (enemies only when visible!)
  for (const unit of session.combat.units) {
    if (unit.hp <= 0) continue;
    const vis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
    if (unit.faction === "enemy" && vis !== 2) continue;

    ctx.fillStyle = unit.isPlayer
      ? "#80d4ff"
      : unit.faction === "player"
        ? "#4fd1c5"
        : "#f05b5b";
    ctx.beginPath();
    ctx.arc(
      (unit.position.x + 0.5) * tw,
      (unit.position.y + 0.5) * th,
      Math.max(2.5, tw * 0.58),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // White camera-viewport bounding box (computed from the 4 screen corners!)
  const corners = [
    screenToWorld(0, 0, camera, viewportWidth, viewportHeight),
    screenToWorld(viewportWidth, 0, camera, viewportWidth, viewportHeight),
    screenToWorld(
      viewportWidth,
      viewportHeight,
      camera,
      viewportWidth,
      viewportHeight
    ),
    screenToWorld(0, viewportHeight, camera, viewportWidth, viewportHeight),
  ].map((p) => worldToGrid(p.wx, p.wy));

  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(corners[0].gx * tw, corners[0].gy * th);
  ctx.lineTo(corners[1].gx * tw, corners[1].gy * th);
  ctx.lineTo(corners[2].gx * tw, corners[2].gy * th);
  ctx.lineTo(corners[3].gx * tw, corners[3].gy * th);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}
