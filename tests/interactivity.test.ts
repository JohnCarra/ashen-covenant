import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawSkills from "../data/skills.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  BASE_MECHANICS_SKILL,
  TRAP_DISARM_XP_BASE,
  TRAP_DISARM_XP_PER_DIFFICULTY,
  ZoneDefinitionSchema,
  addItemToInventory,
  attackUnitInSession,
  createClassCatalog,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createSkillCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  describeDoorTooltip,
  describeLeverTooltip,
  describeTrapTooltip,
  deserializeSession,
  detectNearbyTraps,
  disarmTrap,
  equipItem,
  findExplorationPath,
  getAttackableTargets,
  getPlayerMechanics,
  getReachableTiles,
  getTrapDisarmXp,
  getValidSkillTargets,
  getValidSummonTiles,
  hasHostileInSight,
  interactWithDoor,
  interactWithLever,
  moveUnitInSession,
  recomputeFogOfWar,
  serializeSession,
  shapeConstructInSession,
  spendAttributePoint,
  stepUnitInExploration,
  toggleCombatMode,
  travelToZone,
  triggerTrapOnTile,
  unequipSlot,
  useSkill,
  type GameSessionState,
  type ZoneDefinition,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);
const itemCatalog = createItemCatalog(rawItems);
const constructCatalog = createConstructCatalog(rawConstructs);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMapCatalog = createWorldMapCatalog(rawWorldMap, zoneCatalog);

function makeChamberZone(overrides: Partial<ZoneDefinition> = {}): ZoneDefinition {
  // 10x7 chamber divided vertically at x=4 with doorways at (4,2) and (4,4)
  const walls: { x: number; y: number }[] = [];
  for (let x = 0; x < 10; x++) {
    walls.push({ x, y: 0 }, { x, y: 6 });
  }
  for (let y = 1; y < 6; y++) {
    walls.push({ x: 0, y }, { x: 9, y });
    if (y !== 2 && y !== 4) {
      walls.push({ x: 4, y });
    }
  }
  return ZoneDefinitionSchema.parse({
    id: "interactivity_chamber",
    name: "Interactivity Test Chamber",
    description: "Pure test chamber with doors, levers, and traps.",
    theme: "foundry_interior",
    width: 10,
    height: 7,
    walls,
    surfaces: [],
    props: [],
    playerStart: { x: 2, y: 2 },
    exitTile: { x: 8, y: 2 },
    npcs: [],
    enemies: [],
    doors: [
      {
        id: "lever_gate",
        name: "Iron Portcullis",
        x: 4,
        y: 2,
        locked: true,
        lockDifficulty: 0,
        linkedLeverId: "wall_lever",
        isOpen: false,
      },
      {
        id: "side_door",
        name: "Locked Side Door",
        x: 4,
        y: 4,
        locked: true,
        lockDifficulty: 2,
        isOpen: false,
      },
    ],
    levers: [
      {
        id: "wall_lever",
        name: "Gate Lever",
        x: 2,
        y: 3,
        targetDoorId: "lever_gate",
        pulled: false,
      },
    ],
    traps: [
      {
        id: "mine_1",
        name: "Cinder Mine",
        x: 6,
        y: 2,
        armed: true,
        detected: false,
        detectDifficulty: 1,
        disarmDifficulty: 1,
        damage: 14,
        effect: "burn",
      },
    ],
    ...overrides,
  });
}

function createClassSession(
  zone: ZoneDefinition,
  classId: string,
  guile = 0
): GameSessionState {
  return createGameSession(zone, factionCatalog, {
    seed: 42,
    classCatalog,
    skillCatalog,
    creation: {
      classId,
      attributes: { vitality: 0, soulBreath: 0, power: 0, guile },
    },
  });
}

describe("Mechanics skill rating & scaling", () => {
  it("derives base Mechanics from class, Guile allocation, equipment, and level scaling", () => {
    const zone = makeChamberZone({ doors: [], levers: [], traps: [] });
    const artificer = createClassSession(zone, "artificer", 0);
    const hexer = createClassSession(zone, "ash_hexer", 0);
    const warden = createClassSession(zone, "iron_warden", 0);

    expect(getPlayerMechanics(artificer)).toBe(BASE_MECHANICS_SKILL + 1); // 2
    expect(getPlayerMechanics(hexer)).toBe(BASE_MECHANICS_SKILL + 1); // 2
    expect(getPlayerMechanics(warden)).toBe(BASE_MECHANICS_SKILL); // 1

    const guileWarden = createClassSession(zone, "iron_warden", 2);
    expect(getPlayerMechanics(guileWarden)).toBe(3);

    // Spending an attribute point on Guile raises Mechanics by +1
    const withPoint: GameSessionState = {
      ...warden,
      unspentAttributePoints: 1,
    };
    const spent = spendAttributePoint(withPoint, "guile");
    expect(spent.ok).toBe(true);
    if (!spent.ok) return;
    expect(getPlayerMechanics(spent.session)).toBe(2);

    // Equipping and unequipping Guile gear adjusts Mechanics symmetrically
    const withLens: GameSessionState = {
      ...warden,
      inventory: addItemToInventory(warden.inventory, "cinder_lens", 1),
    };
    const equipped = equipItem(withLens, "cinder_lens", itemCatalog);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    expect(getPlayerMechanics(equipped.session)).toBe(2); // +1 from guile: 2

    const unequipped = unequipSlot(equipped.session, "relic", itemCatalog);
    expect(unequipped.ok).toBe(true);
    if (!unequipped.ok) return;
    expect(getPlayerMechanics(unequipped.session)).toBe(1);

    // Level scaling: +1 Mechanics every 2 levels after Level 1
    expect(getPlayerMechanics({ ...warden, level: 2 })).toBe(1);
    expect(getPlayerMechanics({ ...warden, level: 3 })).toBe(2);
    expect(getPlayerMechanics({ ...warden, level: 5 })).toBe(3);
  });
});

describe("Doors & Levers: movement blocking, LoS blocking, lockpicking, keys & levers", () => {
  it("blocks movement, summon placement, fog of war, and ranged LoS through closed doors", () => {
    const zone = makeChamberZone({
      enemies: [
        {
          id: "hidden_guard",
          name: "Vault Guard",
          position: { x: 6, y: 2 },
          hp: 30,
          maxHp: 30,
          maxAp: 6,
          initiative: 5,
          armor: 0,
          accuracy: 5,
          evasion: 0,
          critChance: 10,
          critMultiplier: 1.5,
          attack: { type: "ranged", damage: "1d6", range: 5, apCost: 4 },
        },
      ],
      traps: [],
    });

    const start = createClassSession(zone, "artificer");
    // Closed doors block sight to the enemy on the other side, so exploration starts peacefully
    expect(start.mode).toBe("exploration");
    expect(hasHostileInSight(start)).toBe(false);
    expect(start.fog[2][4]).toBe(2); // Closed door itself is visible
    expect(start.fog[2][5]).toBe(0); // Tile behind closed door is hidden
    expect(findExplorationPath(start, "player", { x: 6, y: 2 })).toBeNull();

    // Stepping adjacent to the door works; stepping onto the closed door is rejected
    const stepAdj = stepUnitInExploration(start, "player", { x: 3, y: 2 });
    expect(stepAdj.ok).toBe(true);
    if (!stepAdj.ok) return;
    const stepIntoDoor = stepUnitInExploration(stepAdj.session, "player", {
      x: 4,
      y: 2,
    });
    expect(stepIntoDoor.ok).toBe(false);
    if (!stepIntoDoor.ok) {
      expect(stepIntoDoor.error.code).toBe("TILE_BLOCKED");
    }

    // Summon tiles cannot reach across the closed door
    const summonTiles = getValidSummonTiles(stepAdj.session);
    expect(summonTiles.some((t) => t.x >= 4)).toBe(false);

    // Combat movement & ranged skill targeting are also blocked by the closed door
    const combatRes = toggleCombatMode(stepAdj.session, "combat");
    expect(combatRes.ok).toBe(true);
    if (!combatRes.ok) return;
    const reachable = getReachableTiles(combatRes.session, "player");
    expect(reachable.some((t) => t.x >= 4)).toBe(false);
    expect(getAttackableTargets(combatRes.session, "player")).toEqual([]);
    const boltTargets = getValidSkillTargets(
      combatRes.session,
      "player",
      "cinder_bolt",
      skillCatalog
    );
    expect(boltTargets.unitIds).toEqual([]);

    const blockedMove = moveUnitInSession(combatRes.session, "player", {
      x: 4,
      y: 2,
    });
    expect(blockedMove.ok).toBe(false);

    // Pulling the lever opens the portcullis, restores LoS & movement, and spots the enemy!
    const pullRes = interactWithLever(start, "wall_lever");
    expect(pullRes.ok).toBe(true);
    if (!pullRes.ok) return;
    expect(pullRes.lever.pulled).toBe(true);
    expect(pullRes.doorOpened).toBe(true);
    expect(pullRes.targetDoor?.isOpen).toBe(true);
    expect(pullRes.session.fog[2][5]).toBe(2);
    expect(pullRes.session.mode).toBe("combat");
    expect(hasHostileInSight(pullRes.session)).toBe(true);
    expect(
      findExplorationPath(
        { ...pullRes.session, mode: "exploration" },
        "player",
        { x: 5, y: 2 }
      )
    ).not.toBeNull();

    // Ranged skill can now target through the open portcullis
    const openTargets = getValidSkillTargets(
      pullRes.session,
      "player",
      "cinder_bolt",
      skillCatalog
    );
    expect(openTargets.unitIds).toContain("hidden_guard");
    const cast = useSkill(
      pullRes.session,
      "player",
      "cinder_bolt",
      { unitId: "hidden_guard" },
      skillCatalog
    );
    expect(cast.ok).toBe(true);
  });

  it("handles lever-sealed gates, Mechanics lockpicking, key unlocking, closing, and edge errors", () => {
    const zone = makeChamberZone({
      doors: [
        {
          id: "lever_gate",
          name: "Iron Portcullis",
          x: 4,
          y: 2,
          locked: true,
          lockDifficulty: 0,
          linkedLeverId: "wall_lever",
          isOpen: false,
        },
        {
          id: "side_door",
          name: "Locked Side Door",
          x: 4,
          y: 4,
          locked: true,
          lockDifficulty: 2,
          isOpen: false,
        },
        {
          id: "key_door",
          name: "Keyed Vault Door",
          x: 3,
          y: 1,
          locked: true,
          lockDifficulty: 0,
          keyItemId: "brass_binding_ring",
          isOpen: false,
        },
      ],
      traps: [],
    });

    // Iron-Warden starts with Mechanics 1 (cannot pick lockDifficulty 2)
    const warden = createClassSession(zone, "iron_warden", 0);
    // Out of range check
    expect(interactWithDoor(warden, "lever_gate")).toMatchObject({
      ok: false,
      error: { code: "OUT_OF_RANGE" },
    });
    expect(interactWithDoor(warden, "missing_door")).toMatchObject({
      ok: false,
      error: { code: "DOOR_NOT_FOUND" },
    });

    // Move adjacent to lever_gate (3,2): trying to open a lever-only gate hints about the lever
    const nearGate = stepUnitInExploration(warden, "player", { x: 3, y: 2 });
    expect(nearGate.ok).toBe(true);
    if (!nearGate.ok) return;
    const leverGateAttempt = interactWithDoor(nearGate.session, "lever_gate");
    expect(leverGateAttempt.ok).toBe(true);
    if (!leverGateAttempt.ok) return;
    expect(leverGateAttempt.outcome).toBe("locked_needs_lever");
    expect(leverGateAttempt.door.isOpen).toBe(false);

    // Adjacent to key_door (3,1) while standing at (3,2): without key fails, with key unlocks!
    const noKey = interactWithDoor(nearGate.session, "key_door", itemCatalog);
    expect(noKey.ok).toBe(true);
    if (!noKey.ok) return;
    expect(noKey.outcome).toBe("locked_needs_key");
    expect(noKey.door.isOpen).toBe(false);

    const withKey: GameSessionState = {
      ...nearGate.session,
      inventory: addItemToInventory(
        nearGate.session.inventory,
        "brass_binding_ring",
        1
      ),
    };
    const keyOpen = interactWithDoor(withKey, "key_door", itemCatalog);
    expect(keyOpen.ok).toBe(true);
    if (!keyOpen.ok) return;
    expect(keyOpen.outcome).toBe("unlocked_key");
    expect(keyOpen.door.isOpen).toBe(true);
    expect(keyOpen.door.locked).toBe(false);

    // Closing an unlocked open door works, then opening it again works
    const closed = interactWithDoor(keyOpen.session, "key_door", itemCatalog);
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;
    expect(closed.outcome).toBe("closed");
    expect(closed.door.isOpen).toBe(false);

    const reopened = interactWithDoor(closed.session, "key_door", itemCatalog);
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;
    expect(reopened.outcome).toBe("opened");
    expect(reopened.door.isOpen).toBe(true);

    // Cannot close a door while standing in the doorway
    const steppedIntoDoorway = stepUnitInExploration(
      reopened.session,
      "player",
      { x: 3, y: 1 }
    );
    expect(steppedIntoDoorway.ok).toBe(true);
    if (!steppedIntoDoorway.ok) return;
    expect(
      interactWithDoor(steppedIntoDoorway.session, "key_door")
    ).toMatchObject({
      ok: false,
      error: { code: "DOORWAY_OCCUPIED" },
    });

    // Lockpick check: Iron-Warden (Mechanics 1) fails side_door (lockDifficulty 2); Artificer (Mechanics 2) unlocks it!
    const nearSideWarden: GameSessionState = {
      ...warden,
      combat: {
        ...warden.combat,
        units: warden.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 3, y: 4 } } : u
        ),
      },
    };
    const pickFail = interactWithDoor(nearSideWarden, "side_door");
    expect(pickFail.ok).toBe(true);
    if (!pickFail.ok) return;
    expect(pickFail.outcome).toBe("locked_insufficient_mechanics");
    expect(pickFail.door.isOpen).toBe(false);

    const artificer = createClassSession(zone, "artificer", 0);
    const nearSideArtificer: GameSessionState = {
      ...artificer,
      combat: {
        ...artificer.combat,
        units: artificer.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 3, y: 4 } } : u
        ),
      },
    };
    const pickOk = interactWithDoor(nearSideArtificer, "side_door");
    expect(pickOk.ok).toBe(true);
    if (!pickOk.ok) return;
    expect(pickOk.outcome).toBe("unlocked_mechanics");
    expect(pickOk.door.isOpen).toBe(true);
    expect(pickOk.door.locked).toBe(false);

    // Lever cannot close gate if player is standing on the gate tile
    const pulled = interactWithLever(artificer, "wall_lever");
    expect(pulled.ok).toBe(true);
    if (!pulled.ok) return;
    expect(interactWithLever(pulled.session, "missing_lever")).toMatchObject({
      ok: false,
      error: { code: "LEVER_NOT_FOUND" },
    });
    const reset = interactWithLever(pulled.session, "wall_lever");
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.lever.pulled).toBe(false);
    expect(reset.targetDoor?.isOpen).toBe(false);
    expect(reset.targetDoor?.locked).toBe(true);
  });
});

describe("Traps: passive detection, step-on triggers, status effects, and disarm + XP", () => {
  it("passively detects armed traps within 2 tiles when Mechanics >= detectDifficulty and LoS is clear", () => {
    const zone = makeChamberZone({
      doors: [],
      levers: [],
      walls: [
        // Perimeter only
        ...Array.from({ length: 10 }, (_, x) => [
          { x, y: 0 },
          { x, y: 6 },
        ]).flat(),
        ...Array.from({ length: 5 }, (_, i) => [
          { x: 0, y: i + 1 },
          { x: 9, y: i + 1 },
        ]).flat(),
      ],
      playerStart: { x: 2, y: 2 },
      traps: [
        {
          id: "easy_mine",
          name: "Cinder Mine",
          x: 5,
          y: 2,
          armed: true,
          detected: false,
          detectDifficulty: 1,
          disarmDifficulty: 1,
          damage: 12,
          effect: "burn",
        },
        {
          id: "hard_mine",
          name: "Masterwork Snare",
          x: 5,
          y: 3,
          armed: true,
          detected: false,
          detectDifficulty: 3,
          disarmDifficulty: 3,
          damage: 15,
          effect: "snare",
        },
      ],
    });

    // Starts 3 tiles away from (5,2): neither detected yet
    const start = createClassSession(zone, "artificer", 0); // Mechanics 2
    expect(start.traps[0].detected).toBe(false);
    expect(start.traps[1].detected).toBe(false);

    // Stepping to (3,2) puts player within 2 tiles of both traps:
    // easy_mine (diff 1 <= 2) is detected, hard_mine (diff 3 > 2) stays hidden!
    const step = stepUnitInExploration(start, "player", { x: 3, y: 2 });
    expect(step.ok).toBe(true);
    if (!step.ok) return;
    expect(step.detectedTraps.map((t) => t.id)).toEqual(["easy_mine"]);
    expect(step.session.traps[0].detected).toBe(true);
    expect(step.session.traps[1].detected).toBe(false);
    expect(step.session.log.join("\n")).toContain("Trap spotted!");

    // Re-running detectNearbyTraps does not re-detect already spotted trap
    const again = detectNearbyTraps(step.session);
    expect(again.detectedTraps).toEqual([]);
  });

  it("disarms detected traps for bonus XP and detonates on failed disarm when Mechanics < disarmDifficulty", () => {
    const zone = makeChamberZone({
      doors: [],
      levers: [],
      walls: [],
      playerStart: { x: 2, y: 2 },
      traps: [
        {
          id: "burn_trap",
          name: "Cinder Mine",
          x: 3,
          y: 2,
          armed: true,
          detected: true,
          detectDifficulty: 1,
          disarmDifficulty: 2,
          damage: 14,
          effect: "burn",
        },
      ],
    });

    // Artificer (Mechanics 2) succeeds disarming diff 2 trap and earns bonus XP
    const art = createClassSession(zone, "artificer", 0);
    const okDisarm = disarmTrap(art, "burn_trap");
    expect(okDisarm.ok).toBe(true);
    if (!okDisarm.ok) return;
    expect(okDisarm.disarmed).toBe(true);
    expect(okDisarm.xpAwarded).toBe(
      TRAP_DISARM_XP_BASE + 2 * TRAP_DISARM_XP_PER_DIFFICULTY
    );
    expect(okDisarm.xpAwarded).toBe(getTrapDisarmXp(zone.traps[0]));
    expect(okDisarm.session.xp).toBe(art.xp + okDisarm.xpAwarded);
    expect(okDisarm.trap.armed).toBe(false);
    expect(okDisarm.combatEvent).toBeNull();

    // Disarming again fails cleanly
    expect(disarmTrap(okDisarm.session, "burn_trap")).toMatchObject({
      ok: false,
      error: { code: "TRAP_ALREADY_DISARMED" },
    });

    // Iron-Warden (Mechanics 1, armor 2) attempting diff 2 trap fails and detonates it!
    const warden = createClassSession(zone, "iron_warden", 0);
    const startHp = warden.combat.units.find((u) => u.isPlayer)!.hp;
    const failDisarm = disarmTrap(warden, "burn_trap");
    expect(failDisarm.ok).toBe(true);
    if (!failDisarm.ok) return;
    expect(failDisarm.disarmed).toBe(false);
    expect(failDisarm.xpAwarded).toBe(0);
    expect(failDisarm.damageDealt).toBe(12); // 14 - 2 armor
    expect(failDisarm.appliedStatus).toBe("Burning");
    expect(failDisarm.trap.armed).toBe(false);
    expect(failDisarm.combatEvent).not.toBeNull();
    const afterPlayer = failDisarm.session.combat.units.find((u) => u.isPlayer)!;
    expect(afterPlayer.hp).toBe(startHp - 12);
    expect(failDisarm.session.debuffsByUnitId.player?.[0].name).toBe("Burning");
    expect(afterPlayer.bonusDamageTaken).toBe(3);

    // Undetected trap cannot be disarmed
    const hiddenSession: GameSessionState = {
      ...art,
      traps: art.traps.map((t) => ({ ...t, detected: false })),
    };
    expect(disarmTrap(hiddenSession, "burn_trap")).toMatchObject({
      ok: false,
      error: { code: "TRAP_NOT_DETECTED" },
    });
  });

  it("triggers traps on step-on in exploration and halts mid-path on traps in combat (including snare AP drain)", () => {
    const zone = makeChamberZone({
      doors: [],
      levers: [],
      walls: [],
      playerStart: { x: 1, y: 2 },
      enemies: [
        {
          id: "dummy_guard",
          name: "Dummy Guard",
          position: { x: 8, y: 5 },
          hp: 30,
          maxHp: 30,
          maxAp: 6,
          initiative: 5,
          armor: 0,
          accuracy: 0,
          evasion: 0,
          critChance: 0,
          critMultiplier: 1.5,
          attack: { type: "melee", damage: "1d4", range: 1, apCost: 4 },
        },
      ],
      traps: [
        {
          id: "snare_trap",
          name: "Iron Jaw Snare",
          x: 3,
          y: 2,
          armed: true,
          detected: true,
          detectDifficulty: 1,
          disarmDifficulty: 2,
          damage: 10,
          effect: "snare",
        },
      ],
    });

    // Combat move from (1,2) toward (5,2) crosses trap at (3,2) -> halts at (3,2) and snares AP to 0!
    const combatStart = toggleCombatMode(
      createClassSession(zone, "artificer", 0),
      "combat"
    );
    expect(combatStart.ok).toBe(true);
    if (!combatStart.ok) return;

    const moved = moveUnitInSession(combatStart.session, "player", {
      x: 5,
      y: 2,
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const playerAfter = moved.session.combat.units.find((u) => u.isPlayer)!;
    expect(playerAfter.position).toEqual({ x: 3, y: 2 });
    expect(playerAfter.currentAp).toBe(0); // Snared zeroes remaining AP
    expect(playerAfter.hp).toBe(65); // 75 - 10
    expect(moved.trapEvent).not.toBeNull();
    expect(moved.session.traps[0].armed).toBe(false);

    // Stepping on a lethal trap kills a bound construct and releases its Soul-Breath slot
    const blastZone = makeChamberZone({
      doors: [],
      levers: [],
      walls: [],
      playerStart: { x: 2, y: 2 },
      traps: [
        {
          id: "huge_blast",
          name: "Foundry Charge",
          x: 3,
          y: 2,
          armed: true,
          detected: true,
          detectDifficulty: 1,
          disarmDifficulty: 3,
          damage: 99,
          effect: "blast",
        },
      ],
    });
    const shaped = shapeConstructInSession(
      createClassSession(blastZone, "artificer", 0),
      constructCatalog,
      "clay_hound",
      undefined,
      undefined,
      { x: 3, y: 2 }
    );
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;
    const det = triggerTrapOnTile(shaped.session, shaped.unitId, { x: 3, y: 2 });
    expect(det.triggeredTrap?.armed).toBe(false);
    expect(
      det.session.combat.units.find((u) => u.id === shaped.unitId)?.hp
    ).toBe(0);
    expect(det.session.combat.bindingState.boundConstructs).toHaveLength(0);
  });
});

describe("Persistence, zone travel snapshots, legacy save migration & tooltips", () => {
  it("persists door, lever, trap, and Mechanics states across save/load and zone travel, and migrates pre-0.21 saves", () => {
    const alcove = zoneCatalog.smugglers_alcove;
    const start = createClassSession(alcove, "artificer", 1); // Mechanics = 3
    expect(getPlayerMechanics(start)).toBe(3);

    // Move next to lever at (2,8) and pull it, opening alcove_west_portcullis
    const nearLever: GameSessionState = {
      ...start,
      combat: {
        ...start.combat,
        units: start.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 3, y: 8 } } : u
        ),
      },
    };
    const pulled = interactWithLever(nearLever, "alcove_gate_lever");
    expect(pulled.ok).toBe(true);
    if (!pulled.ok) return;
    expect(pulled.session.doors.find((d) => d.id === "alcove_west_portcullis")?.isOpen).toBe(true);

    // Save/load round-trip preserves open door, pulled lever, traps, and Mechanics
    const json = serializeSession(pulled.session);
    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.session.doors.find((d) => d.id === "alcove_west_portcullis")?.isOpen).toBe(true);
    expect(loaded.session.levers.find((l) => l.id === "alcove_gate_lever")?.pulled).toBe(true);
    expect(loaded.session.traps).toHaveLength(2);
    expect(getPlayerMechanics(loaded.session)).toBe(3);

    // Zone travel snapshots preserve interactables when leaving and returning
    const peacefulLoaded: GameSessionState = {
      ...loaded.session,
      mode: "exploration",
      clearedBonusZones: ["foundry_cellar"],
    };
    const toYard = travelToZone(
      peacefulLoaded,
      "foundry_courtyard",
      worldMapCatalog,
      zoneCatalog
    );
    expect(toYard.ok).toBe(true);
    if (!toYard.ok) return;
    expect(toYard.session.traps.length).toBeGreaterThanOrEqual(2);

    const backToAlcove = travelToZone(
      toYard.session,
      "smugglers_alcove",
      worldMapCatalog,
      zoneCatalog
    );
    expect(backToAlcove.ok).toBe(true);
    if (!backToAlcove.ok) return;
    expect(
      backToAlcove.session.doors.find((d) => d.id === "alcove_west_portcullis")?.isOpen
    ).toBe(true);
    expect(
      backToAlcove.session.levers.find((l) => l.id === "alcove_gate_lever")?.pulled
    ).toBe(true);

    // Simulate a legacy pre-0.21.0 save (no doors/levers/traps, no skills.mechanics)
    const legacyRaw = JSON.parse(json) as Record<string, unknown>;
    delete legacyRaw.doors;
    delete legacyRaw.levers;
    delete legacyRaw.traps;
    const legacySkills = { ...(legacyRaw.skills as Record<string, number>) };
    delete legacySkills.mechanics;
    legacyRaw.skills = legacySkills;
    const legacyLoaded = deserializeSession(JSON.stringify(legacyRaw));
    expect(legacyLoaded.ok).toBe(true);
    if (!legacyLoaded.ok) return;
    expect(legacyLoaded.session.doors).toEqual([]);
    expect(legacyLoaded.session.levers).toEqual([]);
    expect(legacyLoaded.session.traps).toEqual([]);
    expect(getPlayerMechanics(legacyLoaded.session)).toBe(3); // Artificer (2) + 1 Guile
  });

  it("formats plain-English hover tooltips with zero raw dice notation and validates catalog references", () => {
    const zone = makeChamberZone();
    const tooltips = [
      describeDoorTooltip(zone.doors[0], 1),
      describeDoorTooltip(zone.doors[1], 1),
      describeDoorTooltip(zone.doors[1], 2),
      describeDoorTooltip({ ...zone.doors[1], isOpen: true }, 2),
      describeLeverTooltip(zone.levers[0], zone.doors[0]),
      describeTrapTooltip(zone.traps[0], 1),
      describeTrapTooltip({ ...zone.traps[0], disarmDifficulty: 3 }, 1),
      describeTrapTooltip({ ...zone.traps[0], armed: false }, 1),
    ];
    for (const tip of tooltips) {
      expect(tip.length).toBeGreaterThan(0);
      expect(tip).not.toMatch(/\b\d+d\d+\b/i);
    }
    expect(tooltips[0]).toContain("Sealed by Lever");
    expect(tooltips[2]).toContain("Click to Unlock");
    expect(tooltips[5]).toContain("Click to Disarm");
    expect(tooltips[6]).toContain("Risky Disarm");

    // createZoneCatalog rejects dangling lever/door links and duplicate interactable IDs
    expect(() =>
      createZoneCatalog([
        makeChamberZone({
          levers: [
            {
              id: "bad_lever",
              name: "Broken Lever",
              x: 2,
              y: 3,
              targetDoorId: "nonexistent_door",
              pulled: false,
            },
          ],
          doors: [],
        }),
      ])
    ).toThrow(/unknown targetDoorId/);

    expect(() =>
      createZoneCatalog([
        makeChamberZone({
          doors: [
            {
              id: "orphan_gate",
              name: "Orphan Gate",
              x: 4,
              y: 2,
              locked: true,
              lockDifficulty: 0,
              linkedLeverId: "missing_lever",
              isOpen: false,
            },
          ],
          levers: [],
        }),
      ])
    ).toThrow(/unknown linkedLeverId/);

    // Verify attackUnitInSession also respects closed-door LoS
    const losZone = makeChamberZone({
      enemies: [
        {
          id: "far_guard",
          name: "Far Guard",
          position: { x: 6, y: 2 },
          hp: 20,
          maxHp: 20,
          maxAp: 6,
          initiative: 5,
          armor: 0,
          accuracy: 50,
          evasion: 0,
          critChance: 0,
          critMultiplier: 1.5,
          attack: { type: "ranged", damage: "1d6", range: 5, apCost: 4 },
        },
      ],
      traps: [],
    });
    const losSession: GameSessionState = {
      ...createClassSession(losZone, "artificer"),
      mode: "combat",
      combat: {
        ...createClassSession(losZone, "artificer").combat,
        units: createClassSession(losZone, "artificer").combat.units.map((u) =>
          u.isPlayer
            ? { ...u, attack: { type: "ranged", damage: "1d6", range: 5, apCost: 4 } }
            : u
        ),
      },
    };
    const blockedShot = attackUnitInSession(losSession, "player", "far_guard");
    expect(blockedShot.ok).toBe(false);
    if (!blockedShot.ok) {
      expect(blockedShot.error.code).toBe("NO_LINE_OF_SIGHT");
    }
  });
});
