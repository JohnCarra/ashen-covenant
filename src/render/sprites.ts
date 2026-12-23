import type { FacingDirection } from "../core/session";

export type FigureKind =
  | "artificer"
  | "player_iron_warden"
  | "ash_hexer"
  | "clay_hound"
  | "lantern_wisp"
  | "ironback_boar"
  | "veylan"
  | "iron_warden"
  | "vigil_arbalest";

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
  if (options.isNpc || lower.includes("veylan")) return "veylan";
  if (lower.includes("hound")) return "clay_hound";
  if (lower.includes("wisp")) return "lantern_wisp";
  if (lower.includes("boar")) return "ironback_boar";
  if (lower.includes("arbalest") || lower.includes("crossbow")) {
    return "vigil_arbalest";
  }
  return "iron_warden";
}

const GRID_SIZE = 16;

interface PixelSpriteSpec {
  readonly palette: Readonly<Record<string, string>>;
  readonly rows: readonly string[];
}

const OUTLINE = "#111015";

/**
 * Hand-crafted 16x16 pixel grids (facing right / east) with 1px dark outlines.
 * Drawn with imageSmoothingEnabled = false and cached offscreen per FigureKind.
 */
const SPRITE_SPECS: Readonly<Record<FigureKind, PixelSpriteSpec>> = {
  // Indigo hooded cloak, amber trim, glowing teal shaping staff
  artificer: {
    palette: {
      o: OUTLINE,
      I: "#3c5e8a", // indigo lit
      i: "#223652", // indigo shadow
      A: "#e0ad48", // amber trim lit
      a: "#9f7126", // amber trim shadow
      s: "#dec4a2", // skin
      T: "#b89a78", // skin shadow
      e: "#6cf7ef", // teal eye glow
      C: "#3cd4ca", // orb teal
      c: "#20918b", // orb teal shade
      G: "#d9fffc", // orb bright core
      w: "#85623d", // staff wood/brass
      B: "#593e24", // boots
    },
    rows: [
      "...oooo...ooo...",
      "..oIIIIo.oCGCo..",
      ".oIIiiIIooCcCoo.",
      ".oIiisTeo.oao...",
      ".oIiissso.owo...",
      "..oAAAAo..owo...",
      ".oIIaIIIo.owo...",
      ".oIiaIIisoowo...",
      ".oIIaIIiioowo...",
      "oIIiaaIIioowo...",
      "oIiiIaaIIoowo...",
      "oIiiIiaIIoowo...",
      "oIIiiIaIIoowo...",
      ".oAAaaaaaoowo...",
      "..oBBooBBoowo...",
      "..ooo..ooo.o....",
    ],
  },

  // Playable Iron-Warden: steel visored helm, crimson plume/tabard, kite shield, broadsword
  player_iron_warden: {
    palette: {
      o: OUTLINE,
      R: "#b82e34", // crimson lit
      r: "#781b20", // crimson shadow
      M: "#8f98a8", // steel plate
      L: "#cfd7e6", // steel highlight
      d: "#565d6b", // steel shadow
      b: "#6d788a", // blade fuller
      A: "#d9b459", // gold trim/crossguard
      a: "#997832", // gold shadow
      G: "#ffe296", // emblem glint
      S: "#47556b", // kite shield face
      w: "#6b4829", // leather hilt
      B: "#3e424c", // sabatons
    },
    rows: [
      "....oooo....oo..",
      "...oRRRRo..oLLo.",
      "...oMMMMo..oLbo.",
      "..oMLMMMo..oLbo.",
      "..oMoooMo..oLbo.",
      "..oMMLMMo..oLbo.",
      ".oMMMRMMMo.oLbo.",
      "oAAoMRMMoo.oLbo.",
      "oASoRRRRoooAAao.",
      "oASoRGRMo..oao..",
      "oSAoRRRMoo.owo..",
      ".oAoMMdMo..ooo..",
      "..ooMdMdo.......",
      "...oMooMo.......",
      "...oBBoBo.......",
      "...ooo.oo.......",
    ],
  },

  // Playable Ash-Hexer: dark horned cowl, pale bone mask, violet mantle, glowing rune blade
  ash_hexer: {
    palette: {
      o: OUTLINE,
      D: "#261a33", // obsidian cowl shadow
      V: "#64338a", // violet mantle
      v: "#9653cc", // violet trim highlight
      H: "#ebe0ca", // pale bone horns / mask
      h: "#bfb19d", // bone shadow
      P: "#df7dff", // arcane rune glow
      p: "#8239c4", // rune blade body
      G: "#ffe3ff", // rune core
      w: "#3b2d47", // dark grip
    },
    rows: [
      ".oo...oo.....oo.",
      "oHoo.ooHo...oPPo",
      ".oHoooHo...oPpPo",
      ".oDVVVDo...oPpPo",
      ".oDHHHhDo..oPGPo",
      ".oDhPhPDo..oPpPo",
      ".ooDhhDoo..oPGPo",
      "oVVvDVvVoo.oPpPo",
      "oVvVvvVVvoooGGo.",
      "oVVDVVVDVoo.owo.",
      ".oDVVVVDVo..owo.",
      ".oDVvvVVDoo.ooo.",
      "oDDVVVVVDDo.....",
      "oDDVVDDVVDo.....",
      ".oDDooDDDo......",
      "..oo..ooo.......",
    ],
  },

  // Hound of Clay: chunky terracotta wolf-hound with marrow seam and glowing amber eye
  clay_hound: {
    palette: {
      o: OUTLINE,
      T: "#b37b56", // terracotta lit
      t: "#82563a", // terracotta shadow
      G: "#f0b446", // marrow seam gold
      E: "#ffe066", // glowing amber eye
      B: "#593b29", // paws
    },
    rows: [
      "................",
      "................",
      "................",
      "........oo..oo..",
      ".oo....oTToooTo.",
      "oTTo...oTTTtTTo.",
      "oTo.oooTTTTTETo.",
      ".oooTTTTTTtTTTTo",
      ".oTTTGTTTTTTttoo",
      ".oTTTGGTTTTTTo..",
      ".oTTtoTTTTooTo..",
      ".oTto.oooo.oTo..",
      ".oTo.oTo...oTo..",
      ".oTo.oTo..oTto..",
      ".oBo.oBo..oBBo..",
      ".ooo.ooo..ooo...",
    ],
  },

  // Lantern Wisp: floating brass lantern with bright flame spirit and sparks
  lantern_wisp: {
    palette: {
      o: OUTLINE,
      S: "#8e96a6", // iron ring
      B: "#9e7331", // brass dark
      A: "#e3b856", // brass highlight
      b: "#735322", // brass edge
      W: "#fff7cc", // white flame core
      Y: "#ffc84a", // yellow flame
      F: "#ff7e29", // orange ember
    },
    rows: [
      "......oooo......",
      ".....oSooSo.....",
      "......oooo......",
      "...oooooooooo...",
      "..oBAAAAAAAAbo..",
      "..oBooooooooBo..",
      "...oBWWYYWWBo...",
      "...oBWYYYYWBo...",
      "...oBYYFFYYBo...",
      "...oBFYYYYFBo...",
      "...oBYYYYYYBo...",
      "..oBooooooooBo..",
      "..oBAAAAAAAAbo..",
      "...oooooooooo...",
      "..oFo..oo..oYo..",
      "..ooo......ooo..",
    ],
  },

  // Ironback Boar: heavy armored tusker with riveted steel plates and curved ivory tusks
  ironback_boar: {
    palette: {
      o: OUTLINE,
      M: "#7b8494", // iron plate
      L: "#aeb6c4", // iron shine
      m: "#4f5663", // rivet/seam
      F: "#5e5347", // dark hide
      f: "#3e3730", // hide shadow
      T: "#f2e6cc", // ivory tusk
      E: "#ffad42", // fiery eye
      B: "#2f2c33", // hooves
    },
    rows: [
      "................",
      "................",
      "................",
      "...ooooooo......",
      ".ooMMLMLMMoo....",
      "oMMLMMmMLMMMooo.",
      "oMMmMMmMLMMooTo.",
      "oFMMmMMmMMFFTo..",
      "oFFMMMMMMFEFTTo.",
      "oFFFFFFFFFFTTo..",
      "oFFfFFfFFFFooo..",
      ".ooFFoFFooFo....",
      "..oFo.oFo.oFo...",
      "..oFo.oFo.oFo...",
      "..oBo.oBo.oBo...",
      "..ooo.ooo.ooo...",
    ],
  },

  // Magister Veylan: ornate crimson/gold scholar robe, silver beard, cap, golden crook
  veylan: {
    palette: {
      o: OUTLINE,
      C: "#471c26", // cap dark
      R: "#7d2c3c", // crimson robe
      r: "#521b26", // robe shadow
      G: "#e3bc5b", // gold stole / crook
      a: "#9e7a34", // brass ferrule
      W: "#dad6cf", // silver beard / fur collar
      S: "#e0c5a3", // skin
      s: "#bd9f7d", // skin shadow
      k: "#261b18", // eye
      w: "#8c663b", // oak staff
    },
    rows: [
      "...ooooo...ooo..",
      "..oCCCCCo.oGGGo.",
      "..oCRRRCo.oGoGo.",
      "..oSssSSo.oGoo..",
      "..oSksSSo..oao..",
      "..oWssWWo..owo..",
      ".ooWWWWWoo.owo..",
      "oRRGWWWGRRoowo..",
      "oRRGGRRGGRoowo..",
      "oRrRGGRRrRoowo..",
      "oRrRGGRRrRoowo..",
      "oRrRGGRRrRoowo..",
      "oRRRGGRRRRoowo..",
      "oGGGGGGGGGoowo..",
      ".oCCCCCCCooowo..",
      "..ooooooo..ooo..",
    ],
  },

  // Enemy Iron Warden guard: flat great helm, crimson surcoat, heater shield, tall halberd
  iron_warden: {
    palette: {
      o: OUTLINE,
      M: "#7c8494", // iron helm/plate
      L: "#c4cddc", // steel blade highlight
      d: "#4b515e", // dark steel
      R: "#8c262c", // guard crimson
      G: "#d9c598", // shield cross trim
      S: "#505868", // heater shield
      s: "#3b414d", // shield shade
      w: "#694d32", // halberd pole
      B: "#343740", // boots
    },
    rows: [
      "...oooo....oo...",
      "..oMMMMo..oLLo..",
      "..oMLMMo..oLLLo.",
      "..oMoooMo.oLMLo.",
      "..oMMdMMo.oLLLo.",
      "..oMMdMMo.oLLo..",
      ".ooMMMMMoooowo..",
      "oSSoRRRMo..owo..",
      "oSsoRRRMo..owo..",
      "oSsoGRRMo..owo..",
      ".ooMRRRMo..owo..",
      "..oMdoMdo..owo..",
      "..oMo.oMo..owo..",
      "..oMo.oMo..owo..",
      "..oBo.oBo..ooo..",
      "..ooo.ooo.......",
    ],
  },

  // Enemy Vigil Arbalest: crimson hood, leather brigandine, aimed steel crossbow
  vigil_arbalest: {
    palette: {
      o: OUTLINE,
      R: "#80262d", // crimson hood/cloak
      r: "#54171c", // crimson shadow
      S: "#dec2a0", // skin
      s: "#b59674", // skin shadow
      e: "#2b1c18", // eye
      L: "#73543a", // leather brigandine
      l: "#4f3825", // leather shadow
      A: "#9e7342", // crossbow stock
      M: "#b8c0cf", // steel bow prod
      w: "#523a26", // bow grip
      W: "#dfe4ed", // bolt tip
      B: "#3b3028", // boots
      D: "#261e1a", // boot soles
    },
    rows: [
      "....oooo........",
      "...oRRRRo.......",
      "..oRRrRRRo......",
      "..oRrsSSo.......",
      "..oRrsseoo......",
      "..oRRssRo.......",
      ".ooLLLLLLoo.oo..",
      "oRRLlLLlLRooLLo.",
      "oRrLAAAAwWWLMLo.",
      ".oRLlLLlLRooLLo.",
      ".oRLLlLLLRo.oo..",
      "..oLLooLLo......",
      "..oBo..oBo......",
      "..oBo..oBo......",
      "..oDo..oDo......",
      "..ooo..ooo......",
    ],
  },
};

const spriteCache = new Map<FigureKind, HTMLCanvasElement>();

function bakePixelSprite(spec: PixelSpriteSpec): HTMLCanvasElement {
  const offscreen = document.createElement("canvas");
  offscreen.width = GRID_SIZE;
  offscreen.height = GRID_SIZE;
  const ctx = offscreen.getContext("2d");
  if (!ctx) return offscreen;

  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < GRID_SIZE; y++) {
    const row = spec.rows[y] ?? "";
    for (let x = 0; x < GRID_SIZE; x++) {
      const ch = row[x];
      if (!ch || ch === "." || ch === " ") continue;
      const color = spec.palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return offscreen;
}

export function getPixelSpriteCanvas(kind: FigureKind): HTMLCanvasElement {
  const cached = spriteCache.get(kind);
  if (cached) return cached;
  const baked = bakePixelSprite(SPRITE_SPECS[kind]);
  spriteCache.set(kind, baked);
  return baked;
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
  time: number
): void {
  const sprite = getPixelSpriteCanvas(kind);
  const scale = zoom * 3;
  const drawSize = Math.max(16, Math.round(GRID_SIZE * scale));
  const halfSize = Math.round(drawSize / 2);

  let bobPx = 0;
  let shadowAlpha = 0.44;
  let shadowRx = 14 * zoom;
  if (kind === "lantern_wisp") {
    bobPx = Math.round((Math.sin(time * 4.0) * 3 - 4) * zoom);
    shadowAlpha = 0.28;
    shadowRx = 10 * zoom;
  } else if (kind === "ironback_boar") {
    bobPx = Math.round(Math.sin(time * 2.6) * 0.6 * zoom);
    shadowRx = 17 * zoom;
  } else {
    bobPx = Math.round(Math.sin(time * 3.1) * 0.8 * zoom);
  }

  const anchorX = Math.round(screenX);
  const anchorY = Math.round(screenY);

  ctx.save();
  ctx.translate(anchorX, anchorY);
  drawDropShadow(ctx, shadowRx, shadowRx * 0.42, shadowAlpha);

  if (kind === "lantern_wisp") {
    const haloY = Math.round(-drawSize * 0.46 + bobPx);
    const halo = ctx.createRadialGradient(0, haloY, 2, 0, haloY, 22 * zoom);
    halo.addColorStop(0, "rgba(255, 220, 120, 0.55)");
    halo.addColorStop(0.5, "rgba(235, 130, 38, 0.22)");
    halo.addColorStop(1, "rgba(235, 130, 38, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, haloY, 22 * zoom, 0, Math.PI * 2);
    ctx.fill();
  }

  const flipX = facing === "nw" || facing === "sw" ? -1 : 1;
  ctx.scale(flipX, 1);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, -halfSize, -drawSize + bobPx + Math.round(2 * zoom), drawSize, drawSize);
  ctx.restore();

  if (kind === "veylan") {
    const qBob = Math.sin(time * 4.5) * 2.5 * zoom;
    drawQuestMarker(ctx, anchorX, anchorY - drawSize - 7 * zoom + qBob);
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
      bg.addColorStop(0, "#523518");
      bg.addColorStop(1, "#1a120a");
      break;
    case "ironback_boar":
      bg.addColorStop(0, "#3d424d");
      bg.addColorStop(1, "#14161c");
      break;
    case "veylan":
      bg.addColorStop(0, "#4f2b22");
      bg.addColorStop(1, "#1a0e0c");
      break;
    default:
      bg.addColorStop(0, "#3f1c24");
      bg.addColorStop(1, "#170c0e");
      break;
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const sprite = getPixelSpriteCanvas(kind);
  const pixelScale = Math.max(1, Math.floor(Math.min(w, h) / GRID_SIZE));
  const drawSize = GRID_SIZE * pixelScale;
  const dx = Math.floor((w - drawSize) / 2);
  const dy = Math.floor((h - drawSize) / 2);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, dx, dy, drawSize, drawSize);
}
