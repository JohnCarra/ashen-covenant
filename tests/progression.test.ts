import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawSkills from "../data/skills.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  ATTRIBUTE_POINTS_PER_LEVEL,
  BOSS_VAREK_XP,
  EMPTY_EQUIPPED_ITEMS,
  GUILE_CHECK_BONUS_PER_POINT,
  POWER_DAMAGE_PER_POINT,
  SOUL_BREATH_PER_POINT,
  STARTER_INVENTORY,
  VITALITY_HP_PER_POINT,
  ZONE_CLEAR_XP_BONUS,
  attackUnitInSession,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createSkillCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  equipItem,
  findExplorationPath,
  formatItemBonusSummary,
  getChestFlagId,
  getEffectiveMaxSoulBreath,
  getEnemyXpReward,
  getItemQuantity,
  getLevelForXp,
  getUnitSkillDamageBonus,
  getXpThresholdForLevel,
  moveUnitInSession,
  openLootChest,
  rollEnemyDrop,
  serializeSession,
  shapeConstructInSession,
  spendAttributePoint,
  toggleCombatMode,
  travelToZone,
  unequipSlot,
  usePotion,
  useSkill,
  type GameSessionState,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const itemCatalog = createItemCatalog(rawItems);
const skillCatalog = createSkillCatalog(rawSkills);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMapCatalog = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function startCellar(seed = 42): GameSessionState {
  return createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
    seed,
  });
}

describe("Item catalog Zod validation & plain-English formatting", () => {
  it("validates data/items.json with 21 equipment items, 5 consumables, and 6 reagents", () => {
    const all = Object.values(itemCatalog);
    const equipment = all.filter((i) => i.kind === "equipment");
    const consumables = all.filter((i) => i.kind === "consumable");
    const reagents = all.filter((i) => i.kind === "reagent");

    expect(equipment).toHaveLength(21);
    expect(consumables).toHaveLength(5);
    expect(reagents).toHaveLength(6);
    expect(formatItemBonusSummary(itemCatalog.crimson_draught)).toBe(
      "Restores 40 HP · 2 AP in combat"
    );
    expect(formatItemBonusSummary(itemCatalog.sovereign_signet)).toContain(
      "+40 Max Breath"
    );
    expect(formatItemBonusSummary(itemCatalog.sovereign_signet)).not.toMatch(
      /\d+d\d+/
    );
  });

  it("rejects duplicate IDs, blank names, and empty consumables", () => {
    expect(() =>
      createItemCatalog([itemCatalog.iron_dagger, itemCatalog.iron_dagger])
    ).toThrow(/Duplicate item id/);
    expect(() =>
      createItemCatalog([{ ...itemCatalog.iron_dagger, name: "   " }])
    ).toThrow();
    expect(() =>
      createItemCatalog([
        {
          id: "empty_flask",
          name: "Empty Flask",
          kind: "consumable",
          tier: "common",
          description: "Nothing inside.",
          effect: { healHp: 0, restoreSoulBreath: 0, combatApCost: 2, explorationApCost: 0 },
        },
      ])
    ).toThrow();
  });

  it("verifies every loot chest across all zones references valid items and is reachable", () => {
    for (const zone of Object.values(zoneCatalog)) {
      const chests = zone.props.filter((p) => p.type === "chest");
      expect(chests.length).toBeGreaterThanOrEqual(1);
      expect(chests.length).toBeLessThanOrEqual(4);

      let session = createGameSession(zone, factionCatalog);
      // Iteratively open any reachable levers/unlockable doors so behind-door chests are validated
      let progress = true;
      while (progress) {
        progress = false;
        const openedDoorIds = new Set(
          session.doors.filter((d) => d.isOpen).map((d) => d.id)
        );
        for (const lever of session.levers) {
          if (openedDoorIds.has(lever.targetDoorId)) continue;
          const leverAdj = [
            { x: lever.x, y: lever.y },
            { x: lever.x + 1, y: lever.y },
            { x: lever.x - 1, y: lever.y },
            { x: lever.x, y: lever.y + 1 },
            { x: lever.x, y: lever.y - 1 },
          ];
          if (leverAdj.some((p) => findExplorationPath(session, "player", p) !== null)) {
            session = {
              ...session,
              doors: session.doors.map((d) =>
                d.id === lever.targetDoorId ? { ...d, isOpen: true, locked: false } : d
              ),
              levers: session.levers.map((l) =>
                l.id === lever.id ? { ...l, pulled: true } : l
              ),
            };
            progress = true;
          }
        }
        for (const door of session.doors) {
          if (door.isOpen) continue;
          if (door.locked && door.linkedLeverId && door.lockDifficulty <= 0) continue;
          const doorAdj = [
            { x: door.x + 1, y: door.y },
            { x: door.x - 1, y: door.y },
            { x: door.x, y: door.y + 1 },
            { x: door.x, y: door.y - 1 },
          ];
          if (doorAdj.some((p) => findExplorationPath(session, "player", p) !== null)) {
            session = {
              ...session,
              doors: session.doors.map((d) =>
                d.id === door.id ? { ...d, isOpen: true, locked: false } : d
              ),
            };
            progress = true;
          }
        }
      }
      for (const chest of chests) {
        for (const entry of chest.loot ?? []) {
          expect(Object.hasOwn(itemCatalog, entry.itemId)).toBe(true);
        }
        const adj = [
          { x: chest.position.x + 1, y: chest.position.y },
          { x: chest.position.x - 1, y: chest.position.y },
          { x: chest.position.x, y: chest.position.y + 1 },
          { x: chest.position.x, y: chest.position.y - 1 },
        ];
        const reachable = adj.some(
          (pos) => findExplorationPath(session, "player", pos) !== null
        );
        expect(reachable, `chest ${chest.id} in ${zone.id} should be reachable`).toBe(
          true
        );
      }
    }
  });
});

describe("Construct full-AP spawn, AP rebalance & Level-2 Ash Golem gate", () => {
  it("spawns newly shaped constructs with full AP so they can move and attack immediately", () => {
    const base = toggleCombatMode(startCellar(), "combat");
    expect(base.ok).toBe(true);
    if (!base.ok) return;

    const houndRes = shapeConstructInSession(
      base.session,
      constructCatalog,
      "clay_hound"
    );
    expect(houndRes.ok).toBe(true);
    if (!houndRes.ok) return;

    const hound = houndRes.session.combat.units.find(
      (u) => u.id === houndRes.unitId
    )!;
    expect(hound.maxAp).toBe(9);
    expect(hound.currentAp).toBe(9);
    expect(hound.attack.apCost).toBe(3);

    // Move 6 tiles (leaving 3 AP) and still have enough AP to strike (cost 3 AP)
    const afterMove = moveUnitInSession(houndRes.session, hound.id, {
      x: hound.position.x,
      y: hound.position.y + 6 <= 25 ? hound.position.y + 6 : hound.position.y - 6,
    });
    expect(afterMove.ok).toBe(true);
    if (!afterMove.ok) return;
    const movedHound = afterMove.session.combat.units.find(
      (u) => u.id === hound.id
    )!;
    expect(movedHound.currentAp).toBe(3);

    // Place an enemy adjacent and verify the hound attacks cleanly with its remaining 3 AP
    const placed: GameSessionState = {
      ...afterMove.session,
      combat: {
        ...afterMove.session.combat,
        units: afterMove.session.combat.units.map((u) =>
          u.id === "guard_1"
            ? { ...u, position: { x: movedHound.position.x + 1, y: movedHound.position.y } }
            : u
        ),
      },
    };
    const attacked = attackUnitInSession(placed, hound.id, "guard_1", itemCatalog);
    expect(attacked.ok).toBe(true);
    if (!attacked.ok) return;
    expect(
      attacked.session.combat.units.find((u) => u.id === hound.id)?.currentAp
    ).toBe(0);
  });

  it("blocks ash_golem below Level 2 and unlocks it at Level 2 with full stats", () => {
    const lv1 = startCellar();
    expect(lv1.level).toBe(1);
    expect(
      shapeConstructInSession(lv1, constructCatalog, "ash_golem")
    ).toMatchObject({
      ok: false,
      error: { code: "CONSTRUCT_LOCKED" },
    });

    const lv2: GameSessionState = { ...lv1, level: 2, xp: 100 };
    const shaped = shapeConstructInSession(lv2, constructCatalog, "ash_golem");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;
    const golem = shaped.session.combat.units.find(
      (u) => u.id === shaped.unitId
    )!;
    expect(golem.maxHp).toBe(115);
    expect(golem.armor).toBe(3);
    expect(golem.maxAp).toBe(8);
    expect(golem.currentAp).toBe(8);
    expect(golem.attack.apCost).toBe(4);
    expect(shaped.session.combat.bindingState.boundConstructs[0].lockedCost).toBe(
      65
    );
  });
});

describe("XP thresholds, kill rewards, multi-level-up & attribute spending", () => {
  it("matches locked level thresholds and enemy XP rewards", () => {
    expect(getXpThresholdForLevel(1)).toBe(0);
    expect(getXpThresholdForLevel(2)).toBe(100);
    expect(getXpThresholdForLevel(3)).toBe(250);
    expect(getXpThresholdForLevel(4)).toBe(450);
    expect(getXpThresholdForLevel(5)).toBe(700);
    expect(getLevelForXp(0)).toBe(1);
    expect(getLevelForXp(99)).toBe(1);
    expect(getLevelForXp(100)).toBe(2);
    expect(getLevelForXp(250)).toBe(3);
    expect(getLevelForXp(700)).toBe(5);
    expect(
      getEnemyXpReward({ id: "gate_captain_varek", name: "Gate-Captain Varek" })
    ).toBe(BOSS_VAREK_XP);
    expect(getEnemyXpReward({ id: "guard_1", name: "Iron Warden" })).toBe(45);
    expect(getEnemyXpReward({ id: "guard_2", name: "Vigil Arbalest" })).toBe(35);
  });

  it("awards XP, drops, zone-clear bonus once, restores HP/Breath, and handles multi-level-up", () => {
    const start = startCellar(77);
    const player = start.combat.units.find((u) => u.isPlayer)!;
    // Set player damaged near a 1-HP Varek boss (plus remove other enemies to trigger victory)
    const staged: GameSessionState = {
      ...start,
      xp: 90,
      mode: "combat",
      combat: {
        ...start.combat,
        bindingState: {
          ...start.combat.bindingState,
          currentSoulBreath: 20,
        },
        units: [
          { ...player, hp: 15, currentAp: 6, accuracy: 95 },
          {
            id: "gate_captain_varek",
            name: "Gate-Captain Varek",
            faction: "enemy",
            position: { x: player.position.x + 1, y: player.position.y },
            hp: 1,
            maxHp: 120,
            currentAp: 6,
            maxAp: 6,
            evasion: -50,
            attack: { type: "melee", damage: "1d6", range: 1, apCost: 4 },
          },
        ],
      },
    };

    const res = useSkill(
      staged,
      "player",
      "melee_strike",
      { unitId: "gate_captain_varek" },
      skillCatalog,
      itemCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // 90 + 120 (Varek) + 50 (zone clear bonus) = 260 XP -> Level 3 (2 levels gained -> +4 pts)
    expect(res.session.xp).toBe(90 + BOSS_VAREK_XP + ZONE_CLEAR_XP_BONUS);
    expect(res.session.level).toBe(3);
    expect(res.session.unspentAttributePoints).toBe(2 * ATTRIBUTE_POINTS_PER_LEVEL);
    expect(res.session.clearedBonusZones).toContain("foundry_cellar");

    // Restores player HP & Soul-Breath to full on level up
    const leveledPlayer = res.session.combat.units.find((u) => u.isPlayer)!;
    expect(leveledPlayer.hp).toBe(leveledPlayer.maxHp);
    expect(res.session.combat.bindingState.currentSoulBreath).toBe(
      getEffectiveMaxSoulBreath(res.session.combat.bindingState)
    );

    // Guaranteed rare gear dropped from Varek
    expect(getItemQuantity(res.session.inventory, "vareks_breaker_edge")).toBe(1);

    // Spend all 4 attribute points across Vitality, Soul-Breath, Power, and Guile
    const vit = spendAttributePoint(res.session, "vitality");
    expect(vit.ok).toBe(true);
    if (!vit.ok) return;
    const vitP = vit.session.combat.units.find((u) => u.isPlayer)!;
    expect(vitP.maxHp).toBe(leveledPlayer.maxHp + VITALITY_HP_PER_POINT);
    expect(vitP.hp).toBe(vitP.maxHp);

    const sb = spendAttributePoint(vit.session, "soulBreath");
    expect(sb.ok).toBe(true);
    if (!sb.ok) return;
    expect(sb.session.combat.bindingState.maxSoulBreath).toBe(
      res.session.combat.bindingState.maxSoulBreath + SOUL_BREATH_PER_POINT
    );

    const pwr = spendAttributePoint(sb.session, "power");
    expect(pwr.ok).toBe(true);
    if (!pwr.ok) return;
    const pwrP = pwr.session.combat.units.find((u) => u.isPlayer)!;
    expect(pwrP.bonusDamage).toBe(
      (leveledPlayer.bonusDamage ?? 0) + POWER_DAMAGE_PER_POINT
    );
    // Power bonus applies once (+2) to both melee and spell skills (no double counting)
    expect(getUnitSkillDamageBonus(pwrP, skillCatalog.melee_strike)).toBe(2);
    expect(getUnitSkillDamageBonus(pwrP, skillCatalog.cinder_bolt)).toBe(2);

    const guile = spendAttributePoint(pwr.session, "guile");
    expect(guile.ok).toBe(true);
    if (!guile.ok) return;
    expect(guile.session.skills.persuasion).toBe(
      (res.session.skills.persuasion ?? 0) + GUILE_CHECK_BONUS_PER_POINT
    );
    expect(guile.session.skills.lore).toBe(
      (res.session.skills.lore ?? 0) + GUILE_CHECK_BONUS_PER_POINT
    );
    expect(guile.session.unspentAttributePoints).toBe(0);

    // Reject spending when 0 points remain
    expect(spendAttributePoint(guile.session, "vitality")).toMatchObject({
      ok: false,
      error: { code: "NO_ATTRIBUTE_POINTS" },
    });
  });

  it("rolls deterministic guard drops for a fixed RNG seed", () => {
    const r1 = rollEnemyDrop(
      { id: "guard_1", name: "Iron Warden" },
      12345,
      itemCatalog,
      STARTER_INVENTORY,
      EMPTY_EQUIPPED_ITEMS
    );
    const r2 = rollEnemyDrop(
      { id: "guard_1", name: "Iron Warden" },
      12345,
      itemCatalog,
      STARTER_INVENTORY,
      EMPTY_EQUIPPED_ITEMS
    );
    expect(r1).toEqual(r2);
  });
});

describe("Equipment, potions, chests & save/load backward compatibility", () => {
  it("equips, swaps, and unequips across all 3 slots with exact stat recalculation", () => {
    const base = startCellar();
    const withGear: GameSessionState = {
      ...base,
      inventory: [
        ...base.inventory,
        { itemId: "iron_dagger", quantity: 1 },
        { itemId: "ash_tempered_blade", quantity: 1 },
        { itemId: "wardens_cuirass", quantity: 1 },
        { itemId: "sovereign_signet", quantity: 1 },
      ],
    };

    const p0 = withGear.combat.units.find((u) => u.isPlayer)!;
    const eqW1 = equipItem(withGear, "iron_dagger", itemCatalog);
    expect(eqW1.ok).toBe(true);
    if (!eqW1.ok) return;
    expect(eqW1.session.combat.units.find((u) => u.isPlayer)?.bonusDamage).toBe(2);

    // Swap weapon -> iron_dagger returns to inventory, bonus becomes +4
    const eqW2 = equipItem(eqW1.session, "ash_tempered_blade", itemCatalog);
    expect(eqW2.ok).toBe(true);
    if (!eqW2.ok) return;
    expect(eqW2.session.combat.units.find((u) => u.isPlayer)?.bonusDamage).toBe(4);
    expect(getItemQuantity(eqW2.session.inventory, "iron_dagger")).toBe(1);
    expect(getItemQuantity(eqW2.session.inventory, "ash_tempered_blade")).toBe(0);

    // Equip armor (+3 armor, +35 max HP without free healing)
    const eqA = equipItem(eqW2.session, "wardens_cuirass", itemCatalog);
    expect(eqA.ok).toBe(true);
    if (!eqA.ok) return;
    const pA = eqA.session.combat.units.find((u) => u.isPlayer)!;
    expect(pA.armor).toBe((p0.armor ?? 0) + 3);
    expect(pA.maxHp).toBe(p0.maxHp + 35);
    expect(pA.hp).toBe(p0.hp);

    // Equip relic (+40 max Breath, +5 regen, +3 guile)
    const eqR = equipItem(eqA.session, "sovereign_signet", itemCatalog);
    expect(eqR.ok).toBe(true);
    if (!eqR.ok) return;
    expect(eqR.session.combat.bindingState.maxSoulBreath).toBe(140);
    expect(eqR.session.combatBreathRegen).toBe(withGear.combatBreathRegen + 5);
    expect(eqR.session.skills.persuasion).toBe(
      (withGear.skills.persuasion ?? 0) + 3
    );
    expect(eqR.session.skills.lore).toBe((withGear.skills.lore ?? 0) + 3);

    // Unequip relic restores original values and returns item to inventory
    const uneqR = unequipSlot(eqR.session, "relic", itemCatalog);
    expect(uneqR.ok).toBe(true);
    if (!uneqR.ok) return;
    expect(uneqR.session.equippedItemIds.relic).toBeNull();
    expect(uneqR.session.combat.bindingState.maxSoulBreath).toBe(100);
    expect(uneqR.session.combatBreathRegen).toBe(withGear.combatBreathRegen);
    expect(getItemQuantity(uneqR.session.inventory, "sovereign_signet")).toBe(1);

    // Reject invalid operations
    expect(equipItem(uneqR.session, "crimson_draught", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "NOT_EQUIPPABLE" },
    });
    expect(equipItem(uneqR.session, "riveted_brigandine", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "ITEM_NOT_OWNED" },
    });
    expect(unequipSlot(uneqR.session, "relic", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "SLOT_EMPTY" },
    });
  });

  it("enforces potion AP costs, clamps healing/breath to max, and rejects full/empty states", () => {
    const start = startCellar();
    expect(usePotion(start, "crimson_draught", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "ALREADY_FULL" },
    });

    // Exploration: 0 AP, restores up to 40 HP clamped to maxHp
    const hurt: GameSessionState = {
      ...start,
      combat: {
        ...start.combat,
        units: start.combat.units.map((u) =>
          u.isPlayer ? { ...u, hp: u.maxHp - 25 } : u
        ),
      },
    };
    const drankExplore = usePotion(hurt, "crimson_draught", itemCatalog);
    expect(drankExplore.ok).toBe(true);
    if (!drankExplore.ok) return;
    expect(drankExplore.healedHp).toBe(25);
    expect(getItemQuantity(drankExplore.session.inventory, "crimson_draught")).toBe(1);

    // Combat: 2 AP cost for Aether Vial, clamped to effective max with bound construct
    const shaped = shapeConstructInSession(
      drankExplore.session,
      constructCatalog,
      "clay_hound"
    );
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;
    const combatStart: GameSessionState = {
      ...shaped.session,
      mode: "combat",
      combat: {
        ...shaped.session.combat,
        bindingState: {
          ...shaped.session.combat.bindingState,
          currentSoulBreath: 50,
        },
        units: shaped.session.combat.units.map((u) =>
          u.isPlayer ? { ...u, currentAp: 2 } : u
        ),
      },
    };
    const drankVial = usePotion(combatStart, "aether_vial", itemCatalog);
    expect(drankVial.ok).toBe(true);
    if (!drankVial.ok) return;
    // max 100 - 25 locked = 75 effective max -> restores 25 (50 -> 75)
    expect(drankVial.restoredBreath).toBe(25);
    expect(drankVial.session.combat.bindingState.currentSoulBreath).toBe(75);
    expect(
      drankVial.session.combat.units.find((u) => u.isPlayer)?.currentAp
    ).toBe(0);
    expect(getItemQuantity(drankVial.session.inventory, "aether_vial")).toBe(0);

    // Out of stock
    expect(usePotion(drankVial.session, "aether_vial", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "OUT_OF_STOCK" },
    });

    // Insufficient AP in combat
    const lowAp: GameSessionState = {
      ...drankVial.session,
      combat: {
        ...drankVial.session.combat,
        units: drankVial.session.combat.units.map((u) =>
          u.isPlayer ? { ...u, hp: 10, currentAp: 1 } : u
        ),
      },
    };
    expect(usePotion(lowAp, "crimson_draught", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_AP" },
    });
  });

  it("persists looted chests across zone travel and save/load, and defaults legacy saves cleanly", () => {
    const start = startCellar();
    const chest = start.props.find((p) => p.id === "cellar_starter_chest")!;
    const looted = openLootChest(start, chest.id, itemCatalog);
    expect(looted.ok).toBe(true);
    if (!looted.ok) return;
    expect(getItemQuantity(looted.session.inventory, "iron_dagger")).toBe(1);
    expect(getItemQuantity(looted.session.inventory, "soot_gambeson")).toBe(1);
    expect(looted.session.factions.flags[getChestFlagId(chest)]).toBe(true);

    // Cannot open twice
    expect(openLootChest(looted.session, chest.id, itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "ALREADY_OPENED" },
    });

    // Clear cellar hostiles so Foundry Courtyard unlocks linearly
    const cellarCleared = {
      ...looted.session,
      combat: {
        ...looted.session.combat,
        units: looted.session.combat.units.map((u) =>
          u.faction === "enemy" ? { ...u, hp: 0 } : u
        ),
      },
    };

    // Travel to courtyard and back -> chest stays looted and items stay carried
    const toCourtyard = travelToZone(
      cellarCleared,
      "foundry_courtyard",
      worldMapCatalog,
      zoneCatalog
    );
    expect(toCourtyard.ok).toBe(true);
    if (!toCourtyard.ok) return;
    const back = travelToZone(
      toCourtyard.session,
      "foundry_cellar",
      worldMapCatalog,
      zoneCatalog
    );
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(openLootChest(back.session, chest.id, itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "ALREADY_OPENED" },
    });
    expect(getItemQuantity(back.session.inventory, "iron_dagger")).toBe(1);

    // Full save/load round-trip
    const saved = deserializeSession(serializeSession(back.session));
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.session.inventory).toEqual(back.session.inventory);
    expect(saved.session.factions.flags[getChestFlagId(chest)]).toBe(true);

    // Legacy save missing all 0.11.0 fields defaults cleanly
    const legacy = JSON.parse(serializeSession(start)) as Record<string, unknown>;
    delete legacy.level;
    delete legacy.xp;
    delete legacy.unspentAttributePoints;
    delete legacy.clearedBonusZones;
    delete legacy.inventory;
    delete legacy.equippedItemIds;

    const restoredLegacy = deserializeSession(JSON.stringify(legacy));
    expect(restoredLegacy.ok).toBe(true);
    if (!restoredLegacy.ok) return;
    expect(restoredLegacy.session.level).toBe(1);
    expect(restoredLegacy.session.xp).toBe(0);
    expect(restoredLegacy.session.unspentAttributePoints).toBe(0);
    expect(restoredLegacy.session.clearedBonusZones).toEqual([]);
    expect(restoredLegacy.session.inventory).toEqual(STARTER_INVENTORY);
    expect(restoredLegacy.session.equippedItemIds).toEqual(EMPTY_EQUIPPED_ITEMS);
  });
});
