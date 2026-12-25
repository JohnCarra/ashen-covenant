import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawRecipes from "../data/recipes.json";
import rawSkills from "../data/skills.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import { SoundEngine } from "../src/audio/soundEngine";
import {
  ZoneDefinitionSchema,
  addItemToInventory,
  advanceEnemyPatrols,
  attackUnit,
  attackUnitInSession,
  checkPatrolAggroTrigger,
  craftRecipe,
  createClassCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createRecipeCatalog,
  createSkillCatalog,
  createTacticalStatusDebuff,
  createWorldMapCatalog,
  createZoneCatalog,
  describeForgeTooltip,
  deserializeSession,
  endTurn,
  formatDebuffTooltip,
  getAlertedHostileIds,
  getAvailableRecipes,
  getForgeAt,
  getItemQuantity,
  getReachableTiles,
  interactWithDoor,
  isPlayerNearForge,
  moveUnit,
  moveUnitInSession,
  runEnemyTurn,
  serializeSession,
  stepUnitInExploration,
  toggleCombatMode,
  travelToZone,
  usePotion,
  useSkill,
  useTacticalItem,
  type GameSessionState,
  type ZoneDefinition,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);
const itemCatalog = createItemCatalog(rawItems);
const recipeCatalog = createRecipeCatalog(rawRecipes, itemCatalog);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMapCatalog = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function makeTestArena(overrides: Partial<ZoneDefinition> = {}): ZoneDefinition {
  const walls: { x: number; y: number }[] = [];
  for (let x = 0; x < 14; x++) {
    walls.push({ x, y: 0 }, { x, y: 8 });
  }
  for (let y = 1; y < 8; y++) {
    walls.push({ x: 0, y }, { x: 13, y });
  }
  return ZoneDefinitionSchema.parse({
    id: "tactical_test_arena",
    name: "Tactical Test Arena",
    description: "Deterministic chamber for crafting, status, and patrol tests.",
    theme: "foundry_interior",
    width: 14,
    height: 9,
    walls,
    surfaces: [],
    props: [],
    playerStart: { x: 2, y: 4 },
    exitTile: { x: 12, y: 4 },
    npcs: [],
    enemies: [
      {
        id: "armored_warden",
        name: "Armored Warden",
        position: { x: 5, y: 4 },
        hp: 40,
        maxHp: 40,
        maxAp: 6,
        initiative: 4,
        armor: 3,
        accuracy: 100,
        evasion: -100,
        critChance: 0,
        critMultiplier: 1.5,
        attack: {
          type: "melee",
          damage: "6",
          range: 1,
          apCost: 4,
        },
      },
    ],
    doors: [],
    levers: [],
    traps: [],
    forges: [
      {
        id: "arena_forge",
        name: "Arena Shaping Anvil",
        x: 3,
        y: 4,
      },
    ],
    ...overrides,
  });
}

function makeHexerCombatSession(zone: ZoneDefinition): GameSessionState {
  const base = createGameSession(zone, factionCatalog, {
    seed: 77,
    classCatalog,
    skillCatalog,
    creation: {
      classId: "ash_hexer",
      attributes: { vitality: 0, soulBreath: 0, power: 0, guile: 0 },
      skillIds: ["melee_strike", "cinder_bolt", "mend_construct", "blight_dart"],
    },
  });
  return {
    ...base,
    mode: "combat",
    combat: {
      ...base.combat,
      units: base.combat.units.map((u) =>
        u.isPlayer ? { ...u, accuracy: 100, critChance: 0 } : u
      ),
    },
  };
}

describe("Forge Crafting: Zod recipe validation, availability, and atomic craftRecipe", () => {
  it("validates data/recipes.json with all 8 recipes and rejects malformed/duplicate recipes", () => {
    expect(recipeCatalog.list).toHaveLength(8);
    expect(recipeCatalog.list.map((r) => r.id)).toEqual([
      "craft_forgefire_blade",
      "craft_ashscale_hauberk",
      "craft_ember_signet",
      "craft_acid_flask",
      "craft_concussion_bomb",
      "craft_sunforged_halberd",
      "craft_cinderwood_brigandine",
      "craft_outlands_binding_prism",
    ]);

    expect(() =>
      createRecipeCatalog([rawRecipes[0], rawRecipes[0]], itemCatalog)
    ).toThrow(/Duplicate recipe id/);
    expect(() =>
      createRecipeCatalog(
        [{ ...rawRecipes[0], outputItemId: "nonexistent_blade" }],
        itemCatalog
      )
    ).toThrow(/unknown outputItemId/);
    expect(() =>
      createRecipeCatalog(
        [
          {
            ...rawRecipes[0],
            ingredients: [{ itemId: "nonexistent_reagent", quantity: 1 }],
          },
        ],
        itemCatalog
      )
    ).toThrow(/unknown ingredient/);
    expect(() =>
      createRecipeCatalog(
        [
          {
            ...rawRecipes[0],
            ingredients: [
              { itemId: "cinder_core", quantity: 1 },
              { itemId: "cinder_core", quantity: 2 },
            ],
          },
        ],
        itemCatalog
      )
    ).toThrow(/Duplicate ingredient/);
    expect(() =>
      createRecipeCatalog([{ ...rawRecipes[0], ingredients: [] }], itemCatalog)
    ).toThrow();
    expect(() =>
      createRecipeCatalog([{ ...rawRecipes[0], goldCost: -5 }], itemCatalog)
    ).toThrow();
  });

  it("reports recipe eligibility and atomically consumes ingredients + gold on craft without mutating input", () => {
    const zone = makeTestArena({ enemies: [] });
    const start = createGameSession(zone, factionCatalog, { seed: 12 });
    expect(getForgeAt(start, { x: 3, y: 4 })?.id).toBe("arena_forge");
    expect(isPlayerNearForge(start, "arena_forge")).toBe(true);
    expect(describeForgeTooltip(start.forges[0])).not.toMatch(/\b\d+d\d+\b/i);

    // Initially missing reagents: cannot craft craft_forgefire_blade
    const beforeAvail = getAvailableRecipes(start, recipeCatalog, itemCatalog);
    const bladeAvail = beforeAvail.find(
      (r) => r.recipe.id === "craft_forgefire_blade"
    )!;
    expect(bladeAvail.canCraft).toBe(false);
    expect(bladeAvail.reason).toContain("Need");

    // Partial ingredients (2 of 3) must fail atomically with zero deduction!
    const partialSession: GameSessionState = {
      ...start,
      gold: 100,
      inventory: addItemToInventory(
        addItemToInventory(start.inventory, "iron_dagger", 1),
        "tempered_ash_steel",
        1
      ),
    };
    const partialSnap = structuredClone(partialSession);
    const partialRes = craftRecipe(
      partialSession,
      "craft_forgefire_blade",
      recipeCatalog,
      itemCatalog
    );
    expect(partialRes.ok).toBe(false);
    if (!partialRes.ok) {
      expect(partialRes.error.code).toBe("MISSING_INGREDIENTS");
    }
    expect(partialSession).toEqual(partialSnap);

    // Full ingredients but insufficient gold fails atomically
    const poorSession: GameSessionState = {
      ...partialSession,
      gold: 10, // needs 25
      inventory: addItemToInventory(partialSession.inventory, "cinder_core", 1),
    };
    const poorRes = craftRecipe(
      poorSession,
      "craft_forgefire_blade",
      recipeCatalog,
      itemCatalog
    );
    expect(poorRes.ok).toBe(false);
    if (!poorRes.ok) {
      expect(poorRes.error.code).toBe("INSUFFICIENT_GOLD");
    }
    expect(getItemQuantity(poorSession.inventory, "cinder_core")).toBe(1);
    expect(poorSession.gold).toBe(10);

    // Funded session crafts atomically and logs Chronicle entry
    const fundedSession: GameSessionState = {
      ...poorSession,
      gold: 60,
    };
    const fundedSnap = structuredClone(fundedSession);
    const crafted = craftRecipe(
      fundedSession,
      "craft_forgefire_blade",
      recipeCatalog,
      itemCatalog
    );
    expect(crafted.ok).toBe(true);
    if (!crafted.ok) return;
    expect(fundedSession).toEqual(fundedSnap); // immutable
    expect(crafted.craftedItem.id).toBe("forgefire_blade");
    expect(crafted.session.gold).toBe(35); // 60 - 25
    expect(getItemQuantity(crafted.session.inventory, "iron_dagger")).toBe(0);
    expect(getItemQuantity(crafted.session.inventory, "tempered_ash_steel")).toBe(0);
    expect(getItemQuantity(crafted.session.inventory, "cinder_core")).toBe(0);
    expect(getItemQuantity(crafted.session.inventory, "forgefire_blade")).toBe(1);
    expect(crafted.session.log[crafted.session.log.length - 1]).toContain(
      "Forged Forgefire Blade"
    );

    // Rejects unknown recipe, combat mode, and defeated player
    expect(
      craftRecipe(fundedSession, "bogus_recipe", recipeCatalog, itemCatalog)
    ).toMatchObject({ ok: false, error: { code: "UNKNOWN_RECIPE" } });
    expect(
      craftRecipe(
        { ...fundedSession, mode: "combat" },
        "craft_forgefire_blade",
        recipeCatalog,
        itemCatalog
      )
    ).toMatchObject({ ok: false, error: { code: "NOT_EXPLORATION_MODE" } });
  });
});

describe("Deeper Tactical Statuses: Acid, Stun, Snare & Cleanse", () => {
  it("applies Acid via Blight Dart & Acid Flask, reduces armor, deals start-of-turn DoT, and expires cleanly", () => {
    const zone = makeTestArena({
      forges: [],
      enemies: [
        {
          id: "armored_warden",
          name: "Armored Warden",
          position: { x: 6, y: 4 }, // distance 4 from (2,4)
          hp: 50,
          maxHp: 50,
          maxAp: 4,
          initiative: 4,
          armor: 3,
          accuracy: 0,
          evasion: -100,
          critChance: 0,
          critMultiplier: 1.5,
          attack: { type: "melee", damage: "4", range: 1, apCost: 4 },
        },
      ],
    });
    let s = makeHexerCombatSession(zone);
    // Give player an Acid Flask and verify drinking it fails cleanly with THROW_IN_COMBAT
    s = {
      ...s,
      inventory: addItemToInventory(s.inventory, "acid_flask", 1),
    };
    expect(usePotion(s, "acid_flask", itemCatalog)).toMatchObject({
      ok: false,
      error: { code: "THROW_IN_COMBAT" },
    });

    // Throw Acid Flask at armored_warden (deals 10 - 3 armor = 7 dmg, inflicts Acid: 5 dmg/turn, -2 armor, 3 turns)
    const thrown = useTacticalItem(
      s,
      "acid_flask",
      "armored_warden",
      itemCatalog,
      questCatalog
    );
    expect(thrown.ok).toBe(true);
    if (!thrown.ok) return;
    expect(thrown.damageDealt).toBe(7);
    expect(thrown.appliedStatus).toBe("Acid");
    expect(getItemQuantity(thrown.session.inventory, "acid_flask")).toBe(0);

    const wardenAfterAcid = thrown.session.combat.units.find(
      (u) => u.id === "armored_warden"
    )!;
    expect(wardenAfterAcid.hp).toBe(43);
    expect(wardenAfterAcid.armorPenalty).toBe(2);

    // Follow-up guaranteed 10-dmg attack hits through effective armor 1 (3 - 2 = 1) -> 9 dmg instead of 7!
    const adjacentAttackState: GameSessionState = {
      ...thrown.session,
      combat: {
        ...thrown.session.combat,
        units: thrown.session.combat.units.map((u) =>
          u.isPlayer
            ? {
                ...u,
                position: { x: 5, y: 4 },
                currentAp: 6,
                bonusDamage: 0,
                attack: {
                  type: "melee",
                  damage: "10",
                  range: 1,
                  apCost: 4,
                  guaranteedHit: true,
                },
              }
            : u
        ),
      },
    };
    const hitRes = attackUnit(adjacentAttackState.combat, "player", "armored_warden");
    expect(hitRes.ok).toBe(true);
    if (!hitRes.ok) return;
    expect(hitRes.result.finalDamage).toBe(9);

    // End turn -> Enemy start-of-turn takes 5 Acid DoT (43 -> 38), Acid ticks 3 -> 2
    const turn1 = runEnemyTurn(thrown.session, itemCatalog, questCatalog);
    expect(turn1.ok).toBe(true);
    if (!turn1.ok) return;
    expect(
      turn1.session.combat.units.find((u) => u.id === "armored_warden")?.hp
    ).toBe(38);
    expect(turn1.session.debuffsByUnitId.armored_warden?.[0].remainingRounds).toBe(2);

    // 2 more turns -> Acid ticks 2->1 (38->33), then 1->0 (33->28) and clears armorPenalty!
    const turn2 = runEnemyTurn(turn1.session, itemCatalog, questCatalog);
    expect(turn2.ok).toBe(true);
    if (!turn2.ok) return;
    expect(
      turn2.session.combat.units.find((u) => u.id === "armored_warden")?.hp
    ).toBe(33);

    const turn3 = runEnemyTurn(turn2.session, itemCatalog, questCatalog);
    expect(turn3.ok).toBe(true);
    if (!turn3.ok) return;
    const wardenAfterExpire = turn3.session.combat.units.find(
      (u) => u.id === "armored_warden"
    )!;
    expect(wardenAfterExpire.hp).toBe(28);
    expect(turn3.session.debuffsByUnitId.armored_warden).toBeUndefined();
    expect(wardenAfterExpire.armorPenalty).toBe(0);

    // Blight Dart skill also applies Acid (4 dmg/turn, -2 armor, 2 rounds)
    const dart = useSkill(
      s,
      "player",
      "blight_dart",
      { unitId: "armored_warden" },
      skillCatalog,
      itemCatalog,
      questCatalog
    );
    expect(dart.ok).toBe(true);
    if (!dart.ok) return;
    expect(dart.session.debuffsByUnitId.armored_warden?.[0].statusKind).toBe("acid");
  });

  it("enforces Stun turn-skip (zeroing AP on turn start) and clears after the skipped turn for both enemies and player", () => {
    const zone = makeTestArena({
      forges: [],
      enemies: [
        {
          id: "stun_warden",
          name: "Stun Warden",
          position: { x: 3, y: 4 }, // adjacent to player at (2,4)
          hp: 40,
          maxHp: 40,
          maxAp: 6,
          initiative: 4,
          armor: 0,
          accuracy: 100,
          evasion: -100,
          critChance: 0,
          critMultiplier: 1.5,
          attack: {
            type: "melee",
            damage: "8",
            range: 1,
            apCost: 4,
            statusEffect: {
              kind: "stun",
              durationRounds: 1,
              damagePerTurn: 0,
              armorReduction: 0,
              chance: 100,
            },
          },
        },
      ],
    });
    let s = makeHexerCombatSession(zone);
    s = {
      ...s,
      inventory: addItemToInventory(s.inventory, "concussion_bomb", 1),
    };
    const playerHpBefore = s.combat.units.find((u) => u.isPlayer)!.hp;

    // Throw Kiln Concussion Bomb -> stuns stun_warden for 1 round
    const bomb = useTacticalItem(
      s,
      "concussion_bomb",
      "stun_warden",
      itemCatalog,
      questCatalog
    );
    expect(bomb.ok).toBe(true);
    if (!bomb.ok) return;
    expect(bomb.appliedStatus).toBe("Stunned");
    expect(
      bomb.session.combat.units.find((u) => u.id === "stun_warden")?.isStunned
    ).toBe(true);

    // Direct combat.ts endTurn also zeroes AP for stunned next-side units
    const directEnd = endTurn(bomb.session.combat);
    expect(directEnd.ok).toBe(true);
    if (!directEnd.ok) return;
    expect(
      directEnd.state.units.find((u) => u.id === "stun_warden")?.currentAp
    ).toBe(0);

    // runEnemyTurn: stun_warden skips its attack completely (player takes 0 dmg), and stun clears!
    const t1 = runEnemyTurn(bomb.session, itemCatalog, questCatalog);
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.session.combat.units.find((u) => u.isPlayer)!.hp).toBe(
      playerHpBefore
    );
    expect(t1.session.debuffsByUnitId.stun_warden).toBeUndefined();
    expect(
      t1.session.combat.units.find((u) => u.id === "stun_warden")?.isStunned
    ).toBe(false);
    expect(t1.session.log.join("\n")).toContain("Stunned and skips its turn");

    // Next turn: stun_warden is unstunned, attacks player, and stuns player (0 AP on player's turn)!
    const t2 = runEnemyTurn(t1.session, itemCatalog, questCatalog);
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    const playerAfterStun = t2.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerAfterStun.hp).toBeLessThan(playerHpBefore);
    expect(playerAfterStun.isStunned).toBe(true);
    expect(playerAfterStun.currentAp).toBe(0);

    // Player ends their skipped turn -> player's stun clears cleanly!
    const t3 = runEnemyTurn(
      {
        ...t2.session,
        combat: {
          ...t2.session.combat,
          units: t2.session.combat.units.map((u) =>
            u.id === "stun_warden"
              ? { ...u, attack: { ...u.attack, statusEffect: undefined } }
              : u
          ),
        },
      },
      itemCatalog,
      questCatalog
    );
    expect(t3.ok).toBe(true);
    if (!t3.ok) return;
    const playerRecovered = t3.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerRecovered.isStunned).toBe(false);
    expect(playerRecovered.currentAp).toBe(playerRecovered.maxAp);
  });

  it("enforces Snare root (blocks movement while allowing attacks/spells) and Mend Construct cleanse", () => {
    const zone = makeTestArena({
      forges: [],
      enemies: [
        {
          id: "snare_warden",
          name: "Snare Warden",
          position: { x: 6, y: 4 }, // distance 4 from (2,4)
          hp: 40,
          maxHp: 40,
          maxAp: 6,
          initiative: 4,
          armor: 0,
          accuracy: 100,
          evasion: -100,
          critChance: 0,
          critMultiplier: 1.5,
          attack: { type: "melee", damage: "6", range: 1, apCost: 4 },
        },
      ],
    });
    let s = makeHexerCombatSession(zone);
    s = {
      ...s,
      inventory: addItemToInventory(s.inventory, "snare_bolas", 1),
    };

    // Throw Cinder-Web Bolas -> roots snare_warden at (6,4)
    const snaredEnemy = useTacticalItem(
      s,
      "snare_bolas",
      "snare_warden",
      itemCatalog,
      questCatalog
    );
    expect(snaredEnemy.ok).toBe(true);
    if (!snaredEnemy.ok) return;
    expect(
      snaredEnemy.session.combat.units.find((u) => u.id === "snare_warden")
        ?.isSnared
    ).toBe(true);

    // Enemy turn: snared enemy CANNOT advance from (6,4) toward (2,4)!
    const afterEnemyTurn = runEnemyTurn(
      snaredEnemy.session,
      itemCatalog,
      questCatalog
    );
    expect(afterEnemyTurn.ok).toBe(true);
    if (!afterEnemyTurn.ok) return;
    expect(
      afterEnemyTurn.session.combat.units.find((u) => u.id === "snare_warden")
        ?.position
    ).toEqual({ x: 6, y: 4 });

    // Now snare the player directly -> player cannot move, getReachableTiles is [],
    // BUT player CAN still cast ranged Cinder Bolt AND strike adjacent enemies!
    const snaredPlayer: GameSessionState = {
      ...s,
      debuffsByUnitId: {
        player: [
          createTacticalStatusDebuff({ kind: "snare", durationRounds: 2 }),
          createTacticalStatusDebuff({
            kind: "acid",
            durationRounds: 2,
            damagePerTurn: 4,
            armorReduction: 2,
          }),
        ],
      },
      combat: {
        ...s.combat,
        units: s.combat.units.map((u) =>
          u.isPlayer ? { ...u, isSnared: true, armorPenalty: 2 } : u
        ),
      },
    };
    expect(getReachableTiles(snaredPlayer, "player")).toEqual([]);
    expect(
      moveUnit(snaredPlayer.combat, "player", { x: 3, y: 4 })
    ).toMatchObject({ ok: false, error: { code: "UNIT_SNARED" } });
    expect(
      moveUnitInSession(snaredPlayer, "player", { x: 3, y: 4 })
    ).toMatchObject({ ok: false, error: { code: "UNIT_SNARED" } });

    // Attacks and spells STILL succeed while snared!
    const boltWhileSnared = useSkill(
      snaredPlayer,
      "player",
      "cinder_bolt",
      { unitId: "snare_warden" },
      skillCatalog
    );
    expect(boltWhileSnared.ok).toBe(true);

    // Mend Construct cleanses both Acid and Snare off the player!
    const cleansed = useSkill(
      snaredPlayer,
      "player",
      "mend_construct",
      { unitId: "player" },
      skillCatalog
    );
    expect(cleansed.ok).toBe(true);
    if (!cleansed.ok) return;
    expect(cleansed.session.debuffsByUnitId.player).toBeUndefined();
    const restoredPlayer = cleansed.session.combat.units.find((u) => u.isPlayer)!;
    expect(restoredPlayer.isSnared).toBe(false);
    expect(restoredPlayer.armorPenalty).toBe(0);
    expect(getReachableTiles(cleansed.session, "player").length).toBeGreaterThan(0);

    // Plain-English status tooltips & headless SoundEngine new SFX coverage
    for (const kind of ["acid", "stun", "snare"] as const) {
      const tip = formatDebuffTooltip(createTacticalStatusDebuff({ kind }));
      expect(tip.length).toBeGreaterThan(0);
      expect(tip).not.toMatch(/\b\d+d\d+\b/i);
    }
    const audio = new SoundEngine();
    expect(() => {
      audio.play("forge_craft");
      audio.play("status_acid");
      audio.play("status_stun");
      audio.play("status_snare");
      audio.play("enemy_alert");
    }).not.toThrow();
  });
});

describe("Enemy Patrol Routes & LoS aggroRadius Combat Trigger", () => {
  it("steps patrolling enemies along ping-pong waypoints in Peace Mode, respects closed doors, and triggers combat on LoS aggroRadius", () => {
    // 14x9 room with wall partition at x=6 except doorway at (6,4)
    const walls: { x: number; y: number }[] = [];
    for (let x = 0; x < 14; x++) {
      walls.push({ x, y: 0 }, { x, y: 8 });
    }
    for (let y = 1; y < 8; y++) {
      walls.push({ x: 0, y }, { x: 13, y });
      if (y !== 4) walls.push({ x: 6, y });
    }

    const patrolZone = makeTestArena({
      walls,
      forges: [],
      playerStart: { x: 2, y: 4 },
      doors: [
        {
          id: "mid_door",
          name: "Mid Door",
          x: 6,
          y: 4,
          locked: false,
          lockDifficulty: 0,
          isOpen: false,
        },
      ],
      enemies: [
        {
          id: "sentry_1",
          name: "Alcove Sentry",
          position: { x: 8, y: 4 },
          hp: 25,
          maxHp: 25,
          maxAp: 6,
          initiative: 5,
          armor: 0,
          accuracy: 0,
          evasion: 0,
          critChance: 10,
          critMultiplier: 1.5,
          aggroRadius: 4,
          patrolRoute: [
            { x: 8, y: 4 },
            { x: 10, y: 4 },
          ],
          attack: { type: "melee", damage: "1d6", range: 1, apCost: 4 },
        },
      ],
    });

    let s = createGameSession(patrolZone, factionCatalog, { seed: 5 });
    expect(s.mode).toBe("exploration");
    expect(getAlertedHostileIds(s)).toEqual([]);

    // Player steps in Peace mode (behind closed door): sentry advances along patrol (8,4) -> (9,4) -> (10,4) -> (9,4)
    const step1 = stepUnitInExploration(s, "player", { x: 3, y: 4 });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(step1.session.mode).toBe("exploration");
    expect(
      step1.session.combat.units.find((u) => u.id === "sentry_1")?.position
    ).toEqual({ x: 9, y: 4 });

    const step2 = stepUnitInExploration(step1.session, "player", { x: 4, y: 4 });
    expect(step2.ok).toBe(true);
    if (!step2.ok) return;
    expect(
      step2.session.combat.units.find((u) => u.id === "sentry_1")?.position
    ).toEqual({ x: 10, y: 4 });

    // Ping-pong reverses at (10,4) -> (9,4)
    const step3 = stepUnitInExploration(step2.session, "player", { x: 5, y: 4 });
    expect(step3.ok).toBe(true);
    if (!step3.ok) return;
    expect(
      step3.session.combat.units.find((u) => u.id === "sentry_1")?.position
    ).toEqual({ x: 9, y: 4 });

    // Even at distance 4 (player at 5,4; sentry at 9,4), CLOSED DOOR blocks LoS -> still Peace Mode!
    expect(step3.session.mode).toBe("exploration");
    expect(getAlertedHostileIds(step3.session)).toEqual([]);

    // Opening the door exposes clear LoS at distance 4 <= aggroRadius 4 -> Combat engages!
    const opened = interactWithDoor(step3.session, "mid_door");
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.session.mode).toBe("combat");
    expect(getAlertedHostileIds(opened.session)).toEqual(["sentry_1"]);

    // Verify aggroRadius boundary: if sentry is 5 tiles away with clear LoS (5 > aggroRadius 4), Peace Mode holds!
    const openFarZone = makeTestArena({
      forges: [],
      playerStart: { x: 2, y: 4 },
      enemies: [
        {
          id: "far_sentry",
          name: "Far Sentry",
          position: { x: 8, y: 4 }, // dist 6 from (2,4)
          hp: 25,
          maxHp: 25,
          maxAp: 6,
          initiative: 5,
          armor: 0,
          accuracy: 0,
          evasion: 0,
          critChance: 10,
          critMultiplier: 1.5,
          aggroRadius: 4,
          patrolRoute: [
            { x: 8, y: 4 },
            { x: 6, y: 4 },
          ],
          attack: { type: "melee", damage: "1d6", range: 1, apCost: 4 },
        },
      ],
    });
    const openStart = createGameSession(openFarZone, factionCatalog, { seed: 9 });
    expect(openStart.mode).toBe("exploration");
    expect(openStart.fog[4][8]).toBe(2); // Player sees sentry in 7-tile vision, yet sentry aggroRadius is 4!

    // Player steps to (3,4) -> sentry patrols to (7,4) -> dist is 4 <= 4 with LoS -> Combat triggers with alert!
    const triggered = stepUnitInExploration(openStart, "player", { x: 3, y: 4 });
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;
    expect(triggered.session.mode).toBe("combat");
    expect(triggered.alertedEnemyIds).toEqual(["far_sentry"]);
    expect(triggered.session.log.join("\n")).toContain("Far Sentry spotted you");

    // Blocked patrol waypoint behind closed door never throws or freezes
    const blockedPatrol = advanceEnemyPatrols({
      ...s,
      patrolStatesByUnitId: {
        sentry_1: {
          route: [
            { x: 8, y: 4 },
            { x: 4, y: 4 }, // across closed door!
          ],
          waypointIndex: 1,
          direction: 1,
        },
      },
    });
    expect(blockedPatrol.movedEnemyIds).toEqual([]);
    expect(checkPatrolAggroTrigger(blockedPatrol.session).alertedEnemyIds).toEqual([]);
  });
});

describe("Persistence & Legacy Save Migration (0.22.0)", () => {
  it("persists forges, patrol states, aggro radii, and Acid/Stun/Snare statuses across save/load & travel, and migrates pre-0.22 saves", () => {
    const alcove = zoneCatalog.smugglers_alcove;
    let s = createGameSession(alcove, factionCatalog, { seed: 99 });
    expect(s.forges).toHaveLength(1);
    expect(s.patrolStatesByUnitId.alcove_cutthroat).toBeDefined();
    expect(s.aggroRadiusByUnitId.alcove_cutthroat).toBe(4);

    // Apply Acid + Snare to player and serialize
    s = {
      ...s,
      debuffsByUnitId: {
        player: [
          createTacticalStatusDebuff({
            kind: "acid",
            durationRounds: 2,
            damagePerTurn: 5,
            armorReduction: 2,
          }),
          createTacticalStatusDebuff({ kind: "snare", durationRounds: 2 }),
        ],
      },
    };
    const json = serializeSession(s);
    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.forges).toHaveLength(1);
    expect(loaded.session.patrolStatesByUnitId.alcove_cutthroat).toBeDefined();
    expect(loaded.session.aggroRadiusByUnitId.alcove_cutthroat).toBe(4);
    const loadedPlayer = loaded.session.combat.units.find((u) => u.isPlayer)!;
    expect(loadedPlayer.armorPenalty).toBe(2);
    expect(loadedPlayer.isSnared).toBe(true);

    // Zone travel preserves courtyard Forge and alcove snapshot cleanly
    const readyToTravel: GameSessionState = {
      ...loaded.session,
      mode: "exploration",
      clearedBonusZones: ["foundry_cellar"],
    };
    const toYard = travelToZone(
      readyToTravel,
      "foundry_courtyard",
      worldMapCatalog,
      zoneCatalog
    );
    expect(toYard.ok).toBe(true);
    if (!toYard.ok) return;
    expect(toYard.session.forges.map((f) => f.id)).toEqual([
      "courtyard_shaping_forge",
    ]);
    expect(toYard.session.patrolStatesByUnitId.courtyard_warden_w).toBeDefined();

    // Strip all 0.22.0 fields to simulate a pre-0.22.0 legacy save
    const legacy = JSON.parse(json) as Record<string, unknown>;
    delete legacy.forges;
    delete legacy.patrolStatesByUnitId;
    delete legacy.aggroRadiusByUnitId;
    legacy.debuffsByUnitId = {
      player: [
        {
          id: "shattered",
          name: "Shattered",
          bonusDamageTaken: 3,
          remainingRounds: 2,
        },
      ],
    };
    const legacyLoaded = deserializeSession(JSON.stringify(legacy));
    expect(legacyLoaded.ok).toBe(true);
    if (!legacyLoaded.ok) return;
    expect(legacyLoaded.session.forges).toEqual([]);
    expect(legacyLoaded.session.patrolStatesByUnitId).toEqual({});
    expect(legacyLoaded.session.aggroRadiusByUnitId).toEqual({});
    const legacyPlayer = legacyLoaded.session.combat.units.find((u) => u.isPlayer)!;
    expect(legacyPlayer.bonusDamageTaken).toBe(3);
    expect(legacyPlayer.armorPenalty).toBe(0);
    expect(legacyPlayer.isStunned).toBe(false);
    expect(legacyPlayer.isSnared).toBe(false);
  });
});
