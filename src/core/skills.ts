import { z } from "zod";
import type { Combatant } from "./combat";
import { parseDice } from "./dice";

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
]);

export const SkillDebuffSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  bonusDamageTaken: z.number().int().min(1),
  durationRounds: z.number().int().min(1),
});

export const SkillDefinitionSchema = z
  .object({
    id: NonBlankStringSchema,
    name: NonBlankStringSchema,
    slot: z.number().int().min(1).max(4),
    targetType: SkillTargetTypeSchema,
    damageType: NonBlankStringSchema.optional(),
    range: z.number().int().min(0),
    apCost: z.number().int().min(0),
    sbCost: z.number().int().min(0),
    cooldown: z.number().int().min(0),
    damage: NonBlankStringSchema.optional(),
    healAmount: z.number().int().min(0).optional(),
    aoeRadius: z.number().int().min(0).default(0),
    requiresLoS: z.boolean().default(true),
    debuff: SkillDebuffSchema.optional(),
    vfx: SkillVfxSchema.default("melee"),
    description: NonBlankStringSchema,
  })
  .superRefine((skill, ctx) => {
    if (skill.targetType === "ally") {
      if ((skill.healAmount ?? 0) < 1) {
        ctx.addIssue({
          code: "custom",
          path: ["healAmount"],
          message: "Ally heal skills must define healAmount >= 1",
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
export type SkillDefinition = z.infer<typeof SkillDefinitionSchema>;
export type SkillCatalog = Readonly<Record<string, SkillDefinition>>;

export interface ActiveDebuff {
  readonly id: string;
  readonly name: string;
  readonly bonusDamageTaken: number;
  readonly remainingRounds: number;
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
  skillCatalog: SkillCatalog
): readonly SkillDefinition[] {
  return Object.values(skillCatalog).sort((a, b) => a.slot - b.slot);
}

export function getConstructPrimarySkill(unit: Combatant): SkillDefinition {
  const isRanged = unit.attack.range > 1;
  const apCost = unit.attack.apCost ?? 5;
  return {
    id: `primary_${unit.id}`,
    name: isRanged ? "Ranged Spark" : "Primary Strike",
    slot: 1,
    targetType: "enemy",
    damageType: unit.attack.type,
    range: unit.attack.range,
    apCost,
    sbCost: 0,
    cooldown: 0,
    damage: unit.attack.damage,
    aoeRadius: 0,
    requiresLoS: !unit.attack.ignoresWalls,
    vfx: isRanged ? "ember_bolt" : "melee",
    description: `${unit.name}'s primary attack: ${unit.attack.damage} ${unit.attack.type} damage at range ${unit.attack.range}.`,
  };
}
