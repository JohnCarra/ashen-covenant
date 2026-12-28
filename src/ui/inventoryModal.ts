import {
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
} from "../core/binding";
import type { AttributeKey } from "../core/classes";
import { getCombatOutcome } from "../core/combat";
import {
  EQUIPMENT_SLOTS,
  formatItemBonusSummary,
  getItemSellValue,
  getXpThresholdForLevel,
  type EquipmentItem,
  type EquipmentSlot,
  type ItemCatalog,
  type ItemDefinition,
} from "../core/items";
import {
  getPlayerLeadership,
  getPlayerMechanics,
  type GameSessionState,
} from "../core/session";
import { getEmptySlotIconPath, getItemIconPath } from "./itemIcons";

export interface InventoryModalCallbacks {
  readonly onClose: () => void;
  readonly onOpenShop: () => void;
  readonly onSpendAttribute: (key: AttributeKey) => void;
  readonly onEquipItem: (itemId: string) => void;
  readonly onUnequipSlot: (slot: EquipmentSlot) => void;
  readonly onUsePotion: (itemId: string) => void;
  readonly onArmTacticalItem?: (itemId: string) => void;
}

type BackpackFilter = "all" | "gear" | "consumables" | "reagents";

let activeBackpackFilter: BackpackFilter = "all";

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

const BACKPACK_TABS: readonly {
  readonly id: BackpackFilter;
  readonly label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "gear", label: "Gear" },
  { id: "consumables", label: "Consumables" },
  { id: "reagents", label: "Reagents" },
];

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

const MIN_GRID_SLOTS = 20;
const GRID_COLUMNS = 5;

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

function getItemCategoryLabel(item: ItemDefinition): string {
  if (item.kind === "equipment") {
    return `${SLOT_LABELS[item.slot]} · ${item.tier.charAt(0).toUpperCase()}${item.tier.slice(1)}`;
  }
  if (item.kind === "consumable") {
    const isBomb =
      item.effect.tacticalDamage > 0 || Boolean(item.effect.applyStatus);
    return isBomb ? "Consumable · Tactical" : "Consumable · Draught";
  }
  return `Reagent · ${item.tier.charAt(0).toUpperCase()}${item.tier.slice(1)}`;
}

function isTacticalConsumable(item: ItemDefinition): boolean {
  return (
    item.kind === "consumable" &&
    (item.effect.tacticalDamage > 0 || Boolean(item.effect.applyStatus))
  );
}

function matchesFilter(item: ItemDefinition, filter: BackpackFilter): boolean {
  if (filter === "all") return true;
  if (filter === "gear") return item.kind === "equipment";
  if (filter === "consumables") return item.kind === "consumable";
  return item.kind === "reagent";
}

function createItemIconImg(item: ItemDefinition, className: string): HTMLImageElement {
  const img = document.createElement("img");
  img.className = className;
  img.src = getItemIconPath(item);
  img.alt = item.name;
  img.decoding = "async";
  img.draggable = false;
  return img;
}

interface TooltipController {
  show: (
    item: ItemDefinition,
    actionHint: string,
    anchor: HTMLElement,
    pointer?: { readonly x: number; readonly y: number }
  ) => void;
  move: (x: number, y: number) => void;
  hide: () => void;
  readonly element: HTMLElement;
}

function createFloatingTooltip(): TooltipController {
  const card = el("div", "inv-tooltip inv-tooltip-hidden");
  card.setAttribute("role", "tooltip");

  const positionAt = (targetX: number, targetY: number): void => {
    const pad = 12;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = card.getBoundingClientRect();
    const w = rect.width || 270;
    const h = rect.height || 140;

    let left = targetX + 16;
    let top = targetY + 14;
    if (left + w + pad > vw) {
      left = targetX - w - 16;
    }
    if (top + h + pad > vh) {
      top = targetY - h - 14;
    }
    left = Math.max(pad, Math.min(vw - w - pad, left));
    top = Math.max(pad, Math.min(vh - h - pad, top));

    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  };

  return {
    element: card,
    show(item, actionHint, anchor, pointer) {
      card.replaceChildren();

      const header = el("div", "inv-tooltip-head");
      const iconBox = el("div", `inv-tooltip-icon-box inv-tier-border-${item.tier}`);
      iconBox.appendChild(createItemIconImg(item, "inv-tooltip-icon"));

      const titleCol = el("div", "inv-tooltip-title-col");
      titleCol.appendChild(
        el("div", `inv-tooltip-name inv-tier-text-${item.tier}`, item.name)
      );
      titleCol.appendChild(
        el("div", "inv-tooltip-cat", getItemCategoryLabel(item))
      );

      header.append(iconBox, titleCol);
      card.appendChild(header);

      const bonusText = formatItemBonusSummary(item);
      if (bonusText) {
        const statsWrap = el("div", "inv-tooltip-stats");
        const parts = bonusText
          .split(" · ")
          .map((p) => p.trim())
          .filter(Boolean);
        for (const part of parts) {
          statsWrap.appendChild(el("span", "inv-tooltip-stat-pill", part));
        }
        card.appendChild(statsWrap);
      }

      card.appendChild(el("p", "inv-tooltip-desc", item.description));

      const footer = el("div", "inv-tooltip-footer");
      footer.appendChild(
        el(
          "span",
          "inv-tooltip-gold",
          `Value ${item.value} Gold (Sell ${getItemSellValue(item)}g)`
        )
      );
      if (actionHint) {
        footer.appendChild(el("span", "inv-tooltip-hint", actionHint));
      }
      card.appendChild(footer);

      card.classList.remove("inv-tooltip-hidden");

      if (pointer) {
        positionAt(pointer.x, pointer.y);
      } else {
        const anchorRect = anchor.getBoundingClientRect();
        positionAt(anchorRect.right, anchorRect.top);
      }
    },
    move(x, y) {
      if (!card.classList.contains("inv-tooltip-hidden")) {
        positionAt(x, y);
      }
    },
    hide() {
      card.classList.add("inv-tooltip-hidden");
    },
  };
}

function createVisualPaperDollSlot(
  slot: EquipmentSlot,
  itemDef: EquipmentItem | null,
  playerAlive: boolean,
  onUnequipSlot: (slot: EquipmentSlot) => void,
  tooltip: TooltipController
): HTMLElement {
  const tierClass = itemDef
    ? `inv-equip-slot-filled inv-tier-border-${itemDef.tier}`
    : "inv-equip-slot-empty";
  const slotBtn = el("button", `inv-equip-slot ${tierClass}`);
  slotBtn.type = "button";
  slotBtn.dataset.slot = slot;
  slotBtn.disabled = !itemDef || !playerAlive;
  slotBtn.setAttribute(
    "aria-label",
    itemDef
      ? `${SLOT_LABELS[slot]}: ${itemDef.name}. Click to unequip.`
      : `${SLOT_LABELS[slot]}: Empty`
  );

  const label = el("span", "inv-equip-slot-label", SLOT_LABELS[slot]);
  slotBtn.appendChild(label);

  const frame = el("span", "inv-equip-icon-frame");
  if (itemDef) {
    frame.appendChild(createItemIconImg(itemDef, "inv-slot-icon-img"));
  } else {
    const ghost = document.createElement("img");
    ghost.className = "inv-slot-icon-img inv-slot-ghost-img";
    ghost.src = getEmptySlotIconPath(slot);
    ghost.alt = "";
    ghost.setAttribute("aria-hidden", "true");
    ghost.decoding = "async";
    ghost.draggable = false;
    frame.appendChild(ghost);
  }
  slotBtn.appendChild(frame);

  slotBtn.appendChild(
    el(
      "span",
      itemDef ? "inv-equip-item-caption" : "inv-equip-empty-caption",
      itemDef ? itemDef.name : "Empty"
    )
  );

  if (itemDef) {
    slotBtn.onclick = () => {
      tooltip.hide();
      onUnequipSlot(slot);
    };
    const hint = playerAlive ? "Click to unequip" : "Unavailable while defeated";
    slotBtn.addEventListener("mouseenter", (e: MouseEvent) =>
      tooltip.show(itemDef, hint, slotBtn, { x: e.clientX, y: e.clientY })
    );
    slotBtn.addEventListener("mousemove", (e: MouseEvent) =>
      tooltip.move(e.clientX, e.clientY)
    );
    slotBtn.addEventListener("mouseleave", () => tooltip.hide());
    slotBtn.addEventListener("focus", () => tooltip.show(itemDef, hint, slotBtn));
    slotBtn.addEventListener("blur", () => tooltip.hide());
  }

  return slotBtn;
}

export function renderInventoryModal(
  session: GameSessionState,
  itemCatalog: ItemCatalog,
  callbacks: InventoryModalCallbacks
): HTMLElement {
  const backdrop = el("div", "modal-backdrop");
  const tooltip = createFloatingTooltip();

  backdrop.onclick = (event) => {
    if (event.target === backdrop) {
      tooltip.hide();
      callbacks.onClose();
    }
  };

  const modal = el("div", "modal gear-modal gear-modal-split crpg-frame");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", "Character and Gear");

  const player = session.combat.units.find((u) => u.isPlayer === true);
  const playerName = player?.name ?? session.playerClassName;
  const outcome = getCombatOutcome(session.combat);
  const playerAlive = Boolean(player && player.hp > 0);
  const highestTier = getHighestEquippedTier(session, itemCatalog);

  // Header
  const header = el("div", "gear-header");
  const titleWrap = el("div", "gear-title-wrap");
  titleWrap.appendChild(
    el("h3", "modal-title", `${playerName} — Character & Gear`)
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
  goldBtn.onclick = () => {
    tooltip.hide();
    callbacks.onOpenShop();
  };

  const closeBtn = el("button", "crpg-btn crpg-btn-sm", "Close [I]");
  closeBtn.type = "button";
  closeBtn.onclick = () => {
    tooltip.hide();
    callbacks.onClose();
  };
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

  // Main Split Body: Left Paper-Doll + Stats & Attributes | Right Visual Icon-Grid Backpack
  const splitBody = el("div", "gear-split-body");

  // ── Left Column: Paper-Doll Character, Visual Gear Slots, Stats & Attributes ──
  const leftCol = el("div", "gear-paperdoll-col");

  const weapon = getEquippedEquipment(session, itemCatalog, "weapon");
  const armor = getEquippedEquipment(session, itemCatalog, "armor");
  const relic = getEquippedEquipment(session, itemCatalog, "relic");

  const dollStage = el("div", `paper-doll-split-stage paper-doll-aura-${highestTier}`);
  dollStage.setAttribute("aria-label", "Character Equipment Paper Doll");

  const slotLeft = el("div", "paper-doll-slot-col");
  slotLeft.appendChild(
    createVisualPaperDollSlot("weapon", weapon, playerAlive, callbacks.onUnequipSlot, tooltip)
  );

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

  const pedestalStage = el("div", "paper-doll-figure-wrap paper-doll-figure-compact");
  pedestalStage.appendChild(el("div", `paper-doll-aura-ring aura-ring-${highestTier}`));

  const sprite = document.createElement("img");
  sprite.className = "paper-doll-sprite paper-doll-sprite-compact";
  sprite.src = getClassSpritePath(session.playerClassId);
  sprite.alt = `${playerName} (${session.playerClassName})`;
  sprite.width = 138;
  sprite.height = 132;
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

  const pedestal = el("div", "paper-doll-pedestal paper-doll-pedestal-compact");
  pedestal.appendChild(el("div", "paper-doll-pedestal-top"));
  pedestalStage.appendChild(pedestal);
  centerPane.appendChild(pedestalStage);

  const nameplate = el("div", "paper-doll-nameplate");
  nameplate.appendChild(el("div", "paper-doll-hero-name", playerName));
  nameplate.appendChild(
    el("div", "paper-doll-hero-sub", `${session.playerClassName} · ${session.gold} Gold`)
  );
  centerPane.appendChild(nameplate);

  const slotRight = el("div", "paper-doll-slot-col");
  slotRight.appendChild(
    createVisualPaperDollSlot("armor", armor, playerAlive, callbacks.onUnequipSlot, tooltip)
  );
  slotRight.appendChild(
    createVisualPaperDollSlot("relic", relic, playerAlive, callbacks.onUnequipSlot, tooltip)
  );

  dollStage.append(slotLeft, centerPane, slotRight);
  leftCol.appendChild(dollStage);

  // Clean readable stats snapshot under Paper-Doll
  const binding = session.combat.bindingState;
  const reserved = getReservedSoulBreath(binding);
  const effectiveMax = getEffectiveMaxSoulBreath(binding);
  const statStrip = el("div", "gear-stat-strip gear-stat-strip-compact");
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
    ["Breath/Turn", `+${session.combatBreathRegen}`],
    ["Gold", `${session.gold}g`],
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
  leftCol.appendChild(statStrip);

  // Attributes panel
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

  // ── Right Column: Visual Icon-Grid Backpack + Category Filter Tabs ──
  const rightCol = el("div", "gear-backpack-col");
  const packSection = el("div", "gear-section inv-backpack-section");

  const packEntries = session.inventory
    .filter((entry) => entry.quantity > 0 && Object.hasOwn(itemCatalog, entry.itemId))
    .map((entry) => ({ entry, item: itemCatalog[entry.itemId] }));

  const packHead = el("div", "gear-section-head");
  packHead.appendChild(el("span", "gear-section-title", "Backpack"));
  packHead.appendChild(
    el(
      "span",
      "inv-pack-count",
      `${packEntries.length} Stack${packEntries.length === 1 ? "" : "s"}`
    )
  );
  packSection.appendChild(packHead);

  const filterBar = el("div", "inv-filter-tabs");
  filterBar.setAttribute("role", "tablist");
  filterBar.setAttribute("aria-label", "Filter backpack items");

  const gridEl = el("div", "inv-grid");
  const packHintBar = el("div", "inv-grid-footer-hint");

  const renderGridContents = (): void => {
    tooltip.hide();
    gridEl.replaceChildren();

    const filtered = packEntries.filter(({ item }) =>
      matchesFilter(item, activeBackpackFilter)
    );

    const totalSlots = Math.max(
      MIN_GRID_SLOTS,
      Math.ceil(filtered.length / GRID_COLUMNS) * GRID_COLUMNS
    );

    if (filtered.length === 0) {
      packHintBar.textContent =
        activeBackpackFilter === "all"
          ? "Your pack is empty. Loot chests, defeat hostiles, or visit a Quartermaster."
          : `No ${activeBackpackFilter} currently in your pack.`;
    } else {
      packHintBar.textContent =
        "Hover any tile for details · Click gear to equip, draughts to drink, or bombs to arm.";
    }

    for (const { entry, item } of filtered) {
      const isTactical = isTacticalConsumable(item);
      let canActivate = false;
      let actionHint = "Forge reagent · Sell via Trade";
      let actionBadge = "";

      if (item.kind === "equipment") {
        canActivate = playerAlive;
        actionHint = playerAlive
          ? `Click to equip (${SLOT_LABELS[item.slot]})`
          : "Unavailable while defeated";
        actionBadge = SLOT_SHORT_BADGE[item.slot];
      } else if (item.kind === "consumable") {
        const apCost =
          session.mode === "combat"
            ? item.effect.combatApCost
            : item.effect.explorationApCost;
        const apReady =
          session.mode !== "combat" ||
          (outcome === "ongoing" &&
            session.combat.activeSide === "player" &&
            (player?.currentAp ?? 0) >= apCost);

        if (isTactical) {
          canActivate = playerAlive && apReady && Boolean(callbacks.onArmTacticalItem);
          actionHint = canActivate
            ? session.mode === "combat"
              ? `Click to throw (${apCost} AP)`
              : "Click to aim & throw"
            : "Not enough AP or unavailable";
          actionBadge = "USE";
        } else {
          canActivate = playerAlive && apReady;
          actionHint = canActivate
            ? session.mode === "combat"
              ? `Click to drink (${apCost} AP)`
              : "Click to drink"
            : "Not enough AP or unavailable";
          actionBadge = "USE";
        }
      }

      const cellClasses = [
        "inv-cell",
        "inv-cell-filled",
        `inv-tier-border-${item.tier}`,
        `inv-kind-${item.kind}`,
        canActivate ? "inv-cell-actionable" : "inv-cell-passive",
      ].join(" ");

      const cellBtn = el("button", cellClasses);
      cellBtn.type = "button";
      cellBtn.setAttribute(
        "aria-label",
        `${item.name}${entry.quantity > 1 ? ` ×${entry.quantity}` : ""}. ${actionHint}`
      );

      cellBtn.appendChild(createItemIconImg(item, "inv-cell-icon"));

      if (actionBadge) {
        cellBtn.appendChild(el("span", "inv-cell-tag", actionBadge));
      }

      if (entry.quantity > 1 || item.kind !== "equipment") {
        cellBtn.appendChild(el("span", "inv-cell-qty", `×${entry.quantity}`));
      }

      cellBtn.onclick = () => {
        if (!canActivate) return;
        tooltip.hide();
        if (item.kind === "equipment") {
          callbacks.onEquipItem(item.id);
        } else if (item.kind === "consumable") {
          if (isTactical) {
            callbacks.onArmTacticalItem?.(item.id);
          } else {
            callbacks.onUsePotion(item.id);
          }
        }
      };

      cellBtn.addEventListener("mouseenter", (e: MouseEvent) =>
        tooltip.show(item, actionHint, cellBtn, { x: e.clientX, y: e.clientY })
      );
      cellBtn.addEventListener("mousemove", (e: MouseEvent) =>
        tooltip.move(e.clientX, e.clientY)
      );
      cellBtn.addEventListener("mouseleave", () => tooltip.hide());
      cellBtn.addEventListener("focus", () =>
        tooltip.show(item, actionHint, cellBtn)
      );
      cellBtn.addEventListener("blur", () => tooltip.hide());

      gridEl.appendChild(cellBtn);
    }

    for (let i = filtered.length; i < totalSlots; i++) {
      const emptyCell = el("div", "inv-cell inv-cell-empty");
      emptyCell.setAttribute("aria-hidden", "true");
      gridEl.appendChild(emptyCell);
    }
  };

  const tabButtons: HTMLButtonElement[] = [];
  for (const tab of BACKPACK_TABS) {
    const count = packEntries.filter(({ item }) =>
      matchesFilter(item, tab.id)
    ).length;
    const btn = el(
      "button",
      `crpg-btn crpg-btn-sm inv-filter-tab${activeBackpackFilter === tab.id ? " btn-active" : ""}`,
      `${tab.label} (${count})`
    );
    btn.type = "button";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(activeBackpackFilter === tab.id));
    btn.onclick = () => {
      activeBackpackFilter = tab.id;
      for (let idx = 0; idx < tabButtons.length; idx++) {
        const isActive = BACKPACK_TABS[idx].id === activeBackpackFilter;
        tabButtons[idx].classList.toggle("btn-active", isActive);
        tabButtons[idx].setAttribute("aria-selected", String(isActive));
      }
      renderGridContents();
    };
    tabButtons.push(btn);
    filterBar.appendChild(btn);
  }

  renderGridContents();

  packSection.append(filterBar, gridEl, packHintBar);
  rightCol.appendChild(packSection);

  splitBody.append(leftCol, rightCol);
  modal.appendChild(splitBody);

  backdrop.append(modal, tooltip.element);
  return backdrop;
}
