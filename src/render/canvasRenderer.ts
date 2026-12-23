import type { GameSessionState, ReachableTile, ZoneTheme } from "../core/session";
import type { Position } from "../core/grid";

export interface RenderOptions {
  readonly reachableTiles: readonly ReachableTile[];
  readonly attackableIds: readonly string[];
  readonly hoveredTile: Position | null;
}

interface ThemePalette {
  readonly bg: string;
  readonly floorA: string;
  readonly floorB: string;
  readonly wallTop: string;
  readonly wallFace: string;
  readonly gridLine: string;
  readonly exitGlow: string;
  readonly exitGlyph: string;
  readonly torchGlow: string | null;
}

const PALETTES: Readonly<Record<ZoneTheme, ThemePalette>> = {
  foundry_interior: {
    bg: "#0e1015",
    floorA: "#242832",
    floorB: "#1f232c",
    wallTop: "#414857",
    wallFace: "#2d323e",
    gridLine: "rgba(255, 240, 210, 0.06)",
    exitGlow: "rgba(93, 166, 107, 0.28)",
    exitGlyph: "#89d697",
    torchGlow: "rgba(217, 130, 54, 0.16)",
  },
  historic_daylight: {
    bg: "#d9d0be",
    floorA: "#e6dece",
    floorB: "#ddd3c0",
    wallTop: "#8a8172",
    wallFace: "#696155",
    gridLine: "rgba(50, 42, 30, 0.12)",
    exitGlow: "rgba(62, 138, 76, 0.25)",
    exitGlyph: "#2d7a3c",
    torchGlow: null,
  },
};

function getTokenInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function getTileFromPointer(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  gridWidth: number,
  gridHeight: number
): Position | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;
  const x = Math.floor(relX * gridWidth);
  const y = Math.floor(relY * gridHeight);
  if (x < 0 || y < 0 || x >= gridWidth || y >= gridHeight) {
    return null;
  }
  return { x, y };
}

export function renderGameCanvas(
  canvas: HTMLCanvasElement,
  session: GameSessionState,
  options: RenderOptions
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const { grid } = session.combat;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = Math.max(240, Math.round(rect.width || 600));

  if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  const palette = PALETTES[session.zoneTheme];
  const tileW = size / grid.width;
  const tileH = size / grid.height;

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, size, size);

  // 1. Tiles
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const px = x * tileW;
      const py = y * tileH;
      const tile = grid.tiles[y][x];

      if (tile === "wall") {
        ctx.fillStyle = palette.wallFace;
        ctx.fillRect(px, py, tileW, tileH);
        ctx.fillStyle = palette.wallTop;
        ctx.fillRect(px + 2, py + 2, tileW - 4, tileH * 0.72);
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tileW - 1, tileH - 1);
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
        ctx.fillRect(px, py, tileW, tileH);
        ctx.strokeStyle = palette.gridLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tileW - 1, tileH - 1);
      }
    }
  }

  // Subtle warm foundry brazier glow around doorway & starting room
  if (palette.torchGlow) {
    const glowSpots: readonly Position[] = [
      { x: 2.5, y: 4.5 },
      { x: 6.5, y: 5.5 },
      { x: 9.5, y: 5.5 },
    ];
    for (const spot of glowSpots) {
      const gx = spot.x * tileW;
      const gy = spot.y * tileH;
      const radius = tileW * 3.1;
      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, radius);
      grad.addColorStop(0, palette.torchGlow);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
  }

  // 2. Exit Gate tile
  const ex = session.exitTile.x * tileW;
  const ey = session.exitTile.y * tileH;
  ctx.fillStyle = palette.exitGlow;
  ctx.fillRect(ex + 2, ey + 2, tileW - 4, tileH - 4);
  ctx.strokeStyle = palette.exitGlyph;
  ctx.lineWidth = 2;
  ctx.strokeRect(ex + 4, ey + 4, tileW - 8, tileH - 8);
  ctx.fillStyle = palette.exitGlyph;
  ctx.font = `bold ${Math.max(9, Math.floor(tileW * 0.21))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EXIT", ex + tileW / 2, ey + tileH / 2);

  // 3. Reachable move tiles
  for (const tile of options.reachableTiles) {
    const px = tile.x * tileW;
    const py = tile.y * tileH;
    ctx.fillStyle = "rgba(59, 166, 160, 0.24)";
    ctx.fillRect(px + 2, py + 2, tileW - 4, tileH - 4);
    ctx.strokeStyle = "rgba(78, 194, 188, 0.65)";
    ctx.lineWidth = 1.25;
    ctx.strokeRect(px + 2.5, py + 2.5, tileW - 5, tileH - 5);
  }

  // 4. Hover reticle
  if (options.hoveredTile) {
    const hx = options.hoveredTile.x * tileW;
    const hy = options.hoveredTile.y * tileH;
    ctx.strokeStyle = "rgba(245, 223, 176, 0.75)";
    ctx.lineWidth = 2;
    ctx.strokeRect(hx + 2, hy + 2, tileW - 4, tileH - 4);
  }

  // 5. Dead unit ash markers
  for (const unit of session.combat.units) {
    if (unit.hp > 0) continue;
    const cx = (unit.position.x + 0.5) * tileW;
    const cy = (unit.position.y + 0.5) * tileH;
    ctx.fillStyle = "rgba(120, 114, 106, 0.35)";
    ctx.beginPath();
    ctx.arc(cx, cy, tileW * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(180, 170, 155, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 5);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.moveTo(cx + 5, cy - 5);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.stroke();
  }

  // 6. NPCs
  for (const npc of session.npcs) {
    const cx = (npc.position.x + 0.5) * tileW;
    const cy = (npc.position.y + 0.5) * tileH;
    const r = tileW * 0.34;

    ctx.fillStyle = "#5c4a26";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e3c067";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = "#fff1cf";
    ctx.font = `bold ${Math.max(10, Math.floor(tileW * 0.24))}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(getTokenInitials(npc.name), cx, cy + 1);

    // Subtle talk bubble pip
    ctx.fillStyle = "#e3c067";
    ctx.beginPath();
    ctx.arc(cx + r * 0.78, cy - r * 0.78, Math.max(5, tileW * 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#181512";
    ctx.font = `bold ${Math.max(8, Math.floor(tileW * 0.16))}px sans-serif`;
    ctx.fillText("?", cx + r * 0.78, cy - r * 0.76);
  }

  // 7. Living combat units
  const attackableSet = new Set(options.attackableIds);
  for (const unit of session.combat.units) {
    if (unit.hp <= 0) continue;

    const cx = (unit.position.x + 0.5) * tileW;
    const cy = (unit.position.y + 0.5) * tileH;
    const r = tileW * 0.35;
    const isSelected = unit.id === session.selectedUnitId;
    const isAttackable = attackableSet.has(unit.id);

    if (isSelected) {
      ctx.strokeStyle = "#62ded7";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isAttackable) {
      ctx.strokeStyle = "#f26464";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    let fill = "#284c59";
    let stroke = "#6ec7c2";
    if (unit.isPlayer) {
      fill = "#2d526e";
      stroke = "#9ad3ff";
    } else if (unit.faction === "enemy") {
      fill = "#632828";
      stroke = "#eb7878";
    } else if (unit.name.includes("Boar")) {
      fill = "#4c493e";
      stroke = "#d1be92";
    } else if (unit.name.includes("Wisp")) {
      fill = "#6a4722";
      stroke = "#ffbe63";
    }

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#f6f0e6";
    ctx.font = `bold ${Math.max(10, Math.floor(tileW * 0.24))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(getTokenInitials(unit.name), cx, cy - 1);

    // HP micro-bar above token
    const barW = tileW * 0.72;
    const barH = 4;
    const bx = cx - barW / 2;
    const by = unit.position.y * tileH + 3;
    const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = unit.faction === "enemy" ? "#e05858" : "#61c479";
    ctx.fillRect(bx, by, barW * hpRatio, barH);

    // AP pips underneath player units
    if (unit.faction === "player" && unit.maxAp > 0) {
      const pipR = 2;
      const spacing = 5.5;
      const totalW = (unit.maxAp - 1) * spacing;
      const startX = cx - totalW / 2;
      const py = (unit.position.y + 1) * tileH - 5;
      for (let i = 0; i < unit.maxAp; i++) {
        ctx.fillStyle = i < unit.currentAp ? "#f0ca7d" : "rgba(255,255,255,0.18)";
        ctx.beginPath();
        ctx.arc(startX + i * spacing, py, pipR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}
