import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawZones from "../data/zones.json";
import {
  chooseDialogueOptionInSession,
  closeDialogueInSession,
  createConstructCatalog,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createZoneCatalog,
  deserializeSession,
  getReachableTiles,
  getReservedSoulBreath,
  moveUnitInSession,
  runEnemyTurn,
  serializeSession,
  shapeConstructInSession,
  startDialogueInSession,
  unbindConstructInSession,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const zoneCatalog = createZoneCatalog(rawZones);
const foundry = zoneCatalog.foundry_cellar;

describe("createZoneCatalog", () => {
  it("loads and validates data/zones.json", () => {
    expect(Object.keys(zoneCatalog)).toEqual(["foundry_cellar"]);
    expect(foundry.width).toBe(12);
    expect(foundry.height).toBe(12);
    expect(foundry.npcs).toHaveLength(1);
    expect(foundry.enemies).toHaveLength(2);
  });

  it("rejects duplicate zone IDs and entities spawned on walls", () => {
    expect(() => createZoneCatalog([foundry, foundry])).toThrow(
      /Duplicate zone id/
    );
    expect(() =>
      createZoneCatalog([{ ...foundry, playerStart: { x: 0, y: 0 } }])
    ).toThrow(/not walkable/);
  });
});

describe("shaping, unbinding, and doorway movement in session", () => {
  it("shapes all 3 constructs onto open tiles and unbinds with full refund", () => {
    const start = createGameSession(foundry, factionCatalog);

    const h = shapeConstructInSession(start, constructCatalog, "clay_hound");
    expect(h.ok).toBe(true);
    if (!h.ok) return;

    const w = shapeConstructInSession(h.session, constructCatalog, "lantern_wisp");
    expect(w.ok).toBe(true);
    if (!w.ok) return;

    // 25 + 30 = 55 reserved; only 45 left so Ironback Boar (50) cannot be shaped yet
    expect(getReservedSoulBreath(w.session.combat.bindingState)).toBe(55);
    expect(
      shapeConstructInSession(w.session, constructCatalog, "ironback_boar")
    ).toMatchObject({
      ok: false,
      error: { code: "INSUFFICIENT_SOUL_BREATH" },
    });

    // Unbind Hound (25) → 70 available → can shape Ironback Boar (50)
    const u = unbindConstructInSession(w.session, h.unitId);
    expect(u.ok).toBe(true);
    if (!u.ok) return;
    expect(u.session.combat.bindingState.currentSoulBreath).toBe(70);
    expect(u.session.combat.units.some((unit) => unit.id === h.unitId)).toBe(false);

    const b = shapeConstructInSession(u.session, constructCatalog, "ironback_boar");
    expect(b.ok).toBe(true);
  });

  it("prevents moving onto NPC tiles and computes reachable tiles within AP", () => {
    const start = createGameSession(foundry, factionCatalog);
    const reachable = getReachableTiles(start, "player");

    expect(reachable.length).toBeGreaterThan(0);
    expect(reachable.every((tile) => tile.apCost <= 6)).toBe(true);
    expect(
      moveUnitInSession(start, "player", foundry.npcs[0].position)
    ).toMatchObject({
      ok: false,
      error: { code: "TILE_BLOCKED" },
    });
  });

  it("marks zone cleared when player reaches exit tile", () => {
    const start = createGameSession(foundry, factionCatalog);
    const teleported = {
      ...start,
      combat: {
        ...start.combat,
        units: start.combat.units.map((u) =>
          u.isPlayer ? { ...u, position: { x: 10, y: 5 }, currentAp: 6 } : u
        ),
      },
    };
    const res = moveUnitInSession(teleported, "player", { x: 11, y: 5 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.zoneCleared).toBe(true);
    expect(res.session.zoneClearReason).toBe("exit_reached");
  });
});

describe("Magister Veylan dialogue integration", () => {
  it("applies Forbidden Vial Soul-Breath boost, corruption, and locked hostility", () => {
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
    expect(chosen.session.combat.bindingState.currentSoulBreath).toBe(140);

    const closed = closeDialogueInSession(chosen.session);
    expect(closed.activeDialogue).toBeNull();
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
});

describe("enemy turn AI and save/load serialization", () => {
  it("moves guards closer toward the doorway and returns turn to player on Round 2", () => {
    const start = createGameSession(foundry, factionCatalog);
    const guardBefore = start.combat.units.find((u) => u.id === "guard_1")!;

    const afterTurn = runEnemyTurn(start);
    expect(afterTurn.ok).toBe(true);
    if (!afterTurn.ok) return;

    const guardAfter = afterTurn.session.combat.units.find(
      (u) => u.id === "guard_1"
    )!;
    expect(guardAfter.position.x).toBeLessThan(guardBefore.position.x);
    expect(afterTurn.session.combat.activeSide).toBe("player");
    expect(afterTurn.session.combat.round).toBe(2);
  });

  it("serializes and restores GameSessionState cleanly and rejects corrupt saves", () => {
    const start = createGameSession(foundry, factionCatalog);
    const shaped = shapeConstructInSession(start, constructCatalog, "clay_hound");
    expect(shaped.ok).toBe(true);
    if (!shaped.ok) return;

    const json = serializeSession(shaped.session);
    const loaded = deserializeSession(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.session).toEqual(shaped.session);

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

    const moved = moveUnitInSession(start, "player", { x: 3, y: 5 });
    expect(moved.ok).toBe(true);
    expect(start).toEqual(snapshot);
  });
});
