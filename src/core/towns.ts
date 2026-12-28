import {
  getEffectiveMaxSoulBreath,
  healAllBoundConstructs,
  restoreSoulBreath,
  setMaxSoulBreath,
} from "./binding";
import {
  BASE_LEADERSHIP_SKILL,
  BASE_LORE_SKILL,
  BASE_MECHANICS_SKILL,
  BASE_PERSUASION_SKILL,
  GUILE_LEADERSHIP_BONUS_PER_POINT,
  GUILE_MECHANICS_BONUS_PER_POINT,
  getClassLeadershipBonus,
  getClassMechanicsBonus,
} from "./classes";
import { getCombatOutcome, type Combatant } from "./combat";
import {
  HOSTILE_ENTER_THRESHOLD,
  MAX_REPUTATION,
  MIN_REPUTATION,
  changeReputation,
  formatReputationTier,
  getFactionVendorTerms,
  getReputationTier,
  type FactionCatalog,
  type FactionState,
} from "./factions";
import { hasLineOfSight, manhattanDistance, type Position } from "./grid";
import {
  appendLog,
  buildEffectiveGrid,
  fail,
  isFriendlyOutdoorTownSession,
  recomputeFogOfWar,
  refreshPlayerSideAp,
  restoreBreathToEffectiveMax,
  type GameSessionState,
  type SessionResult,
  type TrainerSkillOffer,
  type ZoneExit,
  type ZoneNpc,
  type ZoneProp,
} from "./sessionShared";
import { formatGoldLabel } from "./trade";

export const THEFT_FACTION_REP_PENALTY = -20;
export const TRAINER_INTERACT_RANGE = 2;
export const COMBAT_MASTERY_DAMAGE_PER_RANK = 2;
export const COMBAT_MASTERY_ACCURACY_PER_RANK = 3;
export const SHAPING_FOCUS_BREATH_PER_RANK = 15;
export const SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK = 1;

export interface TrainerSkillOfferView {
  readonly skillId: string;
  readonly label: string;
  readonly description: string;
  readonly currentRank: number;
  readonly maxRank: number;
  readonly baseCostPerRank: number;
  readonly costPerRank: number;
  readonly factionId: string | null;
  readonly factionRequirementLabel: string | null;
  readonly canTrain: boolean;
  readonly reason: string | null;
}

function getEffectiveTrainerCost(
  baseCost: number,
  multiplier: number
): number {
  const safeBase = Number.isFinite(baseCost) ? Math.max(0, Math.floor(baseCost)) : 0;
  if (safeBase === 0) return 0;
  return Math.max(1, Math.round(safeBase * multiplier));
}

function checkTrainerOfferFactionGate(
  session: GameSessionState,
  offer: TrainerSkillOffer,
  defaultFactionId: string | undefined
): { readonly met: boolean; readonly requirementLabel: string | null; readonly reason: string | null } {
  const gateFaction = offer.requiredFactionId ?? defaultFactionId;
  if (offer.requiresAllegiance !== undefined) {
    const factionLabel = offer.requiresAllegiance.replace(/_/g, " ");
    const met = session.factions.allegiance === offer.requiresAllegiance;
    return {
      met,
      requirementLabel: `Allegiance: ${factionLabel}`,
      reason: met ? null : `Requires sworn allegiance to ${factionLabel}.`,
    };
  }
  if (offer.minStanding !== undefined && gateFaction !== undefined) {
    const standing = session.factions.standings[gateFaction];
    const rep = standing?.reputation ?? 0;
    const hostile = standing?.hostile === true;
    const tierLabel = formatReputationTier(getReputationTier(offer.minStanding));
    const factionLabel = gateFaction.replace(/_/g, " ");
    const met = !hostile && rep >= offer.minStanding;
    return {
      met,
      requirementLabel: `${tierLabel} (${offer.minStanding}+)`,
      reason: met
        ? null
        : `Requires ${tierLabel} (${offer.minStanding}+) standing with ${factionLabel}.`,
    };
  }
  return { met: true, requirementLabel: null, reason: null };
}

export function isTownHostile(
  session: Pick<GameSessionState, "hostileTowns">,
  zoneId: string
): boolean {
  return session.hostileTowns.includes(zoneId);
}

export function isCurrentTownFriendly(
  session: Pick<GameSessionState, "isTown" | "zoneId" | "hostileTowns">
): boolean {
  return session.isTown && !isTownHostile(session, session.zoneId);
}

export function isFriendlyOutdoorTown(
  session: Pick<
    GameSessionState,
    "isTown" | "zoneId" | "hostileTowns" | "zoneLighting"
  >
): boolean {
  return isFriendlyOutdoorTownSession(session);
}

export function getTrainedSkillRank(
  session: Pick<GameSessionState, "trainedSkillRanks">,
  skillId: string
): number {
  const rank = session.trainedSkillRanks[skillId];
  return typeof rank === "number" && Number.isFinite(rank) && rank > 0
    ? Math.floor(rank)
    : 0;
}

/**
 * Pure Town Auto-Rest: entering a friendly (non-hostile) `isTown: true` zone
 * restores player and party HP + available Soul-Breath to full and logs a brief
 * Chronicle entry.
 */
export function applyTownAutoRest(
  session: GameSessionState,
  options: { readonly suppressLog?: boolean } = {}
): {
  readonly session: GameSessionState;
  readonly rested: boolean;
} {
  if (!isCurrentTownFriendly(session)) {
    return { session, rested: false };
  }

  const player = session.combat.units.find(
    (unit) => unit.isPlayer === true && unit.hp > 0
  );
  if (!player) {
    return { session, rested: false };
  }

  const hasLivingConstructs = session.combat.units.some(
    (unit) => unit.faction === "player" && !unit.isPlayer && unit.hp > 0
  );
  const restedUnits = session.combat.units.map((unit) =>
    unit.faction === "player" && unit.hp > 0
      ? { ...unit, hp: unit.maxHp, currentAp: unit.maxAp }
      : unit
  );
  const healedBinding = healAllBoundConstructs(session.combat.bindingState);
  const restedCombat = restoreBreathToEffectiveMax({
    ...session.combat,
    units: restedUnits,
    bindingState: healedBinding,
  });

  const nextLog = options.suppressLog
    ? session.log
    : appendLog(
        session.log,
        hasLivingConstructs
          ? `Rested in ${session.zoneName} — Health, active constructs, and Soul-Breath fully restored.`
          : `Rested in ${session.zoneName} — Health and Soul-Breath fully restored.`
      );

  return {
    rested: true,
    session: {
      ...session,
      combat: restedCombat,
      log: nextLog,
    },
  };
}

/**
 * Returns every living, non-hostile town NPC in the current zone who has clear
 * Line of Sight (respecting walls and closed doors) to `targetPosition`.
 */
export function findTheftWitnesses(
  session: GameSessionState,
  targetPosition: Position
): readonly ZoneNpc[] {
  if (isTownHostile(session, session.zoneId) || session.npcs.length === 0) {
    return [];
  }
  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  return session.npcs.filter((npc) =>
    hasLineOfSight(effectiveGrid, npc.position, targetPosition)
  );
}

export function convertNpcToHostileCombatant(npc: ZoneNpc): Combatant {
  const sprite = npc.spriteId ?? "";
  if (sprite === "faction_guard_frontier") {
    return {
      id: npc.id,
      name: npc.name,
      faction: "enemy",
      position: { x: npc.position.x, y: npc.position.y },
      hp: 46,
      maxHp: 46,
      currentAp: 7,
      maxAp: 7,
      initiative: 7,
      armor: 1,
      accuracy: 8,
      evasion: 8,
      critChance: 12,
      critMultiplier: 1.5,
      attack: {
        type: "ranged",
        damage: "1d8+3",
        range: 5,
        apCost: 4,
      },
    };
  }
  if (sprite === "pyre_reaver") {
    return {
      id: npc.id,
      name: npc.name,
      faction: "enemy",
      position: { x: npc.position.x, y: npc.position.y },
      hp: 78,
      maxHp: 78,
      currentAp: 8,
      maxAp: 8,
      initiative: 7,
      armor: 2,
      accuracy: 8,
      evasion: 6,
      critChance: 12,
      critMultiplier: 1.5,
      attack: {
        type: "ranged",
        damage: "2d6+4",
        range: 5,
        apCost: 4,
      },
    };
  }
  if (sprite === "forge_warden_automaton") {
    return {
      id: npc.id,
      name: npc.name,
      faction: "enemy",
      position: { x: npc.position.x, y: npc.position.y },
      hp: 105,
      maxHp: 105,
      currentAp: 7,
      maxAp: 7,
      initiative: 5,
      armor: 4,
      accuracy: 6,
      evasion: 2,
      critChance: 10,
      critMultiplier: 1.5,
      attack: {
        type: "melee",
        damage: "2d8+4",
        range: 1,
        apCost: 4,
      },
    };
  }
  if (sprite === "hearth_ward_mastiff") {
    return {
      id: npc.id,
      name: npc.name,
      faction: "enemy",
      position: { x: npc.position.x, y: npc.position.y },
      hp: 68,
      maxHp: 68,
      currentAp: 9,
      maxAp: 9,
      initiative: 8,
      armor: 2,
      accuracy: 7,
      evasion: 8,
      critChance: 12,
      critMultiplier: 1.5,
      attack: {
        type: "melee",
        damage: "2d6+3",
        range: 1,
        apCost: 3,
      },
    };
  }
  return {
    id: npc.id,
    name: npc.name,
    faction: "enemy",
    position: { x: npc.position.x, y: npc.position.y },
    hp: 48,
    maxHp: 48,
    currentAp: 6,
    maxAp: 6,
    initiative: 6,
    armor: 2,
    accuracy: 5,
    evasion: 5,
    critChance: 10,
    critMultiplier: 1.5,
    attack: {
      type: "melee",
      damage: "1d8+3",
      range: 1,
      apCost: 4,
    },
  };
}

function applyTheftReputationPenalty(
  factions: FactionState,
  ownerFaction: string | undefined,
  factionCatalog?: FactionCatalog
): FactionState {
  if (!ownerFaction) {
    return factions;
  }
  if (factionCatalog && Object.hasOwn(factionCatalog, ownerFaction)) {
    const res = changeReputation(
      factions,
      factionCatalog,
      ownerFaction,
      THEFT_FACTION_REP_PENALTY
    );
    return res.ok ? res.state : factions;
  }
  if (!Object.hasOwn(factions.standings, ownerFaction)) {
    return factions;
  }
  const current = factions.standings[ownerFaction];
  const nextRep = Math.max(
    MIN_REPUTATION,
    Math.min(MAX_REPUTATION, current.reputation + THEFT_FACTION_REP_PENALTY)
  );
  return {
    ...factions,
    standings: {
      ...factions.standings,
      [ownerFaction]: {
        ...current,
        reputation: nextRep,
        hostile: current.hostile || nextRep <= HOSTILE_ENTER_THRESHOLD,
      },
    },
  };
}

/**
 * Triggers town-wide hostility for the active zone: records the zone in
 * `hostileTowns`, applies the faction standing penalty for `ownerFaction`,
 * converts remaining town NPCs into hostile combatants, engages Combat Mode,
 * and appends a crime alert to the Chronicle.
 */
export function triggerTownHostility(
  session: GameSessionState,
  options: {
    readonly ownerFaction?: string;
    readonly factionCatalog?: FactionCatalog;
    readonly witnesses?: readonly ZoneNpc[];
    readonly chestLabel?: string;
  } = {}
): GameSessionState {
  const nextHostileTowns = session.hostileTowns.includes(session.zoneId)
    ? session.hostileTowns
    : [...session.hostileTowns, session.zoneId];

  const nextFactions = applyTheftReputationPenalty(
    session.factions,
    options.ownerFaction,
    options.factionCatalog
  );

  const existingIds = new Set(session.combat.units.map((u) => u.id));
  const convertedEnemies = session.npcs
    .filter((npc) => !existingIds.has(npc.id))
    .map(convertNpcToHostileCombatant);

  const nextFacing = { ...session.facingByUnitId };
  for (const enemy of convertedEnemies) {
    if (!Object.hasOwn(nextFacing, enemy.id)) {
      nextFacing[enemy.id] = "sw";
    }
  }

  const nextCombat = refreshPlayerSideAp({
    ...session.combat,
    units: [...session.combat.units, ...convertedEnemies],
  });

  const witnessNames =
    options.witnesses && options.witnesses.length > 0
      ? options.witnesses.map((w) => w.name).join(", ")
      : "The town watch";
  const chestName = options.chestLabel ?? "owned property";
  const factionNote = options.ownerFaction
    ? ` (${options.ownerFaction.replace(/_/g, " ")} standing ${THEFT_FACTION_REP_PENALTY})`
    : "";

  return recomputeFogOfWar({
    ...session,
    hostileTowns: nextHostileTowns,
    factions: nextFactions,
    npcs: [],
    npcRoutineStatesByNpcId: {},
    mode: "combat",
    combat: nextCombat,
    facingByUnitId: nextFacing,
    activeDialogue: null,
    log: appendLog(
      session.log,
      `CRIME ALERT: ${witnessNames} caught you stealing from ${chestName}! ${session.zoneName} has turned hostile${factionNote}!`
    ),
  });
}

export function getTrainerSkillOffers(
  session: GameSessionState,
  npcId: string
): readonly TrainerSkillOfferView[] {
  const npc = session.npcs.find((item) => item.id === npcId);
  if (!npc || !npc.trainer) {
    return [];
  }

  const player = session.combat.units.find(
    (unit) => unit.isPlayer === true && unit.hp > 0
  );
  const townHostile = isTownHostile(session, session.zoneId);
  const inCombat = session.mode !== "exploration";
  const outOfRange =
    !player ||
    manhattanDistance(player.position, npc.position) > TRAINER_INTERACT_RANGE;
  const trainerFactionId = npc.trainer.factionId ?? npc.factionId;
  const vendorTerms = trainerFactionId
    ? getFactionVendorTerms(session.factions, trainerFactionId)
    : null;

  return npc.trainer.skills.map((offer: TrainerSkillOffer) => {
    const currentRank = getTrainedSkillRank(session, offer.skillId);
    const maxed = currentRank >= offer.maxRank;
    const effectiveCost = vendorTerms
      ? getEffectiveTrainerCost(offer.costPerRank, vendorTerms.multiplier)
      : offer.costPerRank;
    const missingGold = Math.max(0, effectiveCost - session.gold);
    const gate = checkTrainerOfferFactionGate(session, offer, trainerFactionId);

    let reason: string | null = null;
    if (!player) {
      reason = "Cannot train while defeated.";
    } else if (townHostile) {
      reason = `${session.zoneName} is hostile.`;
    } else if (vendorTerms?.refusesService) {
      reason = `${npc.name} refuses to train enemies of their faction.`;
    } else if (inCombat) {
      reason = "Skill training is only available in Peace Mode.";
    } else if (outOfRange) {
      reason = "Move closer to the trainer.";
    } else if (!gate.met && gate.reason !== null) {
      reason = gate.reason;
    } else if (maxed) {
      reason = "Maximum rank reached.";
    } else if (missingGold > 0) {
      reason = `Need ${formatGoldLabel(missingGold)} more.`;
    }

    return {
      skillId: offer.skillId,
      label: offer.label,
      description: offer.description,
      currentRank,
      maxRank: offer.maxRank,
      baseCostPerRank: offer.costPerRank,
      costPerRank: effectiveCost,
      factionId: trainerFactionId ?? null,
      factionRequirementLabel: gate.requirementLabel,
      canTrain: reason === null,
      reason,
    };
  });
}

/**
 * Atomically validates proximity, non-hostility, Gold cost, and maxRank,
 * deducts Gold, increments `trainedSkillRanks[skillId]`, applies the skill's
 * immediate gameplay bonus, and logs a Chronicle entry.
 */
export function trainSkill(
  session: GameSessionState,
  npcId: string,
  skillId: string
): SessionResult<{
  readonly session: GameSessionState;
  readonly skillId: string;
  readonly newRank: number;
  readonly goldSpent: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot train skills while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail(
      "NOT_EXPLORATION_MODE",
      "Skill training is only available in Peace Mode."
    );
  }
  if (isTownHostile(session, session.zoneId)) {
    return fail(
      "TOWN_HOSTILE",
      `${session.zoneName} is hostile — trainers refuse to instruct you.`
    );
  }

  const player = session.combat.units.find(
    (unit) => unit.isPlayer === true && unit.hp > 0
  );
  if (!player) {
    return fail("UNIT_DEAD", "Cannot train skills while defeated.");
  }

  const npc = session.npcs.find((item) => item.id === npcId);
  if (!npc) {
    return fail("NPC_NOT_FOUND", `Trainer "${npcId}" not found in this zone.`);
  }
  if (!npc.trainer) {
    return fail("NOT_A_TRAINER", `${npc.name} is not a Skill Trainer.`);
  }
  const trainerFactionId = npc.trainer.factionId ?? npc.factionId;
  const vendorTerms = trainerFactionId
    ? getFactionVendorTerms(session.factions, trainerFactionId)
    : null;
  if (vendorTerms?.refusesService) {
    return fail(
      "FACTION_HOSTILE",
      `${npc.name} refuses to train enemies of their faction.`
    );
  }

  if (manhattanDistance(player.position, npc.position) > TRAINER_INTERACT_RANGE) {
    return fail(
      "OUT_OF_RANGE",
      `Move closer to ${npc.name} to train skills.`
    );
  }

  const offer = npc.trainer.skills.find((item) => item.skillId === skillId);
  if (!offer) {
    return fail(
      "UNKNOWN_SKILL",
      `${npc.name} does not teach skill "${skillId}".`
    );
  }

  const gate = checkTrainerOfferFactionGate(session, offer, trainerFactionId);
  if (!gate.met && gate.reason !== null) {
    return fail("FACTION_STANDING_REQUIRED", gate.reason);
  }

  const currentRank = getTrainedSkillRank(session, skillId);
  if (currentRank >= offer.maxRank) {
    return fail(
      "MAX_RANK_REACHED",
      `${offer.label} is already at maximum rank (${offer.maxRank}/${offer.maxRank}).`
    );
  }

  const effectiveCost = vendorTerms
    ? getEffectiveTrainerCost(offer.costPerRank, vendorTerms.multiplier)
    : offer.costPerRank;

  if (session.gold < effectiveCost) {
    return fail(
      "INSUFFICIENT_GOLD",
      `Need ${formatGoldLabel(effectiveCost)} to train ${offer.label} (carry ${formatGoldLabel(session.gold)}).`
    );
  }

  const newRank = currentRank + 1;
  let nextSkills: Record<string, number> = { ...session.skills };
  let nextUnits = session.combat.units;
  let nextBinding = session.combat.bindingState;
  let benefitText = "";

  if (skillId === "mechanics") {
    const baseMechanics =
      typeof nextSkills.mechanics === "number" &&
      Number.isFinite(nextSkills.mechanics)
        ? Math.floor(nextSkills.mechanics)
        : BASE_MECHANICS_SKILL +
          getClassMechanicsBonus(session.playerClassId) +
          session.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
    nextSkills.mechanics = baseMechanics + 1;
    benefitText = "+1 Mechanics";
  } else if (skillId === "leadership") {
    const baseLeadership =
      typeof nextSkills.leadership === "number" &&
      Number.isFinite(nextSkills.leadership)
        ? Math.floor(nextSkills.leadership)
        : BASE_LEADERSHIP_SKILL +
          getClassLeadershipBonus(session.playerClassId) +
          session.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT;
    nextSkills.leadership = baseLeadership + 1;
    benefitText = "+1 Leadership";
  } else if (skillId === "combat_mastery") {
    nextUnits = nextUnits.map((unit) =>
      unit.isPlayer
        ? {
            ...unit,
            bonusDamage: (unit.bonusDamage ?? 0) + COMBAT_MASTERY_DAMAGE_PER_RANK,
            accuracy: (unit.accuracy ?? 0) + COMBAT_MASTERY_ACCURACY_PER_RANK,
          }
        : unit
    );
    benefitText = `+${COMBAT_MASTERY_DAMAGE_PER_RANK} Attack Damage, +${COMBAT_MASTERY_ACCURACY_PER_RANK}% Accuracy`;
  } else if (skillId === "shaping_focus") {
    const raised = setMaxSoulBreath(
      nextBinding,
      nextBinding.maxSoulBreath + SHAPING_FOCUS_BREATH_PER_RANK
    );
    if (!raised.ok) {
      return raised;
    }
    const effectiveMax = getEffectiveMaxSoulBreath(raised.state);
    const targetRestore = Math.min(
      SHAPING_FOCUS_BREATH_PER_RANK,
      Math.max(0, effectiveMax - raised.state.currentSoulBreath)
    );
    const restored =
      targetRestore > 0
        ? restoreSoulBreath(raised.state, targetRestore)
        : { ok: true as const, state: raised.state };
    nextBinding = restored.ok ? restored.state : raised.state;
    nextUnits = nextUnits.map((unit) =>
      unit.isPlayer
        ? {
            ...unit,
            bonusSpellDamage:
              (unit.bonusSpellDamage ?? 0) + SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK,
          }
        : unit
    );
    benefitText = `+${SHAPING_FOCUS_BREATH_PER_RANK} Max Soul-Breath, +${SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK} Spell Damage`;
  } else if (skillId === "persuasion") {
    nextSkills.persuasion =
      (nextSkills.persuasion ?? BASE_PERSUASION_SKILL) + 1;
    benefitText = "+1 Persuasion";
  } else if (skillId === "lore") {
    nextSkills.lore = (nextSkills.lore ?? BASE_LORE_SKILL) + 1;
    benefitText = "+1 Lore";
  } else {
    nextSkills[skillId] = (nextSkills[skillId] ?? 0) + 1;
    benefitText = `${offer.label} Rank ${newRank}`;
  }

  const nextTrainedSkillRanks: Record<string, number> = {
    ...session.trainedSkillRanks,
    [skillId]: newRank,
  };

  return {
    ok: true,
    skillId,
    newRank,
    goldSpent: effectiveCost,
    session: {
      ...session,
      gold: session.gold - effectiveCost,
      skills: nextSkills,
      trainedSkillRanks: nextTrainedSkillRanks,
      combat: {
        ...session.combat,
        units: nextUnits,
        bindingState: nextBinding,
      },
      log: appendLog(
        session.log,
        `Trained ${offer.label} to Rank ${newRank}/${offer.maxRank} with ${npc.name} (${benefitText}, -${formatGoldLabel(effectiveCost)}).`
      ),
    },
  };
}

export function getExitAt(
  session: Pick<GameSessionState, "exits">,
  pos: Position
): ZoneExit | undefined {
  return session.exits.find((exit) => exit.x === pos.x && exit.y === pos.y);
}

export function describeOwnedChestTooltip(prop: ZoneProp): string {
  const label = prop.label ?? (prop.isOwned ? "Owned Chest" : "Supply Chest");
  if (prop.isOwned) {
    return `${label} · Stealing alerts nearby guards`;
  }
  return `${label} · Click to Loot`;
}

export function describeExitTooltip(
  exit: ZoneExit,
  targetZoneName?: string
): string {
  return `${exit.name} → ${targetZoneName ?? exit.targetZoneId}`;
}

export function describeTrainerTooltip(npc: ZoneNpc): string {
  return `${npc.name} (${npc.title}) · Click to Train Skills`;
}
