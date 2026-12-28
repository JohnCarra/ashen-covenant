import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawQuests from "../data/quests.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createQuestCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  drinkVialPedestalInSession,
  findExplorationPath,
  getEffectiveMaxSoulBreath,
  getQuestStates,
  getWorldMapState,
  manhattanDistance,
  openPedestalInSession,
  serializeSession,
  shapeConstructInSession,
  spendSoulBreath,
  toggleCombatMode,
  travelToZone,
  type GameSessionState,
} from "../src/core";
import { resolveZoneQuestLinks } from "../src/ui/worldMap";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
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

describe("World Map catalog validation & 20x20 zones", () => {
  it("validates data/worldMap.json against zoneCatalog", () => {
    expect(worldMap.regionName).toBe("The Ashen Marches");
    expect(worldMap.startZoneId).toBe("foundry_quarters");
    expect(worldMap.nodes.map((n) => n.id)).toEqual([
      "foundry_quarters",
      "foundry_cellar",
      "foundry_courtyard",
      "wardens_gate",
      "sunken_cistern",
      "crucible_sanctum",
      "smugglers_alcove",
      "ashfall_outpost",
      "ashen_causeway",
      "cinderwood_ruins",
      "ash_gate_camp",
    ]);
    expect(worldMap.nodesById.foundry_quarters.unlockedAtStart).toBe(true);
    expect(worldMap.nodesById.foundry_cellar.unlockedAtStart).toBe(true);
    expect(worldMap.nodesById.foundry_courtyard.unlockedAtStart).toBe(true);
    expect(worldMap.nodesById.wardens_gate.unlockedAtStart).toBe(false);
    expect(worldMap.nodesById.wardens_gate.isVictoryZone).toBe(false);
    expect(worldMap.nodesById.sunken_cistern.unlockedAtStart).toBe(false);
    expect(worldMap.nodesById.crucible_sanctum.unlockedAtStart).toBe(false);
    expect(worldMap.nodesById.crucible_sanctum.isVictoryZone).toBe(true);
    // 0.20.0 optional Tiled-imported side vault unlocks alongside Foundry Courtyard.
    expect(worldMap.nodesById.smugglers_alcove.neighbors).toEqual(["foundry_courtyard"]);
    expect(worldMap.nodesById.foundry_courtyard.neighbors).toContain("smugglers_alcove");
    expect(worldMap.nodesById.smugglers_alcove.unlockRequiresQuestId).toBe("escape_cellar");
    expect(worldMap.nodesById.smugglers_alcove.isVictoryZone).toBe(false);
  });

  it("rejects duplicate IDs, bad neighbors, self-loops, unknown prerequisites, bad coords, and missing zones", () => {
    expect(() =>
      createWorldMapCatalog({
        regionName: "Bad",
        startZoneId: "a",
        nodes: [
          { id: "a", name: "A", regionLabel: "R", description: "", x: 0.2, y: 0.2, neighbors: [] },
          { id: "a", name: "Dup", regionLabel: "R", description: "", x: 0.5, y: 0.5, neighbors: [] },
        ],
      })
    ).toThrow(/Duplicate/);

    expect(() =>
      createWorldMapCatalog({
        regionName: "Bad",
        startZoneId: "missing",
        nodes: [
          { id: "a", name: "A", regionLabel: "R", description: "", x: 0.2, y: 0.2, neighbors: [] },
        ],
      })
    ).toThrow(/startZoneId/);

    expect(() =>
      createWorldMapCatalog({
        regionName: "Bad",
        startZoneId: "a",
        nodes: [
          { id: "a", name: "A", regionLabel: "R", description: "", x: 0.2, y: 0.2, neighbors: ["a"] },
        ],
      })
    ).toThrow(/itself/);

    expect(() =>
      createWorldMapCatalog({
        regionName: "Bad",
        startZoneId: "a",
        nodes: [
          { id: "a", name: "A", regionLabel: "R", description: "", x: 0.2, y: 0.2, neighbors: ["nope"] },
        ],
      })
    ).toThrow(/unknown neighbor/);

    expect(() =>
      createWorldMapCatalog({
        regionName: "Bad",
        startZoneId: "a",
        nodes: [
          {
            id: "a",
            name: "A",
            regionLabel: "R",
            description: "",
            x: 0.2,
            y: 0.2,
            neighbors: [],
            unlockRequiresVisited: ["ghost"],
          },
        ],
      })
    ).toThrow(/unlock prerequisite/);

    expect(() =>
      createWorldMapCatalog({
        regionName: "Bad",
        startZoneId: "a",
        nodes: [
          { id: "a", name: "A", regionLabel: "R", description: "", x: 1.5, y: 0.2, neighbors: [] },
        ],
      })
    ).toThrow();

    expect(() =>
      createWorldMapCatalog(
        {
          regionName: "Bad",
          startZoneId: "not_a_zone",
          nodes: [
            {
              id: "not_a_zone",
              name: "Missing",
              regionLabel: "R",
              description: "",
              x: 0.5,
              y: 0.5,
              neighbors: [],
            },
          ],
        },
        zoneCatalog
      )
    ).toThrow(/zoneCatalog/);
  });

  it("loads foundry_courtyard (36x36) and wardens_gate (20x20) with walkable reachability and peaceful starts", () => {
    const courtyard = zoneCatalog.foundry_courtyard;
    const gate = zoneCatalog.wardens_gate;

    expect(courtyard.width).toBe(36);
    expect(courtyard.height).toBe(36);
    expect(courtyard.enemies).toHaveLength(3);
    expect(courtyard.enemies.filter((e) => e.name === "Iron Warden")).toHaveLength(2);
    expect(courtyard.enemies.filter((e) => e.name === "Vigil Arbalest")).toHaveLength(1);
    const cyPedestal = courtyard.props.find((p) => p.type === "vial_pedestal");
    expect(cyPedestal).toBeDefined();
    expect(cyPedestal?.flagId).toBe("courtyard_pedestal_drained");

    const cySession = createGameSession(courtyard, factionCatalog);
    expect(cySession.mode).toBe("exploration");
    expect(findExplorationPath(cySession, "player", courtyard.exitTile)).not.toBeNull();
    expect(
      findExplorationPath(cySession, "player", {
        x: cyPedestal!.position.x + 1,
        y: cyPedestal!.position.y,
      })
    ).not.toBeNull();

    expect(gate.width).toBe(20);
    expect(gate.height).toBe(20);
    expect(gate.enemies).toHaveLength(3);
    const varek = gate.enemies.find((e) => e.id === "gate_captain_varek");
    expect(varek?.name).toBe("Gate-Captain Varek");
    expect(varek?.hp).toBeGreaterThanOrEqual(80);
    expect(gate.enemies.filter((e) => e.name === "Vigil Arbalest")).toHaveLength(2);
    expect(gate.surfaces.some((s) => s.surface === "water")).toBe(true);

    const gateSession = createGameSession(gate, factionCatalog);
    expect(gateSession.mode).toBe("exploration");
    expect(findExplorationPath(gateSession, "player", gate.exitTile)).not.toBeNull();
  });
});

describe("Overworld travel, day counter, rest recovery & construct carry-over", () => {
  it("blocks travel in combat, when defeated, to current zone, unknown zone, or locked zone", () => {
    const start = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);

    const selfRes = travelToZone(start, "foundry_cellar", worldMap, zoneCatalog);
    expect(selfRes.ok).toBe(false);
    if (!selfRes.ok) expect(selfRes.error.code).toBe("ALREADY_IN_ZONE");

    const unknownRes = travelToZone(start, "nowhere", worldMap, zoneCatalog);
    expect(unknownRes.ok).toBe(false);
    if (!unknownRes.ok) expect(unknownRes.error.code).toBe("UNKNOWN_ZONE");

    const lockedRes = travelToZone(start, "wardens_gate", worldMap, zoneCatalog);
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe("ZONE_LOCKED");

    const combatRes = toggleCombatMode(start, "combat");
    expect(combatRes.ok).toBe(true);
    if (!combatRes.ok) return;

    const mapInCombat = getWorldMapState(combatRes.session, worldMap, zoneCatalog);
    expect(mapInCombat.canTravel).toBe(false);
    expect(mapInCombat.travelBlockedReason).toMatch(/combat/i);

    const inCombatTravel = travelToZone(
      combatRes.session,
      "foundry_courtyard",
      worldMap,
      zoneCatalog
    );
    expect(inCombatTravel.ok).toBe(false);
    if (!inCombatTravel.ok) expect(inCombatTravel.error.code).toBe("NOT_EXPLORATION_MODE");

    const defeated: GameSessionState = {
      ...start,
      combat: {
        ...start.combat,
        units: start.combat.units.map((u) => (u.isPlayer ? { ...u, hp: 0 } : u)),
      },
    };
    const deadTravel = travelToZone(defeated, "foundry_courtyard", worldMap, zoneCatalog);
    expect(deadTravel.ok).toBe(false);
    if (!deadTravel.ok) expect(deadTravel.error.code).toBe("PLAYER_DEFEATED");
  });

  it("increments day, unlocks wardens_gate, restores HP/available Breath, and carries living bound constructs", () => {
    let session = createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
      maxSoulBreath: 100,
    });
    const shaped = shapeConstructInSession(session, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;
    session = shaped.session;

    const houndId = shaped.unitId;
    const spent = spendSoulBreath(session.combat.bindingState, 15);
    expect(spent.ok).toBe(true);
    if (!spent.ok) return;

    // Damage both player and hound, spend Soul-Breath, add transient status state
    session = {
      ...session,
      combat: {
        ...session.combat,
        bindingState: spent.state,
        units: session.combat.units.map((u) =>
          u.faction === "player" ? { ...u, hp: Math.max(1, u.hp - 12), currentAp: 1 } : u
        ),
      },
      cooldownsByUnitId: { player: { firebolt: 2 } },
    };

    // Clear cellar hostiles so Foundry Courtyard unlocks linearly
    session = killAllEnemies(session);

    const snapshotBefore = JSON.stringify(session);
    const travelRes = travelToZone(
      session,
      "foundry_courtyard",
      worldMap,
      zoneCatalog
    );
    expect(travelRes.ok).toBe(true);
    if (!travelRes.ok) return;

    // Input session must remain unmutated
    expect(JSON.stringify(session)).toBe(snapshotBefore);

    const arrived = travelRes.session;
    expect(arrived.zoneId).toBe("foundry_courtyard");
    expect(arrived.day).toBe(2);
    expect(arrived.mode).toBe("exploration");
    expect(arrived.cooldownsByUnitId).toEqual({});
    expect(arrived.log[arrived.log.length - 1]).toContain("Day 2");

    const player = arrived.combat.units.find((u) => u.isPlayer)!;
    const hound = arrived.combat.units.find((u) => u.id === houndId)!;
    expect(player).toBeDefined();
    expect(hound).toBeDefined();
    expect(player.position).toEqual(zoneCatalog.foundry_courtyard.playerStart);
    expect(hound.position).not.toEqual(player.position);
    expect(manhattanDistance(player.position, hound.position)).toBeLessThanOrEqual(2);
    expect(player.hp).toBe(player.maxHp);
    expect(hound.hp).toBe(hound.maxHp);
    expect(player.currentAp).toBe(player.maxAp);
    expect(hound.currentAp).toBe(hound.maxAp);

    const effectiveMax = getEffectiveMaxSoulBreath(arrived.combat.bindingState);
    expect(arrived.combat.bindingState.currentSoulBreath).toBe(effectiveMax);
    expect(arrived.combat.bindingState.boundConstructs).toHaveLength(1);

    // Warden's Gate stays locked until Foundry Courtyard is cleared
    const mapBeforeClear = getWorldMapState(arrived, worldMap, zoneCatalog);
    const gateLockedNode = mapBeforeClear.nodes.find((n) => n.id === "wardens_gate")!;
    expect(gateLockedNode.unlocked).toBe(false);
    expect(gateLockedNode.status).toBe("locked");

    // Clearing foundry_courtyard unlocks wardens_gate
    const clearedCourtyard = killAllEnemies(arrived);
    const mapAfter = getWorldMapState(clearedCourtyard, worldMap, zoneCatalog);
    const gateNode = mapAfter.nodes.find((n) => n.id === "wardens_gate")!;
    expect(gateNode.unlocked).toBe(true);
    expect(gateNode.status).toBe("hostile");

    // Can now travel to wardens_gate (Day 3)
    const toGate = travelToZone(clearedCourtyard, "wardens_gate", worldMap, zoneCatalog);
    expect(toGate.ok).toBe(true);
    if (!toGate.ok) return;
    expect(toGate.session.day).toBe(3);
    expect(toGate.session.zoneId).toBe("wardens_gate");
  });
});

describe("Persistent zone state, cleared seals, and backward-compatible save/load", () => {
  it("preserves dead enemies, FoW, drained pedestals, and cleared/hostile seal transitions across travel", () => {
    let session = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);

    // Initially all zones are hostile
    const initialMap = getWorldMapState(session, worldMap, zoneCatalog);
    expect(initialMap.nodes.find((n) => n.id === "foundry_cellar")?.cleared).toBe(false);
    expect(initialMap.nodes.find((n) => n.id === "foundry_cellar")?.hostileCount).toBe(3);

    // Reveal a distinctive distant tile in FoW, kill one guard, drain cellar pedestal
    const revealedFog = session.fog.map((row, y) =>
      row.map((val, x) => (x === 10 && y === 10 ? 1 : val))
    );
    const openedPed = openPedestalInSession(session, "storeroom_vial");
    expect(openedPed.ok).toBe(true);
    if (!openedPed.ok) return;
    const drankPed = drinkVialPedestalInSession(openedPed.session, factionCatalog);
    expect(drankPed.ok).toBe(true);
    if (!drankPed.ok) return;

    session = {
      ...drankPed.session,
      completedQuestIds: ["escape_cellar"],
      fog: revealedFog,
      combat: {
        ...drankPed.session.combat,
        units: drankPed.session.combat.units.map((u) =>
          u.id === "guard_1" ? { ...u, hp: 0 } : u
        ),
      },
    };

    // Travel to courtyard -> cellar should still show hostile (2 alive)
    const toYard = travelToZone(session, "foundry_courtyard", worldMap, zoneCatalog);
    expect(toYard.ok).toBe(true);
    if (!toYard.ok) return;

    const mapAtYard = getWorldMapState(toYard.session, worldMap, zoneCatalog);
    const cellarAtYard = mapAtYard.nodes.find((n) => n.id === "foundry_cellar")!;
    expect(cellarAtYard.cleared).toBe(false);
    expect(cellarAtYard.hostileCount).toBe(2);
    expect(cellarAtYard.status).toBe("hostile");

    // Clear courtyard completely -> courtyard seal flips to cleared
    const clearedYard = killAllEnemies(toYard.session);
    expect(
      getWorldMapState(clearedYard, worldMap, zoneCatalog).nodes.find(
        (n) => n.id === "foundry_courtyard"
      )?.cleared
    ).toBe(true);

    // Return to cellar -> guard_1 still dead, FoW (10,10) preserved, pedestal still drained, courtyard stays emerald/cleared
    const backRes = travelToZone(clearedYard, "foundry_cellar", worldMap, zoneCatalog);
    expect(backRes.ok).toBe(true);
    if (!backRes.ok) return;
    const returned = backRes.session;
    expect(returned.day).toBe(3);
    expect(returned.combat.units.find((u) => u.id === "guard_1")?.hp).toBe(0);
    expect(returned.combat.units.find((u) => u.id === "guard_2")?.hp).toBeGreaterThan(0);
    expect(returned.fog[10][10]).toBeGreaterThanOrEqual(1);
    expect(returned.factions.flags.foundry_pedestal_drained).toBe(true);

    const mapBack = getWorldMapState(returned, worldMap, zoneCatalog);
    const yardFromCellar = mapBack.nodes.find((n) => n.id === "foundry_courtyard")!;
    expect(yardFromCellar.cleared).toBe(true);
    expect(yardFromCellar.status).toBe("cleared");
    expect(yardFromCellar.hostileCount).toBe(0);

    // Serialize & deserialize preserves day, zoneStatesById, dead enemies, FoW, cleared status
    const raw = serializeSession(returned);
    const loadedRes = deserializeSession(raw);
    expect(loadedRes.ok).toBe(true);
    if (!loadedRes.ok) return;
    const loaded = loadedRes.session;
    expect(loaded.day).toBe(3);
    expect(loaded.zoneId).toBe("foundry_cellar");
    expect(loaded.combat.units.find((u) => u.id === "guard_1")?.hp).toBe(0);
    expect(loaded.fog[10][10]).toBeGreaterThanOrEqual(1);
    expect(loaded.factions.flags.foundry_pedestal_drained).toBe(true);
    expect(
      getWorldMapState(loaded, worldMap, zoneCatalog).nodes.find(
        (n) => n.id === "foundry_courtyard"
      )?.cleared
    ).toBe(true);
  });

  it("loads legacy saves missing day and zoneStatesById with safe defaults", () => {
    const start = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    const legacyObj = JSON.parse(serializeSession(start)) as Record<string, unknown>;
    delete legacyObj.day;
    delete legacyObj.zoneStatesById;

    const loaded = deserializeSession(JSON.stringify(legacyObj));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.session.day).toBe(1);
    expect(loaded.session.zoneStatesById).toEqual({});
  });

  it("keeps all world map node coordinates within valid normalized bounds with non-overlapping spacing and links active quests", () => {
    for (const node of worldMap.nodes) {
      expect(node.x, `${node.id}.x`).toBeGreaterThanOrEqual(0.05);
      expect(node.x, `${node.id}.x`).toBeLessThanOrEqual(0.95);
      expect(node.y, `${node.id}.y`).toBeGreaterThanOrEqual(0.1);
      expect(node.y, `${node.id}.y`).toBeLessThanOrEqual(0.92);
    }

    for (let i = 0; i < worldMap.nodes.length; i++) {
      for (let j = i + 1; j < worldMap.nodes.length; j++) {
        const a = worldMap.nodes[i];
        const b = worldMap.nodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(
          dist,
          `World map nodes "${a.id}" and "${b.id}" are too close (${dist.toFixed(3)})`
        ).toBeGreaterThanOrEqual(0.08);
      }
    }

    const questCatalog = createQuestCatalog(rawQuests);
    const session = createGameSession(zoneCatalog.foundry_quarters, factionCatalog);
    const mapState = getWorldMapState(session, worldMap, zoneCatalog);
    const activeQuests = getQuestStates(session, questCatalog, zoneCatalog).filter(
      (q) => q.status === "active"
    );

    const cellarNode = mapState.nodes.find((n) => n.id === "foundry_cellar")!;
    const cellarLinks = resolveZoneQuestLinks(cellarNode, activeQuests);
    expect(cellarLinks.some((q) => q.questId === "escape_cellar")).toBe(true);

    const gateNode = mapState.nodes.find((n) => n.id === "wardens_gate")!;
    const gateLinks = resolveZoneQuestLinks(gateNode, activeQuests);
    expect(gateLinks.some((q) => q.questId === "topple_varek")).toBe(true);
  });
});
