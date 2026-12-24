import { z } from "zod";
import { getEffectiveMaxSoulBreath, restoreSoulBreath } from "./binding";
import type { AttributeAllocation, CharacterCreationConfig, ClassCatalog } from "./classes";
import type {
  AttackHitResult,
  CombatOutcome,
  CombatState,
  Combatant,
  Faction,
} from "./combat";
import type { FactionState } from "./factions";
import { hasLineOfSight, type Position } from "./grid";
import {
  ATTRIBUTE_POINTS_PER_LEVEL,
  getLevelForXp,
  type EquippedItems,
  type InventoryEntry,
} from "./items";
import type { ActiveBuff, ActiveDebuff, SkillCatalog, SkillDefinition, SkillVfx } from "./skills";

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
  attack: z.object({
    type: NonBlankStringSchema,
    damage: NonBlankStringSchema,
    range: z.number().int().min(0),
    apCost: z.number().int().min(0).default(5),
    ignoresWalls: z.boolean().optional(),
  }),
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
});

export const ZoneListSchema = z.array(ZoneDefinitionSchema);

export type ZoneTheme = z.infer<typeof ZoneThemeSchema>;
export type SurfaceType = z.infer<typeof SurfaceTypeSchema>;
export type PropType = z.infer<typeof PropTypeSchema>;
export type ZoneSurfacePatch = z.infer<typeof ZoneSurfacePatchSchema>;
export type ChestLootEntry = z.infer<typeof ChestLootEntrySchema>;
export type ZoneProp = z.infer<typeof ZonePropSchema>;
export type ZoneNpc = z.infer<typeof ZoneNpcSchema>;
export type ZoneEnemy = z.infer<typeof ZoneEnemySchema>;
export type ZoneDefinition = z.infer<typeof ZoneDefinitionSchema>;
export type ZoneCatalog = Readonly<Record<string, ZoneDefinition>>;

export type FacingDirection = "nw" | "ne" | "sw" | "se";
export type GameMode = "exploration" | "combat";
/** 0 = unexplored (black), 1 = explored (dimmed), 2 = visible (lit) */
export type VisibilityState = 0 | 1 | 2;

export interface ActiveDialogueState {
  readonly dialogueId: string;
  readonly npcId: string;
  readonly nodeId: string;
}

export interface ActivePedestalState {
  readonly propId: string;
  readonly flagId: string;
  readonly label: string;
}

export interface ZoneSnapshot {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly zoneTheme: ZoneTheme;
  readonly exitTile: Position;
  readonly zoneCleared: boolean;
  readonly zoneClearReason: "guards_defeated" | "exit_reached" | null;
  readonly grid: CombatState["grid"];
  readonly surfaces: readonly (readonly SurfaceType[])[];
  readonly props: readonly ZoneProp[];
  readonly fog: readonly (readonly VisibilityState[])[];
  readonly npcs: readonly ZoneNpc[];
  readonly enemies: readonly Combatant[];
  readonly facingByUnitId: Readonly<Record<string, FacingDirection>>;
  readonly playerReturnPos: Position;
}

export interface GameSessionState {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly zoneTheme: ZoneTheme;
  readonly day: number;
  readonly zoneStatesById: Readonly<Record<string, ZoneSnapshot>>;
  readonly mode: GameMode;
  readonly exitTile: Position;
  readonly zoneCleared: boolean;
  readonly zoneClearReason: "guards_defeated" | "exit_reached" | null;
  readonly combat: CombatState;
  readonly factions: FactionState;
  readonly surfaces: readonly (readonly SurfaceType[])[];
  readonly props: readonly ZoneProp[];
  readonly fog: readonly (readonly VisibilityState[])[];
  readonly facingByUnitId: Readonly<Record<string, FacingDirection>>;
  readonly npcs: readonly ZoneNpc[];
  readonly playerClassId: string;
  readonly playerClassName: string;
  readonly combatBreathRegen: number;
  readonly attributes: AttributeAllocation;
  readonly level: number;
  readonly xp: number;
  readonly gold: number;
  readonly completedQuestIds: readonly string[];
  readonly unspentAttributePoints: number;
  readonly clearedBonusZones: readonly string[];
  readonly inventory: readonly InventoryEntry[];
  readonly equippedItemIds: EquippedItems;
  readonly equippedSkillIds: readonly string[];
  readonly skills: Readonly<Record<string, number>>;
  readonly selectedUnitId: string | null;
  readonly activeDialogue: ActiveDialogueState | null;
  readonly activePedestal: ActivePedestalState | null;
  readonly cooldownsByUnitId: Readonly<
    Record<string, Readonly<Record<string, number>>>
  >;
  readonly debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>;
  readonly buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>;
  readonly log: readonly string[];
}

export interface CreateGameSessionOptions {
  readonly seed?: number;
  readonly maxSoulBreath?: number;
  readonly creation?: CharacterCreationConfig;
  readonly classCatalog?: ClassCatalog;
  readonly skillCatalog?: SkillCatalog;
}

export interface CanUseSkillResult {
  readonly ok: boolean;
  readonly skill?: SkillDefinition;
  readonly cooldownRemaining: number;
  readonly errorCode?: string;
  readonly reason?: string;
}

export interface ValidSkillTargets {
  readonly unitIds: readonly string[];
  readonly tiles: readonly Position[];
}

export type SkillTarget =
  | { readonly unitId: string }
  | { readonly position: Position };

export interface SkillHealResult {
  readonly targetId: string;
  readonly amount: number;
  readonly targetHpAfter: number;
}

export interface SkillEffectSummary {
  readonly vfx: SkillVfx;
  readonly casterPosition: Position;
  readonly targetPosition: Position;
  readonly hits: readonly AttackHitResult[];
  readonly heal: SkillHealResult | null;
  readonly debuffAppliedToIds: readonly string[];
  readonly buffAppliedToIds: readonly string[];
  readonly outcome: CombatOutcome;
}

export type CombatVisualActionKind =
  | "melee"
  | "ranged"
  | "spell"
  | "summon"
  | "status";

export type CombatVisualVfxKey = SkillVfx | "summon";

export interface CombatVisualTarget {
  readonly targetId: string;
  readonly targetName: string;
  readonly targetPosition: Position;
  readonly targetFaction: Faction;
  readonly hit: boolean;
  readonly critical: boolean;
  readonly damage: number;
  readonly heal: number;
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly killed: boolean;
  readonly appliedStatuses: readonly string[];
}

export interface CombatVisualSummonInfo {
  readonly unitId: string;
  readonly name: string;
  readonly templateId: string;
  readonly position: Position;
}

export interface CombatVisualEvent {
  readonly kind: CombatVisualActionKind;
  readonly actorId: string;
  readonly actorName: string;
  readonly actorFaction: Faction;
  readonly actorIsPlayer?: boolean;
  readonly actorPosition: Position;
  readonly targetPosition: Position;
  readonly skillKey: string;
  readonly vfx: CombatVisualVfxKey;
  readonly aoeRadius: number;
  readonly targets: readonly CombatVisualTarget[];
  readonly summonedActor?: CombatVisualSummonInfo;
  readonly movedPath?: readonly Position[];
}

export interface ReachableTile {
  readonly x: number;
  readonly y: number;
  readonly apCost: number;
}

export type SessionResult<
  T extends object = { readonly session: GameSessionState },
> =
  | ({ readonly ok: true } & T)
  | {
      readonly ok: false;
      readonly error: { readonly code: string; readonly message: string };
    };

export const VISION_RADIUS = 7;
export const PEDESTAL_DEFAULT_FLAG = "foundry_pedestal_drained";
export const PEDESTAL_SOUL_BREATH_BONUS = 40;
export const PEDESTAL_CORRUPTION_GAIN = 25;
export const PEDESTAL_VIGIL_REP_PENALTY = -15;
export const MAX_LOG_ENTRIES = 40;

export function fail(
  code: string,
  message: string
): {
  readonly ok: false;
  readonly error: { readonly code: string; readonly message: string };
} {
  return { ok: false, error: { code, message } };
}

export function appendLog(
  log: readonly string[],
  ...entries: readonly string[]
): readonly string[] {
  const combined = [...log, ...entries];
  return combined.length > MAX_LOG_ENTRIES
    ? combined.slice(combined.length - MAX_LOG_ENTRIES)
    : combined;
}

export function formatExitReachedLog(zoneName: string): string {
  return `Reached the ${zoneName} Exit Gate! Zone cleared — save your run or keep exploring.`;
}

export function formatGuardsDefeatedLog(zoneName: string): string {
  return `${zoneName} guards defeated! Reach the Exit Gate or save your progress.`;
}

export function formatPlayerDefeatedLog(
  playerClassName: string,
  zoneName: string
): string {
  return `Your ${playerClassName} fell in ${zoneName}. Load a save or start a New Game.`;
}

export function buildSurfaceGrid(zone: ZoneDefinition): SurfaceType[][] {
  const defaultSurface: SurfaceType =
    zone.theme === "foundry_interior" ? "cobblestone" : "flagstone";
  const grid: SurfaceType[][] = Array.from({ length: zone.height }, () =>
    Array.from<SurfaceType>({ length: zone.width }).fill(defaultSurface)
  );
  for (const patch of zone.surfaces) {
    if (patch.x < zone.width && patch.y < zone.height) {
      grid[patch.y][patch.x] = patch.surface;
    }
  }
  return grid;
}

export function createEmptyFog(
  width: number,
  height: number
): VisibilityState[][] {
  return Array.from({ length: height }, () =>
    Array.from<VisibilityState>({ length: width }).fill(0)
  );
}

export function restoreBreathToEffectiveMax(combat: CombatState): CombatState {
  const effectiveMax = getEffectiveMaxSoulBreath(combat.bindingState);
  const missing = Math.max(
    0,
    effectiveMax - combat.bindingState.currentSoulBreath
  );
  if (missing === 0) {
    return combat;
  }
  const restored = restoreSoulBreath(combat.bindingState, missing);
  return restored.ok ? { ...combat, bindingState: restored.state } : combat;
}

function getTotalBonusDamageTaken(
  debuffs: readonly ActiveDebuff[] | undefined
): number {
  if (!debuffs || debuffs.length === 0) {
    return 0;
  }
  let total = 0;
  for (const debuff of debuffs) {
    total += Math.max(0, debuff.bonusDamageTaken);
  }
  return total;
}

function getTotalDamageReduction(
  buffs: readonly ActiveBuff[] | undefined
): number {
  if (!buffs || buffs.length === 0) {
    return 0;
  }
  let total = 0;
  for (const buff of buffs) {
    total += Math.max(0, buff.damageReduction);
  }
  return total;
}

export function syncUnitsWithStatuses(
  units: readonly Combatant[],
  debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>,
  buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>
): readonly Combatant[] {
  return units.map((unit) => {
    const bonusTaken = getTotalBonusDamageTaken(debuffsByUnitId[unit.id]);
    const bonusArmor = getTotalDamageReduction(buffsByUnitId[unit.id]);
    if (
      (unit.bonusDamageTaken ?? 0) === bonusTaken &&
      (unit.bonusArmor ?? 0) === bonusArmor
    ) {
      return unit;
    }
    return { ...unit, bonusDamageTaken: bonusTaken, bonusArmor };
  });
}

export function recomputeFogOfWar(
  session: GameSessionState,
  radius = VISION_RADIUS
): GameSessionState {
  const { grid } = session.combat;
  const nextFog: VisibilityState[][] = Array.from(
    { length: grid.height },
    (_, y) =>
      Array.from({ length: grid.width }, (_, x): VisibilityState =>
        session.fog[y]?.[x] ? 1 : 0
      )
  );

  const observers = session.combat.units.filter(
    (unit) => unit.faction === "player" && unit.hp > 0
  );
  const rSq = radius * radius;

  for (const observer of observers) {
    const minX = Math.max(0, observer.position.x - radius);
    const maxX = Math.min(grid.width - 1, observer.position.x + radius);
    const minY = Math.max(0, observer.position.y - radius);
    const maxY = Math.min(grid.height - 1, observer.position.y + radius);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - observer.position.x;
        const dy = y - observer.position.y;
        if (dx * dx + dy * dy > rSq) {
          continue;
        }
        if (nextFog[y][x] === 2) {
          continue;
        }
        if (hasLineOfSight(grid, observer.position, { x, y })) {
          nextFog[y][x] = 2;
        }
      }
    }
  }

  return {
    ...session,
    fog: nextFog,
  };
}

export function getChestFlagId(
  prop: Pick<ZoneProp, "id" | "flagId">
): string {
  return prop.flagId ?? `chest_opened_${prop.id}`;
}

export function countLivingHostiles(units: readonly Combatant[]): number {
  let count = 0;
  for (const unit of units) {
    if (unit.faction === "enemy" && unit.hp > 0) {
      count++;
    }
  }
  return count;
}

export function applyLevelUp(
  session: GameSessionState,
  xp: number,
  combat: CombatState
): {
  readonly level: number;
  readonly unspentAttributePoints: number;
  readonly combat: CombatState;
  readonly logEntries: readonly string[];
} {
  const nextLevel = getLevelForXp(xp);
  if (nextLevel <= session.level) {
    return {
      level: session.level,
      unspentAttributePoints: session.unspentAttributePoints,
      combat,
      logEntries: [],
    };
  }

  const gainedLevels = nextLevel - session.level;
  const gainedPoints = gainedLevels * ATTRIBUTE_POINTS_PER_LEVEL;
  const restoredCombat = restoreBreathToEffectiveMax({
    ...combat,
    units: combat.units.map((u) => (u.isPlayer ? { ...u, hp: u.maxHp } : u)),
  });
  const logEntries = [
    `LEVEL UP! Reached Level ${nextLevel} (+${gainedPoints} Attribute Points, HP & Breath restored).`,
  ];
  if (session.level < 2 && nextLevel >= 2) {
    logEntries.push("New construct unlocked: Ash Golem!");
  }
  return {
    level: nextLevel,
    unspentAttributePoints: session.unspentAttributePoints + gainedPoints,
    combat: restoredCombat,
    logEntries,
  };
}
