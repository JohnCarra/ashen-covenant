import { z } from "zod";
import type { DialogueCatalog } from "./dialogue";
import { FINAL_DECREE_FLAG, isFinalDecreeAvailable } from "./endings";
import {
  changeOrderAxis,
  changeReputation,
  formatReputationShiftLog,
  type FactionCatalog,
} from "./factions";
import {
  EQUIPMENT_SLOTS,
  addItemToInventory,
  type ItemCatalog,
} from "./items";
import {
  appendLog,
  applyLevelUp,
  getChestFlagId,
  type GameSessionState,
  type ZoneCatalog,
  type ZoneNpc,
} from "./sessionShared";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const QuestRewardItemSchema = z.object({
  itemId: NonBlankStringSchema,
  quantity: z.number().int().min(1).default(1),
});

export const QuestRewardFactionDeltaSchema = z.object({
  factionId: NonBlankStringSchema,
  delta: z.number().int(),
  applyRipple: z.boolean().optional(),
});

export const QuestRewardsSchema = z.object({
  xp: z.number().int().min(0).default(0),
  gold: z.number().int().min(0).default(0),
  items: z.array(QuestRewardItemSchema).default([]),
  factionDeltas: z.array(QuestRewardFactionDeltaSchema).default([]),
  orderDelta: z.number().int().default(0),
});

export const QuestStageConditionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("flag"),
    flag: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("any_flag"),
    flags: z.array(NonBlankStringSchema).min(1),
  }),
  z.object({
    type: z.literal("clear_zone"),
    zoneId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("visit_zone"),
    zoneId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("any_zone_visited"),
    zoneIds: z.array(NonBlankStringSchema).min(1),
  }),
  z.object({
    type: z.literal("any_allegiance"),
  }),
]);

export const QuestStageSchema = z.object({
  id: NonBlankStringSchema,
  label: NonBlankStringSchema,
  condition: QuestStageConditionSchema,
});

export const QuestObjectiveSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("clear_zone"),
    zoneId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("any_flag"),
    flags: z.array(NonBlankStringSchema).min(1),
    unitLabel: NonBlankStringSchema.optional(),
  }),
  z.object({
    type: z.literal("swear_allegiance"),
    factionId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("defeat_enemy"),
    zoneId: NonBlankStringSchema,
    enemyId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("shape_construct"),
  }),
  z.object({
    type: z.literal("loot_and_equip"),
  }),
  z.object({
    type: z.literal("visit_zone"),
    zoneId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("stages"),
    stages: z.array(QuestStageSchema).min(1),
  }),
]);

export const QuestCategorySchema = z.enum(["main", "side", "faction"]);

export const QuestDefinitionSchema = z.object({
  id: NonBlankStringSchema,
  title: NonBlankStringSchema,
  description: NonBlankStringSchema,
  category: QuestCategorySchema.optional(),
  act: z.number().int().min(1).max(3).optional(),
  factionId: NonBlankStringSchema.optional(),
  forbidAllegianceOtherThan: NonBlankStringSchema.optional(),
  lockoutFlags: z.array(NonBlankStringSchema).default([]),
  lockoutReason: NonBlankStringSchema.optional(),
  objective: QuestObjectiveSchema,
  rewards: QuestRewardsSchema,
});

export const QuestListSchema = z.array(QuestDefinitionSchema);

export type QuestRewardItem = z.infer<typeof QuestRewardItemSchema>;
export type QuestRewardFactionDelta = z.infer<
  typeof QuestRewardFactionDeltaSchema
>;
export type QuestRewards = z.infer<typeof QuestRewardsSchema>;
export type QuestStageCondition = z.infer<typeof QuestStageConditionSchema>;
export type QuestStage = z.infer<typeof QuestStageSchema>;
export type QuestObjective = z.infer<typeof QuestObjectiveSchema>;
export type QuestCategory = z.infer<typeof QuestCategorySchema>;
export type QuestDefinition = z.infer<typeof QuestDefinitionSchema>;
export type QuestStatus = "active" | "completed" | "failed";
export type NpcQuestMarker = "available" | "turn_in" | null;

export interface QuestStageView {
  readonly id: string;
  readonly label: string;
  readonly completed: boolean;
}

export interface QuestCatalog {
  readonly list: readonly QuestDefinition[];
  readonly byId: Readonly<Record<string, QuestDefinition>>;
}

export interface QuestProgressView {
  readonly quest: QuestDefinition;
  readonly status: QuestStatus;
  readonly completed: boolean;
  readonly failed: boolean;
  readonly lockoutReason: string | null;
  readonly current: number;
  readonly target: number;
  readonly progressLabel: string;
  readonly rewardLabel: string;
  readonly stages?: readonly QuestStageView[];
}

export function isQuestLockedOut(
  session: GameSessionState,
  quest: QuestDefinition
): boolean {
  if (session.completedQuestIds.includes(quest.id)) {
    return false;
  }
  if (
    quest.forbidAllegianceOtherThan !== undefined &&
    session.factions.allegiance !== null &&
    session.factions.allegiance !== quest.forbidAllegianceOtherThan
  ) {
    return true;
  }
  return quest.lockoutFlags.some((flag) => session.factions.flags[flag] === true);
}

export function createQuestCatalog(rawQuests: unknown): QuestCatalog {
  const parsed = QuestListSchema.parse(rawQuests);
  const byId: Record<string, QuestDefinition> = {};

  for (const quest of parsed) {
    if (Object.hasOwn(byId, quest.id)) {
      throw new Error(`Duplicate quest id: "${quest.id}"`);
    }
    byId[quest.id] = quest;
  }

  return Object.freeze({
    list: Object.freeze(parsed),
    byId: Object.freeze(byId),
  });
}

export function formatQuestRewards(
  rewards: QuestRewards,
  itemCatalog?: ItemCatalog,
  factionCatalog?: FactionCatalog
): string {
  const parts: string[] = [];
  if (rewards.xp > 0) {
    parts.push(`+${rewards.xp} XP`);
  }
  if (rewards.gold > 0) {
    parts.push(`+${rewards.gold} Gold`);
  }
  for (const entry of rewards.items) {
    const label =
      itemCatalog && Object.hasOwn(itemCatalog, entry.itemId)
        ? itemCatalog[entry.itemId].name
        : entry.itemId;
    parts.push(`+${entry.quantity} ${label}`);
  }
  for (const rep of rewards.factionDeltas ?? []) {
    const name =
      factionCatalog && Object.hasOwn(factionCatalog, rep.factionId)
        ? factionCatalog[rep.factionId].name
        : rep.factionId.replace(/_/g, " ");
    const sign = rep.delta >= 0 ? "+" : "";
    parts.push(`${sign}${rep.delta} ${name}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "No reward";
}

function getZoneEnemyCounts(
  session: GameSessionState,
  zoneId: string,
  zoneCatalog?: ZoneCatalog
): {
  readonly visited: boolean;
  readonly living: number;
  readonly total: number;
} {
  if (session.zoneId === zoneId) {
    const enemies = session.combat.units.filter((u) => u.faction === "enemy");
    return {
      visited: true,
      living: enemies.filter((u) => u.hp > 0).length,
      total: enemies.length,
    };
  }
  if (Object.hasOwn(session.zoneStatesById, zoneId)) {
    const enemies = session.zoneStatesById[zoneId].enemies;
    return {
      visited: true,
      living: enemies.filter((u) => u.hp > 0).length,
      total: enemies.length,
    };
  }
  const total =
    zoneCatalog && Object.hasOwn(zoneCatalog, zoneId)
      ? zoneCatalog[zoneId].enemies.length
      : 0;
  return { visited: false, living: total, total };
}

function isZoneEnemyDefeated(
  session: GameSessionState,
  zoneId: string,
  enemyId: string
): boolean {
  if (session.zoneId === zoneId) {
    const target = session.combat.units.find((u) => u.id === enemyId);
    return Boolean(target && target.hp <= 0);
  }
  if (Object.hasOwn(session.zoneStatesById, zoneId)) {
    const target = session.zoneStatesById[zoneId].enemies.find(
      (u) => u.id === enemyId
    );
    return Boolean(target && target.hp <= 0);
  }
  return false;
}

function hasShapedConstruct(session: GameSessionState): boolean {
  return (
    session.factions.flags.first_construct_shaped === true ||
    session.combat.bindingState.boundConstructs.length > 0 ||
    session.combat.units.some((u) => u.faction === "player" && !u.isPlayer) ||
    session.log.some((line) => line.startsWith("Shaped "))
  );
}

function hasOpenedAnyChest(session: GameSessionState): boolean {
  if (
    session.props.some(
      (p) =>
        p.type === "chest" &&
        session.factions.flags[getChestFlagId(p)] === true
    )
  ) {
    return true;
  }
  for (const snap of Object.values(session.zoneStatesById)) {
    if (
      snap.props.some(
        (p) =>
          p.type === "chest" &&
          session.factions.flags[getChestFlagId(p)] === true
      )
    ) {
      return true;
    }
  }
  return Object.entries(session.factions.flags).some(
    ([flag, val]) => val === true && flag.startsWith("chest_opened_")
  );
}

function hasEquippedAnyItem(session: GameSessionState): boolean {
  return EQUIPMENT_SLOTS.some((slot) => Boolean(session.equippedItemIds[slot]));
}

function hasVisitedZone(session: GameSessionState, zoneId: string): boolean {
  return (
    session.zoneId === zoneId ||
    session.visitedZones.includes(zoneId) ||
    Object.hasOwn(session.zoneStatesById, zoneId)
  );
}

function isZoneClearedForQuest(
  session: GameSessionState,
  zoneId: string,
  zoneCatalog?: ZoneCatalog
): boolean {
  if (session.clearedBonusZones.includes(zoneId)) {
    return true;
  }
  const counts = getZoneEnemyCounts(session, zoneId, zoneCatalog);
  return counts.visited && counts.living === 0;
}

function isQuestStageMet(
  session: GameSessionState,
  condition: QuestStageCondition,
  zoneCatalog?: ZoneCatalog
): boolean {
  switch (condition.type) {
    case "flag":
      return session.factions.flags[condition.flag] === true;
    case "any_flag":
      return condition.flags.some((flag) => session.factions.flags[flag] === true);
    case "clear_zone":
      return isZoneClearedForQuest(session, condition.zoneId, zoneCatalog);
    case "visit_zone":
      return hasVisitedZone(session, condition.zoneId);
    case "any_zone_visited":
      return condition.zoneIds.some((zoneId) => hasVisitedZone(session, zoneId));
    case "any_allegiance":
      return session.factions.allegiance !== null;
  }
}

function isQuestObjectiveMet(
  session: GameSessionState,
  objective: QuestObjective,
  zoneCatalog?: ZoneCatalog
): boolean {
  if (objective.type === "clear_zone") {
    return isZoneClearedForQuest(session, objective.zoneId, zoneCatalog);
  }
  if (objective.type === "any_flag") {
    return objective.flags.some((flag) => session.factions.flags[flag] === true);
  }
  if (objective.type === "swear_allegiance") {
    return session.factions.allegiance === objective.factionId;
  }
  if (objective.type === "shape_construct") {
    return hasShapedConstruct(session);
  }
  if (objective.type === "loot_and_equip") {
    return hasOpenedAnyChest(session) && hasEquippedAnyItem(session);
  }
  if (objective.type === "visit_zone") {
    return hasVisitedZone(session, objective.zoneId);
  }
  if (objective.type === "stages") {
    return objective.stages.every((stage) =>
      isQuestStageMet(session, stage.condition, zoneCatalog)
    );
  }
  return isZoneEnemyDefeated(session, objective.zoneId, objective.enemyId);
}

export function getQuestStates(
  session: GameSessionState,
  questCatalog: QuestCatalog,
  zoneCatalog?: ZoneCatalog,
  itemCatalog?: ItemCatalog
): readonly QuestProgressView[] {
  const completedSet = new Set(session.completedQuestIds);
  return questCatalog.list.map((quest) => {
    const completed = completedSet.has(quest.id);
    const failed = !completed && isQuestLockedOut(session, quest);
    const status: QuestStatus = completed
      ? "completed"
      : failed
        ? "failed"
        : "active";
    const lockoutReason = failed
      ? (quest.lockoutReason ?? "Locked out by a rival faction choice.")
      : null;
    const rewardLabel = formatQuestRewards(quest.rewards, itemCatalog);
    const obj = quest.objective;

    if (obj.type === "clear_zone") {
      const counts = getZoneEnemyCounts(session, obj.zoneId, zoneCatalog);
      const target = counts.total;
      const current = completed
        ? target
        : counts.visited || target > 0
          ? Math.max(0, target - counts.living)
          : 0;
      const progressLabel = completed
        ? "Completed ✓"
        : failed
          ? "Locked Out"
          : counts.visited || target > 0
            ? `${current} / ${target} Hostiles`
            : "Unvisited";
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target,
        progressLabel,
        rewardLabel,
      };
    }

    if (obj.type === "any_flag") {
      const done =
        completed ||
        (!failed &&
          obj.flags.some((flag) => session.factions.flags[flag] === true));
      const current = done ? 1 : 0;
      const unitLabel = obj.unitLabel ?? "Pedestal";
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target: 1,
        progressLabel: completed
          ? "Completed ✓"
          : failed
            ? "Locked Out"
            : `${current} / 1 ${unitLabel}`,
        rewardLabel,
      };
    }

    if (obj.type === "swear_allegiance") {
      const done =
        completed ||
        (!failed && session.factions.allegiance === obj.factionId);
      const current = done ? 1 : 0;
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target: 1,
        progressLabel: completed
          ? "Completed ✓"
          : failed
            ? "Locked Out"
            : `${current} / 1 Allegiance`,
        rewardLabel,
      };
    }

    if (obj.type === "shape_construct") {
      const done = completed || (!failed && hasShapedConstruct(session));
      const current = done ? 1 : 0;
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target: 1,
        progressLabel: completed
          ? "Completed ✓"
          : failed
            ? "Locked Out"
            : `${current} / 1 Construct`,
        rewardLabel,
      };
    }

    if (obj.type === "loot_and_equip") {
      const looted = hasOpenedAnyChest(session);
      const equipped = hasEquippedAnyItem(session);
      const current = completed ? 2 : (looted ? 1 : 0) + (equipped ? 1 : 0);
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target: 2,
        progressLabel: completed
          ? "Completed ✓"
          : failed
            ? "Locked Out"
            : `${current} / 2 Steps`,
        rewardLabel,
      };
    }

    if (obj.type === "visit_zone") {
      const visited = completed || (!failed && hasVisitedZone(session, obj.zoneId));
      const current = visited ? 1 : 0;
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target: 1,
        progressLabel: completed
          ? "Completed ✓"
          : failed
            ? "Locked Out"
            : `${current} / 1 Reached`,
        rewardLabel,
      };
    }

    if (obj.type === "stages") {
      const stages: QuestStageView[] = obj.stages.map((stage) => ({
        id: stage.id,
        label: stage.label,
        completed:
          completed || (!failed && isQuestStageMet(session, stage.condition, zoneCatalog)),
      }));
      const current = stages.filter((stage) => stage.completed).length;
      const target = stages.length;
      return {
        quest,
        status,
        completed,
        failed,
        lockoutReason,
        current,
        target,
        progressLabel: completed
          ? "Completed ✓"
          : failed
            ? "Locked Out"
            : `${current} / ${target} Stages`,
        rewardLabel,
        stages,
      };
    }

    const defeated =
      completed || (!failed && isZoneEnemyDefeated(session, obj.zoneId, obj.enemyId));
    const current = defeated ? 1 : 0;
    return {
      quest,
      status,
      completed,
      failed,
      lockoutReason,
      current,
      target: 1,
      progressLabel: completed
        ? "Completed ✓"
        : failed
          ? "Locked Out"
          : `${current} / 1 Defeated`,
      rewardLabel,
    };
  });
}

export function evaluateQuests(
  session: GameSessionState,
  questCatalog: QuestCatalog,
  itemCatalog?: ItemCatalog,
  zoneCatalog?: ZoneCatalog,
  factionCatalog?: FactionCatalog
): {
  readonly session: GameSessionState;
  readonly completedNow: readonly QuestDefinition[];
  readonly logEntries: readonly string[];
} {
  const completedSet = new Set(session.completedQuestIds);
  const completedNow: QuestDefinition[] = [];
  const logEntries: string[] = [];
  let xp = session.xp;
  let gold = session.gold;
  let inventory = session.inventory;
  let factions = session.factions;
  let completedQuestIds = session.completedQuestIds;

  for (const quest of questCatalog.list) {
    if (completedSet.has(quest.id)) {
      continue;
    }
    if (isQuestLockedOut(session, quest)) {
      continue;
    }
    if (!isQuestObjectiveMet(session, quest.objective, zoneCatalog)) {
      continue;
    }
    completedSet.add(quest.id);
    completedQuestIds = [...completedQuestIds, quest.id];
    completedNow.push(quest);
    xp += quest.rewards.xp;
    gold += quest.rewards.gold;

    for (const rewardItem of quest.rewards.items) {
      if (itemCatalog && !Object.hasOwn(itemCatalog, rewardItem.itemId)) {
        continue;
      }
      inventory = addItemToInventory(
        inventory,
        rewardItem.itemId,
        rewardItem.quantity
      );
    }

    if (factionCatalog) {
      for (const repReward of quest.rewards.factionDeltas ?? []) {
        const res = changeReputation(
          factions,
          factionCatalog,
          repReward.factionId,
          repReward.delta,
          repReward.applyRipple === undefined
            ? undefined
            : { applyRipple: repReward.applyRipple }
        );
        if (res.ok) {
          factions = res.state;
          const shiftText = formatReputationShiftLog(res.shifts, factionCatalog);
          if (shiftText) {
            logEntries.push(shiftText);
          }
        }
      }
    }

    if ((quest.rewards.orderDelta ?? 0) !== 0) {
      const orderRes = changeOrderAxis(factions, quest.rewards.orderDelta);
      if (orderRes.ok) {
        factions = orderRes.state;
      }
    }

    logEntries.push(
      `Quest Complete: ${quest.title} (${formatQuestRewards(quest.rewards, itemCatalog, factionCatalog)}).`
    );
  }

  if (completedNow.length === 0) {
    return { session, completedNow, logEntries };
  }

  const levelResult = applyLevelUp(session, xp, session.combat);
  logEntries.push(...levelResult.logEntries);

  return {
    session: {
      ...session,
      level: levelResult.level,
      xp,
      gold,
      factions,
      completedQuestIds,
      unspentAttributePoints: levelResult.unspentAttributePoints,
      inventory,
      combat: levelResult.combat,
      log: appendLog(session.log, ...logEntries),
    },
    completedNow,
    logEntries,
  };
}

/**
 * Returns true once Chapter 2 (The Crucible Sanctum) has been completed,
 * unlocking Chapter 3 (Ashfall Outpost & the Daylight Outlands).
 */
export function isChapterTwoComplete(
  session: Pick<
    GameSessionState,
    | "zoneId"
    | "completedQuestIds"
    | "clearedBonusZones"
    | "zoneStatesById"
    | "combat"
  >
): boolean {
  return isFinalDecreeAvailable(session);
}

/**
 * Returns `"available"` (`!`), `"turn_in"` (`?`), or `null` for an NPC based
 * strictly on whether their dialogue actually offers an active quest or a ready
 * campaign turn-in / Final Decree resolution. Generic merchants, blacksmiths,
 * trainers, guards, and townsfolk return `null`.
 */
export function getNpcQuestMarker(
  session: GameSessionState,
  npcOrId: string | Pick<ZoneNpc, "id" | "dialogueId">,
  questCatalog: QuestCatalog,
  dialogueCatalog: DialogueCatalog
): NpcQuestMarker {
  const npc =
    typeof npcOrId === "string"
      ? session.npcs.find((item) => item.id === npcOrId)
      : npcOrId;
  if (!npc) {
    return null;
  }

  const tree = dialogueCatalog[npc.dialogueId];
  if (!tree) {
    return null;
  }

  const dialogueSetFlags = new Set<string>();
  for (const node of Object.values(tree.nodes)) {
    for (const choice of node.choices) {
      for (const effect of choice.effects) {
        if (effect.type === "setFlag" && effect.value === true) {
          dialogueSetFlags.add(effect.flag);
        }
      }
    }
  }

  if (dialogueSetFlags.size === 0) {
    return null;
  }

  // Ready campaign turn-in (explicit Final Decree available after Chapter 2)
  if (
    dialogueSetFlags.has(FINAL_DECREE_FLAG) &&
    isFinalDecreeAvailable(session) &&
    !session.endingTriggered &&
    !session.continueAfterEnding &&
    session.factions.flags[FINAL_DECREE_FLAG] !== true
  ) {
    return "turn_in";
  }

  // Active (not completed, not locked out) flag-driven quests offered by this NPC
  const completedSet = new Set(session.completedQuestIds);
  for (const quest of questCatalog.list) {
    if (completedSet.has(quest.id) || isQuestLockedOut(session, quest)) {
      continue;
    }
    if (
      quest.objective.type === "any_flag" &&
      quest.objective.flags.some((flag) => dialogueSetFlags.has(flag))
    ) {
      return "available";
    }
    if (quest.objective.type === "stages") {
      for (const stage of quest.objective.stages) {
        if (isQuestStageMet(session, stage.condition)) {
          continue;
        }
        if (
          stage.condition.type === "flag" &&
          dialogueSetFlags.has(stage.condition.flag)
        ) {
          return "available";
        }
      }
    }
  }

  return null;
}
