import { z } from "zod";
import {
  bindConstruct,
  createBindingState,
  getEffectiveMaxSoulBreath,
  restoreSoulBreath,
  setMaxSoulBreath,
  spendSoulBreath,
  unbindConstruct,
} from "./binding";
import {
  attackArea,
  attackUnit,
  createCombatState,
  createCombatantFromConstruct,
  endTurn,
  getCombatOutcome,
  moveUnit,
  type AttackHitResult,
  type CombatOutcome,
  type CombatState,
  type Combatant,
} from "./combat";
import type { ConstructCatalog } from "./constructs";
import {
  selectDialogueChoice,
  type DialogueCatalog,
  type SkillCheckOutcome,
} from "./dialogue";
import {
  changeCorruption,
  changeReputation,
  createFactionState,
  setWorldFlag,
  type FactionCatalog,
  type FactionState,
  type ReputationShift,
} from "./factions";
import {
  createGridMap,
  findShortestPath,
  hasLineOfSight,
  isInBounds,
  isWalkable,
  manhattanDistance,
  positionsEqual,
  type Position,
} from "./grid";
import {
  BASE_LORE_SKILL,
  BASE_PERSUASION_SKILL,
  DEFAULT_EQUIPPED_SKILL_IDS,
  EMPTY_ATTRIBUTE_ALLOCATION,
  GUILE_CHECK_BONUS_PER_POINT,
  POWER_DAMAGE_PER_POINT,
  SOUL_BREATH_PER_POINT,
  STARTING_SKILL_COUNT,
  VITALITY_HP_PER_POINT,
  computeCharacterStats,
  sanitizeCharacterName,
  type AttributeAllocation,
  type AttributeKey,
  type CharacterCreationConfig,
  type ClassCatalog,
} from "./classes";
import {
  ATTRIBUTE_POINTS_PER_LEVEL,
  EMPTY_EQUIPPED_ITEMS,
  EQUIPMENT_SLOTS,
  MERCHANT_GEAR_IDS,
  MERCHANT_POTION_IDS,
  STARTER_INVENTORY,
  STARTING_GOLD,
  ZONE_CLEAR_XP_BONUS,
  addItemToInventory,
  formatItemBonusSummary,
  getEnemyGoldReward,
  getEnemyXpReward,
  getItemQuantity,
  getItemSellValue,
  getLevelForXp,
  removeItemFromInventory,
  rollEnemyDrop,
  type EquipmentItem,
  type EquipmentSlot,
  type EquippedItems,
  type InventoryEntry,
  type ItemCatalog,
  type ItemDefinition,
} from "./items";
import {
  formatQuestRewards,
  type QuestCatalog,
  type QuestDefinition,
  type QuestObjective,
  type QuestProgressView,
} from "./quests";
import {
  COMBAT_BREATH_REGEN,
  getConstructPrimarySkill,
  getSortedPlayerSkills,
  type ActiveBuff,
  type ActiveDebuff,
  type SkillCatalog,
  type SkillDefinition,
  type SkillVfx,
} from "./skills";
import {
  isWorldMapNodeUnlocked,
  type WorldMapCatalog,
  type WorldMapNodeStatus,
  type WorldMapNodeView,
  type WorldMapStateView,
} from "./worldMap";

const NonBlankStringSchema = z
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

const MAX_LOG_ENTRIES = 40;
const FORBIDDEN_VIAL_SOUL_BREATH_BONUS = 40;
const VEYLAN_KEY_HP_PENALTY = 10;

function fail(
  code: string,
  message: string
): {
  readonly ok: false;
  readonly error: { readonly code: string; readonly message: string };
} {
  return { ok: false, error: { code, message } };
}

function appendLog(
  log: readonly string[],
  ...entries: readonly string[]
): readonly string[] {
  const combined = [...log, ...entries];
  return combined.length > MAX_LOG_ENTRIES
    ? combined.slice(combined.length - MAX_LOG_ENTRIES)
    : combined;
}

function getNpcPositions(session: GameSessionState): readonly Position[] {
  return session.npcs.map((npc) => npc.position);
}

function getSolidPropPositions(session: GameSessionState): readonly Position[] {
  return session.props
    .filter(
      (prop) =>
        prop.type === "vial_pedestal" ||
        prop.type === "brazier" ||
        prop.type === "chest"
    )
    .map((prop) => prop.position);
}

function getBlockedPositions(
  session: GameSessionState,
  ignoreUnitId?: string
): readonly Position[] {
  const unitPositions = session.combat.units
    .filter((unit) => unit.id !== ignoreUnitId && unit.hp > 0)
    .map((unit) => unit.position);
  return [
    ...unitPositions,
    ...getNpcPositions(session),
    ...getSolidPropPositions(session),
  ];
}

function buildSurfaceGrid(zone: ZoneDefinition): SurfaceType[][] {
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

function createEmptyFog(width: number, height: number): VisibilityState[][] {
  return Array.from({ length: height }, () =>
    Array.from<VisibilityState>({ length: width }).fill(0)
  );
}

export function computeFacing(from: Position, to: Position): FacingDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "se" : "nw";
  }
  return dy >= 0 ? "sw" : "ne";
}

function refreshPlayerSideAp(combat: CombatState): CombatState {
  return {
    ...combat,
    activeSide: "player",
    units: combat.units.map((unit) =>
      unit.faction === "player" && unit.hp > 0
        ? { ...unit, currentAp: unit.maxAp }
        : unit
    ),
  };
}

function restoreBreathToEffectiveMax(combat: CombatState): CombatState {
  const effectiveMax = getEffectiveMaxSoulBreath(combat.bindingState);
  const missing = Math.max(0, effectiveMax - combat.bindingState.currentSoulBreath);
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

function syncUnitsWithStatuses(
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

function tickCooldowns(
  cooldownsByUnitId: Readonly<Record<string, Readonly<Record<string, number>>>>
): Readonly<Record<string, Readonly<Record<string, number>>>> {
  const next: Record<string, Readonly<Record<string, number>>> = {};
  for (const [unitId, skillMap] of Object.entries(cooldownsByUnitId)) {
    const updated: Record<string, number> = {};
    for (const [skillId, turns] of Object.entries(skillMap)) {
      const remaining = turns - 1;
      if (remaining > 0) {
        updated[skillId] = remaining;
      }
    }
    if (Object.keys(updated).length > 0) {
      next[unitId] = updated;
    }
  }
  return next;
}

function tickDebuffs(
  debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>,
  units: readonly Combatant[]
): Readonly<Record<string, readonly ActiveDebuff[]>> {
  const aliveIds = new Set(units.filter((u) => u.hp > 0).map((u) => u.id));
  const next: Record<string, readonly ActiveDebuff[]> = {};
  for (const [unitId, list] of Object.entries(debuffsByUnitId)) {
    if (!aliveIds.has(unitId)) {
      continue;
    }
    const remaining = list
      .map((debuff) => ({
        ...debuff,
        remainingRounds: debuff.remainingRounds - 1,
      }))
      .filter((debuff) => debuff.remainingRounds > 0);
    if (remaining.length > 0) {
      next[unitId] = remaining;
    }
  }
  return next;
}

function applyDebuffToUnit(
  debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>,
  unitId: string,
  debuff: ActiveDebuff
): Readonly<Record<string, readonly ActiveDebuff[]>> {
  const existing = debuffsByUnitId[unitId] ?? [];
  const idx = existing.findIndex((item) => item.id === debuff.id);
  const nextList =
    idx === -1
      ? [...existing, debuff]
      : existing.map((item, i) =>
          i === idx
            ? {
                ...debuff,
                remainingRounds: Math.max(
                  item.remainingRounds,
                  debuff.remainingRounds
                ),
              }
            : item
        );
  return {
    ...debuffsByUnitId,
    [unitId]: nextList,
  };
}

function tickBuffs(
  buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>,
  units: readonly Combatant[]
): Readonly<Record<string, readonly ActiveBuff[]>> {
  const aliveIds = new Set(units.filter((u) => u.hp > 0).map((u) => u.id));
  const next: Record<string, readonly ActiveBuff[]> = {};
  for (const [unitId, list] of Object.entries(buffsByUnitId)) {
    if (!aliveIds.has(unitId)) {
      continue;
    }
    const remaining = list
      .map((buff) => ({
        ...buff,
        remainingRounds: buff.remainingRounds - 1,
      }))
      .filter((buff) => buff.remainingRounds > 0);
    if (remaining.length > 0) {
      next[unitId] = remaining;
    }
  }
  return next;
}

function applyBuffToUnit(
  buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>,
  unitId: string,
  buff: ActiveBuff
): Readonly<Record<string, readonly ActiveBuff[]>> {
  const existing = buffsByUnitId[unitId] ?? [];
  const idx = existing.findIndex((item) => item.id === buff.id);
  const nextList =
    idx === -1
      ? [...existing, buff]
      : existing.map((item, i) =>
          i === idx
            ? {
                ...buff,
                remainingRounds: Math.max(
                  item.remainingRounds,
                  buff.remainingRounds
                ),
              }
            : item
        );
  return {
    ...buffsByUnitId,
    [unitId]: nextList,
  };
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

export function hasHostileInSight(
  session: GameSessionState,
  radius = VISION_RADIUS
): boolean {
  const rSq = radius * radius;
  const observers = session.combat.units.filter(
    (unit) => unit.faction === "player" && unit.hp > 0
  );

  return session.combat.units.some((unit) => {
    if (unit.faction !== "enemy" || unit.hp <= 0) {
      return false;
    }
    const vis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
    if (vis !== 2) {
      return false;
    }
    return observers.some((observer) => {
      const dx = unit.position.x - observer.position.x;
      const dy = unit.position.y - observer.position.y;
      return (
        dx * dx + dy * dy <= rSq &&
        hasLineOfSight(session.combat.grid, observer.position, unit.position)
      );
    });
  });
}

export function checkAutoCombatTrigger(
  session: GameSessionState
): GameSessionState {
  if (session.mode !== "exploration") {
    return session;
  }
  if (getCombatOutcome(session.combat) !== "ongoing") {
    return session;
  }
  if (!hasHostileInSight(session)) {
    return session;
  }

  return {
    ...session,
    mode: "combat",
    combat: refreshPlayerSideAp(session.combat),
    log: appendLog(session.log, "Hostile spotted — entering Combat Mode."),
  };
}

export function toggleCombatMode(
  session: GameSessionState,
  targetMode?: GameMode
): SessionResult {
  const desired: GameMode =
    targetMode ?? (session.mode === "exploration" ? "combat" : "exploration");

  if (desired === session.mode) {
    return { ok: true, session };
  }

  if (desired === "combat") {
    return {
      ok: true,
      session: {
        ...session,
        mode: "combat",
        combat: refreshPlayerSideAp(session.combat),
        log: appendLog(session.log, "Entered Combat Mode."),
      },
    };
  }

  if (hasHostileInSight(session)) {
    return fail(
      "HOSTILES_IN_SIGHT",
      "Cannot return to Peace Mode while hostile enemies are in sight."
    );
  }

  return {
    ok: true,
    session: {
      ...session,
      mode: "exploration",
      combat: restoreBreathToEffectiveMax(refreshPlayerSideAp(session.combat)),
      log: appendLog(session.log, "Returned to Peace Mode."),
    },
  };
}

export function createZoneCatalog(rawZones: unknown): ZoneCatalog {
  const zones = ZoneListSchema.parse(rawZones);
  const catalog: Record<string, ZoneDefinition> = {};

  for (const zone of zones) {
    if (Object.hasOwn(catalog, zone.id)) {
      throw new Error(`Duplicate zone id: "${zone.id}"`);
    }

    const grid = createGridMap(zone.width, zone.height, zone.walls);
    if (!isWalkable(grid, zone.playerStart)) {
      throw new Error(
        `Zone "${zone.id}" playerStart (${zone.playerStart.x}, ${zone.playerStart.y}) is not walkable`
      );
    }
    if (!isWalkable(grid, zone.exitTile)) {
      throw new Error(
        `Zone "${zone.id}" exitTile (${zone.exitTile.x}, ${zone.exitTile.y}) is not walkable`
      );
    }

    for (const surfacePatch of zone.surfaces) {
      if (!isInBounds(grid, surfacePatch)) {
        throw new Error(
          `Surface patch (${surfacePatch.x}, ${surfacePatch.y}) out of bounds in zone "${zone.id}"`
        );
      }
    }

    const seenPropIds = new Set<string>();
    for (const prop of zone.props) {
      if (seenPropIds.has(prop.id)) {
        throw new Error(`Duplicate prop id "${prop.id}" in zone "${zone.id}"`);
      }
      seenPropIds.add(prop.id);
      if (!isInBounds(grid, prop.position)) {
        throw new Error(
          `Prop "${prop.id}" in zone "${zone.id}" is out of bounds`
        );
      }
    }

    const occupied = new Set<string>([
      `${zone.playerStart.x},${zone.playerStart.y}`,
    ]);
    const seenIds = new Set<string>(["player"]);

    for (const npc of zone.npcs) {
      if (seenIds.has(npc.id)) {
        throw new Error(`Duplicate entity id "${npc.id}" in zone "${zone.id}"`);
      }
      seenIds.add(npc.id);
      if (!isWalkable(grid, npc.position)) {
        throw new Error(
          `NPC "${npc.id}" in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
      const key = `${npc.position.x},${npc.position.y}`;
      if (occupied.has(key)) {
        throw new Error(
          `NPC "${npc.id}" overlaps another entity at (${npc.position.x}, ${npc.position.y})`
        );
      }
      occupied.add(key);
    }

    for (const enemy of zone.enemies) {
      if (seenIds.has(enemy.id)) {
        throw new Error(
          `Duplicate entity id "${enemy.id}" in zone "${zone.id}"`
        );
      }
      seenIds.add(enemy.id);
      if (!isWalkable(grid, enemy.position)) {
        throw new Error(
          `Enemy "${enemy.id}" in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
      const key = `${enemy.position.x},${enemy.position.y}`;
      if (occupied.has(key)) {
        throw new Error(
          `Enemy "${enemy.id}" overlaps another entity at (${enemy.position.x}, ${enemy.position.y})`
        );
      }
      occupied.add(key);
    }

    catalog[zone.id] = zone;
  }

  return Object.freeze(catalog);
}

export function createGameSession(
  zone: ZoneDefinition,
  factionCatalog: FactionCatalog,
  options: CreateGameSessionOptions = {}
): GameSessionState {
  const grid = createGridMap(zone.width, zone.height, zone.walls);

  let playerClassId = "artificer";
  let playerClassName = "Artificer";
  let playerName = "Artificer";
  let playerMaxHp = 65;
  let playerMaxSoulBreath = options.maxSoulBreath ?? 100;
  let playerMaxAp = 6;
  let playerArmor = 1;
  let playerBonusDamage = 0;
  let playerBonusSpellDamage = 0;
  let playerMeleeDamage = "1d8+3";
  let combatBreathRegen = COMBAT_BREATH_REGEN;
  let attributes: AttributeAllocation = { ...EMPTY_ATTRIBUTE_ALLOCATION };
  let equippedSkillIds: readonly string[] = [...DEFAULT_EQUIPPED_SKILL_IDS];
  let dialogueSkills: Record<string, number> = {
    persuasion: BASE_PERSUASION_SKILL,
    lore: BASE_LORE_SKILL,
  };

  if (options.creation) {
    if (!options.classCatalog) {
      throw new Error(
        "classCatalog is required when initializing session with creation config"
      );
    }
    const classDef = options.classCatalog[options.creation.classId];
    if (!classDef || !Object.hasOwn(options.classCatalog, options.creation.classId)) {
      throw new Error(`Unknown playable class id: "${options.creation.classId}"`);
    }

    attributes = options.creation.attributes
      ? { ...options.creation.attributes }
      : { ...EMPTY_ATTRIBUTE_ALLOCATION };
    const stats = computeCharacterStats(classDef, attributes);

    const requestedSkills = options.creation.skillIds ?? classDef.defaultSkills;
    if (requestedSkills.length !== STARTING_SKILL_COUNT) {
      throw new RangeError(
        `Must choose exactly ${STARTING_SKILL_COUNT} starting skills (received ${requestedSkills.length})`
      );
    }
    const uniqueSkills = new Set(requestedSkills);
    if (uniqueSkills.size !== requestedSkills.length) {
      throw new Error("Starting skills must not contain duplicates");
    }
    if (options.skillCatalog) {
      for (const skillId of requestedSkills) {
        if (!Object.hasOwn(options.skillCatalog, skillId)) {
          throw new Error(`Unknown starting skill id: "${skillId}"`);
        }
      }
    }

    playerClassId = classDef.id;
    playerClassName = classDef.name;
    playerName = sanitizeCharacterName(options.creation.name, classDef.name);
    playerMaxHp = stats.maxHp;
    playerMaxSoulBreath = options.maxSoulBreath ?? stats.maxSoulBreath;
    playerMaxAp = stats.maxAp;
    playerArmor = stats.armor;
    playerBonusDamage = stats.bonusMeleeDamage;
    playerBonusSpellDamage = classDef.bonusSpellDamage;
    playerMeleeDamage = classDef.meleeDamage;
    combatBreathRegen = stats.combatBreathRegen;
    equippedSkillIds = [...requestedSkills];
    dialogueSkills = {
      persuasion: stats.persuasion,
      lore: stats.lore,
    };
  }

  const bindingState = createBindingState({
    maxSoulBreath: playerMaxSoulBreath,
  });

  const playerUnit: Combatant = {
    id: "player",
    name: playerName,
    faction: "player",
    isPlayer: true,
    position: { x: zone.playerStart.x, y: zone.playerStart.y },
    hp: playerMaxHp,
    maxHp: playerMaxHp,
    currentAp: playerMaxAp,
    maxAp: playerMaxAp,
    initiative: playerMaxAp,
    armor: playerArmor,
    bonusArmor: 0,
    accuracy: 5,
    evasion: 0,
    critChance: 15,
    critMultiplier: 1.5,
    bonusDamage: playerBonusDamage,
    bonusSpellDamage: playerBonusSpellDamage,
    attack: {
      type: "melee",
      damage: playerMeleeDamage,
      range: 1,
      apCost: 4,
    },
  };

  const enemyUnits: Combatant[] = zone.enemies.map((enemy) => ({
    id: enemy.id,
    name: enemy.name,
    faction: "enemy",
    position: { x: enemy.position.x, y: enemy.position.y },
    hp: enemy.hp,
    maxHp: enemy.maxHp,
    currentAp: enemy.maxAp,
    maxAp: enemy.maxAp,
    initiative: enemy.initiative,
    armor: enemy.armor,
    accuracy: enemy.accuracy,
    evasion: enemy.evasion,
    critChance: enemy.critChance,
    critMultiplier: enemy.critMultiplier,
    attack: { ...enemy.attack },
  }));

  const combat = createCombatState({
    grid,
    units: [playerUnit, ...enemyUnits],
    bindingState,
    seed: options.seed ?? 1337,
    startingSide: "player",
  });

  const factions = createFactionState(factionCatalog);
  const facingByUnitId: Record<string, FacingDirection> = { player: "se" };
  for (const enemy of enemyUnits) {
    facingByUnitId[enemy.id] = "nw";
  }

  const baseSession: GameSessionState = {
    zoneId: zone.id,
    zoneName: zone.name,
    zoneTheme: zone.theme,
    day: 1,
    zoneStatesById: {},
    mode: "exploration",
    exitTile: { x: zone.exitTile.x, y: zone.exitTile.y },
    zoneCleared: false,
    zoneClearReason: null,
    combat,
    factions,
    surfaces: buildSurfaceGrid(zone),
    props: zone.props.map((prop) => ({
      ...prop,
      position: { x: prop.position.x, y: prop.position.y },
    })),
    fog: createEmptyFog(zone.width, zone.height),
    facingByUnitId,
    npcs: zone.npcs.map((npc) => ({
      ...npc,
      position: { x: npc.position.x, y: npc.position.y },
    })),
    playerClassId,
    playerClassName,
    combatBreathRegen,
    attributes,
    level: 1,
    xp: 0,
    gold: STARTING_GOLD,
    completedQuestIds: [],
    unspentAttributePoints: 0,
    clearedBonusZones: [],
    inventory: STARTER_INVENTORY.map((entry) => ({ ...entry })),
    equippedItemIds: { ...EMPTY_EQUIPPED_ITEMS },
    equippedSkillIds,
    skills: dialogueSkills,
    selectedUnitId: "player",
    activeDialogue: null,
    activePedestal: null,
    cooldownsByUnitId: {},
    debuffsByUnitId: {},
    buffsByUnitId: {},
    log: [
      `Entered ${zone.name}. Click to explore, speak with Magister Veylan, or press F for Combat Mode.`,
    ],
  };

  return checkAutoCombatTrigger(recomputeFogOfWar(baseSession));
}

export function findNearestOpenTile(
  session: GameSessionState,
  origin: Position
): Position | null {
  const blocked = new Set(
    getBlockedPositions(session).map((pos) => `${pos.x},${pos.y}`)
  );
  const visited = new Set<string>([`${origin.x},${origin.y}`]);
  const queue: Position[] = [origin];
  const dirs: readonly Position[] = [
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: 1, y: 0 },
  ];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const dir of dirs) {
      const next = { x: current.x + dir.x, y: current.y + dir.y };
      const key = `${next.x},${next.y}`;
      if (visited.has(key) || !isWalkable(session.combat.grid, next)) {
        continue;
      }
      visited.add(key);
      if (!blocked.has(key)) {
        return next;
      }
      queue.push(next);
    }
  }

  return null;
}

export function findExplorationPath(
  session: GameSessionState,
  unitId: string,
  goal: Position
): readonly Position[] | null {
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit || unit.hp <= 0) {
    return null;
  }
  // In exploration mode, friendly units can pass through / swap with each other
  // so constructs never trap the player in a 1-tile doorway.
  const blocked = [
    ...session.combat.units
      .filter(
        (other) =>
          other.id !== unit.id &&
          other.hp > 0 &&
          (session.mode !== "exploration" || other.faction !== unit.faction)
      )
      .map((other) => other.position),
    ...getNpcPositions(session),
    ...getSolidPropPositions(session),
  ];
  return findShortestPath(session.combat.grid, unit.position, goal, blocked);
}

export function stepUnitInExploration(
  session: GameSessionState,
  unitId: string,
  nextTile: Position
): SessionResult {
  if (session.mode !== "exploration") {
    return fail("NOT_EXPLORATION_MODE", "Cannot free-walk while in Combat Mode");
  }

  const unitIndex = session.combat.units.findIndex((item) => item.id === unitId);
  if (unitIndex === -1) {
    return fail("UNIT_NOT_FOUND", `Unit "${unitId}" not found`);
  }

  const unit = session.combat.units[unitIndex];
  if (unit.hp <= 0) {
    return fail("UNIT_DEAD", `Unit "${unitId}" is dead`);
  }

  if (manhattanDistance(unit.position, nextTile) !== 1) {
    return fail("INVALID_STEP", "Exploration step must be orthogonally adjacent");
  }

  if (!isWalkable(session.combat.grid, nextTile)) {
    return fail("TILE_BLOCKED", "Tile is blocked by terrain");
  }

  const npcBlocking = getNpcPositions(session).some((pos) =>
    positionsEqual(pos, nextTile)
  );
  const propBlocking = getSolidPropPositions(session).some((pos) =>
    positionsEqual(pos, nextTile)
  );
  if (npcBlocking || propBlocking) {
    return fail("TILE_BLOCKED", "Tile is occupied");
  }

  const occupantIndex = session.combat.units.findIndex(
    (other) =>
      other.id !== unit.id &&
      other.hp > 0 &&
      positionsEqual(other.position, nextTile)
  );
  const occupant =
    occupantIndex !== -1 ? session.combat.units[occupantIndex] : null;
  if (occupant && occupant.faction !== unit.faction) {
    return fail("TILE_BLOCKED", "Tile is occupied by a hostile unit");
  }

  const prevPos = unit.position;
  const nextFacing: Record<string, FacingDirection> = {
    ...session.facingByUnitId,
    [unit.id]: computeFacing(prevPos, nextTile),
  };

  let nextUnits = session.combat.units.map((u, idx) => {
    if (idx === unitIndex) {
      return { ...u, position: { x: nextTile.x, y: nextTile.y } };
    }
    if (occupant && idx === occupantIndex) {
      // Friendly swap in exploration mode so constructs never seal the player in
      nextFacing[u.id] = computeFacing(nextTile, prevPos);
      return { ...u, position: { x: prevPos.x, y: prevPos.y } };
    }
    return u;
  });

  // Party follow chain: living bound constructs trail smoothly behind the Artificer
  if (unit.isPlayer && !occupant) {
    let trailTarget = prevPos;
    const followerIndices = nextUnits
      .map((u, idx) => ({ u, idx }))
      .filter(({ u }) => !u.isPlayer && u.faction === "player" && u.hp > 0);

    for (const { u, idx } of followerIndices) {
      if (manhattanDistance(u.position, trailTarget) <= 1 && !positionsEqual(u.position, trailTarget)) {
        const occupiedNow = nextUnits.some(
          (other) => other.hp > 0 && other.id !== u.id && positionsEqual(other.position, trailTarget)
        );
        const occupiedProp = getSolidPropPositions(session).some((p) =>
          positionsEqual(p, trailTarget)
        );
        const occupiedNpc = getNpcPositions(session).some((p) =>
          positionsEqual(p, trailTarget)
        );
        if (!occupiedNow && !occupiedProp && !occupiedNpc) {
          const oldFollowerPos = u.position;
          nextFacing[u.id] = computeFacing(oldFollowerPos, trailTarget);
          nextUnits = nextUnits.map((cur, i) =>
            i === idx
              ? { ...cur, position: { x: trailTarget.x, y: trailTarget.y } }
              : cur
          );
          trailTarget = oldFollowerPos;
          continue;
        }
      }

      if (manhattanDistance(u.position, trailTarget) > 1) {
        const tempBlocked = [
          ...nextUnits
            .filter((other) => other.hp > 0 && other.id !== u.id)
            .map((other) => other.position),
          ...getNpcPositions(session),
          ...getSolidPropPositions(session),
        ];
        const path = findShortestPath(
          session.combat.grid,
          u.position,
          trailTarget,
          tempBlocked
        );
        if (path && path.length > 0) {
          const oldFollowerPos = u.position;
          const step = path[0];
          nextFacing[u.id] = computeFacing(oldFollowerPos, step);
          nextUnits = nextUnits.map((cur, i) =>
            i === idx ? { ...cur, position: { x: step.x, y: step.y } } : cur
          );
          trailTarget = oldFollowerPos;
        }
      }
    }
  }

  const reachedExit =
    unit.isPlayer === true && positionsEqual(nextTile, session.exitTile);
  const zoneCleared = session.zoneCleared || reachedExit;
  const zoneClearReason =
    session.zoneClearReason ?? (reachedExit ? "exit_reached" : null);

  let nextSession: GameSessionState = {
    ...session,
    combat: {
      ...session.combat,
      units: nextUnits,
    },
    facingByUnitId: nextFacing,
    zoneCleared,
    zoneClearReason,
    log:
      reachedExit && !session.zoneCleared
        ? appendLog(
            session.log,
            "Reached the Foundry Exit Gate! Zone cleared — save your run or keep exploring."
          )
        : session.log,
  };

  nextSession = recomputeFogOfWar(nextSession);
  nextSession = checkAutoCombatTrigger(nextSession);
  if (nextSession.mode === "exploration") {
    nextSession = {
      ...nextSession,
      combat: restoreBreathToEffectiveMax(nextSession.combat),
    };
  }

  return { ok: true, session: nextSession };
}

export function selectUnitInSession(
  session: GameSessionState,
  unitId: string | null
): SessionResult {
  if (unitId === null) {
    return { ok: true, session: { ...session, selectedUnitId: null } };
  }

  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit) {
    return fail("UNIT_NOT_FOUND", `Unit "${unitId}" not found`);
  }
  if (unit.faction !== "player" || unit.hp <= 0) {
    return fail("INVALID_SELECTION", `Unit "${unitId}" cannot be selected`);
  }

  return { ok: true, session: { ...session, selectedUnitId: unitId } };
}

export function getFriendlyUnitsWithRemainingAp(
  session: GameSessionState
): readonly Combatant[] {
  return session.combat.units
    .filter(
      (unit) => unit.faction === "player" && unit.hp > 0 && unit.currentAp > 0
    )
    .sort((a, b) => Number(Boolean(b.isPlayer)) - Number(Boolean(a.isPlayer)));
}

export function shapeConstructInSession(
  session: GameSessionState,
  constructCatalog: ConstructCatalog,
  templateId: string,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog
): SessionResult<{ readonly session: GameSessionState; readonly unitId: string }> {
  if (session.mode === "combat" && session.combat.activeSide !== "player") {
    return fail("NOT_PLAYERS_TURN", "Cannot shape constructs during the enemy turn");
  }
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("COMBAT_ENDED", "Cannot shape constructs after defeat");
  }

  const player = session.combat.units.find((unit) => unit.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Artificer is defeated");
  }

  const spawnTile = findNearestOpenTile(session, player.position);
  if (!spawnTile) {
    return fail("NO_SPAWN_TILE", "No free tile adjacent to the Artificer");
  }

  const template = constructCatalog[templateId];
  if (!template) {
    return fail("UNKNOWN_TEMPLATE", `Unknown construct template id: "${templateId}"`);
  }
  const requiredLevel = template.unlockLevel ?? 1;
  if (session.level < requiredLevel) {
    return fail(
      "CONSTRUCT_LOCKED",
      `${template.name} unlocks at Level ${requiredLevel}.`
    );
  }

  const boundResult = bindConstruct(
    session.combat.bindingState,
    constructCatalog,
    templateId
  );
  if (!boundResult.ok) {
    return boundResult;
  }

  const combatant = createCombatantFromConstruct({
    id: boundResult.construct.instanceId,
    boundConstruct: boundResult.construct,
    template,
    position: spawnTile,
    faction: "player",
  });

  const shapedFlag = setWorldFlag(
    session.factions,
    "first_construct_shaped",
    true
  );

  const nextSession = recomputeFogOfWar({
    ...session,
    factions: shapedFlag.ok ? shapedFlag.state : session.factions,
    combat: {
      ...session.combat,
      bindingState: boundResult.state,
      units: [...session.combat.units, combatant],
    },
    facingByUnitId: {
      ...session.facingByUnitId,
      [combatant.id]: session.facingByUnitId.player ?? "se",
    },
    selectedUnitId: combatant.id,
    log: appendLog(
      session.log,
      `Shaped ${template.name} (locked ${boundResult.construct.lockedCost} Soul-Breath).`
    ),
  });

  let finalSession = checkAutoCombatTrigger(nextSession);
  if (questCatalog) {
    finalSession = evaluateQuests(finalSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    unitId: combatant.id,
    session: finalSession,
  };
}

export function unbindConstructInSession(
  session: GameSessionState,
  instanceId: string
): SessionResult {
  const unbound = unbindConstruct(session.combat.bindingState, instanceId);
  if (!unbound.ok) {
    return unbound;
  }

  const removedUnitIds = new Set(
    session.combat.units
      .filter((unit) => unit.boundInstanceId === instanceId)
      .map((unit) => unit.id)
  );
  const nextUnits = session.combat.units.filter(
    (unit) => unit.boundInstanceId !== instanceId
  );
  const nextSelected =
    session.selectedUnitId === instanceId ? "player" : session.selectedUnitId;
  const nextCooldowns: Record<string, Readonly<Record<string, number>>> = {};
  for (const [id, map] of Object.entries(session.cooldownsByUnitId)) {
    if (!removedUnitIds.has(id)) {
      nextCooldowns[id] = map;
    }
  }
  const nextDebuffs: Record<string, readonly ActiveDebuff[]> = {};
  for (const [id, list] of Object.entries(session.debuffsByUnitId)) {
    if (!removedUnitIds.has(id)) {
      nextDebuffs[id] = list;
    }
  }
  const nextBuffs: Record<string, readonly ActiveBuff[]> = {};
  for (const [id, list] of Object.entries(session.buffsByUnitId)) {
    if (!removedUnitIds.has(id)) {
      nextBuffs[id] = list;
    }
  }

  return {
    ok: true,
    session: recomputeFogOfWar({
      ...session,
      combat: {
        ...session.combat,
        bindingState: unbound.state,
        units: nextUnits,
      },
      cooldownsByUnitId: nextCooldowns,
      debuffsByUnitId: nextDebuffs,
      buffsByUnitId: nextBuffs,
      selectedUnitId: nextSelected,
      log: appendLog(
        session.log,
        `Unbound ${instanceId} (+${unbound.refunded} Soul-Breath refunded).`
      ),
    }),
  };
}

export function getReachableTiles(
  session: GameSessionState,
  unitId: string
): readonly ReachableTile[] {
  if (session.mode !== "combat") {
    return [];
  }
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit || unit.hp <= 0 || unit.faction !== session.combat.activeSide) {
    return [];
  }
  if (unit.currentAp <= 0) {
    return [];
  }

  const blocked = new Set(
    getBlockedPositions(session, unit.id).map((pos) => `${pos.x},${pos.y}`)
  );
  const visited = new Set<string>([`${unit.position.x},${unit.position.y}`]);
  const reachable: ReachableTile[] = [];
  const queue: ReachableTile[] = [
    { x: unit.position.x, y: unit.position.y, apCost: 0 },
  ];
  const dirs: readonly Position[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (current.apCost >= unit.currentAp) {
      continue;
    }

    for (const dir of dirs) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;
      const key = `${nx},${ny}`;
      if (
        visited.has(key) ||
        !isWalkable(session.combat.grid, { x: nx, y: ny }) ||
        blocked.has(key)
      ) {
        continue;
      }
      visited.add(key);
      const step = { x: nx, y: ny, apCost: current.apCost + 1 };
      reachable.push(step);
      queue.push(step);
    }
  }

  return reachable;
}

export function getAttackableTargets(
  session: GameSessionState,
  unitId: string
): readonly string[] {
  if (session.mode !== "combat") {
    return [];
  }
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit || unit.hp <= 0 || unit.faction !== session.combat.activeSide) {
    return [];
  }

  const apCost = unit.attack.apCost ?? 5;
  if (unit.currentAp < apCost) {
    return [];
  }

  return session.combat.units
    .filter((target) => {
      if (target.hp <= 0 || target.faction === unit.faction) {
        return false;
      }
      const dist = manhattanDistance(unit.position, target.position);
      if (dist > unit.attack.range) {
        return false;
      }
      return (
        Boolean(unit.attack.ignoresWalls) ||
        hasLineOfSight(session.combat.grid, unit.position, target.position)
      );
    })
    .map((target) => target.id);
}

export function getUnitSkills(
  session: GameSessionState,
  unitId: string,
  skillCatalog: SkillCatalog
): readonly SkillDefinition[] {
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit || unit.hp <= 0) {
    return [];
  }
  if (unit.isPlayer) {
    const equipped =
      session.equippedSkillIds && session.equippedSkillIds.length > 0
        ? session.equippedSkillIds
        : DEFAULT_EQUIPPED_SKILL_IDS;
    return getSortedPlayerSkills(skillCatalog, equipped).map((skill) =>
      skill.id === "melee_strike"
        ? { ...skill, damage: unit.attack.damage }
        : skill
    );
  }
  return [getConstructPrimarySkill(unit)];
}

export function canUseSkill(
  session: GameSessionState,
  unitId: string,
  skillId: string,
  skillCatalog: SkillCatalog
): CanUseSkillResult {
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit) {
    return {
      ok: false,
      cooldownRemaining: 0,
      errorCode: "UNIT_NOT_FOUND",
      reason: `Unit "${unitId}" not found`,
    };
  }
  if (unit.hp <= 0) {
    return {
      ok: false,
      cooldownRemaining: 0,
      errorCode: "UNIT_DEAD",
      reason: `${unit.name} is defeated`,
    };
  }

  const skills = getUnitSkills(session, unitId, skillCatalog);
  const skill = skills.find((item) => item.id === skillId);
  if (!skill) {
    return {
      ok: false,
      cooldownRemaining: 0,
      errorCode: "UNKNOWN_SKILL",
      reason: `Skill "${skillId}" is not available to ${unit.name}`,
    };
  }

  const cooldownRemaining = session.cooldownsByUnitId[unitId]?.[skillId] ?? 0;
  const outcome = getCombatOutcome(session.combat);
  if (outcome === "defeat") {
    return {
      ok: false,
      skill,
      cooldownRemaining,
      errorCode: "COMBAT_ENDED",
      reason: "Combat has ended",
    };
  }

  if (session.mode === "combat") {
    if (outcome !== "ongoing") {
      return {
        ok: false,
        skill,
        cooldownRemaining,
        errorCode: "COMBAT_ENDED",
        reason: "Combat has ended",
      };
    }
    if (unit.faction !== session.combat.activeSide) {
      return {
        ok: false,
        skill,
        cooldownRemaining,
        errorCode: "NOT_UNITS_TURN",
        reason: "Not your turn",
      };
    }
  }

  if (cooldownRemaining > 0) {
    return {
      ok: false,
      skill,
      cooldownRemaining,
      errorCode: "ON_COOLDOWN",
      reason: `Cooldown: ${cooldownRemaining} turn${cooldownRemaining === 1 ? "" : "s"} left`,
    };
  }

  const apAvailable =
    session.mode === "combat" ? unit.currentAp : unit.maxAp;
  if (apAvailable < skill.apCost) {
    return {
      ok: false,
      skill,
      cooldownRemaining,
      errorCode: "INSUFFICIENT_AP",
      reason: `Need ${skill.apCost} AP (${apAvailable} left)`,
    };
  }

  if (unit.faction === "player" && skill.sbCost > 0) {
    const sbAvailable = session.combat.bindingState.currentSoulBreath;
    if (sbAvailable < skill.sbCost) {
      return {
        ok: false,
        skill,
        cooldownRemaining,
        errorCode: "INSUFFICIENT_SOUL_BREATH",
        reason: `Need ${skill.sbCost} Breath (${sbAvailable} avail)`,
      };
    }
  }

  return {
    ok: true,
    skill,
    cooldownRemaining: 0,
  };
}

export function getValidSkillTargets(
  session: GameSessionState,
  unitId: string,
  skillId: string,
  skillCatalog: SkillCatalog
): ValidSkillTargets {
  const check = canUseSkill(session, unitId, skillId, skillCatalog);
  if (!check.ok || !check.skill) {
    return { unitIds: [], tiles: [] };
  }

  const unit = session.combat.units.find((item) => item.id === unitId)!;
  const skill = check.skill;
  const { grid } = session.combat;

  if (skill.targetType === "enemy") {
    const targets = session.combat.units.filter((target) => {
      if (target.hp <= 0 || target.faction === unit.faction) {
        return false;
      }
      if (manhattanDistance(unit.position, target.position) > skill.range) {
        return false;
      }
      return (
        !skill.requiresLoS ||
        hasLineOfSight(grid, unit.position, target.position)
      );
    });
    return {
      unitIds: targets.map((t) => t.id),
      tiles: targets.map((t) => ({ x: t.position.x, y: t.position.y })),
    };
  }

  if (skill.targetType === "ally") {
    const targets = session.combat.units.filter((target) => {
      if (target.hp <= 0 || target.faction !== unit.faction) {
        return false;
      }
      if (manhattanDistance(unit.position, target.position) > skill.range) {
        return false;
      }
      return (
        !skill.requiresLoS ||
        hasLineOfSight(grid, unit.position, target.position)
      );
    });
    return {
      unitIds: targets.map((t) => t.id),
      tiles: targets.map((t) => ({ x: t.position.x, y: t.position.y })),
    };
  }

  const tiles: Position[] = [];
  const minX = Math.max(0, unit.position.x - skill.range);
  const maxX = Math.min(grid.width - 1, unit.position.x + skill.range);
  const minY = Math.max(0, unit.position.y - skill.range);
  const maxY = Math.min(grid.height - 1, unit.position.y + skill.range);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const pos = { x, y };
      if (!isWalkable(grid, pos)) {
        continue;
      }
      if (manhattanDistance(unit.position, pos) > skill.range) {
        continue;
      }
      if (skill.requiresLoS && !hasLineOfSight(grid, unit.position, pos)) {
        continue;
      }
      tiles.push(pos);
    }
  }

  const validTileKeys = new Set(tiles.map((t) => `${t.x},${t.y}`));
  const unitIds = session.combat.units
    .filter(
      (target) =>
        target.hp > 0 &&
        target.faction !== unit.faction &&
        validTileKeys.has(`${target.position.x},${target.position.y}`)
    )
    .map((target) => target.id);

  return { unitIds, tiles };
}

function applyLevelUp(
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

function getZoneEnemyCounts(
  session: GameSessionState,
  zoneId: string,
  zoneCatalog?: ZoneCatalog
): {
  readonly visited: boolean;
  readonly living: number;
  readonly total: number;
} {
  if (session.zoneId === zoneId) {
    const enemies = session.combat.units.filter((u) => u.faction === "enemy");
    return {
      visited: true,
      living: enemies.filter((u) => u.hp > 0).length,
      total: enemies.length,
    };
  }
  if (Object.hasOwn(session.zoneStatesById, zoneId)) {
    const enemies = session.zoneStatesById[zoneId].enemies;
    return {
      visited: true,
      living: enemies.filter((u) => u.hp > 0).length,
      total: enemies.length,
    };
  }
  const total =
    zoneCatalog && Object.hasOwn(zoneCatalog, zoneId)
      ? zoneCatalog[zoneId].enemies.length
      : 0;
  return { visited: false, living: total, total };
}

function isZoneEnemyDefeated(
  session: GameSessionState,
  zoneId: string,
  enemyId: string
): boolean {
  if (session.zoneId === zoneId) {
    const target = session.combat.units.find((u) => u.id === enemyId);
    return Boolean(target && target.hp <= 0);
  }
  if (Object.hasOwn(session.zoneStatesById, zoneId)) {
    const target = session.zoneStatesById[zoneId].enemies.find(
      (u) => u.id === enemyId
    );
    return Boolean(target && target.hp <= 0);
  }
  return false;
}

function hasShapedConstruct(session: GameSessionState): boolean {
  return (
    session.factions.flags.first_construct_shaped === true ||
    session.combat.bindingState.boundConstructs.length > 0 ||
    session.combat.units.some((u) => u.faction === "player" && !u.isPlayer) ||
    session.log.some((line) => line.startsWith("Shaped "))
  );
}

function hasOpenedAnyChest(session: GameSessionState): boolean {
  if (
    session.props.some(
      (p) => p.type === "chest" && session.factions.flags[getChestFlagId(p)] === true
    )
  ) {
    return true;
  }
  for (const snap of Object.values(session.zoneStatesById)) {
    if (
      snap.props.some(
        (p) =>
          p.type === "chest" && session.factions.flags[getChestFlagId(p)] === true
      )
    ) {
      return true;
    }
  }
  return Object.entries(session.factions.flags).some(
    ([flag, val]) => val === true && flag.startsWith("chest_opened_")
  );
}

function hasEquippedAnyItem(session: GameSessionState): boolean {
  return EQUIPMENT_SLOTS.some((slot) => Boolean(session.equippedItemIds[slot]));
}

function isQuestObjectiveMet(
  session: GameSessionState,
  objective: QuestObjective,
  zoneCatalog?: ZoneCatalog
): boolean {
  if (objective.type === "clear_zone") {
    if (session.clearedBonusZones.includes(objective.zoneId)) {
      return true;
    }
    const counts = getZoneEnemyCounts(session, objective.zoneId, zoneCatalog);
    return counts.visited && counts.living === 0;
  }
  if (objective.type === "any_flag") {
    return objective.flags.some((flag) => session.factions.flags[flag] === true);
  }
  if (objective.type === "shape_construct") {
    return hasShapedConstruct(session);
  }
  if (objective.type === "loot_and_equip") {
    return hasOpenedAnyChest(session) && hasEquippedAnyItem(session);
  }
  return isZoneEnemyDefeated(session, objective.zoneId, objective.enemyId);
}

export function getQuestStates(
  session: GameSessionState,
  questCatalog: QuestCatalog,
  zoneCatalog?: ZoneCatalog,
  itemCatalog?: ItemCatalog
): readonly QuestProgressView[] {
  const completedSet = new Set(session.completedQuestIds);
  return questCatalog.list.map((quest) => {
    const completed = completedSet.has(quest.id);
    const rewardLabel = formatQuestRewards(quest.rewards, itemCatalog);
    const obj = quest.objective;

    if (obj.type === "clear_zone") {
      const counts = getZoneEnemyCounts(session, obj.zoneId, zoneCatalog);
      const target = counts.total;
      const current = completed
        ? target
        : counts.visited || target > 0
          ? Math.max(0, target - counts.living)
          : 0;
      const progressLabel = completed
        ? "Completed ✓"
        : counts.visited || target > 0
          ? `${current} / ${target} Hostiles`
          : "Unvisited";
      return { quest, completed, current, target, progressLabel, rewardLabel };
    }

    if (obj.type === "any_flag") {
      const done =
        completed || obj.flags.some((flag) => session.factions.flags[flag] === true);
      const current = done ? 1 : 0;
      return {
        quest,
        completed,
        current,
        target: 1,
        progressLabel: completed ? "Completed ✓" : `${current} / 1 Pedestal`,
        rewardLabel,
      };
    }

    if (obj.type === "shape_construct") {
      const done = completed || hasShapedConstruct(session);
      const current = done ? 1 : 0;
      return {
        quest,
        completed,
        current,
        target: 1,
        progressLabel: completed ? "Completed ✓" : `${current} / 1 Construct`,
        rewardLabel,
      };
    }

    if (obj.type === "loot_and_equip") {
      const looted = hasOpenedAnyChest(session);
      const equipped = hasEquippedAnyItem(session);
      const current = completed ? 2 : (looted ? 1 : 0) + (equipped ? 1 : 0);
      return {
        quest,
        completed,
        current,
        target: 2,
        progressLabel: completed ? "Completed ✓" : `${current} / 2 Steps`,
        rewardLabel,
      };
    }

    const defeated =
      completed || isZoneEnemyDefeated(session, obj.zoneId, obj.enemyId);
    const current = defeated ? 1 : 0;
    return {
      quest,
      completed,
      current,
      target: 1,
      progressLabel: completed ? "Completed ✓" : `${current} / 1 Defeated`,
      rewardLabel,
    };
  });
}

export function evaluateQuests(
  session: GameSessionState,
  questCatalog: QuestCatalog,
  itemCatalog?: ItemCatalog,
  zoneCatalog?: ZoneCatalog
): {
  readonly session: GameSessionState;
  readonly completedNow: readonly QuestDefinition[];
  readonly logEntries: readonly string[];
} {
  const completedSet = new Set(session.completedQuestIds);
  const completedNow: QuestDefinition[] = [];
  const logEntries: string[] = [];
  let xp = session.xp;
  let gold = session.gold;
  let inventory = session.inventory;
  let completedQuestIds = session.completedQuestIds;

  for (const quest of questCatalog.list) {
    if (completedSet.has(quest.id)) {
      continue;
    }
    if (!isQuestObjectiveMet(session, quest.objective, zoneCatalog)) {
      continue;
    }
    completedSet.add(quest.id);
    completedQuestIds = [...completedQuestIds, quest.id];
    completedNow.push(quest);
    xp += quest.rewards.xp;
    gold += quest.rewards.gold;

    for (const rewardItem of quest.rewards.items) {
      if (itemCatalog && !Object.hasOwn(itemCatalog, rewardItem.itemId)) {
        continue;
      }
      inventory = addItemToInventory(
        inventory,
        rewardItem.itemId,
        rewardItem.quantity
      );
    }

    logEntries.push(
      `Quest Complete: ${quest.title} (${formatQuestRewards(quest.rewards, itemCatalog)}).`
    );
  }

  if (completedNow.length === 0) {
    return { session, completedNow, logEntries };
  }

  const levelResult = applyLevelUp(session, xp, session.combat);
  logEntries.push(...levelResult.logEntries);

  return {
    session: {
      ...session,
      level: levelResult.level,
      xp,
      gold,
      completedQuestIds,
      unspentAttributePoints: levelResult.unspentAttributePoints,
      inventory,
      combat: levelResult.combat,
      log: appendLog(session.log, ...logEntries),
    },
    completedNow,
    logEntries,
  };
}

function applyKillAndClearRewards(
  session: GameSessionState,
  killedUnits: readonly Combatant[],
  outcome: CombatOutcome,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): {
  readonly session: GameSessionState;
  readonly logEntries: readonly string[];
} {
  let xp = session.xp;
  let gold = session.gold;
  let clearedBonusZones = session.clearedBonusZones;
  let inventory = session.inventory;
  let rngState = session.combat.rngState;
  const logEntries: string[] = [];

  for (const enemy of killedUnits) {
    if (enemy.faction !== "enemy") continue;
    const reward = getEnemyXpReward(enemy);
    const goldReward = getEnemyGoldReward(enemy);
    xp += reward;
    gold += goldReward;
    logEntries.push(
      `+${reward} XP and +${goldReward} Gold for defeating ${enemy.name}.`
    );

    if (itemCatalog) {
      const drop = rollEnemyDrop(
        enemy,
        rngState,
        itemCatalog,
        inventory,
        session.equippedItemIds
      );
      rngState = drop.rngState;
      if (drop.itemId && Object.hasOwn(itemCatalog, drop.itemId)) {
        const droppedItem = itemCatalog[drop.itemId];
        inventory = addItemToInventory(inventory, drop.itemId, 1);
        logEntries.push(`${enemy.name} dropped ${droppedItem.name}!`);
      }
    }
  }

  if (outcome === "victory" && !clearedBonusZones.includes(session.zoneId)) {
    xp += ZONE_CLEAR_XP_BONUS;
    clearedBonusZones = [...clearedBonusZones, session.zoneId];
    logEntries.push(`Zone Clear Bonus: +${ZONE_CLEAR_XP_BONUS} XP!`);
  }

  const baseCombat: CombatState =
    rngState !== session.combat.rngState
      ? { ...session.combat, rngState }
      : session.combat;
  const levelResult = applyLevelUp(session, xp, baseCombat);
  logEntries.push(...levelResult.logEntries);

  let nextSession: GameSessionState = {
    ...session,
    level: levelResult.level,
    xp,
    gold,
    unspentAttributePoints: levelResult.unspentAttributePoints,
    clearedBonusZones,
    inventory,
    combat: levelResult.combat,
  };

  if (questCatalog) {
    const questEval = evaluateQuests(nextSession, questCatalog, itemCatalog);
    nextSession = questEval.session;
    logEntries.push(...questEval.logEntries);
  }

  return {
    session: nextSession,
    logEntries,
  };
}

export function useSkill(
  session: GameSessionState,
  casterId: string,
  skillId: string,
  target: SkillTarget,
  skillCatalog: SkillCatalog,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly skill: SkillDefinition;
  readonly effect: SkillEffectSummary;
}> {
  const initialCheck = canUseSkill(session, casterId, skillId, skillCatalog);
  if (!initialCheck.ok || !initialCheck.skill) {
    return fail(
      initialCheck.errorCode ?? "CANNOT_USE_SKILL",
      initialCheck.reason ?? "Cannot use skill"
    );
  }

  const skill = initialCheck.skill;
  const workingSession: GameSessionState =
    skill.targetType !== "ally" && session.mode === "exploration"
      ? {
          ...session,
          mode: "combat",
          combat: refreshPlayerSideAp(session.combat),
        }
      : session;

  const caster = workingSession.combat.units.find((u) => u.id === casterId)!;
  const setCooldown = (
    cooldowns: Readonly<Record<string, Readonly<Record<string, number>>>>
  ): Readonly<Record<string, Readonly<Record<string, number>>>> => {
    if (skill.cooldown <= 0) {
      return cooldowns;
    }
    return {
      ...cooldowns,
      [casterId]: {
        ...(cooldowns[casterId] ?? {}),
        [skill.id]: skill.cooldown,
      },
    };
  };

  if (skill.targetType === "ally") {
    const targetUnit =
      "unitId" in target
        ? workingSession.combat.units.find((u) => u.id === target.unitId)
        : workingSession.combat.units.find(
            (u) => u.hp > 0 && positionsEqual(u.position, target.position)
          );

    if (!targetUnit) {
      return fail("UNIT_NOT_FOUND", "Target ally not found");
    }
    if (targetUnit.hp <= 0) {
      return fail("TARGET_DEAD", `${targetUnit.name} is already defeated`);
    }
    if (targetUnit.faction !== caster.faction) {
      return fail("INVALID_TARGET", `${skill.name} can only target allies`);
    }
    const dist = manhattanDistance(caster.position, targetUnit.position);
    if (dist > skill.range) {
      return fail(
        "OUT_OF_RANGE",
        `${targetUnit.name} is at distance ${dist}, max range is ${skill.range}`
      );
    }
    if (
      skill.requiresLoS &&
      !hasLineOfSight(
        workingSession.combat.grid,
        caster.position,
        targetUnit.position
      )
    ) {
      return fail(
        "NO_LINE_OF_SIGHT",
        `Line of sight to ${targetUnit.name} is blocked`
      );
    }

    let nextBinding = workingSession.combat.bindingState;
    if (caster.faction === "player" && skill.sbCost > 0) {
      const spent = spendSoulBreath(nextBinding, skill.sbCost);
      if (!spent.ok) {
        return spent;
      }
      nextBinding = spent.state;
    }

    const healAmount = Math.max(0, skill.healAmount ?? 0);
    const targetHpAfter =
      healAmount > 0
        ? Math.min(targetUnit.maxHp, targetUnit.hp + healAmount)
        : targetUnit.hp;
    const actualHealed = targetHpAfter - targetUnit.hp;
    const apCost = workingSession.mode === "combat" ? skill.apCost : 0;

    let nextBuffs = workingSession.buffsByUnitId;
    const buffAppliedToIds: string[] = [];
    if (skill.buff) {
      nextBuffs = applyBuffToUnit(nextBuffs, targetUnit.id, {
        id: skill.buff.id,
        name: skill.buff.name,
        damageReduction: skill.buff.damageReduction,
        remainingRounds: skill.buff.durationRounds,
      });
      buffAppliedToIds.push(targetUnit.id);
    }

    const baseNextUnits = workingSession.combat.units.map((unit) => {
      let updated = unit;
      if (unit.id === caster.id && apCost > 0) {
        updated = { ...updated, currentAp: updated.currentAp - apCost };
      }
      if (unit.id === targetUnit.id && healAmount > 0) {
        updated = { ...updated, hp: targetHpAfter };
      }
      return updated;
    });
    const nextUnits = syncUnitsWithStatuses(
      baseNextUnits,
      workingSession.debuffsByUnitId,
      nextBuffs
    );

    let nextCombat: CombatState = {
      ...workingSession.combat,
      units: nextUnits,
      bindingState: nextBinding,
    };
    if (workingSession.mode === "exploration") {
      nextCombat = restoreBreathToEffectiveMax(nextCombat);
    }

    const nextFacing = !positionsEqual(caster.position, targetUnit.position)
      ? {
          ...workingSession.facingByUnitId,
          [caster.id]: computeFacing(caster.position, targetUnit.position),
        }
      : workingSession.facingByUnitId;

    const logEntries: string[] = [];
    if (healAmount > 0) {
      logEntries.push(
        actualHealed > 0
          ? `${caster.name} cast ${skill.name} on ${targetUnit.name} (+${actualHealed} HP).`
          : `${caster.name} cast ${skill.name} on ${targetUnit.name} (already at full HP).`
      );
    }
    if (skill.buff) {
      logEntries.push(
        `${caster.name} cast ${skill.name} on ${targetUnit.name} (${skill.buff.name}: -${skill.buff.damageReduction} incoming dmg for ${skill.buff.durationRounds} rounds).`
      );
    }

    return {
      ok: true,
      skill,
      effect: {
        vfx: skill.vfx,
        casterPosition: { x: caster.position.x, y: caster.position.y },
        targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
        hits: [],
        heal:
          healAmount > 0
            ? {
                targetId: targetUnit.id,
                amount: actualHealed,
                targetHpAfter,
              }
            : null,
        debuffAppliedToIds: [],
        buffAppliedToIds,
        outcome: getCombatOutcome(nextCombat),
      },
      session: {
        ...workingSession,
        combat: nextCombat,
        facingByUnitId: nextFacing,
        cooldownsByUnitId: setCooldown(workingSession.cooldownsByUnitId),
        buffsByUnitId: nextBuffs,
        log: appendLog(workingSession.log, ...logEntries),
      },
    };
  }

  if (skill.targetType === "enemy") {
    const targetUnit =
      "unitId" in target
        ? workingSession.combat.units.find((u) => u.id === target.unitId)
        : workingSession.combat.units.find(
            (u) => u.hp > 0 && positionsEqual(u.position, target.position)
          );

    if (!targetUnit) {
      return fail("UNIT_NOT_FOUND", "Target enemy not found");
    }

    const res = attackUnit(workingSession.combat, casterId, targetUnit.id, {
      type: skill.damageType ?? "physical",
      damage: skill.damage!,
      range: skill.range,
      apCost: skill.apCost,
      ignoresWalls: !skill.requiresLoS,
    });
    if (!res.ok) {
      return res;
    }

    let nextBinding = res.state.bindingState;
    if (caster.faction === "player" && skill.sbCost > 0) {
      const spent = spendSoulBreath(nextBinding, skill.sbCost);
      if (!spent.ok) {
        return spent;
      }
      nextBinding = spent.state;
    }

    let nextDebuffs = workingSession.debuffsByUnitId;
    const debuffAppliedToIds: string[] = [];
    if (res.result.hit && !res.result.killed && skill.debuff) {
      nextDebuffs = applyDebuffToUnit(nextDebuffs, targetUnit.id, {
        id: skill.debuff.id,
        name: skill.debuff.name,
        bonusDamageTaken: skill.debuff.bonusDamageTaken,
        remainingRounds: skill.debuff.durationRounds,
      });
      debuffAppliedToIds.push(targetUnit.id);
    }

    const nextUnits = syncUnitsWithStatuses(
      res.state.units,
      nextDebuffs,
      workingSession.buffsByUnitId
    );
    const nextCombat: CombatState = {
      ...res.state,
      units: nextUnits,
      bindingState: nextBinding,
    };

    const entries: string[] = [];
    if (!res.result.hit) {
      entries.push(`${caster.name}'s ${skill.name} missed ${targetUnit.name}.`);
    } else {
      const critTag = res.result.critical ? " (CRIT!)" : "";
      entries.push(
        `${caster.name}'s ${skill.name} hit ${targetUnit.name} for ${res.result.finalDamage} dmg${critTag}.`
      );
      if (debuffAppliedToIds.length > 0 && skill.debuff) {
        entries.push(`${targetUnit.name} is ${skill.debuff.name}!`);
      }
      if (res.result.killed) {
        entries.push(`${targetUnit.name} fell!`);
      }
    }

    let zoneCleared = workingSession.zoneCleared;
    let zoneClearReason = workingSession.zoneClearReason;
    if (res.outcome === "victory" && !zoneCleared) {
      zoneCleared = true;
      zoneClearReason = "guards_defeated";
      entries.push(
        "Foundry guards defeated! Reach the eastern gate or save your progress."
      );
    } else if (res.outcome === "defeat") {
      entries.push(
        `Your ${workingSession.playerClassName} fell. Load a save or start a New Game.`
      );
    }

    const nextFacing = !positionsEqual(caster.position, targetUnit.position)
      ? {
          ...workingSession.facingByUnitId,
          [caster.id]: computeFacing(caster.position, targetUnit.position),
        }
      : workingSession.facingByUnitId;

    const rewarded = applyKillAndClearRewards(
      {
        ...workingSession,
        combat: nextCombat,
        facingByUnitId: nextFacing,
        cooldownsByUnitId: setCooldown(workingSession.cooldownsByUnitId),
        debuffsByUnitId: nextDebuffs,
        zoneCleared,
        zoneClearReason,
      },
      res.result.killed ? [targetUnit] : [],
      res.outcome,
      itemCatalog,
      questCatalog
    );

    return {
      ok: true,
      skill,
      effect: {
        vfx: skill.vfx,
        casterPosition: { x: caster.position.x, y: caster.position.y },
        targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
        hits: [res.result],
        heal: null,
        debuffAppliedToIds,
        buffAppliedToIds: [],
        outcome: res.outcome,
      },
      session: {
        ...rewarded.session,
        log: appendLog(workingSession.log, ...entries, ...rewarded.logEntries),
      },
    };
  }

  // tile_aoe
  let center: Position;
  if ("position" in target) {
    center = { x: target.position.x, y: target.position.y };
  } else {
    const unitTarget = workingSession.combat.units.find(
      (u) => u.id === target.unitId
    );
    if (!unitTarget) {
      return fail("UNIT_NOT_FOUND", "Target unit not found");
    }
    center = { x: unitTarget.position.x, y: unitTarget.position.y };
  }

  const res = attackArea(
    workingSession.combat,
    casterId,
    center,
    skill.aoeRadius,
    {
      type: skill.damageType ?? "arcane",
      damage: skill.damage!,
      range: skill.range,
      apCost: skill.apCost,
      ignoresWalls: !skill.requiresLoS,
      hostileOnly: true,
    }
  );
  if (!res.ok) {
    return res;
  }

  let nextBinding = res.state.bindingState;
  if (caster.faction === "player" && skill.sbCost > 0) {
    const spent = spendSoulBreath(nextBinding, skill.sbCost);
    if (!spent.ok) {
      return spent;
    }
    nextBinding = spent.state;
  }

  let nextDebuffs = workingSession.debuffsByUnitId;
  const debuffAppliedToIds: string[] = [];
  const entries: string[] = [];

  if (res.results.length === 0) {
    entries.push(`${caster.name} cast ${skill.name}, catching no hostiles.`);
  } else {
    for (const hit of res.results) {
      const targetName =
        workingSession.combat.units.find((u) => u.id === hit.targetId)?.name ??
        hit.targetId;
      if (!hit.hit) {
        entries.push(`${skill.name} missed ${targetName}.`);
        continue;
      }
      const critTag = hit.critical ? " (CRIT!)" : "";
      entries.push(
        `${caster.name}'s ${skill.name} struck ${targetName} for ${hit.finalDamage} dmg${critTag}.`
      );
      if (!hit.killed && skill.debuff) {
        nextDebuffs = applyDebuffToUnit(nextDebuffs, hit.targetId, {
          id: skill.debuff.id,
          name: skill.debuff.name,
          bonusDamageTaken: skill.debuff.bonusDamageTaken,
          remainingRounds: skill.debuff.durationRounds,
        });
        debuffAppliedToIds.push(hit.targetId);
        entries.push(`${targetName} is ${skill.debuff.name}!`);
      }
      if (hit.killed) {
        entries.push(`${targetName} fell!`);
      }
    }
  }

  let zoneCleared = workingSession.zoneCleared;
  let zoneClearReason = workingSession.zoneClearReason;
  if (res.outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    entries.push(
      "Foundry guards defeated! Reach the eastern gate or save your progress."
    );
  } else if (res.outcome === "defeat") {
    entries.push("Your Artificer fell. Load a save or start a New Game.");
  }

  const nextUnits = syncUnitsWithStatuses(
    res.state.units,
    nextDebuffs,
    workingSession.buffsByUnitId
  );
  const nextCombat: CombatState = {
    ...res.state,
    units: nextUnits,
    bindingState: nextBinding,
  };
  const nextFacing = !positionsEqual(caster.position, center)
    ? {
        ...workingSession.facingByUnitId,
        [caster.id]: computeFacing(caster.position, center),
      }
    : workingSession.facingByUnitId;

  const killedUnits = res.results
    .filter((hit) => hit.killed)
    .map((hit) => workingSession.combat.units.find((u) => u.id === hit.targetId))
    .filter((u): u is Combatant => u !== undefined);

  const rewarded = applyKillAndClearRewards(
    {
      ...workingSession,
      combat: nextCombat,
      facingByUnitId: nextFacing,
      cooldownsByUnitId: setCooldown(workingSession.cooldownsByUnitId),
      debuffsByUnitId: nextDebuffs,
      zoneCleared,
      zoneClearReason,
    },
    killedUnits,
    res.outcome,
    itemCatalog,
    questCatalog
  );

  return {
    ok: true,
    skill,
    effect: {
      vfx: skill.vfx,
      casterPosition: { x: caster.position.x, y: caster.position.y },
      targetPosition: center,
      hits: res.results,
      heal: null,
      debuffAppliedToIds,
      buffAppliedToIds: [],
      outcome: res.outcome,
    },
    session: {
      ...rewarded.session,
      log: appendLog(workingSession.log, ...entries, ...rewarded.logEntries),
    },
  };
}

export function moveUnitInSession(
  session: GameSessionState,
  unitId: string,
  destination: Position
): SessionResult {
  if (!isInBounds(session.combat.grid, destination)) {
    return fail("OUT_OF_BOUNDS", "Destination is out of bounds");
  }

  const npcBlocking = session.npcs.some((npc) =>
    positionsEqual(npc.position, destination)
  );
  if (npcBlocking) {
    return fail("TILE_BLOCKED", "An NPC is standing there");
  }

  const propBlocking = getSolidPropPositions(session).some((pos) =>
    positionsEqual(pos, destination)
  );
  if (propBlocking) {
    return fail("TILE_BLOCKED", "A dungeon fixture is blocking that tile");
  }

  const prevUnit = session.combat.units.find((u) => u.id === unitId);
  const patchedGrid = createGridMap(
    session.combat.grid.width,
    session.combat.grid.height,
    [
      ...session.combat.grid.tiles.flatMap((row, y) =>
        row.flatMap((tile, x) => (tile === "wall" ? [{ x, y }] : []))
      ),
      ...getNpcPositions(session),
      ...getSolidPropPositions(session),
    ]
  );

  const moveResult = moveUnit(
    { ...session.combat, grid: patchedGrid },
    unitId,
    destination
  );
  if (!moveResult.ok) {
    return moveResult;
  }

  const unit = moveResult.state.units.find((item) => item.id === unitId)!;
  const reachedExit =
    unit.isPlayer === true && positionsEqual(unit.position, session.exitTile);
  const zoneCleared = session.zoneCleared || reachedExit;
  const zoneClearReason =
    session.zoneClearReason ?? (reachedExit ? "exit_reached" : null);

  const entries: string[] = [];
  if (moveResult.apSpent > 0) {
    entries.push(
      `${unit.name} moved ${moveResult.apSpent} tile${moveResult.apSpent === 1 ? "" : "s"}.`
    );
  }
  if (reachedExit && !session.zoneCleared) {
    entries.push(
      "Reached the Foundry Exit Gate! Zone cleared — save or keep exploring."
    );
  }

  const nextFacing =
    prevUnit && !positionsEqual(prevUnit.position, destination)
      ? {
          ...session.facingByUnitId,
          [unitId]: computeFacing(prevUnit.position, destination),
        }
      : session.facingByUnitId;

  return {
    ok: true,
    session: recomputeFogOfWar({
      ...session,
      combat: {
        ...moveResult.state,
        grid: session.combat.grid,
      },
      facingByUnitId: nextFacing,
      zoneCleared,
      zoneClearReason,
      log: appendLog(session.log, ...entries),
    }),
  };
}

export function attackUnitInSession(
  session: GameSessionState,
  attackerId: string,
  targetId: string,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult {
  const attacker = session.combat.units.find((u) => u.id === attackerId);
  const target = session.combat.units.find((u) => u.id === targetId);
  const combatSession =
    session.mode === "exploration"
      ? { ...session, mode: "combat" as const, combat: refreshPlayerSideAp(session.combat) }
      : session;

  const res = attackUnit(combatSession.combat, attackerId, targetId);
  if (!res.ok) {
    return res;
  }

  const entries: string[] = [];
  const aName = attacker?.name ?? attackerId;
  const tName = target?.name ?? targetId;

  if (!res.result.hit) {
    entries.push(`${aName} missed ${tName}.`);
  } else {
    const critTag = res.result.critical ? " (CRIT!)" : "";
    entries.push(
      `${aName} hit ${tName} for ${res.result.finalDamage} dmg${critTag}.`
    );
    if (res.result.killed) {
      entries.push(`${tName} fell!`);
      if (res.result.releasedBoundInstanceId) {
        entries.push(
          `Soul-Breath capacity unlocked from ${tName} (must regenerate).`
        );
      }
    }
  }

  let zoneCleared = combatSession.zoneCleared;
  let zoneClearReason = combatSession.zoneClearReason;
  if (res.outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    entries.push(
      "Foundry guards defeated! Reach the eastern gate or save your progress."
    );
  } else if (res.outcome === "defeat") {
    entries.push("Your Artificer fell. Load a save or start a New Game.");
  }

  const nextFacing =
    attacker && target
      ? {
          ...combatSession.facingByUnitId,
          [attackerId]: computeFacing(attacker.position, target.position),
        }
      : combatSession.facingByUnitId;

  const rewarded = applyKillAndClearRewards(
    {
      ...combatSession,
      combat: res.state,
      facingByUnitId: nextFacing,
      zoneCleared,
      zoneClearReason,
    },
    res.result.killed && target ? [target] : [],
    res.outcome,
    itemCatalog,
    questCatalog
  );

  return {
    ok: true,
    session: {
      ...rewarded.session,
      log: appendLog(combatSession.log, ...entries, ...rewarded.logEntries),
    },
  };
}

export function openPedestalInSession(
  session: GameSessionState,
  propId: string
): SessionResult {
  const prop = session.props.find(
    (item) => item.id === propId && item.type === "vial_pedestal"
  );
  if (!prop) {
    return fail("PEDESTAL_NOT_FOUND", `Pedestal "${propId}" not found`);
  }

  const flagId = prop.flagId ?? PEDESTAL_DEFAULT_FLAG;
  if (session.factions.flags[flagId] === true) {
    return fail("ALREADY_DRAINED", "This Forbidden Vial pedestal is already drained.");
  }

  return {
    ok: true,
    session: {
      ...session,
      activePedestal: {
        propId: prop.id,
        flagId,
        label: prop.label ?? "Forbidden Vial Pedestal",
      },
    },
  };
}

export function drinkVialPedestalInSession(
  session: GameSessionState,
  factionCatalog: FactionCatalog,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog
): SessionResult {
  if (!session.activePedestal) {
    return fail("NO_ACTIVE_PEDESTAL", "No Forbidden Vial pedestal is open");
  }

  const { flagId } = session.activePedestal;
  if (session.factions.flags[flagId] === true) {
    return fail("ALREADY_DRAINED", "This Forbidden Vial pedestal is already drained.");
  }

  const raised = setMaxSoulBreath(
    session.combat.bindingState,
    session.combat.bindingState.maxSoulBreath + PEDESTAL_SOUL_BREATH_BONUS
  );
  if (!raised.ok) {
    return raised;
  }
  const restored = restoreSoulBreath(raised.state, PEDESTAL_SOUL_BREATH_BONUS);

  const corruptRes = changeCorruption(
    session.factions,
    PEDESTAL_CORRUPTION_GAIN
  );
  if (!corruptRes.ok) {
    return corruptRes;
  }

  const repRes = changeReputation(
    corruptRes.state,
    factionCatalog,
    "crowns_vigil",
    PEDESTAL_VIGIL_REP_PENALTY,
    { applySpillover: false }
  );
  if (!repRes.ok) {
    return repRes;
  }

  const flagged = setWorldFlag(repRes.state, flagId, true);
  if (!flagged.ok) {
    return flagged;
  }

  let nextSession: GameSessionState = {
    ...session,
    combat: {
      ...session.combat,
      bindingState: restored.ok ? restored.state : raised.state,
    },
    factions: flagged.state,
    activePedestal: null,
    log: appendLog(
      session.log,
      "You unseal the dark glass and drink. Cold ash widens your lungs (+40 Max Soul-Breath, +25 Corruption, -15 Crown's Vigil).",
      "The pedestal flickers once, then goes dim."
    ),
  };

  if (questCatalog) {
    nextSession = evaluateQuests(nextSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    session: nextSession,
  };
}

export function closePedestalInSession(
  session: GameSessionState
): GameSessionState {
  return {
    ...session,
    activePedestal: null,
  };
}

export function getChestFlagId(prop: Pick<ZoneProp, "id" | "flagId">): string {
  return prop.flagId ?? `chest_opened_${prop.id}`;
}

export function openLootChest(
  session: GameSessionState,
  propId: string,
  itemCatalog: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly itemsLooted: readonly InventoryEntry[];
  readonly goldLooted: number;
}> {
  const prop = session.props.find(
    (item) => item.id === propId && item.type === "chest"
  );
  if (!prop) {
    return fail("CHEST_NOT_FOUND", `Loot chest "${propId}" not found.`);
  }

  const flagId = getChestFlagId(prop);
  if (session.factions.flags[flagId] === true) {
    return fail("ALREADY_OPENED", "This chest has already been looted.");
  }

  const flagged = setWorldFlag(session.factions, flagId, true);
  if (!flagged.ok) {
    return flagged;
  }

  let inventory = session.inventory;
  const itemsLooted: InventoryEntry[] = [];
  const lootNames: string[] = [];
  const goldLooted = Math.max(0, prop.gold ?? 0);

  if (goldLooted > 0) {
    lootNames.push(`${goldLooted} Gold`);
  }

  for (const entry of prop.loot ?? []) {
    if (!Object.hasOwn(itemCatalog, entry.itemId)) continue;
    inventory = addItemToInventory(inventory, entry.itemId, entry.quantity);
    itemsLooted.push({ itemId: entry.itemId, quantity: entry.quantity });
    const itemName = itemCatalog[entry.itemId].name;
    lootNames.push(entry.quantity > 1 ? `${itemName} ×${entry.quantity}` : itemName);
  }

  const label = prop.label ?? "Supply Chest";
  const logLine =
    lootNames.length > 0
      ? `Opened ${label}: found ${lootNames.join(", ")}.`
      : `Opened ${label}: empty.`;

  let nextSession: GameSessionState = {
    ...session,
    factions: flagged.state,
    gold: session.gold + goldLooted,
    inventory,
    log: appendLog(session.log, logLine),
  };
  if (questCatalog) {
    nextSession = evaluateQuests(nextSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    itemsLooted,
    goldLooted,
    session: nextSession,
  };
}

export interface MerchantStockEntry {
  readonly item: ItemDefinition;
  readonly price: number;
  readonly unlimited: boolean;
}

function playerOwnsOrEquipped(
  session: GameSessionState,
  itemId: string
): boolean {
  if (getItemQuantity(session.inventory, itemId) > 0) {
    return true;
  }
  return (
    session.equippedItemIds.weapon === itemId ||
    session.equippedItemIds.armor === itemId ||
    session.equippedItemIds.relic === itemId
  );
}

export function getMerchantStock(
  session: GameSessionState,
  itemCatalog: ItemCatalog
): readonly MerchantStockEntry[] {
  const stock: MerchantStockEntry[] = [];
  for (const potionId of MERCHANT_POTION_IDS) {
    if (!Object.hasOwn(itemCatalog, potionId)) continue;
    const item = itemCatalog[potionId];
    stock.push({ item, price: item.value, unlimited: true });
  }
  for (const gearId of MERCHANT_GEAR_IDS) {
    if (!Object.hasOwn(itemCatalog, gearId)) continue;
    if (playerOwnsOrEquipped(session, gearId)) continue;
    const item = itemCatalog[gearId];
    stock.push({ item, price: item.value, unlimited: false });
  }
  return stock;
}

export function buyMerchantItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly cost: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot trade while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail("NOT_EXPLORATION_MODE", "Trading is only available in Peace Mode.");
  }
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  const isPotion = MERCHANT_POTION_IDS.includes(itemId);
  const isGear = MERCHANT_GEAR_IDS.includes(itemId);
  if (!isPotion && !isGear) {
    return fail("NOT_FOR_SALE", `${item.name} is not stocked by the merchant.`);
  }
  if (isGear && playerOwnsOrEquipped(session, itemId)) {
    return fail("ALREADY_OWNED", `You already own ${item.name}.`);
  }
  if (session.gold < item.value) {
    return fail(
      "INSUFFICIENT_GOLD",
      `Need ${item.value} Gold (${session.gold} Gold carried).`
    );
  }

  return {
    ok: true,
    cost: item.value,
    session: {
      ...session,
      gold: session.gold - item.value,
      inventory: addItemToInventory(session.inventory, itemId, 1),
      log: appendLog(
        session.log,
        `Bought ${item.name} for ${item.value} Gold.`
      ),
    },
  };
}

export function sellInventoryItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly goldEarned: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot trade while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail("NOT_EXPLORATION_MODE", "Trading is only available in Peace Mode.");
  }
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    const isEquipped =
      session.equippedItemIds.weapon === itemId ||
      session.equippedItemIds.armor === itemId ||
      session.equippedItemIds.relic === itemId;
    return isEquipped
      ? fail("ITEM_EQUIPPED", `Unequip ${item.name} before selling it.`)
      : fail("ITEM_NOT_OWNED", `You do not carry ${item.name}.`);
  }

  const goldEarned = getItemSellValue(item);
  return {
    ok: true,
    goldEarned,
    session: {
      ...session,
      gold: session.gold + goldEarned,
      inventory: removeItemFromInventory(session.inventory, itemId, 1),
      log: appendLog(session.log, `Sold ${item.name} for ${goldEarned} Gold.`),
    },
  };
}

export function spendAttributePoint(
  session: GameSessionState,
  attrKey: AttributeKey
): SessionResult {
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot spend attribute points while defeated.");
  }
  if (session.unspentAttributePoints <= 0) {
    return fail("NO_ATTRIBUTE_POINTS", "No unspent Attribute Points available.");
  }

  const nextAttributes: AttributeAllocation = {
    ...session.attributes,
    [attrKey]: session.attributes[attrKey] + 1,
  };
  let nextUnits = session.combat.units;
  let nextBinding = session.combat.bindingState;
  let nextSkills = session.skills;
  let message = "";

  if (attrKey === "vitality") {
    nextUnits = nextUnits.map((u) =>
      u.isPlayer
        ? {
            ...u,
            maxHp: u.maxHp + VITALITY_HP_PER_POINT,
            hp: u.hp + VITALITY_HP_PER_POINT,
          }
        : u
    );
    message = `Vitality increased (+${VITALITY_HP_PER_POINT} Max HP).`;
  } else if (attrKey === "soulBreath") {
    const raised = setMaxSoulBreath(
      nextBinding,
      nextBinding.maxSoulBreath + SOUL_BREATH_PER_POINT
    );
    if (!raised.ok) return raised;
    const restored = restoreSoulBreath(raised.state, SOUL_BREATH_PER_POINT);
    nextBinding = restored.ok ? restored.state : raised.state;
    message = `Soul-Breath increased (+${SOUL_BREATH_PER_POINT} Max Breath).`;
  } else if (attrKey === "power") {
    nextUnits = nextUnits.map((u) =>
      u.isPlayer
        ? {
            ...u,
            bonusDamage: (u.bonusDamage ?? 0) + POWER_DAMAGE_PER_POINT,
          }
        : u
    );
    message = `Power increased (+${POWER_DAMAGE_PER_POINT} Attack & Spell Damage).`;
  } else if (attrKey === "guile") {
    nextSkills = {
      ...nextSkills,
      persuasion: (nextSkills.persuasion ?? BASE_PERSUASION_SKILL) + GUILE_CHECK_BONUS_PER_POINT,
      lore: (nextSkills.lore ?? BASE_LORE_SKILL) + GUILE_CHECK_BONUS_PER_POINT,
    };
    message = `Guile increased (+${GUILE_CHECK_BONUS_PER_POINT} Persuasion & Lore).`;
  } else {
    return fail("INVALID_ATTRIBUTE", `Unknown attribute: "${String(attrKey)}"`);
  }

  return {
    ok: true,
    session: {
      ...session,
      attributes: nextAttributes,
      unspentAttributePoints: session.unspentAttributePoints - 1,
      combat: {
        ...session.combat,
        units: nextUnits,
        bindingState: nextBinding,
      },
      skills: nextSkills,
      log: appendLog(session.log, message),
    },
  };
}

function applyEquipmentDelta(
  session: GameSessionState,
  oldItem: EquipmentItem | null,
  newItem: EquipmentItem | null
): SessionResult<{
  readonly combat: CombatState;
  readonly combatBreathRegen: number;
  readonly skills: Readonly<Record<string, number>>;
}> {
  const dmgDelta = (newItem?.bonuses.damage ?? 0) - (oldItem?.bonuses.damage ?? 0);
  const armorDelta = (newItem?.bonuses.armor ?? 0) - (oldItem?.bonuses.armor ?? 0);
  const hpDelta = (newItem?.bonuses.maxHp ?? 0) - (oldItem?.bonuses.maxHp ?? 0);
  const breathDelta =
    (newItem?.bonuses.maxSoulBreath ?? 0) - (oldItem?.bonuses.maxSoulBreath ?? 0);
  const regenDelta =
    (newItem?.bonuses.combatBreathRegen ?? 0) - (oldItem?.bonuses.combatBreathRegen ?? 0);
  const guileDelta = (newItem?.bonuses.guile ?? 0) - (oldItem?.bonuses.guile ?? 0);

  const nextUnits = session.combat.units.map((u) => {
    if (!u.isPlayer) return u;
    const nextMaxHp = Math.max(1, u.maxHp + hpDelta);
    const nextHp = Math.max(1, Math.min(u.hp, nextMaxHp));
    return {
      ...u,
      maxHp: nextMaxHp,
      hp: nextHp,
      armor: Math.max(0, (u.armor ?? 0) + armorDelta),
      bonusDamage: Math.max(0, (u.bonusDamage ?? 0) + dmgDelta),
    };
  });

  const nextMaxBreath = Math.max(
    0,
    session.combat.bindingState.maxSoulBreath + breathDelta
  );
  const breathRes = setMaxSoulBreath(session.combat.bindingState, nextMaxBreath);
  if (!breathRes.ok) {
    return breathRes;
  }

  const nextSkills =
    guileDelta !== 0
      ? {
          ...session.skills,
          persuasion: Math.max(
            0,
            (session.skills.persuasion ?? BASE_PERSUASION_SKILL) + guileDelta
          ),
          lore: Math.max(0, (session.skills.lore ?? BASE_LORE_SKILL) + guileDelta),
        }
      : session.skills;

  return {
    ok: true,
    combat: {
      ...session.combat,
      units: nextUnits,
      bindingState: breathRes.state,
    },
    combatBreathRegen: Math.max(0, session.combatBreathRegen + regenDelta),
    skills: nextSkills,
  };
}

export function equipItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult {
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (item.kind !== "equipment") {
    return fail("NOT_EQUIPPABLE", `${item.name} cannot be equipped.`);
  }
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    return fail("ITEM_NOT_OWNED", `You do not carry ${item.name}.`);
  }
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot change equipment while defeated.");
  }

  const prevId = session.equippedItemIds[item.slot];
  if (prevId === itemId) {
    return { ok: true, session };
  }
  const prevDef =
    prevId && Object.hasOwn(itemCatalog, prevId) ? itemCatalog[prevId] : null;
  const oldEquip = prevDef && prevDef.kind === "equipment" ? prevDef : null;

  const deltaRes = applyEquipmentDelta(session, oldEquip, item);
  if (!deltaRes.ok) {
    return deltaRes;
  }

  let nextInventory = removeItemFromInventory(session.inventory, itemId, 1);
  if (prevId) {
    nextInventory = addItemToInventory(nextInventory, prevId, 1);
  }

  let nextSession: GameSessionState = {
    ...session,
    inventory: nextInventory,
    equippedItemIds: {
      ...session.equippedItemIds,
      [item.slot]: itemId,
    },
    combat: deltaRes.combat,
    combatBreathRegen: deltaRes.combatBreathRegen,
    skills: deltaRes.skills,
    log: appendLog(
      session.log,
      `Equipped ${item.name} (${formatItemBonusSummary(item)}).`
    ),
  };
  if (questCatalog) {
    nextSession = evaluateQuests(nextSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    session: nextSession,
  };
}

export function unequipSlot(
  session: GameSessionState,
  slot: EquipmentSlot,
  itemCatalog: ItemCatalog
): SessionResult {
  const prevId = session.equippedItemIds[slot];
  if (!prevId) {
    return fail("SLOT_EMPTY", `No ${slot} is currently equipped.`);
  }
  const prevDef = Object.hasOwn(itemCatalog, prevId) ? itemCatalog[prevId] : null;
  const oldEquip = prevDef && prevDef.kind === "equipment" ? prevDef : null;

  const deltaRes = applyEquipmentDelta(session, oldEquip, null);
  if (!deltaRes.ok) {
    return deltaRes;
  }

  return {
    ok: true,
    session: {
      ...session,
      inventory: addItemToInventory(session.inventory, prevId, 1),
      equippedItemIds: {
        ...session.equippedItemIds,
        [slot]: null,
      },
      combat: deltaRes.combat,
      combatBreathRegen: deltaRes.combatBreathRegen,
      skills: deltaRes.skills,
      log: appendLog(
        session.log,
        `Unequipped ${oldEquip?.name ?? prevId}.`
      ),
    },
  };
}

export function usePotion(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly healedHp: number;
  readonly restoredBreath: number;
}> {
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (item.kind !== "consumable") {
    return fail("NOT_CONSUMABLE", `${item.name} cannot be drunk.`);
  }
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    return fail("OUT_OF_STOCK", `No ${item.name} remaining.`);
  }

  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot use potions while defeated.");
  }

  const outcome = getCombatOutcome(session.combat);
  if (session.mode === "combat") {
    if (outcome !== "ongoing") {
      return fail("COMBAT_ENDED", "Cannot use potions after combat ends.");
    }
    if (session.combat.activeSide !== "player") {
      return fail("NOT_PLAYERS_TURN", "Cannot use potions during the enemy turn.");
    }
  }

  const apCost =
    session.mode === "combat"
      ? item.effect.combatApCost
      : item.effect.explorationApCost;
  if (session.mode === "combat" && player.currentAp < apCost) {
    return fail(
      "INSUFFICIENT_AP",
      `Need ${apCost} AP to drink ${item.name} (${player.currentAp} AP left).`
    );
  }

  const missingHp = Math.max(0, player.maxHp - player.hp);
  const effectiveMax = getEffectiveMaxSoulBreath(session.combat.bindingState);
  const missingBreath = Math.max(
    0,
    effectiveMax - session.combat.bindingState.currentSoulBreath
  );
  const canHeal = item.effect.healHp > 0 && missingHp > 0;
  const canRestoreBreath = item.effect.restoreSoulBreath > 0 && missingBreath > 0;

  if (!canHeal && !canRestoreBreath) {
    const label =
      item.effect.healHp > 0 && item.effect.restoreSoulBreath === 0
        ? "Health is already full."
        : "Available Soul-Breath is already full.";
    return fail("ALREADY_FULL", label);
  }

  let healedHp = 0;
  let restoredBreath = 0;
  let nextBinding = session.combat.bindingState;

  if (canRestoreBreath) {
    const restored = restoreSoulBreath(nextBinding, item.effect.restoreSoulBreath);
    if (restored.ok) {
      nextBinding = restored.state;
      restoredBreath = restored.restored;
    }
  }

  const nextUnits = session.combat.units.map((u) => {
    if (!u.isPlayer) return u;
    const nextHp = canHeal
      ? Math.min(u.maxHp, u.hp + item.effect.healHp)
      : u.hp;
    healedHp = nextHp - u.hp;
    return {
      ...u,
      hp: nextHp,
      currentAp: session.mode === "combat" ? u.currentAp - apCost : u.currentAp,
    };
  });

  const parts: string[] = [];
  if (healedHp > 0) parts.push(`+${healedHp} HP`);
  if (restoredBreath > 0) parts.push(`+${restoredBreath} Soul-Breath`);
  if (apCost > 0) parts.push(`${apCost} AP`);

  return {
    ok: true,
    healedHp,
    restoredBreath,
    session: {
      ...session,
      inventory: removeItemFromInventory(session.inventory, itemId, 1),
      combat: {
        ...session.combat,
        units: nextUnits,
        bindingState: nextBinding,
      },
      log: appendLog(
        session.log,
        `Drank ${item.name} (${parts.join(", ")}).`
      ),
    },
  };
}

export function startDialogueInSession(
  session: GameSessionState,
  npcId: string,
  dialogueCatalog: DialogueCatalog
): SessionResult {
  const npc = session.npcs.find((item) => item.id === npcId);
  if (!npc) {
    return fail("NPC_NOT_FOUND", `NPC "${npcId}" not found`);
  }
  if (!Object.hasOwn(dialogueCatalog, npc.dialogueId)) {
    return fail(
      "DIALOGUE_NOT_FOUND",
      `Dialogue "${npc.dialogueId}" not found`
    );
  }

  const tree = dialogueCatalog[npc.dialogueId];
  return {
    ok: true,
    session: {
      ...session,
      activeDialogue: {
        dialogueId: tree.id,
        npcId: npc.id,
        nodeId: tree.startNodeId,
      },
    },
  };
}

export function chooseDialogueOptionInSession(
  session: GameSessionState,
  choiceId: string,
  dialogueCatalog: DialogueCatalog,
  factionCatalog: FactionCatalog,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly shifts: readonly ReputationShift[];
  readonly skillCheckResult: SkillCheckOutcome | null;
}> {
  if (!session.activeDialogue) {
    return fail("NO_ACTIVE_DIALOGUE", "No dialogue is currently open");
  }

  const tree = dialogueCatalog[session.activeDialogue.dialogueId];
  if (!tree) {
    return fail("DIALOGUE_NOT_FOUND", "Active dialogue tree not found");
  }

  const prevVial = session.factions.flags.vial_accepted === true;
  const prevKey = session.factions.flags.veylan_key === true;

  const choiceRes = selectDialogueChoice(
    tree,
    session.activeDialogue.nodeId,
    choiceId,
    {
      factionState: session.factions,
      skills: session.skills,
      rngState: session.combat.rngState,
    },
    factionCatalog
  );
  if (!choiceRes.ok) {
    return choiceRes;
  }

  let nextCombat: CombatState = {
    ...session.combat,
    rngState: choiceRes.rngState,
  };
  const entries: string[] = [];

  if (choiceRes.skillCheckResult) {
    const sc = choiceRes.skillCheckResult;
    entries.push(
      `${sc.skill} check (${sc.chancePercent}% ${sc.likelihood.replace("_", " ")}): ${sc.outcome.toUpperCase()}!`
    );
  }

  for (const shift of choiceRes.shifts) {
    const sign = shift.delta >= 0 ? "+" : "";
    const tag = shift.spillover ? " (rival spillover)" : "";
    entries.push(
      `${factionCatalog[shift.factionId]?.name ?? shift.factionId}: ${sign}${shift.delta}${tag}`
    );
  }

  if (!prevVial && choiceRes.factionState.flags.vial_accepted === true) {
    const raised = setMaxSoulBreath(
      nextCombat.bindingState,
      nextCombat.bindingState.maxSoulBreath + FORBIDDEN_VIAL_SOUL_BREATH_BONUS
    );
    if (raised.ok) {
      const restored = restoreSoulBreath(
        raised.state,
        FORBIDDEN_VIAL_SOUL_BREATH_BONUS
      );
      nextCombat = {
        ...nextCombat,
        bindingState: restored.ok ? restored.state : raised.state,
      };
      entries.push(
        `Forbidden Vial surged: +${FORBIDDEN_VIAL_SOUL_BREATH_BONUS} Max Soul-Breath, +25 Corruption, Crown's Vigil is locked hostile!`
      );
    }
  }

  if (!prevKey && choiceRes.factionState.flags.veylan_key === true) {
    nextCombat = {
      ...nextCombat,
      units: nextCombat.units.map((unit) =>
        unit.faction === "enemy" && unit.hp > 0
          ? {
              ...unit,
              armor: 0,
              hp: Math.max(1, unit.hp - VEYLAN_KEY_HP_PENALTY),
            }
          : unit
      ),
    };
    entries.push(
      `Veylan's cipher rattled the wardens: guard armor stripped and -${VEYLAN_KEY_HP_PENALTY} HP!`
    );
  }

  let nextSession: GameSessionState = {
    ...session,
    combat: nextCombat,
    factions: choiceRes.factionState,
    activeDialogue: {
      ...session.activeDialogue,
      nodeId: choiceRes.nextNodeId,
    },
    log: appendLog(session.log, ...entries),
  };

  if (questCatalog) {
    nextSession = evaluateQuests(nextSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    shifts: choiceRes.shifts,
    skillCheckResult: choiceRes.skillCheckResult,
    session: nextSession,
  };
}

export function closeDialogueInSession(
  session: GameSessionState
): GameSessionState {
  return {
    ...session,
    activeDialogue: null,
  };
}

function tryAttackClosestTarget(
  session: GameSessionState,
  enemyId: string
): GameSessionState | null {
  const enemy = session.combat.units.find((u) => u.id === enemyId);
  if (!enemy || enemy.hp <= 0) {
    return null;
  }
  const apCost = enemy.attack.apCost ?? 5;
  if (enemy.currentAp < apCost) {
    return null;
  }

  const targets = session.combat.units
    .filter((target) => target.faction === "player" && target.hp > 0)
    .filter(
      (target) =>
        manhattanDistance(enemy.position, target.position) <= enemy.attack.range
    )
    .filter(
      (target) =>
        Boolean(enemy.attack.ignoresWalls) ||
        hasLineOfSight(session.combat.grid, enemy.position, target.position)
    )
    .sort(
      (a, b) =>
        manhattanDistance(enemy.position, a.position) -
          manhattanDistance(enemy.position, b.position) || a.hp - b.hp
    );

  if (targets.length === 0) {
    return null;
  }

  const hit = attackUnitInSession(session, enemy.id, targets[0].id);
  return hit.ok ? hit.session : null;
}

export function runEnemyTurn(session: GameSessionState): SessionResult {
  if (getCombatOutcome(session.combat) !== "ongoing") {
    return fail("COMBAT_ENDED", "Combat has already ended");
  }
  if (session.mode !== "combat") {
    return fail("NOT_COMBAT_MODE", "Switch to Combat Mode before ending turn");
  }
  if (session.combat.activeSide !== "player") {
    return fail("NOT_PLAYERS_TURN", "Already on enemy turn");
  }

  const startedEnemy = endTurn(session.combat);
  if (!startedEnemy.ok) {
    return startedEnemy;
  }

  let current: GameSessionState = {
    ...session,
    combat: startedEnemy.state,
    activeDialogue: null,
  };

  const enemyIds = current.combat.units
    .filter((u) => u.faction === "enemy" && u.hp > 0)
    .map((u) => u.id);

  for (const enemyId of enemyIds) {
    if (getCombatOutcome(current.combat) !== "ongoing") {
      break;
    }

    const immediateAttack = tryAttackClosestTarget(current, enemyId);
    if (immediateAttack) {
      current = immediateAttack;
      continue;
    }

    const enemy = current.combat.units.find((u) => u.id === enemyId);
    if (!enemy || enemy.hp <= 0 || enemy.currentAp <= 0) {
      continue;
    }

    // Only enemies within extended awareness range (12 tiles or already visible) march in
    const livingTargets = current.combat.units.filter(
      (u) => u.faction === "player" && u.hp > 0
    );
    const closestDist = livingTargets.reduce(
      (best, t) => Math.min(best, manhattanDistance(enemy.position, t.position)),
      Number.POSITIVE_INFINITY
    );
    const visibleToPlayer =
      (current.fog[enemy.position.y]?.[enemy.position.x] ?? 0) === 2;
    if (!visibleToPlayer && closestDist > 12) {
      continue;
    }

    const blocked = getBlockedPositions(current, enemy.id);
    const dirs: readonly Position[] = [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
    ];

    let bestPath: readonly Position[] | null = null;
    for (const target of livingTargets) {
      for (const dir of dirs) {
        const goal = {
          x: target.position.x + dir.x,
          y: target.position.y + dir.y,
        };
        if (!isWalkable(current.combat.grid, goal)) {
          continue;
        }
        const path = findShortestPath(
          current.combat.grid,
          enemy.position,
          goal,
          blocked
        );
        if (path && (bestPath === null || path.length < bestPath.length)) {
          bestPath = path;
        }
      }
    }

    if (bestPath && bestPath.length > 0) {
      const steps = Math.min(enemy.currentAp, bestPath.length);
      const stepDest = bestPath[steps - 1];
      const moved = moveUnitInSession(current, enemy.id, stepDest);
      if (moved.ok) {
        current = moved.session;
      }
    }

    const postMoveAttack = tryAttackClosestTarget(current, enemyId);
    if (postMoveAttack) {
      current = postMoveAttack;
    }
  }

  if (getCombatOutcome(current.combat) === "ongoing") {
    const backToPlayer = endTurn(current.combat);
    if (backToPlayer.ok) {
      const regenRes = restoreSoulBreath(
        backToPlayer.state.bindingState,
        current.combatBreathRegen
      );
      const nextBinding = regenRes.ok
        ? regenRes.state
        : backToPlayer.state.bindingState;
      const nextCooldowns = tickCooldowns(current.cooldownsByUnitId);
      const nextDebuffs = tickDebuffs(
        current.debuffsByUnitId,
        backToPlayer.state.units
      );
      const nextBuffs = tickBuffs(
        current.buffsByUnitId,
        backToPlayer.state.units
      );
      const nextUnits = syncUnitsWithStatuses(
        backToPlayer.state.units,
        nextDebuffs,
        nextBuffs
      );
      const breathNote =
        regenRes.ok && regenRes.restored > 0
          ? ` (+${regenRes.restored} Soul-Breath)`
          : "";
      current = {
        ...current,
        combat: {
          ...backToPlayer.state,
          units: nextUnits,
          bindingState: nextBinding,
        },
        cooldownsByUnitId: nextCooldowns,
        debuffsByUnitId: nextDebuffs,
        buffsByUnitId: nextBuffs,
        log: appendLog(
          current.log,
          `--- Round ${backToPlayer.state.round}: Your turn${breathNote} ---`
        ),
      };
    }
  }

  const selectedAlive = current.combat.units.some(
    (u) =>
      u.id === current.selectedUnitId && u.faction === "player" && u.hp > 0
  );
  if (!selectedAlive) {
    const fallback = current.combat.units.find(
      (u) => u.faction === "player" && u.hp > 0
    );
    current = {
      ...current,
      selectedUnitId: fallback?.id ?? null,
    };
  }

  return { ok: true, session: recomputeFogOfWar(current) };
}

function countLivingHostiles(units: readonly Combatant[]): number {
  let count = 0;
  for (const unit of units) {
    if (unit.faction === "enemy" && unit.hp > 0) {
      count++;
    }
  }
  return count;
}

function findOpenSpawnTile(
  grid: CombatState["grid"],
  origin: Position,
  blockedKeys: ReadonlySet<string>
): Position {
  const originKey = `${origin.x},${origin.y}`;
  if (isWalkable(grid, origin) && !blockedKeys.has(originKey)) {
    return { x: origin.x, y: origin.y };
  }

  const visited = new Set<string>([originKey]);
  const queue: Position[] = [origin];
  const dirs: readonly Position[] = [
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
  ];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const dir of dirs) {
      const next = { x: current.x + dir.x, y: current.y + dir.y };
      const key = `${next.x},${next.y}`;
      if (visited.has(key) || !isWalkable(grid, next)) {
        continue;
      }
      visited.add(key);
      if (!blockedKeys.has(key)) {
        return next;
      }
      queue.push(next);
    }
  }

  return { x: origin.x, y: origin.y };
}

function snapshotCurrentZone(session: GameSessionState): ZoneSnapshot {
  const player = session.combat.units.find((u) => u.isPlayer === true);
  const enemies = session.combat.units
    .filter((u) => u.faction === "enemy")
    .map((u) => ({
      ...u,
      position: { x: u.position.x, y: u.position.y },
      attack: { ...u.attack },
      bonusArmor: 0,
      bonusDamageTaken: 0,
    }));

  const enemyIds = new Set(enemies.map((u) => u.id));
  const facingByUnitId: Record<string, FacingDirection> = {};
  for (const [unitId, facing] of Object.entries(session.facingByUnitId)) {
    if (enemyIds.has(unitId)) {
      facingByUnitId[unitId] = facing;
    }
  }

  return {
    zoneId: session.zoneId,
    zoneName: session.zoneName,
    zoneTheme: session.zoneTheme,
    exitTile: { x: session.exitTile.x, y: session.exitTile.y },
    zoneCleared: session.zoneCleared,
    zoneClearReason: session.zoneClearReason,
    grid: session.combat.grid,
    surfaces: session.surfaces.map((row) => [...row]),
    props: session.props.map((prop) => ({
      ...prop,
      position: { x: prop.position.x, y: prop.position.y },
    })),
    fog: session.fog.map((row) => [...row]),
    npcs: session.npcs.map((npc) => ({
      ...npc,
      position: { x: npc.position.x, y: npc.position.y },
    })),
    enemies,
    facingByUnitId,
    playerReturnPos: player
      ? { x: player.position.x, y: player.position.y }
      : { x: session.exitTile.x, y: session.exitTile.y },
  };
}

function isZoneClearedForProgression(
  session: GameSessionState,
  zoneId: string,
  questId?: string
): boolean {
  if (questId && session.completedQuestIds.includes(questId)) {
    return true;
  }
  if (session.clearedBonusZones.includes(zoneId)) {
    return true;
  }
  if (session.zoneId === zoneId) {
    return countLivingHostiles(session.combat.units) === 0;
  }
  if (Object.hasOwn(session.zoneStatesById, zoneId)) {
    return countLivingHostiles(session.zoneStatesById[zoneId].enemies) === 0;
  }
  return false;
}

export function getUnlockedZoneIds(
  session: GameSessionState
): ReadonlySet<string> {
  const unlocked = new Set<string>(["foundry_cellar", session.zoneId]);
  for (const visitedId of Object.keys(session.zoneStatesById)) {
    unlocked.add(visitedId);
  }
  if (isZoneClearedForProgression(session, "foundry_cellar", "escape_cellar")) {
    unlocked.add("foundry_courtyard");
  }
  if (
    isZoneClearedForProgression(
      session,
      "foundry_courtyard",
      "purge_courtyard"
    )
  ) {
    unlocked.add("wardens_gate");
  }
  if (isZoneClearedForProgression(session, "wardens_gate", "topple_varek")) {
    unlocked.add("sunken_cistern");
  }
  if (
    isZoneClearedForProgression(
      session,
      "sunken_cistern",
      "cross_the_cistern"
    )
  ) {
    unlocked.add("crucible_sanctum");
  }
  return unlocked;
}

export function getZoneLockReason(
  session: GameSessionState,
  targetZoneId: string
): string | null {
  if (getUnlockedZoneIds(session).has(targetZoneId)) {
    return null;
  }
  if (targetZoneId === "foundry_courtyard") {
    return "Clear the Cellar Lockdown to unlock Foundry Courtyard.";
  }
  if (targetZoneId === "wardens_gate") {
    return "Purge Foundry Courtyard to unlock Warden's Gate.";
  }
  if (targetZoneId === "sunken_cistern") {
    return "Clear Warden's Gate or topple Gate-Captain Varek to unlock The Sunken Cistern.";
  }
  if (targetZoneId === "crucible_sanctum") {
    return "Drain The Sunken Cistern to unlock The Crucible Sanctum.";
  }
  return "Clear the previous zone to unlock this location.";
}

export function canTravelToZone(
  session: GameSessionState,
  targetZoneId: string
): boolean {
  return (
    session.mode === "exploration" &&
    getCombatOutcome(session.combat) !== "defeat" &&
    targetZoneId !== session.zoneId &&
    getUnlockedZoneIds(session).has(targetZoneId)
  );
}

export function getWorldMapState(
  session: GameSessionState,
  worldMap: WorldMapCatalog,
  zoneCatalog: ZoneCatalog
): WorldMapStateView {
  const visitedZoneIds = new Set<string>([
    ...Object.keys(session.zoneStatesById),
    session.zoneId,
  ]);
  const unlockedZoneIds = getUnlockedZoneIds(session);
  const isDefeated = getCombatOutcome(session.combat) === "defeat";
  const canTravel = session.mode === "exploration" && !isDefeated;
  const travelBlockedReason = isDefeated
    ? "Cannot travel while defeated."
    : session.mode !== "exploration"
      ? "Cannot travel during combat."
      : null;

  const nodes: WorldMapNodeView[] = worldMap.nodes.map((node) => {
    const isCurrent = node.id === session.zoneId;
    const visited = visitedZoneIds.has(node.id);
    const unlocked = unlockedZoneIds.has(node.id);
    const lockReason = unlocked ? null : getZoneLockReason(session, node.id);

    let hostileCount = 0;
    if (isCurrent) {
      hostileCount = countLivingHostiles(session.combat.units);
    } else if (Object.hasOwn(session.zoneStatesById, node.id)) {
      hostileCount = countLivingHostiles(
        session.zoneStatesById[node.id].enemies
      );
    } else if (Object.hasOwn(zoneCatalog, node.id)) {
      hostileCount = zoneCatalog[node.id].enemies.length;
    }

    const cleared = hostileCount === 0;
    const status: WorldMapNodeStatus = isCurrent
      ? "current"
      : !unlocked
        ? "locked"
        : cleared
          ? "cleared"
          : "hostile";

    return {
      id: node.id,
      name: node.name,
      regionLabel: node.regionLabel,
      description: node.description,
      x: node.x,
      y: node.y,
      neighbors: node.neighbors,
      isVictoryZone: node.isVictoryZone,
      unlocked,
      visited,
      cleared,
      hostileCount,
      isCurrent,
      status,
      lockReason,
    };
  });

  return {
    regionName: worldMap.regionName,
    currentZoneId: session.zoneId,
    currentZoneName: session.zoneName,
    day: session.day,
    canTravel,
    travelBlockedReason,
    nodes,
  };
}

export function travelToZone(
  session: GameSessionState,
  targetZoneId: string,
  worldMap: WorldMapCatalog,
  zoneCatalog: ZoneCatalog
): SessionResult {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("PLAYER_DEFEATED", "Cannot travel while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail(
      "NOT_EXPLORATION_MODE",
      "Cannot travel on the Overworld Map during Combat Mode."
    );
  }
  if (
    !Object.hasOwn(worldMap.nodesById, targetZoneId) ||
    !Object.hasOwn(zoneCatalog, targetZoneId)
  ) {
    return fail("UNKNOWN_ZONE", `Unknown zone "${targetZoneId}".`);
  }
  if (targetZoneId === session.zoneId) {
    return fail("ALREADY_IN_ZONE", "You are already in that zone.");
  }

  const targetNode = worldMap.nodesById[targetZoneId];
  const unlockedZoneIds = getUnlockedZoneIds(session);
  if (!unlockedZoneIds.has(targetZoneId)) {
    return fail(
      "ZONE_LOCKED",
      getZoneLockReason(session, targetZoneId) ??
        `${targetNode.name} is still locked. Clear the previous zone first.`
    );
  }

  const playerUnit = session.combat.units.find(
    (u) => u.isPlayer === true && u.hp > 0
  );
  if (!playerUnit) {
    return fail("PLAYER_NOT_FOUND", "Living player unit not found.");
  }

  const targetZone = zoneCatalog[targetZoneId];
  const nextZoneStatesById: Record<string, ZoneSnapshot> = {
    ...session.zoneStatesById,
    [session.zoneId]: snapshotCurrentZone(session),
  };

  const existingSnapshot = Object.hasOwn(nextZoneStatesById, targetZoneId)
    ? nextZoneStatesById[targetZoneId]
    : undefined;
  if (existingSnapshot) {
    delete nextZoneStatesById[targetZoneId];
  }

  const targetGrid = existingSnapshot
    ? existingSnapshot.grid
    : createGridMap(targetZone.width, targetZone.height, targetZone.walls);
  const targetSurfaces = existingSnapshot
    ? existingSnapshot.surfaces.map((row) => [...row])
    : buildSurfaceGrid(targetZone);
  const targetProps = existingSnapshot
    ? existingSnapshot.props.map((prop) => ({
        ...prop,
        position: { x: prop.position.x, y: prop.position.y },
      }))
    : targetZone.props.map((prop) => ({
        ...prop,
        position: { x: prop.position.x, y: prop.position.y },
      }));
  const targetFog = existingSnapshot
    ? existingSnapshot.fog.map((row) => [...row])
    : createEmptyFog(targetZone.width, targetZone.height);
  const targetNpcs = existingSnapshot
    ? existingSnapshot.npcs.map((npc) => ({
        ...npc,
        position: { x: npc.position.x, y: npc.position.y },
      }))
    : targetZone.npcs.map((npc) => ({
        ...npc,
        position: { x: npc.position.x, y: npc.position.y },
      }));
  const targetEnemies: Combatant[] = existingSnapshot
    ? existingSnapshot.enemies.map((enemy) => ({
        ...enemy,
        position: { x: enemy.position.x, y: enemy.position.y },
        attack: { ...enemy.attack },
        currentAp: enemy.maxAp,
        bonusArmor: 0,
        bonusDamageTaken: 0,
      }))
    : targetZone.enemies.map((enemy) => ({
        id: enemy.id,
        name: enemy.name,
        faction: "enemy",
        position: { x: enemy.position.x, y: enemy.position.y },
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        currentAp: enemy.maxAp,
        maxAp: enemy.maxAp,
        initiative: enemy.initiative,
        armor: enemy.armor,
        accuracy: enemy.accuracy,
        evasion: enemy.evasion,
        critChance: enemy.critChance,
        critMultiplier: enemy.critMultiplier,
        attack: { ...enemy.attack },
      }));

  const blockedKeys = new Set<string>();
  for (const prop of targetProps) {
    if (
      prop.type === "vial_pedestal" ||
      prop.type === "brazier" ||
      prop.type === "chest"
    ) {
      blockedKeys.add(`${prop.position.x},${prop.position.y}`);
    }
  }
  for (const npc of targetNpcs) {
    blockedKeys.add(`${npc.position.x},${npc.position.y}`);
  }
  for (const enemy of targetEnemies) {
    if (enemy.hp > 0) {
      blockedKeys.add(`${enemy.position.x},${enemy.position.y}`);
    }
  }

  const nextFacing: Record<string, FacingDirection> = existingSnapshot
    ? { ...existingSnapshot.facingByUnitId }
    : {};
  if (!existingSnapshot) {
    for (const enemy of targetEnemies) {
      nextFacing[enemy.id] = "nw";
    }
  }

  const carriedUnits: Combatant[] = [];
  const livingParty = session.combat.units
    .filter((u) => u.faction === "player" && u.hp > 0)
    .sort((a, b) => Number(Boolean(b.isPlayer)) - Number(Boolean(a.isPlayer)));

  for (const unit of livingParty) {
    const spawnPos = findOpenSpawnTile(
      targetGrid,
      targetZone.playerStart,
      blockedKeys
    );
    blockedKeys.add(`${spawnPos.x},${spawnPos.y}`);
    nextFacing[unit.id] = "ne";
    carriedUnits.push({
      ...unit,
      position: spawnPos,
      hp: unit.maxHp,
      currentAp: unit.maxAp,
      bonusArmor: 0,
      bonusDamageTaken: 0,
      attack: { ...unit.attack },
    });
  }

  const livingBoundIds = new Set(
    carriedUnits
      .map((u) => u.boundInstanceId)
      .filter((id): id is string => typeof id === "string")
  );
  const syncedBinding = {
    ...session.combat.bindingState,
    boundConstructs: session.combat.bindingState.boundConstructs.filter((c) =>
      livingBoundIds.has(c.instanceId)
    ),
  };
  const restedCombat = restoreBreathToEffectiveMax({
    ...session.combat,
    grid: targetGrid,
    units: [...carriedUnits, ...targetEnemies],
    bindingState: syncedBinding,
    activeSide: "player",
    round: 1,
  });

  const nextDay = session.day + 1;
  const targetCleared = existingSnapshot
    ? existingSnapshot.zoneCleared
    : countLivingHostiles(targetEnemies) === 0;
  const targetClearReason = existingSnapshot
    ? existingSnapshot.zoneClearReason
    : targetCleared
      ? "guards_defeated"
      : null;

  const arrivedSession: GameSessionState = {
    ...session,
    zoneId: targetZone.id,
    zoneName: existingSnapshot ? existingSnapshot.zoneName : targetZone.name,
    zoneTheme: existingSnapshot
      ? existingSnapshot.zoneTheme
      : targetZone.theme,
    day: nextDay,
    zoneStatesById: nextZoneStatesById,
    mode: "exploration",
    exitTile: existingSnapshot
      ? { x: existingSnapshot.exitTile.x, y: existingSnapshot.exitTile.y }
      : { x: targetZone.exitTile.x, y: targetZone.exitTile.y },
    zoneCleared: targetCleared,
    zoneClearReason: targetClearReason,
    combat: restedCombat,
    surfaces: targetSurfaces,
    props: targetProps,
    fog: targetFog,
    facingByUnitId: nextFacing,
    npcs: targetNpcs,
    selectedUnitId: playerUnit.id,
    activeDialogue: null,
    activePedestal: null,
    cooldownsByUnitId: {},
    debuffsByUnitId: {},
    buffsByUnitId: {},
    log: appendLog(
      session.log,
      `Day ${nextDay}: Arrived at ${targetZone.name}. Party rested — HP and available Soul-Breath restored.`
    ),
  };

  return { ok: true, session: recomputeFogOfWar(arrivedSession) };
}

export function serializeSession(session: GameSessionState): string {
  return JSON.stringify(session);
}

export function deserializeSession(rawJson: string): SessionResult {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (typeof parsed !== "object" || parsed === null) {
      return fail("INVALID_SAVE", "Save data is not an object");
    }

    const candidate = parsed as Partial<GameSessionState>;
    if (
      typeof candidate.zoneId !== "string" ||
      typeof candidate.zoneName !== "string" ||
      !candidate.combat ||
      !candidate.factions ||
      !Array.isArray(candidate.combat.units) ||
      !Array.isArray(candidate.npcs) ||
      !Array.isArray(candidate.log) ||
      !candidate.combat.grid ||
      !candidate.combat.bindingState
    ) {
      return fail(
        "INVALID_SAVE",
        "Save data is missing required game state fields"
      );
    }

    const width = candidate.combat.grid.width;
    const height = candidate.combat.grid.height;
    const playerUnit = candidate.combat.units.find((u) => u.isPlayer === true);
    const restored: GameSessionState = {
      ...(candidate as GameSessionState),
      day:
        typeof candidate.day === "number" &&
        Number.isInteger(candidate.day) &&
        candidate.day >= 1
          ? candidate.day
          : 1,
      zoneStatesById:
        candidate.zoneStatesById &&
        typeof candidate.zoneStatesById === "object" &&
        !Array.isArray(candidate.zoneStatesById)
          ? candidate.zoneStatesById
          : {},
      mode:
        candidate.mode === "combat" || candidate.mode === "exploration"
          ? candidate.mode
          : "exploration",
      surfaces: Array.isArray(candidate.surfaces)
        ? candidate.surfaces
        : Array.from({ length: height }, () =>
            Array.from<SurfaceType>({ length: width }).fill("cobblestone")
          ),
      props: Array.isArray(candidate.props) ? candidate.props : [],
      fog: Array.isArray(candidate.fog)
        ? candidate.fog
        : createEmptyFog(width, height),
      facingByUnitId:
        candidate.facingByUnitId && typeof candidate.facingByUnitId === "object"
          ? candidate.facingByUnitId
          : { player: "se" },
      playerClassId:
        typeof candidate.playerClassId === "string"
          ? candidate.playerClassId
          : "artificer",
      playerClassName:
        typeof candidate.playerClassName === "string"
          ? candidate.playerClassName
          : (playerUnit?.name ?? "Artificer"),
      combatBreathRegen:
        typeof candidate.combatBreathRegen === "number" &&
        Number.isInteger(candidate.combatBreathRegen) &&
        candidate.combatBreathRegen >= 0
          ? candidate.combatBreathRegen
          : COMBAT_BREATH_REGEN,
      attributes:
        candidate.attributes &&
        typeof candidate.attributes === "object" &&
        typeof candidate.attributes.vitality === "number" &&
        typeof candidate.attributes.soulBreath === "number" &&
        typeof candidate.attributes.power === "number" &&
        typeof candidate.attributes.guile === "number"
          ? candidate.attributes
          : { ...EMPTY_ATTRIBUTE_ALLOCATION },
      level:
        typeof candidate.level === "number" &&
        Number.isInteger(candidate.level) &&
        candidate.level >= 1
          ? candidate.level
          : 1,
      xp:
        typeof candidate.xp === "number" &&
        Number.isInteger(candidate.xp) &&
        candidate.xp >= 0
          ? candidate.xp
          : 0,
      gold:
        typeof candidate.gold === "number" &&
        Number.isInteger(candidate.gold) &&
        candidate.gold >= 0
          ? candidate.gold
          : STARTING_GOLD,
      completedQuestIds:
        Array.isArray(candidate.completedQuestIds) &&
        candidate.completedQuestIds.every((id) => typeof id === "string")
          ? [...candidate.completedQuestIds]
          : [],
      unspentAttributePoints:
        typeof candidate.unspentAttributePoints === "number" &&
        Number.isInteger(candidate.unspentAttributePoints) &&
        candidate.unspentAttributePoints >= 0
          ? candidate.unspentAttributePoints
          : 0,
      clearedBonusZones:
        Array.isArray(candidate.clearedBonusZones) &&
        candidate.clearedBonusZones.every((id) => typeof id === "string")
          ? candidate.clearedBonusZones
          : [],
      inventory:
        Array.isArray(candidate.inventory) &&
        candidate.inventory.every(
          (entry) =>
            entry &&
            typeof entry === "object" &&
            typeof entry.itemId === "string" &&
            typeof entry.quantity === "number" &&
            Number.isInteger(entry.quantity) &&
            entry.quantity > 0
        )
          ? candidate.inventory.map((entry) => ({
              itemId: entry.itemId,
              quantity: entry.quantity,
            }))
          : STARTER_INVENTORY.map((entry) => ({ ...entry })),
      equippedItemIds:
        candidate.equippedItemIds &&
        typeof candidate.equippedItemIds === "object" &&
        EQUIPMENT_SLOTS.every(
          (slot) =>
            candidate.equippedItemIds![slot] === null ||
            candidate.equippedItemIds![slot] === undefined ||
            typeof candidate.equippedItemIds![slot] === "string"
        )
          ? {
              weapon: candidate.equippedItemIds.weapon ?? null,
              armor: candidate.equippedItemIds.armor ?? null,
              relic: candidate.equippedItemIds.relic ?? null,
            }
          : { ...EMPTY_EQUIPPED_ITEMS },
      equippedSkillIds:
        Array.isArray(candidate.equippedSkillIds) &&
        candidate.equippedSkillIds.length > 0 &&
        candidate.equippedSkillIds.every((id) => typeof id === "string")
          ? candidate.equippedSkillIds
          : [...DEFAULT_EQUIPPED_SKILL_IDS],
      activePedestal: candidate.activePedestal ?? null,
      cooldownsByUnitId:
        candidate.cooldownsByUnitId &&
        typeof candidate.cooldownsByUnitId === "object"
          ? candidate.cooldownsByUnitId
          : {},
      debuffsByUnitId:
        candidate.debuffsByUnitId &&
        typeof candidate.debuffsByUnitId === "object"
          ? candidate.debuffsByUnitId
          : {},
      buffsByUnitId:
        candidate.buffsByUnitId && typeof candidate.buffsByUnitId === "object"
          ? candidate.buffsByUnitId
          : {},
    };

    const syncedUnits = syncUnitsWithStatuses(
      restored.combat.units,
      restored.debuffsByUnitId,
      restored.buffsByUnitId
    );
    const syncedSession: GameSessionState = {
      ...restored,
      combat: {
        ...restored.combat,
        units: syncedUnits,
      },
    };

    return { ok: true, session: recomputeFogOfWar(syncedSession) };
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Unknown JSON parse error";
    return fail("INVALID_SAVE", `Could not parse save data: ${msg}`);
  }
}
