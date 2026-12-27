import { z } from "zod";
import { getEffectiveMaxSoulBreath, restoreSoulBreath } from "./binding";
import type { AttributeAllocation, CharacterCreationConfig, ClassCatalog } from "./classes";
import { getCombatOutcome, type AttackHitResult, type CombatOutcome, type CombatState, type Combatant, type Faction } from "./combat";
import type { FactionState } from "./factions";
import { hasLineOfSight, type GridMap, type Position } from "./grid";
import {
  ATTRIBUTE_POINTS_PER_LEVEL,
  getLevelForXp,
  type EquippedItems,
  type InventoryEntry,
} from "./items";
import type { ActiveBuff, ActiveDebuff, SkillCatalog, SkillDefinition, SkillVfx } from "./skills";

import {
  type TacticalStatusKind,
  type AttackStatusEffect,
  type ZoneTheme,
  type ZoneLighting,
  type SurfaceType,
  type ZoneProp,
  type TrainerSkillOffer,
  type NpcTrainerConfig,
  type ZoneNpc,
  type ZoneExit,
  type ZoneDoor,
  type ZoneLever,
  type ZoneTrap,
  type ZoneForge,
  type ZoneDefinition,
} from "./zoneSchema";

export {
  NonBlankStringSchema,
  PositionSchema,
  TacticalStatusKindSchema,
  AttackStatusEffectSchema,
  ZoneThemeSchema,
  ZoneLightingSchema,
  SurfaceTypeSchema,
  PropTypeSchema,
  TrapEffectSchema,
  ChestLootEntrySchema,
  ZoneSurfacePatchSchema,
  ZonePropSchema,
  TrainerSkillOfferSchema,
  NpcTrainerConfigSchema,
  NpcRoleSchema,
  NpcTownRoutineSchema,
  ZoneNpcSchema,
  ZoneExitSchema,
  ZoneEnemySchema,
  ZoneDoorSchema,
  ZoneLeverSchema,
  ZoneTrapSchema,
  ZoneForgeSchema,
  ZoneDefinitionSchema,
  ZoneListSchema,
} from "./zoneSchema";
export type {
  TacticalStatusKind,
  AttackStatusEffect,
  ZoneTheme,
  ZoneLighting,
  SurfaceType,
  PropType,
  TrapEffect,
  ZoneSurfacePatch,
  ChestLootEntry,
  ZoneProp,
  TrainerSkillOffer,
  NpcTrainerConfig,
  NpcRole,
  NpcTownRoutine,
  ZoneNpc,
  ZoneExit,
  ZoneEnemy,
  ZoneDoor,
  ZoneLever,
  ZoneTrap,
  ZoneForge,
  ZoneDefinition,
  ZoneCatalog,
} from "./zoneSchema";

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

export interface EnemyPatrolState {
  readonly route: readonly Position[];
  readonly waypointIndex: number;
  readonly direction: 1 | -1;
}

export interface NpcRoutineState {
  readonly homePosition: Position;
  readonly waypointIndex: number;
  readonly direction: 1 | -1;
  readonly pauseRemaining: number;
  readonly talkPauseTurns: number;
  readonly barkCooldown: number;
  readonly nextBarkIndex: number;
}

export interface NpcBarkEvent {
  readonly npcId: string;
  readonly npcName: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

export interface ZoneSnapshot {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly zoneTheme: ZoneTheme;
  readonly isTown?: boolean;
  readonly zoneLighting?: ZoneLighting;
  readonly exitTile: Position;
  readonly spawns?: Readonly<Record<string, Position>>;
  readonly exits?: readonly ZoneExit[];
  readonly interiorTiles?: readonly Position[];
  readonly zoneCleared: boolean;
  readonly zoneClearReason: "guards_defeated" | "exit_reached" | null;
  readonly grid: CombatState["grid"];
  readonly surfaces: readonly (readonly SurfaceType[])[];
  readonly props: readonly ZoneProp[];
  readonly fog: readonly (readonly VisibilityState[])[];
  readonly npcs: readonly ZoneNpc[];
  readonly npcRoutineStatesByNpcId?: Readonly<Record<string, NpcRoutineState>>;
  readonly townTick?: number;
  readonly enemies: readonly Combatant[];
  readonly doors: readonly ZoneDoor[];
  readonly levers: readonly ZoneLever[];
  readonly traps: readonly ZoneTrap[];
  readonly forges: readonly ZoneForge[];
  readonly patrolStatesByUnitId?: Readonly<Record<string, EnemyPatrolState>>;
  readonly aggroRadiusByUnitId?: Readonly<Record<string, number>>;
  readonly facingByUnitId: Readonly<Record<string, FacingDirection>>;
  readonly playerReturnPos: Position;
}

export interface GameSessionState {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly zoneTheme: ZoneTheme;
  readonly isTown: boolean;
  readonly zoneLighting: ZoneLighting;
  readonly day: number;
  readonly seenPrologue: boolean;
  readonly visitedZones: readonly string[];
  readonly zoneStatesById: Readonly<Record<string, ZoneSnapshot>>;
  readonly hostileTowns: readonly string[];
  readonly trainedSkillRanks: Readonly<Record<string, number>>;
  readonly mode: GameMode;
  readonly exitTile: Position;
  readonly spawns: Readonly<Record<string, Position>>;
  readonly exits: readonly ZoneExit[];
  readonly interiorTiles: readonly Position[];
  readonly zoneCleared: boolean;
  readonly zoneClearReason: "guards_defeated" | "exit_reached" | null;
  readonly endingTriggered: boolean;
  readonly continueAfterEnding: boolean;
  readonly resolvedEndingId: string | null;
  readonly combat: CombatState;
  readonly factions: FactionState;
  readonly surfaces: readonly (readonly SurfaceType[])[];
  readonly props: readonly ZoneProp[];
  readonly doors: readonly ZoneDoor[];
  readonly levers: readonly ZoneLever[];
  readonly traps: readonly ZoneTrap[];
  readonly forges: readonly ZoneForge[];
  readonly patrolStatesByUnitId: Readonly<Record<string, EnemyPatrolState>>;
  readonly aggroRadiusByUnitId: Readonly<Record<string, number>>;
  readonly npcRoutineStatesByNpcId: Readonly<Record<string, NpcRoutineState>>;
  readonly townTick: number;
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
  readonly activeRelicId: string | null;
  readonly consumedRelics: readonly string[];
  readonly sealedRelics: readonly string[];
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

function getTotalArmorPenalty(
  debuffs: readonly ActiveDebuff[] | undefined
): number {
  if (!debuffs || debuffs.length === 0) {
    return 0;
  }
  let total = 0;
  for (const debuff of debuffs) {
    total += Math.max(0, debuff.armorReduction ?? 0);
  }
  return total;
}

function hasStatusKind(
  debuffs: readonly ActiveDebuff[] | undefined,
  kind: TacticalStatusKind
): boolean {
  if (!debuffs || debuffs.length === 0) {
    return false;
  }
  return debuffs.some((debuff) => debuff.statusKind === kind);
}

export function syncUnitsWithStatuses(
  units: readonly Combatant[],
  debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>,
  buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>
): readonly Combatant[] {
  return units.map((unit) => {
    const unitDebuffs = debuffsByUnitId[unit.id];
    const bonusTaken = getTotalBonusDamageTaken(unitDebuffs);
    const bonusArmor = getTotalDamageReduction(buffsByUnitId[unit.id]);
    const armorPenalty = getTotalArmorPenalty(unitDebuffs);
    const isStunned = hasStatusKind(unitDebuffs, "stun");
    const isSnared = hasStatusKind(unitDebuffs, "snare");
    if (
      (unit.bonusDamageTaken ?? 0) === bonusTaken &&
      (unit.bonusArmor ?? 0) === bonusArmor &&
      (unit.armorPenalty ?? 0) === armorPenalty &&
      Boolean(unit.isStunned) === isStunned &&
      Boolean(unit.isSnared) === isSnared
    ) {
      return unit;
    }
    return {
      ...unit,
      bonusDamageTaken: bonusTaken,
      bonusArmor,
      armorPenalty,
      isStunned,
      isSnared,
    };
  });
}

export function getClosedDoorPositions(
  doors: readonly ZoneDoor[]
): readonly Position[] {
  return doors
    .filter((door) => !door.isOpen)
    .map((door) => ({ x: door.x, y: door.y }));
}

export function buildEffectiveGrid(
  baseGrid: GridMap,
  doors: readonly ZoneDoor[]
): GridMap {
  const closedDoors = doors.filter((door) => !door.isOpen);
  if (closedDoors.length === 0) {
    return baseGrid;
  }
  const tiles = baseGrid.tiles.map((row) => [...row]);
  for (const door of closedDoors) {
    if (
      door.y >= 0 &&
      door.y < baseGrid.height &&
      door.x >= 0 &&
      door.x < baseGrid.width
    ) {
      tiles[door.y][door.x] = "wall";
    }
  }
  return {
    width: baseGrid.width,
    height: baseGrid.height,
    tiles,
  };
}

export function refreshPlayerSideAp(combat: CombatState): CombatState {
  return {
    ...combat,
    activeSide: "player",
    units: combat.units.map((unit) =>
      unit.faction === "player" && unit.hp > 0
        ? {
            ...unit,
            currentAp: unit.maxAp,
            ...(unit.combatStride !== undefined
              ? { strideRemaining: unit.combatStride }
              : {}),
          }
        : unit
    ),
  };
}

export function applyDebuffToUnit(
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

export function hasHostileInSight(
  session: GameSessionState,
  radius = VISION_RADIUS
): boolean {
  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const observers = session.combat.units.filter(
    (unit) => unit.faction === "player" && unit.hp > 0
  );

  return session.combat.units.some((unit) => {
    if (unit.faction !== "enemy" || unit.hp <= 0) {
      return false;
    }
    const explicitRadius = session.aggroRadiusByUnitId?.[unit.id];
    const effectiveRadius =
      explicitRadius !== undefined ? explicitRadius : radius;
    const rSq = effectiveRadius * effectiveRadius;
    if (explicitRadius === undefined) {
      const vis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
      if (vis !== 2) {
        return false;
      }
    }
    return observers.some((observer) => {
      const dx = unit.position.x - observer.position.x;
      const dy = unit.position.y - observer.position.y;
      return (
        dx * dx + dy * dy <= rSq &&
        hasLineOfSight(effectiveGrid, observer.position, unit.position)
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

export function isFriendlyOutdoorTownSession(
  session: Pick<
    GameSessionState,
    "isTown" | "zoneId" | "hostileTowns" | "zoneLighting"
  >
): boolean {
  return (
    session.isTown &&
    !session.hostileTowns.includes(session.zoneId) &&
    (session.zoneLighting === "daylight" ||
      session.zoneLighting === "twilight" ||
      session.zoneLighting === "overcast")
  );
}

export function recomputeFogOfWar(
  session: GameSessionState,
  radius = VISION_RADIUS
): GameSessionState {
  const grid = buildEffectiveGrid(session.combat.grid, session.doors);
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

  // Friendly outdoor daylight/twilight towns auto-reveal exterior streets and
  // building facades while keeping closed interiors hidden behind closed doors.
  if (isFriendlyOutdoorTownSession(session)) {
    const interiorSet = new Set<string>(
      (session.interiorTiles ?? []).map((pos) => `${pos.x},${pos.y}`)
    );
    const visited = new Set<string>();
    const queue: Position[] = [];

    const tryEnqueue = (x: number, y: number): void => {
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) {
        return;
      }
      if (grid.tiles[y][x] !== "floor") {
        return;
      }
      const key = `${x},${y}`;
      if (visited.has(key) || interiorSet.has(key)) {
        return;
      }
      visited.add(key);
      queue.push({ x, y });
    };

    // Seed from perimeter floor tiles and named exits (natural outdoor anchors)
    for (let x = 0; x < grid.width; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, grid.height - 1);
    }
    for (let y = 0; y < grid.height; y++) {
      tryEnqueue(0, y);
      tryEnqueue(grid.width - 1, y);
    }
    for (const exit of session.exits) {
      tryEnqueue(exit.x, exit.y);
    }

    // Fallback for enclosed synthetic test towns with no border gates
    if (queue.length === 0) {
      for (const observer of observers) {
        tryEnqueue(observer.position.x, observer.position.y);
      }
    }

    const dirs4: readonly Position[] = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ];

    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      nextFog[cur.y][cur.x] = 2;

      // Reveal adjacent facade walls & closed doors (8-way for clean building corners)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height) {
            continue;
          }
          if (grid.tiles[ny][nx] === "wall") {
            nextFog[ny][nx] = 2;
          }
        }
      }

      for (const d of dirs4) {
        tryEnqueue(cur.x + d.x, cur.y + d.y);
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
  if (session.level < 3 && nextLevel >= 3) {
    logEntries.push(
      "New constructs unlocked: Obsidian Sentinel & Cinder Weaver!"
    );
  }
  return {
    level: nextLevel,
    unspentAttributePoints: session.unspentAttributePoints + gainedPoints,
    combat: restoredCombat,
    logEntries,
  };
}
