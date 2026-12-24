import { getCombatOutcome } from "./combat";
import { getStandingTier, type StandingTier } from "./factions";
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
import { appendLog, fail, type GameSessionState, type SessionResult } from "./sessionShared";

export const MERCHANT_FACTION_ID = "silver_ledger";

export interface MerchantPriceModifier {
  readonly factionId: string;
  readonly standingTier: StandingTier;
  readonly multiplier: number;
  readonly percentDelta: number;
  readonly label: string;
}

export interface MerchantStockEntry {
  readonly item: ItemDefinition;
  readonly basePrice: number;
  readonly price: number;
  readonly unlimited: boolean;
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
      multiplier: 1,
      percentDelta: 0,
      label: "Standard Guild Rates",
    };
  }

  const tier: StandingTier = standing.hostile
    ? "hostile"
    : getStandingTier(standing.reputation);

  switch (tier) {
    case "allied":
      return {
        factionId: merchantFactionId,
        standingTier: "allied",
        multiplier: 0.85,
        percentDelta: -15,
        label: "Allied Discount (-15%)",
      };
    case "friendly":
      return {
        factionId: merchantFactionId,
        standingTier: "friendly",
        multiplier: 0.9,
        percentDelta: -10,
        label: "Friendly Discount (-10%)",
      };
    case "unfriendly":
      return {
        factionId: merchantFactionId,
        standingTier: "unfriendly",
        multiplier: 1.1,
        percentDelta: 10,
        label: "Unfriendly Markup (+10%)",
      };
    case "hostile":
      return {
        factionId: merchantFactionId,
        standingTier: "hostile",
        multiplier: 1.15,
        percentDelta: 15,
        label: "Hostile Markup (+15%)",
      };
    case "neutral":
    default:
      return {
        factionId: merchantFactionId,
        standingTier: "neutral",
        multiplier: 1,
        percentDelta: 0,
        label: "Standard Guild Rates",
      };
  }
}

export function getMerchantBuyPrice(
  baseValue: number,
  modifier: Pick<MerchantPriceModifier, "multiplier">
): number {
  const safeBase = Number.isFinite(baseValue) ? Math.max(0, Math.floor(baseValue)) : 0;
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

export function getMerchantStock(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  merchantFactionId: string = MERCHANT_FACTION_ID
): readonly MerchantStockEntry[] {
  const modifier = getMerchantPriceModifier(session, merchantFactionId);
  const stock: MerchantStockEntry[] = [];
  for (const potionId of MERCHANT_POTION_IDS) {
    if (!Object.hasOwn(itemCatalog, potionId)) continue;
    const item = itemCatalog[potionId];
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: true,
    });
  }
  for (const reagentId of MERCHANT_REAGENT_IDS) {
    if (!Object.hasOwn(itemCatalog, reagentId)) continue;
    const item = itemCatalog[reagentId];
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: true,
    });
  }
  for (const gearId of MERCHANT_GEAR_IDS) {
    if (!Object.hasOwn(itemCatalog, gearId)) continue;
    if (playerOwnsOrEquipped(session, gearId)) continue;
    const item = itemCatalog[gearId];
    stock.push({
      item,
      basePrice: item.value,
      price: getMerchantBuyPrice(item.value, modifier),
      unlimited: false,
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
  if (!Object.hasOwn(itemCatalog, itemId)) {
    return fail("UNKNOWN_ITEM", `Unknown item "${itemId}".`);
  }
  const item = itemCatalog[itemId];
  const isPotion = MERCHANT_POTION_IDS.includes(itemId);
  const isReagent = MERCHANT_REAGENT_IDS.includes(itemId);
  const isGear = MERCHANT_GEAR_IDS.includes(itemId);
  if (!isPotion && !isReagent && !isGear) {
    return fail("NOT_FOR_SALE", `${item.name} is not stocked by the merchant.`);
  }
  if (isGear && playerOwnsOrEquipped(session, itemId)) {
    return fail("ALREADY_OWNED", `You already own ${item.name}.`);
  }

  const modifier = getMerchantPriceModifier(session, merchantFactionId);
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
  itemCatalog: ItemCatalog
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
