import {
  CONSTRUCT_ATTACK_PER_LEVEL,
  CONSTRUCT_DEFENSE_PER_LEVEL,
  CONSTRUCT_HP_PER_LEVEL,
  calculateConstructXpShare,
  getEffectiveMaxSoulBreath,
  grantConstructXp,
  restoreSoulBreath,
  setMaxSoulBreath,
  syncBoundConstructsHp,
  type ConstructLevelUpEvent,
} from "./binding";
import {
  BASE_LEADERSHIP_SKILL,
  BASE_LORE_SKILL,
  BASE_MECHANICS_SKILL,
  BASE_PERSUASION_SKILL,
  GUILE_CHECK_BONUS_PER_POINT,
  GUILE_LEADERSHIP_BONUS_PER_POINT,
  GUILE_MECHANICS_BONUS_PER_POINT,
  POWER_DAMAGE_PER_POINT,
  SOUL_BREATH_PER_POINT,
  VITALITY_HP_PER_POINT,
  getClassLeadershipBonus,
  getClassMechanicsBonus,
  type AttributeAllocation,
  type AttributeKey,
} from "./classes";
import { getCombatOutcome, type CombatOutcome, type CombatState, type Combatant } from "./combat";
import { setWorldFlag, type FactionCatalog } from "./factions";
import { hasLineOfSight, manhattanDistance, positionsEqual } from "./grid";
import {
  ZONE_CLEAR_XP_BONUS,
  addItemToInventory,
  formatItemBonusSummary,
  getEnemyGoldReward,
  getEnemyXpReward,
  getItemQuantity,
  removeItemFromInventory,
  rollEnemyDrop,
  type EquipmentItem,
  type EquipmentSlot,
  type InventoryEntry,
  type ItemCatalog,
} from "./items";
import { evaluateQuests, type QuestCatalog } from "./quests";
import {
  appendLog,
  applyDebuffToUnit,
  applyLevelUp,
  buildEffectiveGrid,
  fail,
  formatGuardsDefeatedLog,
  formatPlayerDefeatedLog,
  getChestFlagId,
  refreshPlayerSideAp,
  syncUnitsWithStatuses,
  type CombatVisualEvent,
  type CombatVisualVfxKey,
  type FacingDirection,
  type GameSessionState,
  type SessionResult,
} from "./sessionShared";
import { createTacticalStatusDebuff } from "./skills";
import {
  findTheftWitnesses,
  isTownHostile,
  triggerTownHostility,
} from "./towns";

export { applyLevelUp, getChestFlagId };

export function applyKillAndClearRewards(
  session: GameSessionState,
  killedUnits: readonly Combatant[],
  outcome: CombatOutcome,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): {
  readonly session: GameSessionState;
  readonly logEntries: readonly string[];
  readonly constructLevelUps: readonly ConstructLevelUpEvent[];
} {
  let xp = session.xp;
  let earnedCombatXp = 0;
  let gold = session.gold;
  let clearedBonusZones = session.clearedBonusZones;
  let inventory = session.inventory;
  let rngState = session.combat.rngState;
  const logEntries: string[] = [];

  for (const enemy of killedUnits) {
    if (enemy.faction !== "enemy") continue;
    const reward = getEnemyXpReward(enemy);
    const goldReward = getEnemyGoldReward(enemy);
    xp += reward;
    earnedCombatXp += reward;
    gold += goldReward;
    logEntries.push(
      `+${reward} XP and +${goldReward} Gold for defeating ${enemy.name}.`
    );

    if (itemCatalog) {
      const drop = rollEnemyDrop(
        enemy,
        rngState,
        itemCatalog,
        inventory,
        session.equippedItemIds
      );
      rngState = drop.rngState;
      if (drop.itemId && Object.hasOwn(itemCatalog, drop.itemId)) {
        const droppedItem = itemCatalog[drop.itemId];
        inventory = addItemToInventory(inventory, drop.itemId, 1);
        logEntries.push(`${enemy.name} dropped ${droppedItem.name}!`);
      }
    }
  }

  if (
    outcome === "victory" &&
    !session.isTown &&
    !clearedBonusZones.includes(session.zoneId)
  ) {
    xp += ZONE_CLEAR_XP_BONUS;
    earnedCombatXp += ZONE_CLEAR_XP_BONUS;
    clearedBonusZones = [...clearedBonusZones, session.zoneId];
    logEntries.push(`Zone Clear Bonus: +${ZONE_CLEAR_XP_BONUS} XP!`);
  }

  const baseCombat: CombatState =
    rngState !== session.combat.rngState
      ? { ...session.combat, rngState }
      : session.combat;
  const levelResult = applyLevelUp(session, xp, baseCombat);
  logEntries.push(...levelResult.logEntries);

  // Share earned combat XP with all living bound constructs & apply deterministic level-ups
  const constructXpShare = calculateConstructXpShare(earnedCombatXp);
  const constructLevelUps: ConstructLevelUpEvent[] = [];
  let nextCombat = levelResult.combat;

  const hpByInstanceId: Record<string, number> = {};
  for (const unit of nextCombat.units) {
    if (unit.boundInstanceId && unit.hp > 0) {
      hpByInstanceId[unit.boundInstanceId] = unit.hp;
    }
  }
  let nextBinding = syncBoundConstructsHp(
    nextCombat.bindingState,
    hpByInstanceId
  );

  if (constructXpShare > 0) {
    const updatedUnitsById = new Map<string, Combatant>();
    for (const unit of nextCombat.units) {
      if (
        unit.faction !== "player" ||
        unit.isPlayer === true ||
        unit.hp <= 0 ||
        !unit.boundInstanceId
      ) {
        continue;
      }
      const prevBound = nextBinding.boundConstructs.find(
        (c) => c.instanceId === unit.boundInstanceId
      );
      if (!prevBound) {
        continue;
      }
      const xpRes = grantConstructXp(
        nextBinding,
        unit.boundInstanceId,
        constructXpShare
      );
      if (!xpRes.ok) {
        continue;
      }
      nextBinding = xpRes.state;
      if (xpRes.leveledUp) {
        const hpGained = xpRes.levelsGained * CONSTRUCT_HP_PER_LEVEL;
        const attackGained = xpRes.levelsGained * CONSTRUCT_ATTACK_PER_LEVEL;
        const defenseGained = xpRes.levelsGained * CONSTRUCT_DEFENSE_PER_LEVEL;
        updatedUnitsById.set(unit.id, {
          ...unit,
          maxHp: xpRes.construct.maxHp,
          hp: xpRes.construct.maxHp,
          bonusDamage: xpRes.construct.attack,
          armor: xpRes.construct.defense,
        });
        constructLevelUps.push({
          instanceId: xpRes.construct.instanceId,
          unitId: unit.id,
          name: unit.name,
          previousLevel: prevBound.level,
          newLevel: xpRes.construct.level,
          hpGained,
          attackGained,
          defenseGained,
          position: { x: unit.position.x, y: unit.position.y },
        });
        logEntries.push(
          `CONSTRUCT LEVEL UP! ${unit.name} reached Level ${xpRes.construct.level} (+${hpGained} Max HP, +${attackGained} Attack, +${defenseGained} Defense, HP restored).`
        );
      }
    }

    if (
      updatedUnitsById.size > 0 ||
      nextBinding !== nextCombat.bindingState
    ) {
      nextCombat = {
        ...nextCombat,
        bindingState: nextBinding,
        units:
          updatedUnitsById.size > 0
            ? nextCombat.units.map((u) => updatedUnitsById.get(u.id) ?? u)
            : nextCombat.units,
      };
    }
  } else if (nextBinding !== nextCombat.bindingState) {
    nextCombat = {
      ...nextCombat,
      bindingState: nextBinding,
    };
  }

  let nextSession: GameSessionState = {
    ...session,
    level: levelResult.level,
    xp,
    gold,
    unspentAttributePoints: levelResult.unspentAttributePoints,
    clearedBonusZones,
    inventory,
    combat: nextCombat,
  };

  if (questCatalog) {
    const questEval = evaluateQuests(nextSession, questCatalog, itemCatalog);
    nextSession = questEval.session;
    logEntries.push(...questEval.logEntries);
  }

  return {
    session: nextSession,
    logEntries,
    constructLevelUps,
  };
}

export function openLootChest(
  session: GameSessionState,
  propId: string,
  itemCatalog: ItemCatalog,
  questCatalog?: QuestCatalog,
  factionCatalog?: FactionCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly itemsLooted: readonly InventoryEntry[];
  readonly goldLooted: number;
  readonly loreNote: string | null;
  readonly theftDetected: boolean;
  readonly stolenUnseen: boolean;
  readonly witnessIds: readonly string[];
}> {
  const prop = session.props.find(
    (item) => item.id === propId && item.type === "chest"
  );
  if (!prop) {
    return fail("CHEST_NOT_FOUND", `Loot chest "${propId}" not found.`);
  }

  const flagId = getChestFlagId(prop);
  if (session.factions.flags[flagId] === true) {
    return fail("ALREADY_OPENED", "This chest has already been looted.");
  }

  const flagged = setWorldFlag(session.factions, flagId, true);
  if (!flagged.ok) {
    return flagged;
  }

  let inventory = session.inventory;
  const itemsLooted: InventoryEntry[] = [];
  const lootNames: string[] = [];
  const goldLooted = Math.max(0, prop.gold ?? 0);

  if (goldLooted > 0) {
    lootNames.push(`${goldLooted} Gold`);
  }

  for (const entry of prop.loot ?? []) {
    if (!Object.hasOwn(itemCatalog, entry.itemId)) continue;
    inventory = addItemToInventory(inventory, entry.itemId, entry.quantity);
    itemsLooted.push({ itemId: entry.itemId, quantity: entry.quantity });
    const itemName = itemCatalog[entry.itemId].name;
    lootNames.push(entry.quantity > 1 ? `${itemName} ×${entry.quantity}` : itemName);
  }

  const label = prop.label ?? (prop.isOwned ? "Owned Chest" : "Supply Chest");
  const witnesses = prop.isOwned
    ? findTheftWitnesses(session, prop.position)
    : [];
  const theftDetected = Boolean(prop.isOwned && witnesses.length > 0);
  const stolenUnseen = Boolean(
    prop.isOwned &&
      witnesses.length === 0 &&
      !isTownHostile(session, session.zoneId)
  );

  const lootSummary =
    lootNames.length > 0 ? `found ${lootNames.join(", ")}.` : "empty.";
  const logLine = stolenUnseen
    ? `Quietly pilfered ${label} unseen: ${lootSummary}`
    : `Opened ${label}: ${lootSummary}`;

  const logEntries = prop.loreNote
    ? [logLine, `Ledger Note: ${prop.loreNote}`]
    : [logLine];

  let nextSession: GameSessionState = {
    ...session,
    factions: flagged.state,
    gold: session.gold + goldLooted,
    inventory,
    log: appendLog(session.log, ...logEntries),
  };

  if (theftDetected) {
    nextSession = triggerTownHostility(nextSession, {
      ownerFaction: prop.ownerFaction,
      factionCatalog,
      witnesses,
      chestLabel: label,
    });
  }

  if (questCatalog) {
    nextSession = evaluateQuests(nextSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    itemsLooted,
    goldLooted,
    loreNote: prop.loreNote ?? null,
    theftDetected,
    stolenUnseen,
    witnessIds: witnesses.map((w) => w.id),
    session: nextSession,
  };
}

export function spendAttributePoint(
  session: GameSessionState,
  attrKey: AttributeKey
): SessionResult {
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot spend attribute points while defeated.");
  }
  if (session.unspentAttributePoints <= 0) {
    return fail("NO_ATTRIBUTE_POINTS", "No unspent Attribute Points available.");
  }

  const nextAttributes: AttributeAllocation = {
    ...session.attributes,
    [attrKey]: session.attributes[attrKey] + 1,
  };
  let nextUnits = session.combat.units;
  let nextBinding = session.combat.bindingState;
  let nextSkills = session.skills;
  let message = "";

  if (attrKey === "vitality") {
    nextUnits = nextUnits.map((u) =>
      u.isPlayer
        ? {
            ...u,
            maxHp: u.maxHp + VITALITY_HP_PER_POINT,
            hp: u.hp + VITALITY_HP_PER_POINT,
          }
        : u
    );
    message = `Vitality increased (+${VITALITY_HP_PER_POINT} Max HP).`;
  } else if (attrKey === "soulBreath") {
    const raised = setMaxSoulBreath(
      nextBinding,
      nextBinding.maxSoulBreath + SOUL_BREATH_PER_POINT
    );
    if (!raised.ok) return raised;
    const restored = restoreSoulBreath(raised.state, SOUL_BREATH_PER_POINT);
    nextBinding = restored.ok ? restored.state : raised.state;
    message = `Soul-Breath increased (+${SOUL_BREATH_PER_POINT} Max Breath).`;
  } else if (attrKey === "power") {
    nextUnits = nextUnits.map((u) =>
      u.isPlayer
        ? {
            ...u,
            bonusDamage: (u.bonusDamage ?? 0) + POWER_DAMAGE_PER_POINT,
          }
        : u
    );
    message = `Power increased (+${POWER_DAMAGE_PER_POINT} Attack & Spell Damage).`;
  } else if (attrKey === "guile") {
    const baseMechanics =
      nextSkills.mechanics ??
      BASE_MECHANICS_SKILL +
        getClassMechanicsBonus(session.playerClassId) +
        session.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
    const baseLeadership =
      nextSkills.leadership ??
      BASE_LEADERSHIP_SKILL +
        getClassLeadershipBonus(session.playerClassId) +
        session.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT;
    nextSkills = {
      ...nextSkills,
      persuasion:
        (nextSkills.persuasion ?? BASE_PERSUASION_SKILL) +
        GUILE_CHECK_BONUS_PER_POINT,
      lore: (nextSkills.lore ?? BASE_LORE_SKILL) + GUILE_CHECK_BONUS_PER_POINT,
      mechanics: baseMechanics + GUILE_MECHANICS_BONUS_PER_POINT,
      leadership: baseLeadership + GUILE_LEADERSHIP_BONUS_PER_POINT,
    };
    message = `Guile increased (+${GUILE_CHECK_BONUS_PER_POINT} Persuasion & Lore, +${GUILE_MECHANICS_BONUS_PER_POINT} Mechanics, +${GUILE_LEADERSHIP_BONUS_PER_POINT} Leadership).`;
  } else {
    return fail("INVALID_ATTRIBUTE", `Unknown attribute: "${String(attrKey)}"`);
  }

  return {
    ok: true,
    session: {
      ...session,
      attributes: nextAttributes,
      unspentAttributePoints: session.unspentAttributePoints - 1,
      combat: {
        ...session.combat,
        units: nextUnits,
        bindingState: nextBinding,
      },
      skills: nextSkills,
      log: appendLog(session.log, message),
    },
  };
}

function applyEquipmentDelta(
  session: GameSessionState,
  oldItem: EquipmentItem | null,
  newItem: EquipmentItem | null
): SessionResult<{
  readonly combat: CombatState;
  readonly combatBreathRegen: number;
  readonly skills: Readonly<Record<string, number>>;
}> {
  const dmgDelta = (newItem?.bonuses.damage ?? 0) - (oldItem?.bonuses.damage ?? 0);
  const armorDelta = (newItem?.bonuses.armor ?? 0) - (oldItem?.bonuses.armor ?? 0);
  const hpDelta = (newItem?.bonuses.maxHp ?? 0) - (oldItem?.bonuses.maxHp ?? 0);
  const breathDelta =
    (newItem?.bonuses.maxSoulBreath ?? 0) - (oldItem?.bonuses.maxSoulBreath ?? 0);
  const regenDelta =
    (newItem?.bonuses.combatBreathRegen ?? 0) -
    (oldItem?.bonuses.combatBreathRegen ?? 0);
  const guileDelta = (newItem?.bonuses.guile ?? 0) - (oldItem?.bonuses.guile ?? 0);
  const mechanicsDelta =
    Math.floor((newItem?.bonuses.guile ?? 0) / 2) -
    Math.floor((oldItem?.bonuses.guile ?? 0) / 2);

  const nextUnits = session.combat.units.map((u) => {
    if (!u.isPlayer) return u;
    const nextMaxHp = Math.max(1, u.maxHp + hpDelta);
    const nextHp = Math.max(1, Math.min(u.hp, nextMaxHp));
    return {
      ...u,
      maxHp: nextMaxHp,
      hp: nextHp,
      armor: Math.max(0, (u.armor ?? 0) + armorDelta),
      bonusDamage: Math.max(0, (u.bonusDamage ?? 0) + dmgDelta),
    };
  });

  const nextMaxBreath = Math.max(
    0,
    session.combat.bindingState.maxSoulBreath + breathDelta
  );
  const breathRes = setMaxSoulBreath(session.combat.bindingState, nextMaxBreath);
  if (!breathRes.ok) {
    return breathRes;
  }

  const baseMechanics =
    session.skills.mechanics ??
    BASE_MECHANICS_SKILL +
      getClassMechanicsBonus(session.playerClassId) +
      session.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
  const baseLeadership =
    session.skills.leadership ??
    BASE_LEADERSHIP_SKILL +
      getClassLeadershipBonus(session.playerClassId) +
      session.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT;
  const nextSkills =
    guileDelta !== 0 || mechanicsDelta !== 0
      ? {
          ...session.skills,
          persuasion: Math.max(
            0,
            (session.skills.persuasion ?? BASE_PERSUASION_SKILL) + guileDelta
          ),
          lore: Math.max(0, (session.skills.lore ?? BASE_LORE_SKILL) + guileDelta),
          mechanics: Math.max(0, baseMechanics + mechanicsDelta),
          leadership: Math.max(0, baseLeadership + mechanicsDelta),
        }
      : session.skills;

  return {
    ok: true,
    combat: {
      ...session.combat,
      units: nextUnits,
      bindingState: breathRes.state,
    },
    combatBreathRegen: Math.max(0, session.combatBreathRegen + regenDelta),
    skills: nextSkills,
  };
}

export function equipItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult {
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (item.kind !== "equipment") {
    return fail("NOT_EQUIPPABLE", `${item.name} cannot be equipped.`);
  }
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    return fail("ITEM_NOT_OWNED", `You do not carry ${item.name}.`);
  }
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot change equipment while defeated.");
  }

  const prevId = session.equippedItemIds[item.slot];
  if (prevId === itemId) {
    return { ok: true, session };
  }
  const prevDef =
    prevId && Object.hasOwn(itemCatalog, prevId) ? itemCatalog[prevId] : null;
  const oldEquip = prevDef && prevDef.kind === "equipment" ? prevDef : null;

  const deltaRes = applyEquipmentDelta(session, oldEquip, item);
  if (!deltaRes.ok) {
    return deltaRes;
  }

  let nextInventory = removeItemFromInventory(session.inventory, itemId, 1);
  if (prevId) {
    nextInventory = addItemToInventory(nextInventory, prevId, 1);
  }

  let nextSession: GameSessionState = {
    ...session,
    inventory: nextInventory,
    equippedItemIds: {
      ...session.equippedItemIds,
      [item.slot]: itemId,
    },
    combat: deltaRes.combat,
    combatBreathRegen: deltaRes.combatBreathRegen,
    skills: deltaRes.skills,
    log: appendLog(
      session.log,
      `Equipped ${item.name} (${formatItemBonusSummary(item)}).`
    ),
  };
  if (questCatalog) {
    nextSession = evaluateQuests(nextSession, questCatalog, itemCatalog).session;
  }

  return {
    ok: true,
    session: nextSession,
  };
}

export function unequipSlot(
  session: GameSessionState,
  slot: EquipmentSlot,
  itemCatalog: ItemCatalog
): SessionResult {
  const prevId = session.equippedItemIds[slot];
  if (!prevId) {
    return fail("SLOT_EMPTY", `No ${slot} is currently equipped.`);
  }
  const prevDef = Object.hasOwn(itemCatalog, prevId) ? itemCatalog[prevId] : null;
  const oldEquip = prevDef && prevDef.kind === "equipment" ? prevDef : null;

  const deltaRes = applyEquipmentDelta(session, oldEquip, null);
  if (!deltaRes.ok) {
    return deltaRes;
  }

  return {
    ok: true,
    session: {
      ...session,
      inventory: addItemToInventory(session.inventory, prevId, 1),
      equippedItemIds: {
        ...session.equippedItemIds,
        [slot]: null,
      },
      combat: deltaRes.combat,
      combatBreathRegen: deltaRes.combatBreathRegen,
      skills: deltaRes.skills,
      log: appendLog(session.log, `Unequipped ${oldEquip?.name ?? prevId}.`),
    },
  };
}

export function usePotion(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly healedHp: number;
  readonly restoredBreath: number;
}> {
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (item.kind !== "consumable") {
    return fail("NOT_CONSUMABLE", `${item.name} cannot be drunk.`);
  }
  if (
    item.effect.healHp < 1 &&
    item.effect.restoreSoulBreath < 1 &&
    (item.effect.tacticalDamage > 0 || item.effect.applyStatus !== undefined)
  ) {
    return fail(
      "THROW_IN_COMBAT",
      `${item.name} is a thrown tactical item — target a hostile enemy in combat to use it.`
    );
  }
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    return fail("OUT_OF_STOCK", `No ${item.name} remaining.`);
  }

  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot use potions while defeated.");
  }

  const outcome = getCombatOutcome(session.combat);
  if (session.mode === "combat") {
    if (outcome !== "ongoing") {
      return fail("COMBAT_ENDED", "Cannot use potions after combat ends.");
    }
    if (session.combat.activeSide !== "player") {
      return fail("NOT_PLAYERS_TURN", "Cannot use potions during the enemy turn.");
    }
  }

  const apCost =
    session.mode === "combat"
      ? item.effect.combatApCost
      : item.effect.explorationApCost;
  if (session.mode === "combat" && player.currentAp < apCost) {
    return fail(
      "INSUFFICIENT_AP",
      `Need ${apCost} AP to drink ${item.name} (${player.currentAp} AP left).`
    );
  }

  const missingHp = Math.max(0, player.maxHp - player.hp);
  const effectiveMax = getEffectiveMaxSoulBreath(session.combat.bindingState);
  const missingBreath = Math.max(
    0,
    effectiveMax - session.combat.bindingState.currentSoulBreath
  );
  const canHeal = item.effect.healHp > 0 && missingHp > 0;
  const canRestoreBreath = item.effect.restoreSoulBreath > 0 && missingBreath > 0;

  if (!canHeal && !canRestoreBreath) {
    const label =
      item.effect.healHp > 0 && item.effect.restoreSoulBreath === 0
        ? "Health is already full."
        : "Available Soul-Breath is already full.";
    return fail("ALREADY_FULL", label);
  }

  let healedHp = 0;
  let restoredBreath = 0;
  let nextBinding = session.combat.bindingState;

  if (canRestoreBreath) {
    const restored = restoreSoulBreath(nextBinding, item.effect.restoreSoulBreath);
    if (restored.ok) {
      nextBinding = restored.state;
      restoredBreath = restored.restored;
    }
  }

  const nextUnits = session.combat.units.map((u) => {
    if (!u.isPlayer) return u;
    const nextHp = canHeal
      ? Math.min(u.maxHp, u.hp + item.effect.healHp)
      : u.hp;
    healedHp = nextHp - u.hp;
    return {
      ...u,
      hp: nextHp,
      currentAp: session.mode === "combat" ? u.currentAp - apCost : u.currentAp,
    };
  });

  const parts: string[] = [];
  if (healedHp > 0) parts.push(`+${healedHp} HP`);
  if (restoredBreath > 0) parts.push(`+${restoredBreath} Soul-Breath`);
  if (apCost > 0) parts.push(`${apCost} AP`);

  return {
    ok: true,
    healedHp,
    restoredBreath,
    session: {
      ...session,
      inventory: removeItemFromInventory(session.inventory, itemId, 1),
      combat: {
        ...session.combat,
        units: nextUnits,
        bindingState: nextBinding,
      },
      log: appendLog(session.log, `Drank ${item.name} (${parts.join(", ")}).`),
    },
  };
}

function computeThrowFacing(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number }
): FacingDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "se" : "nw";
  }
  return dy >= 0 ? "sw" : "ne";
}

export function useTacticalItem(
  session: GameSessionState,
  itemId: string,
  targetUnitId: string,
  itemCatalog: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly damageDealt: number;
  readonly appliedStatus: string | null;
  readonly combatEvent: CombatVisualEvent;
  readonly constructLevelUps: readonly ConstructLevelUpEvent[];
}> {
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (
    item.kind !== "consumable" ||
    (item.effect.tacticalDamage < 1 && !item.effect.applyStatus)
  ) {
    return fail("NOT_TACTICAL_ITEM", `${item.name} is not a thrown tactical item.`);
  }
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    return fail("OUT_OF_STOCK", `No ${item.name} remaining.`);
  }

  const workingSession: GameSessionState =
    session.mode === "exploration"
      ? {
          ...session,
          mode: "combat",
          combat: refreshPlayerSideAp(session.combat),
        }
      : session;

  const outcomeBefore = getCombatOutcome(workingSession.combat);
  if (outcomeBefore !== "ongoing") {
    return fail("COMBAT_ENDED", "Cannot throw items after combat has ended.");
  }
  if (workingSession.combat.activeSide !== "player") {
    return fail("NOT_PLAYERS_TURN", "Cannot use items during the enemy turn.");
  }

  const player = workingSession.combat.units.find((u) => u.isPlayer === true);
  if (!player || player.hp <= 0) {
    return fail("UNIT_DEAD", "Cannot throw items while defeated.");
  }

  const target = workingSession.combat.units.find((u) => u.id === targetUnitId);
  if (!target) {
    return fail("UNIT_NOT_FOUND", `Target "${targetUnitId}" was not found.`);
  }
  if (target.hp <= 0) {
    return fail("TARGET_DEAD", `${target.name} is already defeated.`);
  }
  if (target.faction === player.faction) {
    return fail("INVALID_TARGET", `${item.name} must target a hostile enemy.`);
  }

  const apCost = item.effect.combatApCost;
  if (player.currentAp < apCost) {
    return fail(
      "INSUFFICIENT_AP",
      `Need ${apCost} AP to throw ${item.name} (${player.currentAp} AP left).`
    );
  }

  const maxRange = Math.max(1, item.effect.range);
  const dist = manhattanDistance(player.position, target.position);
  if (dist > maxRange) {
    return fail(
      "OUT_OF_RANGE",
      `${target.name} is at distance ${dist}, max range is ${maxRange}.`
    );
  }

  const effectiveGrid = buildEffectiveGrid(
    workingSession.combat.grid,
    workingSession.doors
  );
  if (!hasLineOfSight(effectiveGrid, player.position, target.position)) {
    return fail("NO_LINE_OF_SIGHT", `Line of sight to ${target.name} is blocked.`);
  }

  const rawArmor =
    Math.max(0, target.armor ?? 0) + Math.max(0, target.bonusArmor ?? 0);
  const effectiveArmor = Math.max(
    0,
    rawArmor - Math.max(0, target.armorPenalty ?? 0)
  );
  const bonusTaken = Math.max(0, target.bonusDamageTaken ?? 0);
  const damageDealt =
    item.effect.tacticalDamage > 0
      ? Math.max(1, item.effect.tacticalDamage - effectiveArmor) + bonusTaken
      : 0;
  const hpAfter = Math.max(0, target.hp - damageDealt);
  const killed = hpAfter === 0;

  let nextDebuffs = workingSession.debuffsByUnitId;
  let appliedStatus: string | null = null;
  if (!killed && item.effect.applyStatus) {
    const statusDebuff = createTacticalStatusDebuff(item.effect.applyStatus);
    nextDebuffs = applyDebuffToUnit(nextDebuffs, target.id, statusDebuff);
    appliedStatus = statusDebuff.name;
  }

  const baseUnits = workingSession.combat.units.map((u) => {
    if (u.id === player.id) {
      return { ...u, currentAp: Math.max(0, u.currentAp - apCost) };
    }
    if (u.id === target.id) {
      return { ...u, hp: hpAfter };
    }
    return u;
  });
  const nextUnits = syncUnitsWithStatuses(
    baseUnits,
    nextDebuffs,
    workingSession.buffsByUnitId
  );

  const nextCombat: CombatState = {
    ...workingSession.combat,
    units: nextUnits,
  };
  const outcome = getCombatOutcome(nextCombat);

  const entries: string[] = [];
  const statusTag = appliedStatus ? ` (${appliedStatus}!)` : "";
  entries.push(
    `${player.name} threw ${item.name} at ${target.name} for ${damageDealt} dmg${statusTag}.`
  );
  if (killed) {
    entries.push(`${target.name} fell!`);
  }

  let zoneCleared = workingSession.zoneCleared;
  let zoneClearReason = workingSession.zoneClearReason;
  if (outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    entries.push(formatGuardsDefeatedLog(workingSession.zoneName));
  } else if (outcome === "defeat") {
    entries.push(
      formatPlayerDefeatedLog(
        workingSession.playerClassName,
        workingSession.zoneName
      )
    );
  }

  const nextFacing = !positionsEqual(player.position, target.position)
    ? {
        ...workingSession.facingByUnitId,
        [player.id]: computeThrowFacing(player.position, target.position),
      }
    : workingSession.facingByUnitId;

  const rewarded = applyKillAndClearRewards(
    {
      ...workingSession,
      inventory: removeItemFromInventory(workingSession.inventory, itemId, 1),
      combat: nextCombat,
      facingByUnitId: nextFacing,
      debuffsByUnitId: nextDebuffs,
      zoneCleared,
      zoneClearReason,
    },
    killed ? [target] : [],
    outcome,
    itemCatalog,
    questCatalog
  );

  const vfx: CombatVisualVfxKey =
    item.effect.applyStatus?.kind === "acid"
      ? "blight_dart"
      : item.effect.applyStatus?.kind === "stun"
        ? "ember_bolt"
        : "arcane_pulse";

  const combatEvent: CombatVisualEvent = {
    kind: "ranged",
    actorId: player.id,
    actorName: player.name,
    actorFaction: player.faction,
    actorIsPlayer: player.isPlayer,
    actorPosition: { x: player.position.x, y: player.position.y },
    targetPosition: { x: target.position.x, y: target.position.y },
    skillKey: `item_${item.id}`,
    vfx,
    aoeRadius: item.effect.aoeRadius,
    targets: [
      {
        targetId: target.id,
        targetName: target.name,
        targetPosition: { x: target.position.x, y: target.position.y },
        targetFaction: target.faction,
        hit: true,
        critical: false,
        damage: damageDealt,
        heal: 0,
        hpBefore: target.hp,
        hpAfter,
        killed,
        appliedStatuses: appliedStatus ? [appliedStatus] : [],
      },
    ],
  };

  return {
    ok: true,
    damageDealt,
    appliedStatus,
    combatEvent,
    constructLevelUps: rewarded.constructLevelUps,
    session: {
      ...rewarded.session,
      log: appendLog(workingSession.log, ...entries, ...rewarded.logEntries),
    },
  };
}
