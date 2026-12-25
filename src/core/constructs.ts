import { z } from "zod";
import { AttackStatusEffectSchema } from "./zoneSchema";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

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
  tier: z.number().int().min(1),
  unlockLevel: z.number().int().min(1).optional(),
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
