import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawSkills from "../data/skills.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import { SoundEngine } from "../src/audio/soundEngine";
import {
  ARBALEST_GOLD,
  BOSS_VAREK_GOLD,
  STANDARD_GUARD_GOLD,
  STARTING_GOLD,
  attackUnitInSession,
  buyMerchantItem,
  chooseDialogueOptionInSession,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createSkillCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  drinkVialPedestalInSession,
  equipItem,
  evaluateQuests,
  getEnemyGoldReward,
  getItemQuantity,
  getItemSellValue,
  getMerchantStock,
  getQuestStates,
  openLootChest,
  openPedestalInSession,
  sellInventoryItem,
  serializeSession,
  startDialogueInSession,
  toggleCombatMode,
  travelToZone,
  useSkill,
  type GameSessionState,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const skillCatalog = createSkillCatalog(rawSkills);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMapCatalog = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function startCellar(seed = 7): GameSessionState {
  return createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
    seed,
  });
}

describe("Quest catalog & item Gold pricing Zod validation", () => {
  it("validates data/quests.json with all 18 Main Story, Chapter 1, Chapter 2, Civil War, and Faction Allegiance quests", () => {
    expect(questCatalog.list).toHaveLength(18);
    expect(Object.keys(questCatalog.byId)).toEqual([
      "main_act1_broken_kilns",
      "main_act2_price_of_freedom",
      "main_act3_outlands_threshold",
      "first_shaping",
      "arm_yourself",
      "escape_cellar",
      "forbidden_vial",
      "purge_courtyard",
      "topple_varek",
      "cross_the_cistern",
      "shatter_the_crucible",
      "vigil_iron_decree",
      "hearth_liberation_pact",
      "ledger_silver_charter",
      "covenant_of_ash",
      "oath_iron_covenant",
      "oath_ashbound",
      "oath_free_artificers",
    ]);
    expect(questCatalog.byId.first_shaping.rewards.xp).toBe(35);
    expect(questCatalog.byId.first_shaping.rewards.gold).toBe(25);
    expect(questCatalog.byId.arm_yourself.rewards.xp).toBe(30);
    expect(questCatalog.byId.arm_yourself.rewards.items).toEqual([
      { itemId: "crimson_draught", quantity: 1 },
    ]);
    expect(questCatalog.byId.escape_cellar.rewards.xp).toBe(60);
    expect(questCatalog.byId.escape_cellar.rewards.gold).toBe(40);
    expect(questCatalog.byId.forbidden_vial.rewards.xp).toBe(40);
    expect(questCatalog.byId.forbidden_vial.rewards.gold).toBe(35);
    expect(questCatalog.byId.purge_courtyard.rewards.xp).toBe(80);
    expect(questCatalog.byId.purge_courtyard.rewards.gold).toBe(60);
    expect(questCatalog.byId.purge_courtyard.rewards.items).toEqual([
      { itemId: "crimson_draught", quantity: 1 },
    ]);
    expect(questCatalog.byId.topple_varek.rewards.xp).toBe(120);
    expect(questCatalog.byId.topple_varek.rewards.gold).toBe(100);
  });

  it("rejects duplicate quest ids, blank titles, and invalid negative rewards", () => {
    expect(() =>
      createQuestCatalog([
        questCatalog.byId.escape_cellar,
        questCatalog.byId.escape_cellar,
      ])
    ).toThrow(/Duplicate quest id/);
    expect(() =>
      createQuestCatalog([
        { ...questCatalog.byId.escape_cellar, title: "   " },
      ])
    ).toThrow();
    expect(() =>
      createQuestCatalog([
        {
          ...questCatalog.byId.escape_cellar,
          rewards: { xp: -10, gold: 0, items: [] },
        },
      ])
    ).toThrow();
    expect(() =>
      createQuestCatalog([
        {
          id: "bad_flag_quest",
          title: "Bad Flag",
          description: "No flags specified.",
          objective: { type: "any_flag", flags: [] },
          rewards: { xp: 10, gold: 5, items: [] },
        },
      ])
    ).toThrow();
  });

  it("validates item Gold prices, Zod defaults, and 50% sell value calculation", () => {
    expect(itemCatalog.crimson_draught.value).toBe(25);
    expect(itemCatalog.aether_vial.value).toBe(30);
    expect(itemCatalog.iron_dagger.value).toBe(30);
    expect(itemCatalog.ash_tempered_blade.value).toBe(65);
    expect(itemCatalog.vareks_breaker_edge.value).toBe(120);

    expect(getItemSellValue(itemCatalog.crimson_draught)).toBe(12);
    expect(getItemSellValue(itemCatalog.ash_tempered_blade)).toBe(32);
    expect(getItemSellValue(itemCatalog.vareks_breaker_edge)).toBe(60);

    // Zod default applies when value is omitted in legacy/minimal raw item definitions
    const minimalEquip = { ...rawItems[0] };
    delete (minimalEquip as { value?: number }).value;
    const minimalCatalog = createItemCatalog([minimalEquip]);
    expect(minimalCatalog[minimalEquip.id].value).toBe(30);

    expect(() =>
      createItemCatalog([{ ...rawItems[0], value: -5 }])
    ).toThrow();
  });

  it("validates chest Gold bonuses (15g-75g) across all zones", () => {
    for (const zone of Object.values(zoneCatalog)) {
      const chests = zone.props.filter((p) => p.type === "chest");
      expect(chests.length).toBeGreaterThanOrEqual(1);
      for (const chest of chests) {
        expect(chest.gold).toBeDefined();
        expect(chest.gold!).toBeGreaterThanOrEqual(15);
        expect(chest.gold!).toBeLessThanOrEqual(75);
      }
    }
  });
});

describe("Gold drops from enemies and loot chests", () => {
  it("computes tiered Gold rewards for wardens, arbalests, and Gate-Captain Varek", () => {
    expect(getEnemyGoldReward({ id: "guard_1", name: "Iron Warden" })).toBe(
      STANDARD_GUARD_GOLD
    );
    expect(getEnemyGoldReward({ id: "guard_2", name: "Vigil Arbalest" })).toBe(
      ARBALEST_GOLD
    );
    expect(
      getEnemyGoldReward({ id: "gate_captain_varek", name: "Gate-Captain Varek" })
    ).toBe(BOSS_VAREK_GOLD);
  });

  it("awards Gold when defeating an enemy via attackUnitInSession", () => {
    const base = startCellar();
    expect(base.gold).toBe(STARTING_GOLD);

    const guard = base.combat.units.find((u) => u.id === "guard_1")!;
    const player = base.combat.units.find((u) => u.isPlayer)!;
    const staged: GameSessionState = {
      ...base,
      mode: "combat",
      combat: {
        ...base.combat,
        units: base.combat.units.map((u) => {
          if (u.id === player.id) {
            return {
              ...u,
              position: { x: guard.position.x - 1, y: guard.position.y },
              accuracy: 100,
              bonusDamage: 100,
              currentAp: u.maxAp,
            };
          }
          if (u.id === guard.id) {
            return { ...u, hp: 1, evasion: -100, armor: 0 };
          }
          return u;
        }),
      },
    };

    const res = attackUnitInSession(
      staged,
      player.id,
      guard.id,
      itemCatalog,
      questCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.gold).toBe(STARTING_GOLD + STANDARD_GUARD_GOLD);
    expect(
      res.session.log.some((line) => line.includes(`+${STANDARD_GUARD_GOLD} Gold`))
    ).toBe(true);
  });

  it("grants bonus Gold once when opening a loot chest", () => {
    const base = startCellar();
    const chest = base.props.find((p) => p.id === "cellar_starter_chest")!;
    const opened = openLootChest(base, chest.id, itemCatalog);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    expect(opened.goldLooted).toBe(chest.gold);
    expect(opened.session.gold).toBe(STARTING_GOLD + (chest.gold ?? 0));
    expect(
      opened.session.log.some((line) => line.includes(`${chest.gold} Gold`))
    ).toBe(true);

    const reopen = openLootChest(opened.session, chest.id, itemCatalog);
    expect(reopen.ok).toBe(false);
    if (!reopen.ok) {
      expect(reopen.error.code).toBe("ALREADY_OPENED");
    }
  });
});

describe("Merchant stock, buying, and selling", () => {
  it("lists unlimited potions plus unowned/unequipped curated gear", () => {
    let session = startCellar();
    const initialStock = getMerchantStock(session, itemCatalog);
    expect(initialStock.some((e) => e.item.id === "crimson_draught" && e.unlimited)).toBe(true);
    expect(initialStock.some((e) => e.item.id === "aether_vial" && e.unlimited)).toBe(true);
    expect(initialStock.some((e) => e.item.id === "iron_dagger" && !e.unlimited)).toBe(true);

    // Buying iron_dagger removes it from gear stock but leaves potions unlimited
    const funded: GameSessionState = { ...session, gold: 200 };
    const boughtDagger = buyMerchantItem(funded, "iron_dagger", itemCatalog);
    expect(boughtDagger.ok).toBe(true);
    if (!boughtDagger.ok) return;
    session = boughtDagger.session;

    expect(
      getMerchantStock(session, itemCatalog).some((e) => e.item.id === "iron_dagger")
    ).toBe(false);

    // Equipping iron_dagger still keeps it hidden from merchant stock
    const equipped = equipItem(session, "iron_dagger", itemCatalog);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    expect(
      getMerchantStock(equipped.session, itemCatalog).some(
        (e) => e.item.id === "iron_dagger"
      )
    ).toBe(false);

    // Potions remain unlimited even after purchasing multiple copies
    const boughtPotion = buyMerchantItem(session, "crimson_draught", itemCatalog);
    expect(boughtPotion.ok).toBe(true);
    if (!boughtPotion.ok) return;
    expect(getItemQuantity(boughtPotion.session.inventory, "crimson_draught")).toBe(3);
    expect(
      getMerchantStock(boughtPotion.session, itemCatalog).some(
        (e) => e.item.id === "crimson_draught" && e.unlimited
      )
    ).toBe(true);
  });

  it("rejects buying with insufficient gold, already-owned gear, unknown items, or during combat", () => {
    const base = startCellar(); // starts with 25g
    const tooExpensive = buyMerchantItem(base, "aether_vial", itemCatalog); // 30g
    expect(tooExpensive.ok).toBe(false);
    if (!tooExpensive.ok) {
      expect(tooExpensive.error.code).toBe("INSUFFICIENT_GOLD");
    }

    const rich: GameSessionState = { ...base, gold: 200 };
    const boughtGear = buyMerchantItem(rich, "soot_gambeson", itemCatalog);
    expect(boughtGear.ok).toBe(true);
    if (!boughtGear.ok) return;
    const duplicate = buyMerchantItem(boughtGear.session, "soot_gambeson", itemCatalog);
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.code).toBe("ALREADY_OWNED");
    }

    const unknown = buyMerchantItem(rich, "imaginary_sword", itemCatalog);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe("UNKNOWN_ITEM");
    }

    const combat = toggleCombatMode(rich, "combat");
    expect(combat.ok).toBe(true);
    if (!combat.ok) return;
    const inCombat = buyMerchantItem(combat.session, "crimson_draught", itemCatalog);
    expect(inCombat.ok).toBe(false);
    if (!inCombat.ok) {
      expect(inCombat.error.code).toBe("NOT_EXPLORATION_MODE");
    }
  });

  it("sells carried items at 50% value and rejects equipped, unowned, or combat sales", () => {
    const base = startCellar();
    // Starter inventory includes 2 crimson_draught (25g -> 12g sell value)
    const sold = sellInventoryItem(base, "crimson_draught", itemCatalog);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.goldEarned).toBe(12);
    expect(sold.session.gold).toBe(STARTING_GOLD + 12);
    expect(getItemQuantity(sold.session.inventory, "crimson_draught")).toBe(1);

    // Unowned item rejection
    const unowned = sellInventoryItem(sold.session, "wardens_cuirass", itemCatalog);
    expect(unowned.ok).toBe(false);
    if (!unowned.ok) {
      expect(unowned.error.code).toBe("ITEM_NOT_OWNED");
    }

    // Buy + equip iron_dagger, verify selling while equipped is blocked
    const rich: GameSessionState = { ...sold.session, gold: 100 };
    const bought = buyMerchantItem(rich, "iron_dagger", itemCatalog);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    const equipped = equipItem(bought.session, "iron_dagger", itemCatalog);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;

    const sellEquipped = sellInventoryItem(equipped.session, "iron_dagger", itemCatalog);
    expect(sellEquipped.ok).toBe(false);
    if (!sellEquipped.ok) {
      expect(sellEquipped.error.code).toBe("ITEM_EQUIPPED");
    }

    // Combat rejection
    const combat = toggleCombatMode(equipped.session, "combat");
    expect(combat.ok).toBe(true);
    if (!combat.ok) return;
    const sellCombat = sellInventoryItem(combat.session, "crimson_draught", itemCatalog);
    expect(sellCombat.ok).toBe(false);
    if (!sellCombat.ok) {
      expect(sellCombat.error.code).toBe("NOT_EXPLORATION_MODE");
    }
  });
});

describe("Auto-completing Chapter 1 quests without double-firing", () => {
  it("completes escape_cellar on clearing the cellar, triggers level-up, and never double-rewards", () => {
    const base = startCellar();
    const statesBefore = getQuestStates(base, questCatalog, zoneCatalog, itemCatalog);
    const cellarBefore = statesBefore.find((s) => s.quest.id === "escape_cellar")!;
    expect(cellarBefore.completed).toBe(false);
    expect(cellarBefore.progressLabel).toBe("0 / 3 Hostiles");

    // Stage 2 guards dead, 1 alive at 1 HP in cellar
    const player = base.combat.units.find((u) => u.isPlayer)!;
    const guard = base.combat.units.find((u) => u.id === "guard_1")!;
    const staged: GameSessionState = {
      ...base,
      mode: "combat",
      xp: 0,
      level: 1,
      combat: {
        ...base.combat,
        units: base.combat.units.map((u) => {
          if (u.id === player.id) {
            return {
              ...u,
              position: { x: guard.position.x - 1, y: guard.position.y },
              accuracy: 100,
              bonusDamage: 100,
              currentAp: u.maxAp,
            };
          }
          if (u.id === guard.id) {
            return { ...u, hp: 1, evasion: -100, armor: 0 };
          }
          if (u.faction === "enemy") {
            return { ...u, hp: 0 };
          }
          return u;
        }),
      },
    };

    const res = useSkill(
      staged,
      player.id,
      "melee_strike",
      { unitId: guard.id },
      skillCatalog,
      itemCatalog,
      questCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const after = res.session;
    // 45 (guard kill) + 50 (zone clear bonus) + 60 (escape_cellar quest) = 155 XP -> Level 2!
    expect(after.completedQuestIds).toContain("escape_cellar");
    expect(after.xp).toBe(155);
    expect(after.level).toBe(2);
    expect(after.unspentAttributePoints).toBe(2);
    // 25 (start) + 18 (warden drop) + 40 (quest) = 83 Gold
    expect(after.gold).toBe(STARTING_GOLD + STANDARD_GUARD_GOLD + 40);

    const cellarAfter = getQuestStates(after, questCatalog, zoneCatalog, itemCatalog).find(
      (s) => s.quest.id === "escape_cellar"
    )!;
    expect(cellarAfter.completed).toBe(true);
    expect(cellarAfter.progressLabel).toBe("Completed ✓");

    // Re-evaluating quests MUST NOT double-reward
    const reeval = evaluateQuests(after, questCatalog, itemCatalog, zoneCatalog);
    expect(reeval.completedNow).toHaveLength(0);
    expect(reeval.session.xp).toBe(after.xp);
    expect(reeval.session.gold).toBe(after.gold);
  });

  it("completes forbidden_vial once via pedestal decision (and does not double-fire via Veylan dialogue)", () => {
    const base = startCellar();
    const opened = openPedestalInSession(base, "storeroom_vial");
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const drank = drinkVialPedestalInSession(
      opened.session,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(drank.ok).toBe(true);
    if (!drank.ok) return;
    expect(drank.session.completedQuestIds).toContain("forbidden_vial");
    expect(drank.session.xp).toBe(40);
    expect(drank.session.gold).toBe(STARTING_GOLD + 35);

    // Accepting Veylan's vial afterwards must not double-grant forbidden_vial reward
    const started = startDialogueInSession(drank.session, "veylan", dialogueCatalog);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const chose = chooseDialogueOptionInSession(
      started.session,
      "drink_vial",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(chose.ok).toBe(true);
    if (!chose.ok) return;
    expect(chose.session.completedQuestIds.filter((id) => id === "forbidden_vial")).toHaveLength(1);
    expect(chose.session.xp).toBe(40);
    expect(chose.session.gold).toBe(STARTING_GOLD + 35);
  });

  it("completes purge_courtyard with +80 XP, +60 Gold, and +1 Crimson Draught", () => {
    const base: GameSessionState = {
      ...startCellar(),
      completedQuestIds: ["escape_cellar"],
    };
    const traveled = travelToZone(base, "foundry_courtyard", worldMapCatalog, zoneCatalog);
    expect(traveled.ok).toBe(true);
    if (!traveled.ok) return;

    const beforePotions = getItemQuantity(traveled.session.inventory, "crimson_draught");
    const courtyardCleared: GameSessionState = {
      ...traveled.session,
      combat: {
        ...traveled.session.combat,
        units: traveled.session.combat.units.map((u) =>
          u.faction === "enemy" ? { ...u, hp: 0 } : u
        ),
      },
    };

    const evaluated = evaluateQuests(courtyardCleared, questCatalog, itemCatalog, zoneCatalog);
    expect(evaluated.completedNow.map((q) => q.id)).toContain("purge_courtyard");
    expect(evaluated.session.xp).toBe(80);
    expect(evaluated.session.gold).toBe(STARTING_GOLD + 60);
    expect(getItemQuantity(evaluated.session.inventory, "crimson_draught")).toBe(
      beforePotions + 1
    );
  });

  it("completes topple_varek when Gate-Captain Varek is defeated at Warden's Gate", () => {
    const base: GameSessionState = {
      ...startCellar(),
      completedQuestIds: ["escape_cellar", "purge_courtyard"],
    };
    const toCourtyard = travelToZone(base, "foundry_courtyard", worldMapCatalog, zoneCatalog);
    expect(toCourtyard.ok).toBe(true);
    if (!toCourtyard.ok) return;
    const toGate = travelToZone(toCourtyard.session, "wardens_gate", worldMapCatalog, zoneCatalog);
    expect(toGate.ok).toBe(true);
    if (!toGate.ok) return;

    const staged: GameSessionState = {
      ...toGate.session,
      combat: {
        ...toGate.session.combat,
        units: toGate.session.combat.units.map((u) =>
          u.id === "gate_captain_varek" ? { ...u, hp: 0 } : u
        ),
      },
    };

    const evaluated = evaluateQuests(staged, questCatalog, itemCatalog, zoneCatalog);
    expect(evaluated.completedNow.map((q) => q.id)).toContain("topple_varek");
    expect(evaluated.session.xp).toBe(120);
    expect(evaluated.session.level).toBe(2);
    expect(evaluated.session.gold).toBe(STARTING_GOLD + 100);
  });
});

describe("Save/load round-trip, legacy defaults, and headless SoundEngine", () => {
  it("persists gold and completedQuestIds across save/load and defaults missing fields on legacy saves", () => {
    const base = startCellar();
    const updated: GameSessionState = {
      ...base,
      gold: 135,
      completedQuestIds: ["forbidden_vial"],
    };
    const loaded = deserializeSession(serializeSession(updated));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.session.gold).toBe(135);
    expect(loaded.session.completedQuestIds).toEqual(["forbidden_vial"]);

    // Strip gold and completedQuestIds to simulate a 0.11.0 legacy save
    const rawObj = JSON.parse(serializeSession(base)) as Record<string, unknown>;
    delete rawObj.gold;
    delete rawObj.completedQuestIds;
    const legacyLoaded = deserializeSession(JSON.stringify(rawObj));
    expect(legacyLoaded.ok).toBe(true);
    if (!legacyLoaded.ok) return;
    expect(legacyLoaded.session.gold).toBe(STARTING_GOLD);
    expect(legacyLoaded.session.completedQuestIds).toEqual([]);
  });

  it("no-ops safely in headless Node test runtime without AudioContext", () => {
    const engine = new SoundEngine();
    expect(engine.isMuted()).toBe(false);
    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.play("ui_click")).not.toThrow();
    expect(() => engine.play("footstep")).not.toThrow();
    expect(() => engine.play("melee_hit")).not.toThrow();
    expect(() => engine.play("spell_fire")).not.toThrow();
    expect(() => engine.play("spell_arcane")).not.toThrow();
    expect(() => engine.play("heal")).not.toThrow();
    expect(() => engine.play("shape")).not.toThrow();
    expect(() => engine.play("loot")).not.toThrow();
    expect(() => engine.play("level_up")).not.toThrow();
    expect(() => engine.play("turn_end")).not.toThrow();
    expect(() => engine.play("travel")).not.toThrow();
    expect(engine.toggleMute()).toBe(true);
    expect(engine.isMuted()).toBe(true);
    expect(engine.toggleMute()).toBe(false);
  });
});
