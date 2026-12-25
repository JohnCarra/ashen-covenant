import type { FacingDirection } from "../core/session";
import { BOSS_SPRITE_KEYS, getAsset } from "./assetLoader";

export type FigureKind =
  | "artificer"
  | "player_iron_warden"
  | "ash_hexer"
  | "clay_hound"
  | "lantern_wisp"
  | "ironback_boar"
  | "ash_golem"
  | "obsidian_sentinel"
  | "cinder_weaver"
  | "veylan"
  | "gate_captain_varek"
  | "arch_warden_malakor"
  | "iron_warden"
  | "vigil_arbalest";

export const HUMANOID_DRAW_HEIGHT = 68;
export const QUADRUPED_DRAW_HEIGHT = 48;
export const GOLEM_DRAW_HEIGHT = 72;
export const BOSS_DRAW_HEIGHT = 74;

export interface EntitySpriteSpec {
  readonly key: string;
  readonly flipX: boolean;
  readonly hasBakedShadow: boolean;
  readonly drawHeight: number;
  readonly feetOffsetY: number;
  readonly barHeight: number;
}

export interface PortraitCropSpec {
  readonly key: string;
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

export interface InferFigureOptions {
  readonly isPlayer?: boolean;
  readonly isNpc?: boolean;
  readonly playerClassId?: string;
}

export function inferFigureKind(
  name: string,
  options: InferFigureOptions = {}
): FigureKind {
  if (options.isPlayer) {
    if (options.playerClassId === "iron_warden") return "player_iron_warden";
    if (options.playerClassId === "ash_hexer") return "ash_hexer";
    if (options.playerClassId === "artificer") return "artificer";
    const lowerPlayer = name.toLowerCase();
    if (lowerPlayer.includes("iron-warden") || lowerPlayer.includes("iron warden")) {
      return "player_iron_warden";
    }
    if (lowerPlayer.includes("ash-hexer") || lowerPlayer.includes("ash hexer")) {
      return "ash_hexer";
    }
    return "artificer";
  }

  const lower = name.toLowerCase();
  if (
    lower.includes("malakor") ||
    lower.includes("arch-warden") ||
    lower.includes("arch warden")
  ) {
    return "arch_warden_malakor";
  }
  if (lower.includes("varek") || lower.includes("gate captain")) {
    return "gate_captain_varek";
  }
  if (options.isNpc || lower.includes("veylan")) return "veylan";
  if (lower.includes("obsidian sentinel") || lower.includes("obsidian_sentinel")) {
    return "obsidian_sentinel";
  }
  if (lower.includes("cinder weaver") || lower.includes("cinder_weaver")) {
    return "cinder_weaver";
  }
  if (lower.includes("hound")) return "clay_hound";
  if (lower.includes("wisp")) return "lantern_wisp";
  if (lower.includes("boar")) return "ironback_boar";
  if (lower.includes("golem")) return "ash_golem";
  if (lower.includes("arbalest") || lower.includes("crossbow")) {
    return "vigil_arbalest";
  }
  return "iron_warden";
}

export type EntitySpritePose = "idle" | "attack" | "cast" | "hit" | "dead";

export interface FigureDrawAnimOptions {
  readonly pose?: EntitySpritePose;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly alpha?: number;
  readonly hitFlashAlpha?: number;
  readonly hitFlashColor?: string;
  readonly telegraphAlpha?: number;
  readonly telegraphColor?: string;
  readonly summonProgress?: number | null;
}

export function resolveEntitySprite(
  kind: FigureKind,
  facing: FacingDirection,
  action: boolean | EntitySpritePose = false
): EntitySpriteSpec {
  const isActing = action === true || action === "attack" || action === "cast";
  const facesLeft = facing === "nw" || facing === "sw";
  const facesRight = !facesLeft;

  switch (kind) {
    case "artificer":
      if (isActing) {
        return {
          key: "sprites/artificer_cast.png",
          flipX: facesLeft,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      if (facing === "sw") {
        return {
          key: "sprites/artificer_front_left.png",
          flipX: false,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      if (facing === "se") {
        return {
          key: "sprites/artificer_front_right.png",
          flipX: false,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      // Artificer back pose faces NE naturally; mirror horizontally for NW.
      return {
        key: "sprites/artificer_back_left.png",
        flipX: facing === "nw",
        hasBakedShadow: true,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "player_iron_warden":
      if (isActing) {
        // Attack swing artwork points left naturally; mirror when facing right.
        return {
          key: "sprites/iron_warden_attack.png",
          flipX: facesRight,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      if (facing === "sw") {
        return {
          key: "sprites/iron_warden_front_left.png",
          flipX: false,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      if (facing === "se") {
        return {
          key: "sprites/iron_warden_front_right.png",
          flipX: false,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: "sprites/iron_warden_back_left.png",
        flipX: facing === "nw",
        hasBakedShadow: true,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "ash_hexer":
      if (isActing) {
        return {
          key: "sprites/ash_hexer_attack.png",
          flipX: facesLeft,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      if (facing === "sw") {
        return {
          key: "sprites/ash_hexer_front_left.png",
          flipX: false,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      if (facing === "se") {
        return {
          key: "sprites/ash_hexer_front_right.png",
          flipX: false,
          hasBakedShadow: true,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: "sprites/ash_hexer_back_left.png",
        flipX: facing === "nw",
        hasBakedShadow: true,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "clay_hound":
      return {
        key: "sprites/clay_hound.png",
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: QUADRUPED_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 48,
      };

    case "lantern_wisp":
      return {
        key: "sprites/lantern_wisp.png",
        flipX: false,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "ironback_boar":
      return {
        key: "sprites/ironback_boar.png",
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: QUADRUPED_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 48,
      };

    case "ash_golem":
      return {
        key: BOSS_SPRITE_KEYS.ashGolem,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: GOLEM_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 70,
      };

    case "obsidian_sentinel":
      return {
        key: BOSS_SPRITE_KEYS.ashGolem,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: GOLEM_DRAW_HEIGHT + 4,
        feetOffsetY: 2,
        barHeight: 74,
      };

    case "cinder_weaver":
      return {
        key: "sprites/lantern_wisp.png",
        flipX: false,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT + 2,
        feetOffsetY: 2,
        barHeight: 64,
      };

    case "veylan":
      return {
        key: "sprites/magister_veylan.png",
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "gate_captain_varek":
      return {
        key: BOSS_SPRITE_KEYS.varek,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: BOSS_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 72,
      };

    case "arch_warden_malakor":
      return {
        key: BOSS_SPRITE_KEYS.archWardenMalakor,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: BOSS_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 72,
      };

    case "vigil_arbalest":
      return {
        key: "sprites/guard_vigil_arbalest.png",
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "iron_warden":
    default:
      return {
        key: "sprites/guard_iron_warden.png",
        flipX: facesRight,
        hasBakedShadow: true,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };
  }
}

export function getFigureBarHeight(kind: FigureKind): number {
  const spec = resolveEntitySprite(kind, "se", false);
  return getAsset(spec.key) ? spec.barHeight : 52;
}

const PORTRAIT_CROP_SPECS: Readonly<Record<FigureKind, PortraitCropSpec>> = {
  artificer: {
    key: "sprites/artificer_front_left.png",
    sx: 36,
    sy: 16,
    sw: 56,
    sh: 58,
  },
  player_iron_warden: {
    key: "sprites/iron_warden_front_left.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 58,
  },
  ash_hexer: {
    key: "sprites/ash_hexer_front_left.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 58,
  },
  clay_hound: {
    key: "sprites/clay_hound.png",
    sx: 4,
    sy: 10,
    sw: 76,
    sh: 64,
  },
  lantern_wisp: {
    key: "sprites/lantern_wisp.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 62,
  },
  ironback_boar: {
    key: "sprites/ironback_boar.png",
    sx: 4,
    sy: 8,
    sw: 76,
    sh: 66,
  },
  ash_golem: {
    key: BOSS_SPRITE_KEYS.ashGolem,
    sx: 18,
    sy: 12,
    sw: 88,
    sh: 80,
  },
  obsidian_sentinel: {
    key: BOSS_SPRITE_KEYS.ashGolem,
    sx: 18,
    sy: 12,
    sw: 88,
    sh: 80,
  },
  cinder_weaver: {
    key: "sprites/lantern_wisp.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 62,
  },
  veylan: {
    key: "sprites/magister_veylan.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 58,
  },
  gate_captain_varek: {
    key: BOSS_SPRITE_KEYS.varek,
    sx: 24,
    sy: 10,
    sw: 80,
    sh: 74,
  },
  arch_warden_malakor: {
    key: BOSS_SPRITE_KEYS.archWardenMalakor,
    sx: 38,
    sy: 10,
    sw: 76,
    sh: 72,
  },
  iron_warden: {
    key: "sprites/guard_iron_warden.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 58,
  },
  vigil_arbalest: {
    key: "sprites/guard_vigil_arbalest.png",
    sx: 34,
    sy: 16,
    sw: 60,
    sh: 58,
  },
};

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
  veylan: { body: "#7d2c3c", accent: "#e3bc5b", tall: true },
  gate_captain_varek: { body: "#5b6270", accent: "#c93838", tall: true },
  arch_warden_malakor: { body: "#353138", accent: "#ff7226", tall: true },
  iron_warden: { body: "#7c8494", accent: "#8c262c", tall: true },
  vigil_arbalest: { body: "#80262d", accent: "#d9b459", tall: true },
};

let wispGlowCache: HTMLCanvasElement | null = null;
let spriteFlashScratch: HTMLCanvasElement | null = null;

function drawTintedSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  drawW: number,
  drawH: number,
  tintColor: string,
  tintAlpha: number
): void {
  const w = Math.max(1, drawW);
  const h = Math.max(1, drawH);
  if (!spriteFlashScratch) {
    spriteFlashScratch = document.createElement("canvas");
  }
  if (spriteFlashScratch.width < w) spriteFlashScratch.width = w;
  if (spriteFlashScratch.height < h) spriteFlashScratch.height = h;
  const sctx = spriteFlashScratch.getContext("2d");
  if (!sctx) {
    ctx.drawImage(img, 0, 0, w, h);
    return;
  }
  sctx.clearRect(0, 0, w, h);
  sctx.imageSmoothingEnabled = false;
  sctx.globalCompositeOperation = "source-over";
  sctx.globalAlpha = 1;
  sctx.drawImage(img, 0, 0, w, h);
  sctx.globalCompositeOperation = "source-atop";
  sctx.fillStyle = tintColor;
  sctx.globalAlpha = Math.max(0, Math.min(1, tintAlpha));
  sctx.fillRect(0, 0, w, h);
  sctx.globalCompositeOperation = "source-over";
  sctx.globalAlpha = 1;
  ctx.drawImage(spriteFlashScratch, 0, 0, w, h, 0, 0, w, h);
}

function drawSummonRings(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  progress: number,
  drawH: number
): void {
  const alpha = Math.max(0, 1 - progress * progress);
  const baseRx = (18 + progress * 14) * zoom;
  const baseRy = baseRx * 0.48;
  ctx.save();
  // Ground binding circle
  ctx.strokeStyle = `rgba(110, 238, 230, ${alpha * 0.9})`;
  ctx.lineWidth = Math.max(1.5, 2.6 * zoom);
  ctx.beginPath();
  ctx.ellipse(cx, cy, baseRx, baseRy, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner golden rune ring
  ctx.strokeStyle = `rgba(255, 218, 108, ${alpha * 0.78})`;
  ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
  ctx.beginPath();
  ctx.ellipse(cx, cy, baseRx * 0.65, baseRy * 0.65, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Rising materialization scan ring
  const scanY = cy - progress * drawH * 0.92;
  const scanRx = (16 - progress * 5) * zoom;
  ctx.strokeStyle = `rgba(156, 255, 248, ${alpha})`;
  ctx.lineWidth = Math.max(1.5, 2.4 * zoom);
  ctx.beginPath();
  ctx.ellipse(cx, scanY, scanRx, scanRx * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawTelegraphAura(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.6, 2.6 * zoom);
  ctx.beginPath();
  ctx.ellipse(cx, cy, 21 * zoom, 10 * zoom, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.globalAlpha = Math.max(0, Math.min(0.24, alpha * 0.24));
  ctx.fill();
  ctx.restore();
}

function getWispGlowCanvas(): HTMLCanvasElement {
  if (wispGlowCache) return wispGlowCache;
  const size = 64;
  const offscreen = document.createElement("canvas");
  offscreen.width = size;
  offscreen.height = size;
  const ctx = offscreen.getContext("2d");
  if (!ctx) return offscreen;
  const r = size / 2;
  const grad = ctx.createRadialGradient(r, r, 2, r, r, r);
  grad.addColorStop(0, "rgba(140, 250, 240, 0.5)");
  grad.addColorStop(0.5, "rgba(65, 198, 192, 0.2)");
  grad.addColorStop(1, "rgba(65, 198, 192, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  wispGlowCache = offscreen;
  return offscreen;
}

/** Minimal silhouette fallback used only when a PNG sprite is missing or loading. */
function drawFallbackSilhouette(
  ctx: CanvasRenderingContext2D,
  kind: FigureKind,
  cx: number,
  cy: number,
  scale: number
): void {
  const style = FALLBACK_COLORS[kind];
  const sizeBoost = kind === "ash_golem" ? 1.32 : 1;
  const w = Math.max(12, Math.round((style.tall ? 24 : 32) * scale * sizeBoost));
  const h = Math.max(14, Math.round((style.tall ? 44 : 26) * scale * sizeBoost));
  const halfW = Math.round(w / 2);

  ctx.save();
  ctx.fillStyle = style.body;
  ctx.strokeStyle = "#111015";
  ctx.lineWidth = Math.max(1.5, 2 * scale);

  if (style.tall) {
    ctx.beginPath();
    ctx.roundRect(cx - halfW, cy - h, w, h, Math.round(w * 0.35));
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = style.accent;
    ctx.beginPath();
    ctx.arc(cx, cy - Math.round(h * 0.72), Math.max(3, Math.round(w * 0.24)), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, cy - Math.round(h * 0.48), halfW, Math.round(h * 0.46), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = style.accent;
    ctx.fillRect(cx - Math.round(w * 0.22), cy - Math.round(h * 0.6), Math.round(w * 0.44), Math.max(3, Math.round(h * 0.18)));
  }
  ctx.restore();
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
  ctx.ellipse(0, 2, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawQuestMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number
): void {
  ctx.save();
  ctx.font = '900 13px ui-monospace, "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#09080c";
  ctx.strokeText("?", x, y);
  ctx.fillStyle = "#ffd966";
  ctx.fillText("?", x, y);
  ctx.restore();
}

export function drawIsometricFigure(
  ctx: CanvasRenderingContext2D,
  kind: FigureKind,
  screenX: number,
  screenY: number,
  zoom: number,
  facing: FacingDirection,
  time: number,
  isActing = false,
  anim?: FigureDrawAnimOptions
): void {
  const effectiveAction: boolean | EntitySpritePose =
    anim?.pose && anim.pose !== "idle" ? anim.pose : isActing;
  const actingActive =
    effectiveAction === true ||
    effectiveAction === "attack" ||
    effectiveAction === "cast";
  const spec = resolveEntitySprite(kind, facing, effectiveAction);
  const customImg = getAsset(spec.key);
  const animOffsetX = (anim?.offsetX ?? 0) * zoom;
  const animOffsetY = (anim?.offsetY ?? 0) * zoom;
  const scaleX = anim?.scaleX ?? 1;
  const scaleY = anim?.scaleY ?? 1;
  const spriteAlpha = anim?.alpha ?? 1;
  const hitFlashAlpha = anim?.hitFlashAlpha ?? 0;
  const hitFlashColor = anim?.hitFlashColor ?? "#ff665c";
  const telegraphAlpha = anim?.telegraphAlpha ?? 0;
  const telegraphColor = anim?.telegraphColor ?? "#ffd966";
  const summonProgress = anim?.summonProgress ?? null;

  const baseAnchorX = Math.floor(screenX);
  const baseAnchorY = Math.floor(screenY);
  const anchorX = Math.floor(screenX + animOffsetX);
  const anchorY = Math.floor(screenY + animOffsetY);

  let bobPx = 0;
  let shadowAlpha = 0.44;
  let shadowRx = 15 * zoom;
  if (kind === "lantern_wisp" || kind === "cinder_weaver") {
    bobPx = Math.floor((Math.sin(time * 4.0) * 3 - 4) * zoom);
    shadowAlpha = 0.28;
    shadowRx = 12 * zoom;
  } else if (actingActive || anim?.pose === "dead" || anim?.pose === "hit") {
    bobPx = 0;
  } else if (kind === "ironback_boar") {
    bobPx = Math.floor(Math.sin(time * 2.6) * 0.7 * zoom);
    shadowRx = 20 * zoom;
  } else if (kind === "ash_golem" || kind === "obsidian_sentinel") {
    bobPx = Math.floor(Math.sin(time * 2.1) * 0.6 * zoom);
    shadowRx = kind === "obsidian_sentinel" ? 25 * zoom : 23 * zoom;
  } else if (kind === "clay_hound") {
    bobPx = Math.floor(Math.sin(time * 3.2) * 0.7 * zoom);
    shadowRx = 18 * zoom;
  } else if (kind === "gate_captain_varek" || kind === "arch_warden_malakor") {
    bobPx = Math.floor(Math.sin(time * 2.4) * 0.6 * zoom);
    shadowRx = 22 * zoom;
  } else {
    bobPx = Math.floor(Math.sin(time * 3.1) * 0.8 * zoom);
  }

  if (telegraphAlpha > 0.01) {
    drawTelegraphAura(
      ctx,
      baseAnchorX,
      baseAnchorY,
      zoom,
      telegraphColor,
      telegraphAlpha
    );
  }

  if (customImg) {
    // Uniform height calibration keeps normalized 128x104 humanoids, 104x80 beasts,
    // and 128x120 bosses at consistent world scale across all facing & action poses.
    const targetDrawH = spec.drawHeight * zoom;
    const scale = targetDrawH / customImg.height;
    const drawW = Math.max(1, Math.round(customImg.width * scale));
    const drawH = Math.max(1, Math.round(targetDrawH));
    const footLift = Math.round(spec.feetOffsetY * zoom);

    ctx.save();
    if (spriteAlpha < 0.999) {
      ctx.globalAlpha *= Math.max(0, Math.min(1, spriteAlpha));
    }

    if (!spec.hasBakedShadow) {
      ctx.save();
      ctx.translate(anchorX, baseAnchorY);
      drawDropShadow(ctx, shadowRx * scaleX, shadowRx * 0.42, shadowAlpha);
      ctx.restore();
    }

    if (kind === "lantern_wisp" || kind === "cinder_weaver") {
      const haloSize = Math.floor(60 * zoom);
      const haloHalf = Math.floor(haloSize / 2);
      const haloY = Math.floor(anchorY - drawH * 0.36 + bobPx);
      if (kind === "cinder_weaver") {
        ctx.save();
        const r = Math.max(8, haloSize * 0.48);
        const grad = ctx.createRadialGradient(anchorX, haloY, 2, anchorX, haloY, r);
        grad.addColorStop(0, "rgba(164, 245, 118, 0.56)");
        grad.addColorStop(0.55, "rgba(255, 118, 62, 0.28)");
        grad.addColorStop(1, "rgba(255, 118, 62, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(anchorX, haloY, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.drawImage(
          getWispGlowCanvas(),
          Math.floor(anchorX - haloHalf),
          Math.floor(haloY - haloHalf),
          haloSize,
          haloSize
        );
      }
    } else if (kind === "obsidian_sentinel") {
      ctx.save();
      ctx.strokeStyle = "rgba(107, 244, 255, 0.48)";
      ctx.lineWidth = Math.max(1.2, 2 * zoom);
      ctx.beginPath();
      ctx.ellipse(anchorX, baseAnchorY, 22 * zoom, 10 * zoom, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const baseTintColor =
      kind === "obsidian_sentinel"
        ? "#1f2a4a"
        : kind === "cinder_weaver"
          ? "#c7482c"
          : null;
    const baseTintAlpha =
      kind === "obsidian_sentinel"
        ? 0.46
        : kind === "cinder_weaver"
          ? 0.42
          : 0;
    const activeTintColor = hitFlashAlpha > 0.02 ? hitFlashColor : baseTintColor;
    const activeTintAlpha = hitFlashAlpha > 0.02 ? hitFlashAlpha : baseTintAlpha;

    const needsTransform =
      spec.flipX ||
      Math.abs(scaleX - 1) > 0.002 ||
      Math.abs(scaleY - 1) > 0.002;
    const drawY = Math.floor(anchorY - drawH + footLift + bobPx);

    if (needsTransform) {
      ctx.save();
      ctx.translate(anchorX, Math.floor(anchorY + footLift + bobPx));
      ctx.scale(spec.flipX ? -scaleX : scaleX, scaleY);
      if (activeTintColor && activeTintAlpha > 0.02) {
        ctx.translate(Math.floor(-drawW / 2), -drawH);
        drawTintedSprite(
          ctx,
          customImg,
          drawW,
          drawH,
          activeTintColor,
          activeTintAlpha
        );
      } else {
        ctx.drawImage(customImg, Math.floor(-drawW / 2), -drawH, drawW, drawH);
      }
      ctx.restore();
    } else if (activeTintColor && activeTintAlpha > 0.02) {
      ctx.save();
      ctx.translate(Math.floor(anchorX - drawW / 2), drawY);
      drawTintedSprite(
        ctx,
        customImg,
        drawW,
        drawH,
        activeTintColor,
        activeTintAlpha
      );
      ctx.restore();
    } else {
      ctx.drawImage(
        customImg,
        Math.floor(anchorX - drawW / 2),
        drawY,
        drawW,
        drawH
      );
    }

    ctx.restore();

    if (summonProgress !== null) {
      drawSummonRings(ctx, baseAnchorX, baseAnchorY, zoom, summonProgress, drawH);
    }

    if (kind === "veylan") {
      const qBob = Math.floor(Math.sin(time * 4.5) * 2.5 * zoom);
      drawQuestMarker(
        ctx,
        anchorX,
        Math.floor(anchorY - (spec.barHeight + 5) * zoom + qBob)
      );
    }
    return;
  }

  // Minimal silhouette fallback while PNG assets are still loading
  ctx.save();
  if (spriteAlpha < 0.999) {
    ctx.globalAlpha *= Math.max(0, Math.min(1, spriteAlpha));
  }
  ctx.translate(anchorX, anchorY);
  drawDropShadow(ctx, shadowRx * scaleX, shadowRx * 0.42, shadowAlpha);

  if (kind === "lantern_wisp") {
    const haloSize = Math.floor(46 * zoom);
    const haloHalf = Math.floor(haloSize / 2);
    const haloY = Math.floor(-24 * zoom + bobPx);
    ctx.drawImage(
      getWispGlowCanvas(),
      Math.floor(-haloHalf),
      Math.floor(haloY - haloHalf),
      haloSize,
      haloSize
    );
  }

  ctx.scale(scaleX, scaleY);
  drawFallbackSilhouette(ctx, kind, 0, bobPx, zoom);
  if (hitFlashAlpha > 0.02) {
    ctx.fillStyle = hitFlashColor;
    ctx.globalAlpha *= Math.min(0.65, hitFlashAlpha);
    ctx.beginPath();
    ctx.arc(0, -24 * zoom, 16 * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (summonProgress !== null) {
    drawSummonRings(
      ctx,
      baseAnchorX,
      baseAnchorY,
      zoom,
      summonProgress,
      spec.drawHeight * zoom
    );
  }

  if (kind === "veylan") {
    const qBob = Math.floor(Math.sin(time * 4.5) * 2.5 * zoom);
    drawQuestMarker(ctx, anchorX, Math.floor(anchorY - 52 * zoom + qBob));
  }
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
  switch (kind) {
    case "artificer":
      bg.addColorStop(0, "#1d354f");
      bg.addColorStop(1, "#0b121a");
      break;
    case "player_iron_warden":
      bg.addColorStop(0, "#4a2229");
      bg.addColorStop(1, "#140c0f");
      break;
    case "ash_hexer":
      bg.addColorStop(0, "#371e4d");
      bg.addColorStop(1, "#110a17");
      break;
    case "clay_hound":
      bg.addColorStop(0, "#4a3222");
      bg.addColorStop(1, "#1c120c");
      break;
    case "lantern_wisp":
      bg.addColorStop(0, "#1e4246");
      bg.addColorStop(1, "#0d1a1c");
      break;
    case "ironback_boar":
      bg.addColorStop(0, "#3d424d");
      bg.addColorStop(1, "#14161c");
      break;
    case "ash_golem":
      bg.addColorStop(0, "#4f3729");
      bg.addColorStop(1, "#17110e");
      break;
    case "obsidian_sentinel":
      bg.addColorStop(0, "#1c2c4a");
      bg.addColorStop(1, "#0b0e18");
      break;
    case "cinder_weaver":
      bg.addColorStop(0, "#4f2720");
      bg.addColorStop(1, "#171e12");
      break;
    case "veylan":
      bg.addColorStop(0, "#4f2b22");
      bg.addColorStop(1, "#1a0e0c");
      break;
    case "gate_captain_varek":
      bg.addColorStop(0, "#4d2820");
      bg.addColorStop(1, "#180d0b");
      break;
    case "arch_warden_malakor":
      bg.addColorStop(0, "#4f1e18");
      bg.addColorStop(1, "#140909");
      break;
    default:
      bg.addColorStop(0, "#3f1c24");
      bg.addColorStop(1, "#170c0e");
      break;
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const crop = PORTRAIT_CROP_SPECS[kind];
  const customImg = getAsset(crop.key);
  ctx.imageSmoothingEnabled = false;

  if (customImg) {
    const scale = Math.min(w / crop.sw, h / crop.sh);
    const drawW = Math.max(1, Math.floor(crop.sw * scale));
    const drawH = Math.max(1, Math.floor(crop.sh * scale));
    const dx = Math.floor((w - drawW) / 2);
    const dy = Math.floor(h - drawH);
    ctx.drawImage(
      customImg,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      dx,
      dy,
      drawW,
      drawH
    );
    return;
  }

  drawFallbackSilhouette(ctx, kind, Math.floor(w / 2), Math.floor(h - 6), Math.min(w, h) / 52);
}
