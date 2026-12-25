import type { WorldMapNodeView, WorldMapStateView } from "../core/worldMap";

export interface WorldMapCallbacks {
  readonly onSelectNode: (zoneId: string) => void;
  readonly onTravel: (zoneId: string) => void;
  readonly onOpenTrade: () => void;
  readonly onClose: () => void;
}

export interface ChapterVictoryView {
  readonly characterName: string;
  readonly className: string;
  readonly day: number;
  readonly zonesCleared: number;
  readonly totalZones: number;
  readonly corruption: number;
  readonly boundConstructCount: number;
}

export interface ChapterVictoryCallbacks {
  readonly onOpenWorldMap: () => void;
  readonly onNewGame: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createLockSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "wm-seal-icon");

  const shackle = document.createElementNS(svgNs, "path");
  shackle.setAttribute("d", "M7 11V8a5 5 0 0 1 10 0v3");
  shackle.setAttribute("fill", "none");
  shackle.setAttribute("stroke", "currentColor");
  shackle.setAttribute("stroke-width", "2.2");
  shackle.setAttribute("stroke-linecap", "round");

  const body = document.createElementNS(svgNs, "rect");
  body.setAttribute("x", "5");
  body.setAttribute("y", "11");
  body.setAttribute("width", "14");
  body.setAttribute("height", "10");
  body.setAttribute("rx", "2");
  body.setAttribute("fill", "currentColor");

  const keyhole = document.createElementNS(svgNs, "circle");
  keyhole.setAttribute("cx", "12");
  keyhole.setAttribute("cy", "15.8");
  keyhole.setAttribute("r", "1.4");
  keyhole.setAttribute("fill", "#2a2622");

  svg.append(shackle, body, keyhole);
  return svg;
}

function createTownEmblemSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "19");
  svg.setAttribute("height", "19");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "wm-seal-icon");

  const roof = document.createElementNS(svgNs, "path");
  roof.setAttribute("d", "M4 11.5L12 5l8 6.5");
  roof.setAttribute("fill", "none");
  roof.setAttribute("stroke", "currentColor");
  roof.setAttribute("stroke-width", "2.2");
  roof.setAttribute("stroke-linecap", "round");
  roof.setAttribute("stroke-linejoin", "round");

  const walls = document.createElementNS(svgNs, "path");
  walls.setAttribute("d", "M6.5 10.5V19h11v-8.5");
  walls.setAttribute("fill", "none");
  walls.setAttribute("stroke", "currentColor");
  walls.setAttribute("stroke-width", "2");
  walls.setAttribute("stroke-linejoin", "round");

  const door = document.createElementNS(svgNs, "rect");
  door.setAttribute("x", "10.2");
  door.setAttribute("y", "13.2");
  door.setAttribute("width", "3.6");
  door.setAttribute("height", "5.8");
  door.setAttribute("fill", "currentColor");

  svg.append(roof, walls, door);
  return svg;
}

function createSealEmblemSvg(cleared: boolean): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "19");
  svg.setAttribute("height", "19");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "wm-seal-icon");

  if (cleared) {
    const check = document.createElementNS(svgNs, "path");
    check.setAttribute("d", "M5.5 12.6l4.2 4.2L18.5 7.8");
    check.setAttribute("fill", "none");
    check.setAttribute("stroke", "currentColor");
    check.setAttribute("stroke-width", "2.6");
    check.setAttribute("stroke-linecap", "round");
    check.setAttribute("stroke-linejoin", "round");
    svg.appendChild(check);
  } else {
    const blade1 = document.createElementNS(svgNs, "path");
    blade1.setAttribute("d", "M6 6l12 12M18 6L6 18");
    blade1.setAttribute("fill", "none");
    blade1.setAttribute("stroke", "currentColor");
    blade1.setAttribute("stroke-width", "2.2");
    blade1.setAttribute("stroke-linecap", "round");
    const core = document.createElementNS(svgNs, "circle");
    core.setAttribute("cx", "12");
    core.setAttribute("cy", "12");
    core.setAttribute("r", "2.2");
    core.setAttribute("fill", "currentColor");
    svg.append(blade1, core);
  }
  return svg;
}

/** Deterministic PRNG for stable parchment speckles (no flicker on redraw). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawMountainRange(
  ctx: CanvasRenderingContext2D,
  peaks: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[],
  stroke: string,
  litFill: string,
  shadeFill: string
): void {
  for (const peak of peaks) {
    const leftX = peak.x - peak.w * 0.5;
    const rightX = peak.x + peak.w * 0.5;
    const baseY = peak.y;
    const apexY = peak.y - peak.h;
    const ridgeX = peak.x + peak.w * 0.04;

    // Lit western slope
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(peak.x, apexY);
    ctx.lineTo(ridgeX, baseY);
    ctx.closePath();
    ctx.fillStyle = litFill;
    ctx.fill();

    // Shaded eastern slope
    ctx.beginPath();
    ctx.moveTo(peak.x, apexY);
    ctx.lineTo(rightX, baseY);
    ctx.lineTo(ridgeX, baseY);
    ctx.closePath();
    ctx.fillStyle = shadeFill;
    ctx.fill();

    // Inked outline
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(peak.x, apexY);
    ctx.lineTo(rightX, baseY);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.stroke();

    // Subtle ridge line & cross-hatch strokes on shadow face
    ctx.beginPath();
    ctx.moveTo(peak.x, apexY);
    ctx.lineTo(peak.x + peak.w * 0.06, baseY - peak.h * 0.45);
    ctx.lineTo(ridgeX, baseY - peak.h * 0.05);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 1; i <= 3; i++) {
      const t = i * 0.22;
      const hx = peak.x + peak.w * 0.5 * t;
      const hy = apexY + peak.h * t;
      ctx.beginPath();
      ctx.moveTo(hx - peak.w * 0.06, hy + peak.h * 0.08);
      ctx.lineTo(hx + peak.w * 0.06, hy + peak.h * 0.02);
      ctx.strokeStyle = "rgba(62, 43, 25, 0.34)";
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }
}

function drawTreeCluster(
  ctx: CanvasRenderingContext2D,
  trees: readonly { readonly x: number; readonly y: number; readonly s: number }[]
): void {
  for (const t of trees) {
    const h = 14 * t.s;
    const w = 6.5 * t.s;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y - h);
    ctx.lineTo(t.x - w, t.y - h * 0.22);
    ctx.lineTo(t.x + w, t.y - h * 0.22);
    ctx.closePath();
    ctx.fillStyle = "rgba(79, 86, 60, 0.48)";
    ctx.fill();
    ctx.strokeStyle = "rgba(58, 48, 30, 0.55)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(t.x, t.y - h * 0.22);
    ctx.lineTo(t.x, t.y + 1);
    ctx.strokeStyle = "rgba(66, 48, 29, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawCompassRose(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle rhumb lines extending onto parchment
  ctx.strokeStyle = "rgba(92, 65, 36, 0.14)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * (r * 0.95), Math.sin(ang) * (r * 0.95));
    ctx.lineTo(Math.cos(ang) * (r * 3.1), Math.sin(ang) * (r * 3.1));
    ctx.stroke();
  }

  // Outer brass-ink rings
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(72, 48, 24, 0.65)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(72, 48, 24, 0.42)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Diagonal minor points
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.58);
    ctx.lineTo(r * 0.11, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = "rgba(148, 108, 52, 0.72)";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -r * 0.58);
    ctx.lineTo(-r * 0.11, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = "rgba(68, 46, 24, 0.72)";
    ctx.fill();
    ctx.restore();
  }

  // Cardinal major points
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const isNorth = i === 0;
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -r * (isNorth ? 1.05 : 0.84));
    ctx.lineTo(r * 0.16, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = isNorth ? "#8e2922" : "rgba(74, 49, 25, 0.88)";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -r * (isNorth ? 1.05 : 0.84));
    ctx.lineTo(-r * 0.16, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = isNorth ? "#d9b06a" : "rgba(218, 191, 140, 0.9)";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -r * (isNorth ? 1.05 : 0.84));
    ctx.lineTo(r * 0.16, 0);
    ctx.lineTo(0, 0);
    ctx.lineTo(-r * 0.16, 0);
    ctx.closePath();
    ctx.strokeStyle = "rgba(56, 36, 18, 0.8)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = "#c9a054";
  ctx.fill();
  ctx.strokeStyle = "#412a15";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Cardinal letters
  ctx.font = `700 ${Math.max(10, Math.round(r * 0.34))}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = "#472e17";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", 0, -r * 1.28);
  ctx.fillText("S", 0, r * 1.12);
  ctx.fillText("E", r * 1.14, 0);
  ctx.fillText("W", -r * 1.16, 0);

  ctx.restore();
}

function drawParchmentMapCanvas(
  canvas: HTMLCanvasElement,
  state: WorldMapStateView
): void {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(320, Math.round(rect.width || 960));
  const height = Math.max(240, Math.round(rect.height || 600));
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Weathered vellum parchment radial gradient
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  bg.addColorStop(0, "#f2e5c7");
  bg.addColorStop(0.58, "#e3cca0");
  bg.addColorStop(0.84, "#c9a874");
  bg.addColorStop(1, "#9a7445");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Soft stained ash-plains & coastal shade washes
  const ashWash = ctx.createRadialGradient(
    width * 0.28,
    height * 0.56,
    width * 0.03,
    width * 0.3,
    height * 0.56,
    width * 0.28
  );
  ashWash.addColorStop(0, "rgba(128, 114, 96, 0.24)");
  ashWash.addColorStop(1, "rgba(128, 114, 96, 0)");
  ctx.fillStyle = ashWash;
  ctx.fillRect(0, 0, width, height);

  const highlandWash = ctx.createRadialGradient(
    width * 0.72,
    height * 0.22,
    width * 0.02,
    width * 0.72,
    height * 0.24,
    width * 0.26
  );
  highlandWash.addColorStop(0, "rgba(112, 87, 56, 0.22)");
  highlandWash.addColorStop(1, "rgba(112, 87, 56, 0)");
  ctx.fillStyle = highlandWash;
  ctx.fillRect(0, 0, width, height);

  // 3. Deterministic parchment grain & aged speckles
  const rand = mulberry32(90521);
  for (let i = 0; i < 650; i++) {
    const px = rand() * width;
    const py = rand() * height;
    const sz = 0.7 + rand() * 1.9;
    const alpha = 0.03 + rand() * 0.075;
    ctx.fillStyle =
      rand() > 0.45
        ? `rgba(104, 72, 38, ${alpha.toFixed(3)})`
        : `rgba(255, 248, 228, ${(alpha * 0.85).toFixed(3)})`;
    ctx.fillRect(px, py, sz, sz);
  }

  // Subtle crease fold lines
  ctx.strokeStyle = "rgba(92, 62, 30, 0.09)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(width * 0.5, 0);
  ctx.lineTo(width * 0.5, height);
  ctx.moveTo(0, height * 0.5);
  ctx.lineTo(width, height * 0.5);
  ctx.stroke();

  // 4. Subtle inked topographic contour arcs
  ctx.strokeStyle = "rgba(98, 70, 38, 0.16)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.ellipse(width * 0.22, height * 0.65, width * 0.14, height * 0.13, -0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(width * 0.52, height * 0.49, width * 0.16, height * 0.14, 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 5. Winding slate-blue river ("Cinder Run") flowing NW -> SE under the road
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawRiverPath = () => {
    ctx.beginPath();
    ctx.moveTo(width * 0.34, height * -0.02);
    ctx.bezierCurveTo(
      width * 0.46,
      height * 0.16,
      width * 0.54,
      height * 0.24,
      width * 0.62,
      height * 0.37
    );
    ctx.bezierCurveTo(
      width * 0.7,
      height * 0.5,
      width * 0.61,
      height * 0.62,
      width * 0.72,
      height * 0.76
    );
    ctx.bezierCurveTo(
      width * 0.79,
      height * 0.85,
      width * 0.84,
      height * 0.94,
      width * 0.89,
      height * 1.04
    );
  };

  drawRiverPath();
  ctx.strokeStyle = "rgba(74, 58, 40, 0.35)";
  ctx.lineWidth = Math.max(14, width * 0.022);
  ctx.stroke();

  drawRiverPath();
  ctx.strokeStyle = "#8aa5ad";
  ctx.lineWidth = Math.max(10, width * 0.016);
  ctx.stroke();

  drawRiverPath();
  ctx.strokeStyle = "rgba(218, 236, 240, 0.55)";
  ctx.lineWidth = Math.max(2.5, width * 0.004);
  ctx.stroke();

  // River label
  ctx.save();
  ctx.translate(width * 0.67, height * 0.56);
  ctx.rotate(0.95);
  ctx.font = `italic ${Math.max(10, Math.round(width * 0.012))}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = "rgba(44, 68, 76, 0.78)";
  ctx.textAlign = "center";
  ctx.fillText("Cinder Run", 0, 0);
  ctx.restore();
  ctx.restore();

  // 6. Mountain ridges (northern Ashen Peaks, eastern crags, far-west ridge)
  const mStroke = "rgba(74, 50, 28, 0.72)";
  const mLit = "rgba(182, 152, 110, 0.65)";
  const mShade = "rgba(116, 90, 62, 0.52)";

  drawMountainRange(
    ctx,
    [
      { x: width * 0.14, y: height * 0.34, w: width * 0.08, h: height * 0.1 },
      { x: width * 0.19, y: height * 0.32, w: width * 0.1, h: height * 0.13 },
      { x: width * 0.25, y: height * 0.35, w: width * 0.08, h: height * 0.095 },
      { x: width * 0.3, y: height * 0.33, w: width * 0.075, h: height * 0.085 },
      { x: width * 0.57, y: height * 0.21, w: width * 0.07, h: height * 0.085 },
      { x: width * 0.63, y: height * 0.19, w: width * 0.095, h: height * 0.11 },
      { x: width * 0.69, y: height * 0.21, w: width * 0.075, h: height * 0.09 },
      { x: width * 0.88, y: height * 0.42, w: width * 0.08, h: height * 0.1 },
      { x: width * 0.92, y: height * 0.48, w: width * 0.09, h: height * 0.115 },
      { x: width * 0.86, y: height * 0.54, w: width * 0.07, h: height * 0.085 },
      { x: width * 0.09, y: height * 0.53, w: width * 0.068, h: height * 0.085 },
      { x: width * 0.12, y: height * 0.59, w: width * 0.075, h: height * 0.09 },
    ],
    mStroke,
    mLit,
    mShade
  );

  // 7. Sparse inked pine woods around hills and riverbanks
  drawTreeCluster(ctx, [
    { x: width * 0.34, y: height * 0.58, s: 1.0 },
    { x: width * 0.36, y: height * 0.61, s: 0.88 },
    { x: width * 0.39, y: height * 0.59, s: 0.95 },
    { x: width * 0.42, y: height * 0.36, s: 0.9 },
    { x: width * 0.45, y: height * 0.34, s: 1.05 },
    { x: width * 0.48, y: height * 0.37, s: 0.85 },
    { x: width * 0.64, y: height * 0.42, s: 0.92 },
    { x: width * 0.67, y: height * 0.45, s: 1.05 },
    { x: width * 0.7, y: height * 0.43, s: 0.82 },
    { x: width * 0.76, y: height * 0.64, s: 0.95 },
    { x: width * 0.79, y: height * 0.66, s: 0.88 },
    { x: width * 0.25, y: height * 0.48, s: 0.92 },
    { x: width * 0.28, y: height * 0.46, s: 0.8 },
  ]);

  // Regional cartographic labels
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(74, 49, 25, 0.58)";
  ctx.font = `italic 600 ${Math.max(11, Math.round(width * 0.0135))}px Georgia, "Times New Roman", serif`;
  ctx.fillText("Ashen Peaks", width * 0.22, height * 0.395);
  ctx.fillText("The Ash-Plains", width * 0.35, height * 0.72);
  ctx.fillText("Border Crags", width * 0.87, height * 0.61);

  ctx.font = `700 ${Math.max(18, Math.round(width * 0.025))}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = "rgba(62, 38, 17, 0.5)";
  ctx.fillText(state.regionName.toUpperCase(), width * 0.5, height * 0.145);

  ctx.font = `italic ${Math.max(11, Math.round(width * 0.0125))}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = "rgba(78, 52, 26, 0.56)";
  ctx.fillText("Charter of the Old Foundry · Frontier Survey", width * 0.5, height * 0.178);
  ctx.restore();

  // 8. Dashed travel roads connecting neighbor nodes
  const nodesById = new Map<string, WorldMapNodeView>();
  for (const node of state.nodes) {
    nodesById.set(node.id, node);
  }
  const drawnEdges = new Set<string>();

  for (const node of state.nodes) {
    for (const neighborId of node.neighbors) {
      const other = nodesById.get(neighborId);
      if (!other) continue;
      const edgeKey = [node.id, other.id].sort().join("::");
      if (drawnEdges.has(edgeKey)) continue;
      drawnEdges.add(edgeKey);

      const x1 = node.x * width;
      const y1 = node.y * height;
      const x2 = other.x * width;
      const y2 = other.y * height;
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const curveOffset = Math.min(34, dist * 0.14);
      const cx = mx + nx * curveOffset;
      const cy = my + ny * curveOffset;

      const bothUnlocked = node.unlocked && other.unlocked;

      // Soft road bed shadow under dashed ink path
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.strokeStyle = bothUnlocked
        ? "rgba(255, 244, 214, 0.65)"
        : "rgba(180, 158, 126, 0.35)";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.stroke();

      // Main dashed road ink
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.setLineDash(bothUnlocked ? [11, 8] : [5, 10]);
      ctx.strokeStyle = bothUnlocked
        ? "#5c331e"
        : "rgba(92, 68, 44, 0.45)";
      ctx.lineWidth = bothUnlocked ? 3.2 : 2.2;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 9. Compass rose (bottom-left above border, away from nodes & info card)
  drawCompassRose(
    ctx,
    Math.max(66, width * 0.09),
    height - Math.max(76, height * 0.13),
    Math.max(26, Math.min(40, width * 0.04))
  );

  // 10. Aged inner double border frame + soft edge vignette
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.36,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.68
  );
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(56, 32, 12, 0.38)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(68, 42, 19, 0.72)";
  ctx.lineWidth = 2.4;
  ctx.strokeRect(10, 10, width - 20, height - 20);

  ctx.strokeStyle = "rgba(94, 62, 32, 0.46)";
  ctx.lineWidth = 1;
  ctx.strokeRect(16, 16, width - 32, height - 32);
}

function getNodeStatusText(node: WorldMapNodeView): string {
  if (!node.unlocked) return "Locked";
  if (node.isTown) {
    if (node.isHostileTown) {
      return node.isCurrent ? "Current · Hostile Town" : "Hostile Town";
    }
    return node.isCurrent ? "Current · Safe Town" : "Town";
  }
  if (node.isCurrent) {
    return node.cleared
      ? "Current · Cleared"
      : `Current · ${node.hostileCount} Hostile${node.hostileCount === 1 ? "" : "s"}`;
  }
  if (node.cleared) return "Cleared";
  return `${node.hostileCount} Hostile${node.hostileCount === 1 ? "" : "s"}`;
}

export function renderWorldMapOverlay(
  container: HTMLElement,
  state: WorldMapStateView,
  selectedZoneId: string,
  callbacks: WorldMapCallbacks
): void {
  container.replaceChildren();

  const backdrop = el("div", "wm-backdrop");
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", `${state.regionName} Overworld Map`);

  const stage = el("div", "wm-stage");

  const canvas = el("canvas", "wm-canvas");
  stage.appendChild(canvas);

  // Top-left banner: <Current Zone Name> · Day <N>
  const banner = el("div", "wm-top-banner");
  banner.appendChild(
    el("span", "wm-top-banner-text", `${state.currentZoneName} · Day ${state.day}`)
  );
  stage.appendChild(banner);

  // Top-right legend: Amber Seal = Town · Crimson Seal = Hostile · Emerald Seal = Cleared
  const legend = el("div", "wm-legend");
  const townItem = el("span", "wm-legend-item");
  townItem.appendChild(el("span", "wm-legend-dot wm-dot-town"));
  townItem.appendChild(el("span", undefined, "Amber = Town"));

  const sep0 = el("span", "wm-legend-sep", "·");

  const hostileItem = el("span", "wm-legend-item");
  hostileItem.appendChild(el("span", "wm-legend-dot wm-dot-hostile"));
  hostileItem.appendChild(el("span", undefined, "Crimson = Hostile"));

  const sep = el("span", "wm-legend-sep", "·");

  const clearedItem = el("span", "wm-legend-item");
  clearedItem.appendChild(el("span", "wm-legend-dot wm-dot-cleared"));
  clearedItem.appendChild(el("span", undefined, "Emerald = Cleared"));

  legend.append(townItem, sep0, hostileItem, sep, clearedItem);
  stage.appendChild(legend);

  // Clickable wax-seal nodes positioned directly over canvas road endpoints
  const nodesLayer = el("div", "wm-nodes-layer");
  const selectedNode =
    state.nodes.find((node) => node.id === selectedZoneId) ??
    state.nodes.find((node) => node.isCurrent) ??
    state.nodes[0];

  for (const node of state.nodes) {
    const isSelected = selectedNode?.id === node.id;
    const classes = [
      "wm-node",
      node.isCurrent ? "wm-node-current" : "",
      isSelected ? "wm-node-selected" : "",
      !node.unlocked ? "wm-node-locked" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const btn = el("button", classes);
    btn.type = "button";
    btn.style.left = `${(node.x * 100).toFixed(2)}%`;
    btn.style.top = `${(node.y * 100).toFixed(2)}%`;
    btn.setAttribute(
      "aria-label",
      `${node.name} (${getNodeStatusText(node)})`
    );
    btn.onclick = () => callbacks.onSelectNode(node.id);

    const isFriendlyTown = node.isTown && !node.isHostileTown;
    const sealClasses = [
      "wm-seal",
      !node.unlocked
        ? "wm-seal-locked"
        : isFriendlyTown
          ? "wm-seal-town"
          : node.cleared
            ? "wm-seal-cleared"
            : "wm-seal-hostile",
    ].join(" ");
    const seal = el("span", sealClasses);
    seal.appendChild(
      !node.unlocked
        ? createLockSvg()
        : isFriendlyTown
          ? createTownEmblemSvg()
          : createSealEmblemSvg(node.cleared)
    );

    const plaque = el("span", "wm-node-plaque");
    plaque.appendChild(el("span", "wm-node-name", node.name));
    const metaTone = !node.unlocked
      ? "wm-meta-locked"
      : isFriendlyTown
        ? "wm-meta-town"
        : node.cleared
          ? "wm-meta-cleared"
          : "wm-meta-hostile";
    plaque.appendChild(
      el("span", `wm-node-meta ${metaTone}`, getNodeStatusText(node))
    );

    btn.append(seal, plaque);
    nodesLayer.appendChild(btn);
  }
  stage.appendChild(nodesLayer);

  // Bottom info card & Travel / Return controls
  if (selectedNode) {
    const card = el("div", "wm-info-card");
    const infoLeft = el("div", "wm-info-left");

    const metaRow = el("div", "wm-info-meta-row");
    metaRow.appendChild(el("span", "wm-info-region", selectedNode.regionLabel));
    const selectedIsFriendlyTown =
      selectedNode.isTown && !selectedNode.isHostileTown;
    const badgeClass = !selectedNode.unlocked
      ? "wm-status-badge wm-badge-locked"
      : selectedIsFriendlyTown
        ? "wm-status-badge wm-badge-town"
        : selectedNode.cleared
          ? "wm-status-badge wm-badge-cleared"
          : "wm-status-badge wm-badge-hostile";
    metaRow.appendChild(
      el("span", badgeClass, getNodeStatusText(selectedNode))
    );
    if (selectedNode.isTown && selectedNode.unlocked) {
      metaRow.appendChild(
        el(
          "span",
          `wm-status-badge ${selectedNode.isHostileTown ? "wm-badge-hostile" : "wm-badge-town"}`,
          selectedNode.isHostileTown ? "Town · Hostile" : "Hub Town · Auto-Rest"
        )
      );
    } else if (selectedNode.cleared && selectedNode.unlocked) {
      metaRow.appendChild(
        el("span", "wm-status-badge wm-badge-cleared", "Zone Cleared")
      );
    }
    if (selectedNode.isVictoryZone && selectedNode.unlocked) {
      metaRow.appendChild(
        el("span", "wm-status-badge wm-badge-finale", "Chapter Finale")
      );
    }

    infoLeft.appendChild(metaRow);
    infoLeft.appendChild(el("h3", "wm-info-title", selectedNode.name));
    infoLeft.appendChild(el("p", "wm-info-desc", selectedNode.description));

    const noteText = !state.canTravel && state.travelBlockedReason
      ? state.travelBlockedReason
      : !selectedNode.unlocked
        ? (selectedNode.lockReason ??
          "Clear the previous zone to unlock this location.")
        : selectedNode.isCurrent
          ? "Your party is currently encamped here."
          : `Travel takes 1 day (Day ${state.day} → Day ${state.day + 1}) and restores HP & available Soul-Breath.`;
    infoLeft.appendChild(el("div", "wm-info-note", noteText));

    const actions = el("div", "wm-info-actions");
    const travelBtn = el("button", "wm-btn wm-btn-travel", "Travel");
    travelBtn.type = "button";
    const canTravelToNode =
      state.canTravel && selectedNode.unlocked && !selectedNode.isCurrent;
    travelBtn.disabled = !canTravelToNode;
    travelBtn.onclick = () => callbacks.onTravel(selectedNode.id);

    const tradeBtn = el("button", "wm-btn wm-btn-trade", "Camp Supply / Trade");
    tradeBtn.type = "button";
    tradeBtn.disabled = !state.canTravel;
    tradeBtn.onclick = callbacks.onOpenTrade;

    const returnBtn = el("button", "wm-btn wm-btn-return", "Return (Esc)");
    returnBtn.type = "button";
    returnBtn.onclick = callbacks.onClose;

    actions.append(travelBtn, tradeBtn, returnBtn);
    card.append(infoLeft, actions);
    stage.appendChild(card);
  }

  backdrop.appendChild(stage);
  container.appendChild(backdrop);

  // Draw after layout attachment so getBoundingClientRect() returns true pixel size
  drawParchmentMapCanvas(canvas, state);
  window.requestAnimationFrame(() => {
    if (canvas.isConnected) {
      drawParchmentMapCanvas(canvas, state);
    }
  });
}

export function renderChapterVictoryModal(
  container: HTMLElement,
  view: ChapterVictoryView,
  callbacks: ChapterVictoryCallbacks
): void {
  const backdrop = el("div", "modal-backdrop wm-victory-backdrop");
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "Chapter 1 Victory");

  const modal = el("div", "modal crpg-frame wm-victory-modal");
  modal.appendChild(el("div", "title-crest", "✦  ✦  ✦"));
  modal.appendChild(el("h2", "modal-title wm-victory-title", "Chapter 1 Victory"));
  modal.appendChild(
    el(
      "p",
      "modal-text wm-victory-text",
      `Gate-Captain Varek lies fallen before the moat bridge. As the iron portcullis groans upward, cold frontier wind sweeps through the Freedom Gate—${view.characterName} and every surviving construct step beyond The Ashen Marches.`
    )
  );

  const statsGrid = el("div", "wm-victory-stats");
  const statPairs: readonly [string, string][] = [
    ["Hero", `${view.characterName} (${view.className})`],
    ["Days Elapsed", `Day ${view.day}`],
    ["Zones Cleared", `${view.zonesCleared} / ${view.totalZones}`],
    ["Corruption", `${view.corruption} / 100`],
    ["Bound Constructs", String(view.boundConstructCount)],
  ];
  for (const [label, value] of statPairs) {
    const cell = el("div", "wm-victory-stat");
    cell.appendChild(el("span", "wm-victory-stat-label", label));
    cell.appendChild(el("span", "wm-victory-stat-value", value));
    statsGrid.appendChild(cell);
  }
  modal.appendChild(statsGrid);

  const actions = el("div", "wm-victory-actions");
  const mapBtn = el(
    "button",
    "crpg-btn title-primary-btn",
    "Keep Exploring (World Map)"
  );
  mapBtn.type = "button";
  mapBtn.onclick = callbacks.onOpenWorldMap;

  const newGameBtn = el("button", "crpg-btn", "New Game");
  newGameBtn.type = "button";
  newGameBtn.onclick = callbacks.onNewGame;

  actions.append(mapBtn, newGameBtn);
  modal.appendChild(actions);

  backdrop.appendChild(modal);
  container.appendChild(backdrop);
}
