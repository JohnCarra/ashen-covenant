import { z } from "zod";
import {
  getEffectiveMaxSoulBreath,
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
  POWER_DAMAGE_PER_POINT,
  SOUL_BREATH_PER_POINT,
  VITALITY_HP_PER_POINT,
  getClassLeadershipBonus,
  getClassMechanicsBonus,
  type AttributeKey,
} from "./classes";
import { getCombatOutcome } from "./combat";
import {
  changeCorruption,
  changeOrderAxis,
  changeReputation,
  setWorldFlag,
  type FactionCatalog,
} from "./factions";
import { isWalkable, manhattanDistance, type Position } from "./grid";
import type { ItemCatalog } from "./items";
import { evaluateQuests, type QuestCatalog } from "./quests";
import {
  NonBlankStringSchema,
  PositionSchema,
  appendLog,
  applyLevelUp,
  fail,
  type GameSessionState,
  type SessionResult,
  type ZoneCatalog,
} from "./sessionShared";

export const RELIC_INTERACT_RANGE = 2;

export type AshCorruptionTier =
  | "unblemished"
  | "ashen"
  | "frayed"
  | "consumed";

export interface AshCorruptionTierInfo {
  readonly tier: AshCorruptionTier;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly accentColor: string;
  readonly description: string;
}

export const ASH_CORRUPTION_TIERS: Readonly<
  Record<AshCorruptionTier, AshCorruptionTierInfo>
> = Object.freeze({
  unblemished: Object.freeze({
    tier: "unblemished",
    label: "Unblemished",
    min: 0,
    max: 14,
    accentColor: "#7de0a8",
    description:
      "Your Soul-Breath remains steady and clear, untouched by unstable ash-cores.",
  }),
  ashen: Object.freeze({
    tier: "ashen",
    label: "Ashen",
    min: 15,
    max: 39,
    accentColor: "#d9b45b",
    description:
      "Faint violet ash lingers in your exhale. Observant Binders sense forbidden fuel.",
  }),
  frayed: Object.freeze({
    tier: "frayed",
    label: "Frayed",
    min: 40,
    max: 69,
    accentColor: "#d580ff",
    description:
      "Volatile ash strains your temper. Envoys recoil and calm words threaten to snap.",
  }),
  consumed: Object.freeze({
    tier: "consumed",
    label: "Consumed",
    min: 70,
    max: 100,
    accentColor: "#ff5c8a",
    description:
      "Unstable marrow-ash dominates your lungs and voice, warping parleys into raw dominion.",
  }),
});

export function getAshCorruptionTier(corruption: number): AshCorruptionTier {
  const safe = Number.isFinite(corruption)
    ? Math.max(0, Math.min(100, Math.floor(corruption)))
    : 0;
  if (safe >= 70) return "consumed";
  if (safe >= 40) return "frayed";
  if (safe >= 15) return "ashen";
  return "unblemished";
}

export function getAshCorruptionTierInfo(
  corruption: number
): AshCorruptionTierInfo {
  return ASH_CORRUPTION_TIERS[getAshCorruptionTier(corruption)];
}

export function formatAshCorruptionTier(tier: AshCorruptionTier): string {
  return ASH_CORRUPTION_TIERS[tier].label;
}

export const RelicPropSpriteSchema = z.enum(["vial_pedestal", "brazier"]);

export const RelicAttributeSchema = z.enum([
  "vitality",
  "soulBreath",
  "power",
  "guile",
]);

export const RelicSkillSchema = z.enum([
  "lore",
  "persuasion",
  "mechanics",
  "leadership",
]);

export const RelicAbsorbRewardSchema = z.object({
  maxSoulBreathBonus: z.number().int().min(0).optional(),
  attribute: RelicAttributeSchema.optional(),
  attributeBonus: z.number().int().min(1).optional(),
  skillId: RelicSkillSchema.optional(),
  skillBonus: z.number().int().min(1).optional(),
  attackDamageBonus: z.number().int().min(0).optional(),
  spellDamageBonus: z.number().int().min(0).optional(),
  summary: NonBlankStringSchema,
});

export const RelicSealRewardSchema = z.object({
  orderAxisDelta: z.number().int().default(5),
  xpBonus: z.number().int().min(0).default(30),
  factionId: NonBlankStringSchema.optional(),
  factionRepDelta: z.number().int().optional(),
  summary: NonBlankStringSchema,
});

export const AshRelicDefinitionSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  title: NonBlankStringSchema,
  zoneId: NonBlankStringSchema,
  position: PositionSchema,
  propSprite: RelicPropSpriteSchema,
  description: NonBlankStringSchema,
  whisper: NonBlankStringSchema,
  corruptionGain: z.number().int().min(1).max(50),
  absorbReward: RelicAbsorbRewardSchema,
  sealReward: RelicSealRewardSchema,
});

export const AshRelicListSchema = z.array(AshRelicDefinitionSchema);

export type RelicPropSprite = z.infer<typeof RelicPropSpriteSchema>;
export type RelicAbsorbReward = z.infer<typeof RelicAbsorbRewardSchema>;
export type RelicSealReward = z.infer<typeof RelicSealRewardSchema>;
export type AshRelicDefinition = z.infer<typeof AshRelicDefinitionSchema>;

export interface RelicCatalog {
  readonly list: readonly AshRelicDefinition[];
  readonly byId: Readonly<Record<string, AshRelicDefinition>>;
  readonly byZoneId: Readonly<Record<string, readonly AshRelicDefinition[]>>;
}

export type RelicResolutionStatus = "unclaimed" | "absorbed" | "sealed";

export function createRelicCatalog(
  rawRelics: unknown,
  zoneCatalog?: ZoneCatalog
): RelicCatalog {
  const parsed = AshRelicListSchema.parse(rawRelics);
  const byId: Record<string, AshRelicDefinition> = {};
  const byZoneMutable: Record<string, AshRelicDefinition[]> = {};

  for (const relic of parsed) {
    if (Object.hasOwn(byId, relic.id)) {
      throw new Error(`Duplicate Ash Relic id: "${relic.id}"`);
    }
    if (zoneCatalog) {
      const zone = zoneCatalog[relic.zoneId];
      if (!zone) {
        throw new Error(
          `Ash Relic "${relic.id}" references unknown zone "${relic.zoneId}"`
        );
      }
      if (
        relic.position.x >= zone.width ||
        relic.position.y >= zone.height
      ) {
        throw new Error(
          `Ash Relic "${relic.id}" at (${relic.position.x}, ${relic.position.y}) is out of bounds for zone "${zone.id}"`
        );
      }
      const wallSet = new Set(zone.walls.map((w) => `${w.x},${w.y}`));
      if (wallSet.has(`${relic.position.x},${relic.position.y}`)) {
        throw new Error(
          `Ash Relic "${relic.id}" at (${relic.position.x}, ${relic.position.y}) is placed on a wall in zone "${zone.id}"`
        );
      }
    }
    byId[relic.id] = relic;
    if (!Object.hasOwn(byZoneMutable, relic.zoneId)) {
      byZoneMutable[relic.zoneId] = [];
    }
    byZoneMutable[relic.zoneId].push(relic);
  }

  const byZoneId: Record<string, readonly AshRelicDefinition[]> = {};
  for (const [zoneId, list] of Object.entries(byZoneMutable)) {
    byZoneId[zoneId] = Object.freeze(list);
  }

  return Object.freeze({
    list: Object.freeze(parsed),
    byId: Object.freeze(byId),
    byZoneId: Object.freeze(byZoneId),
  });
}

export function getRelicsInZone(
  catalog: RelicCatalog,
  zoneId: string
): readonly AshRelicDefinition[] {
  return Object.hasOwn(catalog.byZoneId, zoneId)
    ? catalog.byZoneId[zoneId]
    : [];
}

export function getRelicAt(
  catalog: RelicCatalog,
  zoneId: string,
  pos: Position
): AshRelicDefinition | undefined {
  const list = getRelicsInZone(catalog, zoneId);
  return list.find(
    (relic) => relic.position.x === pos.x && relic.position.y === pos.y
  );
}

export function isRelicConsumed(
  session: Pick<GameSessionState, "consumedRelics">,
  relicId: string
): boolean {
  return session.consumedRelics.includes(relicId);
}

export function isRelicSealed(
  session: Pick<GameSessionState, "sealedRelics">,
  relicId: string
): boolean {
  return session.sealedRelics.includes(relicId);
}

export function getRelicResolution(
  session: Pick<GameSessionState, "consumedRelics" | "sealedRelics">,
  relicId: string
): RelicResolutionStatus {
  if (session.consumedRelics.includes(relicId)) return "absorbed";
  if (session.sealedRelics.includes(relicId)) return "sealed";
  return "unclaimed";
}

export function describeRelicTooltip(
  relic: AshRelicDefinition,
  status: RelicResolutionStatus
): string {
  if (status === "absorbed") {
    return `${relic.name} · Absorbed (Depleted)`;
  }
  if (status === "sealed") {
    return `${relic.name} · Sealed by Ward`;
  }
  return `${relic.name} · Unstable Ash Relic (Click to Inspect)`;
}

export function openAshRelicInSession(
  session: GameSessionState,
  relicId: string,
  relicCatalog: RelicCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly relic: AshRelicDefinition;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot inspect relics while defeated.");
  }
  const relic = Object.hasOwn(relicCatalog.byId, relicId)
    ? relicCatalog.byId[relicId]
    : undefined;
  if (!relic || relic.zoneId !== session.zoneId) {
    return fail(
      "RELIC_NOT_FOUND",
      `Unstable Ash Relic "${relicId}" is not in this zone.`
    );
  }
  const status = getRelicResolution(session, relicId);
  if (status === "absorbed") {
    return fail(
      "RELIC_ALREADY_RESOLVED",
      `${relic.name} has already been drained to cold ash.`
    );
  }
  if (status === "sealed") {
    return fail(
      "RELIC_ALREADY_RESOLVED",
      `${relic.name} is already sealed behind a quiet ward.`
    );
  }
  const player = session.combat.units.find(
    (u) => u.isPlayer === true && u.hp > 0
  );
  if (!player) {
    return fail("UNIT_DEAD", "Living player unit not found.");
  }
  if (
    manhattanDistance(player.position, relic.position) > RELIC_INTERACT_RANGE
  ) {
    return fail(
      "OUT_OF_RANGE",
      `Move closer to ${relic.name} to inspect it.`
    );
  }

  return {
    ok: true,
    relic,
    session: {
      ...session,
      activeDialogue: null,
      activePedestal: null,
      activeRelicId: relic.id,
    },
  };
}

export function closeAshRelicInSession(
  session: GameSessionState
): GameSessionState {
  if (session.activeRelicId === null) {
    return session;
  }
  return {
    ...session,
    activeRelicId: null,
  };
}

export function absorbAshRelicInSession(
  session: GameSessionState,
  relicId: string,
  relicCatalog: RelicCatalog,
  options: {
    readonly questCatalog?: QuestCatalog;
    readonly itemCatalog?: ItemCatalog;
    readonly factionCatalog?: FactionCatalog;
    readonly zoneCatalog?: ZoneCatalog;
  } = {}
): SessionResult<{
  readonly session: GameSessionState;
  readonly relic: AshRelicDefinition;
  readonly corruptionBefore: number;
  readonly corruptionAfter: number;
  readonly tierBefore: AshCorruptionTier;
  readonly tierAfter: AshCorruptionTier;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot absorb a relic while defeated.");
  }
  const relic = Object.hasOwn(relicCatalog.byId, relicId)
    ? relicCatalog.byId[relicId]
    : undefined;
  if (!relic) {
    return fail("RELIC_NOT_FOUND", `Unknown Ash Relic "${relicId}".`);
  }
  if (relic.zoneId !== session.zoneId) {
    return fail(
      "RELIC_WRONG_ZONE",
      `${relic.name} is not in the current zone.`
    );
  }
  if (getRelicResolution(session, relicId) !== "unclaimed") {
    return fail(
      "RELIC_ALREADY_RESOLVED",
      `${relic.name} has already been resolved.`
    );
  }
  const player = session.combat.units.find(
    (u) => u.isPlayer === true && u.hp > 0
  );
  if (!player) {
    return fail("UNIT_DEAD", "Living player unit not found.");
  }
  if (
    manhattanDistance(player.position, relic.position) > RELIC_INTERACT_RANGE &&
    session.activeRelicId !== relicId
  ) {
    return fail("OUT_OF_RANGE", `Move closer to ${relic.name} to absorb it.`);
  }

  let nextAttributes = { ...session.attributes };
  let nextSkills: Record<string, number> = { ...session.skills };
  let nextUnits = session.combat.units.map((u) => ({ ...u }));
  let nextBinding = session.combat.bindingState;

  const reward = relic.absorbReward;

  let totalBreathBonus = reward.maxSoulBreathBonus ?? 0;
  let totalHpBonus = 0;
  let totalAttackBonus = reward.attackDamageBonus ?? 0;
  let totalSpellBonus = reward.spellDamageBonus ?? 0;

  if (reward.attribute && (reward.attributeBonus ?? 1) > 0) {
    const key: AttributeKey = reward.attribute;
    const pts = reward.attributeBonus ?? 1;
    nextAttributes = {
      ...nextAttributes,
      [key]: nextAttributes[key] + pts,
    };
    if (key === "vitality") {
      totalHpBonus += pts * VITALITY_HP_PER_POINT;
    } else if (key === "soulBreath") {
      totalBreathBonus += pts * SOUL_BREATH_PER_POINT;
    } else if (key === "power") {
      totalAttackBonus += pts * POWER_DAMAGE_PER_POINT;
    } else if (key === "guile") {
      const baseMech =
        typeof nextSkills.mechanics === "number" &&
        Number.isFinite(nextSkills.mechanics)
          ? Math.floor(nextSkills.mechanics)
          : BASE_MECHANICS_SKILL +
            getClassMechanicsBonus(session.playerClassId) +
            session.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
      const baseLead =
        typeof nextSkills.leadership === "number" &&
        Number.isFinite(nextSkills.leadership)
          ? Math.floor(nextSkills.leadership)
          : BASE_LEADERSHIP_SKILL +
            getClassLeadershipBonus(session.playerClassId) +
            session.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT;
      nextSkills.mechanics = baseMech + pts * GUILE_MECHANICS_BONUS_PER_POINT;
      nextSkills.leadership =
        baseLead + pts * GUILE_LEADERSHIP_BONUS_PER_POINT;
    }
  }

  if (reward.skillId && (reward.skillBonus ?? 1) > 0) {
    const bonus = reward.skillBonus ?? 1;
    if (reward.skillId === "mechanics") {
      const cur =
        typeof nextSkills.mechanics === "number" &&
        Number.isFinite(nextSkills.mechanics)
          ? Math.floor(nextSkills.mechanics)
          : BASE_MECHANICS_SKILL +
            getClassMechanicsBonus(session.playerClassId) +
            session.attributes.guile * GUILE_MECHANICS_BONUS_PER_POINT;
      nextSkills.mechanics = cur + bonus;
    } else if (reward.skillId === "leadership") {
      const cur =
        typeof nextSkills.leadership === "number" &&
        Number.isFinite(nextSkills.leadership)
          ? Math.floor(nextSkills.leadership)
          : BASE_LEADERSHIP_SKILL +
            getClassLeadershipBonus(session.playerClassId) +
            session.attributes.guile * GUILE_LEADERSHIP_BONUS_PER_POINT;
      nextSkills.leadership = cur + bonus;
    } else if (reward.skillId === "lore") {
      nextSkills.lore = (nextSkills.lore ?? BASE_LORE_SKILL) + bonus;
    } else if (reward.skillId === "persuasion") {
      nextSkills.persuasion =
        (nextSkills.persuasion ?? BASE_PERSUASION_SKILL) + bonus;
    }
  }

  if (totalBreathBonus > 0) {
    const raised = setMaxSoulBreath(
      nextBinding,
      nextBinding.maxSoulBreath + totalBreathBonus
    );
    if (!raised.ok) {
      return raised;
    }
    const effectiveMax = getEffectiveMaxSoulBreath(raised.state);
    const restoreAmt = Math.min(
      totalBreathBonus,
      Math.max(0, effectiveMax - raised.state.currentSoulBreath)
    );
    const restored =
      restoreAmt > 0
        ? restoreSoulBreath(raised.state, restoreAmt)
        : { ok: true as const, state: raised.state };
    nextBinding = restored.ok ? restored.state : raised.state;
  }

  if (totalHpBonus > 0 || totalAttackBonus > 0 || totalSpellBonus > 0) {
    nextUnits = nextUnits.map((u) =>
      u.isPlayer
        ? {
            ...u,
            maxHp: u.maxHp + totalHpBonus,
            hp: u.hp + totalHpBonus,
            bonusDamage: (u.bonusDamage ?? 0) + totalAttackBonus,
            bonusSpellDamage: (u.bonusSpellDamage ?? 0) + totalSpellBonus,
          }
        : u
    );
  }

  const corruptionBefore = session.factions.corruption;
  const tierBefore = getAshCorruptionTier(corruptionBefore);
  const corruptRes = changeCorruption(session.factions, relic.corruptionGain);
  if (!corruptRes.ok) {
    return corruptRes;
  }
  let nextFactions = corruptRes.state;
  const flagged = setWorldFlag(
    nextFactions,
    `relic_absorbed_${relic.id}`,
    true
  );
  if (flagged.ok) {
    nextFactions = flagged.state;
  }

  const corruptionAfter = nextFactions.corruption;
  const tierAfter = getAshCorruptionTier(corruptionAfter);

  const tierNotice =
    tierAfter !== tierBefore
      ? ` Corruption tier shifted to ${formatAshCorruptionTier(tierAfter)}!`
      : "";

  let nextSession: GameSessionState = {
    ...session,
    attributes: nextAttributes,
    skills: nextSkills,
    factions: nextFactions,
    consumedRelics: [...session.consumedRelics, relic.id],
    activeRelicId: null,
    combat: {
      ...session.combat,
      units: nextUnits,
      bindingState: nextBinding,
    },
    log: appendLog(
      session.log,
      `Absorbed ${relic.name}: ${reward.summary} (+${relic.corruptionGain} Corruption -> ${corruptionAfter}).${tierNotice}`
    ),
  };

  if (options.questCatalog) {
    nextSession = evaluateQuests(
      nextSession,
      options.questCatalog,
      options.itemCatalog,
      options.zoneCatalog,
      options.factionCatalog
    ).session;
  }

  return {
    ok: true,
    relic,
    corruptionBefore,
    corruptionAfter,
    tierBefore,
    tierAfter,
    session: nextSession,
  };
}

export function sealAshRelicInSession(
  session: GameSessionState,
  relicId: string,
  relicCatalog: RelicCatalog,
  options: {
    readonly factionCatalog?: FactionCatalog;
    readonly questCatalog?: QuestCatalog;
    readonly itemCatalog?: ItemCatalog;
    readonly zoneCatalog?: ZoneCatalog;
  } = {}
): SessionResult<{
  readonly session: GameSessionState;
  readonly relic: AshRelicDefinition;
  readonly orderDelta: number;
  readonly xpAwarded: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot seal a relic while defeated.");
  }
  const relic = Object.hasOwn(relicCatalog.byId, relicId)
    ? relicCatalog.byId[relicId]
    : undefined;
  if (!relic) {
    return fail("RELIC_NOT_FOUND", `Unknown Ash Relic "${relicId}".`);
  }
  if (relic.zoneId !== session.zoneId) {
    return fail(
      "RELIC_WRONG_ZONE",
      `${relic.name} is not in the current zone.`
    );
  }
  if (getRelicResolution(session, relicId) !== "unclaimed") {
    return fail(
      "RELIC_ALREADY_RESOLVED",
      `${relic.name} has already been resolved.`
    );
  }
  const player = session.combat.units.find(
    (u) => u.isPlayer === true && u.hp > 0
  );
  if (!player) {
    return fail("UNIT_DEAD", "Living player unit not found.");
  }
  if (
    manhattanDistance(player.position, relic.position) > RELIC_INTERACT_RANGE &&
    session.activeRelicId !== relicId
  ) {
    return fail("OUT_OF_RANGE", `Move closer to ${relic.name} to seal it.`);
  }

  const seal = relic.sealReward;
  let nextFactions = session.factions;
  let appliedOrderDelta = 0;

  if (seal.orderAxisDelta !== 0) {
    const orderRes = changeOrderAxis(nextFactions, seal.orderAxisDelta);
    if (orderRes.ok) {
      nextFactions = orderRes.state;
      appliedOrderDelta = orderRes.next - orderRes.previous;
    }
  }

  if (
    seal.factionId &&
    typeof seal.factionRepDelta === "number" &&
    seal.factionRepDelta !== 0 &&
    options.factionCatalog &&
    Object.hasOwn(options.factionCatalog, seal.factionId)
  ) {
    const repRes = changeReputation(
      nextFactions,
      options.factionCatalog,
      seal.factionId,
      seal.factionRepDelta,
      { applyRipple: false }
    );
    if (repRes.ok) {
      nextFactions = repRes.state;
    }
  }

  const flagged = setWorldFlag(nextFactions, `relic_sealed_${relic.id}`, true);
  if (flagged.ok) {
    nextFactions = flagged.state;
  }

  const nextXp = session.xp + seal.xpBonus;
  const leveled = applyLevelUp(session, nextXp, session.combat);

  let nextSession: GameSessionState = {
    ...session,
    xp: nextXp,
    level: leveled.level,
    unspentAttributePoints: leveled.unspentAttributePoints,
    combat: leveled.combat,
    factions: nextFactions,
    sealedRelics: [...session.sealedRelics, relic.id],
    activeRelicId: null,
    log: appendLog(
      session.log,
      `Sealed ${relic.name}: ${seal.summary}.`,
      ...leveled.logEntries
    ),
  };

  if (options.questCatalog) {
    nextSession = evaluateQuests(
      nextSession,
      options.questCatalog,
      options.itemCatalog,
      options.zoneCatalog,
      options.factionCatalog
    ).session;
  }

  return {
    ok: true,
    relic,
    orderDelta: appliedOrderDelta,
    xpAwarded: seal.xpBonus,
    session: nextSession,
  };
}

/**
 * Pure helper confirming a relic tile is reachable from a zone's spawn (used in tests).
 */
export function isRelicTileWalkableInZone(
  grid: GameSessionState["combat"]["grid"],
  relic: Pick<AshRelicDefinition, "position">
): boolean {
  return isWalkable(grid, relic.position);
}
