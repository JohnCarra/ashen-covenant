import { getCombatOutcome } from "./combat";
import {
  MAJOR_FACTION_IDS,
  formatReputationTier,
  getFactionVendorTerms,
  getReputationTier,
  getStandingTier,
  type ReputationTier,
  type StandingTier,
} from "./factions";
import {
  MERCHANT_GEAR_IDS,
  MERCHANT_POTION_IDS,
  MERCHANT_REAGENT_IDS,
  addItemToInventory,
  getItemQuantity,
  getItemSellValue,
  removeItemFromInventory,
  type ItemCatalog,
  type ItemDefinition,
} from "./items";
import {
  appendLog,
  fail,
  type GameSessionState,
  type SessionResult,
} from "./sessionShared";

export const MERCHANT_FACTION_ID = "silver_ledger";

export interface FactionGatedStockRule {
  readonly itemId: string;
  readonly minStanding: number;
  readonly requiresAllegiance?: boolean;
  readonly unlimited?: boolean;
}

export const FACTION_GATED_STOCK: Readonly<
  Record<string, readonly FactionGatedStockRule[]>
> = Object.freeze({
  iron_covenant: Object.freeze([
    { itemId: "wardens_cuirass", minStanding: 15 },
    { itemId: "sunforged_halberd", minStanding: 50, requiresAllegiance: true },
  ]),
  ashbound: Object.freeze([
    { itemId: "concussion_bomb", minStanding: 15, unlimited: true },
    { itemId: "cinderwood_brigandine", minStanding: 50, requiresAllegiance: true },
  ]),
  free_artificers: Object.freeze([
    { itemId: "runed_band", minStanding: 15, unlimited: true },
    {
      itemId: "outlands_binding_prism",
      minStanding: 50,
      requiresAllegiance: true,
    },
  ]),
});

export interface MerchantPriceModifier {
  readonly factionId: string;
  readonly standingTier: StandingTier;
  readonly reputationTier: ReputationTier;
  readonly multiplier: number;
  readonly percentDelta: number;
  readonly refusesTrade: boolean;
  readonly label: string;
}

export interface MerchantStockEntry {
  readonly item: ItemDefinition;
  readonly basePrice: number;
  readonly price: number;
  readonly unlimited: boolean;
  readonly requiredFactionId?: string;
  readonly minStanding?: number;
  readonly requiresAllegiance?: boolean;
  readonly lockedReason: string | null;
}

function isMajorFactionId(factionId: string): boolean {
  return (MAJOR_FACTION_IDS as readonly string[]).includes(factionId);
}

export function getMerchantPriceModifier(
  session: GameSessionState,
  merchantFactionId: string = MERCHANT_FACTION_ID
): MerchantPriceModifier {
  const standing = session.factions.standings[merchantFactionId];
  if (!standing) {
    return {
      factionId: merchantFactionId,
      standingTier: "neutral",
      reputationTier: "neutral",
      multiplier: 1,
      percentDelta: 0,
      refusesTrade: false,
      label: "Standard Guild Rates",
    };
  }

  if (isMajorFactionId(merchantFactionId)) {
    const terms = getFactionVendorTerms(session.factions, merchantFactionId);
    const standingTier: StandingTier =
      terms.tier === "trusted"
        ? "friendly"
        : terms.tier === "suspicious"
          ? "unfriendly"
          : terms.tier;
    return {
      factionId: merchantFactionId,
      standingTier,
      reputationTier: terms.tier,
      multiplier: terms.multiplier,
      percentDelta: terms.percentDelta,
      refusesTrade: terms.refusesService,
      label: terms.label,
    };
  }

  const tier: StandingTier = standing.hostile
    ? "hostile"
    : getStandingTier(standing.reputation);
  const reputationTier = getReputationTier(
    standing.reputation,
    standing.hostile
  );

  switch (tier) {
    case "allied":
      return {
        factionId: merchantFactionId,
        standingTier: "allied",
        reputationTier,
        multiplier: 0.85,
        percentDelta: -15,
        refusesTrade: false,
        label: "Allied Discount (-15%)",
      };
    case "friendly":
      return {
        factionId: merchantFactionId,
        standingTier: "friendly",
        reputationTier,
        multiplier: 0.9,
        percentDelta: -10,
        refusesTrade: false,
        label: "Friendly Discount (-10%)",
      };
    case "unfriendly":
      return {
        factionId: merchantFactionId,
        standingTier: "unfriendly",
        reputationTier,
        multiplier: 1.1,
        percentDelta: 10,
        refusesTrade: false,
        label: "Unfriendly Markup (+10%)",
      };
    case "hostile":
      return {
        factionId: merchantFactionId,
        standingTier: "hostile",
        reputationTier,
        multiplier: 1.15,
        percentDelta: 15,
        refusesTrade: false,
        label: "Hostile Markup (+15%)",
      };
    case "neutral":
    default:
      return {
        factionId: merchantFactionId,
        standingTier: "neutral",
        reputationTier,
        multiplier: 1,
        percentDelta: 0,
        refusesTrade: false,
        label: "Standard Guild Rates",
      };
  }
}

export function getMerchantBuyPrice(
  baseValue: number,
  modifier: Pick<MerchantPriceModifier, "multiplier">
): number {
  const safeBase = Number.isFinite(baseValue)
    ? Math.max(0, Math.floor(baseValue))
    : 0;
  if (safeBase === 0) return 0;
  return Math.max(1, Math.round(safeBase * modifier.multiplier));
}

export function canAffordGold(session: GameSessionState, cost: number): boolean {
  return Number.isFinite(cost) && cost >= 0 && session.gold >= cost;
}

export function formatGoldLabel(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return `${safe} Gold`;
}

function playerOwnsOrEquipped(
  session: GameSessionState,
  itemId: string
): boolean {
  if (getItemQuantity(session.inventory, itemId) > 0) {
    return true;
  }
  return (
    session.equippedItemIds.weapon === itemId ||
    session.equippedItemIds.armor === itemId ||
    session.equippedItemIds.relic === itemId
  );
}

function evaluateGatedStockRule(
  session: GameSessionState,
  factionId: string,
  rule: FactionGatedStockRule
): string | null {
  const standing = session.factions.standings[factionId];
  const rep = standing?.reputation ?? 0;
  const hostile = standing?.hostile === true;
  const factionLabel = factionId.replace(/_/g, " ");
  if (hostile) {
    return `Hostile with ${factionLabel}.`;
  }
  if (rep < rule.minStanding) {
    const reqTier = formatReputationTier(getReputationTier(rule.minStanding));
    return `Requires ${reqTier} (${rule.minStanding}+) standing.`;
  }
  if (rule.requiresAllegiance && session.factions.allegiance !== factionId) {
    return `Requires sworn allegiance.`;
  }
  return null;
}

export function getMerchantStock(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  merchantFactionId: string = MERCHANT_FACTION_ID
): readonly MerchantStockEntry[] {
  const modifier = getMerchantPriceModifier(session, merchantFactionId);
  const stock: MerchantStockEntry[] = [];
  const seenIds = new Set<string>();

  for (const potionId of MERCHANT_POTION_IDS) {
    if (!Object.hasOwn(itemCatalog, potionId)) continue;
    const item = itemCatalog[potionId];
    seenIds.add(potionId);
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: true,
      lockedReason: modifier.refusesTrade ? modifier.label : null,
    });
  }
  for (const reagentId of MERCHANT_REAGENT_IDS) {
    if (!Object.hasOwn(itemCatalog, reagentId)) continue;
    const item = itemCatalog[reagentId];
    seenIds.add(reagentId);
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: true,
      lockedReason: modifier.refusesTrade ? modifier.label : null,
    });
  }
  for (const gearId of MERCHANT_GEAR_IDS) {
    if (!Object.hasOwn(itemCatalog, gearId)) continue;
    if (playerOwnsOrEquipped(session, gearId)) continue;
    const item = itemCatalog[gearId];
    seenIds.add(gearId);
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: false,
      lockedReason: modifier.refusesTrade ? modifier.label : null,
    });
  }

  const gatedRules = FACTION_GATED_STOCK[merchantFactionId] ?? [];
  for (const rule of gatedRules) {
    if (seenIds.has(rule.itemId) || !Object.hasOwn(itemCatalog, rule.itemId)) {
      continue;
    }
    if (!rule.unlimited && playerOwnsOrEquipped(session, rule.itemId)) {
      continue;
    }
    const item = itemCatalog[rule.itemId];
    const gateReason = modifier.refusesTrade
      ? modifier.label
      : evaluateGatedStockRule(session, merchantFactionId, rule);
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: Boolean(rule.unlimited),
      requiredFactionId: merchantFactionId,
      minStanding: rule.minStanding,
      requiresAllegiance: rule.requiresAllegiance,
      lockedReason: gateReason,
    });
  }

  return stock;
}

export function buyMerchantItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog,
  merchantFactionId: string = MERCHANT_FACTION_ID
): SessionResult<{
  readonly session: GameSessionState;
  readonly cost: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot trade while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail("NOT_EXPLORATION_MODE", "Trading is only available in Peace Mode.");
  }

  const modifier = getMerchantPriceModifier(session, merchantFactionId);
  if (modifier.refusesTrade) {
    return fail(
      "FACTION_HOSTILE",
      "This quartermaster refuses to trade with an enemy of their faction."
    );
  }

  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  const isPotion = MERCHANT_POTION_IDS.includes(itemId);
  const isReagent = MERCHANT_REAGENT_IDS.includes(itemId);
  const isGear = MERCHANT_GEAR_IDS.includes(itemId);
  const gatedRule = (FACTION_GATED_STOCK[merchantFactionId] ?? []).find(
    (entry) => entry.itemId === itemId
  );

  if (!isPotion && !isReagent && !isGear && !gatedRule) {
    return fail("NOT_FOR_SALE", `${item.name} is not stocked by the merchant.`);
  }
  if (gatedRule) {
    const lockedReason = evaluateGatedStockRule(
      session,
      merchantFactionId,
      gatedRule
    );
    if (lockedReason !== null) {
      return fail(
        "FACTION_STANDING_REQUIRED",
        `${item.name} is faction-restricted: ${lockedReason}`
      );
    }
    if (!gatedRule.unlimited && playerOwnsOrEquipped(session, itemId)) {
      return fail("ALREADY_OWNED", `You already own ${item.name}.`);
    }
  } else if (isGear && playerOwnsOrEquipped(session, itemId)) {
    return fail("ALREADY_OWNED", `You already own ${item.name}.`);
  }

  const finalCost = getMerchantBuyPrice(item.value, modifier);
  if (!canAffordGold(session, finalCost)) {
    return fail(
      "INSUFFICIENT_GOLD",
      `Need ${formatGoldLabel(finalCost)} (${formatGoldLabel(session.gold)} carried).`
    );
  }

  return {
    ok: true,
    cost: finalCost,
    session: {
      ...session,
      gold: session.gold - finalCost,
      inventory: addItemToInventory(session.inventory, itemId, 1),
      log: appendLog(
        session.log,
        `Bought ${item.name} for ${formatGoldLabel(finalCost)}.`
      ),
    },
  };
}

export function sellInventoryItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog,
  merchantFactionId: string = MERCHANT_FACTION_ID
): SessionResult<{
  readonly session: GameSessionState;
  readonly goldEarned: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot trade while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail("NOT_EXPLORATION_MODE", "Trading is only available in Peace Mode.");
  }

  const modifier = getMerchantPriceModifier(session, merchantFactionId);
  if (modifier.refusesTrade) {
    return fail(
      "FACTION_HOSTILE",
      "This quartermaster refuses to trade with an enemy of their faction."
    );
  }

  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  if (getItemQuantity(session.inventory, itemId) <= 0) {
    const isEquipped =
      session.equippedItemIds.weapon === itemId ||
      session.equippedItemIds.armor === itemId ||
      session.equippedItemIds.relic === itemId;
    return isEquipped
      ? fail("ITEM_EQUIPPED", `Unequip ${item.name} before selling it.`)
      : fail("ITEM_NOT_OWNED", `You do not carry ${item.name}.`);
  }

  const goldEarned = getItemSellValue(item);
  return {
    ok: true,
    goldEarned,
    session: {
      ...session,
      gold: session.gold + goldEarned,
      inventory: removeItemFromInventory(session.inventory, itemId, 1),
      log: appendLog(
        session.log,
        `Sold ${item.name} for ${formatGoldLabel(goldEarned)}.`
      ),
    },
  };
}
