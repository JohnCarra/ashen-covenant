import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import { rawZones } from "../src/data/zoneData";
import {
  PEDESTAL_CORRUPTION_GAIN,
  PEDESTAL_DEFAULT_FLAG,
  PEDESTAL_SOUL_BREATH_BONUS,
  PEDESTAL_VIGIL_REP_PENALTY,
  chooseDialogueOptionInSession,
  closeDialogueInSession,
  closePedestalInSession,
  createConstructCatalog,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createZoneCatalog,
  deserializeSession,
  drinkVialPedestalInSession,
  findExplorationPath,
  getReachableTiles,
  getReservedSoulBreath,
  hasHostileInSight,
  moveUnitInSession,
  openPedestalInSession,
  recomputeFogOfWar,
  runEnemyTurn,
  serializeSession,
  shapeConstructInSession,
  startDialogueInSession,
  stepUnitInExploration,
  toggleCombatMode,
  unbindConstructInSession,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const zoneCatalog = createZoneCatalog(rawZones);
const foundry = zoneCatalog.foundry_cellar;

describe("createZoneCatalog (30x30 Ash-Foundry Cellar)", () => {
  it("loads and validates 30x30 data/zones/ catalog with all landmarks reachable", () => {
    expect(Object.keys(zoneCatalog)).toEqual([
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
      "foundry_quarters",
    ]);
    expect(foundry.width).toBe(30);
    expect(foundry.height).toBe(30);
    expect(foundry.npcs).toHaveLength(1);
    expect(foundry.enemies).toHaveLength(3);
    expect(foundry.props.some((p) => p.type === "vial_pedestal")).toBe(true);

    const session = createGameSession(foundry, factionCatalog);
    expect(session.mode).toBe("exploration");
    expect(findExplorationPath(session, "player", foundry.exitTile)).not.toBeNull();
    expect(
      findExplorationPath(session, "player", { x: 4, y: 5 })
    ).not.toBeNull();
    expect(
      findExplorationPath(session, "player", { x: 3, y: 16 })
    ).not.toBeNull();
  });

  it("rejects duplicate zone IDs, wall spawns, out-of-bounds surfaces, and duplicate props", () => {
    expect(() => createZoneCatalog([foundry, foundry])).toThrow(
      /Duplicate zone id/
    );
    expect(() =>
      createZoneCatalog([{ ...foundry, playerStart: { x: 0, y: 0 } }])
    ).toThrow(/not walkable/);
    expect(() =>
      createZoneCatalog([
        {
          ...foundry,
          surfaces: [{ x: 99, y: 0, surface: "water" }],
        },
      ])
    ).toThrow(/out of bounds/);
    expect(() =>
      createZoneCatalog([
        {
          ...foundry,
          props: [foundry.props[0], foundry.props[0]],
        },
      ])
    ).toThrow(/Duplicate prop id/);
  });
});

describe("Fog of War, shared construct vision, and Peace/Combat mode", () => {
  it("occludes vision behind walls and starts peacefully out of sight of guards", () => {
    const start = createGameSession(foundry, factionCatalog);
    expect(start.fog[18][4]).toBe(2); // player tile lit
    expect(start.fog[14][16]).toBe(0); // guard_1 behind wall unexplored
    expect(hasHostileInSight(start)).toBe(false);
    expect(start.mode).toBe("exploration");
  });

  it("shares Fog of War vision with active constructs", () => {
    const start = createGameSession(foundry, factionCatalog);
    const shaped = shapeConstructInSession(start, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    // Move the construct north through storeroom door and verify it reveals tiles around itself
    const placed = recomputeFogOfWar({
      ...shaped.session,
      combat: {
        ...shaped.session.combat,
        units: shaped.session.combat.units.map((u) =>
          u.id === shaped.unitId ? { ...u, position: { x: 5, y: 5 } } : u
        ),
      },
    });
    expect(placed.fog[4][4]).toBe(2); // Vial pedestal lit solely by construct vision!
  });

  it("auto-snaps into Combat Mode when spotting a hostile and blocks Peace Mode while seen", () => {
    const start = createGameSession(foundry, factionCatalog);
    // Position player south in central hall outside guard_1 (16, 14) radius-7 sight
    const hallEntry = recomputeFogOfWar({
      ...start,
      combat: {
        ...start.combat,
        units: start.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 11, y: 22 } } : u
        ),
      },
    });
    expect(hasHostileInSight(hallEntry)).toBe(false);

    // Step north along x=11 toward guard_1 until auto-combat snaps on
    let cur = hallEntry;
    let snapped = false;
    for (let y = 21; y >= 15; y--) {
      const step = stepUnitInExploration(cur, "player", { x: 11, y });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      cur = step.session;
      if (cur.mode === "combat") {
        snapped = true;
        break;
      }
    }

    expect(snapped).toBe(true);
    expect(hasHostileInSight(cur)).toBe(true);
    expect(toggleCombatMode(cur, "exploration")).toMatchObject({
      ok: false,
      error: { code: "HOSTILES_IN_SIGHT" },
    });
  });

  it("supports manual Combat toggle when no hostiles are in sight", () => {
    const start = createGameSession(foundry, factionCatalog);
    const entered = toggleCombatMode(start);
    expect(entered.ok).toBe(true);
    if (!entered.ok) return;
    expect(entered.session.mode).toBe("combat");
    expect(getReachableTiles(entered.session, "player").length).toBeGreaterThan(0);

    const exited = toggleCombatMode(entered.session);
    expect(exited.ok).toBe(true);
    if (!exited.ok) return;
    expect(exited.session.mode).toBe("exploration");
    expect(getReachableTiles(exited.session, "player")).toEqual([]);
  });
});

describe("shaping, exploration follow, friendly swap, and exit gate", () => {
  it("shapes all 3 constructs and unbinds with full refund", () => {
    const start = createGameSession(foundry, factionCatalog);

    const h = shapeConstructInSession(start, constructCatalog, "clay_hound");
    expect(h.ok).toBe(true);
    if (!h.ok) return;

    const w = shapeConstructInSession(h.session, constructCatalog, "lantern_wisp");
    expect(w.ok).toBe(true);
    if (!w.ok) return;

    expect(getReservedSoulBreath(w.session.combat.bindingState)).toBe(55);
    expect(
      shapeConstructInSession(w.session, constructCatalog, "ironback_boar")
    ).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_SOUL_BREATH" },
    });

    const u = unbindConstructInSession(w.session, h.unitId);
    expect(u.ok).toBe(true);
    if (!u.ok) return;
    expect(u.session.combat.bindingState.currentSoulBreath).toBe(70);
    expect(shapeConstructInSession(u.session, constructCatalog, "ironback_boar").ok).toBe(true);
  });

  it("trails constructs behind the player and allows friendly doorway swap in exploration", () => {
    const start = createGameSession(foundry, factionCatalog);
    const shaped = shapeConstructInSession(start, constructCatalog, "ironback_boar");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    // Place boar right in doorway (10, 18) with player at (9, 18)
    const atDoor = {
      ...shaped.session,
      combat: {
        ...shaped.session.combat,
        units: shaped.session.combat.units.map((u) => {
          if (u.isPlayer) return { ...u, position: { x: 9, y: 18 } };
          if (u.id === shaped.unitId) return { ...u, position: { x: 10, y: 18 } };
          return u;
        }),
      },
    };

    const swapped = stepUnitInExploration(atDoor, "player", { x: 10, y: 18 });
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;

    expect(swapped.session.combat.units.find((u) => u.isPlayer)?.position).toEqual({
      x: 10,
      y: 18,
    });
    expect(
      swapped.session.combat.units.find((u) => u.id === shaped.unitId)?.position
    ).toEqual({ x: 9, y: 18 });

    // Stepping east pulls the boar forward into the vacated doorway
    const pulled = stepUnitInExploration(swapped.session, "player", { x: 11, y: 18 });
    expect(pulled.ok).toBe(true);
    if (!pulled.ok) return;
    expect(
      pulled.session.combat.units.find((u) => u.id === shaped.unitId)?.position
    ).toEqual({ x: 10, y: 18 });
  });

  it("prevents moving onto NPC tiles and marks zone cleared at exit gate", () => {
    const start = toggleCombatMode(createGameSession(foundry, factionCatalog), "combat");
    expect(start.ok).toBe(true);
    if (!start.ok) return;

    expect(
      moveUnitInSession(start.session, "player", foundry.npcs[0].position)
    ).toMatchObject({
      ok: false,
      error: { code: "TILE_BLOCKED" },
    });

    const nearExit = {
      ...start.session,
      combat: {
        ...start.session.combat,
        units: start.session.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 28, y: 15 }, currentAp: 6 } : u
        ),
      },
    };
    const res = moveUnitInSession(nearExit, "player", foundry.exitTile);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.zoneCleared).toBe(true);
    expect(res.session.zoneClearReason).toBe("exit_reached");
  });
});

describe("Forbidden Vial pedestal and Magister Veylan dialogue", () => {
  it("supports leaving the pedestal untouched, then drinking once without locking hostility", () => {
    const start = createGameSession(foundry, factionCatalog);
    const opened = openPedestalInSession(start, "storeroom_vial");
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    // Leaving keeps it glowing
    const left = closePedestalInSession(opened.session);
    expect(left.activePedestal).toBeNull();
    expect(left.factions.flags[PEDESTAL_DEFAULT_FLAG]).toBeUndefined();

    // Opening again and drinking applies exact bonuses & marks drained
    const reopened = openPedestalInSession(left, "storeroom_vial");
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;

    const drank = drinkVialPedestalInSession(reopened.session, factionCatalog);
    expect(drank.ok).toBe(true);
    if (!drank.ok) return;

    expect(drank.session.combat.bindingState.maxSoulBreath).toBe(
      100 + PEDESTAL_SOUL_BREATH_BONUS
    );
    expect(drank.session.combat.bindingState.currentSoulBreath).toBe(
      100 + PEDESTAL_SOUL_BREATH_BONUS
    );
    expect(drank.session.factions.corruption).toBe(PEDESTAL_CORRUPTION_GAIN);
    expect(drank.session.factions.standings.crowns_vigil.reputation).toBe(
      PEDESTAL_VIGIL_REP_PENALTY
    );
    expect(drank.session.factions.standings.crowns_vigil.hostile).toBe(false);
    expect(drank.session.factions.standings.crowns_vigil.hostileLocked).toBe(false);
    expect(drank.session.factions.flags[PEDESTAL_DEFAULT_FLAG]).toBe(true);

    // Cannot drink twice
    expect(openPedestalInSession(drank.session, "storeroom_vial")).toMatchObject({
      ok: false,
      error: { code: "ALREADY_DRAINED" },
    });
  });

  it("runs Veylan persuasion check and applies guard weakening on success", () => {
    let sawSuccess = false;
    for (let seed = 1; seed <= 50; seed++) {
      const start = createGameSession(foundry, factionCatalog, { seed });
      const opened = startDialogueInSession(start, "veylan", dialogueCatalog);
      if (!opened.ok) return;

      const res = chooseDialogueOptionInSession(
        opened.session,
        "persuade_veylan",
        dialogueCatalog,
        factionCatalog
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      if (res.skillCheckResult?.outcome === "success") {
        sawSuccess = true;
        const guard1 = res.session.combat.units.find((u) => u.id === "guard_1");
        expect(guard1?.armor).toBe(0);
        expect(guard1?.hp).toBe(26);
        break;
      }
    }
    expect(sawSuccess).toBe(true);
  });

  it("applies Veylan Forbidden Vial offer (locked hostility + corruption + +40 SB)", () => {
    const start = createGameSession(foundry, factionCatalog);
    const opened = startDialogueInSession(start, "veylan", dialogueCatalog);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const chosen = chooseDialogueOptionInSession(
      opened.session,
      "drink_vial",
      dialogueCatalog,
      factionCatalog
    );
    expect(chosen.ok).toBe(true);
    if (!chosen.ok) return;

    expect(chosen.session.factions.corruption).toBe(25);
    expect(chosen.session.factions.standings.crowns_vigil.hostile).toBe(true);
    expect(chosen.session.factions.standings.crowns_vigil.hostileLocked).toBe(true);
    expect(chosen.session.combat.bindingState.maxSoulBreath).toBe(140);
    expect(closeDialogueInSession(chosen.session).activeDialogue).toBeNull();
  });
});

describe("enemy turn AI and save/load FoW persistence", () => {
  it("rejects End Turn in Peace Mode, moves visible guards in Combat Mode, and returns to Round 2", () => {
    const peace = createGameSession(foundry, factionCatalog);
    expect(runEnemyTurn(peace)).toMatchObject({
      ok: false,
      error: { code: "NOT_COMBAT_MODE" },
    });

    const nearGuard = {
      ...peace,
      mode: "combat" as const,
      combat: {
        ...peace.combat,
        units: peace.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 12, y: 14 } } : u
        ),
      },
    };
    const guardBefore = nearGuard.combat.units.find((u) => u.id === "guard_1")!;
    const afterTurn = runEnemyTurn(recomputeFogOfWar(nearGuard));
    expect(afterTurn.ok).toBe(true);
    if (!afterTurn.ok) return;

    const guardAfter = afterTurn.session.combat.units.find(
      (u) => u.id === "guard_1"
    )!;
    expect(guardAfter.position.x).toBeLessThan(guardBefore.position.x);
    expect(afterTurn.session.combat.activeSide).toBe("player");
    expect(afterTurn.session.combat.round).toBe(2);
  });

  it("persists Fog of War, mode, facing, and drained pedestal state across save/load", () => {
    const start = createGameSession(foundry, factionCatalog);
    const opened = openPedestalInSession(start, "storeroom_vial");
    if (!opened.ok) return;
    const drank = drinkVialPedestalInSession(opened.session, factionCatalog);
    if (!drank.ok) return;

    const json = serializeSession(drank.session);
    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.session.fog).toEqual(drank.session.fog);
    expect(loaded.session.mode).toBe(drank.session.mode);
    expect(loaded.session.facingByUnitId).toEqual(drank.session.facingByUnitId);
    expect(loaded.session.factions.flags[PEDESTAL_DEFAULT_FLAG]).toBe(true);

    expect(deserializeSession("{not-json")).toMatchObject({
      ok: false,
      error: { code: "INVALID_SAVE" },
    });
    expect(deserializeSession("{}")).toMatchObject({
      ok: false,
      error: { code: "INVALID_SAVE" },
    });
  });

  it("does not mutate input session state", () => {
    const start = createGameSession(foundry, factionCatalog);
    const snapshot = structuredClone(start);

    const moved = stepUnitInExploration(start, "player", { x: 5, y: 18 });
    expect(moved.ok).toBe(true);
    expect(start).toEqual(snapshot);
  });
});
