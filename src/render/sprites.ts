import type { FacingDirection } from "../core/session";
import { getAsset } from "./assetLoader";

export type FigureKind =
  | "artificer"
  | "player_iron_warden"
  | "ash_hexer"
  | "clay_hound"
  | "lantern_wisp"
  | "ironback_boar"
  | "veylan"
  | "gate_captain_varek"
  | "iron_warden"
  | "vigil_arbalest";

export interface EntitySpriteSpec {
  readonly key: string;
  readonly flipX: boolean;
  readonly hasBakedShadow: boolean;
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
  if (lower.includes("varek") || lower.includes("gate captain")) {
    return "gate_captain_varek";
  }
  if (options.isNpc || lower.includes("veylan")) return "veylan";
  if (lower.includes("hound")) return "clay_hound";
  if (lower.includes("wisp")) return "lantern_wisp";
  if (lower.includes("boar")) return "ironback_boar";
  if (lower.includes("arbalest") || lower.includes("crossbow")) {
    return "vigil_arbalest";
  }
  return "iron_warden";
}

export function resolveEntitySprite(
  kind: FigureKind,
  facing: FacingDirection,
  isActing = false
): EntitySpriteSpec {
  const facesLeft = facing === "nw" || facing === "sw";
  const facesRight = !facesLeft;

  switch (kind) {
    case "artificer":
      if (isActing) {
        return {
          key: "sprites/artificer_cast.png",
          flipX: facesLeft,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 84,
        };
      }
      if (facing === "sw") {
        return {
          key: "sprites/artificer_front_left.png",
          flipX: false,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 84,
        };
      }
      if (facing === "se") {
        return {
          key: "sprites/artificer_front_right.png",
          flipX: false,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 84,
        };
      }
      // Artificer back pose faces NE naturally; mirror horizontally for NW.
      return {
        key: "sprites/artificer_back_left.png",
        flipX: facing === "nw",
        hasBakedShadow: true,
        feetOffsetY: 3,
        barHeight: 84,
      };

    case "player_iron_warden":
      if (isActing) {
        // Attack swing artwork points left naturally; mirror when facing right.
        return {
          key: "sprites/iron_warden_attack.png",
          flipX: facesRight,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 84,
        };
      }
      if (facing === "sw") {
        return {
          key: "sprites/iron_warden_front_left.png",
          flipX: false,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 84,
        };
      }
      if (facing === "se") {
        return {
          key: "sprites/iron_warden_front_right.png",
          flipX: false,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 84,
        };
      }
      return {
        key: "sprites/iron_warden_back_left.png",
        flipX: facing === "nw",
        hasBakedShadow: true,
        feetOffsetY: 3,
        barHeight: 84,
      };

    case "ash_hexer":
      if (isActing) {
        return {
          key: "sprites/ash_hexer_attack.png",
          flipX: facesLeft,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 86,
        };
      }
      if (facing === "sw") {
        return {
          key: "sprites/ash_hexer_front_left.png",
          flipX: false,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 86,
        };
      }
      if (facing === "se") {
        return {
          key: "sprites/ash_hexer_front_right.png",
          flipX: false,
          hasBakedShadow: true,
          feetOffsetY: 3,
          barHeight: 86,
        };
      }
      return {
        key: "sprites/ash_hexer_back_left.png",
        flipX: facing === "nw",
        hasBakedShadow: true,
        feetOffsetY: 3,
        barHeight: 86,
      };

    case "clay_hound":
      return {
        key: "sprites/clay_hound.png",
        flipX: facesRight,
        hasBakedShadow: false,
        feetOffsetY: 3,
        barHeight: 54,
      };

    case "lantern_wisp":
      return {
        key: "sprites/lantern_wisp.png",
        flipX: false,
        hasBakedShadow: false,
        feetOffsetY: 3,
        barHeight: 78,
      };

    case "ironback_boar":
      return {
        key: "sprites/ironback_boar.png",
        flipX: facesRight,
        hasBakedShadow: false,
        feetOffsetY: 3,
        barHeight: 56,
      };

    case "veylan":
      return {
        key: "sprites/magister_veylan.png",
        flipX: facesRight,
        hasBakedShadow: false,
        feetOffsetY: 3,
        barHeight: 68,
      };

    case "gate_captain_varek":
      return {
        key: "sprites/gate_captain_varek.png",
        flipX: facesRight,
        hasBakedShadow: false,
        feetOffsetY: 3,
        barHeight: 86,
      };

    case "vigil_arbalest":
      return {
        key: "sprites/guard_vigil_arbalest.png",
        flipX: facesLeft,
        hasBakedShadow: false,
        feetOffsetY: 3,
        barHeight: 76,
      };

    case "iron_warden":
    default:
      return {
        key: "sprites/guard_iron_warden.png",
        flipX: facesRight,
        hasBakedShadow: true,
        feetOffsetY: 3,
        barHeight: 82,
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
    sx: 4,
    sy: 26,
    sw: 54,
    sh: 58,
  },
  player_iron_warden: {
    key: "sprites/iron_warden_front_left.png",
    sx: 2,
    sy: 34,
    sw: 56,
    sh: 58,
  },
  ash_hexer: {
    key: "sprites/ash_hexer_front_left.png",
    sx: 6,
    sy: 44,
    sw: 50,
    sh: 50,
  },
  clay_hound: {
    key: "sprites/clay_hound.png",
    sx: 0,
    sy: 14,
    sw: 72,
    sh: 50,
  },
  lantern_wisp: {
    key: "sprites/lantern_wisp.png",
    sx: 2,
    sy: 38,
    sw: 56,
    sh: 68,
  },
  ironback_boar: {
    key: "sprites/ironback_boar.png",
    sx: 0,
    sy: 12,
    sw: 72,
    sh: 52,
  },
  veylan: {
    key: "sprites/magister_veylan.png",
    sx: 4,
    sy: 44,
    sw: 54,
    sh: 58,
  },
  gate_captain_varek: {
    key: "sprites/gate_captain_varek.png",
    sx: 4,
    sy: 30,
    sw: 76,
    sh: 68,
  },
  iron_warden: {
    key: "sprites/guard_iron_warden.png",
    sx: 2,
    sy: 29,
    sw: 56,
    sh: 58,
  },
  vigil_arbalest: {
    key: "sprites/guard_vigil_arbalest.png",
    sx: 2,
    sy: 34,
    sw: 56,
    sh: 58,
  },
};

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

  // Boss Gate Captain Varek fallback (horned dark steel helm, great hammer)
  gate_captain_varek: {
    palette: {
      o: OUTLINE,
      M: "#6b7382",
      L: "#b9c4d6",
      d: "#3d424f",
      R: "#8c2428",
      H: "#d6b06b",
      w: "#664329",
      B: "#2c2f36",
    },
    rows: [
      ".oo...oooo...oo.",
      "oHoo.oMMMMo.ooHo",
      ".oHooMLMMMLooHo.",
      "..oo.oMoooMo....",
      "oLLo.oMMdMMo.oo.",
      "oLLooMMMMMMMooo.",
      "oLLwoRRRRRRoMMo.",
      ".oooMRRRMRRoMMo.",
      "..ooMRRRMRRoMdo.",
      "...oMMRRRRMMoo..",
      "...oMMdMMdMMo...",
      "...oMMo..oMMo...",
      "...oMdo..oMdo...",
      "...oBo....oBo...",
      "...ooo....ooo...",
      "................",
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
let wispGlowCache: HTMLCanvasElement | null = null;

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
  time: number,
  isActing = false
): void {
  const spec = resolveEntitySprite(kind, facing, isActing);
  const customImg = getAsset(spec.key);
  const anchorX = Math.floor(screenX);
  const anchorY = Math.floor(screenY);

  let bobPx = 0;
  let shadowAlpha = 0.44;
  let shadowRx = 15 * zoom;
  if (kind === "lantern_wisp") {
    bobPx = Math.floor((Math.sin(time * 4.0) * 3 - 4) * zoom);
    shadowAlpha = 0.28;
    shadowRx = 11 * zoom;
  } else if (isActing) {
    bobPx = 0;
  } else if (kind === "ironback_boar") {
    bobPx = Math.floor(Math.sin(time * 2.6) * 0.7 * zoom);
    shadowRx = 20 * zoom;
  } else if (kind === "clay_hound") {
    bobPx = Math.floor(Math.sin(time * 3.2) * 0.7 * zoom);
    shadowRx = 18 * zoom;
  } else if (kind === "gate_captain_varek") {
    bobPx = Math.floor(Math.sin(time * 2.4) * 0.6 * zoom);
    shadowRx = 22 * zoom;
  } else {
    bobPx = Math.floor(Math.sin(time * 3.1) * 0.8 * zoom);
  }

  if (customImg) {
    const drawW = Math.max(1, Math.round(customImg.width * zoom));
    const drawH = Math.max(1, Math.round(customImg.height * zoom));
    const footLift = Math.round(spec.feetOffsetY * zoom);

    if (!spec.hasBakedShadow) {
      ctx.save();
      ctx.translate(anchorX, anchorY);
      drawDropShadow(ctx, shadowRx, shadowRx * 0.42, shadowAlpha);
      ctx.restore();
    }

    if (kind === "lantern_wisp") {
      const haloSize = Math.floor(60 * zoom);
      const haloHalf = Math.floor(haloSize / 2);
      const haloY = Math.floor(anchorY - drawH * 0.36 + bobPx);
      ctx.drawImage(
        getWispGlowCanvas(),
        Math.floor(anchorX - haloHalf),
        Math.floor(haloY - haloHalf),
        haloSize,
        haloSize
      );
    }

    const drawY = Math.floor(anchorY - drawH + footLift + bobPx);
    if (spec.flipX) {
      ctx.save();
      ctx.translate(anchorX, drawY);
      ctx.scale(-1, 1);
      ctx.drawImage(customImg, Math.floor(-drawW / 2), 0, drawW, drawH);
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

  // Graceful procedural 16x16 fallback while PNG assets are still loading
  const sprite = getPixelSpriteCanvas(kind);
  const scale = zoom * 3;
  const drawSize = Math.max(16, Math.round(GRID_SIZE * scale));
  const halfSize = Math.round(drawSize / 2);

  ctx.save();
  ctx.translate(anchorX, anchorY);
  drawDropShadow(ctx, shadowRx, shadowRx * 0.42, shadowAlpha);

  if (kind === "lantern_wisp") {
    const haloSize = Math.floor(46 * zoom);
    const haloHalf = Math.floor(haloSize / 2);
    const haloY = Math.floor(-drawSize * 0.46 + bobPx);
    ctx.drawImage(
      getWispGlowCanvas(),
      Math.floor(-haloHalf),
      Math.floor(haloY - haloHalf),
      haloSize,
      haloSize
    );
  }

  const flipX = facing === "nw" || facing === "sw" ? -1 : 1;
  if (flipX === -1) ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    sprite,
    Math.floor(-halfSize),
    Math.floor(-drawSize + bobPx + Math.round(2 * zoom)),
    drawSize,
    drawSize
  );
  ctx.restore();

  if (kind === "veylan") {
    const qBob = Math.floor(Math.sin(time * 4.5) * 2.5 * zoom);
    drawQuestMarker(ctx, anchorX, Math.floor(anchorY - drawSize - 7 * zoom + qBob));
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
    case "veylan":
      bg.addColorStop(0, "#4f2b22");
      bg.addColorStop(1, "#1a0e0c");
      break;
    case "gate_captain_varek":
      bg.addColorStop(0, "#4d2820");
      bg.addColorStop(1, "#180d0b");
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

  const sprite = getPixelSpriteCanvas(kind);
  const pixelScale = Math.max(1, Math.floor(Math.min(w, h) / GRID_SIZE));
  const drawSize = GRID_SIZE * pixelScale;
  const dx = Math.floor((w - drawSize) / 2);
  const dy = Math.floor((h - drawSize) / 2);
  ctx.drawImage(sprite, dx, dy, drawSize, drawSize);
}
