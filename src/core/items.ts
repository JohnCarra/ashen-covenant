import { z } from "zod";
import { nextInt } from "./rng";
import { TacticalStatusKindSchema } from "./zoneSchema";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const EquipmentSlotSchema = z.enum(["weapon", "armor", "relic"]);
export const ItemTierSchema = z.enum(["starter", "common", "rare"]);

export const EquipmentBonusesSchema = z.object({
  damage: z.number().int().min(0).default(0),
  armor: z.number().int().min(0).default(0),
  maxHp: z.number().int().min(0).default(0),
  maxSoulBreath: z.number().int().min(0).default(0),
  combatBreathRegen: z.number().int().min(0).default(0),
  guile: z.number().int().min(0).default(0),
});

export const ConsumableStatusEffectSchema = z.object({
  kind: TacticalStatusKindSchema,
  durationRounds: z.number().int().min(1).default(2),
  damagePerTurn: z.number().int().min(0).default(0),
  armorReduction: z.number().int().min(0).default(0),
});

export const ConsumableEffectSchema = z
  .object({
    healHp: z.number().int().min(0).default(0),
    restoreSoulBreath: z.number().int().min(0).default(0),
    tacticalDamage: z.number().int().min(0).default(0),
    range: z.number().int().min(0).default(0),
    aoeRadius: z.number().int().min(0).default(0),
    applyStatus: ConsumableStatusEffectSchema.optional(),
    combatApCost: z.number().int().min(0).default(2),
    explorationApCost: z.number().int().min(0).default(0),
  })
  .superRefine((effect, ctx) => {
    if (
      effect.healHp < 1 &&
      effect.restoreSoulBreath < 1 &&
      effect.tacticalDamage < 1 &&
      effect.applyStatus === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        message:
          "Consumable must restore HP/Soul-Breath or deal tactical damage/status",
      });
    }
  });

export const EquipmentItemSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  kind: z.literal("equipment"),
  tier: ItemTierSchema,
  slot: EquipmentSlotSchema,
  value: z.number().int().min(0).default(30),
  description: NonBlankStringSchema,
  bonuses: EquipmentBonusesSchema,
});

export const ConsumableItemSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  kind: z.literal("consumable"),
  tier: ItemTierSchema,
  value: z.number().int().min(0).default(25),
  description: NonBlankStringSchema,
  effect: ConsumableEffectSchema,
});

export const ReagentItemSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  kind: z.literal("reagent"),
  tier: ItemTierSchema.default("common"),
  value: z.number().int().min(0).default(20),
  description: NonBlankStringSchema,
});

export const ItemDefinitionSchema = z.discriminatedUnion("kind", [
  EquipmentItemSchema,
  ConsumableItemSchema,
  ReagentItemSchema,
]);

export const ItemListSchema = z.array(ItemDefinitionSchema);

export type EquipmentSlot = z.infer<typeof EquipmentSlotSchema>;
export type ItemTier = z.infer<typeof ItemTierSchema>;
export type EquipmentBonuses = z.infer<typeof EquipmentBonusesSchema>;
export type ConsumableStatusEffect = z.infer<typeof ConsumableStatusEffectSchema>;
export type ConsumableEffect = z.infer<typeof ConsumableEffectSchema>;
export type EquipmentItem = z.infer<typeof EquipmentItemSchema>;
export type ConsumableItem = z.infer<typeof ConsumableItemSchema>;
export type ReagentItem = z.infer<typeof ReagentItemSchema>;
export type ItemDefinition = z.infer<typeof ItemDefinitionSchema>;
export type ItemCatalog = Readonly<Record<string, ItemDefinition>>;

export interface InventoryEntry {
  readonly itemId: string;
  readonly quantity: number;
}

export type EquippedItems = Readonly<Record<EquipmentSlot, string | null>>;

export const EQUIPMENT_SLOTS: readonly EquipmentSlot[] = Object.freeze([
  "weapon",
  "armor",
  "relic",
]);

export const EMPTY_EQUIPPED_ITEMS: EquippedItems = Object.freeze({
  weapon: null,
  armor: null,
  relic: null,
});

export const STARTER_INVENTORY: readonly InventoryEntry[] = Object.freeze([
  Object.freeze({ itemId: "crimson_draught", quantity: 2 }),
  Object.freeze({ itemId: "aether_vial", quantity: 1 }),
]);

export const ATTRIBUTE_POINTS_PER_LEVEL = 2;
export const ZONE_CLEAR_XP_BONUS = 50;
export const STANDARD_GUARD_XP = 45;
export const ARBALEST_XP = 35;
export const DEFAULT_ENEMY_XP = 40;
export const BOSS_VAREK_XP = 120;
export const BOSS_MALAKOR_XP = 180;

export const STARTING_GOLD = 25;
export const SELL_VALUE_RATIO = 0.5;
export const STANDARD_GUARD_GOLD = 18;
export const ARBALEST_GOLD = 12;
export const DEFAULT_ENEMY_GOLD = 15;
export const BOSS_VAREK_GOLD = 65;
export const BOSS_MALAKOR_GOLD = 100;

export const MERCHANT_POTION_IDS: readonly string[] = Object.freeze([
  "crimson_draught",
  "aether_vial",
  "snare_bolas",
]);

export const MERCHANT_REAGENT_IDS: readonly string[] = Object.freeze([
  "cinder_core",
  "tempered_ash_steel",
  "corrosive_bile_vial",
  "sunstone_slag",
  "outlands_marrow_crystal",
]);

export const MERCHANT_GEAR_IDS: readonly string[] = Object.freeze([
  "iron_dagger",
  "soot_gambeson",
  "brass_binding_ring",
  "ash_tempered_blade",
  "riveted_brigandine",
  "cinder_lens",
  "vareks_breaker_edge",
  "wardens_cuirass",
  "sovereign_signet",
  "crucible_edge",
  "sanctum_plate",
  "heart_of_the_kiln",
]);

export function createItemCatalog(rawItems: unknown): ItemCatalog {
  const items = ItemListSchema.parse(rawItems);
  const catalog: Record<string, ItemDefinition> = {};

  for (const item of items) {
    if (Object.hasOwn(catalog, item.id)) {
      throw new Error(`Duplicate item id: "${item.id}"`);
    }
    catalog[item.id] = item;
  }

  return Object.freeze(catalog);
}

/**
 * Total cumulative XP required to reach `level`:
 * Lv1 = 0, Lv2 = 100, Lv3 = 250, Lv4 = 450, Lv5 = 700, scaling +50 per tier.
 */
export function getXpThresholdForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  if (safeLevel <= 1) return 0;
  return 25 * (safeLevel - 1) * (safeLevel + 2);
}

export function getLevelForXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (safeXp >= getXpThresholdForLevel(level + 1)) {
    level++;
  }
  return level;
}

export function getEnemyXpReward(enemy: {
  readonly id: string;
  readonly name: string;
}): number {
  const label = `${enemy.id} ${enemy.name}`.toLowerCase();
  if (label.includes("malakor") || label.includes("arch-warden") || label.includes("arch warden")) {
    return BOSS_MALAKOR_XP;
  }
  if (label.includes("varek") || label.includes("gate captain")) {
    return BOSS_VAREK_XP;
  }
  if (label.includes("arbalest") || label.includes("crossbow")) {
    return ARBALEST_XP;
  }
  if (label.includes("warden") || label.includes("guard")) {
    return STANDARD_GUARD_XP;
  }
  return DEFAULT_ENEMY_XP;
}

export function getEnemyGoldReward(enemy: {
  readonly id: string;
  readonly name: string;
}): number {
  const label = `${enemy.id} ${enemy.name}`.toLowerCase();
  if (label.includes("malakor") || label.includes("arch-warden") || label.includes("arch warden")) {
    return BOSS_MALAKOR_GOLD;
  }
  if (label.includes("varek") || label.includes("gate captain")) {
    return BOSS_VAREK_GOLD;
  }
  if (label.includes("arbalest") || label.includes("crossbow")) {
    return ARBALEST_GOLD;
  }
  if (label.includes("warden") || label.includes("guard")) {
    return STANDARD_GUARD_GOLD;
  }
  return DEFAULT_ENEMY_GOLD;
}

export function getItemSellValue(
  item: Pick<ItemDefinition, "value">
): number {
  return Math.max(0, Math.floor(item.value * SELL_VALUE_RATIO));
}

export function formatItemBonusSummary(item: ItemDefinition): string {
  if (item.kind === "reagent") {
    return "Forge Crafting Reagent";
  }
  if (item.kind === "consumable") {
    const parts: string[] = [];
    if (item.effect.healHp > 0) {
      parts.push(`Restores ${item.effect.healHp} HP`);
    }
    if (item.effect.restoreSoulBreath > 0) {
      parts.push(`Restores ${item.effect.restoreSoulBreath} Breath`);
    }
    if (item.effect.tacticalDamage > 0) {
      parts.push(`Deals ${item.effect.tacticalDamage} Dmg`);
    }
    if (item.effect.applyStatus) {
      const st = item.effect.applyStatus;
      if (st.kind === "acid") {
        parts.push(
          `Acid (${st.damagePerTurn} Dmg/turn, -${st.armorReduction} Armor, ${st.durationRounds} turns)`
        );
      } else if (st.kind === "stun") {
        parts.push(
          `Stun (skips ${st.durationRounds} turn${st.durationRounds === 1 ? "" : "s"})`
        );
      } else if (st.kind === "snare") {
        parts.push(`Snare (roots ${st.durationRounds} turns)`);
      }
    }
    if (item.effect.range > 0) {
      parts.push(`Range ${item.effect.range}`);
    }
    parts.push(`${item.effect.combatApCost} AP in combat`);
    return parts.join(" · ");
  }

  const parts: string[] = [];
  if (item.bonuses.damage > 0) parts.push(`+${item.bonuses.damage} Damage`);
  if (item.bonuses.armor > 0) parts.push(`+${item.bonuses.armor} Armor`);
  if (item.bonuses.maxHp > 0) parts.push(`+${item.bonuses.maxHp} Max HP`);
  if (item.bonuses.maxSoulBreath > 0) {
    parts.push(`+${item.bonuses.maxSoulBreath} Max Breath`);
  }
  if (item.bonuses.combatBreathRegen > 0) {
    parts.push(`+${item.bonuses.combatBreathRegen} Breath/Turn`);
  }
  if (item.bonuses.guile > 0) parts.push(`+${item.bonuses.guile} Guile`);
  return parts.length > 0 ? parts.join(" · ") : "No stat bonus";
}

export function getItemQuantity(
  inventory: readonly InventoryEntry[],
  itemId: string
): number {
  const found = inventory.find((entry) => entry.itemId === itemId);
  return found ? Math.max(0, found.quantity) : 0;
}

export function addItemToInventory(
  inventory: readonly InventoryEntry[],
  itemId: string,
  quantity = 1
): readonly InventoryEntry[] {
  const delta = Math.max(0, Math.floor(quantity));
  if (delta === 0) return inventory;
  const idx = inventory.findIndex((entry) => entry.itemId === itemId);
  if (idx === -1) {
    return [...inventory, { itemId, quantity: delta }];
  }
  return inventory.map((entry, i) =>
    i === idx ? { ...entry, quantity: entry.quantity + delta } : entry
  );
}

export function removeItemFromInventory(
  inventory: readonly InventoryEntry[],
  itemId: string,
  quantity = 1
): readonly InventoryEntry[] {
  const delta = Math.max(0, Math.floor(quantity));
  if (delta === 0) return inventory;
  const next: InventoryEntry[] = [];
  for (const entry of inventory) {
    if (entry.itemId !== itemId) {
      next.push(entry);
      continue;
    }
    const remaining = entry.quantity - delta;
    if (remaining > 0) {
      next.push({ ...entry, quantity: remaining });
    }
  }
  return next;
}

function ownsItem(
  inventory: readonly InventoryEntry[],
  equipped: EquippedItems,
  itemId: string
): boolean {
  if (getItemQuantity(inventory, itemId) > 0) return true;
  return (
    equipped.weapon === itemId ||
    equipped.armor === itemId ||
    equipped.relic === itemId
  );
}

export interface EnemyDropRollResult {
  readonly itemId: string | null;
  readonly rngState: number;
}

/**
 * Deterministic seeded enemy loot drop roll.
 * Gate-Captain Varek always drops a rare gear piece; standard guards drop potions or common gear.
 */
export function rollEnemyDrop(
  enemy: { readonly id: string; readonly name: string },
  rngState: number,
  itemCatalog: ItemCatalog,
  inventory: readonly InventoryEntry[],
  equipped: EquippedItems
): EnemyDropRollResult {
  const label = `${enemy.id} ${enemy.name}`.toLowerCase();
  if (
    label.includes("malakor") ||
    label.includes("arch-warden") ||
    label.includes("arch warden")
  ) {
    const finaleCandidates = [
      "crucible_edge",
      "sanctum_plate",
      "heart_of_the_kiln",
    ].filter((id) => Object.hasOwn(itemCatalog, id));
    const unowned = finaleCandidates.find(
      (id) => !ownsItem(inventory, equipped, id)
    );
    return {
      itemId: unowned ?? finaleCandidates[0] ?? null,
      rngState,
    };
  }
  if (label.includes("varek") || label.includes("gate captain")) {
    const rareCandidates = [
      "vareks_breaker_edge",
      "wardens_cuirass",
      "sovereign_signet",
    ].filter((id) => Object.hasOwn(itemCatalog, id));
    const unowned = rareCandidates.find(
      (id) => !ownsItem(inventory, equipped, id)
    );
    return {
      itemId: unowned ?? rareCandidates[0] ?? null,
      rngState,
    };
  }

  const roll = nextInt(rngState, 0, 99);
  const v = roll.value;
  let picked: string | null = null;
  if (v < 35) {
    picked = "crimson_draught";
  } else if (v < 55) {
    picked = "aether_vial";
  } else if (v < 65) {
    picked = "iron_dagger";
  } else if (v < 72) {
    picked = "soot_gambeson";
  }

  if (picked && !Object.hasOwn(itemCatalog, picked)) {
    picked = null;
  }
  return { itemId: picked, rngState: roll.state };
}
