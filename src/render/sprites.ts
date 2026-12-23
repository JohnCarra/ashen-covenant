import type { FacingDirection } from "../core/session";

export type FigureKind =
  | "artificer"
  | "clay_hound"
  | "lantern_wisp"
  | "ironback_boar"
  | "veylan"
  | "iron_warden"
  | "vigil_arbalest";

export function inferFigureKind(
  name: string,
  options: { readonly isPlayer?: boolean; readonly isNpc?: boolean } = {}
): FigureKind {
  if (options.isPlayer) return "artificer";
  const lower = name.toLowerCase();
  if (options.isNpc || lower.includes("veylan")) return "veylan";
  if (lower.includes("hound")) return "clay_hound";
  if (lower.includes("wisp")) return "lantern_wisp";
  if (lower.includes("boar")) return "ironback_boar";
  if (lower.includes("arbalest") || lower.includes("crossbow")) {
    return "vigil_arbalest";
  }
  return "iron_warden";
}

function drawDropShadow(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  alpha = 0.42
): void {
  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawArtificer(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const bob = Math.sin(time * 3.1) * 1.1;
  drawDropShadow(ctx, 13, 6.5);

  // Flowing dark cloak & hem
  ctx.fillStyle = "#223447";
  ctx.beginPath();
  ctx.moveTo(-9, -4);
  ctx.lineTo(-11, -18 + bob);
  ctx.lineTo(0, -29 + bob);
  ctx.lineTo(10, -18 + bob);
  ctx.lineTo(12, -3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#101822";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Warm ochre cloak trim & satchel
  ctx.strokeStyle = "#c99b49";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-4, -22 + bob);
  ctx.lineTo(7, -6);
  ctx.stroke();
  ctx.fillStyle = "#6c4828";
  ctx.fillRect(3, -14 + bob, 6, 6);

  // Shoulders / mantle
  ctx.fillStyle = "#36506b";
  ctx.beginPath();
  ctx.ellipse(0, -21 + bob, 9.5, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hood & shadowed face
  ctx.fillStyle = "#1e2e3f";
  ctx.beginPath();
  ctx.arc(0, -30 + bob, 7.5, Math.PI, Math.PI * 2);
  ctx.lineTo(7, -23 + bob);
  ctx.lineTo(-7, -23 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d9c2a4";
  ctx.beginPath();
  ctx.ellipse(2.2, -28 + bob, 3.2, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Eyes glow faint teal
  ctx.fillStyle = "#6ce8e0";
  ctx.fillRect(2.5, -29 + bob, 2, 1.5);

  // Brass & Soul-Breath staff
  ctx.strokeStyle = "#7a5b38";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(10, -36 + bob * 0.7);
  ctx.stroke();

  // Glowing orb crown
  const pulse = 0.75 + Math.sin(time * 5.2) * 0.25;
  const grad = ctx.createRadialGradient(10, -38 + bob * 0.7, 1, 10, -38 + bob * 0.7, 9);
  grad.addColorStop(0, `rgba(170, 255, 250, ${pulse})`);
  grad.addColorStop(0.45, `rgba(59, 196, 190, ${pulse * 0.75})`);
  grad.addColorStop(1, "rgba(59, 196, 190, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(10, -38 + bob * 0.7, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d6fffa";
  ctx.beginPath();
  ctx.arc(10, -38 + bob * 0.7, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawClayHound(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const breathe = Math.sin(time * 4.2) * 0.8;
  drawDropShadow(ctx, 14, 6);

  // Back legs
  ctx.fillStyle = "#6d4c37";
  ctx.fillRect(-10, -9, 4, 9);
  ctx.fillRect(5, -9, 4, 9);

  // Muscular terracotta body
  ctx.fillStyle = "#9c6d4e";
  ctx.beginPath();
  ctx.ellipse(0, -12 + breathe, 12, 6.5, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#4b3324";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Clay ridge / Marrow seams
  ctx.strokeStyle = "#d99d43";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-6, -13 + breathe);
  ctx.lineTo(1, -15 + breathe);
  ctx.lineTo(7, -12 + breathe);
  ctx.stroke();

  // Front legs
  ctx.fillStyle = "#895e43";
  ctx.fillRect(-4, -8, 3.8, 9);
  ctx.fillRect(7, -8, 3.8, 9);

  // Tail
  ctx.strokeStyle = "#7d543a";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-11, -12 + breathe);
  ctx.quadraticCurveTo(-17, -18 + breathe, -14, -22 + breathe);
  ctx.stroke();

  // Sculpted wolf-hound head & snout
  ctx.fillStyle = "#a87959";
  ctx.beginPath();
  ctx.moveTo(6, -18 + breathe);
  ctx.lineTo(16, -16 + breathe);
  ctx.lineTo(17, -12 + breathe);
  ctx.lineTo(7, -11 + breathe);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#4b3324";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Ears
  ctx.fillStyle = "#7c5238";
  ctx.beginPath();
  ctx.moveTo(6, -17 + breathe);
  ctx.lineTo(4, -24 + breathe);
  ctx.lineTo(9, -19 + breathe);
  ctx.closePath();
  ctx.fill();

  // Glowing amber eye
  ctx.fillStyle = "#ffcf5c";
  ctx.fillRect(11, -16 + breathe, 2.5, 2);
}

function drawLanternWisp(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const hover = Math.sin(time * 4.0) * 3.8;
  drawDropShadow(ctx, 10, 4.5, 0.28);

  const y = -24 + hover;
  // Outer ember halo
  const halo = ctx.createRadialGradient(0, y, 2, 0, y, 18);
  halo.addColorStop(0, "rgba(255, 210, 110, 0.85)");
  halo.addColorStop(0.5, "rgba(230, 130, 42, 0.35)");
  halo.addColorStop(1, "rgba(230, 130, 42, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, y, 18, 0, Math.PI * 2);
  ctx.fill();

  // Hanging iron chain ring
  ctx.strokeStyle = "#5c6472";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, y - 12, 3, 0, Math.PI * 2);
  ctx.stroke();

  // Lantern core flame
  ctx.fillStyle = "#ffe8a3";
  ctx.beginPath();
  ctx.arc(0, y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff9d3b";
  ctx.beginPath();
  ctx.arc(0, y + 1, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Wrought-iron cage bars
  ctx.strokeStyle = "#2b2f38";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-7, y - 7);
  ctx.lineTo(7, y - 7);
  ctx.lineTo(6, y + 7);
  ctx.lineTo(-6, y + 7);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, y - 7);
  ctx.lineTo(0, y + 7);
  ctx.stroke();
  // Cap roof
  ctx.fillStyle = "#343944";
  ctx.beginPath();
  ctx.moveTo(-9, y - 7);
  ctx.lineTo(0, y - 12);
  ctx.lineTo(9, y - 7);
  ctx.closePath();
  ctx.fill();

  // Rising spark motes
  for (let i = 0; i < 3; i++) {
    const t = (time * 1.4 + i * 0.33) % 1;
    const sx = Math.sin(time * 3 + i * 2.1) * 5;
    const sy = y - 6 - t * 14;
    ctx.fillStyle = `rgba(255, 195, 95, ${1 - t})`;
    ctx.fillRect(sx, sy, 2, 2);
  }
}

function drawIronbackBoar(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const breathe = Math.sin(time * 2.6) * 0.9;
  drawDropShadow(ctx, 18, 8.5);

  // Sturdy hooves
  ctx.fillStyle = "#33343a";
  ctx.fillRect(-12, -9, 5, 9);
  ctx.fillRect(-2, -9, 5, 9);
  ctx.fillRect(8, -9, 5, 9);

  // Heavy body mass
  ctx.fillStyle = "#4d463e";
  ctx.beginPath();
  ctx.ellipse(0, -14 + breathe, 16, 10, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Hammered iron dorsal armor plates
  ctx.fillStyle = "#6c737f";
  ctx.beginPath();
  ctx.moveTo(-13, -15 + breathe);
  ctx.quadraticCurveTo(-2, -28 + breathe, 12, -18 + breathe);
  ctx.lineTo(10, -10 + breathe);
  ctx.lineTo(-12, -11 + breathe);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#2b2f38";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Plate rivets & seam
  ctx.strokeStyle = "#9da4b0";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-4, -22 + breathe);
  ctx.lineTo(-3, -11 + breathe);
  ctx.moveTo(4, -21 + breathe);
  ctx.lineTo(4, -11 + breathe);
  ctx.stroke();

  // Head & curved tusks
  ctx.fillStyle = "#464038";
  ctx.beginPath();
  ctx.moveTo(8, -19 + breathe);
  ctx.lineTo(19, -12 + breathe);
  ctx.lineTo(16, -7 + breathe);
  ctx.lineTo(8, -9 + breathe);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#efe5cc";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(15, -10 + breathe);
  ctx.quadraticCurveTo(22, -12 + breathe, 20, -20 + breathe);
  ctx.stroke();

  // Eye glint
  ctx.fillStyle = "#ffae4d";
  ctx.fillRect(12, -15 + breathe, 2.5, 2);
}

function drawVeylan(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const bob = Math.sin(time * 2.2) * 0.8;
  drawDropShadow(ctx, 13, 6);

  // Burgundy scholar robe
  ctx.fillStyle = "#5c2732";
  ctx.beginPath();
  ctx.moveTo(-10, -2);
  ctx.lineTo(-9, -22 + bob);
  ctx.lineTo(0, -30 + bob);
  ctx.lineTo(9, -22 + bob);
  ctx.lineTo(11, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#2b1016";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Gold stole / trim
  ctx.fillStyle = "#cfa953";
  ctx.fillRect(-2, -24 + bob, 4, 21);

  // Fur-trimmed scholar collar
  ctx.fillStyle = "#91877d";
  ctx.beginPath();
  ctx.ellipse(0, -23 + bob, 9.5, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head & silver beard
  ctx.fillStyle = "#dec4a2";
  ctx.beginPath();
  ctx.arc(0, -30 + bob, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d9d4cc";
  ctx.beginPath();
  ctx.moveTo(-4, -27 + bob);
  ctx.lineTo(0, -19 + bob);
  ctx.lineTo(4, -27 + bob);
  ctx.closePath();
  ctx.fill();

  // Scholar cap
  ctx.fillStyle = "#3f1b24";
  ctx.beginPath();
  ctx.ellipse(0, -35 + bob, 7.5, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gilded oak staff
  ctx.strokeStyle = "#8d6b43";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(12, -33 + bob * 0.6);
  ctx.stroke();
  ctx.fillStyle = "#e8c468";
  ctx.beginPath();
  ctx.arc(12, -34 + bob * 0.6, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Subtle floating golden quest marker
  const qBob = Math.sin(time * 4.5) * 2.5;
  ctx.fillStyle = "#f2cb68";
  ctx.font = "bold 12px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 0, -49 + qBob);
}

function drawIronWarden(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const bob = Math.sin(time * 2.8) * 0.8;
  drawDropShadow(ctx, 14, 6.5);

  // Armored legs
  ctx.fillStyle = "#4d525d";
  ctx.fillRect(-6, -12, 4.5, 12);
  ctx.fillRect(2, -12, 4.5, 12);

  // Crimson tabard over steel plate
  ctx.fillStyle = "#7a2328";
  ctx.fillRect(-8, -24 + bob, 16, 15);
  ctx.fillStyle = "#6e7582";
  ctx.beginPath();
  ctx.ellipse(0, -23 + bob, 10, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Great helm
  ctx.fillStyle = "#858c99";
  ctx.beginPath();
  ctx.roundRect(-5.5, -36 + bob, 11, 12, 3);
  ctx.fill();
  ctx.fillStyle = "#171a20";
  ctx.fillRect(-3.5, -31 + bob, 8, 2);
  ctx.fillRect(0.5, -33 + bob, 1.8, 7);

  // Heater shield
  ctx.fillStyle = "#5c6472";
  ctx.beginPath();
  ctx.moveTo(-13, -23 + bob);
  ctx.lineTo(-4, -23 + bob);
  ctx.lineTo(-4, -14 + bob);
  ctx.lineTo(-8.5, -9 + bob);
  ctx.lineTo(-13, -14 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#d9c9a3";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Halberd
  ctx.strokeStyle = "#614933";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(11, -1);
  ctx.lineTo(13, -40 + bob * 0.7);
  ctx.stroke();
  ctx.fillStyle = "#b5bcc9";
  ctx.beginPath();
  ctx.moveTo(13, -42 + bob * 0.7);
  ctx.lineTo(20, -34 + bob * 0.7);
  ctx.lineTo(13, -29 + bob * 0.7);
  ctx.closePath();
  ctx.fill();
}

function drawVigilArbalest(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  const bob = Math.sin(time * 3.0) * 0.8;
  drawDropShadow(ctx, 12, 5.5);

  // Boots
  ctx.fillStyle = "#3c322b";
  ctx.fillRect(-5, -10, 4, 10);
  ctx.fillRect(2, -10, 4, 10);

  // Leather brigandine & crimson cloak
  ctx.fillStyle = "#5c1f24";
  ctx.beginPath();
  ctx.moveTo(-10, -7);
  ctx.lineTo(-8, -24 + bob);
  ctx.lineTo(7, -24 + bob);
  ctx.lineTo(9, -6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#574331";
  ctx.fillRect(-6, -22 + bob, 12, 12);

  // Hooded head
  ctx.fillStyle = "#6e252a";
  ctx.beginPath();
  ctx.arc(0, -30 + bob, 6.8, Math.PI, Math.PI * 2);
  ctx.lineTo(6.5, -24 + bob);
  ctx.lineTo(-6.5, -24 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d9be9d";
  ctx.fillRect(-1, -30 + bob, 5, 4.5);

  // Drawn steel crossbow
  ctx.strokeStyle = "#4d3826";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(2, -17 + bob);
  ctx.lineTo(16, -18 + bob);
  ctx.stroke();
  ctx.strokeStyle = "#adb4c0";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, -24 + bob);
  ctx.quadraticCurveTo(18, -18 + bob, 14, -12 + bob);
  ctx.stroke();
}

export function drawIsometricFigure(
  ctx: CanvasRenderingContext2D,
  kind: FigureKind,
  screenX: number,
  screenY: number,
  zoom: number,
  facing: FacingDirection,
  time: number
): void {
  ctx.save();
  ctx.translate(screenX, screenY);
  const flipX = facing === "nw" || facing === "sw" ? -1 : 1;
  ctx.scale(zoom * flipX, zoom);

  switch (kind) {
    case "artificer":
      drawArtificer(ctx, time);
      break;
    case "clay_hound":
      drawClayHound(ctx, time);
      break;
    case "lantern_wisp":
      drawLanternWisp(ctx, time);
      break;
    case "ironback_boar":
      drawIronbackBoar(ctx, time);
      break;
    case "veylan":
      drawVeylan(ctx, time);
      break;
    case "iron_warden":
      drawIronWarden(ctx, time);
      break;
    case "vigil_arbalest":
      drawVigilArbalest(ctx, time);
      break;
  }

  ctx.restore();
}

export function renderPortraitCanvas(
  canvas: HTMLCanvasElement,
  kind: FigureKind
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (kind === "artificer") {
    bg.addColorStop(0, "#1f3547");
    bg.addColorStop(1, "#0f1720");
  } else if (kind === "clay_hound") {
    bg.addColorStop(0, "#473022");
    bg.addColorStop(1, "#1c130d");
  } else if (kind === "lantern_wisp") {
    bg.addColorStop(0, "#4d3217");
    bg.addColorStop(1, "#1a130b");
  } else if (kind === "ironback_boar") {
    bg.addColorStop(0, "#3b3e47");
    bg.addColorStop(1, "#15171c");
  } else {
    bg.addColorStop(0, "#3f1c24");
    bg.addColorStop(1, "#170c0e");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawIsometricFigure(ctx, kind, w * 0.5, h * 0.92, 0.96, "se", 0.5);
}
