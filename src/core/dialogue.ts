import { z } from "zod";
import {
  HOSTILE_ENTER_THRESHOLD,
  StandingTierSchema,
  canSwearAllegiance,
  changeCorruption,
  changeOrderAxis,
  changeReputation,
  formatReputationTier,
  getReputationTier,
  getStandingTier,
  setFactionHostile,
  setWorldFlag,
  swearAllegiance,
  type FactionCatalog,
  type FactionErrorCode,
  type FactionState,
  type ReputationShift,
} from "./factions";
import { nextInt } from "./rng";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

const MinMaxRefine = (
  value: { readonly min?: number; readonly max?: number },
  ctx: z.RefinementCtx
): void => {
  if (value.min === undefined && value.max === undefined) {
    ctx.addIssue({
      code: "custom",
      message: "At least one of min or max must be specified",
    });
  } else if (
    value.min !== undefined &&
    value.max !== undefined &&
    value.min > value.max
  ) {
    ctx.addIssue({
      code: "custom",
      message: `min (${value.min}) cannot exceed max (${value.max})`,
    });
  }
};

export const DialogueConditionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("flag"),
    flag: NonBlankStringSchema,
    equals: z.boolean(),
  }),
  z
    .object({
      type: z.literal("skill"),
      skill: NonBlankStringSchema,
      min: z.number().int().optional(),
      max: z.number().int().optional(),
    })
    .superRefine(MinMaxRefine),
  z
    .object({
      type: z.literal("reputation"),
      factionId: NonBlankStringSchema,
      min: z.number().int().optional(),
      max: z.number().int().optional(),
    })
    .superRefine(MinMaxRefine),
  z.object({
    type: z.literal("standing"),
    factionId: NonBlankStringSchema,
    oneOf: z.array(StandingTierSchema).min(1),
  }),
  z
    .object({
      type: z.literal("corruption"),
      min: z.number().int().optional(),
      max: z.number().int().optional(),
    })
    .superRefine(MinMaxRefine),
  z.object({
    type: z.literal("hostile"),
    factionId: NonBlankStringSchema,
    equals: z.boolean(),
  }),
  z.object({
    type: z.literal("minStanding"),
    factionId: NonBlankStringSchema,
    value: z.number().int().min(-100).max(100),
  }),
  z.object({
    type: z.literal("maxStanding"),
    factionId: NonBlankStringSchema,
    value: z.number().int().min(-100).max(100),
  }),
  z.object({
    type: z.literal("requiresAllegiance"),
    factionId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("forbidsAllegiance"),
    factionId: NonBlankStringSchema.optional(),
  }),
  z.object({
    type: z.literal("minOrder"),
    value: z.number().int().min(-100).max(100),
  }),
  z.object({
    type: z.literal("maxOrder"),
    value: z.number().int().min(-100).max(100),
  }),
  z.object({
    type: z.literal("playerClass"),
    classId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("minCorruption"),
    value: z.number().int().min(0).max(100),
  }),
  z.object({
    type: z.literal("maxCorruption"),
    value: z.number().int().min(0).max(100),
  }),
]);

export const DialogueEffectSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("reputation"),
    factionId: NonBlankStringSchema,
    delta: z.number().int(),
    applySpillover: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("factionDelta"),
    factionId: NonBlankStringSchema,
    delta: z.number().int(),
    applyRipple: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("orderDelta"),
    delta: z.number().int(),
  }),
  z.object({
    type: z.literal("setAllegiance"),
    factionId: NonBlankStringSchema,
  }),
  z.object({
    type: z.literal("setFlag"),
    flag: NonBlankStringSchema,
    value: z.boolean(),
  }),
  z.object({
    type: z.literal("corruption"),
    delta: z.number().int(),
  }),
  z.object({
    type: z.literal("setHostile"),
    factionId: NonBlankStringSchema,
    hostile: z.boolean(),
    locked: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("gold"),
    delta: z.number().int(),
  }),
  z.object({
    type: z.literal("xp"),
    delta: z.number().int().min(0),
  }),
]);

export const SkillCheckSchema = z.object({
  skill: NonBlankStringSchema,
  difficulty: z.number().int().min(0),
  successNextNodeId: NonBlankStringSchema,
  failureNextNodeId: NonBlankStringSchema,
  successEffects: z.array(DialogueEffectSchema).default([]),
  failureEffects: z.array(DialogueEffectSchema).default([]),
});

export const CorruptionHijackSchema = z.object({
  minCorruption: z.number().int().min(1).max(100),
  text: NonBlankStringSchema,
  nextNodeId: NonBlankStringSchema.optional(),
  effects: z.array(DialogueEffectSchema).default([]),
  tagLabel: NonBlankStringSchema.optional(),
});

export const DialogueChoiceSchema = z
  .object({
    id: NonBlankStringSchema,
    text: NonBlankStringSchema,
    nextNodeId: NonBlankStringSchema.optional(),
    minLeadership: z.number().int().min(1).optional(),
    conditions: z.array(DialogueConditionSchema).default([]),
    hideWhenLocked: z.boolean().default(false),
    effects: z.array(DialogueEffectSchema).default([]),
    skillCheck: SkillCheckSchema.optional(),
    corruptionHijack: CorruptionHijackSchema.optional(),
  })
  .superRefine((choice, ctx) => {
    const hasNext = choice.nextNodeId !== undefined;
    const hasCheck = choice.skillCheck !== undefined;
    if (hasNext === hasCheck) {
      ctx.addIssue({
        code: "custom",
        message: `Choice "${choice.id}" must specify either nextNodeId or skillCheck, not both or neither`,
      });
    }
  });

export const ConditionalTextSchema = z.object({
  conditions: z.array(DialogueConditionSchema).min(1),
  text: NonBlankStringSchema,
});

export const DialogueNodeInputSchema = z.object({
  id: NonBlankStringSchema,
  speaker: NonBlankStringSchema,
  text: NonBlankStringSchema,
  textVariants: z.array(ConditionalTextSchema).default([]),
  isTerminal: z.boolean().default(false),
  choices: z.array(DialogueChoiceSchema).default([]),
});

export const DialogueTreeInputSchema = z.object({
  id: NonBlankStringSchema,
  startNodeId: NonBlankStringSchema,
  nodes: z.array(DialogueNodeInputSchema).min(1),
});

export const DialogueTreeListSchema = z.array(DialogueTreeInputSchema);

export type DialogueCondition = z.infer<typeof DialogueConditionSchema>;
export type DialogueEffect = z.infer<typeof DialogueEffectSchema>;
export type SkillCheckDefinition = z.infer<typeof SkillCheckSchema>;
export type CorruptionHijackDefinition = z.infer<typeof CorruptionHijackSchema>;
export type DialogueChoice = z.infer<typeof DialogueChoiceSchema>;
export type ConditionalText = z.infer<typeof ConditionalTextSchema>;
export type DialogueNode = z.infer<typeof DialogueNodeInputSchema>;

export interface DialogueTree {
  readonly id: string;
  readonly startNodeId: string;
  readonly nodes: Readonly<Record<string, DialogueNode>>;
}

export type DialogueCatalog = Readonly<Record<string, DialogueTree>>;

export type LikelihoodLabel =
  | "very_likely"
  | "likely"
  | "even"
  | "unlikely"
  | "very_unlikely";

export interface DialogueContext {
  readonly factionState: FactionState;
  readonly skills: Readonly<Record<string, number>>;
  readonly rngState: number;
  readonly playerClassId?: string;
}

export interface EvaluatedSkillCheck {
  readonly skill: string;
  readonly difficulty: number;
  readonly chancePercent: number;
  readonly likelihood: LikelihoodLabel;
}

export interface ChoiceConsequenceTag {
  readonly kind:
    | "reputation"
    | "corruption"
    | "hostile"
    | "gold"
    | "xp"
    | "order"
    | "allegiance";
  readonly label: string;
  readonly positive: boolean;
  readonly spillover?: boolean;
}

export interface ChoiceRequirementTag {
  readonly kind: "standing" | "allegiance" | "order" | "corruption";
  readonly label: string;
  readonly met: boolean;
}

export interface LeadershipRequirementView {
  readonly required: number;
  readonly current: number;
  readonly met: boolean;
}

export interface EvaluatedChoice {
  readonly choice: DialogueChoice;
  readonly available: boolean;
  readonly failedReasons: readonly string[];
  readonly leadershipRequirement: LeadershipRequirementView | null;
  readonly skillCheckPreview: EvaluatedSkillCheck | null;
  readonly requirementTags: readonly ChoiceRequirementTag[];
  readonly consequenceTags: readonly ChoiceConsequenceTag[];
  readonly hijacked: boolean;
  readonly originalText: string | null;
  readonly hijackTag: string | null;
}

export interface SkillCheckOutcome {
  readonly skill: string;
  readonly difficulty: number;
  readonly chancePercent: number;
  readonly likelihood: LikelihoodLabel;
  readonly roll: number;
  readonly outcome: "success" | "failure";
}

export type DialogueErrorCode =
  | "UNKNOWN_NODE"
  | "UNKNOWN_CHOICE"
  | "NODE_IS_TERMINAL"
  | "CHOICE_LOCKED"
  | FactionErrorCode;

export interface DialogueError {
  readonly code: DialogueErrorCode;
  readonly message: string;
}

export type DialogueResult<T extends object> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: DialogueError };

function fail(
  code: DialogueErrorCode,
  message: string
): { readonly ok: false; readonly error: DialogueError } {
  return { ok: false, error: { code, message } };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function assertFactionExists(
  factionCatalog: FactionCatalog,
  factionId: string,
  contextLabel: string
): void {
  if (!Object.hasOwn(factionCatalog, factionId)) {
    throw new Error(
      `${contextLabel} references unknown faction "${factionId}"`
    );
  }
}

export function createDialogueCatalog(
  rawTrees: unknown,
  factionCatalog: FactionCatalog
): DialogueCatalog {
  const parsedTrees = DialogueTreeListSchema.parse(rawTrees);
  const catalog: Record<string, DialogueTree> = {};

  for (const rawTree of parsedTrees) {
    if (Object.hasOwn(catalog, rawTree.id)) {
      throw new Error(`Duplicate dialogue tree id: "${rawTree.id}"`);
    }

    const nodes: Record<string, DialogueNode> = {};
    for (const node of rawTree.nodes) {
      if (Object.hasOwn(nodes, node.id)) {
        throw new Error(
          `Duplicate node id "${node.id}" in dialogue "${rawTree.id}"`
        );
      }
      nodes[node.id] = node;
    }

    if (!Object.hasOwn(nodes, rawTree.startNodeId)) {
      throw new Error(
        `Dialogue "${rawTree.id}" startNodeId "${rawTree.startNodeId}" does not exist`
      );
    }

    for (const node of rawTree.nodes) {
      if (!node.isTerminal && node.choices.length === 0) {
        throw new Error(
          `Non-terminal node "${node.id}" in dialogue "${rawTree.id}" has no choices (dead end)`
        );
      }

      for (const variant of node.textVariants) {
        for (const condition of variant.conditions) {
          if (
            condition.type === "reputation" ||
            condition.type === "standing" ||
            condition.type === "hostile" ||
            condition.type === "minStanding" ||
            condition.type === "maxStanding" ||
            condition.type === "requiresAllegiance"
          ) {
            assertFactionExists(
              factionCatalog,
              condition.factionId,
              `Text variant condition in node "${node.id}"`
            );
          } else if (
            condition.type === "forbidsAllegiance" &&
            condition.factionId !== undefined
          ) {
            assertFactionExists(
              factionCatalog,
              condition.factionId,
              `Text variant condition in node "${node.id}"`
            );
          }
        }
      }

      const seenChoiceIds = new Set<string>();
      for (const choice of node.choices) {
        if (seenChoiceIds.has(choice.id)) {
          throw new Error(
            `Duplicate choice id "${choice.id}" in node "${node.id}" of dialogue "${rawTree.id}"`
          );
        }
        seenChoiceIds.add(choice.id);

        if (choice.nextNodeId !== undefined && !Object.hasOwn(nodes, choice.nextNodeId)) {
          throw new Error(
            `Choice "${choice.id}" in node "${node.id}" references missing nextNodeId "${choice.nextNodeId}"`
          );
        }

        if (choice.skillCheck !== undefined) {
          if (!Object.hasOwn(nodes, choice.skillCheck.successNextNodeId)) {
            throw new Error(
              `Skill check in choice "${choice.id}" references missing successNextNodeId "${choice.skillCheck.successNextNodeId}"`
            );
          }
          if (!Object.hasOwn(nodes, choice.skillCheck.failureNextNodeId)) {
            throw new Error(
              `Skill check in choice "${choice.id}" references missing failureNextNodeId "${choice.skillCheck.failureNextNodeId}"`
            );
          }
        }

        for (const condition of choice.conditions) {
          if (
            condition.type === "reputation" ||
            condition.type === "standing" ||
            condition.type === "hostile" ||
            condition.type === "minStanding" ||
            condition.type === "maxStanding" ||
            condition.type === "requiresAllegiance"
          ) {
            assertFactionExists(
              factionCatalog,
              condition.factionId,
              `Condition in choice "${choice.id}"`
            );
          } else if (
            condition.type === "forbidsAllegiance" &&
            condition.factionId !== undefined
          ) {
            assertFactionExists(
              factionCatalog,
              condition.factionId,
              `Condition in choice "${choice.id}"`
            );
          }
        }

        if (choice.corruptionHijack?.nextNodeId !== undefined && !Object.hasOwn(nodes, choice.corruptionHijack.nextNodeId)) {
          throw new Error(
            `Corruption hijack in choice "${choice.id}" references missing nextNodeId "${choice.corruptionHijack.nextNodeId}"`
          );
        }

        const allEffects = [
          ...choice.effects,
          ...(choice.skillCheck?.successEffects ?? []),
          ...(choice.skillCheck?.failureEffects ?? []),
          ...(choice.corruptionHijack?.effects ?? []),
        ];
        for (const effect of allEffects) {
          if (
            effect.type === "reputation" ||
            effect.type === "factionDelta" ||
            effect.type === "setAllegiance" ||
            effect.type === "setHostile"
          ) {
            assertFactionExists(
              factionCatalog,
              effect.factionId,
              `Effect in choice "${choice.id}"`
            );
          }
        }
      }
    }

    catalog[rawTree.id] = {
      id: rawTree.id,
      startNodeId: rawTree.startNodeId,
      nodes: Object.freeze(nodes),
    };
  }

  return Object.freeze(catalog);
}

export function getSkillCheckChance(
  playerSkill: number,
  difficulty: number
): number {
  return clamp(50 + (playerSkill - difficulty) * 10, 5, 95);
}

export function getLikelihoodLabel(chancePercent: number): LikelihoodLabel {
  if (chancePercent >= 80) {
    return "very_likely";
  }
  if (chancePercent >= 60) {
    return "likely";
  }
  if (chancePercent >= 40) {
    return "even";
  }
  if (chancePercent >= 20) {
    return "unlikely";
  }
  return "very_unlikely";
}

export function evaluateCondition(
  condition: DialogueCondition,
  context: DialogueContext,
  factionCatalog: FactionCatalog
): { readonly passed: boolean; readonly reason: string | null } {
  const { factionState, skills } = context;

  switch (condition.type) {
    case "flag": {
      const actual = Object.hasOwn(factionState.flags, condition.flag)
        ? factionState.flags[condition.flag]
        : false;
      return actual === condition.equals
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires flag "${condition.flag}" to be ${condition.equals}`,
          };
    }
    case "skill": {
      const actual = Object.hasOwn(skills, condition.skill)
        ? skills[condition.skill]
        : 0;
      if (condition.min !== undefined && actual < condition.min) {
        return {
          passed: false,
          reason: `Requires ${condition.skill} >= ${condition.min} (current: ${actual})`,
        };
      }
      if (condition.max !== undefined && actual > condition.max) {
        return {
          passed: false,
          reason: `Requires ${condition.skill} <= ${condition.max} (current: ${actual})`,
        };
      }
      return { passed: true, reason: null };
    }
    case "reputation": {
      if (!Object.hasOwn(factionCatalog, condition.factionId) || !Object.hasOwn(factionState.standings, condition.factionId)) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const rep = factionState.standings[condition.factionId].reputation;
      if (condition.min !== undefined && rep < condition.min) {
        return {
          passed: false,
          reason: `Requires ${condition.factionId} reputation >= ${condition.min} (current: ${rep})`,
        };
      }
      if (condition.max !== undefined && rep > condition.max) {
        return {
          passed: false,
          reason: `Requires ${condition.factionId} reputation <= ${condition.max} (current: ${rep})`,
        };
      }
      return { passed: true, reason: null };
    }
    case "standing": {
      if (!Object.hasOwn(factionCatalog, condition.factionId) || !Object.hasOwn(factionState.standings, condition.factionId)) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const tier = getStandingTier(
        factionState.standings[condition.factionId].reputation
      );
      return condition.oneOf.includes(tier)
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires ${condition.factionId} standing in [${condition.oneOf.join(", ")}] (current: ${tier})`,
          };
    }
    case "corruption": {
      if (condition.min !== undefined && factionState.corruption < condition.min) {
        return {
          passed: false,
          reason: `Requires corruption >= ${condition.min} (current: ${factionState.corruption})`,
        };
      }
      if (condition.max !== undefined && factionState.corruption > condition.max) {
        return {
          passed: false,
          reason: `Requires corruption <= ${condition.max} (current: ${factionState.corruption})`,
        };
      }
      return { passed: true, reason: null };
    }
    case "hostile": {
      if (!Object.hasOwn(factionCatalog, condition.factionId) || !Object.hasOwn(factionState.standings, condition.factionId)) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const hostile = factionState.standings[condition.factionId].hostile;
      return hostile === condition.equals
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires ${condition.factionId} hostile=${condition.equals} (current: ${hostile})`,
          };
    }
    case "minStanding": {
      if (
        !Object.hasOwn(factionCatalog, condition.factionId) ||
        !Object.hasOwn(factionState.standings, condition.factionId)
      ) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const standing = factionState.standings[condition.factionId];
      const factionName = factionCatalog[condition.factionId].name;
      if (standing.hostile && condition.value > HOSTILE_ENTER_THRESHOLD) {
        return {
          passed: false,
          reason: `${factionName} is hostile`,
        };
      }
      if (standing.reputation < condition.value) {
        const reqTier = formatReputationTier(getReputationTier(condition.value));
        return {
          passed: false,
          reason: `Requires ${factionName} standing ${condition.value}+ (${reqTier}, current: ${standing.reputation})`,
        };
      }
      return { passed: true, reason: null };
    }
    case "maxStanding": {
      if (
        !Object.hasOwn(factionCatalog, condition.factionId) ||
        !Object.hasOwn(factionState.standings, condition.factionId)
      ) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const standing = factionState.standings[condition.factionId];
      const factionName = factionCatalog[condition.factionId].name;
      if (standing.reputation > condition.value) {
        return {
          passed: false,
          reason: `Requires ${factionName} standing <= ${condition.value} (current: ${standing.reputation})`,
        };
      }
      return { passed: true, reason: null };
    }
    case "requiresAllegiance": {
      if (!Object.hasOwn(factionCatalog, condition.factionId)) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const factionName = factionCatalog[condition.factionId].name;
      return factionState.allegiance === condition.factionId
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires sworn allegiance to ${factionName}`,
          };
    }
    case "forbidsAllegiance": {
      if (condition.factionId === undefined) {
        if (factionState.allegiance === null) {
          return { passed: true, reason: null };
        }
        const swornName =
          factionCatalog[factionState.allegiance]?.name ??
          factionState.allegiance;
        return {
          passed: false,
          reason: `Unavailable after swearing allegiance to ${swornName}`,
        };
      }
      if (!Object.hasOwn(factionCatalog, condition.factionId)) {
        return {
          passed: false,
          reason: `Unknown faction "${condition.factionId}"`,
        };
      }
      const factionName = factionCatalog[condition.factionId].name;
      return factionState.allegiance !== condition.factionId
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Blocked by sworn allegiance to ${factionName}`,
          };
    }
    case "minOrder": {
      const orderAxis = factionState.orderAxis ?? 0;
      return orderAxis >= condition.value
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires Order alignment ${condition.value}+ (current: ${orderAxis})`,
          };
    }
    case "maxOrder": {
      const orderAxis = factionState.orderAxis ?? 0;
      return orderAxis <= condition.value
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires Rebel alignment <= ${condition.value} (current: ${orderAxis})`,
          };
    }
    case "playerClass": {
      const actualClass = context.playerClassId ?? "artificer";
      return actualClass === condition.classId
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires class "${condition.classId}" (current: ${actualClass})`,
          };
    }
    case "minCorruption": {
      return factionState.corruption >= condition.value
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires Corruption ${condition.value}+ (current: ${factionState.corruption})`,
          };
    }
    case "maxCorruption": {
      return factionState.corruption <= condition.value
        ? { passed: true, reason: null }
        : {
            passed: false,
            reason: `Requires Corruption <= ${condition.value} (current: ${factionState.corruption})`,
          };
    }
  }
}

export function resolveDialogueNodeText(
  node: DialogueNode,
  context: DialogueContext,
  factionCatalog: FactionCatalog
): string {
  for (const variant of node.textVariants) {
    const allPassed = variant.conditions.every(
      (condition) => evaluateCondition(condition, context, factionCatalog).passed
    );
    if (allPassed) {
      return variant.text;
    }
  }
  return node.text;
}

export function getChoiceRequirementTags(
  choice: DialogueChoice,
  context: DialogueContext,
  factionCatalog: FactionCatalog
): readonly ChoiceRequirementTag[] {
  const tags: ChoiceRequirementTag[] = [];

  for (const condition of choice.conditions) {
    const met = evaluateCondition(condition, context, factionCatalog).passed;
    if (condition.type === "minStanding") {
      const name = factionCatalog[condition.factionId]?.name ?? condition.factionId;
      const tierLabel = formatReputationTier(getReputationTier(condition.value));
      tags.push({
        kind: "standing",
        label:
          condition.value >= 15
            ? `${name}: ${tierLabel}+`
            : `${name} ${condition.value >= 0 ? "+" : ""}${condition.value}+`,
        met,
      });
    } else if (condition.type === "maxStanding") {
      const name = factionCatalog[condition.factionId]?.name ?? condition.factionId;
      tags.push({
        kind: "standing",
        label: `${name} <= ${condition.value}`,
        met,
      });
    } else if (condition.type === "requiresAllegiance") {
      const name = factionCatalog[condition.factionId]?.name ?? condition.factionId;
      tags.push({
        kind: "allegiance",
        label: `Sworn: ${name}`,
        met,
      });
    } else if (condition.type === "forbidsAllegiance") {
      if (condition.factionId === undefined) {
        tags.push({
          kind: "allegiance",
          label: "Unaligned",
          met,
        });
      } else {
        const name = factionCatalog[condition.factionId]?.name ?? condition.factionId;
        tags.push({
          kind: "allegiance",
          label: `Not ${name}`,
          met,
        });
      }
    } else if (condition.type === "minOrder") {
      tags.push({
        kind: "order",
        label: `Order ${condition.value}+`,
        met,
      });
    } else if (condition.type === "maxOrder") {
      tags.push({
        kind: "order",
        label: `Rebel <= ${condition.value}`,
        met,
      });
    } else if (condition.type === "minCorruption") {
      tags.push({
        kind: "corruption",
        label: `Corruption ${condition.value}+`,
        met,
      });
    } else if (condition.type === "maxCorruption") {
      tags.push({
        kind: "corruption",
        label: `Corruption <= ${condition.value}`,
        met,
      });
    }
  }

  return tags;
}

export function getChoiceConsequenceTags(
  choice: DialogueChoice,
  factionCatalog: FactionCatalog
): readonly ChoiceConsequenceTag[] {
  const tags: ChoiceConsequenceTag[] = [];

  for (const effect of choice.effects) {
    if (effect.type === "reputation" || effect.type === "factionDelta") {
      const faction = factionCatalog[effect.factionId];
      const name = faction?.name ?? effect.factionId;
      const sign = effect.delta >= 0 ? "+" : "";
      tags.push({
        kind: "reputation",
        label: `${sign}${effect.delta} ${name}`,
        positive: effect.delta >= 0,
      });

      const shouldSpillover =
        effect.delta > 0 &&
        (effect.type === "factionDelta"
          ? (effect.applyRipple ?? true)
          : (effect.applySpillover ?? true));
      if (shouldSpillover && faction) {
        for (const [rivalId, multiplier] of Object.entries(faction.rivals)) {
          const rivalDelta = -Math.trunc(effect.delta * multiplier);
          if (rivalDelta === 0) continue;
          const rivalName = factionCatalog[rivalId]?.name ?? rivalId;
          tags.push({
            kind: "reputation",
            label: `${rivalDelta} ${rivalName}`,
            positive: false,
            spillover: true,
          });
        }
      }
    } else if (effect.type === "orderDelta" && effect.delta !== 0) {
      const towardOrder = effect.delta > 0;
      const magnitude = Math.abs(effect.delta);
      tags.push({
        kind: "order",
        label: towardOrder ? `+${magnitude} Order` : `+${magnitude} Rebel`,
        positive: towardOrder,
      });
    } else if (effect.type === "setAllegiance") {
      const faction = factionCatalog[effect.factionId];
      const name = faction?.name ?? effect.factionId;
      tags.push({
        kind: "allegiance",
        label: `Swear Allegiance: ${name}`,
        positive: true,
      });
      if (faction) {
        for (const rivalId of faction.allegianceRivals) {
          const rivalName = factionCatalog[rivalId]?.name ?? rivalId;
          tags.push({
            kind: "hostile",
            label: `${rivalName} Hostile`,
            positive: false,
            spillover: true,
          });
        }
      }
    } else if (effect.type === "corruption") {
      const sign = effect.delta >= 0 ? "+" : "";
      tags.push({
        kind: "corruption",
        label: `${sign}${effect.delta} Corruption`,
        positive: effect.delta < 0,
      });
    } else if (effect.type === "setHostile") {
      const name = factionCatalog[effect.factionId]?.name ?? effect.factionId;
      tags.push({
        kind: "hostile",
        label: effect.hostile ? `${name} Hostile` : `${name} Truce`,
        positive: !effect.hostile,
      });
    } else if (effect.type === "gold" && effect.delta !== 0) {
      const sign = effect.delta >= 0 ? "+" : "";
      tags.push({
        kind: "gold",
        label: `${sign}${effect.delta} Gold`,
        positive: effect.delta >= 0,
      });
    } else if (effect.type === "xp" && effect.delta > 0) {
      tags.push({
        kind: "xp",
        label: `+${effect.delta} XP`,
        positive: true,
      });
    }
  }

  return tags;
}

export function evaluateDialogueChoices(
  tree: DialogueTree,
  nodeId: string,
  context: DialogueContext,
  factionCatalog: FactionCatalog
): DialogueResult<{
  readonly node: DialogueNode;
  readonly resolvedText: string;
  readonly choices: readonly EvaluatedChoice[];
}> {
  if (!Object.hasOwn(tree.nodes, nodeId)) {
    return fail(
      "UNKNOWN_NODE",
      `Node "${nodeId}" not found in dialogue "${tree.id}"`
    );
  }

  const node = tree.nodes[nodeId];
  const resolvedText = resolveDialogueNodeText(node, context, factionCatalog);
  const choices: EvaluatedChoice[] = [];

  for (const choice of node.choices) {
    const failedReasons: string[] = [];
    let leadershipRequirement: LeadershipRequirementView | null = null;

    if (choice.minLeadership !== undefined) {
      const currentLeadership = Object.hasOwn(context.skills, "leadership")
        ? Math.floor(context.skills.leadership)
        : 0;
      const met = currentLeadership >= choice.minLeadership;
      leadershipRequirement = {
        required: choice.minLeadership,
        current: currentLeadership,
        met,
      };
      if (!met) {
        failedReasons.push(
          `Requires Leadership ${choice.minLeadership} (current: ${currentLeadership})`
        );
      }
    }

    for (const condition of choice.conditions) {
      const evaluated = evaluateCondition(condition, context, factionCatalog);
      if (!evaluated.passed && evaluated.reason !== null) {
        failedReasons.push(evaluated.reason);
      }
    }

    for (const effect of choice.effects) {
      if (effect.type === "setAllegiance") {
        const check = canSwearAllegiance(
          context.factionState,
          factionCatalog,
          effect.factionId
        );
        if (!check.ok && check.reason !== null && !failedReasons.includes(check.reason)) {
          failedReasons.push(check.reason);
        }
      }
    }

    const available = failedReasons.length === 0;
    if (!available && choice.hideWhenLocked) {
      continue;
    }

    const hijackDef = choice.corruptionHijack;
    const isHijacked =
      hijackDef !== undefined &&
      context.factionState.corruption >= hijackDef.minCorruption;
    const effectiveChoice: DialogueChoice = isHijacked
      ? {
          ...choice,
          text: hijackDef.text,
          nextNodeId: hijackDef.nextNodeId ?? choice.nextNodeId,
          effects:
            hijackDef.effects.length > 0 ? hijackDef.effects : choice.effects,
          skillCheck:
            hijackDef.nextNodeId !== undefined ? undefined : choice.skillCheck,
        }
      : choice;

    let skillCheckPreview: EvaluatedSkillCheck | null = null;
    if (effectiveChoice.skillCheck !== undefined) {
      const playerSkill = Object.hasOwn(
        context.skills,
        effectiveChoice.skillCheck.skill
      )
        ? context.skills[effectiveChoice.skillCheck.skill]
        : 0;
      const chancePercent = getSkillCheckChance(
        playerSkill,
        effectiveChoice.skillCheck.difficulty
      );
      skillCheckPreview = {
        skill: effectiveChoice.skillCheck.skill,
        difficulty: effectiveChoice.skillCheck.difficulty,
        chancePercent,
        likelihood: getLikelihoodLabel(chancePercent),
      };
    }

    choices.push({
      choice: effectiveChoice,
      available,
      failedReasons,
      leadershipRequirement,
      skillCheckPreview,
      requirementTags: getChoiceRequirementTags(
        effectiveChoice,
        context,
        factionCatalog
      ),
      consequenceTags: getChoiceConsequenceTags(
        effectiveChoice,
        factionCatalog
      ),
      hijacked: isHijacked,
      originalText: isHijacked ? choice.text : null,
      hijackTag: isHijacked ? (hijackDef.tagLabel ?? "Ash-Warped") : null,
    });
  }

  return { ok: true, node, resolvedText, choices };
}

function applyEffects(
  initialState: FactionState,
  effects: readonly DialogueEffect[],
  factionCatalog: FactionCatalog
): DialogueResult<{
  readonly factionState: FactionState;
  readonly shifts: readonly ReputationShift[];
  readonly goldDelta: number;
  readonly xpDelta: number;
  readonly orderDelta: number;
  readonly swornAllegiance: string | null;
}> {
  let factionState = initialState;
  const shifts: ReputationShift[] = [];
  let goldDelta = 0;
  let xpDelta = 0;
  let orderDelta = 0;
  let swornAllegiance: string | null = null;

  for (const effect of effects) {
    switch (effect.type) {
      case "reputation": {
        const res = changeReputation(
          factionState,
          factionCatalog,
          effect.factionId,
          effect.delta,
          effect.applySpillover === undefined
            ? undefined
            : { applySpillover: effect.applySpillover }
        );
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        shifts.push(...res.shifts);
        break;
      }
      case "factionDelta": {
        const res = changeReputation(
          factionState,
          factionCatalog,
          effect.factionId,
          effect.delta,
          effect.applyRipple === undefined
            ? undefined
            : { applyRipple: effect.applyRipple }
        );
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        shifts.push(...res.shifts);
        break;
      }
      case "orderDelta": {
        const res = changeOrderAxis(factionState, effect.delta);
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        orderDelta += res.next - res.previous;
        break;
      }
      case "setAllegiance": {
        const res = swearAllegiance(
          factionState,
          factionCatalog,
          effect.factionId
        );
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        swornAllegiance = res.allegiance;
        shifts.push(...res.shifts);
        break;
      }
      case "setFlag": {
        const res = setWorldFlag(factionState, effect.flag, effect.value);
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        break;
      }
      case "corruption": {
        const res = changeCorruption(factionState, effect.delta);
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        break;
      }
      case "setHostile": {
        const res = setFactionHostile(
          factionState,
          factionCatalog,
          effect.factionId,
          effect.hostile,
          effect.locked
        );
        if (!res.ok) {
          return res;
        }
        factionState = res.state;
        break;
      }
      case "gold": {
        goldDelta += effect.delta;
        break;
      }
      case "xp": {
        xpDelta += effect.delta;
        break;
      }
    }
  }

  return {
    ok: true,
    factionState,
    shifts,
    goldDelta,
    xpDelta,
    orderDelta,
    swornAllegiance,
  };
}

export function selectDialogueChoice(
  tree: DialogueTree,
  nodeId: string,
  choiceId: string,
  context: DialogueContext,
  factionCatalog: FactionCatalog
): DialogueResult<{
  readonly nextNodeId: string;
  readonly nextNode: DialogueNode;
  readonly isTerminal: boolean;
  readonly factionState: FactionState;
  readonly rngState: number;
  readonly shifts: readonly ReputationShift[];
  readonly goldDelta: number;
  readonly xpDelta: number;
  readonly orderDelta: number;
  readonly swornAllegiance: string | null;
  readonly leadershipSucceeded: boolean;
  readonly skillCheckResult: SkillCheckOutcome | null;
  readonly wasCorruptionHijacked: boolean;
}> {
  if (!Object.hasOwn(tree.nodes, nodeId)) {
    return fail(
      "UNKNOWN_NODE",
      `Node "${nodeId}" not found in dialogue "${tree.id}"`
    );
  }

  const node = tree.nodes[nodeId];
  if (node.isTerminal) {
    return fail(
      "NODE_IS_TERMINAL",
      `Node "${nodeId}" is terminal and accepts no choices`
    );
  }

  const rawChoice = node.choices.find((item) => item.id === choiceId);
  if (!rawChoice) {
    return fail(
      "UNKNOWN_CHOICE",
      `Choice "${choiceId}" not found in node "${nodeId}"`
    );
  }

  const hijackDef = rawChoice.corruptionHijack;
  const wasCorruptionHijacked =
    hijackDef !== undefined &&
    context.factionState.corruption >= hijackDef.minCorruption;
  const choice: DialogueChoice = wasCorruptionHijacked
    ? {
        ...rawChoice,
        text: hijackDef.text,
        nextNodeId: hijackDef.nextNodeId ?? rawChoice.nextNodeId,
        effects:
          hijackDef.effects.length > 0 ? hijackDef.effects : rawChoice.effects,
        skillCheck:
          hijackDef.nextNodeId !== undefined ? undefined : rawChoice.skillCheck,
      }
    : rawChoice;

  const failedReasons: string[] = [];
  if (choice.minLeadership !== undefined) {
    const currentLeadership = Object.hasOwn(context.skills, "leadership")
      ? Math.floor(context.skills.leadership)
      : 0;
    if (currentLeadership < choice.minLeadership) {
      failedReasons.push(
        `Requires Leadership ${choice.minLeadership} (current: ${currentLeadership})`
      );
    }
  }
  for (const condition of choice.conditions) {
    const evaluated = evaluateCondition(condition, context, factionCatalog);
    if (!evaluated.passed && evaluated.reason !== null) {
      failedReasons.push(evaluated.reason);
    }
  }
  for (const effect of choice.effects) {
    if (effect.type === "setAllegiance") {
      const check = canSwearAllegiance(
        context.factionState,
        factionCatalog,
        effect.factionId
      );
      if (!check.ok && check.reason !== null && !failedReasons.includes(check.reason)) {
        failedReasons.push(check.reason);
      }
    }
  }
  if (failedReasons.length > 0) {
    return fail(
      "CHOICE_LOCKED",
      `Choice "${choiceId}" is locked: ${failedReasons.join("; ")}`
    );
  }

  const baseApplied = applyEffects(
    context.factionState,
    choice.effects,
    factionCatalog
  );
  if (!baseApplied.ok) {
    return baseApplied;
  }

  let factionState = baseApplied.factionState;
  const shifts: ReputationShift[] = [...baseApplied.shifts];
  let goldDelta = baseApplied.goldDelta;
  let xpDelta = baseApplied.xpDelta;
  let orderDelta = baseApplied.orderDelta;
  let swornAllegiance = baseApplied.swornAllegiance;
  let rngState = context.rngState;
  let nextNodeId: string;
  let skillCheckResult: SkillCheckOutcome | null = null;

  if (choice.skillCheck !== undefined) {
    const playerSkill = Object.hasOwn(context.skills, choice.skillCheck.skill)
      ? context.skills[choice.skillCheck.skill]
      : 0;
    const chancePercent = getSkillCheckChance(
      playerSkill,
      choice.skillCheck.difficulty
    );
    const likelihood = getLikelihoodLabel(chancePercent);
    const rollSample = nextInt(rngState, 0, 99);
    rngState = rollSample.state;

    const succeeded = rollSample.value < chancePercent;
    const branchEffects = succeeded
      ? choice.skillCheck.successEffects
      : choice.skillCheck.failureEffects;
    nextNodeId = succeeded
      ? choice.skillCheck.successNextNodeId
      : choice.skillCheck.failureNextNodeId;

    const branchApplied = applyEffects(
      factionState,
      branchEffects,
      factionCatalog
    );
    if (!branchApplied.ok) {
      return branchApplied;
    }
    factionState = branchApplied.factionState;
    shifts.push(...branchApplied.shifts);
    goldDelta += branchApplied.goldDelta;
    xpDelta += branchApplied.xpDelta;
    orderDelta += branchApplied.orderDelta;
    if (branchApplied.swornAllegiance !== null) {
      swornAllegiance = branchApplied.swornAllegiance;
    }

    skillCheckResult = {
      skill: choice.skillCheck.skill,
      difficulty: choice.skillCheck.difficulty,
      chancePercent,
      likelihood,
      roll: rollSample.value,
      outcome: succeeded ? "success" : "failure",
    };
  } else {
    nextNodeId = choice.nextNodeId!;
  }

  if (!Object.hasOwn(tree.nodes, nextNodeId)) {
    return fail(
      "UNKNOWN_NODE",
      `Target node "${nextNodeId}" not found in dialogue "${tree.id}"`
    );
  }

  const nextNode = tree.nodes[nextNodeId];
  const leadershipSucceeded =
    choice.minLeadership !== undefined ||
    (skillCheckResult?.skill === "leadership" &&
      skillCheckResult.outcome === "success");

  return {
    ok: true,
    nextNodeId,
    nextNode,
    isTerminal: nextNode.isTerminal,
    factionState,
    rngState,
    shifts,
    goldDelta,
    xpDelta,
    orderDelta,
    swornAllegiance,
    leadershipSucceeded,
    skillCheckResult,
    wasCorruptionHijacked,
  };
}
