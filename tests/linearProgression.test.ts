import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  STARTING_GOLD,
  canTravelToZone,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  equipItem,
  evaluateQuests,
  getItemQuantity,
  getQuestStates,
  getUnlockedZoneIds,
  getWorldMapState,
  getZoneLockReason,
  openLootChest,
  serializeSession,
  shapeConstructInSession,
  toggleCombatMode,
  travelToZone,
  unbindConstructInSession,
  type GameSessionState,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function startCellar(): GameSessionState {
  return createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
    maxSoulBreath: 100,
  });
}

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

describe("Linear zone unlocking (0.14.0)", () => {
  it("locks foundry_courtyard and wardens_gate from a fresh cellar session with clear reasons", () => {
    const session = startCellar();
    const unlocked = getUnlockedZoneIds(session);

    expect([...unlocked]).toEqual(["foundry_quarters", "foundry_cellar"]);
    expect(canTravelToZone(session, "foundry_cellar")).toBe(false);
    expect(canTravelToZone(session, "foundry_courtyard")).toBe(false);
    expect(canTravelToZone(session, "wardens_gate")).toBe(false);
    expect(getZoneLockReason(session, "foundry_cellar")).toBeNull();
    expect(getZoneLockReason(session, "foundry_courtyard")).toContain(
      "Cellar Lockdown"
    );
    expect(getZoneLockReason(session, "wardens_gate")).toContain(
      "Foundry Courtyard"
    );
    expect(getZoneLockReason(session, "unknown_zone")).toContain(
      "previous zone"
    );

    const yardTravel = travelToZone(
      session,
      "foundry_courtyard",
      worldMap,
      zoneCatalog
    );
    expect(yardTravel.ok).toBe(false);
    if (!yardTravel.ok) {
      expect(yardTravel.error.code).toBe("ZONE_LOCKED");
      expect(yardTravel.error.message).toContain("Cellar Lockdown");
    }

    const gateTravel = travelToZone(
      session,
      "wardens_gate",
      worldMap,
      zoneCatalog
    );
    expect(gateTravel.ok).toBe(false);
    if (!gateTravel.ok) {
      expect(gateTravel.error.code).toBe("ZONE_LOCKED");
    }

    const mapState = getWorldMapState(session, worldMap, zoneCatalog);
    const yardNode = mapState.nodes.find((n) => n.id === "foundry_courtyard")!;
    const gateNode = mapState.nodes.find((n) => n.id === "wardens_gate")!;
    expect(yardNode.unlocked).toBe(false);
    expect(yardNode.lockReason).toContain("Cellar Lockdown");
    expect(gateNode.unlocked).toBe(false);
    expect(gateNode.lockReason).toContain("Foundry Courtyard");
  });

  it("unlocks foundry_courtyard after clearing cellar hostiles, and unlocks wardens_gate after clearing courtyard", () => {
    const start = startCellar();
    const cellarCleared = killAllEnemies(start);

    expect(getUnlockedZoneIds(cellarCleared).has("foundry_courtyard")).toBe(true);
    expect(getUnlockedZoneIds(cellarCleared).has("wardens_gate")).toBe(false);
    expect(canTravelToZone(cellarCleared, "foundry_courtyard")).toBe(true);

    // Combat Mode blocks canTravelToZone even after unlock
    const inCombat = toggleCombatMode(cellarCleared);
    expect(inCombat.ok).toBe(true);
    if (inCombat.ok) {
      expect(canTravelToZone(inCombat.session, "foundry_courtyard")).toBe(false);
    }

    const toYard = travelToZone(
      cellarCleared,
      "foundry_courtyard",
      worldMap,
      zoneCatalog
    );
    expect(toYard.ok).toBe(true);
    if (!toYard.ok) return;

    // Courtyard hostiles alive -> Warden's Gate remains locked
    expect(getUnlockedZoneIds(toYard.session).has("wardens_gate")).toBe(false);
    expect(canTravelToZone(toYard.session, "wardens_gate")).toBe(false);

    const courtyardCleared = killAllEnemies(toYard.session);
    expect(getUnlockedZoneIds(courtyardCleared).has("wardens_gate")).toBe(true);
    expect(canTravelToZone(courtyardCleared, "wardens_gate")).toBe(true);

    const toGate = travelToZone(
      courtyardCleared,
      "wardens_gate",
      worldMap,
      zoneCatalog
    );
    expect(toGate.ok).toBe(true);
    if (!toGate.ok) return;
    expect(toGate.session.zoneId).toBe("wardens_gate");
  });

  it("keeps already-visited zones unlocked for legacy saves even if cellar hostiles remain alive", () => {
    const start = startCellar();
    const legacySnapshot = {
      zoneId: "foundry_courtyard",
      zoneName: zoneCatalog.foundry_courtyard.name,
      zoneTheme: zoneCatalog.foundry_courtyard.theme,
      exitTile: zoneCatalog.foundry_courtyard.exitTile,
      zoneCleared: false,
      zoneClearReason: null,
      grid: start.combat.grid,
      surfaces: start.surfaces,
      props: [],
      fog: start.fog,
      npcs: [],
      enemies: start.combat.units.filter((u) => u.faction === "enemy"),
      doors: [],
      levers: [],
      traps: [],
      forges: [],
      facingByUnitId: {},
      playerReturnPos: zoneCatalog.foundry_courtyard.playerStart,
    };

    const legacySession: GameSessionState = {
      ...start,
      zoneStatesById: {
        foundry_courtyard: legacySnapshot,
      },
    };

    const loaded = deserializeSession(serializeSession(legacySession));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const unlocked = getUnlockedZoneIds(loaded.session);
    expect(unlocked.has("foundry_cellar")).toBe(true);
    expect(unlocked.has("foundry_courtyard")).toBe(true);
    expect(unlocked.has("wardens_gate")).toBe(false);
    expect(canTravelToZone(loaded.session, "foundry_courtyard")).toBe(true);

    const traveled = travelToZone(
      loaded.session,
      "foundry_courtyard",
      worldMap,
      zoneCatalog
    );
    expect(traveled.ok).toBe(true);
  });
});

describe("Tutorial quests: first_shaping & arm_yourself (0.14.0)", () => {
  it("auto-completes first_shaping once when shaping a construct and awards +35 XP / +25 Gold", () => {
    const start = startCellar();
    const before = getQuestStates(start, questCatalog, zoneCatalog, itemCatalog).find(
      (q) => q.quest.id === "first_shaping"
    )!;
    expect(before.completed).toBe(false);
    expect(before.progressLabel).toBe("0 / 1 Construct");

    const shaped = shapeConstructInSession(
      start,
      constructCatalog,
      "clay_hound",
      questCatalog,
      itemCatalog
    );
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    expect(shaped.session.completedQuestIds).toContain("first_shaping");
    expect(shaped.session.xp).toBe(35);
    expect(shaped.session.gold).toBe(STARTING_GOLD + 25);

    // Unbinding the construct and re-evaluating must never regress or double-reward
    const unbound = unbindConstructInSession(shaped.session, shaped.unitId);
    expect(unbound.ok).toBe(true);
    if (!unbound.ok) return;
    const reeval = evaluateQuests(
      unbound.session,
      questCatalog,
      itemCatalog,
      zoneCatalog
    );
    expect(reeval.completedNow).toHaveLength(0);
    expect(reeval.session.xp).toBe(35);
    expect(reeval.session.gold).toBe(STARTING_GOLD + 25);
  });

  it("tracks arm_yourself across looting a chest and equipping gear, awarding +30 XP and +1 Crimson Draught once", () => {
    const start = startCellar();
    const chest = start.props.find((p) => p.type === "chest")!;
    const beforePotions = getItemQuantity(start.inventory, "crimson_draught");

    const step0 = getQuestStates(start, questCatalog, zoneCatalog, itemCatalog).find(
      (q) => q.quest.id === "arm_yourself"
    )!;
    expect(step0.current).toBe(0);
    expect(step0.target).toBe(2);
    expect(step0.progressLabel).toBe("0 / 2 Steps");

    // Step 1: loot a chest (not equipped yet)
    const looted = openLootChest(start, chest.id, itemCatalog, questCatalog);
    expect(looted.ok).toBe(true);
    if (!looted.ok) return;
    expect(looted.session.completedQuestIds).not.toContain("arm_yourself");

    const step1 = getQuestStates(
      looted.session,
      questCatalog,
      zoneCatalog,
      itemCatalog
    ).find((q) => q.quest.id === "arm_yourself")!;
    expect(step1.current).toBe(1);
    expect(step1.progressLabel).toBe("1 / 2 Steps");

    // Step 2: equip any piece of equipment from inventory
    const equippable = looted.session.inventory.find(
      (entry) => itemCatalog[entry.itemId]?.kind === "equipment"
    )!;
    const potionsAfterLoot = getItemQuantity(
      looted.session.inventory,
      "crimson_draught"
    );
    const equipped = equipItem(
      looted.session,
      equippable.itemId,
      itemCatalog,
      questCatalog
    );
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;

    expect(equipped.session.completedQuestIds).toContain("arm_yourself");
    expect(equipped.session.xp).toBe(30);
    expect(
      getItemQuantity(equipped.session.inventory, "crimson_draught")
    ).toBe(Math.max(beforePotions, potionsAfterLoot) + 1);

    // Re-evaluating must not double-reward
    const reeval = evaluateQuests(
      equipped.session,
      questCatalog,
      itemCatalog,
      zoneCatalog
    );
    expect(reeval.completedNow).toHaveLength(0);
    expect(reeval.session.xp).toBe(30);
  });
});
