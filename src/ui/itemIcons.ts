import type { EquipmentSlot, ItemDefinition } from "../core/items";
import { getAssetPath } from "../render/assetLoader";

export const ITEM_ICON_KEYS = {
  helm: "icons/item_helm.png",
  shield: "icons/item_shield.png",
  armor: "icons/item_armor.png",
  boots: "icons/item_boots.png",
  sword: "icons/item_sword.png",
  runedBlade: "icons/item_runed_blade.png",
  halberd: "icons/item_halberd.png",
  relic: "icons/item_relic.png",
  potionHp: "icons/item_potion_hp.png",
  potionBreath: "icons/item_potion_breath.png",
  reagentCinder: "icons/item_reagent_cinder.png",
  salvagePouch: "icons/item_salvage_pouch.png",
} as const;

export type ItemIconKey = (typeof ITEM_ICON_KEYS)[keyof typeof ITEM_ICON_KEYS];

export const ALL_ITEM_ICON_KEYS: readonly ItemIconKey[] = Object.values(ITEM_ICON_KEYS);

const EXPLICIT_ITEM_ICON_MAP: Readonly<Record<string, ItemIconKey>> = {
  // Weapons
  iron_dagger: ITEM_ICON_KEYS.sword,
  ash_tempered_blade: ITEM_ICON_KEYS.sword,
  vareks_breaker_edge: ITEM_ICON_KEYS.runedBlade,
  crucible_edge: ITEM_ICON_KEYS.runedBlade,
  forgefire_blade: ITEM_ICON_KEYS.runedBlade,
  vigil_justiciar_halberd: ITEM_ICON_KEYS.halberd,
  sunforged_halberd: ITEM_ICON_KEYS.halberd,
  // Armor
  soot_gambeson: ITEM_ICON_KEYS.armor,
  riveted_brigandine: ITEM_ICON_KEYS.armor,
  wardens_cuirass: ITEM_ICON_KEYS.armor,
  ashscale_hauberk: ITEM_ICON_KEYS.armor,
  cinderwood_brigandine: ITEM_ICON_KEYS.armor,
  sanctum_plate: ITEM_ICON_KEYS.shield,
  hearthbound_mantle: ITEM_ICON_KEYS.shield,
  // Relics
  brass_binding_ring: ITEM_ICON_KEYS.relic,
  cinder_lens: ITEM_ICON_KEYS.relic,
  sovereign_signet: ITEM_ICON_KEYS.relic,
  heart_of_the_kiln: ITEM_ICON_KEYS.relic,
  ledger_arbiter_seal: ITEM_ICON_KEYS.relic,
  ember_signet: ITEM_ICON_KEYS.relic,
  outlands_binding_prism: ITEM_ICON_KEYS.relic,
  // Consumables
  crimson_draught: ITEM_ICON_KEYS.potionHp,
  aether_vial: ITEM_ICON_KEYS.potionBreath,
  acid_flask: ITEM_ICON_KEYS.potionBreath,
  concussion_bomb: ITEM_ICON_KEYS.reagentCinder,
  snare_bolas: ITEM_ICON_KEYS.salvagePouch,
  // Reagents
  cinder_core: ITEM_ICON_KEYS.reagentCinder,
  sunstone_slag: ITEM_ICON_KEYS.reagentCinder,
  corrosive_bile_vial: ITEM_ICON_KEYS.potionBreath,
  outlands_marrow_crystal: ITEM_ICON_KEYS.potionBreath,
  runed_band: ITEM_ICON_KEYS.relic,
  tempered_ash_steel: ITEM_ICON_KEYS.salvagePouch,
};

const EMPTY_SLOT_ICON_KEYS: Readonly<Record<EquipmentSlot, ItemIconKey>> = {
  weapon: ITEM_ICON_KEYS.sword,
  armor: ITEM_ICON_KEYS.armor,
  relic: ITEM_ICON_KEYS.relic,
};

/**
 * Resolves any ItemDefinition to one of the 12 sliced pixel-art item icons under
 * `public/assets/icons/` using explicit ID mapping, slot/category rules, and a safe fallback.
 */
export function resolveItemIconKey(item: ItemDefinition): ItemIconKey {
  if (Object.hasOwn(EXPLICIT_ITEM_ICON_MAP, item.id)) {
    return EXPLICIT_ITEM_ICON_MAP[item.id];
  }

  const hint = `${item.id} ${item.name}`.toLowerCase();

  if (item.kind === "equipment") {
    if (item.slot === "weapon") {
      if (hint.includes("halberd") || hint.includes("polearm") || hint.includes("axe")) {
        return ITEM_ICON_KEYS.halberd;
      }
      if (
        item.tier === "rare" ||
        hint.includes("runed") ||
        hint.includes("crucible") ||
        hint.includes("forgefire")
      ) {
        return ITEM_ICON_KEYS.runedBlade;
      }
      return ITEM_ICON_KEYS.sword;
    }

    if (item.slot === "armor") {
      if (hint.includes("helm") || hint.includes("hood") || hint.includes("crown")) {
        return ITEM_ICON_KEYS.helm;
      }
      if (hint.includes("boot") || hint.includes("greave") || hint.includes("sabaton")) {
        return ITEM_ICON_KEYS.boots;
      }
      if (hint.includes("shield") || hint.includes("aegis") || hint.includes("ward")) {
        return ITEM_ICON_KEYS.shield;
      }
      return ITEM_ICON_KEYS.armor;
    }

    return ITEM_ICON_KEYS.relic;
  }

  if (item.kind === "consumable") {
    if (item.effect.healHp > 0) return ITEM_ICON_KEYS.potionHp;
    if (item.effect.restoreSoulBreath > 0) return ITEM_ICON_KEYS.potionBreath;
    if (hint.includes("acid") || hint.includes("flask") || hint.includes("vial")) {
      return ITEM_ICON_KEYS.potionBreath;
    }
    if (hint.includes("bomb") || hint.includes("cinder") || hint.includes("kiln")) {
      return ITEM_ICON_KEYS.reagentCinder;
    }
    return ITEM_ICON_KEYS.salvagePouch;
  }

  // Reagents
  if (hint.includes("cinder") || hint.includes("slag") || hint.includes("ember")) {
    return ITEM_ICON_KEYS.reagentCinder;
  }
  if (hint.includes("vial") || hint.includes("bile") || hint.includes("crystal")) {
    return ITEM_ICON_KEYS.potionBreath;
  }
  if (hint.includes("ring") || hint.includes("band") || hint.includes("seal")) {
    return ITEM_ICON_KEYS.relic;
  }
  return ITEM_ICON_KEYS.salvagePouch;
}

export function getItemIconPath(item: ItemDefinition): string {
  return getAssetPath(resolveItemIconKey(item));
}

export function getEmptySlotIconPath(slot: EquipmentSlot): string {
  return getAssetPath(EMPTY_SLOT_ICON_KEYS[slot]);
}
