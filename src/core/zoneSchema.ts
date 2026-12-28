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

export const ZoneLightingSchema = z.enum([
  "dungeon",
  "daylight",
  "twilight",
  "overcast",
]);

export const SurfaceTypeSchema = z.enum([
  "cobblestone",
  "flagstone",
  "ash",
  "water",
  "grass",
  "dirt_road",
]);

export const PropTypeSchema = z.enum([
  "brazier",
  "pillar",
  "vial_pedestal",
  "doorway",
  "chest",
  "ruined_wall",
  "timber_wall",
  "ash_tree",
  "boulder",
  "market_stall",
  "bonfire",
  "supply_crates",
  "town_gate",
  "faction_banner_order",
  "faction_banner_frontier",
  "faction_banner_rebel",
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
  loreNote: NonBlankStringSchema.optional(),
  gold: z.number().int().min(0).optional(),
  loot: z.array(ChestLootEntrySchema).optional(),
  isOwned: z.boolean().optional(),
  ownerFaction: NonBlankStringSchema.optional(),
});

export const TrainerSkillOfferSchema = z.object({
  skillId: NonBlankStringSchema,
  label: NonBlankStringSchema,
  description: z.string(),
  costPerRank: z.number().int().min(0),
  maxRank: z.number().int().min(1),
  requiredFactionId: NonBlankStringSchema.optional(),
  minStanding: z.number().int().min(-100).max(100).optional(),
  requiresAllegiance: NonBlankStringSchema.optional(),
});

export const NpcTrainerConfigSchema = z.object({
  factionId: NonBlankStringSchema.optional(),
  skills: z.array(TrainerSkillOfferSchema).min(1),
});

export const NpcRoleSchema = z.enum([
  "blacksmith",
  "merchant",
  "trainer",
  "guard",
  "envoy",
  "townsfolk",
  "elder",
]);

export const NpcTownRoutineSchema = z.object({
  waypoints: z.array(PositionSchema).min(1),
  pauseTurns: z.number().int().min(0).default(1),
});

export const ZoneNpcSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  title: NonBlankStringSchema,
  position: PositionSchema,
  dialogueId: NonBlankStringSchema,
  factionId: NonBlankStringSchema.optional(),
  role: NpcRoleSchema.optional(),
  spriteId: NonBlankStringSchema.optional(),
  townRoutine: NpcTownRoutineSchema.optional(),
  wanderRadius: z.number().int().min(0).optional(),
  barks: z.array(NonBlankStringSchema).optional(),
  trainer: NpcTrainerConfigSchema.optional(),
});

export const ZoneExitSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  targetZoneId: NonBlankStringSchema,
  targetSpawnId: NonBlankStringSchema.optional(),
  requiresFlag: NonBlankStringSchema.optional(),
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
  isTown: z.boolean().optional(),
  lighting: ZoneLightingSchema.optional(),
  controllingFactionId: NonBlankStringSchema.optional(),
  width: z.number().int().min(3),
  height: z.number().int().min(3),
  walls: z.array(PositionSchema).default([]),
  interiorTiles: z.array(PositionSchema).optional(),
  surfaces: z.array(ZoneSurfacePatchSchema).default([]),
  props: z.array(ZonePropSchema).default([]),
  playerStart: PositionSchema,
  exitTile: PositionSchema,
  spawns: z.record(NonBlankStringSchema, PositionSchema).optional(),
  exits: z.array(ZoneExitSchema).optional(),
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
export type ZoneLighting = z.infer<typeof ZoneLightingSchema>;
export type SurfaceType = z.infer<typeof SurfaceTypeSchema>;
export type PropType = z.infer<typeof PropTypeSchema>;
export type TrapEffect = z.infer<typeof TrapEffectSchema>;
export type ZoneSurfacePatch = z.infer<typeof ZoneSurfacePatchSchema>;
export type ChestLootEntry = z.infer<typeof ChestLootEntrySchema>;
export type ZoneProp = z.infer<typeof ZonePropSchema>;
export type TrainerSkillOffer = z.infer<typeof TrainerSkillOfferSchema>;
export type NpcTrainerConfig = z.infer<typeof NpcTrainerConfigSchema>;
export type NpcRole = z.infer<typeof NpcRoleSchema>;
export type NpcTownRoutine = z.infer<typeof NpcTownRoutineSchema>;
export type ZoneNpc = z.infer<typeof ZoneNpcSchema>;
export type ZoneExit = z.infer<typeof ZoneExitSchema>;
export type ZoneEnemy = z.infer<typeof ZoneEnemySchema>;
export type ZoneDoor = z.infer<typeof ZoneDoorSchema>;
export type ZoneLever = z.infer<typeof ZoneLeverSchema>;
export type ZoneTrap = z.infer<typeof ZoneTrapSchema>;
export type ZoneForge = z.infer<typeof ZoneForgeSchema>;
export type ZoneDefinition = z.infer<typeof ZoneDefinitionSchema>;
export type ZoneCatalog = Readonly<Record<string, ZoneDefinition>>;
