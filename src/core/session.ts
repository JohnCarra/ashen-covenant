import {
  bindConstruct,
  createBindingState,
  dismissConstruct,
  killConstruct,
  restoreSoulBreath,
  setMaxSoulBreath,
  spendSoulBreath,
  syncBoundConstructsHp,
  type ConstructLevelUpEvent,
} from "./binding";
import {
  attackArea,
  attackUnit,
  createCombatState,
  createCombatantFromConstruct,
  endTurn,
  getCombatOutcome,
  moveUnit,
  type CombatState,
  type Combatant,
} from "./combat";
import {
  evaluateConstructUnlock,
  type ConstructCatalog,
} from "./constructs";
import {
  CraftingRecipeSchema,
  RecipeIngredientSchema,
  RecipeListSchema,
  craftRecipe,
  createRecipeCatalog,
  describeForgeTooltip,
  getAvailableRecipes,
  getForgeAt,
  isPlayerNearForge,
  type CraftingRecipe,
  type RecipeAvailability,
  type RecipeCatalog,
  type RecipeIngredient,
  type RecipeIngredientStatus,
} from "./crafting";
import {
  selectDialogueChoice,
  type DialogueCatalog,
  type SkillCheckOutcome,
} from "./dialogue";
import {
  changeCorruption,
  changeReputation,
  createFactionState,
  formatReputationShiftLog,
  getOrderAxisLabel,
  setWorldFlag,
  type FactionCatalog,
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
  type GridMap,
  type Position,
} from "./grid";
import {
  BASE_LEADERSHIP_SKILL,
  BASE_LORE_SKILL,
  BASE_MECHANICS_SKILL,
  BASE_PERSUASION_SKILL,
  DEFAULT_EQUIPPED_SKILL_IDS,
  EMPTY_ATTRIBUTE_ALLOCATION,
  STARTING_SKILL_COUNT,
  computeCharacterStats,
  getClassLeadershipBonus,
  getClassMechanicsBonus,
  sanitizeCharacterName,
  type AttributeAllocation,
  type ClassCatalog,
} from "./classes";
import {
  LEVEL_MECHANICS_STEP,
  TRAP_DETECT_RADIUS,
  TRAP_DISARM_XP_BASE,
  TRAP_DISARM_XP_PER_DIFFICULTY,
  describeDoorTooltip,
  describeLeverTooltip,
  describeTrapTooltip,
  detectNearbyTraps,
  disarmTrap,
  getDetectedTrapAt,
  getDoorAt,
  getLeverAt,
  getPlayerMechanics,
  getTrapAt,
  getTrapDisarmXp,
  interactWithDoor,
  interactWithLever,
  triggerTrapOnTile,
  type DoorInteractionOutcome,
} from "./interactivity";
import {
  EMPTY_EQUIPPED_ITEMS,
  EQUIPMENT_SLOTS,
  STARTER_INVENTORY,
  STARTING_GOLD,
  type ItemCatalog,
} from "./items";
import {
  advanceEnemyPatrols,
  checkPatrolAggroTrigger,
  createInitialAggroRadii,
  createInitialPatrolStates,
  getAlertedHostileIds,
} from "./patrol";
import {
  GameSessionSchema,
  deserializeSession,
  serializeSession,
} from "./persistence";
import {
  applyKillAndClearRewards,
  equipItem,
  getChestFlagId,
  openLootChest,
  spendAttributePoint,
  unequipSlot,
  usePotion,
  useTacticalItem,
} from "./progression";
import {
  evaluateQuests,
  getNpcQuestMarker,
  getQuestStates,
  isChapterTwoComplete,
  type NpcQuestMarker,
  type QuestCatalog,
} from "./quests";
import { nextInt } from "./rng";
import {
  COMBAT_BREATH_REGEN,
  createTacticalStatusDebuff,
  formatDebuffTooltip,
  getConstructPrimarySkill,
  getPlayerLeadership,
  getSortedPlayerSkills,
  type ActiveBuff,
  type ActiveDebuff,
  type SkillCatalog,
  type SkillDefinition,
} from "./skills";
import {
  MERCHANT_FACTION_ID,
  buyMerchantItem,
  canAffordGold,
  formatGoldLabel,
  getMerchantBuyPrice,
  getMerchantPriceModifier,
  getMerchantStock,
  sellInventoryItem,
  type MerchantPriceModifier,
  type MerchantStockEntry,
} from "./trade";
import {
  COMBAT_MASTERY_ACCURACY_PER_RANK,
  COMBAT_MASTERY_DAMAGE_PER_RANK,
  SHAPING_FOCUS_BREATH_PER_RANK,
  SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK,
  THEFT_FACTION_REP_PENALTY,
  TRAINER_INTERACT_RANGE,
  applyTownAutoRest,
  convertNpcToHostileCombatant,
  describeExitTooltip,
  describeOwnedChestTooltip,
  describeTrainerTooltip,
  findTheftWitnesses,
  getExitAt,
  getTrainedSkillRank,
  getTrainerSkillOffers,
  isCurrentTownFriendly,
  isFriendlyOutdoorTown,
  isTownHostile,
  trainSkill,
  triggerTownHostility,
  type TrainerSkillOfferView,
} from "./towns";
import {
  DEFAULT_NPC_BARK_COOLDOWN,
  DEFAULT_NPC_PAUSE_TURNS,
  DEFAULT_NPC_TALK_PAUSE_TURNS,
  MAX_ACTIVE_NPC_BARKS,
  MAX_NPC_BARK_COOLDOWN_MS,
  MIN_NPC_BARK_COOLDOWN_MS,
  NPC_BARK_DURATION_MS,
  NPC_BARK_GLOBAL_GAP_MS,
  NPC_BARK_HEAR_RADIUS,
  advanceTownNpcs,
  createEmptyBarkThrottleState,
  createInitialNpcRoutineStates,
  filterThrottledNpcBarks,
  getNpcBarkCooldownMs,
  pauseNpcRoutineForDialogue,
  type ActiveNpcBarkSnapshot,
  type FilterNpcBarksOptions,
  type NpcBarkThrottleState,
} from "./townAI";
import {
  canTravelToZone,
  getUnlockedZoneIds,
  getWorldMapState,
  getZoneLockReason,
  isZoneCleared,
  travelToZone,
  travelViaExit,
  type TravelOptions,
} from "./travel";
import {
  AttackStatusEffectSchema,
  ChestLootEntrySchema,
  NpcRoleSchema,
  NpcTownRoutineSchema,
  NpcTrainerConfigSchema,
  PEDESTAL_CORRUPTION_GAIN,
  PEDESTAL_DEFAULT_FLAG,
  PEDESTAL_SOUL_BREATH_BONUS,
  PEDESTAL_VIGIL_REP_PENALTY,
  PositionSchema,
  PropTypeSchema,
  SurfaceTypeSchema,
  TacticalStatusKindSchema,
  TrainerSkillOfferSchema,
  TrapEffectSchema,
  VISION_RADIUS,
  ZoneDefinitionSchema,
  ZoneDoorSchema,
  ZoneEnemySchema,
  ZoneExitSchema,
  ZoneForgeSchema,
  ZoneLeverSchema,
  ZoneLightingSchema,
  ZoneListSchema,
  ZoneNpcSchema,
  ZonePropSchema,
  ZoneSurfacePatchSchema,
  ZoneThemeSchema,
  ZoneTrapSchema,
  appendLog,
  applyDebuffToUnit,
  applyLevelUp,
  buildEffectiveGrid,
  buildSurfaceGrid,
  checkAutoCombatTrigger,
  createEmptyFog,
  fail,
  formatExitReachedLog,
  formatGuardsDefeatedLog,
  formatPlayerDefeatedLog,
  getClosedDoorPositions,
  hasHostileInSight,
  recomputeFogOfWar,
  refreshPlayerSideAp,
  restoreBreathToEffectiveMax,
  syncUnitsWithStatuses,
  type ActiveDialogueState,
  type ActivePedestalState,
  type AttackStatusEffect,
  type CanUseSkillResult,
  type ChestLootEntry,
  type CombatVisualActionKind,
  type CombatVisualEvent,
  type CombatVisualSummonInfo,
  type CombatVisualTarget,
  type CombatVisualVfxKey,
  type CreateGameSessionOptions,
  type EnemyPatrolState,
  type FacingDirection,
  type GameMode,
  type GameSessionState,
  type NpcBarkEvent,
  type NpcRole,
  type NpcRoutineState,
  type NpcTownRoutine,
  type NpcTrainerConfig,
  type PropType,
  type ReachableTile,
  type SessionResult,
  type SkillEffectSummary,
  type SkillHealResult,
  type SkillTarget,
  type SurfaceType,
  type TacticalStatusKind,
  type TrainerSkillOffer,
  type TrapEffect,
  type ValidSkillTargets,
  type VisibilityState,
  type ZoneCatalog,
  type ZoneDefinition,
  type ZoneDoor,
  type ZoneEnemy,
  type ZoneExit,
  type ZoneForge,
  type ZoneLever,
  type ZoneLighting,
  type ZoneNpc,
  type ZoneProp,
  type ZoneSnapshot,
  type ZoneSurfacePatch,
  type ZoneTheme,
  type ZoneTrap,
} from "./sessionShared";

export {
  AttackStatusEffectSchema,
  ChestLootEntrySchema,
  COMBAT_MASTERY_ACCURACY_PER_RANK,
  COMBAT_MASTERY_DAMAGE_PER_RANK,
  LEVEL_MECHANICS_STEP,
  DEFAULT_NPC_BARK_COOLDOWN,
  DEFAULT_NPC_PAUSE_TURNS,
  DEFAULT_NPC_TALK_PAUSE_TURNS,
  MAX_ACTIVE_NPC_BARKS,
  MAX_NPC_BARK_COOLDOWN_MS,
  MIN_NPC_BARK_COOLDOWN_MS,
  NPC_BARK_DURATION_MS,
  NPC_BARK_GLOBAL_GAP_MS,
  NPC_BARK_HEAR_RADIUS,
  NpcRoleSchema,
  NpcTownRoutineSchema,
  NpcTrainerConfigSchema,
  PEDESTAL_CORRUPTION_GAIN,
  PEDESTAL_DEFAULT_FLAG,
  PEDESTAL_SOUL_BREATH_BONUS,
  PEDESTAL_VIGIL_REP_PENALTY,
  PositionSchema,
  PropTypeSchema,
  SHAPING_FOCUS_BREATH_PER_RANK,
  SHAPING_FOCUS_SPELL_DAMAGE_PER_RANK,
  SurfaceTypeSchema,
  TacticalStatusKindSchema,
  THEFT_FACTION_REP_PENALTY,
  TRAINER_INTERACT_RANGE,
  TRAP_DETECT_RADIUS,
  TRAP_DISARM_XP_BASE,
  TRAP_DISARM_XP_PER_DIFFICULTY,
  TrainerSkillOfferSchema,
  TrapEffectSchema,
  VISION_RADIUS,
  ZoneDefinitionSchema,
  ZoneDoorSchema,
  ZoneEnemySchema,
  ZoneExitSchema,
  ZoneForgeSchema,
  ZoneLeverSchema,
  ZoneLightingSchema,
  ZoneListSchema,
  ZoneNpcSchema,
  ZonePropSchema,
  ZoneSurfacePatchSchema,
  ZoneThemeSchema,
  ZoneTrapSchema,
  MERCHANT_FACTION_ID,
  CraftingRecipeSchema,
  RecipeIngredientSchema,
  RecipeListSchema,
  GameSessionSchema,
  advanceEnemyPatrols,
  advanceTownNpcs,
  createEmptyBarkThrottleState,
  filterThrottledNpcBarks,
  getNpcBarkCooldownMs,
  applyTownAutoRest,
  buildEffectiveGrid,
  buyMerchantItem,
  canAffordGold,
  canTravelToZone,
  checkAutoCombatTrigger,
  checkPatrolAggroTrigger,
  convertNpcToHostileCombatant,
  craftRecipe,
  createInitialAggroRadii,
  createInitialNpcRoutineStates,
  createInitialPatrolStates,
  createRecipeCatalog,
  createTacticalStatusDebuff,
  describeDoorTooltip,
  describeExitTooltip,
  describeForgeTooltip,
  describeLeverTooltip,
  describeOwnedChestTooltip,
  describeTrainerTooltip,
  describeTrapTooltip,
  deserializeSession,
  detectNearbyTraps,
  disarmTrap,
  dismissConstruct,
  equipItem,
  evaluateQuests,
  findTheftWitnesses,
  formatDebuffTooltip,
  formatExitReachedLog,
  formatGoldLabel,
  formatGuardsDefeatedLog,
  formatPlayerDefeatedLog,
  getAlertedHostileIds,
  getAvailableRecipes,
  getChestFlagId,
  getClosedDoorPositions,
  getDetectedTrapAt,
  getDoorAt,
  getExitAt,
  getForgeAt,
  getLeverAt,
  getMerchantBuyPrice,
  getMerchantPriceModifier,
  getMerchantStock,
  getNpcQuestMarker,
  getPlayerLeadership,
  getPlayerMechanics,
  getQuestStates,
  getTrainedSkillRank,
  getTrainerSkillOffers,
  getTrapAt,
  getTrapDisarmXp,
  getUnlockedZoneIds,
  getWorldMapState,
  getZoneLockReason,
  hasHostileInSight,
  interactWithDoor,
  interactWithLever,
  isChapterTwoComplete,
  isCurrentTownFriendly,
  isFriendlyOutdoorTown,
  isPlayerNearForge,
  isTownHostile,
  isZoneCleared,
  openLootChest,
  pauseNpcRoutineForDialogue,
  recomputeFogOfWar,
  sellInventoryItem,
  serializeSession,
  spendAttributePoint,
  trainSkill,
  travelToZone,
  travelViaExit,
  triggerTownHostility,
  triggerTrapOnTile,
  unequipSlot,
  usePotion,
  useTacticalItem,
  type ActiveDialogueState,
  type ActivePedestalState,
  type AttackStatusEffect,
  type CanUseSkillResult,
  type ChestLootEntry,
  type CombatVisualActionKind,
  type CombatVisualEvent,
  type CombatVisualSummonInfo,
  type CombatVisualTarget,
  type CombatVisualVfxKey,
  type CreateGameSessionOptions,
  type CraftingRecipe,
  type DoorInteractionOutcome,
  type EnemyPatrolState,
  type FacingDirection,
  type GameMode,
  type GameSessionState,
  type MerchantPriceModifier,
  type MerchantStockEntry,
  type ActiveNpcBarkSnapshot,
  type FilterNpcBarksOptions,
  type NpcBarkEvent,
  type NpcBarkThrottleState,
  type NpcQuestMarker,
  type NpcRole,
  type NpcRoutineState,
  type NpcTownRoutine,
  type NpcTrainerConfig,
  type PropType,
  type ReachableTile,
  type RecipeAvailability,
  type RecipeCatalog,
  type RecipeIngredient,
  type RecipeIngredientStatus,
  type SessionResult,
  type SkillEffectSummary,
  type SkillHealResult,
  type SkillTarget,
  type SurfaceType,
  type TacticalStatusKind,
  type TrainerSkillOffer,
  type TrainerSkillOfferView,
  type TrapEffect,
  type TravelOptions,
  type ValidSkillTargets,
  type VisibilityState,
  type ZoneCatalog,
  type ZoneDefinition,
  type ZoneDoor,
  type ZoneEnemy,
  type ZoneExit,
  type ZoneForge,
  type ZoneLever,
  type ZoneLighting,
  type ZoneNpc,
  type ZoneProp,
  type ZoneSnapshot,
  type ZoneSurfacePatch,
  type ZoneTheme,
  type ZoneTrap,
};

const FORBIDDEN_VIAL_SOUL_BREATH_BONUS = 40;
const VEYLAN_KEY_HP_PENALTY = 10;

function getNpcPositions(session: GameSessionState): readonly Position[] {
  return session.npcs.map((npc) => npc.position);
}

function getSolidPropPositions(session: GameSessionState): readonly Position[] {
  return [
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
    ...getClosedDoorPositions(session.doors),
  ];
}

function tickCooldowns(
  cooldownsByUnitId: Readonly<Record<string, Readonly<Record<string, number>>>>
): Readonly<Record<string, Readonly<Record<string, number>>>> {
  const next: Record<string, Readonly<Record<string, number>>> = {};
  for (const [unitId, skillMap] of Object.entries(cooldownsByUnitId)) {
    const updated: Record<string, number> = {};
    for (const [skillId, turns] of Object.entries(skillMap)) {
      const remaining = turns - 1;
      if (remaining > 0) {
        updated[skillId] = remaining;
      }
    }
    if (Object.keys(updated).length > 0) {
      next[unitId] = updated;
    }
  }
  return next;
}

function tickDebuffs(
  debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>,
  units: readonly Combatant[],
  skipKeys?: ReadonlySet<string>
): Readonly<Record<string, readonly ActiveDebuff[]>> {
  const aliveIds = new Set(units.filter((u) => u.hp > 0).map((u) => u.id));
  const next: Record<string, readonly ActiveDebuff[]> = {};
  for (const [unitId, list] of Object.entries(debuffsByUnitId)) {
    if (!aliveIds.has(unitId)) {
      continue;
    }
    const remaining = list
      .map((debuff) => {
        if (skipKeys?.has(`${unitId}:${debuff.id}`)) {
          return debuff;
        }
        return {
          ...debuff,
          remainingRounds: debuff.remainingRounds - 1,
        };
      })
      .filter((debuff) => debuff.remainingRounds > 0);
    if (remaining.length > 0) {
      next[unitId] = remaining;
    }
  }
  return next;
}

function clearSideStunDebuffs(
  debuffsByUnitId: Readonly<Record<string, readonly ActiveDebuff[]>>,
  units: readonly Combatant[],
  side: "player" | "enemy"
): Readonly<Record<string, readonly ActiveDebuff[]>> {
  const sideIds = new Set(
    units.filter((u) => u.faction === side).map((u) => u.id)
  );
  const next: Record<string, readonly ActiveDebuff[]> = {};
  for (const [unitId, list] of Object.entries(debuffsByUnitId)) {
    const filtered = sideIds.has(unitId)
      ? list.filter((d) => d.statusKind !== "stun")
      : list;
    if (filtered.length > 0) {
      next[unitId] = filtered;
    }
  }
  return next;
}

function tickBuffs(
  buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>,
  units: readonly Combatant[]
): Readonly<Record<string, readonly ActiveBuff[]>> {
  const aliveIds = new Set(units.filter((u) => u.hp > 0).map((u) => u.id));
  const next: Record<string, readonly ActiveBuff[]> = {};
  for (const [unitId, list] of Object.entries(buffsByUnitId)) {
    if (!aliveIds.has(unitId)) {
      continue;
    }
    const remaining = list
      .map((buff) => ({
        ...buff,
        remainingRounds: buff.remainingRounds - 1,
      }))
      .filter((buff) => buff.remainingRounds > 0);
    if (remaining.length > 0) {
      next[unitId] = remaining;
    }
  }
  return next;
}

function applyBuffToUnit(
  buffsByUnitId: Readonly<Record<string, readonly ActiveBuff[]>>,
  unitId: string,
  buff: ActiveBuff
): Readonly<Record<string, readonly ActiveBuff[]>> {
  const existing = buffsByUnitId[unitId] ?? [];
  const idx = existing.findIndex((item) => item.id === buff.id);
  const nextList =
    idx === -1
      ? [...existing, buff]
      : existing.map((item, i) =>
          i === idx
            ? {
                ...buff,
                remainingRounds: Math.max(
                  item.remainingRounds,
                  buff.remainingRounds
                ),
              }
            : item
        );
  return {
    ...buffsByUnitId,
    [unitId]: nextList,
  };
}

export function computeFacing(from: Position, to: Position): FacingDirection {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "se" : "nw";
  }
  return dy >= 0 ? "sw" : "ne";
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
      combat: restoreBreathToEffectiveMax(refreshPlayerSideAp(session.combat)),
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

    const seenDoorIds = new Set<string>();
    for (const door of zone.doors) {
      if (seenDoorIds.has(door.id)) {
        throw new Error(`Duplicate door id "${door.id}" in zone "${zone.id}"`);
      }
      seenDoorIds.add(door.id);
      if (!isWalkable(grid, { x: door.x, y: door.y })) {
        throw new Error(
          `Door "${door.id}" in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
    }

    const seenLeverIds = new Set<string>();
    for (const lever of zone.levers) {
      if (seenLeverIds.has(lever.id)) {
        throw new Error(
          `Duplicate lever id "${lever.id}" in zone "${zone.id}"`
        );
      }
      seenLeverIds.add(lever.id);
      if (!isWalkable(grid, { x: lever.x, y: lever.y })) {
        throw new Error(
          `Lever "${lever.id}" in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
      if (!seenDoorIds.has(lever.targetDoorId)) {
        throw new Error(
          `Lever "${lever.id}" in zone "${zone.id}" references unknown targetDoorId "${lever.targetDoorId}"`
        );
      }
    }

    for (const door of zone.doors) {
      if (door.linkedLeverId && !seenLeverIds.has(door.linkedLeverId)) {
        throw new Error(
          `Door "${door.id}" in zone "${zone.id}" references unknown linkedLeverId "${door.linkedLeverId}"`
        );
      }
    }

    const seenTrapIds = new Set<string>();
    for (const trap of zone.traps) {
      if (seenTrapIds.has(trap.id)) {
        throw new Error(`Duplicate trap id "${trap.id}" in zone "${zone.id}"`);
      }
      seenTrapIds.add(trap.id);
      if (!isWalkable(grid, { x: trap.x, y: trap.y })) {
        throw new Error(
          `Trap "${trap.id}" in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
    }

    const seenForgeIds = new Set<string>();
    for (const forge of zone.forges) {
      if (seenForgeIds.has(forge.id)) {
        throw new Error(`Duplicate forge id "${forge.id}" in zone "${zone.id}"`);
      }
      seenForgeIds.add(forge.id);
      if (!isWalkable(grid, { x: forge.x, y: forge.y })) {
        throw new Error(
          `Forge "${forge.id}" in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
    }

    for (const enemy of zone.enemies) {
      for (const wp of enemy.patrolRoute ?? []) {
        if (!isWalkable(grid, wp)) {
          throw new Error(
            `Enemy "${enemy.id}" patrol waypoint (${wp.x}, ${wp.y}) in zone "${zone.id}" is on a wall or out of bounds`
          );
        }
      }
    }

    for (const npc of zone.npcs) {
      for (const wp of npc.townRoutine?.waypoints ?? []) {
        if (!isWalkable(grid, wp)) {
          throw new Error(
            `NPC "${npc.id}" townRoutine waypoint (${wp.x}, ${wp.y}) in zone "${zone.id}" is on a wall or out of bounds`
          );
        }
      }
    }

    for (const tile of zone.interiorTiles ?? []) {
      if (!isInBounds(grid, tile)) {
        throw new Error(
          `Interior tile (${tile.x}, ${tile.y}) out of bounds in zone "${zone.id}"`
        );
      }
    }

    for (const [spawnId, spawnPos] of Object.entries(zone.spawns ?? {})) {
      if (!isWalkable(grid, spawnPos)) {
        throw new Error(
          `Named spawn "${spawnId}" (${spawnPos.x}, ${spawnPos.y}) in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
    }

    const seenExitIds = new Set<string>();
    for (const exit of zone.exits ?? []) {
      if (seenExitIds.has(exit.id)) {
        throw new Error(`Duplicate exit id "${exit.id}" in zone "${zone.id}"`);
      }
      seenExitIds.add(exit.id);
      if (!isWalkable(grid, { x: exit.x, y: exit.y })) {
        throw new Error(
          `Exit "${exit.id}" (${exit.x}, ${exit.y}) in zone "${zone.id}" is on a wall or out of bounds`
        );
      }
    }

    catalog[zone.id] = zone;
  }

  return Object.freeze(catalog);
}

export function createGameSession(
  zone: ZoneDefinition,
  factionCatalog: FactionCatalog,
  options: CreateGameSessionOptions = {}
): GameSessionState {
  const grid = createGridMap(zone.width, zone.height, zone.walls);

  let playerClassId = "artificer";
  let playerClassName = "Artificer";
  let playerName = "Artificer";
  let playerMaxHp = 65;
  let playerMaxSoulBreath = options.maxSoulBreath ?? 100;
  let playerMaxAp = 6;
  let playerArmor = 1;
  let playerBonusDamage = 0;
  let playerBonusSpellDamage = 0;
  let playerMeleeDamage = "1d8+3";
  let playerMeleeApCost = 4;
  let playerMeleeArmorPenetration = 0;
  let playerCombatStride = 0;
  let combatBreathRegen = COMBAT_BREATH_REGEN;
  let attributes: AttributeAllocation = { ...EMPTY_ATTRIBUTE_ALLOCATION };
  let equippedSkillIds: readonly string[] = [...DEFAULT_EQUIPPED_SKILL_IDS];
  let dialogueSkills: Record<string, number> = {
    persuasion: BASE_PERSUASION_SKILL,
    lore: BASE_LORE_SKILL,
    mechanics: BASE_MECHANICS_SKILL + getClassMechanicsBonus(playerClassId),
    leadership: BASE_LEADERSHIP_SKILL + getClassLeadershipBonus(playerClassId),
  };

  if (options.creation) {
    if (!options.classCatalog) {
      throw new Error(
        "classCatalog is required when initializing session with creation config"
      );
    }
    const classDef = options.classCatalog[options.creation.classId];
    if (!classDef || !Object.hasOwn(options.classCatalog, options.creation.classId)) {
      throw new Error(`Unknown playable class id: "${options.creation.classId}"`);
    }

    attributes = options.creation.attributes
      ? { ...options.creation.attributes }
      : { ...EMPTY_ATTRIBUTE_ALLOCATION };
    const stats = computeCharacterStats(classDef, attributes);

    const requestedSkills = options.creation.skillIds ?? classDef.defaultSkills;
    if (requestedSkills.length !== STARTING_SKILL_COUNT) {
      throw new RangeError(
        `Must choose exactly ${STARTING_SKILL_COUNT} starting skills (received ${requestedSkills.length})`
      );
    }
    const uniqueSkills = new Set(requestedSkills);
    if (uniqueSkills.size !== requestedSkills.length) {
      throw new Error("Starting skills must not contain duplicates");
    }
    if (options.skillCatalog) {
      for (const skillId of requestedSkills) {
        if (!Object.hasOwn(options.skillCatalog, skillId)) {
          throw new Error(`Unknown starting skill id: "${skillId}"`);
        }
      }
    }

    playerClassId = classDef.id;
    playerClassName = classDef.name;
    playerName = sanitizeCharacterName(options.creation.name, classDef.name);
    playerMaxHp = stats.maxHp;
    playerMaxSoulBreath = options.maxSoulBreath ?? stats.maxSoulBreath;
    playerMaxAp = stats.maxAp;
    playerArmor = stats.armor;
    playerBonusDamage = stats.bonusMeleeDamage;
    playerBonusSpellDamage = classDef.bonusSpellDamage;
    playerMeleeDamage = classDef.meleeDamage;
    playerMeleeApCost = stats.meleeApCost;
    playerMeleeArmorPenetration = stats.meleeArmorPenetration;
    playerCombatStride = stats.combatStride;
    combatBreathRegen = stats.combatBreathRegen;
    equippedSkillIds = [...requestedSkills];
    dialogueSkills = {
      persuasion: stats.persuasion,
      lore: stats.lore,
      mechanics: stats.mechanics,
      leadership: stats.leadership,
    };
  }

  const bindingState = createBindingState({
    maxSoulBreath: playerMaxSoulBreath,
  });

  const playerUnit: Combatant = {
    id: "player",
    name: playerName,
    faction: "player",
    isPlayer: true,
    position: { x: zone.playerStart.x, y: zone.playerStart.y },
    hp: playerMaxHp,
    maxHp: playerMaxHp,
    currentAp: playerMaxAp,
    maxAp: playerMaxAp,
    ...(playerCombatStride > 0
      ? { combatStride: playerCombatStride, strideRemaining: playerCombatStride }
      : {}),
    initiative: playerMaxAp,
    armor: playerArmor,
    bonusArmor: 0,
    accuracy: 5,
    evasion: 0,
    critChance: 15,
    critMultiplier: 1.5,
    bonusDamage: playerBonusDamage,
    bonusSpellDamage: playerBonusSpellDamage,
    attack: {
      type: "melee",
      damage: playerMeleeDamage,
      range: 1,
      apCost: playerMeleeApCost,
      ...(playerMeleeArmorPenetration > 0
        ? { armorPenetration: playerMeleeArmorPenetration }
        : {}),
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
    isTown: zone.isTown ?? false,
    zoneLighting: zone.lighting ?? "dungeon",
    day: 1,
    seenPrologue: false,
    visitedZones: [zone.id],
    zoneStatesById: {},
    hostileTowns: [],
    trainedSkillRanks: {},
    mode: "exploration",
    exitTile: { x: zone.exitTile.x, y: zone.exitTile.y },
    spawns: { ...(zone.spawns ?? {}) },
    exits: (zone.exits ?? []).map((exit) => ({ ...exit })),
    interiorTiles: (zone.interiorTiles ?? []).map((pos) => ({
      x: pos.x,
      y: pos.y,
    })),
    zoneCleared: false,
    zoneClearReason: null,
    endingTriggered: false,
    continueAfterEnding: false,
    resolvedEndingId: null,
    combat,
    factions,
    surfaces: buildSurfaceGrid(zone),
    props: zone.props.map((prop) => ({
      ...prop,
      position: { x: prop.position.x, y: prop.position.y },
    })),
    doors: (zone.doors ?? []).map((door) => ({ ...door })),
    levers: (zone.levers ?? []).map((lever) => ({ ...lever })),
    traps: (zone.traps ?? []).map((trap) => ({ ...trap })),
    forges: (zone.forges ?? []).map((forge) => ({ ...forge })),
    patrolStatesByUnitId: createInitialPatrolStates(zone.enemies),
    aggroRadiusByUnitId: createInitialAggroRadii(zone.enemies),
    npcRoutineStatesByNpcId: createInitialNpcRoutineStates(zone.npcs),
    townTick: 0,
    fog: createEmptyFog(zone.width, zone.height),
    facingByUnitId,
    npcs: zone.npcs.map((npc) => ({
      ...npc,
      position: { x: npc.position.x, y: npc.position.y },
    })),
    playerClassId,
    playerClassName,
    combatBreathRegen,
    attributes,
    level: 1,
    xp: 0,
    gold: STARTING_GOLD,
    completedQuestIds: [],
    unspentAttributePoints: 0,
    clearedBonusZones: [],
    inventory: STARTER_INVENTORY.map((entry) => ({ ...entry })),
    equippedItemIds: { ...EMPTY_EQUIPPED_ITEMS },
    equippedSkillIds,
    skills: dialogueSkills,
    selectedUnitId: "player",
    activeDialogue: null,
    activePedestal: null,
    activeRelicId: null,
    consumedRelics: [],
    sealedRelics: [],
    cooldownsByUnitId: {},
    debuffsByUnitId: {},
    buffsByUnitId: {},
    log: [
      zone.npcs.length > 0
        ? `Entered ${zone.name}. Click to explore, speak with ${zone.npcs[0].name}, or press F for Combat Mode.`
        : `Entered ${zone.name}. Click to explore or press F for Combat Mode.`,
    ],
  };

  return detectNearbyTraps(
    checkAutoCombatTrigger(recomputeFogOfWar(baseSession))
  ).session;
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
    ...getClosedDoorPositions(session.doors),
  ];
  return findShortestPath(session.combat.grid, unit.position, goal, blocked);
}

export function stepUnitInExploration(
  session: GameSessionState,
  unitId: string,
  nextTile: Position,
  options: { readonly advanceTown?: boolean } = {}
): SessionResult<{
  readonly session: GameSessionState;
  readonly detectedTraps: readonly ZoneTrap[];
  readonly trapEvent: CombatVisualEvent | null;
  readonly alertedEnemyIds: readonly string[];
  readonly movedNpcIds: readonly string[];
  readonly npcBarks: readonly NpcBarkEvent[];
}> {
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

  const closedDoorBlocking = getClosedDoorPositions(session.doors).some((pos) =>
    positionsEqual(pos, nextTile)
  );
  if (closedDoorBlocking) {
    return fail("TILE_BLOCKED", "A closed door is blocking that tile");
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
        const occupiedDoor = getClosedDoorPositions(session.doors).some((p) =>
          positionsEqual(p, trailTarget)
        );
        if (!occupiedNow && !occupiedProp && !occupiedNpc && !occupiedDoor) {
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
          ...getClosedDoorPositions(session.doors),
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
    unit.isPlayer === true &&
    !session.isTown &&
    positionsEqual(nextTile, session.exitTile);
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
        ? appendLog(session.log, formatExitReachedLog(session.zoneName))
        : session.log,
  };

  const trapTrigger = triggerTrapOnTile(nextSession, unit.id, nextTile);
  nextSession = trapTrigger.session;
  const trapEvent = trapTrigger.combatEvent;

  nextSession = recomputeFogOfWar(nextSession);
  const trapDetect = detectNearbyTraps(nextSession);
  nextSession = trapDetect.session;

  let alertedEnemyIds: readonly string[] = [];
  const immediateAggro = checkPatrolAggroTrigger(nextSession);
  nextSession = immediateAggro.session;
  alertedEnemyIds = immediateAggro.alertedEnemyIds;

  let movedNpcIds: readonly string[] = [];
  let npcBarks: readonly NpcBarkEvent[] = [];
  if (unit.isPlayer && nextSession.mode === "exploration") {
    const patrolled = advanceEnemyPatrols(nextSession);
    if (patrolled.movedEnemyIds.length > 0) {
      nextSession = recomputeFogOfWar(patrolled.session);
      const patrolAggro = checkPatrolAggroTrigger(nextSession);
      nextSession = patrolAggro.session;
      if (patrolAggro.alertedEnemyIds.length > 0) {
        alertedEnemyIds = patrolAggro.alertedEnemyIds;
      }
    }

    if (nextSession.mode === "exploration" && options.advanceTown !== false) {
      const townStep = advanceTownNpcs(nextSession);
      nextSession = townStep.session;
      movedNpcIds = townStep.movedNpcIds;
      npcBarks = townStep.barks;
    }
  }

  if (nextSession.mode === "exploration") {
    nextSession = {
      ...nextSession,
      combat: restoreBreathToEffectiveMax(nextSession.combat),
    };
  }

  return {
    ok: true,
    session: nextSession,
    detectedTraps: trapDetect.detectedTraps,
    trapEvent,
    alertedEnemyIds,
    movedNpcIds,
    npcBarks,
  };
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

export function getFriendlyUnitsWithRemainingAp(
  session: GameSessionState
): readonly Combatant[] {
  return session.combat.units
    .filter(
      (unit) => unit.faction === "player" && unit.hp > 0 && unit.currentAp > 0
    )
    .sort((a, b) => Number(Boolean(b.isPlayer)) - Number(Boolean(a.isPlayer)));
}

export const DEFAULT_SUMMON_RANGE = 2;

/**
 * Returns every in-bounds, walkable, unoccupied tile within Chebyshev `range`
 * tiles of the player that also has clear Line of Sight from the player.
 */
export function getValidSummonTiles(
  session: GameSessionState,
  range = DEFAULT_SUMMON_RANGE
): readonly Position[] {
  const player = session.combat.units.find((unit) => unit.isPlayer === true);
  if (!player || player.hp <= 0 || !Number.isFinite(range) || range < 1) {
    return [];
  }

  const maxRange = Math.floor(range);
  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const blocked = new Set(
    getBlockedPositions(session).map((pos) => `${pos.x},${pos.y}`)
  );
  const valid: Position[] = [];

  for (let dy = -maxRange; dy <= maxRange; dy++) {
    for (let dx = -maxRange; dx <= maxRange; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > maxRange) continue;

      const candidate = {
        x: player.position.x + dx,
        y: player.position.y + dy,
      };
      const key = `${candidate.x},${candidate.y}`;
      if (blocked.has(key)) continue;
      if (!isWalkable(effectiveGrid, candidate)) continue;
      if (!hasLineOfSight(effectiveGrid, player.position, candidate)) {
        continue;
      }

      valid.push(candidate);
    }
  }

  return valid;
}

export function shapeConstructInSession(
  session: GameSessionState,
  constructCatalog: ConstructCatalog,
  templateId: string,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog,
  targetTile?: Position,
  factionCatalog?: FactionCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly unitId: string;
  readonly combatEvent: CombatVisualEvent;
}> {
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

  let spawnTile: Position | null;
  if (targetTile !== undefined) {
    const validTiles = getValidSummonTiles(session);
    const isValid = validTiles.some((tile) => positionsEqual(tile, targetTile));
    if (!isValid) {
      return fail(
        "INVALID_SPAWN_TILE",
        "Selected tile is blocked, occupied, or out of summon range."
      );
    }
    spawnTile = { x: targetTile.x, y: targetTile.y };
  } else {
    spawnTile = findNearestOpenTile(session, player.position);
    if (!spawnTile) {
      return fail("NO_SPAWN_TILE", "No free tile adjacent to the Artificer");
    }
  }

  const template = constructCatalog[templateId];
  if (!template) {
    return fail("UNKNOWN_TEMPLATE", `Unknown construct template id: "${templateId}"`);
  }
  const unlock = evaluateConstructUnlock(template, {
    level: session.level,
    factions: session.factions,
    factionCatalog,
  });
  if (!unlock.unlocked) {
    return fail(
      "CONSTRUCT_LOCKED",
      unlock.reason ?? `${template.name} is currently locked.`
    );
  }

  const boundResult = bindConstruct(
    session.combat.bindingState,
    constructCatalog,
    templateId
  );
  if (!boundResult.ok) {
    return boundResult;
  }

  const combatant = createCombatantFromConstruct({
    id: boundResult.construct.instanceId,
    boundConstruct: boundResult.construct,
    template,
    position: spawnTile,
    faction: "player",
  });

  const shapedFlag = setWorldFlag(
    session.factions,
    "first_construct_shaped",
    true
  );

  const nextSession = recomputeFogOfWar({
    ...session,
    factions: shapedFlag.ok ? shapedFlag.state : session.factions,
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

  let finalSession = checkAutoCombatTrigger(nextSession);
  if (questCatalog) {
    finalSession = evaluateQuests(finalSession, questCatalog, itemCatalog).session;
  }

  const combatEvent: CombatVisualEvent = {
    kind: "summon",
    actorId: player.id,
    actorName: player.name,
    actorFaction: player.faction,
    actorIsPlayer: player.isPlayer,
    actorPosition: { x: player.position.x, y: player.position.y },
    targetPosition: { x: spawnTile.x, y: spawnTile.y },
    skillKey: "shape_construct",
    vfx: "summon",
    aoeRadius: 0,
    targets: [],
    summonedActor: {
      unitId: combatant.id,
      name: combatant.name,
      templateId: template.id,
      position: { x: spawnTile.x, y: spawnTile.y },
    },
  };

  return {
    ok: true,
    unitId: combatant.id,
    session: finalSession,
    combatEvent,
  };
}

export function unbindConstructInSession(
  session: GameSessionState,
  instanceId: string
): SessionResult {
  const res = dismissConstruct(session, instanceId);
  if (!res.ok) {
    return res;
  }
  return { ok: true, session: res.session };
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
  const strideAvailable = Math.max(0, unit.strideRemaining ?? 0);
  const maxSteps = unit.currentAp + strideAvailable;
  if (maxSteps <= 0 || unit.isSnared) {
    return [];
  }

  const blocked = new Set(
    getBlockedPositions(session, unit.id).map((pos) => `${pos.x},${pos.y}`)
  );
  const visited = new Set<string>([`${unit.position.x},${unit.position.y}`]);
  const reachable: ReachableTile[] = [];
  const queue: { readonly x: number; readonly y: number; readonly steps: number }[] = [
    { x: unit.position.x, y: unit.position.y, steps: 0 },
  ];
  const dirs: readonly Position[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (current.steps >= maxSteps) {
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
      const nextSteps = current.steps + 1;
      const apCost = Math.max(0, nextSteps - strideAvailable);
      reachable.push({ x: nx, y: ny, apCost });
      queue.push({ x: nx, y: ny, steps: nextSteps });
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

  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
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
        hasLineOfSight(effectiveGrid, unit.position, target.position)
      );
    })
    .map((target) => target.id);
}

export function getUnitSkills(
  session: GameSessionState,
  unitId: string,
  skillCatalog: SkillCatalog
): readonly SkillDefinition[] {
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit || unit.hp <= 0) {
    return [];
  }
  if (unit.isPlayer) {
    const equipped =
      session.equippedSkillIds && session.equippedSkillIds.length > 0
        ? session.equippedSkillIds
        : DEFAULT_EQUIPPED_SKILL_IDS;
    return getSortedPlayerSkills(skillCatalog, equipped).map((skill) =>
      skill.id === "melee_strike"
        ? {
            ...skill,
            damage: unit.attack.damage,
            apCost: unit.attack.apCost ?? skill.apCost,
            armorPenetration:
              unit.attack.armorPenetration ?? skill.armorPenetration,
          }
        : skill
    );
  }
  return [getConstructPrimarySkill(unit)];
}

export function canUseSkill(
  session: GameSessionState,
  unitId: string,
  skillId: string,
  skillCatalog: SkillCatalog
): CanUseSkillResult {
  const unit = session.combat.units.find((item) => item.id === unitId);
  if (!unit) {
    return {
      ok: false,
      cooldownRemaining: 0,
      errorCode: "UNIT_NOT_FOUND",
      reason: `Unit "${unitId}" not found`,
    };
  }
  if (unit.hp <= 0) {
    return {
      ok: false,
      cooldownRemaining: 0,
      errorCode: "UNIT_DEAD",
      reason: `${unit.name} is defeated`,
    };
  }

  const skills = getUnitSkills(session, unitId, skillCatalog);
  const skill = skills.find((item) => item.id === skillId);
  if (!skill) {
    return {
      ok: false,
      cooldownRemaining: 0,
      errorCode: "UNKNOWN_SKILL",
      reason: `Skill "${skillId}" is not available to ${unit.name}`,
    };
  }

  const cooldownRemaining = session.cooldownsByUnitId[unitId]?.[skillId] ?? 0;
  const outcome = getCombatOutcome(session.combat);
  if (outcome === "defeat") {
    return {
      ok: false,
      skill,
      cooldownRemaining,
      errorCode: "COMBAT_ENDED",
      reason: "Combat has ended",
    };
  }

  if (session.mode === "combat") {
    if (outcome !== "ongoing") {
      return {
        ok: false,
        skill,
        cooldownRemaining,
        errorCode: "COMBAT_ENDED",
        reason: "Combat has ended",
      };
    }
    if (unit.faction !== session.combat.activeSide) {
      return {
        ok: false,
        skill,
        cooldownRemaining,
        errorCode: "NOT_UNITS_TURN",
        reason: "Not your turn",
      };
    }
  }

  if (cooldownRemaining > 0) {
    return {
      ok: false,
      skill,
      cooldownRemaining,
      errorCode: "ON_COOLDOWN",
      reason: `Cooldown: ${cooldownRemaining} turn${cooldownRemaining === 1 ? "" : "s"} left`,
    };
  }

  const apAvailable =
    session.mode === "combat" ? unit.currentAp : unit.maxAp;
  if (apAvailable < skill.apCost) {
    return {
      ok: false,
      skill,
      cooldownRemaining,
      errorCode: "INSUFFICIENT_AP",
      reason: `Need ${skill.apCost} AP (${apAvailable} left)`,
    };
  }

  if (unit.faction === "player" && skill.sbCost > 0) {
    const sbAvailable = session.combat.bindingState.currentSoulBreath;
    if (sbAvailable < skill.sbCost) {
      return {
        ok: false,
        skill,
        cooldownRemaining,
        errorCode: "INSUFFICIENT_SOUL_BREATH",
        reason: `Need ${skill.sbCost} Breath (${sbAvailable} avail)`,
      };
    }
  }

  return {
    ok: true,
    skill,
    cooldownRemaining: 0,
  };
}

function findLungeLandingTile(
  session: GameSessionState,
  caster: Combatant,
  targetPos: Position,
  effectiveGrid: GridMap
): Position | null {
  if (manhattanDistance(caster.position, targetPos) <= 1) {
    return { x: caster.position.x, y: caster.position.y };
  }
  const blocked = new Set(
    getBlockedPositions(session, caster.id).map((pos) => `${pos.x},${pos.y}`)
  );
  const dirs: readonly Position[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];
  let best: Position | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const dir of dirs) {
    const candidate = { x: targetPos.x + dir.x, y: targetPos.y + dir.y };
    if (!isInBounds(effectiveGrid, candidate) || !isWalkable(effectiveGrid, candidate)) {
      continue;
    }
    if (blocked.has(`${candidate.x},${candidate.y}`)) {
      continue;
    }
    const dist = manhattanDistance(caster.position, candidate);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

export function getValidSkillTargets(
  session: GameSessionState,
  unitId: string,
  skillId: string,
  skillCatalog: SkillCatalog
): ValidSkillTargets {
  const check = canUseSkill(session, unitId, skillId, skillCatalog);
  if (!check.ok || !check.skill) {
    return { unitIds: [], tiles: [] };
  }

  const unit = session.combat.units.find((item) => item.id === unitId)!;
  const skill = check.skill;
  const grid = buildEffectiveGrid(session.combat.grid, session.doors);

  if (skill.targetType === "enemy") {
    const targets = session.combat.units.filter((target) => {
      if (target.hp <= 0 || target.faction === unit.faction) {
        return false;
      }
      if (manhattanDistance(unit.position, target.position) > skill.range) {
        return false;
      }
      if (
        skill.requiresLoS &&
        !hasLineOfSight(grid, unit.position, target.position)
      ) {
        return false;
      }
      if (skill.dashToTarget) {
        if (unit.isSnared && manhattanDistance(unit.position, target.position) > 1) {
          return false;
        }
        return findLungeLandingTile(session, unit, target.position, grid) !== null;
      }
      return true;
    });
    return {
      unitIds: targets.map((t) => t.id),
      tiles: targets.map((t) => ({ x: t.position.x, y: t.position.y })),
    };
  }

  if (skill.targetType === "ally") {
    const targets = session.combat.units.filter((target) => {
      if (target.hp <= 0 || target.faction !== unit.faction) {
        return false;
      }
      if (manhattanDistance(unit.position, target.position) > skill.range) {
        return false;
      }
      return (
        !skill.requiresLoS ||
        hasLineOfSight(grid, unit.position, target.position)
      );
    });
    return {
      unitIds: targets.map((t) => t.id),
      tiles: targets.map((t) => ({ x: t.position.x, y: t.position.y })),
    };
  }

  const tiles: Position[] = [];
  const minX = Math.max(0, unit.position.x - skill.range);
  const maxX = Math.min(grid.width - 1, unit.position.x + skill.range);
  const minY = Math.max(0, unit.position.y - skill.range);
  const maxY = Math.min(grid.height - 1, unit.position.y + skill.range);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const pos = { x, y };
      if (!isWalkable(grid, pos)) {
        continue;
      }
      if (manhattanDistance(unit.position, pos) > skill.range) {
        continue;
      }
      if (skill.requiresLoS && !hasLineOfSight(grid, unit.position, pos)) {
        continue;
      }
      tiles.push(pos);
    }
  }

  const validTileKeys = new Set(tiles.map((t) => `${t.x},${t.y}`));
  const unitIds = session.combat.units
    .filter(
      (target) =>
        target.hp > 0 &&
        target.faction !== unit.faction &&
        validTileKeys.has(`${target.position.x},${target.position.y}`)
    )
    .map((target) => target.id);

  return { unitIds, tiles };
}


export function useSkill(
  session: GameSessionState,
  casterId: string,
  skillId: string,
  target: SkillTarget,
  skillCatalog: SkillCatalog,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly skill: SkillDefinition;
  readonly effect: SkillEffectSummary;
  readonly combatEvent: CombatVisualEvent;
  readonly constructLevelUps?: readonly ConstructLevelUpEvent[];
}> {
  const initialCheck = canUseSkill(session, casterId, skillId, skillCatalog);
  if (!initialCheck.ok || !initialCheck.skill) {
    return fail(
      initialCheck.errorCode ?? "CANNOT_USE_SKILL",
      initialCheck.reason ?? "Cannot use skill"
    );
  }

  const skill = initialCheck.skill;
  const workingSession: GameSessionState =
    skill.targetType !== "ally" && session.mode === "exploration"
      ? {
          ...session,
          mode: "combat",
          combat: refreshPlayerSideAp(session.combat),
        }
      : session;

  const caster = workingSession.combat.units.find((u) => u.id === casterId)!;
  const effectiveGrid = buildEffectiveGrid(
    workingSession.combat.grid,
    workingSession.doors
  );
  const setCooldown = (
    cooldowns: Readonly<Record<string, Readonly<Record<string, number>>>>
  ): Readonly<Record<string, Readonly<Record<string, number>>>> => {
    if (skill.cooldown <= 0) {
      return cooldowns;
    }
    return {
      ...cooldowns,
      [casterId]: {
        ...(cooldowns[casterId] ?? {}),
        [skill.id]: skill.cooldown,
      },
    };
  };

  if (skill.targetType === "ally") {
    const targetUnit =
      "unitId" in target
        ? workingSession.combat.units.find((u) => u.id === target.unitId)
        : workingSession.combat.units.find(
            (u) => u.hp > 0 && positionsEqual(u.position, target.position)
          );

    if (!targetUnit) {
      return fail("UNIT_NOT_FOUND", "Target ally not found");
    }
    if (targetUnit.hp <= 0) {
      return fail("TARGET_DEAD", `${targetUnit.name} is already defeated`);
    }
    if (targetUnit.faction !== caster.faction) {
      return fail("INVALID_TARGET", `${skill.name} can only target allies`);
    }
    const dist = manhattanDistance(caster.position, targetUnit.position);
    if (dist > skill.range) {
      return fail(
        "OUT_OF_RANGE",
        `${targetUnit.name} is at distance ${dist}, max range is ${skill.range}`
      );
    }
    if (
      skill.requiresLoS &&
      !hasLineOfSight(effectiveGrid, caster.position, targetUnit.position)
    ) {
      return fail(
        "NO_LINE_OF_SIGHT",
        `Line of sight to ${targetUnit.name} is blocked`
      );
    }

    let nextBinding = workingSession.combat.bindingState;
    if (caster.faction === "player" && skill.sbCost > 0) {
      const spent = spendSoulBreath(nextBinding, skill.sbCost);
      if (!spent.ok) {
        return spent;
      }
      nextBinding = spent.state;
    }

    const healAmount = Math.max(0, skill.healAmount ?? 0);
    const targetHpAfter =
      healAmount > 0
        ? Math.min(targetUnit.maxHp, targetUnit.hp + healAmount)
        : targetUnit.hp;
    const actualHealed = targetHpAfter - targetUnit.hp;
    const apCost = workingSession.mode === "combat" ? skill.apCost : 0;

    let nextBuffs = workingSession.buffsByUnitId;
    const buffAppliedToIds: string[] = [];
    if (skill.buff) {
      nextBuffs = applyBuffToUnit(nextBuffs, targetUnit.id, {
        id: skill.buff.id,
        name: skill.buff.name,
        damageReduction: skill.buff.damageReduction,
        remainingRounds: skill.buff.durationRounds,
      });
      buffAppliedToIds.push(targetUnit.id);
    }

    let nextDebuffs = workingSession.debuffsByUnitId;
    const cleansedNames: string[] = [];
    if (skill.cleanseStatuses && skill.cleanseStatuses.length > 0) {
      const existingDebuffs = nextDebuffs[targetUnit.id] ?? [];
      const kept: ActiveDebuff[] = [];
      for (const debuff of existingDebuffs) {
        if (
          debuff.statusKind &&
          skill.cleanseStatuses.includes(debuff.statusKind)
        ) {
          cleansedNames.push(debuff.name);
        } else {
          kept.push(debuff);
        }
      }
      if (cleansedNames.length > 0) {
        const updatedDebuffs: Record<string, readonly ActiveDebuff[]> = {
          ...nextDebuffs,
        };
        if (kept.length > 0) {
          updatedDebuffs[targetUnit.id] = kept;
        } else {
          delete updatedDebuffs[targetUnit.id];
        }
        nextDebuffs = updatedDebuffs;
      }
    }

    const baseNextUnits = workingSession.combat.units.map((unit) => {
      let updated = unit;
      if (unit.id === caster.id && apCost > 0) {
        updated = { ...updated, currentAp: updated.currentAp - apCost };
      }
      if (unit.id === targetUnit.id && healAmount > 0) {
        updated = { ...updated, hp: targetHpAfter };
      }
      return updated;
    });
    const nextUnits = syncUnitsWithStatuses(
      baseNextUnits,
      nextDebuffs,
      nextBuffs
    );
    if (targetUnit.boundInstanceId && healAmount > 0) {
      nextBinding = syncBoundConstructsHp(nextBinding, {
        [targetUnit.boundInstanceId]: targetHpAfter,
      });
    }

    let nextCombat: CombatState = {
      ...workingSession.combat,
      units: nextUnits,
      bindingState: nextBinding,
    };
    if (workingSession.mode === "exploration") {
      nextCombat = restoreBreathToEffectiveMax(nextCombat);
    }

    const nextFacing = !positionsEqual(caster.position, targetUnit.position)
      ? {
          ...workingSession.facingByUnitId,
          [caster.id]: computeFacing(caster.position, targetUnit.position),
        }
      : workingSession.facingByUnitId;

    const logEntries: string[] = [];
    if (healAmount > 0) {
      logEntries.push(
        actualHealed > 0
          ? `${caster.name} cast ${skill.name} on ${targetUnit.name} (+${actualHealed} HP).`
          : `${caster.name} cast ${skill.name} on ${targetUnit.name} (already at full HP).`
      );
    }
    if (skill.buff) {
      logEntries.push(
        `${caster.name} cast ${skill.name} on ${targetUnit.name} (${skill.buff.name}: -${skill.buff.damageReduction} incoming dmg for ${skill.buff.durationRounds} rounds).`
      );
    }
    if (cleansedNames.length > 0) {
      logEntries.push(
        `Cleansed ${cleansedNames.join(", ")} from ${targetUnit.name}.`
      );
    }

    const allyCombatEvent: CombatVisualEvent = {
      kind: skill.buff && healAmount === 0 ? "status" : "spell",
      actorId: caster.id,
      actorName: caster.name,
      actorFaction: caster.faction,
      actorIsPlayer: caster.isPlayer,
      actorPosition: { x: caster.position.x, y: caster.position.y },
      targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
      skillKey: skill.id,
      vfx: skill.vfx,
      aoeRadius: skill.aoeRadius,
      targets: [
        {
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
          targetFaction: targetUnit.faction,
          hit: true,
          critical: false,
          damage: 0,
          heal: actualHealed,
          hpBefore: targetUnit.hp,
          hpAfter: targetHpAfter,
          killed: false,
          appliedStatuses: skill.buff ? [skill.buff.name] : [],
        },
      ],
    };

    return {
      ok: true,
      skill,
      effect: {
        vfx: skill.vfx,
        casterPosition: { x: caster.position.x, y: caster.position.y },
        targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
        hits: [],
        heal:
          healAmount > 0
            ? {
                targetId: targetUnit.id,
                amount: actualHealed,
                targetHpAfter,
              }
            : null,
        debuffAppliedToIds: [],
        buffAppliedToIds,
        outcome: getCombatOutcome(nextCombat),
      },
      combatEvent: allyCombatEvent,
      session: {
        ...workingSession,
        combat: nextCombat,
        facingByUnitId: nextFacing,
        cooldownsByUnitId: setCooldown(workingSession.cooldownsByUnitId),
        debuffsByUnitId: nextDebuffs,
        buffsByUnitId: nextBuffs,
        log: appendLog(workingSession.log, ...logEntries),
      },
    };
  }

  if (skill.targetType === "enemy") {
    const targetUnit =
      "unitId" in target
        ? workingSession.combat.units.find((u) => u.id === target.unitId)
        : workingSession.combat.units.find(
            (u) => u.hp > 0 && positionsEqual(u.position, target.position)
          );

    if (!targetUnit) {
      return fail("UNIT_NOT_FOUND", "Target enemy not found");
    }

    let combatForAttack: CombatState = {
      ...workingSession.combat,
      grid: effectiveGrid,
    };
    let attackRange = skill.range;
    let dashedTo: Position | null = null;

    if (skill.dashToTarget) {
      const dist = manhattanDistance(caster.position, targetUnit.position);
      if (dist > skill.range) {
        return fail(
          "OUT_OF_RANGE",
          `Target "${targetUnit.id}" is at distance ${dist}, max range is ${skill.range}`
        );
      }
      if (
        skill.requiresLoS &&
        !hasLineOfSight(effectiveGrid, caster.position, targetUnit.position)
      ) {
        return fail(
          "NO_LINE_OF_SIGHT",
          `Line of sight from "${casterId}" to "${targetUnit.id}" is blocked by a wall`
        );
      }
      if (dist > 1) {
        if (caster.isSnared) {
          return fail(
            "UNIT_SNARED",
            `${caster.name} is Snared and cannot lunge`
          );
        }
        const landing = findLungeLandingTile(
          workingSession,
          caster,
          targetUnit.position,
          effectiveGrid
        );
        if (!landing) {
          return fail(
            "PATH_BLOCKED",
            `No open space adjacent to ${targetUnit.name} to land ${skill.name}`
          );
        }
        dashedTo = landing;
        combatForAttack = {
          ...combatForAttack,
          units: combatForAttack.units.map((u) =>
            u.id === casterId
              ? { ...u, position: { x: landing.x, y: landing.y } }
              : u
          ),
        };
      }
      attackRange = 1;
    }

    const res = attackUnit(
      combatForAttack,
      casterId,
      targetUnit.id,
      {
        type: skill.damageType ?? "physical",
        damage: skill.damage!,
        range: attackRange,
        apCost: skill.apCost,
        armorPenetration: skill.armorPenetration,
        ignoresWalls: !skill.requiresLoS,
      }
    );
    if (!res.ok) {
      return res;
    }

    let nextBinding = res.state.bindingState;
    if (caster.faction === "player" && skill.sbCost > 0) {
      const spent = spendSoulBreath(nextBinding, skill.sbCost);
      if (!spent.ok) {
        return spent;
      }
      nextBinding = spent.state;
    }

    let nextDebuffs = workingSession.debuffsByUnitId;
    let nextRngState = res.state.rngState;
    const debuffAppliedToIds: string[] = [];
    if (res.result.hit && !res.result.killed && skill.debuff) {
      const debuffChance = skill.debuff.chance ?? 100;
      let shouldApply = true;
      if (debuffChance < 100) {
        const roll = nextInt(nextRngState, 0, 99);
        nextRngState = roll.state;
        shouldApply = roll.value < debuffChance;
      }
      if (shouldApply) {
        nextDebuffs = applyDebuffToUnit(nextDebuffs, targetUnit.id, {
          id: skill.debuff.id,
          name: skill.debuff.name,
          bonusDamageTaken: skill.debuff.bonusDamageTaken,
          remainingRounds: skill.debuff.durationRounds,
          statusKind: skill.debuff.statusKind,
          damagePerTurn: skill.debuff.damagePerTurn,
          armorReduction: skill.debuff.armorReduction,
        });
        debuffAppliedToIds.push(targetUnit.id);
      }
    }

    const nextUnits = syncUnitsWithStatuses(
      res.state.units,
      nextDebuffs,
      workingSession.buffsByUnitId
    );
    const nextCombat: CombatState = {
      ...res.state,
      grid: workingSession.combat.grid,
      units: nextUnits,
      bindingState: nextBinding,
      rngState: nextRngState,
    };

    const entries: string[] = [];
    if (!res.result.hit) {
      entries.push(`${caster.name}'s ${skill.name} missed ${targetUnit.name}.`);
    } else {
      const hitTag = res.result.critical
        ? " (CRIT!)"
        : res.result.glancing
          ? " (Glancing)"
          : "";
      entries.push(
        `${caster.name}'s ${skill.name} hit ${targetUnit.name} for ${res.result.finalDamage} dmg${hitTag}.`
      );
      if (debuffAppliedToIds.length > 0 && skill.debuff) {
        entries.push(`${targetUnit.name} is ${skill.debuff.name}!`);
      }
      if (res.result.killed) {
        entries.push(`${targetUnit.name} fell!`);
      }
    }

    let zoneCleared = workingSession.zoneCleared;
    let zoneClearReason = workingSession.zoneClearReason;
    if (res.outcome === "victory" && !zoneCleared) {
      zoneCleared = true;
      zoneClearReason = "guards_defeated";
      entries.push(formatGuardsDefeatedLog(workingSession.zoneName));
    } else if (res.outcome === "defeat") {
      entries.push(
        formatPlayerDefeatedLog(
          workingSession.playerClassName,
          workingSession.zoneName
        )
      );
    }

    const strikeOrigin = dashedTo ?? caster.position;
    const nextFacing = !positionsEqual(strikeOrigin, targetUnit.position)
      ? {
          ...workingSession.facingByUnitId,
          [caster.id]: computeFacing(strikeOrigin, targetUnit.position),
        }
      : workingSession.facingByUnitId;

    const rewarded = applyKillAndClearRewards(
      {
        ...workingSession,
        combat: nextCombat,
        facingByUnitId: nextFacing,
        cooldownsByUnitId: setCooldown(workingSession.cooldownsByUnitId),
        debuffsByUnitId: nextDebuffs,
        zoneCleared,
        zoneClearReason,
      },
      res.result.killed ? [targetUnit] : [],
      res.outcome,
      itemCatalog,
      questCatalog
    );

    const enemyActionKind: CombatVisualActionKind =
      skill.vfx === "melee"
        ? "melee"
        : skill.id.startsWith("primary_") && skill.range > 1
          ? "ranged"
          : "spell";
    const enemyCombatEvent: CombatVisualEvent = {
      kind: enemyActionKind,
      actorId: caster.id,
      actorName: caster.name,
      actorFaction: caster.faction,
      actorIsPlayer: caster.isPlayer,
      actorPosition: { x: caster.position.x, y: caster.position.y },
      targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
      skillKey: skill.id,
      vfx: skill.vfx,
      aoeRadius: skill.aoeRadius,
      targets: [
        {
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
          targetFaction: targetUnit.faction,
          hit: res.result.hit,
          critical: res.result.critical,
          damage: res.result.finalDamage,
          heal: 0,
          hpBefore: targetUnit.hp,
          hpAfter: res.result.targetHpAfter,
          killed: res.result.killed,
          appliedStatuses:
            debuffAppliedToIds.includes(targetUnit.id) && skill.debuff
              ? [skill.debuff.name]
              : [],
        },
      ],
    };

    const finalSession = dashedTo
      ? recomputeFogOfWar({
          ...rewarded.session,
          log: appendLog(workingSession.log, ...entries, ...rewarded.logEntries),
        })
      : {
          ...rewarded.session,
          log: appendLog(workingSession.log, ...entries, ...rewarded.logEntries),
        };

    return {
      ok: true,
      skill,
      effect: {
        vfx: skill.vfx,
        casterPosition: dashedTo
          ? { x: dashedTo.x, y: dashedTo.y }
          : { x: caster.position.x, y: caster.position.y },
        targetPosition: { x: targetUnit.position.x, y: targetUnit.position.y },
        hits: [res.result],
        heal: null,
        debuffAppliedToIds,
        buffAppliedToIds: [],
        outcome: res.outcome,
      },
      combatEvent: enemyCombatEvent,
      constructLevelUps: rewarded.constructLevelUps,
      session: finalSession,
    };
  }

  // tile_aoe
  let center: Position;
  if ("position" in target) {
    center = { x: target.position.x, y: target.position.y };
  } else {
    const unitTarget = workingSession.combat.units.find(
      (u) => u.id === target.unitId
    );
    if (!unitTarget) {
      return fail("UNIT_NOT_FOUND", "Target unit not found");
    }
    center = { x: unitTarget.position.x, y: unitTarget.position.y };
  }

  const res = attackArea(
    { ...workingSession.combat, grid: effectiveGrid },
    casterId,
    center,
    skill.aoeRadius,
    {
      type: skill.damageType ?? "arcane",
      damage: skill.damage!,
      range: skill.range,
      apCost: skill.apCost,
      ignoresWalls: !skill.requiresLoS,
      hostileOnly: true,
    }
  );
  if (!res.ok) {
    return res;
  }

  let nextBinding = res.state.bindingState;
  if (caster.faction === "player" && skill.sbCost > 0) {
    const spent = spendSoulBreath(nextBinding, skill.sbCost);
    if (!spent.ok) {
      return spent;
    }
    nextBinding = spent.state;
  }

  let nextDebuffs = workingSession.debuffsByUnitId;
  const debuffAppliedToIds: string[] = [];
  const entries: string[] = [];

  if (res.results.length === 0) {
    entries.push(`${caster.name} cast ${skill.name}, catching no hostiles.`);
  } else {
    for (const hit of res.results) {
      const targetName =
        workingSession.combat.units.find((u) => u.id === hit.targetId)?.name ??
        hit.targetId;
      if (!hit.hit) {
        entries.push(`${skill.name} missed ${targetName}.`);
        continue;
      }
      const critTag = hit.critical ? " (CRIT!)" : "";
      entries.push(
        `${caster.name}'s ${skill.name} struck ${targetName} for ${hit.finalDamage} dmg${critTag}.`
      );
      if (!hit.killed && skill.debuff) {
        nextDebuffs = applyDebuffToUnit(nextDebuffs, hit.targetId, {
          id: skill.debuff.id,
          name: skill.debuff.name,
          bonusDamageTaken: skill.debuff.bonusDamageTaken,
          remainingRounds: skill.debuff.durationRounds,
          statusKind: skill.debuff.statusKind,
          damagePerTurn: skill.debuff.damagePerTurn,
          armorReduction: skill.debuff.armorReduction,
        });
        debuffAppliedToIds.push(hit.targetId);
        entries.push(`${targetName} is ${skill.debuff.name}!`);
      }
      if (hit.killed) {
        entries.push(`${targetName} fell!`);
      }
    }
  }

  let zoneCleared = workingSession.zoneCleared;
  let zoneClearReason = workingSession.zoneClearReason;
  if (res.outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    entries.push(formatGuardsDefeatedLog(workingSession.zoneName));
  } else if (res.outcome === "defeat") {
    entries.push(
      formatPlayerDefeatedLog(
        workingSession.playerClassName,
        workingSession.zoneName
      )
    );
  }

  const nextUnits = syncUnitsWithStatuses(
    res.state.units,
    nextDebuffs,
    workingSession.buffsByUnitId
  );
  const nextCombat: CombatState = {
    ...res.state,
    grid: workingSession.combat.grid,
    units: nextUnits,
    bindingState: nextBinding,
  };
  const nextFacing = !positionsEqual(caster.position, center)
    ? {
        ...workingSession.facingByUnitId,
        [caster.id]: computeFacing(caster.position, center),
      }
    : workingSession.facingByUnitId;

  const killedUnits = res.results
    .filter((hit) => hit.killed)
    .map((hit) => workingSession.combat.units.find((u) => u.id === hit.targetId))
    .filter((u): u is Combatant => u !== undefined);

  const rewarded = applyKillAndClearRewards(
    {
      ...workingSession,
      combat: nextCombat,
      facingByUnitId: nextFacing,
      cooldownsByUnitId: setCooldown(workingSession.cooldownsByUnitId),
      debuffsByUnitId: nextDebuffs,
      zoneCleared,
      zoneClearReason,
    },
    killedUnits,
    res.outcome,
    itemCatalog,
    questCatalog
  );

  const aoeTargets: CombatVisualTarget[] = res.results.map((hit) => {
    const unitBefore = workingSession.combat.units.find(
      (u) => u.id === hit.targetId
    );
    return {
      targetId: hit.targetId,
      targetName: unitBefore?.name ?? hit.targetId,
      targetPosition: unitBefore
        ? { x: unitBefore.position.x, y: unitBefore.position.y }
        : center,
      targetFaction: unitBefore?.faction ?? "enemy",
      hit: hit.hit,
      critical: hit.critical,
      damage: hit.finalDamage,
      heal: 0,
      hpBefore: unitBefore?.hp ?? 0,
      hpAfter: hit.targetHpAfter,
      killed: hit.killed,
      appliedStatuses:
        debuffAppliedToIds.includes(hit.targetId) && skill.debuff
          ? [skill.debuff.name]
          : [],
    };
  });

  const aoeCombatEvent: CombatVisualEvent = {
    kind: "spell",
    actorId: caster.id,
    actorName: caster.name,
    actorFaction: caster.faction,
    actorIsPlayer: caster.isPlayer,
    actorPosition: { x: caster.position.x, y: caster.position.y },
    targetPosition: center,
    skillKey: skill.id,
    vfx: skill.vfx,
    aoeRadius: skill.aoeRadius,
    targets: aoeTargets,
  };

  return {
    ok: true,
    skill,
    effect: {
      vfx: skill.vfx,
      casterPosition: { x: caster.position.x, y: caster.position.y },
      targetPosition: center,
      hits: res.results,
      heal: null,
      debuffAppliedToIds,
      buffAppliedToIds: [],
      outcome: res.outcome,
    },
    combatEvent: aoeCombatEvent,
    constructLevelUps: rewarded.constructLevelUps,
    session: {
      ...rewarded.session,
      log: appendLog(workingSession.log, ...entries, ...rewarded.logEntries),
    },
  };
}

export function moveUnitInSession(
  session: GameSessionState,
  unitId: string,
  destination: Position
): SessionResult<{
  readonly session: GameSessionState;
  readonly detectedTraps: readonly ZoneTrap[];
  readonly trapEvent: CombatVisualEvent | null;
}> {
  if (!isInBounds(session.combat.grid, destination)) {
    return fail("OUT_OF_BOUNDS", "Destination is out of bounds");
  }

  const closedDoorBlocking = getClosedDoorPositions(session.doors).some((pos) =>
    positionsEqual(pos, destination)
  );
  if (closedDoorBlocking) {
    return fail("TILE_BLOCKED", "A closed door is blocking that tile");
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
      ...getClosedDoorPositions(session.doors),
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

  // Halt on the first armed trap encountered along the movement path
  let trapStepIndex = -1;
  for (let i = 0; i < moveResult.path.length; i++) {
    const stepTile = moveResult.path[i];
    if (
      session.traps.some(
        (trap) => trap.armed && trap.x === stepTile.x && trap.y === stepTile.y
      )
    ) {
      trapStepIndex = i;
      break;
    }
  }

  let effectiveState = moveResult.state;
  let effectiveDestination = destination;
  let effectiveApSpent = moveResult.apSpent;
  if (trapStepIndex !== -1 && trapStepIndex < moveResult.path.length - 1) {
    effectiveDestination = moveResult.path[trapStepIndex];
    const actualSteps = trapStepIndex + 1;
    const prevStride = Math.max(0, prevUnit?.strideRemaining ?? 0);
    const prevAp = prevUnit?.currentAp ?? 0;
    const freeStepsTaken = Math.min(actualSteps, prevStride);
    effectiveApSpent = actualSteps - freeStepsTaken;
    const restoredStride = Math.max(0, prevStride - freeStepsTaken);
    effectiveState = {
      ...moveResult.state,
      units: moveResult.state.units.map((u) =>
        u.id === unitId
          ? {
              ...u,
              position: {
                x: effectiveDestination.x,
                y: effectiveDestination.y,
              },
              currentAp: Math.max(0, Math.min(u.maxAp, prevAp - effectiveApSpent)),
              ...(u.combatStride !== undefined || u.strideRemaining !== undefined
                ? { strideRemaining: restoredStride }
                : {}),
            }
          : u
      ),
    };
  }

  const unit = effectiveState.units.find((item) => item.id === unitId)!;
  const reachedExit =
    unit.isPlayer === true && positionsEqual(unit.position, session.exitTile);
  const zoneCleared = session.zoneCleared || reachedExit;
  const zoneClearReason =
    session.zoneClearReason ?? (reachedExit ? "exit_reached" : null);

  const entries: string[] = [];
  if (effectiveApSpent > 0) {
    entries.push(
      `${unit.name} moved ${effectiveApSpent} tile${effectiveApSpent === 1 ? "" : "s"}.`
    );
  }
  if (reachedExit && !session.zoneCleared) {
    entries.push(formatExitReachedLog(session.zoneName));
  }

  const nextFacing =
    prevUnit && !positionsEqual(prevUnit.position, effectiveDestination)
      ? {
          ...session.facingByUnitId,
          [unitId]: computeFacing(prevUnit.position, effectiveDestination),
        }
      : session.facingByUnitId;

  let nextSession: GameSessionState = {
    ...session,
    combat: {
      ...effectiveState,
      grid: session.combat.grid,
    },
    facingByUnitId: nextFacing,
    zoneCleared,
    zoneClearReason,
    log: appendLog(session.log, ...entries),
  };

  let trapEvent: CombatVisualEvent | null = null;
  if (trapStepIndex !== -1) {
    const trapRes = triggerTrapOnTile(nextSession, unitId, effectiveDestination);
    nextSession = trapRes.session;
    trapEvent = trapRes.combatEvent;
  }

  nextSession = recomputeFogOfWar(nextSession);
  const trapDetect = detectNearbyTraps(nextSession);
  nextSession = trapDetect.session;

  return {
    ok: true,
    session: nextSession,
    detectedTraps: trapDetect.detectedTraps,
    trapEvent,
  };
}

export function attackUnitInSession(
  session: GameSessionState,
  attackerId: string,
  targetId: string,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly combatEvent?: CombatVisualEvent;
  readonly constructLevelUps?: readonly ConstructLevelUpEvent[];
}> {
  const attacker = session.combat.units.find((u) => u.id === attackerId);
  const target = session.combat.units.find((u) => u.id === targetId);
  const combatSession =
    session.mode === "exploration"
      ? { ...session, mode: "combat" as const, combat: refreshPlayerSideAp(session.combat) }
      : session;

  const effectiveGrid = buildEffectiveGrid(
    combatSession.combat.grid,
    combatSession.doors
  );
  const res = attackUnit(
    { ...combatSession.combat, grid: effectiveGrid },
    attackerId,
    targetId
  );
  if (!res.ok) {
    return res;
  }

  let nextDebuffs = combatSession.debuffsByUnitId;
  let nextRngState = res.state.rngState;
  const appliedStatuses: string[] = [];

  if (res.result.hit && !res.result.killed && target && attacker?.attack.statusEffect) {
    const spec = attacker.attack.statusEffect;
    let shouldApply = true;
    if (spec.chance < 100) {
      const roll = nextInt(nextRngState, 0, 99);
      nextRngState = roll.state;
      shouldApply = roll.value < spec.chance;
    }
    if (shouldApply) {
      const statusDebuff = createTacticalStatusDebuff(spec);
      nextDebuffs = applyDebuffToUnit(nextDebuffs, target.id, statusDebuff);
      appliedStatuses.push(statusDebuff.name);
    }
  }

  const syncedUnits = syncUnitsWithStatuses(
    res.state.units,
    nextDebuffs,
    combatSession.buffsByUnitId
  );

  const restoredCombatState: CombatState = {
    ...res.state,
    grid: combatSession.combat.grid,
    units: syncedUnits,
    rngState: nextRngState,
  };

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
    for (const statusName of appliedStatuses) {
      entries.push(`${tName} is ${statusName}!`);
    }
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
    entries.push(formatGuardsDefeatedLog(combatSession.zoneName));
  } else if (res.outcome === "defeat") {
    entries.push(
      formatPlayerDefeatedLog(
        combatSession.playerClassName,
        combatSession.zoneName
      )
    );
  }

  const nextFacing =
    attacker && target
      ? {
          ...combatSession.facingByUnitId,
          [attackerId]: computeFacing(attacker.position, target.position),
        }
      : combatSession.facingByUnitId;

  const rewarded = applyKillAndClearRewards(
    {
      ...combatSession,
      combat: restoredCombatState,
      debuffsByUnitId: nextDebuffs,
      facingByUnitId: nextFacing,
      zoneCleared,
      zoneClearReason,
    },
    res.result.killed && target ? [target] : [],
    res.outcome,
    itemCatalog,
    questCatalog
  );

  let combatEvent: CombatVisualEvent | undefined;
  if (attacker && target) {
    const attackType = attacker.attack.type.toLowerCase();
    const kind: CombatVisualActionKind =
      attackType === "ranged" || attacker.attack.range > 1
        ? "ranged"
        : attackType === "arcane" ||
            attackType === "fire" ||
            attackType === "magic" ||
            attackType === "spell"
          ? "spell"
          : "melee";
    const vfx: CombatVisualVfxKey =
      kind === "ranged"
        ? "ember_bolt"
        : kind === "spell"
          ? "arcane_pulse"
          : "melee";
    combatEvent = {
      kind,
      actorId: attacker.id,
      actorName: attacker.name,
      actorFaction: attacker.faction,
      actorIsPlayer: attacker.isPlayer,
      actorPosition: { x: attacker.position.x, y: attacker.position.y },
      targetPosition: { x: target.position.x, y: target.position.y },
      skillKey: `attack_${attackType}`,
      vfx,
      aoeRadius: 0,
      targets: [
        {
          targetId: target.id,
          targetName: target.name,
          targetPosition: { x: target.position.x, y: target.position.y },
          targetFaction: target.faction,
          hit: res.result.hit,
          critical: res.result.critical,
          damage: res.result.finalDamage,
          heal: 0,
          hpBefore: target.hp,
          hpAfter: res.result.targetHpAfter,
          killed: res.result.killed,
          appliedStatuses,
        },
      ],
    };
  }

  return {
    ok: true,
    session: {
      ...rewarded.session,
      log: appendLog(combatSession.log, ...entries, ...rewarded.logEntries),
    },
    combatEvent,
    constructLevelUps: rewarded.constructLevelUps,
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
  factionCatalog: FactionCatalog,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog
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

  let nextSession: GameSessionState = {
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
  };

  if (questCatalog) {
    nextSession = evaluateQuests(
      nextSession,
      questCatalog,
      itemCatalog,
      undefined,
      factionCatalog
    ).session;
  }

  return {
    ok: true,
    session: nextSession,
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
  const paused = pauseNpcRoutineForDialogue(session, npc.id);
  return {
    ok: true,
    session: {
      ...paused,
      activeDialogue: {
        dialogueId: tree.id,
        npcId: npc.id,
        nodeId: tree.startNodeId,
      },
    },
  };
}

export function getSessionDialogueSkills(
  session: GameSessionState
): Readonly<Record<string, number>> {
  return {
    ...session.skills,
    mechanics: getPlayerMechanics(session),
    leadership: getPlayerLeadership(session),
  };
}

export function chooseDialogueOptionInSession(
  session: GameSessionState,
  choiceId: string,
  dialogueCatalog: DialogueCatalog,
  factionCatalog: FactionCatalog,
  questCatalog?: QuestCatalog,
  itemCatalog?: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly shifts: readonly ReputationShift[];
  readonly goldDelta: number;
  readonly xpDelta: number;
  readonly orderDelta: number;
  readonly swornAllegiance: string | null;
  readonly leadershipSucceeded: boolean;
  readonly skillCheckResult: SkillCheckOutcome | null;
  readonly wasCorruptionHijacked: boolean;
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
  const prevFoundryPacified =
    session.factions.flags.foundry_guards_pacified === true;
  const prevHearthCalmed =
    session.factions.flags.hearth_rogues_calmed === true;

  const choiceRes = selectDialogueChoice(
    tree,
    session.activeDialogue.nodeId,
    choiceId,
    {
      factionState: session.factions,
      skills: getSessionDialogueSkills(session),
      rngState: session.combat.rngState,
      playerClassId: session.playerClassId,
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
  let nextMode: GameMode = session.mode;
  let nextZoneCleared = session.zoneCleared;
  let nextZoneClearReason = session.zoneClearReason;
  const entries: string[] = [];

  if (choiceRes.wasCorruptionHijacked) {
    entries.push(
      "Unstable ash surged through your lungs, warping your words into a volatile outburst!"
    );
  }

  if (choiceRes.skillCheckResult) {
    const sc = choiceRes.skillCheckResult;
    entries.push(
      `${sc.skill} check (${sc.chancePercent}% ${sc.likelihood.replace("_", " ")}): ${sc.outcome.toUpperCase()}!`
    );
  }

  const shiftSummary = formatReputationShiftLog(
    choiceRes.shifts,
    factionCatalog
  );
  if (shiftSummary) {
    entries.push(shiftSummary);
  }

  if (choiceRes.orderDelta !== 0) {
    const toward = choiceRes.orderDelta > 0 ? "Order" : "Rebel";
    const sign = choiceRes.orderDelta > 0 ? "+" : "";
    const label = getOrderAxisLabel(choiceRes.factionState.orderAxis);
    entries.push(
      `Alignment ${sign}${choiceRes.orderDelta} toward ${toward} (${label}).`
    );
  }

  if (choiceRes.swornAllegiance !== null) {
    const swornName =
      factionCatalog[choiceRes.swornAllegiance]?.name ??
      choiceRes.swornAllegiance;
    entries.push(
      `ALLEGIANCE SWORN: You are now bound to ${swornName}! Rival factions have turned Hostile.`
    );
  }

  if (choiceRes.goldDelta !== 0) {
    const sign = choiceRes.goldDelta >= 0 ? "+" : "";
    entries.push(`${sign}${choiceRes.goldDelta} Gold.`);
  }
  if (choiceRes.xpDelta > 0) {
    entries.push(`+${choiceRes.xpDelta} XP.`);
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

  if (
    !prevFoundryPacified &&
    choiceRes.factionState.flags.foundry_guards_pacified === true
  ) {
    const hadLivingEnemies = nextCombat.units.some(
      (unit) => unit.faction === "enemy" && unit.hp > 0
    );
    if (hadLivingEnemies) {
      nextCombat = {
        ...nextCombat,
        units: nextCombat.units.map((unit) =>
          unit.faction === "enemy" && unit.hp > 0 ? { ...unit, hp: 0 } : unit
        ),
      };
      nextMode = "exploration";
      nextZoneCleared = true;
      nextZoneClearReason = nextZoneClearReason ?? "guards_defeated";
      entries.push(
        `Leadership prevailed: the forged Crown stand-down order pacified the ${session.zoneName} patrol peacefully!`
      );
    }
  }

  if (
    !prevHearthCalmed &&
    choiceRes.factionState.flags.hearth_rogues_calmed === true
  ) {
    nextCombat = {
      ...nextCombat,
      units: nextCombat.units.map((unit) =>
        unit.faction === "enemy" &&
        unit.hp > 0 &&
        !unit.id.includes("varek") &&
        !unit.id.includes("malakor")
          ? { ...unit, armor: 0 }
          : unit
      ),
    };
    entries.push(
      "Leadership prevailed: the calmed Hearth constructs draw the gate sentries off balance (sentry armor stripped)!"
    );
  }

  const nextGold = Math.max(0, session.gold + choiceRes.goldDelta);
  const nextXp = session.xp + Math.max(0, choiceRes.xpDelta);
  const levelResult = applyLevelUp(session, nextXp, nextCombat);
  entries.push(...levelResult.logEntries);

  let nextSession: GameSessionState = {
    ...session,
    mode: nextMode,
    zoneCleared: nextZoneCleared,
    zoneClearReason: nextZoneClearReason,
    gold: nextGold,
    xp: nextXp,
    level: levelResult.level,
    unspentAttributePoints: levelResult.unspentAttributePoints,
    combat: levelResult.combat,
    factions: choiceRes.factionState,
    activeDialogue: {
      ...session.activeDialogue,
      nodeId: choiceRes.nextNodeId,
    },
    log: appendLog(session.log, ...entries),
  };

  if (questCatalog) {
    nextSession = evaluateQuests(
      nextSession,
      questCatalog,
      itemCatalog,
      undefined,
      factionCatalog
    ).session;
  }

  return {
    ok: true,
    shifts: choiceRes.shifts,
    goldDelta: choiceRes.goldDelta,
    xpDelta: choiceRes.xpDelta,
    orderDelta: choiceRes.orderDelta,
    swornAllegiance: choiceRes.swornAllegiance,
    leadershipSucceeded: choiceRes.leadershipSucceeded,
    skillCheckResult: choiceRes.skillCheckResult,
    wasCorruptionHijacked: choiceRes.wasCorruptionHijacked,
    session: nextSession,
  };
}

export function closeDialogueInSession(
  session: GameSessionState
): GameSessionState {
  const paused = session.activeDialogue
    ? pauseNpcRoutineForDialogue(session, session.activeDialogue.npcId)
    : session;
  return {
    ...paused,
    activeDialogue: null,
  };
}

function tryAttackClosestTarget(
  session: GameSessionState,
  enemyId: string
): {
  readonly session: GameSessionState;
  readonly combatEvent?: CombatVisualEvent;
} | null {
  const enemy = session.combat.units.find((u) => u.id === enemyId);
  if (!enemy || enemy.hp <= 0) {
    return null;
  }
  const apCost = enemy.attack.apCost ?? 5;
  if (enemy.currentAp < apCost) {
    return null;
  }

  const effectiveGrid = buildEffectiveGrid(session.combat.grid, session.doors);
  const targets = session.combat.units
    .filter((target) => target.faction === "player" && target.hp > 0)
    .filter(
      (target) =>
        manhattanDistance(enemy.position, target.position) <= enemy.attack.range
    )
    .filter(
      (target) =>
        Boolean(enemy.attack.ignoresWalls) ||
        hasLineOfSight(effectiveGrid, enemy.position, target.position)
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
  return hit.ok
    ? { session: hit.session, combatEvent: hit.combatEvent }
    : null;
}

function applyStartOfTurnStatusesForSide(
  session: GameSessionState,
  side: "player" | "enemy",
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): {
  readonly session: GameSessionState;
  readonly events: readonly CombatVisualEvent[];
  readonly constructLevelUps: readonly ConstructLevelUpEvent[];
} {
  let nextUnits = [...session.combat.units];
  let nextBinding = session.combat.bindingState;
  const events: CombatVisualEvent[] = [];
  const logEntries: string[] = [];
  const killedEnemies: Combatant[] = [];
  let constructLevelUps: readonly ConstructLevelUpEvent[] = [];

  for (let i = 0; i < nextUnits.length; i++) {
    const unit = nextUnits[i];
    if (unit.faction !== side || unit.hp <= 0) {
      continue;
    }
    const debuffs = session.debuffsByUnitId[unit.id] ?? [];
    if (debuffs.length === 0) {
      continue;
    }

    let acidDamage = 0;
    let stunned = false;
    for (const debuff of debuffs) {
      if (debuff.statusKind === "acid") {
        acidDamage += Math.max(0, debuff.damagePerTurn ?? 0);
      } else if (debuff.statusKind === "stun") {
        stunned = true;
      }
    }

    if (acidDamage > 0) {
      const hpBefore = unit.hp;
      const hpAfter = Math.max(0, hpBefore - acidDamage);
      const killed = hpAfter === 0;
      nextUnits[i] = { ...unit, hp: hpAfter };
      logEntries.push(`${unit.name} took ${acidDamage} Acid damage!`);

      if (killed) {
        if (unit.boundInstanceId !== undefined) {
          const killRes = killConstruct(nextBinding, unit.boundInstanceId);
          if (killRes.ok) {
            nextBinding = killRes.state;
          }
        }
        if (unit.faction === "enemy") {
          killedEnemies.push(unit);
        }
        if (unit.isPlayer) {
          logEntries.push(
            formatPlayerDefeatedLog(session.playerClassName, session.zoneName)
          );
        } else {
          logEntries.push(`${unit.name} fell!`);
        }
      }

      events.push({
        kind: "status",
        actorId: unit.id,
        actorName: "Acid",
        actorFaction: side === "player" ? "enemy" : "player",
        actorPosition: { x: unit.position.x, y: unit.position.y },
        targetPosition: { x: unit.position.x, y: unit.position.y },
        skillKey: "status_acid",
        vfx: "blight_dart",
        aoeRadius: 0,
        targets: [
          {
            targetId: unit.id,
            targetName: unit.name,
            targetPosition: { x: unit.position.x, y: unit.position.y },
            targetFaction: unit.faction,
            hit: true,
            critical: false,
            damage: acidDamage,
            heal: 0,
            hpBefore,
            hpAfter,
            killed,
            appliedStatuses: ["Acid"],
          },
        ],
      });
    }

    if (stunned && nextUnits[i].hp > 0) {
      nextUnits[i] = { ...nextUnits[i], currentAp: 0 };
      logEntries.push(`${unit.name} is Stunned and skips its turn!`);
      events.push({
        kind: "status",
        actorId: unit.id,
        actorName: "Stun",
        actorFaction: side === "player" ? "enemy" : "player",
        actorPosition: { x: unit.position.x, y: unit.position.y },
        targetPosition: { x: unit.position.x, y: unit.position.y },
        skillKey: "status_stun",
        vfx: "arcane_pulse",
        aoeRadius: 0,
        targets: [
          {
            targetId: unit.id,
            targetName: unit.name,
            targetPosition: { x: unit.position.x, y: unit.position.y },
            targetFaction: unit.faction,
            hit: true,
            critical: false,
            damage: 0,
            heal: 0,
            hpBefore: nextUnits[i].hp,
            hpAfter: nextUnits[i].hp,
            killed: false,
            appliedStatuses: ["Stunned"],
          },
        ],
      });
    }
  }

  if (logEntries.length === 0 && events.length === 0) {
    return { session, events, constructLevelUps };
  }

  const nextCombat: CombatState = {
    ...session.combat,
    units: nextUnits,
    bindingState: nextBinding,
  };
  const outcome = getCombatOutcome(nextCombat);
  let zoneCleared = session.zoneCleared;
  let zoneClearReason = session.zoneClearReason;
  if (outcome === "victory" && !zoneCleared) {
    zoneCleared = true;
    zoneClearReason = "guards_defeated";
    logEntries.push(formatGuardsDefeatedLog(session.zoneName));
  }

  let nextSession: GameSessionState = {
    ...session,
    combat: nextCombat,
    zoneCleared,
    zoneClearReason,
    log: appendLog(session.log, ...logEntries),
  };

  if (killedEnemies.length > 0 || outcome === "victory") {
    const rewarded = applyKillAndClearRewards(
      nextSession,
      killedEnemies,
      outcome,
      itemCatalog,
      questCatalog
    );
    constructLevelUps = rewarded.constructLevelUps;
    nextSession = {
      ...rewarded.session,
      log: appendLog(nextSession.log, ...rewarded.logEntries),
    };
  }

  return { session: nextSession, events, constructLevelUps };
}

export function runEnemyTurn(
  session: GameSessionState,
  itemCatalog?: ItemCatalog,
  questCatalog?: QuestCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly events: readonly CombatVisualEvent[];
  readonly constructLevelUps?: readonly ConstructLevelUpEvent[];
}> {
  if (getCombatOutcome(session.combat) !== "ongoing") {
    return fail("COMBAT_ENDED", "Combat has already ended");
  }
  if (session.mode !== "combat") {
    return fail("NOT_COMBAT_MODE", "Switch to Combat Mode before ending turn");
  }
  if (session.combat.activeSide !== "player") {
    return fail("NOT_PLAYERS_TURN", "Already on enemy turn");
  }

  // Player's turn just ended: clear any player-side Stun whose skipped turn is now over
  const debuffsAfterPlayerTurn = clearSideStunDebuffs(
    session.debuffsByUnitId,
    session.combat.units,
    "player"
  );
  const syncedBeforeEnemy = syncUnitsWithStatuses(
    session.combat.units,
    debuffsAfterPlayerTurn,
    session.buffsByUnitId
  );

  const startedEnemy = endTurn({
    ...session.combat,
    units: syncedBeforeEnemy,
  });
  if (!startedEnemy.ok) {
    return startedEnemy;
  }

  let current: GameSessionState = {
    ...session,
    combat: startedEnemy.state,
    debuffsByUnitId: debuffsAfterPlayerTurn,
    activeDialogue: null,
  };
  const events: CombatVisualEvent[] = [];
  const constructLevelUps: ConstructLevelUpEvent[] = [];

  // Process enemy start-of-turn statuses (Acid DoT + Stun turn-skip)
  const enemyTurnStatuses = applyStartOfTurnStatusesForSide(
    current,
    "enemy",
    itemCatalog,
    questCatalog
  );
  current = enemyTurnStatuses.session;
  events.push(...enemyTurnStatuses.events);
  constructLevelUps.push(...enemyTurnStatuses.constructLevelUps);

  // Track newly applied player-side debuffs during this enemy turn so they don't tick before player acts
  const freshlyAppliedPlayerDebuffKeys = new Set<string>();
  const playerDebuffSnapshotBeforeEnemy = new Map<string, Map<string, number>>();
  for (const unit of current.combat.units) {
    if (unit.faction !== "player") continue;
    const map = new Map<string, number>();
    for (const d of current.debuffsByUnitId[unit.id] ?? []) {
      map.set(d.id, d.remainingRounds);
    }
    playerDebuffSnapshotBeforeEnemy.set(unit.id, map);
  }

  const enemyIds = current.combat.units
    .filter((u) => u.faction === "enemy" && u.hp > 0)
    .map((u) => u.id);

  for (const enemyId of enemyIds) {
    if (getCombatOutcome(current.combat) !== "ongoing") {
      break;
    }

    const immediateAttack = tryAttackClosestTarget(current, enemyId);
    if (immediateAttack) {
      current = immediateAttack.session;
      if (immediateAttack.combatEvent) {
        events.push(immediateAttack.combatEvent);
      }
      continue;
    }

    const enemy = current.combat.units.find((u) => u.id === enemyId);
    if (!enemy || enemy.hp <= 0 || enemy.currentAp <= 0) {
      continue;
    }

    // Snared enemies cannot move tiles, though they can still attack targets already in range
    if (enemy.isSnared) {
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

    let movedSteps: readonly Position[] | undefined;
    if (bestPath && bestPath.length > 0) {
      const steps = Math.min(enemy.currentAp, bestPath.length);
      const stepDest = bestPath[steps - 1];
      const moved = moveUnitInSession(current, enemy.id, stepDest);
      if (moved.ok) {
        current = moved.session;
        movedSteps = bestPath.slice(0, steps);
      }
    }

    const postMoveAttack = tryAttackClosestTarget(current, enemyId);
    if (postMoveAttack) {
      current = postMoveAttack.session;
      if (postMoveAttack.combatEvent) {
        events.push(
          movedSteps
            ? { ...postMoveAttack.combatEvent, movedPath: movedSteps }
            : postMoveAttack.combatEvent
        );
      }
    }
  }

  for (const unit of current.combat.units) {
    if (unit.faction !== "player") continue;
    const prevMap = playerDebuffSnapshotBeforeEnemy.get(unit.id);
    for (const d of current.debuffsByUnitId[unit.id] ?? []) {
      const prevRem = prevMap?.get(d.id);
      if (prevRem === undefined || d.remainingRounds > prevRem) {
        freshlyAppliedPlayerDebuffKeys.add(`${unit.id}:${d.id}`);
      }
    }
  }

  if (getCombatOutcome(current.combat) === "ongoing") {
    const nextCooldowns = tickCooldowns(current.cooldownsByUnitId);
    const nextDebuffs = tickDebuffs(
      current.debuffsByUnitId,
      current.combat.units,
      freshlyAppliedPlayerDebuffKeys
    );
    const nextBuffs = tickBuffs(
      current.buffsByUnitId,
      current.combat.units
    );
    const syncedBeforePlayer = syncUnitsWithStatuses(
      current.combat.units,
      nextDebuffs,
      nextBuffs
    );

    const backToPlayer = endTurn({
      ...current.combat,
      units: syncedBeforePlayer,
    });
    if (backToPlayer.ok) {
      const regenRes = restoreSoulBreath(
        backToPlayer.state.bindingState,
        current.combatBreathRegen
      );
      const nextBinding = regenRes.ok
        ? regenRes.state
        : backToPlayer.state.bindingState;
      const breathNote =
        regenRes.ok && regenRes.restored > 0
          ? ` (+${regenRes.restored} Soul-Breath)`
          : "";
      current = {
        ...current,
        combat: {
          ...backToPlayer.state,
          bindingState: nextBinding,
        },
        cooldownsByUnitId: nextCooldowns,
        debuffsByUnitId: nextDebuffs,
        buffsByUnitId: nextBuffs,
        log: appendLog(
          current.log,
          `--- Round ${backToPlayer.state.round}: Your turn${breathNote} ---`
        ),
      };

      // Process player-side start-of-turn statuses (Acid DoT + Stun turn-skip)
      const playerTurnStatuses = applyStartOfTurnStatusesForSide(
        current,
        "player",
        itemCatalog,
        questCatalog
      );
      current = playerTurnStatuses.session;
      events.push(...playerTurnStatuses.events);
      constructLevelUps.push(...playerTurnStatuses.constructLevelUps);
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

  return {
    ok: true,
    session: recomputeFogOfWar(current),
    events,
    constructLevelUps,
  };
}


