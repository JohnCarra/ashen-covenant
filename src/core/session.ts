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
  createFactionState,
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
  playerStart: PositionSchema,
  exitTile: PositionSchema,
  npcs: z.array(ZoneNpcSchema).default([]),
  enemies: z.array(ZoneEnemySchema).default([]),
});

export const ZoneListSchema = z.array(ZoneDefinitionSchema);

export type ZoneTheme = z.infer<typeof ZoneThemeSchema>;
export type ZoneNpc = z.infer<typeof ZoneNpcSchema>;
export type ZoneEnemy = z.infer<typeof ZoneEnemySchema>;
export type ZoneDefinition = z.infer<typeof ZoneDefinitionSchema>;
export type ZoneCatalog = Readonly<Record<string, ZoneDefinition>>;

export interface ActiveDialogueState {
  readonly dialogueId: string;
  readonly npcId: string;
  readonly nodeId: string;
}

export interface GameSessionState {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly zoneTheme: ZoneTheme;
  readonly exitTile: Position;
  readonly zoneCleared: boolean;
  readonly zoneClearReason: "guards_defeated" | "exit_reached" | null;
  readonly combat: CombatState;
  readonly factions: FactionState;
  readonly npcs: readonly ZoneNpc[];
  readonly skills: Readonly<Record<string, number>>;
  readonly selectedUnitId: string | null;
  readonly activeDialogue: ActiveDialogueState | null;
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
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };

const MAX_LOG_ENTRIES = 40;
const FORBIDDEN_VIAL_SOUL_BREATH_BONUS = 40;
const VEYLAN_KEY_HP_PENALTY = 10;

function fail(
  code: string,
  message: string
): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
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

function getBlockedPositions(
  session: GameSessionState,
  ignoreUnitId?: string
): readonly Position[] {
  const unitPositions = session.combat.units
    .filter((unit) => unit.id !== ignoreUnitId && unit.hp > 0)
    .map((unit) => unit.position);
  return [...unitPositions, ...getNpcPositions(session)];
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
        throw new Error(`NPC "${npc.id}" in zone "${zone.id}" is on a wall or out of bounds`);
      }
      const key = `${npc.position.x},${npc.position.y}`;
      if (occupied.has(key)) {
        throw new Error(`NPC "${npc.id}" overlaps another entity at (${npc.position.x}, ${npc.position.y})`);
      }
      occupied.add(key);
    }

    for (const enemy of zone.enemies) {
      if (seenIds.has(enemy.id)) {
        throw new Error(`Duplicate entity id "${enemy.id}" in zone "${zone.id}"`);
      }
      seenIds.add(enemy.id);
      if (!isWalkable(grid, enemy.position)) {
        throw new Error(`Enemy "${enemy.id}" in zone "${zone.id}" is on a wall or out of bounds`);
      }
      const key = `${enemy.position.x},${enemy.position.y}`;
      if (occupied.has(key)) {
        throw new Error(`Enemy "${enemy.id}" overlaps another entity at (${enemy.position.x}, ${enemy.position.y})`);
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

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    zoneTheme: zone.theme,
    exitTile: { x: zone.exitTile.x, y: zone.exitTile.y },
    zoneCleared: false,
    zoneClearReason: null,
    combat,
    factions,
    npcs: zone.npcs.map((npc) => ({
      ...npc,
      position: { x: npc.position.x, y: npc.position.y },
    })),
    skills: { persuasion: 4, lore: 3 },
    selectedUnitId: "player",
    activeDialogue: null,
    log: [
      `Entered ${zone.name}. Speak with Magister Veylan, Shape constructs, or engage the guards.`,
    ],
  };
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
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: -1, y: 0 },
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
  if (session.combat.activeSide !== "player") {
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

  return {
    ok: true,
    unitId: combatant.id,
    session: {
      ...session,
      combat: {
        ...session.combat,
        bindingState: boundResult.state,
        units: [...session.combat.units, combatant],
      },
      selectedUnitId: combatant.id,
      log: appendLog(
        session.log,
        `Shaped ${template.name} (locked ${boundResult.construct.lockedCost} Soul-Breath).`
      ),
    },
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
    session: {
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
    },
  };
}

export function getReachableTiles(
  session: GameSessionState,
  unitId: string
): readonly ReachableTile[] {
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

  // Also ensure BFS does not route through NPC tiles
  const npcWalls = session.npcs.map((npc) => npc.position);
  const patchedGrid = createGridMap(
    session.combat.grid.width,
    session.combat.grid.height,
    [
      ...session.combat.grid.tiles.flatMap((row, y) =>
        row.flatMap((tile, x) => (tile === "wall" ? [{ x, y }] : []))
      ),
      ...npcWalls,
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
    entries.push(`${unit.name} moved ${moveResult.apSpent} tile${moveResult.apSpent === 1 ? "" : "s"}.`);
  }
  if (reachedExit && !session.zoneCleared) {
    entries.push("Reached the Foundry exit gate! Zone cleared — save or keep exploring.");
  }

  return {
    ok: true,
    session: {
      ...session,
      combat: {
        ...moveResult.state,
        grid: session.combat.grid,
      },
      zoneCleared,
      zoneClearReason,
      log: appendLog(session.log, ...entries),
    },
  };
}

export function attackUnitInSession(
  session: GameSessionState,
  attackerId: string,
  targetId: string
): SessionResult {
  const attacker = session.combat.units.find((u) => u.id === attackerId);
  const target = session.combat.units.find((u) => u.id === targetId);
  const res = attackUnit(session.combat, attackerId, targetId);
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

  let zoneCleared = session.zoneCleared;
  let zoneClearReason = session.zoneClearReason;
  if (res.outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    entries.push("Foundry guards defeated! Reach the eastern gate or save your progress.");
  } else if (res.outcome === "defeat") {
    entries.push("Your Artificer fell. Load a save or start a New Game.");
  }

  return {
    ok: true,
    session: {
      ...session,
      combat: res.state,
      zoneCleared,
      zoneClearReason,
      log: appendLog(session.log, ...entries),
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

  // Forbidden Vial accepted → +40 Max & current Soul-Breath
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

  // Veylan cipher obtained → shakes guards' armor & lowers HP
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

    // First try attacking from current tile
    const immediateAttack = tryAttackClosestTarget(current, enemyId);
    if (immediateAttack) {
      current = immediateAttack;
      continue;
    }

    // Otherwise step toward the nearest reachable tile adjacent to a living player/construct
    const enemy = current.combat.units.find((u) => u.id === enemyId);
    if (!enemy || enemy.hp <= 0 || enemy.currentAp <= 0) {
      continue;
    }

    const livingTargets = current.combat.units.filter(
      (u) => u.faction === "player" && u.hp > 0
    );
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
        const goal = { x: target.position.x + dir.x, y: target.position.y + dir.y };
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

  // Hand turn back to player if combat is still ongoing
  if (getCombatOutcome(current.combat) === "ongoing") {
    const backToPlayer = endTurn(current.combat);
    if (backToPlayer.ok) {
      current = {
        ...current,
        combat: backToPlayer.state,
        log: appendLog(current.log, `--- Round ${backToPlayer.state.round}: Your turn ---`),
      };
    }
  }

  // Make sure selectedUnitId points to a living player unit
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

  return { ok: true, session: current };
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
      return fail("INVALID_SAVE", "Save data is missing required game state fields");
    }

    return { ok: true, session: candidate as GameSessionState };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown JSON parse error";
    return fail("INVALID_SAVE", `Could not parse save data: ${msg}`);
  }
}
