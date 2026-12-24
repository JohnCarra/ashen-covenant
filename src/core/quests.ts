import { z } from "zod";
import type { ItemCatalog } from "./items";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const QuestRewardItemSchema = z.object({
  itemId: NonBlankStringSchema,
  quantity: z.number().int().min(1).default(1),
});

export const QuestRewardsSchema = z.object({
  xp: z.number().int().min(0).default(0),
  gold: z.number().int().min(0).default(0),
  items: z.array(QuestRewardItemSchema).default([]),
});

export const QuestObjectiveSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("clear_zone"),
    zoneId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("any_flag"),
    flags: z.array(NonBlankStringSchema).min(1),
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
]);

export const QuestDefinitionSchema = z.object({
  id: NonBlankStringSchema,
  title: NonBlankStringSchema,
  description: NonBlankStringSchema,
  objective: QuestObjectiveSchema,
  rewards: QuestRewardsSchema,
});

export const QuestListSchema = z.array(QuestDefinitionSchema);

export type QuestRewardItem = z.infer<typeof QuestRewardItemSchema>;
export type QuestRewards = z.infer<typeof QuestRewardsSchema>;
export type QuestObjective = z.infer<typeof QuestObjectiveSchema>;
export type QuestDefinition = z.infer<typeof QuestDefinitionSchema>;

export interface QuestCatalog {
  readonly list: readonly QuestDefinition[];
  readonly byId: Readonly<Record<string, QuestDefinition>>;
}

export interface QuestProgressView {
  readonly quest: QuestDefinition;
  readonly completed: boolean;
  readonly current: number;
  readonly target: number;
  readonly progressLabel: string;
  readonly rewardLabel: string;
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
  itemCatalog?: ItemCatalog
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
  return parts.length > 0 ? parts.join(" · ") : "No reward";
}
