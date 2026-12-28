import type { FactionCatalog } from "../core/factions";
import {
  formatItemBonusSummary,
  getItemSellValue,
  type EquipmentSlot,
  type ItemCatalog,
  type ItemDefinition,
} from "../core/items";
import {
  MERCHANT_FACTION_ID,
  getMerchantPriceModifier,
  getMerchantStock,
  type GameSessionState,
} from "../core/session";
import { getItemIconPath } from "./itemIcons";

export type ShopTab = "buy" | "sell";

export interface ShopModalCallbacks {
  readonly onSwitchTab: (tab: ShopTab) => void;
  readonly onBuy: (itemId: string) => void;
  readonly onSell: (itemId: string) => void;
  readonly onClose: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SLOT_LABELS: Readonly<Record<EquipmentSlot, string>> = {
  weapon: "Weapon",
  armor: "Armor",
  relic: "Relic",
};

function createShopIconBox(item: ItemDefinition): HTMLElement {
  const box = el("div", `shop-item-icon-box inv-tier-border-${item.tier}`);
  const img = document.createElement("img");
  img.className = "shop-item-icon";
  img.src = getItemIconPath(item);
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.decoding = "async";
  img.draggable = false;
  box.appendChild(img);
  return box;
}

function appendItemTags(container: HTMLElement, item: ItemDefinition): void {
  if (item.kind === "reagent") {
    container.appendChild(
      el("span", `gear-tier gear-tier-${item.tier}`, item.tier)
    );
    container.appendChild(el("span", "gear-slot-pill", "Reagent"));
    return;
  }
  if (item.kind === "consumable") {
    const label =
      item.effect.tacticalDamage > 0 || item.effect.applyStatus
        ? "Bomb"
        : "Potion";
    container.appendChild(el("span", "gear-slot-pill", label));
    return;
  }
  container.appendChild(
    el("span", `gear-tier gear-tier-${item.tier}`, item.tier)
  );
  container.appendChild(
    el("span", "gear-slot-pill", SLOT_LABELS[item.slot])
  );
}

export function renderShopModal(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  activeTab: ShopTab,
  callbacks: ShopModalCallbacks,
  merchantFactionId: string = MERCHANT_FACTION_ID,
  factionCatalog?: FactionCatalog
): HTMLElement {
  const backdrop = el("div", "modal-backdrop");
  backdrop.onclick = (event) => {
    if (event.target === backdrop) callbacks.onClose();
  };

  const modal = el("div", "modal shop-modal crpg-frame");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Foundry Quartermaster and Camp Supplies");

  const factionName =
    factionCatalog && Object.hasOwn(factionCatalog, merchantFactionId)
      ? factionCatalog[merchantFactionId].name
      : merchantFactionId
          .split("_")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(" ");

  const header = el("div", "gear-header");
  const titleWrap = el("div", "gear-title-wrap");
  titleWrap.appendChild(el("h3", "modal-title", "Supply Exchange & Trade"));
  titleWrap.appendChild(
    el(
      "div",
      "shape-meta",
      `${factionName} provisions & faction stock · Sell returns 50% value`
    )
  );

  const headerRight = el("div", "shop-header-right");
  headerRight.appendChild(
    el("span", "shop-gold-pill", `${session.gold} Gold`)
  );
  const closeBtn = el("button", "crpg-btn crpg-btn-sm", "Close [Esc]");
  closeBtn.type = "button";
  closeBtn.onclick = callbacks.onClose;
  headerRight.appendChild(closeBtn);
  header.append(titleWrap, headerRight);
  modal.appendChild(header);

  const isPeaceMode = session.mode === "exploration";
  if (!isPeaceMode) {
    modal.appendChild(
      el(
        "div",
        "shop-warning",
        "Trading is locked during Combat Mode. Return to Peace Mode to buy or sell supplies."
      )
    );
  }

  const priceModifier = getMerchantPriceModifier(session, merchantFactionId);
  const standingTone = priceModifier.refusesTrade
    ? "shop-standing-hostile"
    : priceModifier.percentDelta < 0
      ? "shop-standing-discount"
      : priceModifier.percentDelta > 0
        ? "shop-standing-markup"
        : "shop-standing-neutral";
  modal.appendChild(
    el(
      "div",
      `shop-standing-banner ${standingTone}`,
      `${factionName} Standing: ${priceModifier.label}`
    )
  );

  if (priceModifier.refusesTrade) {
    modal.appendChild(
      el(
        "div",
        "shop-warning",
        `You are Hostile with ${factionName}. Their quartermaster refuses all trade.`
      )
    );
  }

  const tabs = el("div", "shop-tabs");
  const buyTabBtn = el(
    "button",
    `crpg-btn crpg-btn-sm shop-tab-btn${activeTab === "buy" ? " btn-active" : ""}`,
    "Buy Supplies"
  );
  buyTabBtn.type = "button";
  buyTabBtn.onclick = () => callbacks.onSwitchTab("buy");

  const sellTabBtn = el(
    "button",
    `crpg-btn crpg-btn-sm shop-tab-btn${activeTab === "sell" ? " btn-active" : ""}`,
    "Sell Carried Items"
  );
  sellTabBtn.type = "button";
  sellTabBtn.onclick = () => callbacks.onSwitchTab("sell");

  tabs.append(buyTabBtn, sellTabBtn);
  modal.appendChild(tabs);

  const list = el("div", "shop-list");

  if (activeTab === "buy") {
    const stock = getMerchantStock(session, itemCatalog, merchantFactionId);
    if (stock.length === 0) {
      list.appendChild(
        el(
          "div",
          "gear-empty-slot",
          "You already own every item currently in stock."
        )
      );
    } else {
      for (const entry of stock) {
        const { item, basePrice, price, unlimited, lockedReason } = entry;
        const canAfford = session.gold >= price;
        const row = el(
          "div",
          `gear-item-row shop-item-row${lockedReason ? " shop-item-locked" : ""}`
        );
        const iconBox = createShopIconBox(item);
        const info = el("div", "gear-item-info");

        const nameRow = el("div", "gear-item-name-row");
        nameRow.appendChild(el("span", "gear-item-name", item.name));
        appendItemTags(nameRow, item);
        if (unlimited) {
          nameRow.appendChild(el("span", "shop-stock-tag", "Unlimited"));
        }
        if (entry.requiredFactionId) {
          const gateText = entry.requiresAllegiance
            ? `${factionName} Sworn`
            : `${factionName} ${entry.minStanding ?? 15}+`;
          nameRow.appendChild(
            el(
              "span",
              `shop-faction-tag${lockedReason ? " shop-faction-tag-locked" : ""}`,
              gateText
            )
          );
        }
        info.appendChild(nameRow);
        info.appendChild(
          el("div", "gear-item-bonus", formatItemBonusSummary(item))
        );
        info.appendChild(el("div", "shop-item-desc", item.description));
        if (lockedReason) {
          info.appendChild(el("div", "forge-reason", lockedReason));
        }

        const actionCol = el("div", "shop-action-col");
        actionCol.appendChild(
          el(
            "span",
            `shop-price${canAfford && !lockedReason ? "" : " shop-price-short"}`,
            `${price} Gold`
          )
        );
        if (price !== basePrice) {
          actionCol.appendChild(
            el("span", "shop-price-base", `Base ${basePrice}g`)
          );
        }
        const buyBtn = el(
          "button",
          "crpg-btn crpg-btn-sm",
          lockedReason ? "Locked" : "Buy"
        );
        buyBtn.type = "button";
        buyBtn.disabled =
          !isPeaceMode ||
          !canAfford ||
          priceModifier.refusesTrade ||
          lockedReason !== null;
        buyBtn.onclick = () => callbacks.onBuy(item.id);
        actionCol.appendChild(buyBtn);

        row.append(iconBox, info, actionCol);
        list.appendChild(row);
      }
    }
  } else {
    const carried = session.inventory.filter(
      (entry) => entry.quantity > 0 && Object.hasOwn(itemCatalog, entry.itemId)
    );
    if (carried.length === 0) {
      list.appendChild(
        el(
          "div",
          "gear-empty-slot",
          "No unequipped items in your pack. Unequip gear in Character & Gear [I] to sell it."
        )
      );
    } else {
      for (const entry of carried) {
        const item = itemCatalog[entry.itemId];
        const sellValue = getItemSellValue(item);
        const row = el("div", "gear-item-row shop-item-row");
        const iconBox = createShopIconBox(item);
        const info = el("div", "gear-item-info");

        const nameRow = el("div", "gear-item-name-row");
        nameRow.appendChild(
          el(
            "span",
            "gear-item-name",
            entry.quantity > 1 ? `${item.name} ×${entry.quantity}` : item.name
          )
        );
        appendItemTags(nameRow, item);
        info.appendChild(nameRow);
        info.appendChild(
          el("div", "gear-item-bonus", formatItemBonusSummary(item))
        );

        const actionCol = el("div", "shop-action-col");
        actionCol.appendChild(
          el(
            "span",
            "shop-price shop-price-sell",
            `+${sellValue} Gold`
          )
        );
        const sellBtn = el("button", "crpg-btn crpg-btn-sm", "Sell 1");
        sellBtn.type = "button";
        sellBtn.disabled = !isPeaceMode || priceModifier.refusesTrade;
        sellBtn.onclick = () => callbacks.onSell(item.id);
        actionCol.appendChild(sellBtn);

        row.append(iconBox, info, actionCol);
        list.appendChild(row);
      }
    }
  }

  modal.appendChild(list);
  backdrop.appendChild(modal);
  return backdrop;
}
