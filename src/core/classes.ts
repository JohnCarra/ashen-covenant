import { z } from "zod";
import { parseDice } from "./dice";
import type { SkillCatalog } from "./skills";

export const STARTING_ATTRIBUTE_POINTS = 3;
export const STARTING_SKILL_COUNT = 4;
export const VITALITY_HP_PER_POINT = 15;
export const SOUL_BREATH_PER_POINT = 20;
export const POWER_DAMAGE_PER_POINT = 2;
export const GUILE_CHECK_BONUS_PER_POINT = 2;
export const GUILE_MECHANICS_BONUS_PER_POINT = 1;
export const GUILE_LEADERSHIP_BONUS_PER_POINT = 1;
export const BASE_PERSUASION_SKILL = 4;
export const BASE_LORE_SKILL = 3;
export const BASE_MECHANICS_SKILL = 1;
export const BASE_LEADERSHIP_SKILL = 1;
export const LEVEL_LEADERSHIP_STEP = 2;
export const MAX_CHARACTER_NAME_LENGTH = 28;

export function getClassMechanicsBonus(classId: string): number {
  if (classId === "artificer" || classId === "ash_hexer") {
    return 1;
  }
  return 0;
}

export function getClassLeadershipBonus(classId: string): number {
  if (classId === "iron_warden" || classId === "ash_hexer") {
    return 1;
  }
  return 0;
}

export const DEFAULT_EQUIPPED_SKILL_IDS: readonly string[] = Object.freeze([
  "melee_strike",
  "cinder_bolt",
  "mend_construct",
  "shatter_hex",
]);

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const AttributeAllocationSchema = z
  .object({
    vitality: z.number().int().min(0),
    soulBreath: z.number().int().min(0),
    power: z.number().int().min(0),
    guile: z.number().int().min(0),
  })
  .superRefine((alloc, ctx) => {
    const spent =
      alloc.vitality + alloc.soulBreath + alloc.power + alloc.guile;
    if (spent > STARTING_ATTRIBUTE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Cannot spend more than ${STARTING_ATTRIBUTE_POINTS} starting attribute points (spent ${spent})`,
      });
    }
  });

export const PlayableClassDefinitionSchema = z
  .object({
    id: NonBlankStringSchema,
    name: NonBlankStringSchema,
    archetype: NonBlankStringSchema,
    maxHp: z.number().int().min(1),
    maxSoulBreath: z.number().int().min(0),
    maxAp: z.number().int().min(1),
    combatBreathRegen: z.number().int().min(0),
    armor: z.number().int().min(0).default(0),
    bonusSpellDamage: z.number().int().min(0).default(0),
    persuasionBonus: z.number().int().min(0).default(0),
    loreBonus: z.number().int().min(0).default(0),
    mechanicsBonus: z.number().int().min(0).default(0),
    leadershipBonus: z.number().int().min(0).default(0),
    meleeDamage: NonBlankStringSchema,
    meleeApCost: z.number().int().min(1).default(4),
    meleeArmorPenetration: z.number().int().min(0).default(0),
    combatStride: z.number().int().min(0).default(0),
    defaultSkills: z.array(NonBlankStringSchema).length(STARTING_SKILL_COUNT),
    tagline: NonBlankStringSchema,
  })
  .superRefine((cls, ctx) => {
    const diceCheck = parseDice(cls.meleeDamage);
    if (!diceCheck.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["meleeDamage"],
        message: diceCheck.error.message,
      });
    }
    const uniqueSkills = new Set(cls.defaultSkills);
    if (uniqueSkills.size !== cls.defaultSkills.length) {
      ctx.addIssue({
        code: "custom",
        path: ["defaultSkills"],
        message: `Class "${cls.id}" defaultSkills must not contain duplicates`,
      });
    }
  });

export const PlayableClassListSchema = z.array(PlayableClassDefinitionSchema);

export type AttributeAllocation = z.infer<typeof AttributeAllocationSchema>;
export type AttributeKey = keyof AttributeAllocation;
export type PlayableClassDefinition = z.infer<
  typeof PlayableClassDefinitionSchema
>;
export type ClassCatalog = Readonly<Record<string, PlayableClassDefinition>>;

export interface CharacterCreationConfig {
  readonly classId: string;
  readonly name?: string;
  readonly attributes?: AttributeAllocation;
  readonly skillIds?: readonly string[];
}

export interface ComputedCharacterStats {
  readonly maxHp: number;
  readonly maxSoulBreath: number;
  readonly maxAp: number;
  readonly combatBreathRegen: number;
  readonly armor: number;
  readonly meleeApCost: number;
  readonly meleeArmorPenetration: number;
  readonly combatStride: number;
  readonly bonusMeleeDamage: number;
  readonly bonusSpellDamage: number;
  readonly persuasion: number;
  readonly lore: number;
  readonly mechanics: number;
  readonly leadership: number;
  readonly pointsSpent: number;
  readonly pointsRemaining: number;
}

export const EMPTY_ATTRIBUTE_ALLOCATION: AttributeAllocation = Object.freeze({
  vitality: 0,
  soulBreath: 0,
  power: 0,
  guile: 0,
});

export function createClassCatalog(
  rawClasses: unknown,
  skillCatalog?: SkillCatalog
): ClassCatalog {
  const classes = PlayableClassListSchema.parse(rawClasses);
  const catalog: Record<string, PlayableClassDefinition> = {};

  for (const cls of classes) {
    if (Object.hasOwn(catalog, cls.id)) {
      throw new Error(`Duplicate class id: "${cls.id}"`);
    }
    if (skillCatalog) {
      for (const skillId of cls.defaultSkills) {
        if (!Object.hasOwn(skillCatalog, skillId)) {
          throw new Error(
            `Class "${cls.id}" references unknown default skill "${skillId}"`
          );
        }
      }
    }
    catalog[cls.id] = cls;
  }

  return Object.freeze(catalog);
}

export function getSortedPlayableClasses(
  classCatalog: ClassCatalog
): readonly PlayableClassDefinition[] {
  return Object.values(classCatalog);
}

export function getAttributePointsSpent(
  attributes: AttributeAllocation
): number {
  return (
    attributes.vitality +
    attributes.soulBreath +
    attributes.power +
    attributes.guile
  );
}

export function computeCharacterStats(
  classDef: PlayableClassDefinition,
  attributes: AttributeAllocation = EMPTY_ATTRIBUTE_ALLOCATION
): ComputedCharacterStats {
  const valid = AttributeAllocationSchema.parse(attributes);
  const pointsSpent = getAttributePointsSpent(valid);

  return {
    maxHp: classDef.maxHp + valid.vitality * VITALITY_HP_PER_POINT,
    maxSoulBreath:
      classDef.maxSoulBreath + valid.soulBreath * SOUL_BREATH_PER_POINT,
    maxAp: classDef.maxAp,
    combatBreathRegen: classDef.combatBreathRegen,
    armor: classDef.armor,
    meleeApCost: classDef.meleeApCost,
    meleeArmorPenetration: classDef.meleeArmorPenetration,
    combatStride: classDef.combatStride,
    bonusMeleeDamage: valid.power * POWER_DAMAGE_PER_POINT,
    bonusSpellDamage:
      classDef.bonusSpellDamage + valid.power * POWER_DAMAGE_PER_POINT,
    persuasion:
      BASE_PERSUASION_SKILL +
      classDef.persuasionBonus +
      valid.guile * GUILE_CHECK_BONUS_PER_POINT,
    lore:
      BASE_LORE_SKILL +
      classDef.loreBonus +
      valid.guile * GUILE_CHECK_BONUS_PER_POINT,
    mechanics:
      BASE_MECHANICS_SKILL +
      classDef.mechanicsBonus +
      valid.guile * GUILE_MECHANICS_BONUS_PER_POINT,
    leadership:
      BASE_LEADERSHIP_SKILL +
      classDef.leadershipBonus +
      valid.guile * GUILE_LEADERSHIP_BONUS_PER_POINT,
    pointsSpent,
    pointsRemaining: STARTING_ATTRIBUTE_POINTS - pointsSpent,
  };
}

export function sanitizeCharacterName(
  rawName: string | undefined,
  fallbackName: string
): string {
  const trimmed = (rawName ?? "").trim();
  if (!trimmed) {
    return fallbackName;
  }
  return trimmed.slice(0, MAX_CHARACTER_NAME_LENGTH);
}
