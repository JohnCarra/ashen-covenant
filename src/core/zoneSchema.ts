/**
 * Zod schemas for zone definitions (data/zones/<zoneId>.json).
 *
 * Dependency-free apart from `zod` (no relative imports, erasable TypeScript only) so it can be
 * loaded by the Vite/Vitest pipeline AND natively by Node tooling such as scripts/import-tiled.mjs.
 * Re-exported from sessionShared.ts / index.ts for backward compatibility.
 */
import { z } from "zod";

export const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const PositionSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
});

export const ZoneThemeSchema = z.enum(["foundry_interior", "historic_daylight"]);

export const SurfaceTypeSchema = z.enum([
  "cobblestone",
  "flagstone",
  "ash",
  "water",
]);

export const PropTypeSchema = z.enum([
  "brazier",
  "pillar",
  "vial_pedestal",
  "doorway",
  "chest",
]);

export const ChestLootEntrySchema = z.object({
  itemId: NonBlankStringSchema,
  quantity: z.number().int().min(1).default(1),
});

export const ZoneSurfacePatchSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  surface: SurfaceTypeSchema,
});

export const ZonePropSchema = z.object({
  id: NonBlankStringSchema,
  type: PropTypeSchema,
  position: PositionSchema,
  flagId: NonBlankStringSchema.optional(),
  label: NonBlankStringSchema.optional(),
  gold: z.number().int().min(0).optional(),
  loot: z.array(ChestLootEntrySchema).optional(),
});

export const ZoneNpcSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  title: NonBlankStringSchema,
  position: PositionSchema,
  dialogueId: NonBlankStringSchema,
});

export const TacticalStatusKindSchema = z.enum(["acid", "stun", "snare"]);

export const AttackStatusEffectSchema = z.object({
  kind: TacticalStatusKindSchema,
  durationRounds: z.number().int().min(1).default(2),
  damagePerTurn: z.number().int().min(0).default(0),
  armorReduction: z.number().int().min(0).default(0),
  chance: z.number().int().min(1).max(100).default(100),
});

export const ZoneEnemySchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  position: PositionSchema,
  hp: z.number().int().min(1),
  maxHp: z.number().int().min(1),
  maxAp: z.number().int().min(1),
  initiative: z.number().int().min(0).default(5),
  armor: z.number().int().min(0).default(0),
  accuracy: z.number().int().default(0),
  evasion: z.number().int().default(0),
  critChance: z.number().int().min(0).max(100).default(10),
  critMultiplier: z.number().finite().min(1).default(1.5),
  aggroRadius: z.number().int().min(1).optional(),
  patrolRoute: z.array(PositionSchema).min(1).optional(),
  attack: z.object({
    type: NonBlankStringSchema,
    damage: NonBlankStringSchema,
    range: z.number().int().min(0),
    apCost: z.number().int().min(0).default(5),
    ignoresWalls: z.boolean().optional(),
    statusEffect: AttackStatusEffectSchema.optional(),
  }),
});

export const TrapEffectSchema = z.enum(["burn", "poison", "snare", "blast"]);

export const ZoneDoorSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  locked: z.boolean().default(false),
  lockDifficulty: z.number().int().min(0).default(0),
  linkedLeverId: NonBlankStringSchema.optional(),
  keyItemId: NonBlankStringSchema.optional(),
  isOpen: z.boolean().default(false),
});

export const ZoneLeverSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  targetDoorId: NonBlankStringSchema,
  pulled: z.boolean().default(false),
});

export const ZoneTrapSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  armed: z.boolean().default(true),
  detected: z.boolean().default(false),
  disarmDifficulty: z.number().int().min(0).default(1),
  detectDifficulty: z.number().int().min(0).default(1),
  damage: z.number().int().min(0).default(10),
  effect: TrapEffectSchema.optional(),
});

export const ZoneForgeSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  x: z.number().int().min(0),
  y: z.number().int().min(0),
});

export const ZoneDefinitionSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  description: z.string(),
  theme: ZoneThemeSchema.default("foundry_interior"),
  width: z.number().int().min(3),
  height: z.number().int().min(3),
  walls: z.array(PositionSchema).default([]),
  surfaces: z.array(ZoneSurfacePatchSchema).default([]),
  props: z.array(ZonePropSchema).default([]),
  playerStart: PositionSchema,
  exitTile: PositionSchema,
  npcs: z.array(ZoneNpcSchema).default([]),
  enemies: z.array(ZoneEnemySchema).default([]),
  doors: z.array(ZoneDoorSchema).default([]),
  levers: z.array(ZoneLeverSchema).default([]),
  traps: z.array(ZoneTrapSchema).default([]),
  forges: z.array(ZoneForgeSchema).default([]),
});

export const ZoneListSchema = z.array(ZoneDefinitionSchema);

export type TacticalStatusKind = z.infer<typeof TacticalStatusKindSchema>;
export type AttackStatusEffect = z.infer<typeof AttackStatusEffectSchema>;
export type ZoneTheme = z.infer<typeof ZoneThemeSchema>;
export type SurfaceType = z.infer<typeof SurfaceTypeSchema>;
export type PropType = z.infer<typeof PropTypeSchema>;
export type TrapEffect = z.infer<typeof TrapEffectSchema>;
export type ZoneSurfacePatch = z.infer<typeof ZoneSurfacePatchSchema>;
export type ChestLootEntry = z.infer<typeof ChestLootEntrySchema>;
export type ZoneProp = z.infer<typeof ZonePropSchema>;
export type ZoneNpc = z.infer<typeof ZoneNpcSchema>;
export type ZoneEnemy = z.infer<typeof ZoneEnemySchema>;
export type ZoneDoor = z.infer<typeof ZoneDoorSchema>;
export type ZoneLever = z.infer<typeof ZoneLeverSchema>;
export type ZoneTrap = z.infer<typeof ZoneTrapSchema>;
export type ZoneForge = z.infer<typeof ZoneForgeSchema>;
export type ZoneDefinition = z.infer<typeof ZoneDefinitionSchema>;
export type ZoneCatalog = Readonly<Record<string, ZoneDefinition>>;
