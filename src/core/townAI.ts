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
export const DEFAULT_NPC_BARK_COOLDOWN = 8;
export const NPC_BARK_HEAR_RADIUS = 6;
export const MIN_NPC_BARK_COOLDOWN_MS = 18_000;
export const MAX_NPC_BARK_COOLDOWN_MS = 30_000;
export const MAX_ACTIVE_NPC_BARKS = 2;
export const NPC_BARK_DURATION_MS = 3_600;
export const NPC_BARK_GLOBAL_GAP_MS = 4_500;

export interface ActiveNpcBarkSnapshot {
  readonly npcId: string;
  readonly startedAt: number;
  readonly durationMs: number;
}

export interface NpcBarkThrottleState {
  readonly lastBarkAtByNpcId: Readonly<Record<string, number>>;
  readonly nextCooldownMsByNpcId: Readonly<Record<string, number>>;
  readonly lastGlobalBarkAt: number;
}

export interface FilterNpcBarksOptions {
  readonly nowMs: number;
  readonly playerPosition: Position | null;
  readonly activeBarks: readonly ActiveNpcBarkSnapshot[];
  readonly maxActiveBarks?: number;
  readonly hearRadius?: number;
  readonly globalGapMs?: number;
  readonly tick?: number;
}

export function createEmptyBarkThrottleState(): NpcBarkThrottleState {
  return {
    lastBarkAtByNpcId: {},
    nextCooldownMsByNpcId: {},
    lastGlobalBarkAt: Number.NEGATIVE_INFINITY,
  };
}

/**
 * Deterministically computes a per-NPC ambient bark cooldown in the 18–30s band.
 */
export function getNpcBarkCooldownMs(npcId: string, tick = 0): number {
  const span = MAX_NPC_BARK_COOLDOWN_MS - MIN_NPC_BARK_COOLDOWN_MS;
  const h = hashDeterministic(npcId, tick + 17);
  return MIN_NPC_BARK_COOLDOWN_MS + (h % (span + 1));
}

/**
 * Pure real-time throttle & global cap filter for ambient NPC speech barks:
 * - Enforces proximity gating relative to `playerPosition` (`hearRadius`, default 6 tiles).
 * - Enforces a strict 18–30s per-NPC cooldown (`MIN_NPC_BARK_COOLDOWN_MS..MAX_NPC_BARK_COOLDOWN_MS`).
 * - Caps simultaneous active ambient bubbles globally (`maxActiveBarks`, default 2).
 * - Prevents simultaneous bursts via `globalGapMs` and suppresses duplicate bubbles per NPC.
 */
export function filterThrottledNpcBarks(
  events: readonly NpcBarkEvent[],
  state: NpcBarkThrottleState,
  options: FilterNpcBarksOptions
): {
  readonly accepted: readonly NpcBarkEvent[];
  readonly state: NpcBarkThrottleState;
} {
  if (events.length === 0) {
    return { accepted: [], state };
  }

  const nowMs = options.nowMs;
  const maxActive = Math.max(
    1,
    Math.min(MAX_ACTIVE_NPC_BARKS, Math.floor(options.maxActiveBarks ?? MAX_ACTIVE_NPC_BARKS))
  );
  const hearRadius = Math.max(1, Math.floor(options.hearRadius ?? NPC_BARK_HEAR_RADIUS));
  const globalGapMs = Math.max(0, options.globalGapMs ?? NPC_BARK_GLOBAL_GAP_MS);
  const tick = options.tick ?? 0;

  const activeNpcIds = new Set<string>();
  let activeCount = 0;
  for (let i = 0; i < options.activeBarks.length; i++) {
    const b = options.activeBarks[i];
    if (nowMs - b.startedAt <= b.durationMs) {
      activeCount++;
      activeNpcIds.add(b.npcId);
    }
  }

  if (activeCount >= maxActive) {
    return { accepted: [], state };
  }

  let lastGlobalBarkAt = state.lastGlobalBarkAt;
  const lastBarkAtByNpcId: Record<string, number> = { ...state.lastBarkAtByNpcId };
  const nextCooldownMsByNpcId: Record<string, number> = {
    ...state.nextCooldownMsByNpcId,
  };
  const accepted: NpcBarkEvent[] = [];

  for (let i = 0; i < events.length; i++) {
    if (activeCount >= maxActive) {
      break;
    }
    const ev = events[i];
    if (activeNpcIds.has(ev.npcId)) {
      continue;
    }
    if (
      options.playerPosition &&
      manhattanDistance(options.playerPosition, { x: ev.x, y: ev.y }) > hearRadius
    ) {
      continue;
    }
    if (
      Number.isFinite(lastGlobalBarkAt) &&
      nowMs - lastGlobalBarkAt < globalGapMs
    ) {
      continue;
    }

    const lastAt = lastBarkAtByNpcId[ev.npcId];
    const requiredCooldown =
      nextCooldownMsByNpcId[ev.npcId] ?? getNpcBarkCooldownMs(ev.npcId, tick);
    if (
      typeof lastAt === "number" &&
      Number.isFinite(lastAt) &&
      nowMs - lastAt < requiredCooldown
    ) {
      continue;
    }

    accepted.push(ev);
    activeNpcIds.add(ev.npcId);
    activeCount++;
    lastGlobalBarkAt = nowMs;
    lastBarkAtByNpcId[ev.npcId] = nowMs;
    nextCooldownMsByNpcId[ev.npcId] = getNpcBarkCooldownMs(
      ev.npcId,
      tick + accepted.length
    );
  }

  if (accepted.length === 0) {
    return { accepted: [], state };
  }

  return {
    accepted,
    state: {
      lastBarkAtByNpcId,
      nextCooldownMsByNpcId,
      lastGlobalBarkAt,
    },
  };
}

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
      prop.type === "supply_crates" ||
      prop.type === "faction_banner_order" ||
      prop.type === "faction_banner_frontier" ||
      prop.type === "faction_banner_rebel"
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

  // Precompute shared obstacle lookup sets once per tick to avoid per-NPC allocations
  const baseBlockedKeys = new Set<string>();
  const baseBlockedPositions: Position[] = [];
  for (let i = 0; i < staticBlocked.length; i++) {
    const pos = staticBlocked[i];
    const key = `${pos.x},${pos.y}`;
    if (!baseBlockedKeys.has(key)) {
      baseBlockedKeys.add(key);
      baseBlockedPositions.push(pos);
    }
  }
  for (let i = 0; i < livingUnits.length; i++) {
    const pos = livingUnits[i].position;
    const key = `${pos.x},${pos.y}`;
    if (!baseBlockedKeys.has(key)) {
      baseBlockedKeys.add(key);
      baseBlockedPositions.push(pos);
    }
  }

  const nextNpcs: ZoneNpc[] = session.npcs.map((npc) => ({
    ...npc,
    position: { x: npc.position.x, y: npc.position.y },
  }));
  const npcOccupiedKeys = new Set<string>();
  for (let i = 0; i < nextNpcs.length; i++) {
    npcOccupiedKeys.add(`${nextNpcs[i].position.x},${nextNpcs[i].position.y}`);
  }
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

        const selfKey = `${npc.position.x},${npc.position.y}`;
        const isTileFreeForSelf = (pos: Position): boolean => {
          if (!isWalkable(effectiveGrid, pos)) return false;
          const k = `${pos.x},${pos.y}`;
          if (baseBlockedKeys.has(k)) return false;
          return k === selfKey || !npcOccupiedKeys.has(k);
        };

        // Fast-path O(1) direct step along straight corridors before falling back to BFS
        const tryDirectStepTo = (idx: number): Position | null => {
          const target = waypoints[idx];
          if (!isWalkable(effectiveGrid, target)) {
            return null;
          }
          const dx = target.x - npc.position.x;
          const dy = target.y - npc.position.y;
          if (dx === 0 && dy === 0) return null;
          if (dx === 0 || dy === 0) {
            const candidate: Position = {
              x: npc.position.x + Math.sign(dx),
              y: npc.position.y + Math.sign(dy),
            };
            if (isTileFreeForSelf(candidate)) {
              // Confirm target itself is not isolated behind a wall along this straight line
              const dist = Math.abs(dx) + Math.abs(dy);
              if (dist === 1) {
                return candidate;
              }
              let clearLine = true;
              const sx = Math.sign(dx);
              const sy = Math.sign(dy);
              for (let s = 1; s <= dist; s++) {
                const probe = {
                  x: npc.position.x + sx * s,
                  y: npc.position.y + sy * s,
                };
                if (!isWalkable(effectiveGrid, probe)) {
                  clearLine = false;
                  break;
                }
              }
              if (clearLine) {
                return candidate;
              }
            }
          }
          return null;
        };

        let cachedDynamicBlocked: Position[] | null = null;
        const getDynamicBlocked = (): Position[] => {
          if (cachedDynamicBlocked) return cachedDynamicBlocked;
          cachedDynamicBlocked = [...baseBlockedPositions];
          for (let j = 0; j < nextNpcs.length; j++) {
            if (j !== i) {
              cachedDynamicBlocked.push(nextNpcs[j].position);
            }
          }
          return cachedDynamicBlocked;
        };

        const tryNextStepTo = (idx: number): Position | null => {
          const direct = tryDirectStepTo(idx);
          if (direct) return direct;
          const target = waypoints[idx];
          if (!isWalkable(effectiveGrid, target)) {
            return null;
          }
          const path = findShortestPath(
            effectiveGrid,
            npc.position,
            target,
            getDynamicBlocked()
          );
          return path && path.length > 0 ? path[0] : null;
        };

        let step = tryNextStepTo(waypointIndex);
        if (!step) {
          const reversed = advancePingPongWaypoint(
            waypoints.length,
            waypointIndex,
            (direction * -1) as 1 | -1
          );
          const altStep = tryNextStepTo(reversed.waypointIndex);
          if (altStep) {
            waypointIndex = reversed.waypointIndex;
            direction = reversed.direction;
            step = altStep;
          }
        }

        if (step) {
          npcOccupiedKeys.delete(selfKey);
          npcOccupiedKeys.add(`${step.x},${step.y}`);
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
        const selfKey = `${npc.position.x},${npc.position.y}`;
        const candidates: Position[] = [];
        for (const dir of CARDINAL_DIRS) {
          const candidate = {
            x: npc.position.x + dir.x,
            y: npc.position.y + dir.y,
          };
          if (!isWalkable(effectiveGrid, candidate)) {
            continue;
          }
          const candKey = `${candidate.x},${candidate.y}`;
          if (
            baseBlockedKeys.has(candKey) ||
            (candKey !== selfKey && npcOccupiedKeys.has(candKey))
          ) {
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
          npcOccupiedKeys.delete(selfKey);
          npcOccupiedKeys.add(`${chosen.x},${chosen.y}`);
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
        // Stagger other ready NPCs by 2 ticks so bubbles never cascade on back-to-back ticks
        barkCooldown = 2;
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
