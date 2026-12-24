import { getCombatOutcome, type CombatState, type Combatant } from "./combat";
import { createGridMap, isWalkable, type Position } from "./grid";
import { detectNearbyTraps } from "./interactivity";
import {
  createInitialAggroRadii,
  createInitialPatrolStates,
} from "./patrol";
import {
  appendLog,
  buildSurfaceGrid,
  countLivingHostiles,
  createEmptyFog,
  fail,
  recomputeFogOfWar,
  restoreBreathToEffectiveMax,
  type FacingDirection,
  type GameSessionState,
  type SessionResult,
  type ZoneCatalog,
  type ZoneSnapshot,
} from "./sessionShared";
import {
  DEFAULT_WORLD_MAP_CATALOG,
  type WorldMapCatalog,
  type WorldMapNodeStatus,
  type WorldMapNodeView,
  type WorldMapStateView,
} from "./worldMap";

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
    doors: session.doors.map((door) => ({ ...door })),
    levers: session.levers.map((lever) => ({ ...lever })),
    traps: session.traps.map((trap) => ({ ...trap })),
    forges: session.forges.map((forge) => ({ ...forge })),
    patrolStatesByUnitId: { ...session.patrolStatesByUnitId },
    aggroRadiusByUnitId: { ...session.aggroRadiusByUnitId },
    facingByUnitId,
    playerReturnPos: player
      ? { x: player.position.x, y: player.position.y }
      : { x: session.exitTile.x, y: session.exitTile.y },
  };
}

function isZoneClearedForProgression(
  session: GameSessionState,
  zoneId: string
): boolean {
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

/**
 * Single source of truth for zone unlocks driven by data/worldMap.json (via worldMap.ts),
 * while preserving legacy visited-zone unlock compatibility for pre-0.14 saves.
 */
export function getUnlockedZoneIds(
  session: GameSessionState,
  worldMap: WorldMapCatalog = DEFAULT_WORLD_MAP_CATALOG
): ReadonlySet<string> {
  const unlocked = new Set<string>([worldMap.startZoneId, session.zoneId]);
  for (const visitedId of Object.keys(session.zoneStatesById)) {
    unlocked.add(visitedId);
  }
  for (const node of worldMap.nodes) {
    if (unlocked.has(node.id)) {
      continue;
    }
    if (!node.unlockRequiresClearedZoneId && !node.unlockRequiresQuestId) {
      if (node.unlockedAtStart) {
        unlocked.add(node.id);
      }
      continue;
    }
    const questMet =
      node.unlockRequiresQuestId !== null &&
      session.completedQuestIds.includes(node.unlockRequiresQuestId);
    const zoneCleared =
      node.unlockRequiresClearedZoneId !== null &&
      isZoneClearedForProgression(session, node.unlockRequiresClearedZoneId);
    if (questMet || zoneCleared) {
      unlocked.add(node.id);
    }
  }
  return unlocked;
}

export function getZoneLockReason(
  session: GameSessionState,
  targetZoneId: string,
  worldMap: WorldMapCatalog = DEFAULT_WORLD_MAP_CATALOG
): string | null {
  if (getUnlockedZoneIds(session, worldMap).has(targetZoneId)) {
    return null;
  }
  const node = worldMap.nodesById[targetZoneId];
  if (node?.lockReason) {
    return node.lockReason;
  }
  return "Clear the previous zone to unlock this location.";
}

export function canTravelToZone(
  session: GameSessionState,
  targetZoneId: string,
  worldMap: WorldMapCatalog = DEFAULT_WORLD_MAP_CATALOG
): boolean {
  return (
    session.mode === "exploration" &&
    getCombatOutcome(session.combat) !== "defeat" &&
    targetZoneId !== session.zoneId &&
    getUnlockedZoneIds(session, worldMap).has(targetZoneId)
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
  const unlockedZoneIds = getUnlockedZoneIds(session, worldMap);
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
    const lockReason = unlocked
      ? null
      : getZoneLockReason(session, node.id, worldMap);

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
  const unlockedZoneIds = getUnlockedZoneIds(session, worldMap);
  if (!unlockedZoneIds.has(targetZoneId)) {
    return fail(
      "ZONE_LOCKED",
      getZoneLockReason(session, targetZoneId, worldMap) ??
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
  const targetDoors = existingSnapshot
    ? existingSnapshot.doors.map((door) => ({ ...door }))
    : (targetZone.doors ?? []).map((door) => ({ ...door }));
  const targetLevers = existingSnapshot
    ? existingSnapshot.levers.map((lever) => ({ ...lever }))
    : (targetZone.levers ?? []).map((lever) => ({ ...lever }));
  const targetTraps = existingSnapshot
    ? existingSnapshot.traps.map((trap) => ({ ...trap }))
    : (targetZone.traps ?? []).map((trap) => ({ ...trap }));
  const targetForges = existingSnapshot
    ? existingSnapshot.forges.map((forge) => ({ ...forge }))
    : (targetZone.forges ?? []).map((forge) => ({ ...forge }));
  const targetPatrolStates = existingSnapshot
    ? { ...(existingSnapshot.patrolStatesByUnitId ?? {}) }
    : createInitialPatrolStates(targetZone.enemies);
  const targetAggroRadii = existingSnapshot
    ? { ...(existingSnapshot.aggroRadiusByUnitId ?? {}) }
    : createInitialAggroRadii(targetZone.enemies);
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
  for (const door of targetDoors) {
    if (!door.isOpen) {
      blockedKeys.add(`${door.x},${door.y}`);
    }
  }
  for (const forge of targetForges) {
    blockedKeys.add(`${forge.x},${forge.y}`);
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
    doors: targetDoors,
    levers: targetLevers,
    traps: targetTraps,
    forges: targetForges,
    patrolStatesByUnitId: targetPatrolStates,
    aggroRadiusByUnitId: targetAggroRadii,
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

  return {
    ok: true,
    session: detectNearbyTraps(recomputeFogOfWar(arrivedSession)).session,
  };
}
