import {
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
} from "../core/binding";
import type { AttributeKey } from "../core/classes";
import { getCombatOutcome } from "../core/combat";
import {
  EQUIPMENT_SLOTS,
  formatItemBonusSummary,
  getItemQuantity,
  getXpThresholdForLevel,
  type EquipmentItem,
  type EquipmentSlot,
  type ItemCatalog,
} from "../core/items";
import type { GameSessionState } from "../core/session";

export interface InventoryModalCallbacks {
  readonly onClose: () => void;
  readonly onOpenShop: () => void;
  readonly onSpendAttribute: (key: AttributeKey) => void;
  readonly onEquipItem: (itemId: string) => void;
  readonly onUnequipSlot: (slot: EquipmentSlot) => void;
  readonly onUsePotion: (itemId: string) => void;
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

const ATTRIBUTE_ROWS: readonly {
  readonly key: AttributeKey;
  readonly label: string;
  readonly effect: string;
}[] = [
  { key: "vitality", label: "Vitality", effect: "+15 Max HP" },
  { key: "soulBreath", label: "Soul-Breath", effect: "+20 Max Breath" },
  { key: "power", label: "Power", effect: "+2 Attack & Spell Damage" },
  { key: "guile", label: "Guile", effect: "+2 Persuasion & Lore" },
];

export function renderInventoryModal(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  callbacks: InventoryModalCallbacks
): HTMLElement {
  const backdrop = el("div", "modal-backdrop");
  backdrop.onclick = (event) => {
    if (event.target === backdrop) callbacks.onClose();
  };

  const modal = el("div", "modal gear-modal crpg-frame");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", "Character and Gear");

  const header = el("div", "gear-header");
  const player = session.combat.units.find((u) => u.isPlayer === true);
  const titleWrap = el("div", "gear-title-wrap");
  titleWrap.appendChild(
    el(
      "h3",
      "modal-title",
      `${player?.name ?? session.playerClassName} — Character & Gear`
    )
  );
  titleWrap.appendChild(
    el("div", "shape-meta", `${session.playerClassName} · Level ${session.level}`)
  );
  const headerRight = el("div", "shop-header-right");
  const goldBtn = el(
    "button",
    "crpg-btn crpg-btn-sm gold-pill-btn",
    `${session.gold} Gold · Trade`
  );
  goldBtn.type = "button";
  goldBtn.disabled = session.mode !== "exploration";
  goldBtn.title = "Open Supply Exchange & Trade (Peace Mode only)";
  goldBtn.onclick = callbacks.onOpenShop;

  const closeBtn = el("button", "crpg-btn crpg-btn-sm", "Close [I]");
  closeBtn.type = "button";
  closeBtn.onclick = callbacks.onClose;
  headerRight.append(goldBtn, closeBtn);
  header.append(titleWrap, headerRight);
  modal.appendChild(header);

  // XP progress bar
  const curThreshold = getXpThresholdForLevel(session.level);
  const nextThreshold = getXpThresholdForLevel(session.level + 1);
  const span = Math.max(1, nextThreshold - curThreshold);
  const pct = Math.max(
    0,
    Math.min(100, ((session.xp - curThreshold) / span) * 100)
  );

  const xpBlock = el("div", "gear-xp-block");
  const xpMeta = el("div", "gear-xp-meta");
  xpMeta.appendChild(el("span", "gear-xp-level", `Level ${session.level}`));
  xpMeta.appendChild(
    el(
      "span",
      "gear-xp-text",
      `${session.xp} / ${nextThreshold} XP (${Math.max(0, nextThreshold - session.xp)} to Lv ${session.level + 1})`
    )
  );
  const xpTrack = el("div", "gear-xp-track");
  const xpFill = el("div", "gear-xp-fill");
  xpFill.style.width = `${pct}%`;
  xpTrack.appendChild(xpFill);
  xpBlock.append(xpMeta, xpTrack);
  modal.appendChild(xpBlock);

  // Stat snapshot (plain English only)
  const binding = session.combat.bindingState;
  const reserved = getReservedSoulBreath(binding);
  const effectiveMax = getEffectiveMaxSoulBreath(binding);
  const statStrip = el("div", "gear-stat-strip");
  const stats = [
    ["HP", `${player?.hp ?? 0}/${player?.maxHp ?? 0}`],
    [
      "Breath",
      reserved > 0
        ? `${binding.currentSoulBreath}/${effectiveMax} (${reserved} locked)`
        : `${binding.currentSoulBreath}/${binding.maxSoulBreath}`,
    ],
    ["Armor", String(player?.armor ?? 0)],
    ["Damage Bonus", `+${player?.bonusDamage ?? 0}`],
    ["Gold", `${session.gold}g`],
    ["Breath/Turn", `+${session.combatBreathRegen}`],
    ["Persuasion", String(session.skills.persuasion ?? 0)],
    ["Lore", String(session.skills.lore ?? 0)],
  ];
  for (const [label, value] of stats) {
    const chip = el("div", "gear-stat-chip");
    chip.appendChild(el("span", "gear-stat-label", label));
    chip.appendChild(el("span", "gear-stat-value", value));
    statStrip.appendChild(chip);
  }
  modal.appendChild(statStrip);

  const outcome = getCombatOutcome(session.combat);
  const playerAlive = Boolean(player && player.hp > 0);
  const grid = el("div", "gear-grid");

  // Left column: Attributes + Potions
  const leftCol = el("div", "gear-col");

  const attrSection = el("div", "gear-section");
  const attrHead = el("div", "gear-section-head");
  attrHead.appendChild(el("span", "gear-section-title", "Attributes"));
  attrHead.appendChild(
    el(
      "span",
      `gear-points-pill${session.unspentAttributePoints > 0 ? " gear-points-active" : ""}`,
      session.unspentAttributePoints > 0
        ? `${session.unspentAttributePoints} Unspent`
        : "0 Unspent"
    )
  );
  attrSection.appendChild(attrHead);

  for (const row of ATTRIBUTE_ROWS) {
    const line = el("div", "gear-attr-row");
    const info = el("div", "gear-attr-info");
    info.appendChild(el("span", "gear-attr-name", row.label));
    info.appendChild(el("span", "gear-attr-effect", row.effect));
    const controls = el("div", "gear-attr-controls");
    controls.appendChild(
      el("span", "gear-attr-val", String(session.attributes[row.key]))
    );
    const plusBtn = el("button", "crpg-btn crpg-btn-sm gear-plus-btn", "+");
    plusBtn.type = "button";
    plusBtn.disabled = !playerAlive || session.unspentAttributePoints <= 0;
    plusBtn.setAttribute("aria-label", `Spend point on ${row.label}`);
    plusBtn.onclick = () => callbacks.onSpendAttribute(row.key);
    controls.appendChild(plusBtn);
    line.append(info, controls);
    attrSection.appendChild(line);
  }
  leftCol.appendChild(attrSection);

  // Potions section
  const potionSection = el("div", "gear-section");
  potionSection.appendChild(
    el("div", "gear-section-title", "Potions & Consumables")
  );
  const potionIds = ["crimson_draught", "aether_vial"];
  for (const potionId of potionIds) {
    const def = itemCatalog[potionId];
    if (!def || def.kind !== "consumable") continue;
    const qty = getItemQuantity(session.inventory, potionId);
    const apCost =
      session.mode === "combat"
        ? def.effect.combatApCost
        : def.effect.explorationApCost;
    const canDrink =
      qty > 0 &&
      playerAlive &&
      (session.mode !== "combat" ||
        (outcome === "ongoing" &&
          session.combat.activeSide === "player" &&
          (player?.currentAp ?? 0) >= apCost));

    const pRow = el("div", "gear-item-row");
    const pInfo = el("div", "gear-item-info");
    pInfo.appendChild(el("div", "gear-item-name", `${def.name} ×${qty}`));
    pInfo.appendChild(
      el("div", "gear-item-bonus", formatItemBonusSummary(def))
    );
    const drinkBtn = el("button", "crpg-btn crpg-btn-sm", "Drink");
    drinkBtn.type = "button";
    drinkBtn.disabled = !canDrink;
    drinkBtn.onclick = () => callbacks.onUsePotion(potionId);
    pRow.append(pInfo, drinkBtn);
    potionSection.appendChild(pRow);
  }
  leftCol.appendChild(potionSection);

  // Right column: Equipped Slots + Carried Gear
  const rightCol = el("div", "gear-col");

  const equippedSection = el("div", "gear-section");
  equippedSection.appendChild(el("div", "gear-section-title", "Equipped Gear"));
  for (const slot of EQUIPMENT_SLOTS) {
    const itemId = session.equippedItemIds[slot];
    const itemDef =
      itemId && Object.hasOwn(itemCatalog, itemId) ? itemCatalog[itemId] : null;
    const slotCard = el("div", "gear-slot-row");
    const left = el("div", "gear-item-info");
    left.appendChild(el("div", "gear-slot-label", SLOT_LABELS[slot]));

    if (itemDef && itemDef.kind === "equipment") {
      const nameRow = el("div", "gear-item-name-row");
      nameRow.appendChild(el("span", "gear-item-name", itemDef.name));
      nameRow.appendChild(
        el("span", `gear-tier gear-tier-${itemDef.tier}`, itemDef.tier)
      );
      left.appendChild(nameRow);
      left.appendChild(
        el("div", "gear-item-bonus", formatItemBonusSummary(itemDef))
      );
      const unequipBtn = el("button", "crpg-btn crpg-btn-sm", "Unequip");
      unequipBtn.type = "button";
      unequipBtn.disabled = !playerAlive;
      unequipBtn.onclick = () => callbacks.onUnequipSlot(slot);
      slotCard.append(left, unequipBtn);
    } else {
      left.appendChild(el("div", "gear-empty-slot", "Empty slot"));
      slotCard.appendChild(left);
    }
    equippedSection.appendChild(slotCard);
  }
  rightCol.appendChild(equippedSection);

  const bagSection = el("div", "gear-section");
  bagSection.appendChild(el("div", "gear-section-title", "Carried Gear"));
  const carriedGear: { readonly item: EquipmentItem; readonly qty: number }[] = [];
  for (const entry of session.inventory) {
    const def = itemCatalog[entry.itemId];
    if (def && def.kind === "equipment" && entry.quantity > 0) {
      carriedGear.push({ item: def, qty: entry.quantity });
    }
  }

  if (carriedGear.length === 0) {
    bagSection.appendChild(
      el(
        "div",
        "gear-empty-slot",
        "No spare gear carried. Loot chests or defeat guards to find equipment."
      )
    );
  } else {
    for (const { item, qty } of carriedGear) {
      const row = el("div", "gear-item-row");
      const info = el("div", "gear-item-info");
      const nameRow = el("div", "gear-item-name-row");
      nameRow.appendChild(
        el("span", "gear-item-name", qty > 1 ? `${item.name} ×${qty}` : item.name)
      );
      nameRow.appendChild(
        el("span", `gear-tier gear-tier-${item.tier}`, item.tier)
      );
      nameRow.appendChild(
        el("span", "gear-slot-pill", SLOT_LABELS[item.slot])
      );
      info.appendChild(nameRow);
      info.appendChild(
        el("div", "gear-item-bonus", formatItemBonusSummary(item))
      );
      const equipBtn = el("button", "crpg-btn crpg-btn-sm", "Equip");
      equipBtn.type = "button";
      equipBtn.disabled = !playerAlive;
      equipBtn.onclick = () => callbacks.onEquipItem(item.id);
      row.append(info, equipBtn);
      bagSection.appendChild(row);
    }
  }
  rightCol.appendChild(bagSection);

  grid.append(leftCol, rightCol);
  modal.appendChild(grid);
  backdrop.appendChild(modal);
  return backdrop;
}
