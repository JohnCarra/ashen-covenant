import { killConstruct } from "./binding";
import {
  BASE_MECHANICS_SKILL,
  GUILE_MECHANICS_BONUS_PER_POINT,
  getClassMechanicsBonus,
} from "./classes";
import { getCombatOutcome, type CombatState, type Combatant } from "./combat";
import {
  hasLineOfSight,
  manhattanDistance,
  positionsEqual,
  type Position,
} from "./grid";
import { getItemQuantity, type ItemCatalog } from "./items";
import { evaluateQuests, type QuestCatalog } from "./quests";
import {
  appendLog,
  applyDebuffToUnit,
  applyLevelUp,
  buildEffectiveGrid,
  checkAutoCombatTrigger,
  fail,
  formatGuardsDefeatedLog,
  formatPlayerDefeatedLog,
  getClosedDoorPositions,
  recomputeFogOfWar,
  syncUnitsWithStatuses,
  type CombatVisualEvent,
  type CombatVisualVfxKey,
  type GameSessionState,
  type SessionResult,
  type TrapEffect,
  type ZoneDoor,
  type ZoneLever,
  type ZoneTrap,
} from "./sessionShared";
import type { ActiveDebuff } from "./skills";

export { buildEffectiveGrid, getClosedDoorPositions };

export const TRAP_DETECT_RADIUS = 2;
export const TRAP_DISARM_XP_BASE = 20;
export const TRAP_DISARM_XP_PER_DIFFICULTY = 10;
export const LEVEL_MECHANICS_STEP = 2;

export type DoorInteractionOutcome =
  | "opened"
  | "closed"
  | "unlocked_key"
  | "unlocked_mechanics"
  | "locked_needs_lever"
  | "locked_needs_key"
  | "locked_insufficient_mechanics";

export interface TrapEffectConfig {
  readonly debuff: ActiveDebuff;
  readonly vfx: CombatVisualVfxKey;
  readonly zeroAp: boolean;
}

const TRAP_EFFECT_MAP: Readonly<Record<TrapEffect, TrapEffectConfig>> = {
  burn: {
    debuff: {
      id: "trap_burn",
      name: "Burning",
      bonusDamageTaken: 3,
      remainingRounds: 2,
    },
    vfx: "ember_bolt",
    zeroAp: false,
  },
  poison: {
    debuff: {
      id: "trap_poison",
      name: "Poisoned",
      bonusDamageTaken: 2,
      remainingRounds: 3,
    },
    vfx: "blight_dart",
    zeroAp: false,
  },
  snare: {
    debuff: {
      id: "trap_snare",
      name: "Snared",
      bonusDamageTaken: 1,
      remainingRounds: 2,
      statusKind: "snare",
    },
    vfx: "arcane_pulse",
    zeroAp: true,
  },
  blast: {
    debuff: {
      id: "trap_blast",
      name: "Shaken",
      bonusDamageTaken: 2,
      remainingRounds: 2,
    },
    vfx: "arcane_pulse",
    zeroAp: false,
  },
};

export function getPlayerMechanics(session: GameSessionState): number {
  const stored = session.skills.mechanics;
  const base =
    typeof stored === "number" && Number.isFinite(stored)
      ? Math.floor(stored)
      : BASE_MECHANICS_SKILL +
        getClassMechanicsBonus(session.playerClassId) +
        session.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
  const levelBonus = Math.floor(
    Math.max(0, session.level - 1) / LEVEL_MECHANICS_STEP
  );
  return Math.max(0, base + levelBonus);
}

export function getTrapDisarmXp(
  trap: Pick<ZoneTrap, "disarmDifficulty">
): number {
  return (
    TRAP_DISARM_XP_BASE +
    Math.max(0, trap.disarmDifficulty) * TRAP_DISARM_XP_PER_DIFFICULTY
  );
}

export function getDoorAt(
  session: GameSessionState,
  pos: Position
): ZoneDoor | undefined {
  return session.doors.find((door) => door.x === pos.x && door.y === pos.y);
}

export function getLeverAt(
  session: GameSessionState,
  pos: Position
): ZoneLever | undefined {
  return session.levers.find((lever) => lever.x === pos.x && lever.y === pos.y);
}

export function getTrapAt(
  session: GameSessionState,
  pos: Position
): ZoneTrap | undefined {
  return session.traps.find((trap) => trap.x === pos.x && trap.y === pos.y);
}

export function getDetectedTrapAt(
  session: GameSessionState,
  pos: Position
): ZoneTrap | undefined {
  return session.traps.find(
    (trap) => trap.detected && trap.x === pos.x && trap.y === pos.y
  );
}

export function describeDoorTooltip(
  door: ZoneDoor,
  mechanics: number,
  hasKey = false,
  keyName?: string
): string {
  if (door.isOpen) {
    return `${door.name} (Open)`;
  }
  if (!door.locked) {
    return `${door.name} · Click to Open`;
  }
  if (door.keyItemId && hasKey) {
    return `${door.name} · Click to Unlock (${keyName ?? "Key"})`;
  }
  if (door.linkedLeverId && door.lockDifficulty <= 0) {
    return `${door.name} · Sealed by Lever`;
  }
  if (door.keyItemId && door.lockDifficulty <= 0) {
    return `${door.name} · Locked (Requires ${keyName ?? "Key"})`;
  }
  const canPick = mechanics >= door.lockDifficulty;
  return canPick
    ? `${door.name} · Click to Unlock (Mechanics ${door.lockDifficulty})`
    : `${door.name} · Locked (Mechanics ${door.lockDifficulty} needed, you have ${mechanics})`;
}

export function describeLeverTooltip(
  lever: ZoneLever,
  targetDoor?: ZoneDoor
): string {
  const action = lever.pulled ? "Click to Reset" : "Click to Pull";
  if (targetDoor) {
    return `${lever.name} (${targetDoor.name}) · ${action}`;
  }
  return `${lever.name} · ${action}`;
}

export function describeTrapTooltip(
  trap: ZoneTrap,
  mechanics: number
): string {
  if (!trap.armed) {
    return `${trap.name} (Disarmed)`;
  }
  const canDisarm = mechanics >= trap.disarmDifficulty;
  return canDisarm
    ? `${trap.name} · Click to Disarm (Mechanics ${trap.disarmDifficulty})`
    : `${trap.name} · Risky Disarm! Needs Mechanics ${trap.disarmDifficulty} (you have ${mechanics})`;
}

function isTileOccupiedByActorOrProp(
  session: GameSessionState,
  pos: Position
): boolean {
  if (
    session.combat.units.some(
      (unit) => unit.hp > 0 && positionsEqual(unit.position, pos)
    )
  ) {
    return true;
  }
  if (session.npcs.some((npc) => positionsEqual(npc.position, pos))) {
    return true;
  }
  if (
    session.props.some(
      (prop) =>
        (prop.type === "vial_pedestal" ||
          prop.type === "brazier" ||
          prop.type === "chest" ||
          prop.type === "ash_tree" ||
          prop.type === "boulder" ||
          prop.type === "market_stall" ||
          prop.type === "bonfire" ||
          prop.type === "supply_crates") &&
        positionsEqual(prop.position, pos)
    )
  ) {
    return true;
  }
  if (
    session.forges.some((forge) =>
      positionsEqual({ x: forge.x, y: forge.y }, pos)
    )
  ) {
    return true;
  }
  return false;
}

export function interactWithDoor(
  session: GameSessionState,
  doorId: string,
  itemCatalog?: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly door: ZoneDoor;
  readonly outcome: DoorInteractionOutcome;
}> {
  const player = session.combat.units.find((unit) => unit.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot interact with doors while defeated.");
  }

  const doorIndex = session.doors.findIndex((door) => door.id === doorId);
  if (doorIndex === -1) {
    return fail("DOOR_NOT_FOUND", `Door "${doorId}" not found.`);
  }

  const door = session.doors[doorIndex];
  const doorPos: Position = { x: door.x, y: door.y };
  if (manhattanDistance(player.position, doorPos) > 1) {
    return fail("OUT_OF_RANGE", "Move adjacent to the door to interact.");
  }

  const updateDoor = (
    nextDoor: ZoneDoor,
    logLine: string,
    outcome: DoorInteractionOutcome,
    recheckCombat: boolean
  ) => {
    const nextDoors = session.doors.map((d, idx) =>
      idx === doorIndex ? nextDoor : d
    );
    let nextSession: GameSessionState = recomputeFogOfWar({
      ...session,
      doors: nextDoors,
      log: appendLog(session.log, logLine),
    });
    if (recheckCombat) {
      nextSession = checkAutoCombatTrigger(nextSession);
    }
    return {
      ok: true as const,
      session: nextSession,
      door: nextDoor,
      outcome,
    };
  };

  if (door.isOpen) {
    if (isTileOccupiedByActorOrProp(session, doorPos)) {
      return fail(
        "DOORWAY_OCCUPIED",
        `Cannot close ${door.name} while someone is in the doorway.`
      );
    }
    return updateDoor(
      { ...door, isOpen: false },
      `Closed ${door.name}.`,
      "closed",
      false
    );
  }

  if (!door.locked) {
    return updateDoor(
      { ...door, isOpen: true },
      `Opened ${door.name}.`,
      "opened",
      true
    );
  }

  // Locked door resolution order:
  // 1. Key in inventory
  if (door.keyItemId && getItemQuantity(session.inventory, door.keyItemId) > 0) {
    const keyName =
      itemCatalog && Object.hasOwn(itemCatalog, door.keyItemId)
        ? itemCatalog[door.keyItemId].name
        : door.keyItemId;
    return updateDoor(
      { ...door, locked: false, isOpen: true },
      `Unlocked ${door.name} with ${keyName}.`,
      "unlocked_key",
      true
    );
  }

  // 2. Lever-only gate (lockDifficulty === 0 with linkedLeverId)
  if (door.linkedLeverId && door.lockDifficulty <= 0) {
    return {
      ok: true,
      session: {
        ...session,
        log: appendLog(
          session.log,
          `${door.name} is sealed by a mechanical latch — find the lever to open it.`
        ),
      },
      door,
      outcome: "locked_needs_lever",
    };
  }

  // 3. Key-only door (lockDifficulty === 0 with keyItemId)
  if (door.keyItemId && door.lockDifficulty <= 0) {
    const keyName =
      itemCatalog && Object.hasOwn(itemCatalog, door.keyItemId)
        ? itemCatalog[door.keyItemId].name
        : door.keyItemId;
    return {
      ok: true,
      session: {
        ...session,
        log: appendLog(
          session.log,
          `${door.name} is locked. Requires ${keyName}.`
        ),
      },
      door,
      outcome: "locked_needs_key",
    };
  }

  // 4. Mechanics lockpick check
  const mechanics = getPlayerMechanics(session);
  if (mechanics >= door.lockDifficulty) {
    return updateDoor(
      { ...door, locked: false, isOpen: true },
      `Picked the lock on ${door.name} (Mechanics ${mechanics}/${door.lockDifficulty}).`,
      "unlocked_mechanics",
      true
    );
  }

  const extraHint = door.linkedLeverId
    ? " or find its lever"
    : door.keyItemId
      ? " or find its key"
      : "";
  return {
    ok: true,
    session: {
      ...session,
      log: appendLog(
        session.log,
        `${door.name} is locked (requires Mechanics ${door.lockDifficulty}, you have ${mechanics}${extraHint}).`
      ),
    },
    door,
    outcome: "locked_insufficient_mechanics",
  };
}

export function interactWithLever(
  session: GameSessionState,
  leverId: string
): SessionResult<{
  readonly session: GameSessionState;
  readonly lever: ZoneLever;
  readonly targetDoor: ZoneDoor | null;
  readonly doorOpened: boolean;
}> {
  const player = session.combat.units.find((unit) => unit.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot pull levers while defeated.");
  }

  const leverIndex = session.levers.findIndex((lever) => lever.id === leverId);
  if (leverIndex === -1) {
    return fail("LEVER_NOT_FOUND", `Lever "${leverId}" not found.`);
  }

  const lever = session.levers[leverIndex];
  if (manhattanDistance(player.position, { x: lever.x, y: lever.y }) > 1) {
    return fail("OUT_OF_RANGE", "Move closer to pull this lever.");
  }

  const nextPulled = !lever.pulled;
  const targetDoorIndex = session.doors.findIndex(
    (door) => door.id === lever.targetDoorId
  );
  const existingDoor =
    targetDoorIndex !== -1 ? session.doors[targetDoorIndex] : null;

  if (existingDoor && !nextPulled) {
    const doorPos: Position = { x: existingDoor.x, y: existingDoor.y };
    if (isTileOccupiedByActorOrProp(session, doorPos)) {
      return fail(
        "DOORWAY_OCCUPIED",
        `Cannot close ${existingDoor.name} while someone is in the doorway.`
      );
    }
  }

  const nextLever: ZoneLever = { ...lever, pulled: nextPulled };
  const nextLevers = session.levers.map((item, idx) =>
    idx === leverIndex ? nextLever : item
  );

  let nextDoor: ZoneDoor | null = null;
  let nextDoors = session.doors;
  if (existingDoor) {
    nextDoor = nextPulled
      ? { ...existingDoor, isOpen: true, locked: false }
      : {
          ...existingDoor,
          isOpen: false,
          locked: Boolean(existingDoor.linkedLeverId) || existingDoor.locked,
        };
    nextDoors = session.doors.map((item, idx) =>
      idx === targetDoorIndex ? nextDoor! : item
    );
  }

  const logLine = nextDoor
    ? nextPulled
      ? `Pulled ${lever.name} — ${nextDoor.name} grinds open!`
      : `Reset ${lever.name} — ${nextDoor.name} slams shut.`
    : nextPulled
      ? `Pulled ${lever.name}.`
      : `Reset ${lever.name}.`;

  let nextSession: GameSessionState = recomputeFogOfWar({
    ...session,
    levers: nextLevers,
    doors: nextDoors,
    log: appendLog(session.log, logLine),
  });
  if (nextPulled) {
    nextSession = checkAutoCombatTrigger(nextSession);
  }

  return {
    ok: true,
    session: nextSession,
    lever: nextLever,
    targetDoor: nextDoor,
    doorOpened: Boolean(nextDoor && nextDoor.isOpen),
  };
}

export function detectNearbyTraps(session: GameSessionState): {
  readonly session: GameSessionState;
  readonly detectedTraps: readonly ZoneTrap[];
} {
  const player = session.combat.units.find(
    (unit) => unit.isPlayer === true && unit.hp > 0
  );
  if (!player || session.traps.length === 0) {
    return { session, detectedTraps: [] };
  }

  const mechanics = getPlayerMechanics(session);
  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const detectedTraps: ZoneTrap[] = [];
  const logEntries: string[] = [];

  const nextTraps = session.traps.map((trap) => {
    if (!trap.armed || trap.detected) {
      return trap;
    }
    const chebyshev = Math.max(
      Math.abs(trap.x - player.position.x),
      Math.abs(trap.y - player.position.y)
    );
    if (chebyshev > TRAP_DETECT_RADIUS) {
      return trap;
    }
    if (
      !hasLineOfSight(effectiveGrid, player.position, { x: trap.x, y: trap.y })
    ) {
      return trap;
    }
    if (mechanics < trap.detectDifficulty) {
      return trap;
    }
    const revealed: ZoneTrap = { ...trap, detected: true };
    detectedTraps.push(revealed);
    logEntries.push(
      `Trap spotted! Detected ${trap.name} nearby (Disarm: Mechanics ${trap.disarmDifficulty}).`
    );
    return revealed;
  });

  if (detectedTraps.length === 0) {
    return { session, detectedTraps: [] };
  }

  return {
    session: {
      ...session,
      traps: nextTraps,
      log: appendLog(session.log, ...logEntries),
    },
    detectedTraps,
  };
}

function detonateTrapOnUnit(
  session: GameSessionState,
  trapIndex: number,
  unit: Combatant,
  customReason?: string
): {
  readonly session: GameSessionState;
  readonly triggeredTrap: ZoneTrap;
  readonly damageDealt: number;
  readonly appliedStatus: string | null;
  readonly combatEvent: CombatVisualEvent;
} {
  const trap = session.traps[trapIndex];
  const rawDamage = Math.max(0, trap.damage);
  const mitigation = (unit.armor ?? 0) + (unit.bonusArmor ?? 0);
  const damageDealt =
    rawDamage > 0 ? Math.max(1, rawDamage - mitigation) : 0;
  const hpAfter = Math.max(0, unit.hp - damageDealt);
  const killed = hpAfter <= 0;

  const effectConfig = trap.effect ? TRAP_EFFECT_MAP[trap.effect] : undefined;
  let nextDebuffs = session.debuffsByUnitId;
  let appliedStatus: string | null = null;

  if (!killed && effectConfig) {
    nextDebuffs = applyDebuffToUnit(nextDebuffs, unit.id, effectConfig.debuff);
    appliedStatus = effectConfig.debuff.name;
  }

  let nextBinding = session.combat.bindingState;
  if (killed && unit.boundInstanceId) {
    const killedRes = killConstruct(nextBinding, unit.boundInstanceId);
    if (killedRes.ok) {
      nextBinding = killedRes.state;
    }
  }

  const baseUnits = session.combat.units.map((current) => {
    if (current.id !== unit.id) {
      return current;
    }
    const nextAp =
      !killed && effectConfig?.zeroAp && session.mode === "combat"
        ? 0
        : current.currentAp;
    return {
      ...current,
      hp: hpAfter,
      currentAp: nextAp,
    };
  });

  const syncedUnits = syncUnitsWithStatuses(
    baseUnits,
    nextDebuffs,
    session.buffsByUnitId
  );

  const nextCombat: CombatState = {
    ...session.combat,
    units: syncedUnits,
    bindingState: nextBinding,
  };

  const triggeredTrap: ZoneTrap = { ...trap, armed: false, detected: true };
  const nextTraps = session.traps.map((item, idx) =>
    idx === trapIndex ? triggeredTrap : item
  );

  const statusTag = appliedStatus ? ` (${appliedStatus})` : "";
  const primaryLine =
    customReason ??
    `${unit.name} triggered ${trap.name} for ${damageDealt} dmg${statusTag}!`;
  const logEntries: string[] = [primaryLine];

  let zoneCleared = session.zoneCleared;
  let zoneClearReason = session.zoneClearReason;
  const outcome = getCombatOutcome(nextCombat);

  if (killed) {
    if (unit.isPlayer) {
      logEntries.push(
        formatPlayerDefeatedLog(session.playerClassName, session.zoneName)
      );
    } else {
      logEntries.push(`${unit.name} fell!`);
    }
  }
  if (outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    logEntries.push(formatGuardsDefeatedLog(session.zoneName));
  }

  const combatEvent: CombatVisualEvent = {
    kind: "spell",
    actorId: trap.id,
    actorName: trap.name,
    actorFaction: "enemy",
    actorPosition: { x: trap.x, y: trap.y },
    targetPosition: { x: unit.position.x, y: unit.position.y },
    skillKey: `trap_${trap.effect ?? "trigger"}`,
    vfx: effectConfig?.vfx ?? "ember_bolt",
    aoeRadius: trap.effect === "blast" ? 1 : 0,
    targets: [
      {
        targetId: unit.id,
        targetName: unit.name,
        targetPosition: { x: unit.position.x, y: unit.position.y },
        targetFaction: unit.faction,
        hit: true,
        critical: false,
        damage: damageDealt,
        heal: 0,
        hpBefore: unit.hp,
        hpAfter,
        killed,
        appliedStatuses: appliedStatus ? [appliedStatus] : [],
      },
    ],
  };

  const nextSession: GameSessionState = {
    ...session,
    combat: nextCombat,
    traps: nextTraps,
    debuffsByUnitId: nextDebuffs,
    zoneCleared,
    zoneClearReason,
    log: appendLog(session.log, ...logEntries),
  };

  return {
    session: nextSession,
    triggeredTrap,
    damageDealt,
    appliedStatus,
    combatEvent,
  };
}

export function triggerTrapOnTile(
  session: GameSessionState,
  unitId: string,
  tile: Position
): {
  readonly session: GameSessionState;
  readonly triggeredTrap: ZoneTrap | null;
  readonly damageDealt: number;
  readonly appliedStatus: string | null;
  readonly combatEvent: CombatVisualEvent | null;
} {
  const trapIndex = session.traps.findIndex(
    (trap) => trap.armed && trap.x === tile.x && trap.y === tile.y
  );
  if (trapIndex === -1) {
    return {
      session,
      triggeredTrap: null,
      damageDealt: 0,
      appliedStatus: null,
      combatEvent: null,
    };
  }

  const unit = session.combat.units.find(
    (item) => item.id === unitId && item.hp > 0
  );
  if (!unit) {
    return {
      session,
      triggeredTrap: null,
      damageDealt: 0,
      appliedStatus: null,
      combatEvent: null,
    };
  }

  return detonateTrapOnUnit(session, trapIndex, unit);
}

export function disarmTrap(
  session: GameSessionState,
  trapId: string,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly trap: ZoneTrap;
  readonly disarmed: boolean;
  readonly xpAwarded: number;
  readonly damageDealt: number;
  readonly appliedStatus: string | null;
  readonly combatEvent: CombatVisualEvent | null;
}> {
  const player = session.combat.units.find((unit) => unit.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot disarm traps while defeated.");
  }

  const trapIndex = session.traps.findIndex((trap) => trap.id === trapId);
  if (trapIndex === -1) {
    return fail("TRAP_NOT_FOUND", `Trap "${trapId}" not found.`);
  }

  const trap = session.traps[trapIndex];
  if (!trap.armed) {
    return fail("TRAP_ALREADY_DISARMED", `${trap.name} is already disarmed.`);
  }
  if (!trap.detected) {
    return fail("TRAP_NOT_DETECTED", "You have not detected that trap yet.");
  }

  if (manhattanDistance(player.position, { x: trap.x, y: trap.y }) > 1) {
    return fail("OUT_OF_RANGE", "Move adjacent to the trap to disarm it.");
  }

  const mechanics = getPlayerMechanics(session);
  if (mechanics >= trap.disarmDifficulty) {
    const disarmedTrap: ZoneTrap = { ...trap, armed: false, detected: true };
    const nextTraps = session.traps.map((item, idx) =>
      idx === trapIndex ? disarmedTrap : item
    );
    const xpAwarded = getTrapDisarmXp(trap);
    const nextXp = session.xp + xpAwarded;
    const levelRes = applyLevelUp(session, nextXp, session.combat);

    let nextSession: GameSessionState = {
      ...session,
      traps: nextTraps,
      xp: nextXp,
      level: levelRes.level,
      unspentAttributePoints: levelRes.unspentAttributePoints,
      combat: levelRes.combat,
      log: appendLog(
        session.log,
        `Disarmed ${trap.name} (Mechanics ${mechanics}/${trap.disarmDifficulty}) — +${xpAwarded} XP!`,
        ...levelRes.logEntries
      ),
    };

    if (questCatalog) {
      nextSession = evaluateQuests(
        nextSession,
        questCatalog,
        itemCatalog
      ).session;
    }

    return {
      ok: true,
      session: nextSession,
      trap: disarmedTrap,
      disarmed: true,
      xpAwarded,
      damageDealt: 0,
      appliedStatus: null,
      combatEvent: null,
    };
  }

  // Failed disarm triggers the trap onto the player
  const rawDamage = Math.max(0, trap.damage);
  const mitigation = (player.armor ?? 0) + (player.bonusArmor ?? 0);
  const previewDmg = rawDamage > 0 ? Math.max(1, rawDamage - mitigation) : 0;
  const effectName = trap.effect ? TRAP_EFFECT_MAP[trap.effect].debuff.name : null;
  const statusTag = effectName ? ` (${effectName})` : "";
  const det = detonateTrapOnUnit(
    session,
    trapIndex,
    player,
    `Failed to disarm ${trap.name} (Mechanics ${mechanics}/${trap.disarmDifficulty}) — it detonates for ${previewDmg} dmg${statusTag}!`
  );

  return {
    ok: true,
    session: det.session,
    trap: det.triggeredTrap,
    disarmed: false,
    xpAwarded: 0,
    damageDealt: det.damageDealt,
    appliedStatus: det.appliedStatus,
    combatEvent: det.combatEvent,
  };
}
