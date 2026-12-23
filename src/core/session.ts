import { z } from "zod";
import {
  bindConstruct,
  createBindingState,
  restoreSoulBreath,
  setMaxSoulBreath,
  unbindConstruct,
} from "./binding";
import {
  attackUnit,
  createCombatState,
  createCombatantFromConstruct,
  endTurn,
  getCombatOutcome,
  moveUnit,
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
]);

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

export interface GameSessionState {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly zoneTheme: ZoneTheme;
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
  readonly skills: Readonly<Record<string, number>>;
  readonly selectedUnitId: string | null;
  readonly activeDialogue: ActiveDialogueState | null;
  readonly activePedestal: ActivePedestalState | null;
  readonly log: readonly string[];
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
    .filter((prop) => prop.type === "vial_pedestal" || prop.type === "brazier")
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
      combat: refreshPlayerSideAp(session.combat),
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
  options: { readonly seed?: number; readonly maxSoulBreath?: number } = {}
): GameSessionState {
  const grid = createGridMap(zone.width, zone.height, zone.walls);
  const bindingState = createBindingState({
    maxSoulBreath: options.maxSoulBreath ?? 100,
  });

  const playerUnit: Combatant = {
    id: "player",
    name: "Artificer",
    faction: "player",
    isPlayer: true,
    position: { x: zone.playerStart.x, y: zone.playerStart.y },
    hp: 65,
    maxHp: 65,
    currentAp: 6,
    maxAp: 6,
    initiative: 6,
    armor: 1,
    accuracy: 5,
    evasion: 0,
    critChance: 15,
    critMultiplier: 1.5,
    attack: {
      type: "melee",
      damage: "1d8+3",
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
    skills: { persuasion: 4, lore: 3 },
    selectedUnitId: "player",
    activeDialogue: null,
    activePedestal: null,
    log: [
      `Entered ${zone.name}. Click to explore, speak with Magister Veylan, or press Space for Combat Mode.`,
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

export function shapeConstructInSession(
  session: GameSessionState,
  constructCatalog: ConstructCatalog,
  templateId: string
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

  const boundResult = bindConstruct(
    session.combat.bindingState,
    constructCatalog,
    templateId
  );
  if (!boundResult.ok) {
    return boundResult;
  }

  const template = constructCatalog[templateId];
  const combatant = createCombatantFromConstruct({
    id: boundResult.construct.instanceId,
    boundConstruct: boundResult.construct,
    template,
    position: spawnTile,
    faction: "player",
    armor: template.id === "ironback_boar" ? 2 : 0,
    attackApCost: 5,
  });

  const nextSession = recomputeFogOfWar({
    ...session,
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

  return {
    ok: true,
    unitId: combatant.id,
    session: checkAutoCombatTrigger(nextSession),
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

  const nextUnits = session.combat.units.filter(
    (unit) => unit.boundInstanceId !== instanceId
  );
  const nextSelected =
    session.selectedUnitId === instanceId ? "player" : session.selectedUnitId;

  return {
    ok: true,
    session: recomputeFogOfWar({
      ...session,
      combat: {
        ...session.combat,
        bindingState: unbound.state,
        units: nextUnits,
      },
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
  targetId: string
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

  return {
    ok: true,
    session: {
      ...combatSession,
      combat: res.state,
      facingByUnitId: nextFacing,
      zoneCleared,
      zoneClearReason,
      log: appendLog(combatSession.log, ...entries),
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
  factionCatalog: FactionCatalog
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

  return {
    ok: true,
    session: {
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
    },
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
  factionCatalog: FactionCatalog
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

  return {
    ok: true,
    shifts: choiceRes.shifts,
    skillCheckResult: choiceRes.skillCheckResult,
    session: {
      ...session,
      combat: nextCombat,
      factions: choiceRes.factionState,
      activeDialogue: {
        ...session.activeDialogue,
        nodeId: choiceRes.nextNodeId,
      },
      log: appendLog(session.log, ...entries),
    },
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
      current = {
        ...current,
        combat: backToPlayer.state,
        log: appendLog(
          current.log,
          `--- Round ${backToPlayer.state.round}: Your turn ---`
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
    const restored: GameSessionState = {
      ...(candidate as GameSessionState),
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
      activePedestal: candidate.activePedestal ?? null,
    };

    return { ok: true, session: recomputeFogOfWar(restored) };
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Unknown JSON parse error";
    return fail("INVALID_SAVE", `Could not parse save data: ${msg}`);
  }
}
