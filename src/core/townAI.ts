import {
  findShortestPath,
  isWalkable,
  manhattanDistance,
  positionsEqual,
  type Position,
} from "./grid";
import {
  buildEffectiveGrid,
  type FacingDirection,
  type GameSessionState,
  type NpcBarkEvent,
  type NpcRoutineState,
  type ZoneNpc,
} from "./sessionShared";
import { isTownHostile } from "./towns";

export const DEFAULT_NPC_PAUSE_TURNS = 1;
export const DEFAULT_NPC_TALK_PAUSE_TURNS = 3;
export const DEFAULT_NPC_BARK_COOLDOWN = 6;
export const NPC_BARK_HEAR_RADIUS = 8;

const CARDINAL_DIRS: readonly Position[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

function computeNpcStepFacing(from: Position, to: Position): FacingDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "se" : "nw";
  }
  return dy >= 0 ? "sw" : "ne";
}

function advancePingPongWaypoint(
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

function hashDeterministic(seed: string, tick: number): number {
  let hash = 2166136261 ^ (tick * 2654435761);
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Builds initial pure routine/bark tracking states for every NPC that has
 * a `townRoutine`, positive `wanderRadius`, or ambient `barks`.
 */
export function createInitialNpcRoutineStates(
  npcs: readonly ZoneNpc[]
): Readonly<Record<string, NpcRoutineState>> {
  const states: Record<string, NpcRoutineState> = {};
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const hasRoutine = Boolean(
      npc.townRoutine && npc.townRoutine.waypoints.length >= 2
    );
    const hasWander = (npc.wanderRadius ?? 0) > 0;
    const hasBarks = Boolean(npc.barks && npc.barks.length > 0);
    if (!hasRoutine && !hasWander && !hasBarks) {
      continue;
    }

    const waypoints = npc.townRoutine?.waypoints ?? [];
    const startsAtFirst =
      waypoints.length >= 2 && positionsEqual(npc.position, waypoints[0]);

    states[npc.id] = {
      homePosition: { x: npc.position.x, y: npc.position.y },
      waypointIndex: startsAtFirst ? 1 : 0,
      direction: 1,
      pauseRemaining: 0,
      talkPauseTurns: 0,
      barkCooldown: (i * 2) % DEFAULT_NPC_BARK_COOLDOWN,
      nextBarkIndex: 0,
    };
  }
  return states;
}

/**
 * Pauses an NPC's town movement routine briefly when the player initiates or
 * finishes speaking with them, and turns them toward the player.
 */
export function pauseNpcRoutineForDialogue(
  session: GameSessionState,
  npcId: string,
  turns = DEFAULT_NPC_TALK_PAUSE_TURNS
): GameSessionState {
  const npc = session.npcs.find((item) => item.id === npcId);
  if (!npc) {
    return session;
  }

  const safeTurns = Math.max(0, Math.floor(turns));
  const existing = session.npcRoutineStatesByNpcId[npcId];
  const nextState: NpcRoutineState = existing
    ? {
        ...existing,
        talkPauseTurns: Math.max(existing.talkPauseTurns, safeTurns),
      }
    : {
        homePosition: { x: npc.position.x, y: npc.position.y },
        waypointIndex: 0,
        direction: 1,
        pauseRemaining: 0,
        talkPauseTurns: safeTurns,
        barkCooldown: DEFAULT_NPC_BARK_COOLDOWN,
        nextBarkIndex: 0,
      };

  const player = session.combat.units.find(
    (unit) => unit.isPlayer === true && unit.hp > 0
  );
  const nextFacing: Record<string, FacingDirection> = player
    ? {
        ...session.facingByUnitId,
        [npcId]: computeNpcStepFacing(npc.position, player.position),
      }
    : { ...session.facingByUnitId };

  return {
    ...session,
    npcRoutineStatesByNpcId: {
      ...session.npcRoutineStatesByNpcId,
      [npcId]: nextState,
    },
    facingByUnitId: nextFacing,
  };
}

function collectStaticNpcObstacles(session: GameSessionState): Position[] {
  const obstacles: Position[] = [];
  for (const prop of session.props) {
    if (
      prop.type === "vial_pedestal" ||
      prop.type === "brazier" ||
      prop.type === "chest" ||
      prop.type === "ash_tree" ||
      prop.type === "boulder" ||
      prop.type === "market_stall" ||
      prop.type === "bonfire" ||
      prop.type === "supply_crates"
    ) {
      obstacles.push(prop.position);
    }
  }
  for (const forge of session.forges) {
    obstacles.push({ x: forge.x, y: forge.y });
  }
  // Keep NPCs off armed traps and off zone exits so exits are never blocked
  for (const trap of session.traps) {
    if (trap.armed) {
      obstacles.push({ x: trap.x, y: trap.y });
    }
  }
  for (const exit of session.exits) {
    obstacles.push({ x: exit.x, y: exit.y });
  }
  if (!session.isTown || session.exits.length === 0) {
    obstacles.push(session.exitTile);
  }
  return obstacles;
}

/**
 * Pure Peace-mode Town AI step:
 * - Advances friendly NPCs along `townRoutine` waypoints (with `pauseTurns` stops)
 *   or organically within `wanderRadius` of their home tile.
 * - Avoids walls, closed doors, hazards/traps, solid props, exits, and occupied tiles.
 * - Pauses an NPC while talking to them (`activeDialogue` or `talkPauseTurns > 0`).
 * - Suspends immediately in Combat mode or if the current town is hostile.
 * - Emits deterministic, cooldown-gated ambient bark events without flooding the Chronicle.
 */
export function advanceTownNpcs(session: GameSessionState): {
  readonly session: GameSessionState;
  readonly movedNpcIds: readonly string[];
  readonly barks: readonly NpcBarkEvent[];
} {
  if (
    session.mode !== "exploration" ||
    session.npcs.length === 0 ||
    isTownHostile(session, session.zoneId)
  ) {
    return { session, movedNpcIds: [], barks: [] };
  }

  const hasAnyBehavior = session.npcs.some(
    (npc) =>
      Boolean(npc.townRoutine && npc.townRoutine.waypoints.length >= 2) ||
      (npc.wanderRadius ?? 0) > 0 ||
      Boolean(npc.barks && npc.barks.length > 0)
  );
  if (!hasAnyBehavior) {
    return { session, movedNpcIds: [], barks: [] };
  }

  const nextTick = session.townTick + 1;
  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const staticBlocked = collectStaticNpcObstacles(session);
  const livingUnits = session.combat.units.filter((u) => u.hp > 0);
  const player = livingUnits.find((u) => u.isPlayer === true);

  const nextNpcs: ZoneNpc[] = session.npcs.map((npc) => ({
    ...npc,
    position: { x: npc.position.x, y: npc.position.y },
  }));
  const nextStates: Record<string, NpcRoutineState> = {
    ...session.npcRoutineStatesByNpcId,
  };
  const nextFacing: Record<string, FacingDirection> = {
    ...session.facingByUnitId,
  };
  const movedNpcIds: string[] = [];
  const barks: NpcBarkEvent[] = [];

  for (let i = 0; i < nextNpcs.length; i++) {
    const npc = nextNpcs[i];
    const hasRoutine = Boolean(
      npc.townRoutine && npc.townRoutine.waypoints.length >= 2
    );
    const wanderRadius = Math.max(0, Math.floor(npc.wanderRadius ?? 0));
    const hasBarks = Boolean(npc.barks && npc.barks.length > 0);
    if (!hasRoutine && wanderRadius === 0 && !hasBarks) {
      continue;
    }

    const baseState: NpcRoutineState = nextStates[npc.id] ?? {
      homePosition: { x: npc.position.x, y: npc.position.y },
      waypointIndex:
        hasRoutine &&
        positionsEqual(npc.position, npc.townRoutine!.waypoints[0])
          ? 1
          : 0,
      direction: 1,
      pauseRemaining: 0,
      talkPauseTurns: 0,
      barkCooldown: (i * 2) % DEFAULT_NPC_BARK_COOLDOWN,
      nextBarkIndex: 0,
    };

    let {
      waypointIndex,
      direction,
      pauseRemaining,
      talkPauseTurns,
      barkCooldown,
      nextBarkIndex,
    } = baseState;
    const homePosition = baseState.homePosition;
    const isTalkingNow = session.activeDialogue?.npcId === npc.id;

    // 1. Movement step (skipped while speaking or cooling down from dialogue)
    if (isTalkingNow) {
      talkPauseTurns = Math.max(talkPauseTurns, DEFAULT_NPC_TALK_PAUSE_TURNS);
    } else if (talkPauseTurns > 0) {
      talkPauseTurns -= 1;
    } else if (hasRoutine) {
      const routine = npc.townRoutine!;
      const waypoints = routine.waypoints;
      const pauseTurns = Math.max(
        0,
        Math.floor(routine.pauseTurns ?? DEFAULT_NPC_PAUSE_TURNS)
      );

      if (pauseRemaining > 0) {
        pauseRemaining -= 1;
      } else {
        waypointIndex = Math.max(0, Math.min(waypoints.length - 1, waypointIndex));
        if (positionsEqual(npc.position, waypoints[waypointIndex])) {
          const advanced = advancePingPongWaypoint(
            waypoints.length,
            waypointIndex,
            direction
          );
          waypointIndex = advanced.waypointIndex;
          direction = advanced.direction;
        }

        const dynamicBlocked: Position[] = [
          ...staticBlocked,
          ...livingUnits.map((u) => u.position),
          ...nextNpcs
            .filter((other) => other.id !== npc.id)
            .map((other) => other.position),
        ];

        const tryPathTo = (idx: number): readonly Position[] | null => {
          const target = waypoints[idx];
          if (!isWalkable(effectiveGrid, target)) {
            return null;
          }
          return findShortestPath(
            effectiveGrid,
            npc.position,
            target,
            dynamicBlocked
          );
        };

        let path = tryPathTo(waypointIndex);
        if (!path || path.length === 0) {
          const reversed = advancePingPongWaypoint(
            waypoints.length,
            waypointIndex,
            (direction * -1) as 1 | -1
          );
          const altPath = tryPathTo(reversed.waypointIndex);
          if (altPath && altPath.length > 0) {
            waypointIndex = reversed.waypointIndex;
            direction = reversed.direction;
            path = altPath;
          }
        }

        if (path && path.length > 0) {
          const step = path[0];
          nextFacing[npc.id] = computeNpcStepFacing(npc.position, step);
          nextNpcs[i] = {
            ...npc,
            position: { x: step.x, y: step.y },
          };
          movedNpcIds.push(npc.id);

          if (positionsEqual(step, waypoints[waypointIndex])) {
            pauseRemaining = pauseTurns;
            const advanced = advancePingPongWaypoint(
              waypoints.length,
              waypointIndex,
              direction
            );
            waypointIndex = advanced.waypointIndex;
            direction = advanced.direction;
          }
        }
      }
    } else if (wanderRadius > 0) {
      if (pauseRemaining > 0) {
        pauseRemaining -= 1;
      } else {
        const blockedKeys = new Set<string>();
        for (const pos of staticBlocked) {
          blockedKeys.add(`${pos.x},${pos.y}`);
        }
        for (const u of livingUnits) {
          blockedKeys.add(`${u.position.x},${u.position.y}`);
        }
        for (const other of nextNpcs) {
          if (other.id !== npc.id) {
            blockedKeys.add(`${other.position.x},${other.position.y}`);
          }
        }

        const candidates: Position[] = [];
        for (const dir of CARDINAL_DIRS) {
          const candidate = {
            x: npc.position.x + dir.x,
            y: npc.position.y + dir.y,
          };
          if (!isWalkable(effectiveGrid, candidate)) {
            continue;
          }
          if (blockedKeys.has(`${candidate.x},${candidate.y}`)) {
            continue;
          }
          if (manhattanDistance(candidate, homePosition) > wanderRadius) {
            continue;
          }
          candidates.push(candidate);
        }

        if (candidates.length > 0) {
          const h = hashDeterministic(npc.id, nextTick);
          const chosen = candidates[h % candidates.length];
          nextFacing[npc.id] = computeNpcStepFacing(npc.position, chosen);
          nextNpcs[i] = {
            ...npc,
            position: { x: chosen.x, y: chosen.y },
          };
          movedNpcIds.push(npc.id);
          pauseRemaining = 1 + ((h >>> 3) % 2);
        }
      }
    }

    // 2. Ambient bark cooldown & deterministic emission (max 1 bark per tick)
    const currentNpc = nextNpcs[i];
    if (hasBarks && !isTalkingNow) {
      if (barkCooldown > 0) {
        barkCooldown -= 1;
      } else if (barks.length === 0) {
        const isVisible =
          (session.fog[currentNpc.position.y]?.[currentNpc.position.x] ?? 0) ===
          2;
        const withinEarshot =
          !player ||
          manhattanDistance(player.position, currentNpc.position) <=
            NPC_BARK_HEAR_RADIUS;
        if (isVisible && withinEarshot) {
          const lines = currentNpc.barks!;
          const line = lines[nextBarkIndex % lines.length];
          barks.push({
            npcId: currentNpc.id,
            npcName: currentNpc.name,
            text: line,
            x: currentNpc.position.x,
            y: currentNpc.position.y,
          });
          nextBarkIndex = (nextBarkIndex + 1) % lines.length;
          barkCooldown = DEFAULT_NPC_BARK_COOLDOWN;
        }
      } else {
        // Stagger other ready NPCs by 1 tick so bubbles never pile up simultaneously
        barkCooldown = 1;
      }
    }

    nextStates[npc.id] = {
      homePosition,
      waypointIndex,
      direction,
      pauseRemaining,
      talkPauseTurns,
      barkCooldown,
      nextBarkIndex,
    };
  }

  return {
    movedNpcIds,
    barks,
    session: {
      ...session,
      townTick: nextTick,
      npcs: nextNpcs,
      npcRoutineStatesByNpcId: nextStates,
      facingByUnitId: nextFacing,
    },
  };
}
