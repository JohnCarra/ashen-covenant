import { getCombatOutcome } from "./combat";
import {
  MERCHANT_GEAR_IDS,
  MERCHANT_POTION_IDS,
  addItemToInventory,
  getItemQuantity,
  getItemSellValue,
  removeItemFromInventory,
  type ItemCatalog,
  type ItemDefinition,
} from "./items";
import { appendLog, fail, type GameSessionState, type SessionResult } from "./sessionShared";

export interface MerchantStockEntry {
  readonly item: ItemDefinition;
  readonly price: number;
  readonly unlimited: boolean;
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
  itemCatalog: ItemCatalog
): readonly MerchantStockEntry[] {
  const stock: MerchantStockEntry[] = [];
  for (const potionId of MERCHANT_POTION_IDS) {
    if (!Object.hasOwn(itemCatalog, potionId)) continue;
    const item = itemCatalog[potionId];
    stock.push({ item, price: item.value, unlimited: true });
  }
  for (const gearId of MERCHANT_GEAR_IDS) {
    if (!Object.hasOwn(itemCatalog, gearId)) continue;
    if (playerOwnsOrEquipped(session, gearId)) continue;
    const item = itemCatalog[gearId];
    stock.push({ item, price: item.value, unlimited: false });
  }
  return stock;
}

export function buyMerchantItem(
  session: GameSessionState,
  itemId: string,
  itemCatalog: ItemCatalog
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
  const isGear = MERCHANT_GEAR_IDS.includes(itemId);
  if (!isPotion && !isGear) {
    return fail("NOT_FOR_SALE", `${item.name} is not stocked by the merchant.`);
  }
  if (isGear && playerOwnsOrEquipped(session, itemId)) {
    return fail("ALREADY_OWNED", `You already own ${item.name}.`);
  }
  if (!canAffordGold(session, item.value)) {
    return fail(
      "INSUFFICIENT_GOLD",
      `Need ${formatGoldLabel(item.value)} (${formatGoldLabel(session.gold)} carried).`
    );
  }

  return {
    ok: true,
    cost: item.value,
    session: {
      ...session,
      gold: session.gold - item.value,
      inventory: addItemToInventory(session.inventory, itemId, 1),
      log: appendLog(
        session.log,
        `Bought ${item.name} for ${formatGoldLabel(item.value)}.`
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
