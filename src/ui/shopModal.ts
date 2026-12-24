import {
  formatItemBonusSummary,
  getItemSellValue,
  type EquipmentSlot,
  type ItemCatalog,
  type ItemDefinition,
} from "../core/items";
import {
  getMerchantPriceModifier,
  getMerchantStock,
  type GameSessionState,
} from "../core/session";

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
  callbacks: ShopModalCallbacks
): HTMLElement {
  const backdrop = el("div", "modal-backdrop");
  backdrop.onclick = (event) => {
    if (event.target === backdrop) callbacks.onClose();
  };

  const modal = el("div", "modal shop-modal crpg-frame");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Foundry Quartermaster and Camp Supplies");

  const header = el("div", "gear-header");
  const titleWrap = el("div", "gear-title-wrap");
  titleWrap.appendChild(el("h3", "modal-title", "Supply Exchange & Trade"));
  titleWrap.appendChild(
    el(
      "div",
      "shape-meta",
      "Magister Veylan's black-market stock & camp provisions · Sell returns 50% value"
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

  const priceModifier = getMerchantPriceModifier(session);
  const standingTone =
    priceModifier.percentDelta < 0
      ? "shop-standing-discount"
      : priceModifier.percentDelta > 0
        ? "shop-standing-markup"
        : "shop-standing-neutral";
  modal.appendChild(
    el(
      "div",
      `shop-standing-banner ${standingTone}`,
      `Silver Ledger Standing: ${priceModifier.label}`
    )
  );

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
    const stock = getMerchantStock(session, itemCatalog);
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
        const { item, basePrice, price, unlimited } = entry;
        const canAfford = session.gold >= price;
        const row = el("div", "gear-item-row shop-item-row");
        const info = el("div", "gear-item-info");

        const nameRow = el("div", "gear-item-name-row");
        nameRow.appendChild(el("span", "gear-item-name", item.name));
        appendItemTags(nameRow, item);
        if (unlimited) {
          nameRow.appendChild(el("span", "shop-stock-tag", "Unlimited"));
        }
        info.appendChild(nameRow);
        info.appendChild(
          el("div", "gear-item-bonus", formatItemBonusSummary(item))
        );
        info.appendChild(el("div", "shop-item-desc", item.description));

        const actionCol = el("div", "shop-action-col");
        actionCol.appendChild(
          el(
            "span",
            `shop-price${canAfford ? "" : " shop-price-short"}`,
            `${price} Gold`
          )
        );
        if (price !== basePrice) {
          actionCol.appendChild(
            el("span", "shop-price-base", `Base ${basePrice}g`)
          );
        }
        const buyBtn = el("button", "crpg-btn crpg-btn-sm", "Buy");
        buyBtn.type = "button";
        buyBtn.disabled = !isPeaceMode || !canAfford;
        buyBtn.onclick = () => callbacks.onBuy(item.id);
        actionCol.appendChild(buyBtn);

        row.append(info, actionCol);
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
          el("span", "shop-price shop-price-sell", `+${sellValue} Gold`)
        );
        const sellBtn = el("button", "crpg-btn crpg-btn-sm", "Sell 1");
        sellBtn.type = "button";
        sellBtn.disabled = !isPeaceMode;
        sellBtn.onclick = () => callbacks.onSell(item.id);
        actionCol.appendChild(sellBtn);

        row.append(info, actionCol);
        list.appendChild(row);
      }
    }
  }

  modal.appendChild(list);
  backdrop.appendChild(modal);
  return backdrop;
}
