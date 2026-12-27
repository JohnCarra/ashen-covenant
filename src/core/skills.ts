import { z } from "zod";
import {
  BASE_LEADERSHIP_SKILL,
  GUILE_LEADERSHIP_BONUS_PER_POINT,
  LEVEL_LEADERSHIP_STEP,
  getClassLeadershipBonus,
} from "./classes";
import type { Combatant } from "./combat";
import { parseDice } from "./dice";
import {
  hasLineOfSight,
  isInBounds,
  isWalkable,
  manhattanDistance,
} from "./grid";
import type { GameSessionState } from "./session";
import { TacticalStatusKindSchema, type TacticalStatusKind } from "./zoneSchema";

export const COMBAT_BREATH_REGEN = 8;

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const SkillTargetTypeSchema = z.enum(["enemy", "ally", "tile_aoe"]);
export const SkillVfxSchema = z.enum([
  "melee",
  "ember_bolt",
  "heal_shimmer",
  "arcane_pulse",
  "ward_shield",
  "blight_dart",
]);

export const SkillDebuffSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  bonusDamageTaken: z.number().int().min(0).default(0),
  durationRounds: z.number().int().min(1),
  statusKind: TacticalStatusKindSchema.optional(),
  damagePerTurn: z.number().int().min(0).optional(),
  armorReduction: z.number().int().min(0).optional(),
  chance: z.number().int().min(1).max(100).optional(),
});

export const SkillBuffSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  damageReduction: z.number().int().min(1),
  durationRounds: z.number().int().min(1),
});

export const SkillDefinitionSchema = z
  .object({
    id: NonBlankStringSchema,
    name: NonBlankStringSchema,
    slot: z.number().int().min(1).max(12),
    targetType: SkillTargetTypeSchema,
    damageType: NonBlankStringSchema.optional(),
    range: z.number().int().min(0),
    apCost: z.number().int().min(0),
    sbCost: z.number().int().min(0),
    cooldown: z.number().int().min(0),
    damage: NonBlankStringSchema.optional(),
    armorPenetration: z.number().int().min(0).default(0),
    dashToTarget: z.boolean().default(false),
    healAmount: z.number().int().min(0).optional(),
    aoeRadius: z.number().int().min(0).default(0),
    requiresLoS: z.boolean().default(true),
    debuff: SkillDebuffSchema.optional(),
    buff: SkillBuffSchema.optional(),
    cleanseStatuses: z.array(TacticalStatusKindSchema).optional(),
    vfx: SkillVfxSchema.default("melee"),
    description: NonBlankStringSchema,
  })
  .superRefine((skill, ctx) => {
    if (skill.targetType === "ally") {
      if ((skill.healAmount ?? 0) < 1 && !skill.buff) {
        ctx.addIssue({
          code: "custom",
          path: ["healAmount"],
          message:
            "Ally skills must define healAmount >= 1 or a buff definition",
        });
      }
      return;
    }

    if (!skill.damage) {
      ctx.addIssue({
        code: "custom",
        path: ["damage"],
        message: "Offensive skills must define a dice damage formula",
      });
      return;
    }

    const diceCheck = parseDice(skill.damage);
    if (!diceCheck.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["damage"],
        message: diceCheck.error.message,
      });
    }
  });

export const SkillListSchema = z.array(SkillDefinitionSchema);

export type SkillTargetType = z.infer<typeof SkillTargetTypeSchema>;
export type SkillVfx = z.infer<typeof SkillVfxSchema>;
export type SkillDebuffDefinition = z.infer<typeof SkillDebuffSchema>;
export type SkillBuffDefinition = z.infer<typeof SkillBuffSchema>;
export type SkillDefinition = z.infer<typeof SkillDefinitionSchema>;
export type SkillCatalog = Readonly<Record<string, SkillDefinition>>;

export interface ActiveDebuff {
  readonly id: string;
  readonly name: string;
  readonly bonusDamageTaken: number;
  readonly remainingRounds: number;
  readonly statusKind?: TacticalStatusKind;
  readonly damagePerTurn?: number;
  readonly armorReduction?: number;
}

export interface ActiveBuff {
  readonly id: string;
  readonly name: string;
  readonly damageReduction: number;
  readonly remainingRounds: number;
}

export function createTacticalStatusDebuff(spec: {
  readonly kind: TacticalStatusKind;
  readonly durationRounds?: number;
  readonly damagePerTurn?: number;
  readonly armorReduction?: number;
}): ActiveDebuff {
  const duration = Math.max(1, Math.floor(spec.durationRounds ?? (spec.kind === "stun" ? 1 : 2)));
  if (spec.kind === "acid") {
    return {
      id: "acid",
      name: "Acid",
      bonusDamageTaken: 0,
      remainingRounds: duration,
      statusKind: "acid",
      damagePerTurn: Math.max(1, Math.floor(spec.damagePerTurn ?? 4)),
      armorReduction: Math.max(0, Math.floor(spec.armorReduction ?? 2)),
    };
  }
  if (spec.kind === "stun") {
    return {
      id: "stun",
      name: "Stunned",
      bonusDamageTaken: 0,
      remainingRounds: duration,
      statusKind: "stun",
      damagePerTurn: 0,
      armorReduction: 0,
    };
  }
  return {
    id: "snare",
    name: "Snared",
    bonusDamageTaken: 0,
    remainingRounds: duration,
    statusKind: "snare",
    damagePerTurn: 0,
    armorReduction: 0,
  };
}

export function formatDebuffTooltip(debuff: ActiveDebuff): string {
  const turns = `${debuff.remainingRounds} turn${debuff.remainingRounds === 1 ? "" : "s"}`;
  if (debuff.statusKind === "acid") {
    const parts: string[] = [];
    if ((debuff.damagePerTurn ?? 0) > 0) {
      parts.push(`${debuff.damagePerTurn} damage/turn`);
    }
    if ((debuff.armorReduction ?? 0) > 0) {
      parts.push(`-${debuff.armorReduction} Armor`);
    }
    return `${debuff.name} (${parts.join(", ")}, ${turns})`;
  }
  if (debuff.statusKind === "stun") {
    return `${debuff.name} (skips turn, ${turns})`;
  }
  if (debuff.statusKind === "snare") {
    return `${debuff.name} (rooted, can still attack, ${turns})`;
  }
  if (debuff.bonusDamageTaken > 0) {
    return `${debuff.name} (+${debuff.bonusDamageTaken} dmg taken, ${turns})`;
  }
  return `${debuff.name} (${turns})`;
}

export function formatDiceAsRange(formula: string, flatBonus = 0): string {
  const parsed = parseDice(formula);
  if (!parsed.ok) {
    return "? Dmg";
  }
  const safeBonus = Number.isFinite(flatBonus) ? Math.trunc(flatBonus) : 0;
  const { count, sides, modifier } = parsed.spec;
  const min = Math.max(0, count > 0 ? count + modifier + safeBonus : modifier + safeBonus);
  const max = Math.max(
    0,
    count > 0 ? count * sides + modifier + safeBonus : modifier + safeBonus
  );
  if (min === max) {
    return `${min} Dmg`;
  }
  return `${min}\u2013${max} Dmg`;
}

export function formatRangeLabel(range: number): string {
  return range <= 1 ? "Melee" : `Range ${range}`;
}

export function getUnitSkillDamageBonus(
  unit: Combatant,
  skill: Pick<SkillDefinition, "targetType" | "damageType">
): number {
  if (skill.targetType === "ally") {
    return 0;
  }
  const isPhysical =
    skill.damageType === "physical" || skill.damageType === "melee";
  return (
    Math.max(0, unit.bonusDamage ?? 0) +
    (isPhysical ? 0 : Math.max(0, unit.bonusSpellDamage ?? 0))
  );
}

export function createSkillCatalog(rawSkills: unknown): SkillCatalog {
  const skills = SkillListSchema.parse(rawSkills);
  const catalog: Record<string, SkillDefinition> = {};
  const seenSlots = new Set<number>();

  for (const skill of skills) {
    if (Object.hasOwn(catalog, skill.id)) {
      throw new Error(`Duplicate skill id: "${skill.id}"`);
    }
    if (seenSlots.has(skill.slot)) {
      throw new Error(`Duplicate skill slot: ${skill.slot}`);
    }
    seenSlots.add(skill.slot);
    catalog[skill.id] = skill;
  }

  return Object.freeze(catalog);
}

export function getSortedPlayerSkills(
  skillCatalog: SkillCatalog,
  equippedSkillIds?: readonly string[]
): readonly SkillDefinition[] {
  if (equippedSkillIds && equippedSkillIds.length > 0) {
    const resolved: SkillDefinition[] = [];
    for (const id of equippedSkillIds) {
      if (Object.hasOwn(skillCatalog, id)) {
        resolved.push({ ...skillCatalog[id], slot: resolved.length + 1 });
      }
    }
    return resolved;
  }
  return Object.values(skillCatalog).sort((a, b) => a.slot - b.slot);
}

export function getConstructPrimarySkill(unit: Combatant): SkillDefinition {
  const isRanged = unit.attack.range > 1;
  const apCost = unit.attack.apCost ?? 5;
  const bonusDamage = Math.max(0, unit.bonusDamage ?? 0);
  const dmgLabel = formatDiceAsRange(unit.attack.damage, bonusDamage);
  const rangeLabel = formatRangeLabel(unit.attack.range);
  const statusSpec = unit.attack.statusEffect;
  const debuff = statusSpec
    ? {
        id: statusSpec.kind,
        name:
          statusSpec.kind === "acid"
            ? "Acid"
            : statusSpec.kind === "stun"
              ? "Stunned"
              : "Snared",
        bonusDamageTaken: 0,
        durationRounds: statusSpec.durationRounds,
        statusKind: statusSpec.kind,
        damagePerTurn: statusSpec.damagePerTurn,
        armorReduction: statusSpec.armorReduction,
        chance: statusSpec.chance,
      }
    : undefined;
  const statusNote = statusSpec
    ? statusSpec.kind === "acid"
      ? ` Inflicts Acid (${statusSpec.damagePerTurn} dmg/turn, -${statusSpec.armorReduction} Armor).`
      : statusSpec.kind === "stun"
        ? ` ${statusSpec.chance}% chance to Stun.`
        : ` ${statusSpec.chance}% chance to Snare.`
    : "";
  const vfx: SkillVfx =
    statusSpec?.kind === "acid" && isRanged
      ? "blight_dart"
      : isRanged
        ? "ember_bolt"
        : "melee";
  return {
    id: `primary_${unit.id}`,
    name:
      statusSpec?.kind === "acid" && isRanged
        ? "Caustic Bolt"
        : statusSpec?.kind === "stun"
          ? "Seismic Slam"
          : isRanged
            ? "Ranged Spark"
            : "Primary Strike",
    slot: 1,
    targetType: "enemy",
    damageType: unit.attack.type,
    range: unit.attack.range,
    apCost,
    sbCost: 0,
    cooldown: 0,
    damage: unit.attack.damage,
    armorPenetration: unit.attack.armorPenetration ?? 0,
    dashToTarget: false,
    aoeRadius: 0,
    requiresLoS: !unit.attack.ignoresWalls,
    debuff,
    vfx,
    description: `${unit.name}'s primary attack: ${dmgLabel} ${unit.attack.type} · ${rangeLabel}.${statusNote}`,
  };
}

export function getPlayerLeadership(session: GameSessionState): number {
  const stored = session.skills.leadership;
  const trainedRanks =
    typeof session.trainedSkillRanks.leadership === "number" &&
    Number.isFinite(session.trainedSkillRanks.leadership) &&
    session.trainedSkillRanks.leadership > 0
      ? Math.floor(session.trainedSkillRanks.leadership)
      : 0;
  const base =
    typeof stored === "number" && Number.isFinite(stored)
      ? Math.floor(stored)
      : BASE_LEADERSHIP_SKILL +
        getClassLeadershipBonus(session.playerClassId) +
        session.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT +
        trainedRanks;
  const levelBonus = Math.floor(
    Math.max(0, session.level - 1) / LEVEL_LEADERSHIP_STEP
  );
  return Math.max(0, base + levelBonus);
}

export interface SkillRangeTile {
  readonly x: number;
  readonly y: number;
  readonly inRange: true;
  readonly hasLineOfSight: boolean;
  readonly isValidTarget: boolean;
}

/**
 * Returns every in-bounds walkable tile within `skillId`'s range from `casterId`,
 * annotated with exact Line-of-Sight (matching cast validation) and target validity.
 */
export function getSkillRangeTiles(
  session: GameSessionState,
  casterId: string,
  skillId: string,
  skillCatalog?: SkillCatalog
): readonly SkillRangeTile[] {
  const caster = session.combat.units.find((u) => u.id === casterId);
  if (!caster || caster.hp <= 0) {
    return [];
  }

  let skill: SkillDefinition | undefined;
  if (!caster.isPlayer && skillId === `primary_${caster.id}`) {
    skill = getConstructPrimarySkill(caster);
  } else if (skillCatalog && Object.hasOwn(skillCatalog, skillId)) {
    skill = skillCatalog[skillId];
  }
  if (!skill) {
    return [];
  }

  const { grid } = session.combat;
  const livingByTile = new Map<string, Combatant[]>();
  for (let i = 0; i < session.combat.units.length; i++) {
    const unit = session.combat.units[i];
    if (unit.hp <= 0) continue;
    const key = `${unit.position.x},${unit.position.y}`;
    const list = livingByTile.get(key);
    if (list) {
      list.push(unit);
    } else {
      livingByTile.set(key, [unit]);
    }
  }

  const results: SkillRangeTile[] = [];
  const minX = Math.max(0, caster.position.x - skill.range);
  const maxX = Math.min(grid.width - 1, caster.position.x + skill.range);
  const minY = Math.max(0, caster.position.y - skill.range);
  const maxY = Math.min(grid.height - 1, caster.position.y + skill.range);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const pos = { x, y };
      if (!isInBounds(grid, pos) || !isWalkable(grid, pos)) {
        continue;
      }
      if (manhattanDistance(caster.position, pos) > skill.range) {
        continue;
      }

      const tileHasLoS =
        !skill.requiresLoS || hasLineOfSight(grid, caster.position, pos);
      let isValidTarget = false;
      if (tileHasLoS) {
        const occupants = livingByTile.get(`${x},${y}`);
        if (occupants) {
          isValidTarget =
            skill.targetType === "ally"
              ? occupants.some((u) => u.faction === caster.faction)
              : occupants.some((u) => u.faction !== caster.faction);
        }
      }

      results.push({
        x,
        y,
        inRange: true,
        hasLineOfSight: tileHasLoS,
        isValidTarget,
      });
    }
  }

  return results;
}
