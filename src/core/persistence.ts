import { z } from "zod";
import {
  getConstructXpToNextLevel,
  type BoundConstruct,
} from "./binding";
import {
  BASE_LEADERSHIP_SKILL,
  BASE_MECHANICS_SKILL,
  DEFAULT_EQUIPPED_SKILL_IDS,
  EMPTY_ATTRIBUTE_ALLOCATION,
  GUILE_LEADERSHIP_BONUS_PER_POINT,
  GUILE_MECHANICS_BONUS_PER_POINT,
  getClassLeadershipBonus,
  getClassMechanicsBonus,
} from "./classes";
import { hydrateFactionState } from "./factions";
import { isInBounds, isWalkable, type GridMap, type Position } from "./grid";
import {
  EMPTY_EQUIPPED_ITEMS,
  STARTER_INVENTORY,
  STARTING_GOLD,
} from "./items";
import {
  AttackStatusEffectSchema,
  NonBlankStringSchema,
  PositionSchema,
  SurfaceTypeSchema,
  TacticalStatusKindSchema,
  ZoneDoorSchema,
  ZoneExitSchema,
  ZoneForgeSchema,
  ZoneLeverSchema,
  ZoneLightingSchema,
  ZoneNpcSchema,
  ZonePropSchema,
  ZoneThemeSchema,
  ZoneTrapSchema,
  buildEffectiveGrid,
  createEmptyFog,
  fail,
  recomputeFogOfWar,
  syncUnitsWithStatuses,
  type GameSessionState,
  type SessionResult,
  type SurfaceType,
  type VisibilityState,
} from "./sessionShared";
import { COMBAT_BREATH_REGEN } from "./skills";
import { createInitialNpcRoutineStates } from "./townAI";

const TileTypeSchema = z.enum(["floor", "wall"]);
const FacingDirectionSchema = z.enum(["nw", "ne", "sw", "se"]);
const GameModeSchema = z.enum(["exploration", "combat"]);
const FactionSideSchema = z.enum(["player", "enemy"]);
const ZoneClearReasonSchema = z.enum(["guards_defeated", "exit_reached"]);
const VisibilityStateSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
]);

const GridMapSchema = z
  .object({
    width: z.number().int().min(1),
    height: z.number().int().min(1),
    tiles: z.array(z.array(TileTypeSchema)),
  })
  .superRefine((grid, ctx) => {
    if (grid.tiles.length !== grid.height) {
      ctx.addIssue({
        code: "custom",
        path: ["tiles"],
        message: `Expected ${grid.height} grid rows, received ${grid.tiles.length}`,
      });
      return;
    }
    for (let y = 0; y < grid.height; y++) {
      if (grid.tiles[y].length !== grid.width) {
        ctx.addIssue({
          code: "custom",
          path: ["tiles", y],
          message: `Expected ${grid.width} columns in grid row ${y}, received ${grid.tiles[y].length}`,
        });
      }
    }
  });

const AttackProfileSchema = z.object({
  type: NonBlankStringSchema,
  damage: NonBlankStringSchema,
  range: z.number().int().min(0),
  apCost: z.number().int().min(0).optional(),
  armorPenetration: z.number().int().min(0).optional(),
  ignoresWalls: z.boolean().optional(),
  guaranteedHit: z.boolean().optional(),
  allowFriendlyFire: z.boolean().optional(),
  hostileOnly: z.boolean().optional(),
  statusEffect: AttackStatusEffectSchema.optional(),
});

const CombatantSchema = z
  .object({
    id: NonBlankStringSchema,
    name: NonBlankStringSchema,
    faction: FactionSideSchema,
    isPlayer: z.boolean().optional(),
    boundInstanceId: NonBlankStringSchema.optional(),
    position: PositionSchema,
    hp: z.number().int().min(0),
    maxHp: z.number().int().min(1),
    currentAp: z.number().int().min(0),
    maxAp: z.number().int().min(0),
    combatStride: z.number().int().min(0).optional(),
    strideRemaining: z.number().int().min(0).optional(),
    initiative: z.number().int().min(0).optional(),
    armor: z.number().int().min(0).optional(),
    bonusArmor: z.number().int().min(0).optional(),
    armorPenalty: z.number().int().min(0).optional(),
    accuracy: z.number().int().optional(),
    evasion: z.number().int().optional(),
    critChance: z.number().int().min(0).max(100).optional(),
    critMultiplier: z.number().finite().min(1).optional(),
    bonusDamage: z.number().int().optional(),
    bonusSpellDamage: z.number().int().optional(),
    bonusDamageTaken: z.number().int().min(0).optional(),
    isStunned: z.boolean().optional(),
    isSnared: z.boolean().optional(),
    attack: AttackProfileSchema,
  })
  .superRefine((unit, ctx) => {
    if (unit.hp > unit.maxHp) {
      ctx.addIssue({
        code: "custom",
        path: ["hp"],
        message: `Unit "${unit.id}" hp (${unit.hp}) exceeds maxHp (${unit.maxHp})`,
      });
    }
  });

const BoundConstructSchema = z.object({
  instanceId: NonBlankStringSchema,
  templateId: NonBlankStringSchema,
  lockedCost: z.number().int().min(0),
  level: z.number().int().min(1).optional(),
  xp: z.number().int().min(0).optional(),
  xpToNextLevel: z.number().int().min(1).optional(),
  maxHp: z.number().int().min(1).optional(),
  hp: z.number().int().min(0).optional(),
  attack: z.number().int().min(0).optional(),
  defense: z.number().int().min(0).optional(),
});

const BindingStateSchema = z
  .object({
    maxSoulBreath: z.number().int().min(0),
    currentSoulBreath: z.number().int().min(0),
    maxBoundConstructs: z.number().int().min(0),
    nextInstanceId: z.number().int().min(1),
    boundConstructs: z.array(BoundConstructSchema),
  })
  .superRefine((binding, ctx) => {
    if (binding.currentSoulBreath > binding.maxSoulBreath) {
      ctx.addIssue({
        code: "custom",
        path: ["currentSoulBreath"],
        message: `currentSoulBreath (${binding.currentSoulBreath}) exceeds maxSoulBreath (${binding.maxSoulBreath})`,
      });
    }
  });

const CombatStateSchema = z
  .object({
    grid: GridMapSchema,
    units: z.array(CombatantSchema).min(1),
    bindingState: BindingStateSchema,
    startingSide: FactionSideSchema,
    activeSide: FactionSideSchema,
    round: z.number().int().min(1),
    rngState: z.number().finite(),
  })
  .superRefine((combat, ctx) => {
    if (!combat.units.some((unit) => unit.isPlayer === true)) {
      ctx.addIssue({
        code: "custom",
        path: ["units"],
        message: "Combat state must contain a player unit",
      });
    }
  });

const FactionStandingSchema = z.object({
  reputation: z.number().int().min(-100).max(100),
  hostile: z.boolean(),
  hostileLocked: z.boolean().default(false),
});

const FactionStateSchema = z.object({
  standings: z.record(z.string(), FactionStandingSchema),
  corruption: z.number().int().min(0).max(100),
  flags: z.record(z.string(), z.boolean()),
  orderAxis: z.number().int().min(-100).max(100).default(0),
  allegiance: NonBlankStringSchema.nullable().default(null),
});

const ActiveDialogueSchema = z.object({
  dialogueId: NonBlankStringSchema,
  npcId: NonBlankStringSchema,
  nodeId: NonBlankStringSchema,
});

const ActivePedestalSchema = z.object({
  propId: NonBlankStringSchema,
  flagId: NonBlankStringSchema,
  label: NonBlankStringSchema,
});

const ActiveDebuffSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  bonusDamageTaken: z.number().int().min(0).default(0),
  remainingRounds: z.number().int().min(1),
  statusKind: TacticalStatusKindSchema.optional(),
  damagePerTurn: z.number().int().min(0).optional(),
  armorReduction: z.number().int().min(0).optional(),
});

const EnemyPatrolStateSchema = z.object({
  route: z.array(PositionSchema).min(1),
  waypointIndex: z.number().int().min(0),
  direction: z.union([z.literal(1), z.literal(-1)]).default(1),
});

const NpcRoutineStateSchema = z.object({
  homePosition: PositionSchema,
  waypointIndex: z.number().int().min(0).default(0),
  direction: z.union([z.literal(1), z.literal(-1)]).default(1),
  pauseRemaining: z.number().int().min(0).default(0),
  talkPauseTurns: z.number().int().min(0).default(0),
  barkCooldown: z.number().int().min(0).default(0),
  nextBarkIndex: z.number().int().min(0).default(0),
});

const ActiveBuffSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  damageReduction: z.number().int().min(0),
  remainingRounds: z.number().int().min(1),
});

const PersistedAttributesSchema = z.object({
  vitality: z.number().int().min(0),
  soulBreath: z.number().int().min(0),
  power: z.number().int().min(0),
  guile: z.number().int().min(0),
});

const InventoryEntrySchema = z.object({
  itemId: NonBlankStringSchema,
  quantity: z.number().int().min(1),
});

const EquippedItemsSchema = z.object({
  weapon: NonBlankStringSchema.nullable().default(null),
  armor: NonBlankStringSchema.nullable().default(null),
  relic: NonBlankStringSchema.nullable().default(null),
});

const ZoneSnapshotSchema = z
  .object({
    zoneId: NonBlankStringSchema,
    zoneName: NonBlankStringSchema,
    zoneTheme: ZoneThemeSchema.default("foundry_interior"),
    isTown: z.boolean().optional(),
    zoneLighting: ZoneLightingSchema.optional(),
    exitTile: PositionSchema,
    spawns: z.record(NonBlankStringSchema, PositionSchema).optional(),
    exits: z.array(ZoneExitSchema).optional(),
    interiorTiles: z.array(PositionSchema).optional(),
    zoneCleared: z.boolean().default(false),
    zoneClearReason: ZoneClearReasonSchema.nullable().default(null),
    grid: GridMapSchema,
    surfaces: z.array(z.array(SurfaceTypeSchema)),
    props: z.array(ZonePropSchema).default([]),
    fog: z.array(z.array(VisibilityStateSchema)),
    npcs: z.array(ZoneNpcSchema).default([]),
    npcRoutineStatesByNpcId: z
      .record(z.string(), NpcRoutineStateSchema)
      .optional(),
    townTick: z.number().int().min(0).optional(),
    enemies: z.array(CombatantSchema).default([]),
    doors: z.array(ZoneDoorSchema).default([]),
    levers: z.array(ZoneLeverSchema).default([]),
    traps: z.array(ZoneTrapSchema).default([]),
    forges: z.array(ZoneForgeSchema).default([]),
    patrolStatesByUnitId: z.record(z.string(), EnemyPatrolStateSchema).default({}),
    aggroRadiusByUnitId: z.record(z.string(), z.number().int().min(1)).default({}),
    facingByUnitId: z.record(z.string(), FacingDirectionSchema).default({}),
    playerReturnPos: PositionSchema,
  })
  .superRefine((snap, ctx) => {
    if (snap.surfaces.length !== snap.grid.height) {
      ctx.addIssue({
        code: "custom",
        path: ["surfaces"],
        message: `Expected ${snap.grid.height} surface rows in snapshot "${snap.zoneId}"`,
      });
    } else {
      for (let y = 0; y < snap.grid.height; y++) {
        if (snap.surfaces[y].length !== snap.grid.width) {
          ctx.addIssue({
            code: "custom",
            path: ["surfaces", y],
            message: `Expected ${snap.grid.width} columns in snapshot "${snap.zoneId}" surface row ${y}`,
          });
        }
      }
    }
    if (snap.fog.length !== snap.grid.height) {
      ctx.addIssue({
        code: "custom",
        path: ["fog"],
        message: `Expected ${snap.grid.height} fog rows in snapshot "${snap.zoneId}"`,
      });
    } else {
      for (let y = 0; y < snap.grid.height; y++) {
        if (snap.fog[y].length !== snap.grid.width) {
          ctx.addIssue({
            code: "custom",
            path: ["fog", y],
            message: `Expected ${snap.grid.width} columns in snapshot "${snap.zoneId}" fog row ${y}`,
          });
        }
      }
    }
  });

export const GameSessionSchema = z
  .object({
    saveVersion: z.number().int().min(1).optional(),
    zoneId: NonBlankStringSchema,
    zoneName: NonBlankStringSchema,
    zoneTheme: ZoneThemeSchema.default("foundry_interior"),
    isTown: z.boolean().default(false),
    zoneLighting: ZoneLightingSchema.default("dungeon"),
    day: z.number().int().min(1).default(1),
    seenPrologue: z.boolean().optional(),
    visitedZones: z.array(NonBlankStringSchema).optional(),
    zoneStatesById: z.record(z.string(), ZoneSnapshotSchema).default({}),
    hostileTowns: z.array(NonBlankStringSchema).default([]),
    trainedSkillRanks: z.record(z.string(), z.number().int().min(0)).default({}),
    mode: GameModeSchema.default("exploration"),
    exitTile: PositionSchema,
    spawns: z.record(NonBlankStringSchema, PositionSchema).default({}),
    exits: z.array(ZoneExitSchema).default([]),
    interiorTiles: z.array(PositionSchema).default([]),
    zoneCleared: z.boolean().default(false),
    zoneClearReason: ZoneClearReasonSchema.nullable().default(null),
    endingTriggered: z.boolean().default(false),
    continueAfterEnding: z.boolean().default(false),
    resolvedEndingId: NonBlankStringSchema.nullable().default(null),
    combat: CombatStateSchema,
    factions: FactionStateSchema,
    surfaces: z.array(z.array(SurfaceTypeSchema)).optional(),
    props: z.array(ZonePropSchema).default([]),
    doors: z.array(ZoneDoorSchema).default([]),
    levers: z.array(ZoneLeverSchema).default([]),
    traps: z.array(ZoneTrapSchema).default([]),
    forges: z.array(ZoneForgeSchema).default([]),
    patrolStatesByUnitId: z.record(z.string(), EnemyPatrolStateSchema).default({}),
    aggroRadiusByUnitId: z.record(z.string(), z.number().int().min(1)).default({}),
    npcRoutineStatesByNpcId: z
      .record(z.string(), NpcRoutineStateSchema)
      .default({}),
    townTick: z.number().int().min(0).default(0),
    fog: z.array(z.array(VisibilityStateSchema)).optional(),
    facingByUnitId: z
      .record(z.string(), FacingDirectionSchema)
      .default({ player: "se" }),
    npcs: z.array(ZoneNpcSchema),
    playerClassId: NonBlankStringSchema.default("artificer"),
    playerClassName: NonBlankStringSchema.optional(),
    combatBreathRegen: z.number().int().min(0).default(COMBAT_BREATH_REGEN),
    attributes: PersistedAttributesSchema.default({
      ...EMPTY_ATTRIBUTE_ALLOCATION,
    }),
    level: z.number().int().min(1).default(1),
    xp: z.number().int().min(0).default(0),
    gold: z.number().int().min(0).default(STARTING_GOLD),
    completedQuestIds: z.array(NonBlankStringSchema).default([]),
    unspentAttributePoints: z.number().int().min(0).default(0),
    clearedBonusZones: z.array(NonBlankStringSchema).default([]),
    inventory: z
      .array(InventoryEntrySchema)
      .default(STARTER_INVENTORY.map((entry) => ({ ...entry }))),
    equippedItemIds: EquippedItemsSchema.default({ ...EMPTY_EQUIPPED_ITEMS }),
    equippedSkillIds: z
      .array(NonBlankStringSchema)
      .min(1)
      .default([...DEFAULT_EQUIPPED_SKILL_IDS]),
    skills: z.record(z.string(), z.number().finite()).default({}),
    selectedUnitId: NonBlankStringSchema.nullable().optional(),
    activeDialogue: ActiveDialogueSchema.nullable().default(null),
    activePedestal: ActivePedestalSchema.nullable().default(null),
    activeRelicId: NonBlankStringSchema.nullable().default(null),
    consumedRelics: z.array(NonBlankStringSchema).default([]),
    sealedRelics: z.array(NonBlankStringSchema).default([]),
    cooldownsByUnitId: z
      .record(z.string(), z.record(z.string(), z.number().int().min(0)))
      .default({}),
    debuffsByUnitId: z
      .record(z.string(), z.array(ActiveDebuffSchema))
      .default({}),
    buffsByUnitId: z
      .record(z.string(), z.array(ActiveBuffSchema))
      .default({}),
    log: z.array(z.string()),
  })
  .superRefine((session, ctx) => {
    const { width, height } = session.combat.grid;
    if (session.surfaces !== undefined) {
      if (session.surfaces.length !== height) {
        ctx.addIssue({
          code: "custom",
          path: ["surfaces"],
          message: `Expected ${height} surface rows, received ${session.surfaces.length}`,
        });
      } else {
        for (let y = 0; y < height; y++) {
          if (session.surfaces[y].length !== width) {
            ctx.addIssue({
              code: "custom",
              path: ["surfaces", y],
              message: `Expected ${width} columns in surface row ${y}`,
            });
          }
        }
      }
    }
    if (session.fog !== undefined) {
      if (session.fog.length !== height) {
        ctx.addIssue({
          code: "custom",
          path: ["fog"],
          message: `Expected ${height} fog rows, received ${session.fog.length}`,
        });
      } else {
        for (let y = 0; y < height; y++) {
          if (session.fog[y].length !== width) {
            ctx.addIssue({
              code: "custom",
              path: ["fog", y],
              message: `Expected ${width} columns in fog row ${y}`,
            });
          }
        }
      }
    }
  });

function formatZodIssues(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) {
    return "Save data failed schema validation";
  }
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

function findNearestWalkableTileBfs(
  grid: GridMap,
  origin: Position,
  occupiedKeys: ReadonlySet<string>,
  fallbackAnchor: Position
): Position {
  const clampedStart: Position = {
    x: Math.max(0, Math.min(grid.width - 1, Math.round(origin.x))),
    y: Math.max(0, Math.min(grid.height - 1, Math.round(origin.y))),
  };
  const seeds: Position[] = [clampedStart];
  const clampedFallback: Position = {
    x: Math.max(0, Math.min(grid.width - 1, Math.round(fallbackAnchor.x))),
    y: Math.max(0, Math.min(grid.height - 1, Math.round(fallbackAnchor.y))),
  };
  if (
    clampedFallback.x !== clampedStart.x ||
    clampedFallback.y !== clampedStart.y
  ) {
    seeds.push(clampedFallback);
  }

  const dirs: readonly Position[] = [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
    { x: -1, y: 0 },
  ];

  for (const seed of seeds) {
    const seedKey = `${seed.x},${seed.y}`;
    if (isWalkable(grid, seed) && !occupiedKeys.has(seedKey)) {
      return seed;
    }
    const visited = new Set<string>([seedKey]);
    const queue: Position[] = [seed];
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];
      for (const dir of dirs) {
        const next: Position = { x: current.x + dir.x, y: current.y + dir.y };
        if (!isInBounds(grid, next)) continue;
        const key = `${next.x},${next.y}`;
        if (visited.has(key)) continue;
        visited.add(key);
        if (isWalkable(grid, next) && !occupiedKeys.has(key)) {
          return next;
        }
        queue.push(next);
      }
    }
  }

  // Last-resort scan for any walkable tile on the grid
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const pos = { x, y };
      const key = `${x},${y}`;
      if (isWalkable(grid, pos) && !occupiedKeys.has(key)) {
        return pos;
      }
    }
  }
  return clampedFallback;
}

export function serializeSession(session: GameSessionState): string {
  return JSON.stringify(session);
}

export function deserializeSession(rawJson: string): SessionResult {
  if (typeof rawJson !== "string") {
    return fail("INVALID_SAVE", "Save data must be a JSON string");
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(rawJson);
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Unknown JSON parse error";
    return fail("INVALID_SAVE", `Could not parse save data: ${msg}`);
  }

  if (
    typeof rawParsed !== "object" ||
    rawParsed === null ||
    Array.isArray(rawParsed)
  ) {
    return fail("INVALID_SAVE", "Save data is not an object");
  }

  const parsed = GameSessionSchema.safeParse(rawParsed);
  if (!parsed.success) {
    return fail(
      "INVALID_SAVE",
      `Save data is invalid (${formatZodIssues(parsed.error)})`
    );
  }

  const data = parsed.data;
  const { width, height } = data.combat.grid;
  const playerUnit = data.combat.units.find((u) => u.isPlayer === true);

  const surfaces: readonly (readonly SurfaceType[])[] =
    data.surfaces ??
    Array.from({ length: height }, () =>
      Array.from<SurfaceType>({ length: width }).fill("cobblestone")
    );
  const fog: readonly (readonly VisibilityState[])[] =
    data.fog ?? createEmptyFog(width, height);

  const syncedUnits = syncUnitsWithStatuses(
    data.combat.units,
    data.debuffsByUnitId,
    data.buffsByUnitId
  );

  // Hydrate persistent construct stats with backward-compatible defaults for pre-0.24.0 saves
  const hydratedBoundConstructs: BoundConstruct[] =
    data.combat.bindingState.boundConstructs.map((raw) => {
      const unit = syncedUnits.find((u) => u.boundInstanceId === raw.instanceId);
      const level = raw.level ?? 1;
      const xp = raw.xp ?? 0;
      const xpToNextLevel =
        raw.xpToNextLevel ?? getConstructXpToNextLevel(level);
      const maxHp = raw.maxHp ?? unit?.maxHp ?? 40;
      const hp = Math.max(0, Math.min(maxHp, raw.hp ?? unit?.hp ?? maxHp));
      const attack = raw.attack ?? Math.max(0, unit?.bonusDamage ?? 0);
      const defense = raw.defense ?? Math.max(0, unit?.armor ?? 0);
      return {
        instanceId: raw.instanceId,
        templateId: raw.templateId,
        lockedCost: raw.lockedCost,
        level,
        xp,
        xpToNextLevel,
        maxHp,
        hp,
        attack,
        defense,
      };
    });

  const hydratedByInstanceId = new Map(
    hydratedBoundConstructs.map((c) => [c.instanceId, c])
  );
  const hydratedUnits = syncedUnits.map((unit) => {
    if (!unit.boundInstanceId) {
      return unit;
    }
    const bound = hydratedByInstanceId.get(unit.boundInstanceId);
    if (!bound) {
      return unit;
    }
    return {
      ...unit,
      maxHp: bound.maxHp,
      hp: Math.max(0, Math.min(bound.maxHp, unit.hp)),
      bonusDamage: bound.attack,
      armor: bound.defense,
    };
  });

  const effectiveGrid = buildEffectiveGrid(data.combat.grid, data.doors);
  const occupiedKeys = new Set<string>();
  for (const npc of data.npcs) {
    occupiedKeys.add(`${npc.position.x},${npc.position.y}`);
  }
  for (const forge of data.forges) {
    occupiedKeys.add(`${forge.x},${forge.y}`);
  }
  for (const unit of hydratedUnits) {
    if (
      unit.hp > 0 &&
      isInBounds(effectiveGrid, unit.position) &&
      isWalkable(effectiveGrid, unit.position)
    ) {
      occupiedKeys.add(`${unit.position.x},${unit.position.y}`);
    }
  }
  const fallbackSpawn: Position =
    Object.values(data.spawns)[0] ?? data.exitTile;

  // Safeguard legacy/migrated saves: snap any out-of-bounds or wall-blocked unit
  // deterministically to the nearest walkable tile via BFS while keeping valid tiles lossless.
  const safeUnits = hydratedUnits.map((unit) => {
    if (
      isInBounds(effectiveGrid, unit.position) &&
      isWalkable(effectiveGrid, unit.position)
    ) {
      return unit;
    }
    const snapped = findNearestWalkableTileBfs(
      effectiveGrid,
      unit.position,
      occupiedKeys,
      fallbackSpawn
    );
    occupiedKeys.add(`${snapped.x},${snapped.y}`);
    return {
      ...unit,
      position: snapped,
    };
  });

  const defaultMechanics =
    BASE_MECHANICS_SKILL +
    getClassMechanicsBonus(data.playerClassId) +
    data.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
  const trainedLeadership =
    typeof data.trainedSkillRanks.leadership === "number" &&
    Number.isFinite(data.trainedSkillRanks.leadership) &&
    data.trainedSkillRanks.leadership > 0
      ? Math.floor(data.trainedSkillRanks.leadership)
      : 0;
  const defaultLeadership =
    BASE_LEADERSHIP_SKILL +
    getClassLeadershipBonus(data.playerClassId) +
    data.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT +
    trainedLeadership;
  const restoredSkills: Record<string, number> = { ...data.skills };
  if (restoredSkills.mechanics === undefined) {
    restoredSkills.mechanics = defaultMechanics;
  }
  if (restoredSkills.leadership === undefined) {
    restoredSkills.leadership = defaultLeadership;
  }

  const hydratedNpcRoutineStates =
    Object.keys(data.npcRoutineStatesByNpcId).length > 0
      ? data.npcRoutineStatesByNpcId
      : createInitialNpcRoutineStates(data.npcs);

  // Legacy saves (pre-0.28.0) skip the prologue and treat already-recorded zones as visited.
  const restoredSeenPrologue = data.seenPrologue ?? true;
  const restoredVisitedSet = new Set<string>(data.visitedZones ?? []);
  for (const snapZoneId of Object.keys(data.zoneStatesById)) {
    restoredVisitedSet.add(snapZoneId);
  }
  restoredVisitedSet.add(data.zoneId);
  const restoredVisitedZones = [...restoredVisitedSet];

  const restored: GameSessionState = {
    zoneId: data.zoneId,
    zoneName: data.zoneName,
    zoneTheme: data.zoneTheme,
    isTown: data.isTown,
    zoneLighting: data.zoneLighting,
    day: data.day,
    seenPrologue: restoredSeenPrologue,
    visitedZones: restoredVisitedZones,
    zoneStatesById: data.zoneStatesById,
    hostileTowns: data.hostileTowns,
    trainedSkillRanks: data.trainedSkillRanks,
    mode: data.mode,
    exitTile: data.exitTile,
    spawns: data.spawns,
    exits: data.exits,
    interiorTiles: data.interiorTiles,
    zoneCleared: data.zoneCleared,
    zoneClearReason: data.zoneClearReason,
    endingTriggered: data.endingTriggered,
    continueAfterEnding: data.continueAfterEnding,
    resolvedEndingId: data.resolvedEndingId,
    combat: {
      grid: data.combat.grid,
      units: safeUnits,
      bindingState: {
        ...data.combat.bindingState,
        boundConstructs: hydratedBoundConstructs,
      },
      startingSide: data.combat.startingSide,
      activeSide: data.combat.activeSide,
      round: data.combat.round,
      rngState: data.combat.rngState,
    },
    factions: hydrateFactionState(data.factions),
    surfaces,
    props: data.props,
    doors: data.doors,
    levers: data.levers,
    traps: data.traps,
    forges: data.forges,
    patrolStatesByUnitId: data.patrolStatesByUnitId,
    aggroRadiusByUnitId: data.aggroRadiusByUnitId,
    npcRoutineStatesByNpcId: hydratedNpcRoutineStates,
    townTick: data.townTick,
    fog,
    facingByUnitId: data.facingByUnitId,
    npcs: data.npcs,
    playerClassId: data.playerClassId,
    playerClassName: data.playerClassName ?? playerUnit?.name ?? "Artificer",
    combatBreathRegen: data.combatBreathRegen,
    attributes: data.attributes,
    level: data.level,
    xp: data.xp,
    gold: data.gold,
    completedQuestIds: data.completedQuestIds,
    unspentAttributePoints: data.unspentAttributePoints,
    clearedBonusZones: data.clearedBonusZones,
    inventory: data.inventory,
    equippedItemIds: data.equippedItemIds,
    equippedSkillIds: data.equippedSkillIds,
    skills: restoredSkills,
    selectedUnitId:
      data.selectedUnitId === undefined
        ? (playerUnit?.id ?? null)
        : data.selectedUnitId,
    activeDialogue: data.activeDialogue,
    activePedestal: data.activePedestal,
    activeRelicId: data.activeRelicId,
    consumedRelics: data.consumedRelics,
    sealedRelics: data.sealedRelics,
    cooldownsByUnitId: data.cooldownsByUnitId,
    debuffsByUnitId: data.debuffsByUnitId,
    buffsByUnitId: data.buffsByUnitId,
    log: data.log,
  };

  return { ok: true, session: recomputeFogOfWar(restored) };
}
