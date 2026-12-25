import { getCombatOutcome } from "./combat";
import {
  findShortestPath,
  hasLineOfSight,
  isWalkable,
  positionsEqual,
  type Position,
} from "./grid";
import {
  VISION_RADIUS,
  appendLog,
  buildEffectiveGrid,
  refreshPlayerSideAp,
  type EnemyPatrolState,
  type FacingDirection,
  type GameSessionState,
  type ZoneEnemy,
} from "./sessionShared";

function computeStepFacing(from: Position, to: Position): FacingDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "se" : "nw";
  }
  return dy >= 0 ? "sw" : "ne";
}

function advancePingPongIndex(
  routeLength: number,
  currentIndex: number,
  direction: 1 | -1
): { readonly waypointIndex: number; readonly direction: 1 | -1 } {
  if (routeLength <= 1) {
    return { waypointIndex: 0, direction: 1 };
  }
  let nextDir = direction;
  let nextIdx = currentIndex + nextDir;
  if (nextIdx >= routeLength || nextIdx < 0) {
    nextDir = (nextDir * -1) as 1 | -1;
    nextIdx = currentIndex + nextDir;
  }
  return {
    waypointIndex: Math.max(0, Math.min(routeLength - 1, nextIdx)),
    direction: nextDir,
  };
}

export function createInitialPatrolStates(
  enemies: readonly ZoneEnemy[]
): Readonly<Record<string, EnemyPatrolState>> {
  const states: Record<string, EnemyPatrolState> = {};
  for (const enemy of enemies) {
    const route = enemy.patrolRoute;
    if (!route || route.length < 2) {
      continue;
    }
    const cleanRoute = route.map((wp) => ({ x: wp.x, y: wp.y }));
    const startsAtFirst = positionsEqual(enemy.position, cleanRoute[0]);
    states[enemy.id] = {
      route: cleanRoute,
      waypointIndex: startsAtFirst ? 1 : 0,
      direction: 1,
    };
  }
  return states;
}

export function createInitialAggroRadii(
  enemies: readonly ZoneEnemy[]
): Readonly<Record<string, number>> {
  const radii: Record<string, number> = {};
  for (const enemy of enemies) {
    if (enemy.aggroRadius !== undefined && enemy.aggroRadius >= 1) {
      radii[enemy.id] = Math.floor(enemy.aggroRadius);
    }
  }
  return radii;
}

/**
 * Returns IDs of all living hostile enemies that currently detect a living player-side unit
 * within their aggroRadius (or default VISION_RADIUS when omitted) with clear Line of Sight
 * (blocked by walls and closed doors).
 */
export function getAlertedHostileIds(
  session: GameSessionState,
  defaultRadius = VISION_RADIUS
): readonly string[] {
  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const observers = session.combat.units.filter(
    (unit) => unit.faction === "player" && unit.hp > 0
  );
  if (observers.length === 0) {
    return [];
  }

  const alerted: string[] = [];
  for (const unit of session.combat.units) {
    if (unit.faction !== "enemy" || unit.hp <= 0) {
      continue;
    }
    const explicitRadius = session.aggroRadiusByUnitId[unit.id];
    const effectiveRadius =
      explicitRadius !== undefined ? explicitRadius : defaultRadius;
    const rSq = effectiveRadius * effectiveRadius;

    // Legacy enemies without explicit aggroRadius preserve exact fog-visibility semantics
    if (explicitRadius === undefined) {
      const vis = session.fog[unit.position.y]?.[unit.position.x] ?? 0;
      if (vis !== 2) {
        continue;
      }
    }

    const spotsPlayerSide = observers.some((observer) => {
      const dx = unit.position.x - observer.position.x;
      const dy = unit.position.y - observer.position.y;
      return (
        dx * dx + dy * dy <= rSq &&
        hasLineOfSight(effectiveGrid, unit.position, observer.position)
      );
    });

    if (spotsPlayerSide) {
      alerted.push(unit.id);
    }
  }

  return alerted;
}

/**
 * Advances every living patrolling enemy one tile along its ping-pong patrolRoute during Peace Mode.
 * Respects walls, closed doors, solid props, forges, NPCs, and other living units without getting stuck.
 */
export function advanceEnemyPatrols(session: GameSessionState): {
  readonly session: GameSessionState;
  readonly movedEnemyIds: readonly string[];
} {
  if (session.mode !== "exploration") {
    return { session, movedEnemyIds: [] };
  }

  const patrolEntries = Object.entries(session.patrolStatesByUnitId);
  if (patrolEntries.length === 0) {
    return { session, movedEnemyIds: [] };
  }

  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const staticBlocked: Position[] = [
    ...session.npcs.map((npc) => npc.position),
    ...session.props
      .filter(
        (prop) =>
          prop.type === "vial_pedestal" ||
          prop.type === "brazier" ||
          prop.type === "chest" ||
          prop.type === "ash_tree" ||
          prop.type === "boulder" ||
          prop.type === "market_stall" ||
          prop.type === "bonfire" ||
          prop.type === "supply_crates"
      )
      .map((prop) => prop.position),
    ...session.forges.map((forge) => ({ x: forge.x, y: forge.y })),
  ];

  let nextUnits = [...session.combat.units];
  const nextFacing: Record<string, FacingDirection> = {
    ...session.facingByUnitId,
  };
  const nextPatrolStates: Record<string, EnemyPatrolState> = {
    ...session.patrolStatesByUnitId,
  };
  const movedEnemyIds: string[] = [];

  for (const [enemyId, rawState] of patrolEntries) {
    const unitIndex = nextUnits.findIndex(
      (u) => u.id === enemyId && u.faction === "enemy" && u.hp > 0
    );
    if (unitIndex === -1) {
      continue;
    }
    const route = rawState.route;
    if (route.length < 2) {
      continue;
    }

    const enemy = nextUnits[unitIndex];
    let waypointIndex = Math.max(
      0,
      Math.min(route.length - 1, rawState.waypointIndex)
    );
    let direction: 1 | -1 = rawState.direction === -1 ? -1 : 1;

    if (positionsEqual(enemy.position, route[waypointIndex])) {
      const advanced = advancePingPongIndex(
        route.length,
        waypointIndex,
        direction
      );
      waypointIndex = advanced.waypointIndex;
      direction = advanced.direction;
    }

    const dynamicBlocked: Position[] = [
      ...staticBlocked,
      ...nextUnits
        .filter((other) => other.id !== enemy.id && other.hp > 0)
        .map((other) => other.position),
    ];

    const findNextStep = (
      targetIdx: number
    ): readonly Position[] | null => {
      const target = route[targetIdx];
      if (!isWalkable(effectiveGrid, target)) {
        return null;
      }
      return findShortestPath(
        effectiveGrid,
        enemy.position,
        target,
        dynamicBlocked
      );
    };

    let path = findNextStep(waypointIndex);
    if (!path || path.length === 0) {
      // Try reversing direction if a door or unit blocks the forward waypoint
      const reversed = advancePingPongIndex(
        route.length,
        waypointIndex,
        (direction * -1) as 1 | -1
      );
      const altPath = findNextStep(reversed.waypointIndex);
      if (altPath && altPath.length > 0) {
        waypointIndex = reversed.waypointIndex;
        direction = reversed.direction;
        path = altPath;
      }
    }

    if (!path || path.length === 0) {
      nextPatrolStates[enemyId] = { route, waypointIndex, direction };
      continue;
    }

    const step = path[0];
    nextFacing[enemyId] = computeStepFacing(enemy.position, step);
    nextUnits[unitIndex] = {
      ...enemy,
      position: { x: step.x, y: step.y },
    };
    movedEnemyIds.push(enemyId);

    if (positionsEqual(step, route[waypointIndex])) {
      const advanced = advancePingPongIndex(
        route.length,
        waypointIndex,
        direction
      );
      waypointIndex = advanced.waypointIndex;
      direction = advanced.direction;
    }

    nextPatrolStates[enemyId] = { route, waypointIndex, direction };
  }

  if (movedEnemyIds.length === 0) {
    return { session, movedEnemyIds: [] };
  }

  return {
    movedEnemyIds,
    session: {
      ...session,
      combat: {
        ...session.combat,
        units: nextUnits,
      },
      facingByUnitId: nextFacing,
      patrolStatesByUnitId: nextPatrolStates,
    },
  };
}

/**
 * Checks whether any living hostile detects the player/party within its aggroRadius + LoS.
 * If spotted during Peace Mode, transitions into Combat Mode with a clear Chronicle alert.
 */
export function checkPatrolAggroTrigger(session: GameSessionState): {
  readonly session: GameSessionState;
  readonly alertedEnemyIds: readonly string[];
} {
  if (session.mode !== "exploration") {
    return { session, alertedEnemyIds: [] };
  }
  if (getCombatOutcome(session.combat) !== "ongoing") {
    return { session, alertedEnemyIds: [] };
  }

  const alertedEnemyIds = getAlertedHostileIds(session);
  if (alertedEnemyIds.length === 0) {
    return { session, alertedEnemyIds: [] };
  }

  const alertedNames = alertedEnemyIds
    .map((id) => session.combat.units.find((u) => u.id === id)?.name)
    .filter((name): name is string => typeof name === "string");

  const alertLine =
    alertedNames.length === 1
      ? `${alertedNames[0]} spotted you — entering Combat Mode!`
      : alertedNames.length > 1
        ? `${alertedNames.join(" and ")} spotted you — entering Combat Mode!`
        : "Hostile spotted — entering Combat Mode.";

  return {
    alertedEnemyIds,
    session: {
      ...session,
      mode: "combat",
      combat: refreshPlayerSideAp(session.combat),
      log: appendLog(session.log, alertLine),
    },
  };
}
