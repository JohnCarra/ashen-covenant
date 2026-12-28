import type {
  FacingDirection,
  NpcQuestMarker,
  NpcRole,
  ZoneNpc,
} from "../core/session";
import {
  ACTOR_ATTACK_SPRITE_KEYS,
  BOSS_SPRITE_KEYS,
  CREATURE_SPRITE_KEYS,
  ELDER_NPC_SPRITE_KEY,
  FACTION_CONSTRUCT_SPRITE_KEYS,
  FACTION_GUARD_SPRITE_KEYS,
  NPC_SPRITE_KEYS,
  getAsset,
  getNpcSpriteOverrideKey,
  isKnownNpcSpriteId,
  requestNpcSpriteOverride,
} from "./assetLoader";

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
  | "ash_stalker"
  | "outlands_raider"
  | "bile_crawler"
  | "veylan"
  | "gate_captain_varek"
  | "arch_warden_malakor"
  | "iron_warden"
  | "vigil_arbalest"
  | "town_guard"
  | "faction_guard_order"
  | "faction_guard_frontier"
  | "faction_guard_rebel"
  | "forge_warden_automaton"
  | "hearth_ward_mastiff"
  | "pyre_reaver";

export const HUMANOID_DRAW_HEIGHT = 68;
export const NPC_SPRITE_DRAW_HEIGHT = 60;
export const QUADRUPED_DRAW_HEIGHT = 48;
export const CREATURE_BEAST_DRAW_HEIGHT = 64;
export const CREATURE_HUMANOID_DRAW_HEIGHT = 60;
export const CREATURE_CASTER_DRAW_HEIGHT = 64;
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
  if (
    lower.includes("obsidian sentinel") ||
    lower.includes("obsidian_sentinel") ||
    lower.includes("siege-warden") ||
    lower.includes("siege warden")
  ) {
    return "obsidian_sentinel";
  }
  if (lower.includes("cinder weaver") || lower.includes("cinder_weaver")) {
    return "cinder_weaver";
  }
  if (
    lower.includes("ash stalker") ||
    lower.includes("ash_stalker") ||
    lower.includes("ravager") ||
    lower.includes("outrider")
  ) {
    return "ash_stalker";
  }
  if (
    lower.includes("bile crawler") ||
    lower.includes("bile_crawler") ||
    lower.includes("crawler") ||
    lower.includes("ashen alchemist")
  ) {
    return "bile_crawler";
  }
  if (
    lower.includes("outlands raider") ||
    lower.includes("outlands_raider") ||
    lower.includes("raider") ||
    lower.includes("border vanguard") ||
    lower.includes("cutthroat")
  ) {
    return "outlands_raider";
  }
  if (
    lower.includes("forge-warden") ||
    lower.includes("forge warden") ||
    lower.includes("forge_warden_automaton") ||
    lower.includes("automaton")
  ) {
    return "forge_warden_automaton";
  }
  if (
    lower.includes("hearth-ward") ||
    lower.includes("hearth ward") ||
    lower.includes("hearth_ward_mastiff") ||
    lower.includes("mastiff")
  ) {
    return "hearth_ward_mastiff";
  }
  if (
    lower.includes("pyre reaver") ||
    lower.includes("pyre_reaver") ||
    lower.includes("pyre-reaver")
  ) {
    return "pyre_reaver";
  }
  if (
    lower.includes("faction_guard_order") ||
    lower.includes("covenant sentinel") ||
    lower.includes("order sentinel") ||
    lower.includes("foundry halberdier") ||
    lower.includes("covenant halberdier")
  ) {
    return "faction_guard_order";
  }
  if (
    lower.includes("faction_guard_frontier") ||
    lower.includes("frontier ranger") ||
    lower.includes("artificer ranger") ||
    lower.includes("free-guild ranger") ||
    lower.includes("guild crossbowman")
  ) {
    return "faction_guard_frontier";
  }
  if (
    lower.includes("faction_guard_rebel") ||
    lower.includes("ashbound vanguard") ||
    lower.includes("ash-sworn") ||
    lower.includes("ashbound sentinel") ||
    lower.includes("rebel glaive")
  ) {
    return "faction_guard_rebel";
  }
  if (lower.includes("hound")) return "clay_hound";
  if (lower.includes("wisp")) return "lantern_wisp";
  if (lower.includes("boar")) return "ironback_boar";
  if (lower.includes("golem")) return "ash_golem";
  if (lower.includes("arbalest") || lower.includes("crossbow")) {
    return "vigil_arbalest";
  }
  if (
    lower === "guard" ||
    lower.startsWith("guard ") ||
    lower.includes("town guard") ||
    lower.includes("town_guard") ||
    lower.includes("outpost guard") ||
    lower.includes("sentry") ||
    lower.includes("watchman") ||
    lower.includes("taskmaster")
  ) {
    return "town_guard";
  }
  return "iron_warden";
}

export type EntitySpritePose = "idle" | "attack" | "cast" | "hit" | "dead";

export interface FigureDrawAnimOptions {
  readonly pose?: EntitySpritePose;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly rotation?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly alpha?: number;
  readonly dissolveProgress?: number;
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
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.clay_hound,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: QUADRUPED_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 48,
        };
      }
      return {
        key: "sprites/clay_hound.png",
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: QUADRUPED_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 48,
      };

    case "lantern_wisp":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.lantern_wisp,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: "sprites/lantern_wisp.png",
        flipX: false,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "ironback_boar":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.ironback_boar,
          flipX: facesRight,
          hasBakedShadow: false,
          drawHeight: QUADRUPED_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 48,
        };
      }
      return {
        key: "sprites/ironback_boar.png",
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: QUADRUPED_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 48,
      };

    case "ash_golem":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.ash_golem,
          flipX: facesRight,
          hasBakedShadow: false,
          drawHeight: GOLEM_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 70,
        };
      }
      return {
        key: BOSS_SPRITE_KEYS.ashGolem,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: GOLEM_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 70,
      };

    case "obsidian_sentinel":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.obsidian_sentinel,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: GOLEM_DRAW_HEIGHT,
          feetOffsetY: 3,
          barHeight: 74,
        };
      }
      return {
        key: CREATURE_SPRITE_KEYS.obsidian_sentinel,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: GOLEM_DRAW_HEIGHT,
        feetOffsetY: 3,
        barHeight: 74,
      };

    case "cinder_weaver":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.cinder_weaver,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: CREATURE_CASTER_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 68,
        };
      }
      return {
        key: CREATURE_SPRITE_KEYS.cinder_weaver,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: CREATURE_CASTER_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 68,
      };

    case "ash_stalker":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.ash_stalker,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: CREATURE_BEAST_DRAW_HEIGHT,
          feetOffsetY: 3,
          barHeight: 50,
        };
      }
      return {
        key: CREATURE_SPRITE_KEYS.ash_stalker,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: CREATURE_BEAST_DRAW_HEIGHT,
        feetOffsetY: 3,
        barHeight: 50,
      };

    case "outlands_raider":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.outlands_raider,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: CREATURE_HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: CREATURE_SPRITE_KEYS.outlands_raider,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: CREATURE_HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "bile_crawler":
      if (isActing) {
        // Acid spit artwork sprays left naturally; mirror when facing right.
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.bile_crawler,
          flipX: facesRight,
          hasBakedShadow: false,
          drawHeight: CREATURE_BEAST_DRAW_HEIGHT,
          feetOffsetY: 3,
          barHeight: 50,
        };
      }
      return {
        key: CREATURE_SPRITE_KEYS.bile_crawler,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: CREATURE_BEAST_DRAW_HEIGHT,
        feetOffsetY: 3,
        barHeight: 50,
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
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.gate_captain_varek,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: BOSS_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 72,
        };
      }
      return {
        key: BOSS_SPRITE_KEYS.varek,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: BOSS_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 72,
      };

    case "arch_warden_malakor":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.arch_warden_malakor,
          flipX: facesRight,
          hasBakedShadow: false,
          drawHeight: BOSS_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 72,
        };
      }
      return {
        key: BOSS_SPRITE_KEYS.archWardenMalakor,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: BOSS_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 72,
      };

    case "vigil_arbalest":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.vigil_arbalest,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: "sprites/guard_vigil_arbalest.png",
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "faction_guard_order":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.faction_guard_order,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: FACTION_GUARD_SPRITE_KEYS.faction_guard_order,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "faction_guard_frontier":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.faction_guard_frontier,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: FACTION_GUARD_SPRITE_KEYS.faction_guard_frontier,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "faction_guard_rebel":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.faction_guard_rebel,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
      return {
        key: FACTION_GUARD_SPRITE_KEYS.faction_guard_rebel,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: HUMANOID_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 62,
      };

    case "forge_warden_automaton":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.forge_warden_automaton,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: GOLEM_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 72,
        };
      }
      return {
        key: FACTION_CONSTRUCT_SPRITE_KEYS.forge_warden_automaton,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: GOLEM_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 72,
      };

    case "hearth_ward_mastiff":
      if (isActing) {
        // Attack leap points right naturally; mirror when facing left.
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.hearth_ward_mastiff,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: QUADRUPED_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 48,
        };
      }
      // Idle mastiff faces left naturally; mirror when facing right.
      return {
        key: FACTION_CONSTRUCT_SPRITE_KEYS.hearth_ward_mastiff,
        flipX: facesRight,
        hasBakedShadow: false,
        drawHeight: QUADRUPED_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 48,
      };

    case "pyre_reaver":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.pyre_reaver,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: GOLEM_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 72,
        };
      }
      return {
        key: FACTION_CONSTRUCT_SPRITE_KEYS.pyre_reaver,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: GOLEM_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 72,
      };

    case "town_guard":
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.town_guard,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: NPC_SPRITE_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 60,
        };
      }
      return {
        key: NPC_SPRITE_KEYS.guard,
        flipX: facesLeft,
        hasBakedShadow: false,
        drawHeight: NPC_SPRITE_DRAW_HEIGHT,
        feetOffsetY: 2,
        barHeight: 60,
      };

    case "iron_warden":
    default:
      if (isActing) {
        return {
          key: ACTOR_ATTACK_SPRITE_KEYS.iron_warden,
          flipX: facesLeft,
          hasBakedShadow: false,
          drawHeight: HUMANOID_DRAW_HEIGHT,
          feetOffsetY: 2,
          barHeight: 62,
        };
      }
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
    key: CREATURE_SPRITE_KEYS.obsidian_sentinel,
    sx: 12,
    sy: 2,
    sw: 72,
    sh: 68,
  },
  cinder_weaver: {
    key: CREATURE_SPRITE_KEYS.cinder_weaver,
    sx: 14,
    sy: 2,
    sw: 68,
    sh: 68,
  },
  ash_stalker: {
    key: CREATURE_SPRITE_KEYS.ash_stalker,
    sx: 24,
    sy: 30,
    sw: 70,
    sh: 62,
  },
  outlands_raider: {
    key: CREATURE_SPRITE_KEYS.outlands_raider,
    sx: 16,
    sy: 2,
    sw: 64,
    sh: 62,
  },
  bile_crawler: {
    key: CREATURE_SPRITE_KEYS.bile_crawler,
    sx: 18,
    sy: 28,
    sw: 74,
    sh: 64,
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
  town_guard: {
    key: NPC_SPRITE_KEYS.guard,
    sx: 10,
    sy: 4,
    sw: 44,
    sh: 46,
  },
  faction_guard_order: {
    key: FACTION_GUARD_SPRITE_KEYS.faction_guard_order,
    sx: 34,
    sy: 14,
    sw: 60,
    sh: 58,
  },
  faction_guard_frontier: {
    key: FACTION_GUARD_SPRITE_KEYS.faction_guard_frontier,
    sx: 34,
    sy: 14,
    sw: 60,
    sh: 58,
  },
  faction_guard_rebel: {
    key: FACTION_GUARD_SPRITE_KEYS.faction_guard_rebel,
    sx: 34,
    sy: 14,
    sw: 60,
    sh: 58,
  },
  forge_warden_automaton: {
    key: FACTION_CONSTRUCT_SPRITE_KEYS.forge_warden_automaton,
    sx: 24,
    sy: 12,
    sw: 80,
    sh: 76,
  },
  hearth_ward_mastiff: {
    key: FACTION_CONSTRUCT_SPRITE_KEYS.hearth_ward_mastiff,
    sx: 4,
    sy: 6,
    sw: 78,
    sh: 66,
  },
  pyre_reaver: {
    key: FACTION_CONSTRUCT_SPRITE_KEYS.pyre_reaver,
    sx: 24,
    sy: 10,
    sw: 80,
    sh: 76,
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
  ash_stalker: { body: "#4b4a4d", accent: "#ff7e29", tall: false },
  outlands_raider: { body: "#694a36", accent: "#c99b52", tall: true },
  bile_crawler: { body: "#3f4d36", accent: "#8ef264", tall: false },
  veylan: { body: "#7d2c3c", accent: "#e3bc5b", tall: true },
  gate_captain_varek: { body: "#5b6270", accent: "#c93838", tall: true },
  arch_warden_malakor: { body: "#353138", accent: "#ff7226", tall: true },
  iron_warden: { body: "#7c8494", accent: "#8c262c", tall: true },
  vigil_arbalest: { body: "#80262d", accent: "#d9b459", tall: true },
  town_guard: { body: "#7e2a2c", accent: "#9aa7b5", tall: true },
  faction_guard_order: { body: "#8a272d", accent: "#d9b45b", tall: true },
  faction_guard_frontier: { body: "#4c6b48", accent: "#68b8d8", tall: true },
  faction_guard_rebel: { body: "#3c3047", accent: "#e06d53", tall: true },
  forge_warden_automaton: { body: "#575a62", accent: "#ff9a36", tall: true },
  hearth_ward_mastiff: { body: "#7d543e", accent: "#6bf4ff", tall: false },
  pyre_reaver: { body: "#2e2a33", accent: "#ff6b26", tall: true },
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

export function drawNpcQuestMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  marker: Exclude<NpcQuestMarker, null>,
  zoom = 1,
  time = 0
): void {
  const glyph = marker === "turn_in" ? "?" : "!";
  const fill = marker === "turn_in" ? "#ffe680" : "#ffd24d";
  const bob = Math.floor(Math.sin(time * 4.5) * 2.5 * zoom);
  const fontSize = Math.max(12, Math.round(14 * zoom));

  ctx.save();
  ctx.font = `900 ${fontSize}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3.5, 4.2 * zoom);
  ctx.strokeStyle = "#09080c";
  ctx.strokeText(glyph, Math.round(x), Math.round(y + bob));
  ctx.fillStyle = fill;
  ctx.fillText(glyph, Math.round(x), Math.round(y + bob));
  ctx.restore();
}

export function inferNpcRole(
  npc: Pick<ZoneNpc, "id" | "name" | "title" | "role" | "trainer">
): NpcRole {
  if (npc.role) {
    return npc.role;
  }
  if (npc.trainer) {
    return "trainer";
  }
  const text = `${npc.id} ${npc.name} ${npc.title}`.toLowerCase();
  if (text.includes("smith") || text.includes("forge") || text.includes("anvil")) {
    return "blacksmith";
  }
  if (
    text.includes("merchant") ||
    text.includes("quartermaster") ||
    text.includes("trader") ||
    text.includes("vendor")
  ) {
    return "merchant";
  }
  if (text.includes("trainer") || text.includes("instructor")) {
    return "trainer";
  }
  if (
    text.includes("guard") ||
    text.includes("watch") ||
    text.includes("sentry")
  ) {
    return "guard";
  }
  if (
    text.includes("envoy") ||
    text.includes("factor") ||
    text.includes("hearth-keeper") ||
    text.includes("herald")
  ) {
    return "envoy";
  }
  if (
    text.includes("veylan") ||
    text.includes("elder") ||
    text.includes("magister") ||
    text.includes("old ")
  ) {
    return "elder";
  }
  return "townsfolk";
}

function hashNpcVariant(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Resolves an NPC's isometric sprite asset key:
 * 1. Explicit `spriteId` ("elder" / "magister_veylan" -> pixel-art elder PNG;
 *    known overhaul spriteId -> `npcs/<spriteId>.png`; custom drop-in -> `npcs/<spriteId>.png`).
 * 2. Legacy `veylan` id -> pixel-art elder PNG.
 * 3. Explicit `role` ("elder" -> pixel-art elder PNG; other known roles -> `npcs/<role>.png`).
 * 4. Fallback to the existing pixel-art elder PNG (`sprites/magister_veylan.png`) when unset.
 */
export function resolveNpcFigureKind(
  spriteKey: string
): FigureKind | null {
  if (spriteKey === ELDER_NPC_SPRITE_KEY) return "veylan";
  if (spriteKey === FACTION_GUARD_SPRITE_KEYS.faction_guard_order) return "faction_guard_order";
  if (spriteKey === FACTION_GUARD_SPRITE_KEYS.faction_guard_frontier) return "faction_guard_frontier";
  if (spriteKey === FACTION_GUARD_SPRITE_KEYS.faction_guard_rebel) return "faction_guard_rebel";
  if (spriteKey === FACTION_CONSTRUCT_SPRITE_KEYS.forge_warden_automaton) return "forge_warden_automaton";
  if (spriteKey === FACTION_CONSTRUCT_SPRITE_KEYS.hearth_ward_mastiff) return "hearth_ward_mastiff";
  if (spriteKey === FACTION_CONSTRUCT_SPRITE_KEYS.pyre_reaver) return "pyre_reaver";
  return null;
}

export function resolveNpcSpriteKey(
  npc: Pick<ZoneNpc, "id" | "name" | "title" | "role" | "spriteId" | "trainer">
): string {
  const rawSpriteId = npc.spriteId?.trim();
  if (rawSpriteId) {
    const clean = rawSpriteId.replace(/^\/+/, "").replace(/\.png$/i, "");
    if (clean === "elder" || clean === "magister_veylan") {
      return ELDER_NPC_SPRITE_KEY;
    }
    if (Object.hasOwn(FACTION_GUARD_SPRITE_KEYS, clean)) {
      return FACTION_GUARD_SPRITE_KEYS[clean as keyof typeof FACTION_GUARD_SPRITE_KEYS];
    }
    if (Object.hasOwn(FACTION_CONSTRUCT_SPRITE_KEYS, clean)) {
      return FACTION_CONSTRUCT_SPRITE_KEYS[clean as keyof typeof FACTION_CONSTRUCT_SPRITE_KEYS];
    }
    if (isKnownNpcSpriteId(clean)) {
      return NPC_SPRITE_KEYS[clean];
    }
    return getNpcSpriteOverrideKey(clean);
  }
  if (npc.id === "veylan") {
    return ELDER_NPC_SPRITE_KEY;
  }
  if (npc.role === "elder") {
    return ELDER_NPC_SPRITE_KEY;
  }
  if (npc.role && isKnownNpcSpriteId(npc.role)) {
    return NPC_SPRITE_KEYS[npc.role];
  }
  return ELDER_NPC_SPRITE_KEY;
}

/**
 * Draws an isometric NPC sprite using preloaded pixel-art PNGs from `public/assets/npcs/<spriteId>.png`
 * or the pixel-art elder sprite (`sprites/magister_veylan.png`) for `"elder"` / unset `spriteId`,
 * falling back to the pixel-art elder PNG before ever touching procedural silhouettes.
 */
export function drawNpcSprite(
  ctx: CanvasRenderingContext2D,
  npc: Pick<ZoneNpc, "id" | "name" | "title" | "role" | "spriteId" | "trainer">,
  screenX: number,
  screenY: number,
  zoom: number,
  facing: FacingDirection,
  time: number,
  questMarker: NpcQuestMarker = null
): void {
  const anchorX = Math.floor(screenX);
  const anchorY = Math.floor(screenY);
  const facesLeft = facing === "nw" || facing === "sw";
  const bobPx = Math.floor(Math.sin(time * 2.9 + (hashNpcVariant(npc.id) % 7)) * 0.8 * zoom);

  const resolvedKey = resolveNpcSpriteKey(npc);

  // 1. Elder / Magister Veylan & animated faction guard/construct figures
  const figureKind = resolveNpcFigureKind(resolvedKey);
  if (figureKind !== null) {
    drawIsometricFigure(ctx, figureKind, screenX, screenY, zoom, facing, time);
    if (questMarker) {
      drawNpcQuestMarker(ctx, anchorX, anchorY - 67 * zoom, questMarker, zoom, time);
    }
    return;
  }

  // 2. Preloaded or drop-in PNG sprite: public/assets/npcs/<spriteId>.png
  const overrideImg =
    getAsset(resolvedKey) ??
    requestNpcSpriteOverride(
      npc.spriteId ?? resolvedKey.replace(/^npcs\//, "")
    );
  if (overrideImg) {
    const targetH = NPC_SPRITE_DRAW_HEIGHT * zoom;
    const scale = targetH / overrideImg.height;
    const drawW = Math.max(1, Math.round(overrideImg.width * scale));
    const drawH = Math.max(1, Math.round(targetH));
    ctx.save();
    ctx.translate(anchorX, anchorY);
    drawDropShadow(ctx, 14 * zoom, 6 * zoom, 0.42);
    ctx.restore();

    ctx.save();
    ctx.translate(anchorX, Math.floor(anchorY + 2 * zoom + bobPx));
    if (facesLeft) ctx.scale(-1, 1);
    ctx.drawImage(overrideImg, Math.floor(-drawW / 2), -drawH, drawW, drawH);
    ctx.restore();

    if (questMarker) {
      drawNpcQuestMarker(ctx, anchorX, anchorY - 64 * zoom, questMarker, zoom, time);
    }
    return;
  }

  // 3. Pixel-art elder PNG fallback whenever an NPC sprite hasn't loaded or failed
  if (getAsset(ELDER_NPC_SPRITE_KEY)) {
    drawIsometricFigure(ctx, "veylan", screenX, screenY, zoom, facing, time);
    if (questMarker) {
      drawNpcQuestMarker(ctx, anchorX, anchorY - 67 * zoom, questMarker, zoom, time);
    }
    return;
  }

  const role = inferNpcRole(npc);
  const variant = hashNpcVariant(npc.id);
  const dir = facesLeft ? -1 : 1;

  ctx.save();
  ctx.translate(anchorX, anchorY);
  drawDropShadow(ctx, 15 * zoom, 6.5 * zoom, 0.42);
  ctx.translate(0, bobPx);
  ctx.scale(zoom, zoom);

  // Legs / boots (shared base silhouette)
  ctx.fillStyle = role === "guard" || role === "trainer" ? "#2e3540" : "#3a2e25";
  ctx.fillRect(-6, -12, 4.5, 12);
  ctx.fillRect(1.5, -12, 4.5, 12);
  ctx.fillStyle = "#1c1612";
  ctx.fillRect(-7, -3, 5.5, 3);
  ctx.fillRect(1.5, -3, 5.5, 3);

  if (role === "blacksmith") {
    // Broad soot-dark tunic + heavy leather smith apron + shoulder hammer
    ctx.fillStyle = "#3f3834";
    ctx.fillRect(-10, -34, 20, 22);
    // Muscular bare forearms
    ctx.fillStyle = "#c99770";
    ctx.fillRect(-13, -31, 4, 12);
    ctx.fillRect(9, -31, 4, 12);
    // Heavy brown leather apron + brass buckle
    ctx.fillStyle = "#6e4223";
    ctx.beginPath();
    ctx.moveTo(-8, -32);
    ctx.lineTo(8, -32);
    ctx.lineTo(10, -9);
    ctx.lineTo(-10, -9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#3b2211";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#d9a94e";
    ctx.fillRect(-2, -23, 4, 3);
    // Head + dark beard + leather headband
    ctx.fillStyle = "#d4a37c";
    ctx.beginPath();
    ctx.arc(0, -40, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2d1f18";
    ctx.beginPath();
    ctx.arc(0, -37.5, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "#6e4223";
    ctx.fillRect(-7, -45, 14, 3);
    // Smithing hammer held over shoulder
    ctx.strokeStyle = "#6b4728";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(dir * 10, -21);
    ctx.lineTo(dir * 15, -43);
    ctx.stroke();
    ctx.fillStyle = "#7a828c";
    ctx.fillRect(dir * 15 - 5, -47, 10, 6);
    ctx.fillStyle = "#ff8c38";
    ctx.fillRect(dir * 15 - 3, -46, 2.5, 4);
  } else if (role === "merchant") {
    // Bulky leather rucksack behind shoulders
    ctx.fillStyle = "#754c28";
    ctx.fillRect(-dir * 13 - 2, -33, 9, 17);
    ctx.strokeStyle = "#c99a42";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-dir * 13 - 2, -33, 9, 17);
    // Emerald & ochre merchant coat
    ctx.fillStyle = "#2e6448";
    ctx.beginPath();
    ctx.moveTo(-9, -34);
    ctx.lineTo(9, -34);
    ctx.lineTo(11, -10);
    ctx.lineTo(-11, -10);
    ctx.closePath();
    ctx.fill();
    // Ochre vest & brass coin sash
    ctx.fillStyle = "#c9963c";
    ctx.fillRect(-5, -33, 10, 17);
    ctx.fillStyle = "#f2cc68";
    ctx.fillRect(-9, -19, 18, 2.5);
    // Head + wide-brimmed merchant cap/beret
    ctx.fillStyle = "#deb18c";
    ctx.beginPath();
    ctx.arc(0, -40, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#204733";
    ctx.beginPath();
    ctx.ellipse(0, -45, 10, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d9a944";
    ctx.beginPath();
    ctx.ellipse(dir * 2, -47, 6.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Coin pouch / ledger in hand
    ctx.fillStyle = "#e8c468";
    ctx.beginPath();
    ctx.arc(dir * 10, -21, 3.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (role === "trainer") {
    // Armored veteran: crimson cape, steel lamellar breastplate, upright spear
    ctx.fillStyle = "#7a232b";
    ctx.beginPath();
    ctx.moveTo(-9, -34);
    ctx.lineTo(9, -34);
    ctx.lineTo(12, -9);
    ctx.lineTo(-12, -9);
    ctx.closePath();
    ctx.fill();
    // Steel lamellar torso + pauldrons
    ctx.fillStyle = "#7c8896";
    ctx.fillRect(-8.5, -34, 17, 19);
    ctx.fillStyle = "#9aa7b5";
    ctx.fillRect(-12, -35, 5, 7);
    ctx.fillRect(7, -35, 5, 7);
    ctx.strokeStyle = "#3c444f";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-8, -28);
    ctx.lineTo(8, -28);
    ctx.moveTo(-8, -22);
    ctx.lineTo(8, -22);
    ctx.stroke();
    // Weathered veteran head + grey-streaked hair
    ctx.fillStyle = "#d19f78";
    ctx.beginPath();
    ctx.arc(0, -41, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8a8e94";
    ctx.beginPath();
    ctx.arc(0, -43.5, 6, Math.PI, Math.PI * 2);
    ctx.fill();
    // Upright steel spear planted beside trainer
    ctx.strokeStyle = "#5c4028";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dir * 13, 0);
    ctx.lineTo(dir * 13, -52);
    ctx.stroke();
    ctx.fillStyle = "#cfd9e4";
    ctx.beginPath();
    ctx.moveTo(dir * 13, -61);
    ctx.lineTo(dir * 13 - 3.5, -50);
    ctx.lineTo(dir * 13 + 3.5, -50);
    ctx.closePath();
    ctx.fill();
  } else if (role === "guard") {
    // Town Guard: Vigil blue-steel tabard, kettle helm, kite shield, upright halberd
    ctx.fillStyle = "#394d66";
    ctx.fillRect(-9, -34, 18, 22);
    ctx.fillStyle = "#7b8a9b";
    ctx.fillRect(-8, -34, 16, 11);
    ctx.fillStyle = "#d9b45b";
    ctx.fillRect(-2, -31, 4, 16);
    // Steel kettle helm
    ctx.fillStyle = "#d6a985";
    ctx.beginPath();
    ctx.arc(0, -40, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8c9aa8";
    ctx.beginPath();
    ctx.arc(0, -42.5, 6.8, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#a9b7c4";
    ctx.beginPath();
    ctx.ellipse(0, -42.5, 9.5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Kite shield on off-hand
    ctx.fillStyle = "#2b3d54";
    ctx.beginPath();
    ctx.moveTo(-dir * 10 - 5, -31);
    ctx.lineTo(-dir * 10 + 5, -31);
    ctx.lineTo(-dir * 10 + 4, -19);
    ctx.lineTo(-dir * 10, -13);
    ctx.lineTo(-dir * 10 - 4, -19);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Halberd on weapon hand
    ctx.strokeStyle = "#543b24";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dir * 12, 0);
    ctx.lineTo(dir * 12, -55);
    ctx.stroke();
    ctx.fillStyle = "#c5d1dc";
    ctx.beginPath();
    ctx.moveTo(dir * 12, -62);
    ctx.lineTo(dir * 12 + dir * 6, -52);
    ctx.lineTo(dir * 12, -46);
    ctx.closePath();
    ctx.fill();
  } else if (role === "envoy") {
    // Hooded faction cloak + gilt sash + wax-sealed scroll
    const cloakMain = npc.id.includes("maren")
      ? "#2b5c43"
      : npc.id.includes("cassian")
        ? "#2a4c6e"
        : npc.id.includes("brenna")
          ? "#6e2734"
          : "#3e3366";
    const cloakTrim = "#e0b85a";
    ctx.fillStyle = cloakMain;
    ctx.beginPath();
    ctx.moveTo(-8, -39);
    ctx.lineTo(8, -39);
    ctx.lineTo(13, -7);
    ctx.lineTo(-13, -7);
    ctx.closePath();
    ctx.fill();
    // Gilt sash & medallion
    ctx.strokeStyle = cloakTrim;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-6, -34);
    ctx.lineTo(7, -14);
    ctx.stroke();
    ctx.fillStyle = cloakTrim;
    ctx.beginPath();
    ctx.arc(0, -29, 2.8, 0, Math.PI * 2);
    ctx.fill();
    // Hooded head
    ctx.fillStyle = cloakMain;
    ctx.beginPath();
    ctx.arc(0, -42, 7.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dcb18c";
    ctx.beginPath();
    ctx.arc(dir * 1.2, -41, 4.6, 0, Math.PI * 2);
    ctx.fill();
    // Sealed parchment scroll
    ctx.fillStyle = "#f2e5c6";
    ctx.fillRect(dir * 9 - 2, -25, 4.5, 9);
    ctx.fillStyle = "#c93b3b";
    ctx.beginPath();
    ctx.arc(dir * 9, -20.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (role === "elder") {
    // Russet shawl/robe + long silver beard + gnarled walking staff
    ctx.fillStyle = "#6b4738";
    ctx.beginPath();
    ctx.moveTo(-8, -35);
    ctx.lineTo(8, -35);
    ctx.lineTo(11, -7);
    ctx.lineTo(-11, -7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#9e7c5a";
    ctx.fillRect(-9, -35, 18, 8);
    // Head + silver hair & beard
    ctx.fillStyle = "#d9ad8a";
    ctx.beginPath();
    ctx.arc(0, -40, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dce0e6";
    ctx.beginPath();
    ctx.arc(0, -42.5, 6.2, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4, -38);
    ctx.lineTo(4, -38);
    ctx.lineTo(0, -29);
    ctx.closePath();
    ctx.fill();
    // Gnarled walking staff
    ctx.strokeStyle = "#6e4b2a";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(dir * 11, 0);
    ctx.lineTo(dir * 12, -46);
    ctx.stroke();
  } else {
    // Plain-clothes townsfolk (varied earthy tunics & hair by NPC ID)
    const shirtPalette = ["#b89f78", "#9e7e5c", "#7c8c68", "#8d7668"];
    const vestPalette = ["#5c4a38", "#4d5940", "#69463c", "#4b5263"];
    const hairPalette = ["#4a3324", "#6e4d2e", "#2b211b", "#8a6238"];
    const shirt = shirtPalette[variant % shirtPalette.length];
    const vest = vestPalette[(variant >>> 2) % vestPalette.length];
    const hair = hairPalette[(variant >>> 4) % hairPalette.length];

    ctx.fillStyle = shirt;
    ctx.fillRect(-9, -33, 18, 21);
    ctx.fillStyle = vest;
    ctx.fillRect(-7, -33, 14, 15);
    ctx.fillStyle = "#a67c52";
    ctx.fillRect(-9, -19, 18, 2.5);
    // Head + hair
    ctx.fillStyle = "#deb38e";
    ctx.beginPath();
    ctx.arc(0, -40, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(0, -42.5, 6.2, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
  }

  ctx.restore();

  if (questMarker) {
    drawNpcQuestMarker(ctx, anchorX, anchorY - 62 * zoom, questMarker, zoom, time);
  }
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
  const primarySpec = resolveEntitySprite(kind, facing, effectiveAction);
  const primaryImg = getAsset(primarySpec.key);
  const spec =
    !primaryImg && actingActive
      ? resolveEntitySprite(kind, facing, false)
      : primarySpec;
  const customImg = primaryImg ?? getAsset(spec.key);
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
  } else if (kind === "ash_stalker" || kind === "bile_crawler") {
    bobPx = Math.floor(Math.sin(time * 3.0) * 0.7 * zoom);
    shadowRx = 19 * zoom;
  } else if (kind === "ash_golem" || kind === "obsidian_sentinel") {
    bobPx = Math.floor(Math.sin(time * 2.1) * 0.6 * zoom);
    shadowRx = kind === "obsidian_sentinel" ? 24 * zoom : 23 * zoom;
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

    const activeTintColor = hitFlashAlpha > 0.02 ? hitFlashColor : null;
    const activeTintAlpha = hitFlashAlpha > 0.02 ? hitFlashAlpha : 0;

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
    case "ash_stalker":
      bg.addColorStop(0, "#3b3532");
      bg.addColorStop(1, "#121010");
      break;
    case "outlands_raider":
      bg.addColorStop(0, "#4c3824");
      bg.addColorStop(1, "#16110b");
      break;
    case "bile_crawler":
      bg.addColorStop(0, "#244022");
      bg.addColorStop(1, "#0d160c");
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
