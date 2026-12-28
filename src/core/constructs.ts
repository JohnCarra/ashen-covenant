import { z } from "zod";
import {
  getFactionStandingValue,
  type FactionCatalog,
  type FactionState,
} from "./factions";
import { AttackStatusEffectSchema } from "./zoneSchema";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const CONSTRUCT_CATEGORIES = ["vanguard", "cinder", "aether"] as const;

export const ConstructCategorySchema = z.enum(CONSTRUCT_CATEGORIES);
export type ConstructCategory = z.infer<typeof ConstructCategorySchema>;

export const ConstructAttackSchema = z.object({
  type: NonBlankStringSchema,
  damage: NonBlankStringSchema,
  range: z.number().int().min(0),
  apCost: z.number().int().min(0).optional(),
  statusEffect: AttackStatusEffectSchema.optional(),
});

export const ConstructTemplateSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  category: ConstructCategorySchema.default("vanguard"),
  tier: z.number().int().min(1),
  unlockLevel: z.number().int().min(1).optional(),
  requiredFactionId: NonBlankStringSchema.optional(),
  requiredStanding: z.number().int().min(-100).max(100).optional(),
  bindingCost: z.number().int().min(0),
  maxHp: z.number().int().min(1),
  ap: z.number().int().min(0),
  armor: z.number().int().min(0).optional(),
  attack: ConstructAttackSchema,
  tags: z.array(NonBlankStringSchema),
  lore: z.string(),
});

export const ConstructTemplateListSchema = z.array(ConstructTemplateSchema);

export type ConstructAttack = z.infer<typeof ConstructAttackSchema>;
export type ConstructTemplate = z.infer<typeof ConstructTemplateSchema>;
export type ConstructCatalog = Readonly<Record<string, ConstructTemplate>>;

export interface ConstructUnlockContext {
  readonly level: number;
  readonly factions?: FactionState;
  readonly factionCatalog?: FactionCatalog;
}

export interface ConstructUnlockStatus {
  readonly unlocked: boolean;
  readonly levelLocked: boolean;
  readonly factionLocked: boolean;
  readonly requiredLevel: number;
  readonly requiredFactionId: string | null;
  readonly requiredFactionName: string | null;
  readonly requiredStanding: number | null;
  readonly currentStanding: number | null;
  readonly reason: string | null;
}

function formatFactionFallbackName(factionId: string): string {
  return factionId
    .split("_")
    .filter((part) => part.length > 0)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Pure unlock evaluator for construct blueprints.
 * Checks both character level (`unlockLevel`) and optional faction standing
 * (`requiredFactionId` + `requiredStanding`, rejecting hostile factions).
 */
export function evaluateConstructUnlock(
  template: ConstructTemplate,
  context: ConstructUnlockContext
): ConstructUnlockStatus {
  const requiredLevel = template.unlockLevel ?? 1;
  const levelLocked = context.level < requiredLevel;

  const requiredFactionId = template.requiredFactionId ?? null;
  const requiredStanding =
    requiredFactionId !== null ? (template.requiredStanding ?? 15) : null;
  const requiredFactionName =
    requiredFactionId !== null
      ? (context.factionCatalog?.[requiredFactionId]?.name ??
        formatFactionFallbackName(requiredFactionId))
      : null;

  let currentStanding: number | null = null;
  let factionLocked = false;
  let hostileToFaction = false;

  if (requiredFactionId !== null && requiredStanding !== null) {
    if (!context.factions) {
      factionLocked = true;
      currentStanding = 0;
    } else {
      const standingEntry = Object.hasOwn(
        context.factions.standings,
        requiredFactionId
      )
        ? context.factions.standings[requiredFactionId]
        : undefined;
      currentStanding = getFactionStandingValue(
        context.factions,
        requiredFactionId
      );
      hostileToFaction = standingEntry?.hostile === true;
      factionLocked = hostileToFaction || currentStanding < requiredStanding;
    }
  }

  let reason: string | null = null;
  if (factionLocked && requiredFactionName !== null && requiredStanding !== null) {
    reason = hostileToFaction
      ? `Blocked: ${requiredFactionName} is hostile.`
      : `Requires ${requiredFactionName} standing ${requiredStanding}+ (current: ${currentStanding ?? 0}).`;
  } else if (levelLocked) {
    reason = `${template.name} unlocks at Level ${requiredLevel}.`;
  }

  return {
    unlocked: !levelLocked && !factionLocked,
    levelLocked,
    factionLocked,
    requiredLevel,
    requiredFactionId,
    requiredFactionName,
    requiredStanding,
    currentStanding,
    reason,
  };
}

export function isConstructUnlocked(
  template: ConstructTemplate,
  context: ConstructUnlockContext
): boolean {
  return evaluateConstructUnlock(template, context).unlocked;
}

export function createConstructCatalog(rawTemplates: unknown): ConstructCatalog {
  const templates = ConstructTemplateListSchema.parse(rawTemplates);
  const catalog: Record<string, ConstructTemplate> = {};

  for (const template of templates) {
    if (Object.hasOwn(catalog, template.id)) {
      throw new Error(`Duplicate construct template id: "${template.id}"`);
    }
    catalog[template.id] = template;
  }

  return Object.freeze(catalog);
}
