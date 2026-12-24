import { describe, expect, it } from "vitest";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  BOSS_MALAKOR_GOLD,
  BOSS_MALAKOR_XP,
  EMPTY_EQUIPPED_ITEMS,
  MERCHANT_GEAR_IDS,
  STARTING_GOLD,
  canTravelToZone,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  evaluateQuests,
  findExplorationPath,
  findShortestPath,
  getEnemyGoldReward,
  getEnemyXpReward,
  getItemQuantity,
  getUnlockedZoneIds,
  getWorldMapState,
  getZoneLockReason,
  isWalkable,
  rollEnemyDrop,
  travelToZone,
  type GameSessionState,
} from "../src/core";
import {
  BOSS_DRAW_HEIGHT,
  HUMANOID_DRAW_HEIGHT,
  QUADRUPED_DRAW_HEIGHT,
  inferFigureKind,
  resolveEntitySprite,
} from "../src/render/sprites";

const factionCatalog = createFactionCatalog(rawFactions);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function killAllEnemies(session: GameSessionState): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) =>
        u.faction === "enemy" ? { ...u, hp: 0 } : u
      ),
    },
  };
}

function createClearedGateSession(): GameSessionState {
  const start = createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
    maxSoulBreath: 100,
  });
  return {
    ...start,
    completedQuestIds: ["escape_cellar", "purge_courtyard", "topple_varek"],
  };
}

describe("Chapter Two zones validation, walkability & reachability (0.15.0)", () => {
  it("validates sunken_cistern and crucible_sanctum layouts, props, enemies, and peaceful spawns", () => {
    const cistern = zoneCatalog.sunken_cistern;
    const sanctum = zoneCatalog.crucible_sanctum;

    expect(cistern).toBeDefined();
    expect(cistern.name).toBe("The Sunken Cistern");
    expect(cistern.enemies).toHaveLength(4);
    expect(cistern.props.some((p) => p.type === "vial_pedestal")).toBe(true);
    expect(cistern.props.filter((p) => p.type === "chest")).toHaveLength(2);
    expect(cistern.surfaces.some((s) => s.surface === "water")).toBe(true);

    expect(sanctum).toBeDefined();
    expect(sanctum.name).toBe("The Crucible Sanctum");
    expect(sanctum.enemies).toHaveLength(3);
    expect(sanctum.props.filter((p) => p.type === "chest")).toHaveLength(2);
    expect(sanctum.surfaces.some((s) => s.surface === "ash")).toBe(true);

    const malakor = sanctum.enemies.find((e) => e.id === "arch_warden_malakor");
    expect(malakor).toBeDefined();
    expect(malakor!.hp).toBe(130);
    expect(malakor!.armor).toBe(3);

    for (const zone of [cistern, sanctum]) {
      const session = createGameSession(zone, factionCatalog);
      // Player must spawn peacefully outside hostile sightline
      expect(session.mode).toBe("exploration");
      expect(isWalkable(session.combat.grid, zone.playerStart)).toBe(true);
      expect(isWalkable(session.combat.grid, zone.exitTile)).toBe(true);

      const solidProps = session.props
        .filter(
          (p) =>
            p.type === "brazier" ||
            p.type === "vial_pedestal" ||
            p.type === "chest"
        )
        .map((p) => p.position);

      expect(
        findShortestPath(
          session.combat.grid,
          zone.playerStart,
          zone.exitTile,
          solidProps
        )
      ).not.toBeNull();

      for (const enemy of zone.enemies) {
        expect(isWalkable(session.combat.grid, enemy.position)).toBe(true);
        expect(
          findShortestPath(
            session.combat.grid,
            zone.playerStart,
            enemy.position,
            solidProps
          )
        ).not.toBeNull();
      }

      const dirs = [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ];
      for (const prop of zone.props) {
        if (prop.type === "chest" || prop.type === "vial_pedestal") {
          const canReachAdjacent = dirs.some((d) => {
            const adj = { x: prop.position.x + d.x, y: prop.position.y + d.y };
            return findExplorationPath(session, "player", adj) !== null;
          });
          expect(
            canReachAdjacent,
            `prop ${prop.id} in ${zone.id} must have a reachable adjacent tile`
          ).toBe(true);
        }
        if (prop.loot) {
          for (const loot of prop.loot) {
            expect(
              Object.hasOwn(itemCatalog, loot.itemId),
              `unknown chest item ${loot.itemId} in ${prop.id}`
            ).toBe(true);
          }
        }
      }
    }
  });
});

describe("Chapter Two linear progression (wardens_gate -> sunken_cistern -> crucible_sanctum)", () => {
  it("keeps sunken_cistern and crucible_sanctum locked until their predecessors are cleared", () => {
    const start = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    const unlocked = getUnlockedZoneIds(start);

    expect(unlocked.has("sunken_cistern")).toBe(false);
    expect(unlocked.has("crucible_sanctum")).toBe(false);
    expect(getZoneLockReason(start, "sunken_cistern")).toContain("Warden's Gate");
    expect(getZoneLockReason(start, "crucible_sanctum")).toContain(
      "Sunken Cistern"
    );

    const cisternAttempt = travelToZone(
      start,
      "sunken_cistern",
      worldMap,
      zoneCatalog
    );
    expect(cisternAttempt.ok).toBe(false);
    if (!cisternAttempt.ok) {
      expect(cisternAttempt.error.code).toBe("ZONE_LOCKED");
    }

    const sanctumAttempt = travelToZone(
      start,
      "crucible_sanctum",
      worldMap,
      zoneCatalog
    );
    expect(sanctumAttempt.ok).toBe(false);
    if (!sanctumAttempt.ok) {
      expect(sanctumAttempt.error.code).toBe("ZONE_LOCKED");
    }

    const mapState = getWorldMapState(start, worldMap, zoneCatalog);
    expect(mapState.nodes.find((n) => n.id === "wardens_gate")?.isVictoryZone).toBe(
      false
    );
    expect(
      mapState.nodes.find((n) => n.id === "crucible_sanctum")?.isVictoryZone
    ).toBe(true);
  });

  it("unlocks sunken_cistern after topple_varek, and crucible_sanctum after clearing sunken_cistern", () => {
    const afterGate = createClearedGateSession();
    expect(getUnlockedZoneIds(afterGate).has("sunken_cistern")).toBe(true);
    expect(getUnlockedZoneIds(afterGate).has("crucible_sanctum")).toBe(false);
    expect(canTravelToZone(afterGate, "sunken_cistern")).toBe(true);
    expect(canTravelToZone(afterGate, "crucible_sanctum")).toBe(false);

    const toCistern = travelToZone(
      afterGate,
      "sunken_cistern",
      worldMap,
      zoneCatalog
    );
    expect(toCistern.ok).toBe(true);
    if (!toCistern.ok) return;
    expect(toCistern.session.zoneId).toBe("sunken_cistern");

    const cisternCleared = killAllEnemies(toCistern.session);
    expect(getUnlockedZoneIds(cisternCleared).has("crucible_sanctum")).toBe(true);
    expect(canTravelToZone(cisternCleared, "crucible_sanctum")).toBe(true);

    const toSanctum = travelToZone(
      cisternCleared,
      "crucible_sanctum",
      worldMap,
      zoneCatalog
    );
    expect(toSanctum.ok).toBe(true);
    if (!toSanctum.ok) return;
    expect(toSanctum.session.zoneId).toBe("crucible_sanctum");
  });
});

describe("Chapter Two items, quests & Arch-Warden Malakor rewards (0.15.0)", () => {
  it("stocks the 3 high-tier Chapter Two items in data/items.json and late-game merchant catalog", () => {
    for (const id of ["crucible_edge", "sanctum_plate", "heart_of_the_kiln"]) {
      expect(Object.hasOwn(itemCatalog, id)).toBe(true);
      expect(MERCHANT_GEAR_IDS).toContain(id);
    }
    expect(itemCatalog.crucible_edge.kind).toBe("equipment");
    expect(itemCatalog.sanctum_plate.kind).toBe("equipment");
    expect(itemCatalog.heart_of_the_kiln.kind).toBe("equipment");
  });

  it("awards Arch-Warden Malakor XP, Gold, and guaranteed unowned high-tier drops", () => {
    const malakor = { id: "arch_warden_malakor", name: "Arch-Warden Malakor" };
    expect(getEnemyXpReward(malakor)).toBe(BOSS_MALAKOR_XP);
    expect(getEnemyXpReward(malakor)).toBe(180);
    expect(getEnemyGoldReward(malakor)).toBe(BOSS_MALAKOR_GOLD);
    expect(getEnemyGoldReward(malakor)).toBe(100);

    const drop1 = rollEnemyDrop(malakor, 1, itemCatalog, [], EMPTY_EQUIPPED_ITEMS);
    expect(drop1.itemId).toBe("crucible_edge");

    const drop2 = rollEnemyDrop(
      malakor,
      1,
      itemCatalog,
      [{ itemId: "crucible_edge", quantity: 1 }],
      EMPTY_EQUIPPED_ITEMS
    );
    expect(drop2.itemId).toBe("sanctum_plate");

    const drop3 = rollEnemyDrop(
      malakor,
      1,
      itemCatalog,
      [{ itemId: "crucible_edge", quantity: 1 }],
      { ...EMPTY_EQUIPPED_ITEMS, armor: "sanctum_plate" }
    );
    expect(drop3.itemId).toBe("heart_of_the_kiln");
  });

  it("completes cross_the_cistern and shatter_the_crucible once with exact rewards", () => {
    const base = createClearedGateSession();
    const toCistern = travelToZone(base, "sunken_cistern", worldMap, zoneCatalog);
    expect(toCistern.ok).toBe(true);
    if (!toCistern.ok) return;

    const aetherBefore = getItemQuantity(toCistern.session.inventory, "aether_vial");
    const cisternCleared = killAllEnemies(toCistern.session);
    const evalCistern = evaluateQuests(
      cisternCleared,
      questCatalog,
      itemCatalog,
      zoneCatalog
    );
    expect(evalCistern.completedNow.map((q) => q.id)).toContain(
      "cross_the_cistern"
    );
    expect(evalCistern.session.xp).toBe(110);
    expect(evalCistern.session.gold).toBe(STARTING_GOLD + 90);
    expect(
      getItemQuantity(evalCistern.session.inventory, "aether_vial")
    ).toBe(aetherBefore + 1);

    // Re-evaluating must never double-reward
    const reevalCistern = evaluateQuests(
      evalCistern.session,
      questCatalog,
      itemCatalog,
      zoneCatalog
    );
    expect(reevalCistern.completedNow).toHaveLength(0);

    // Travel into Crucible Sanctum and defeat Arch-Warden Malakor
    const toSanctum = travelToZone(
      evalCistern.session,
      "crucible_sanctum",
      worldMap,
      zoneCatalog
    );
    expect(toSanctum.ok).toBe(true);
    if (!toSanctum.ok) return;

    const malakorDown: GameSessionState = {
      ...toSanctum.session,
      combat: {
        ...toSanctum.session.combat,
        units: toSanctum.session.combat.units.map((u) =>
          u.id === "arch_warden_malakor" ? { ...u, hp: 0 } : u
        ),
      },
    };
    const evalSanctum = evaluateQuests(
      malakorDown,
      questCatalog,
      itemCatalog,
      zoneCatalog
    );
    expect(evalSanctum.completedNow.map((q) => q.id)).toContain(
      "shatter_the_crucible"
    );
    expect(evalSanctum.session.xp).toBe(310); // 110 + 200
    expect(evalSanctum.session.gold).toBe(STARTING_GOLD + 240); // 90 + 150

    const reevalSanctum = evaluateQuests(
      evalSanctum.session,
      questCatalog,
      itemCatalog,
      zoneCatalog
    );
    expect(reevalSanctum.completedNow).toHaveLength(0);
  });
});

describe("Uniform 128x104 sprite scaling and dedicated Malakor boss sprite", () => {
  it("keeps identical drawHeight and barHeight across all humanoid directions and action poses", () => {
    for (const kind of [
      "artificer",
      "player_iron_warden",
      "ash_hexer",
      "veylan",
      "iron_warden",
      "vigil_arbalest",
      "lantern_wisp",
    ] as const) {
      for (const facing of ["nw", "ne", "sw", "se"] as const) {
        for (const acting of [false, true]) {
          const spec = resolveEntitySprite(kind, facing, acting);
          expect(spec.drawHeight).toBe(HUMANOID_DRAW_HEIGHT);
          expect(spec.barHeight).toBe(62);
        }
      }
    }

    expect(resolveEntitySprite("clay_hound", "se").drawHeight).toBe(
      QUADRUPED_DRAW_HEIGHT
    );
    expect(resolveEntitySprite("ironback_boar", "sw").drawHeight).toBe(
      QUADRUPED_DRAW_HEIGHT
    );

    expect(inferFigureKind("Arch-Warden Malakor")).toBe("arch_warden_malakor");
    const malakorSprite = resolveEntitySprite("arch_warden_malakor", "se");
    expect(malakorSprite.key).toBe("sprites/arch_warden_malakor.png");
    expect(malakorSprite.drawHeight).toBe(BOSS_DRAW_HEIGHT);
    expect(malakorSprite.barHeight).toBe(72);
  });
});
