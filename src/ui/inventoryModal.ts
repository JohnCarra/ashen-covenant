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
import {
  getPlayerLeadership,
  getPlayerMechanics,
  type GameSessionState,
} from "../core/session";

export interface InventoryModalCallbacks {
  readonly onClose: () => void;
  readonly onOpenShop: () => void;
  readonly onSpendAttribute: (key: AttributeKey) => void;
  readonly onEquipItem: (itemId: string) => void;
  readonly onUnequipSlot: (slot: EquipmentSlot) => void;
  readonly onUsePotion: (itemId: string) => void;
  readonly onArmTacticalItem?: (itemId: string) => void;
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

const SLOT_GLYPHS: Readonly<Record<EquipmentSlot, string>> = {
  weapon: "⚔",
  armor: "⛨",
  relic: "◈",
};

const SLOT_SHORT_BADGE: Readonly<Record<EquipmentSlot, string>> = {
  weapon: "W",
  armor: "A",
  relic: "R",
};

const CLASS_SPRITE_BY_ID: Readonly<Record<string, string>> = {
  artificer: "./assets/sprites/artificer_front_left.png",
  iron_warden: "./assets/sprites/iron_warden_front_left.png",
  ash_hexer: "./assets/sprites/ash_hexer_front_left.png",
};

function getClassSpritePath(playerClassId: string): string {
  return (
    CLASS_SPRITE_BY_ID[playerClassId] ??
    "./assets/sprites/artificer_front_left.png"
  );
}

type TierRank = "none" | "starter" | "common" | "rare";

function getHighestEquippedTier(
  session: GameSessionState,
  itemCatalog: ItemCatalog
): TierRank {
  let best: TierRank = "none";
  const weight: Readonly<Record<TierRank, number>> = {
    none: 0,
    starter: 1,
    common: 2,
    rare: 3,
  };
  for (const slot of EQUIPMENT_SLOTS) {
    const id = session.equippedItemIds[slot];
    const def = id && Object.hasOwn(itemCatalog, id) ? itemCatalog[id] : null;
    if (def && def.kind === "equipment" && weight[def.tier] > weight[best]) {
      best = def.tier;
    }
  }
  return best;
}

function createPaperDollSlotNode(
  slot: EquipmentSlot,
  side: "left" | "right",
  itemDef: EquipmentItem | null,
  playerAlive: boolean,
  onUnequipSlot: (slot: EquipmentSlot) => void
): HTMLElement {
  const tierClass = itemDef ? `paper-doll-tier-${itemDef.tier}` : "paper-doll-empty";
  const card = el("div", `paper-doll-node paper-doll-node-${side} ${tierClass}`);
  card.dataset.slot = slot;

  const head = el("div", "paper-doll-node-head");
  const slotTitle = el("div", "paper-doll-slot-title");
  slotTitle.appendChild(el("span", "paper-doll-slot-glyph", SLOT_GLYPHS[slot]));
  slotTitle.appendChild(el("span", "gear-slot-label", SLOT_LABELS[slot]));
  head.appendChild(slotTitle);
  if (itemDef) {
    head.appendChild(
      el("span", `gear-tier gear-tier-${itemDef.tier}`, itemDef.tier)
    );
  }
  card.appendChild(head);

  if (itemDef) {
    card.appendChild(el("div", "paper-doll-item-name", itemDef.name));
    const pills = el("div", "paper-doll-pills");
    const summaryParts = formatItemBonusSummary(itemDef)
      .split(" · ")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    for (const part of summaryParts) {
      pills.appendChild(el("span", "paper-doll-stat-pill", part));
    }
    card.appendChild(pills);

    const actions = el("div", "paper-doll-node-actions");
    const unequipBtn = el(
      "button",
      "crpg-btn crpg-btn-sm paper-doll-unequip-btn",
      "Unequip"
    );
    unequipBtn.type = "button";
    unequipBtn.disabled = !playerAlive;
    unequipBtn.onclick = () => onUnequipSlot(slot);
    actions.appendChild(unequipBtn);
    card.appendChild(actions);
  } else {
    card.appendChild(el("div", "gear-empty-slot", "Empty slot"));
    card.appendChild(
      el("div", "paper-doll-empty-hint", `Equip a ${SLOT_LABELS[slot].toLowerCase()} below`)
    );
  }

  return card;
}

function getEquippedEquipment(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  slot: EquipmentSlot
): EquipmentItem | null {
  const itemId = session.equippedItemIds[slot];
  if (!itemId || !Object.hasOwn(itemCatalog, itemId)) {
    return null;
  }
  const def = itemCatalog[itemId];
  return def.kind === "equipment" ? def : null;
}

function createPaperDollStage(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  playerName: string,
  playerAlive: boolean,
  onUnequipSlot: (slot: EquipmentSlot) => void
): HTMLElement {
  const weapon = getEquippedEquipment(session, itemCatalog, "weapon");
  const armor = getEquippedEquipment(session, itemCatalog, "armor");
  const relic = getEquippedEquipment(session, itemCatalog, "relic");
  const highestTier = getHighestEquippedTier(session, itemCatalog);

  const stage = el("div", `paper-doll-stage paper-doll-aura-${highestTier}`);
  stage.setAttribute("aria-label", "Character Equipment Paper Doll");

  // Left breakout: Weapon
  const leftPane = el("div", "paper-doll-left");
  leftPane.appendChild(
    createPaperDollSlotNode("weapon", "left", weapon, playerAlive, onUnequipSlot)
  );

  // Center pedestal: Class sprite + live tier aura & gear badges
  const centerPane = el("div", "paper-doll-center");

  const badgeStrip = el("div", "paper-doll-aura-badges");
  for (const slot of EQUIPMENT_SLOTS) {
    const equipped = getEquippedEquipment(session, itemCatalog, slot);
    const badgeClass = equipped
      ? `paper-doll-badge paper-doll-badge-${equipped.tier}`
      : "paper-doll-badge paper-doll-badge-empty";
    const badge = el("span", badgeClass);
    badge.title = equipped
      ? `${SLOT_LABELS[slot]}: ${equipped.name} (${equipped.tier})`
      : `${SLOT_LABELS[slot]}: Empty`;
    badge.appendChild(el("span", "paper-doll-badge-dot"));
    badge.appendChild(el("span", undefined, SLOT_SHORT_BADGE[slot]));
    badgeStrip.appendChild(badge);
  }
  centerPane.appendChild(badgeStrip);

  const pedestalStage = el("div", "paper-doll-figure-wrap");
  const auraRing = el("div", `paper-doll-aura-ring aura-ring-${highestTier}`);
  pedestalStage.appendChild(auraRing);

  const sprite = document.createElement("img");
  sprite.className = "paper-doll-sprite";
  sprite.src = getClassSpritePath(session.playerClassId);
  sprite.alt = `${playerName} (${session.playerClassName})`;
  sprite.width = 148;
  sprite.height = 168;
  sprite.decoding = "async";
  sprite.draggable = false;
  sprite.onerror = () => {
    const fallback = el(
      "div",
      "paper-doll-fallback",
      session.playerClassName.slice(0, 2).toUpperCase()
    );
    sprite.replaceWith(fallback);
  };
  pedestalStage.appendChild(sprite);

  const pedestal = el("div", "paper-doll-pedestal");
  const pedestalTop = el("div", "paper-doll-pedestal-top");
  pedestal.appendChild(pedestalTop);
  pedestalStage.appendChild(pedestal);
  centerPane.appendChild(pedestalStage);

  const nameplate = el("div", "paper-doll-nameplate");
  nameplate.appendChild(el("div", "paper-doll-hero-name", playerName));
  nameplate.appendChild(
    el("div", "paper-doll-hero-sub", `${session.playerClassName} · Level ${session.level}`)
  );
  centerPane.appendChild(nameplate);

  // Right breakout: Armor (top) + Relic (bottom)
  const rightPane = el("div", "paper-doll-right");
  rightPane.appendChild(
    createPaperDollSlotNode("armor", "right", armor, playerAlive, onUnequipSlot)
  );
  rightPane.appendChild(
    createPaperDollSlotNode("relic", "right", relic, playerAlive, onUnequipSlot)
  );

  stage.append(leftPane, centerPane, rightPane);
  return stage;
}

const ATTRIBUTE_ROWS: readonly {
  readonly key: AttributeKey;
  readonly label: string;
  readonly effect: string;
}[] = [
  { key: "vitality", label: "Vitality", effect: "+15 Max HP" },
  { key: "soulBreath", label: "Soul-Breath", effect: "+20 Max Breath" },
  { key: "power", label: "Power", effect: "+2 Attack & Spell Damage" },
  {
    key: "guile",
    label: "Guile",
    effect: "+2 Persuasion & Lore · +1 Mechanics & Leadership",
  },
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
    ["Mechanics", String(getPlayerMechanics(session))],
    ["Leadership", String(getPlayerLeadership(session))],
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
  const paperDoll = createPaperDollStage(
    session,
    itemCatalog,
    player?.name ?? session.playerClassName,
    playerAlive,
    callbacks.onUnequipSlot
  );
  modal.appendChild(paperDoll);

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
  for (const entry of session.inventory) {
    const def = itemCatalog[entry.itemId];
    if (
      !def ||
      def.kind !== "consumable" ||
      entry.quantity <= 0 ||
      (def.effect.tacticalDamage < 1 && !def.effect.applyStatus)
    ) {
      continue;
    }
    const canThrow =
      playerAlive &&
      (session.mode !== "combat" ||
        (outcome === "ongoing" &&
          session.combat.activeSide === "player" &&
          (player?.currentAp ?? 0) >= def.effect.combatApCost));
    const bRow = el("div", "gear-item-row");
    const bInfo = el("div", "gear-item-info");
    bInfo.appendChild(
      el("div", "gear-item-name", `${def.name} ×${entry.quantity}`)
    );
    bInfo.appendChild(
      el("div", "gear-item-bonus", formatItemBonusSummary(def))
    );
    const throwBtn = el("button", "crpg-btn crpg-btn-sm", "Throw");
    throwBtn.type = "button";
    throwBtn.disabled = !canThrow || !callbacks.onArmTacticalItem;
    throwBtn.onclick = () => callbacks.onArmTacticalItem?.(def.id);
    bRow.append(bInfo, throwBtn);
    potionSection.appendChild(bRow);
  }
  leftCol.appendChild(potionSection);

  // Crafting Reagents section
  const reagentEntries = session.inventory
    .map((entry) => ({ entry, item: itemCatalog[entry.itemId] }))
    .filter(
      (pair): pair is {
        readonly entry: (typeof session.inventory)[number];
        readonly item: Extract<
          ItemCatalog[string],
          { readonly kind: "reagent" }
        >;
      } =>
        pair.entry.quantity > 0 &&
        pair.item !== undefined &&
        pair.item.kind === "reagent"
    );
  if (reagentEntries.length > 0) {
    const reagentSection = el("div", "gear-section");
    reagentSection.appendChild(
      el("div", "gear-section-title", "Crafting Reagents")
    );
    for (const { entry, item } of reagentEntries) {
      const rRow = el("div", "gear-item-row");
      const rInfo = el("div", "gear-item-info");
      rInfo.appendChild(
        el("div", "gear-item-name", `${item.name} ×${entry.quantity}`)
      );
      rInfo.appendChild(el("div", "gear-item-bonus", item.description));
      rRow.appendChild(rInfo);
      reagentSection.appendChild(rRow);
    }
    leftCol.appendChild(reagentSection);
  }

  // Right column: Carried Gear
  const rightCol = el("div", "gear-col");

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
