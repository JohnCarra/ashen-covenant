import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import { rawZones } from "../src/data/zoneData";
import {
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createZoneCatalog,
  getFriendlyUnitsWithRemainingAp,
  shapeConstructInSession,
  type GameSessionState,
} from "../src/core";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const zoneCatalog = createZoneCatalog(rawZones);

function createBaseSession(): GameSessionState {
  return createGameSession(zoneCatalog.foundry_cellar, factionCatalog, {
    seed: 42,
  });
}

function createSessionWithConstruct(): {
  session: GameSessionState;
  constructId: string;
} {
  const base = createBaseSession();
  const shaped = shapeConstructInSession(base, constructCatalog, "clay_hound");
  if (!shaped.ok) {
    throw new Error(`Expected construct shaping to succeed: ${shaped.error.message}`);
  }
  return { session: shaped.session, constructId: shaped.unitId };
}

describe("getFriendlyUnitsWithRemainingAp", () => {
  it("returns the living player when the player has AP remaining", () => {
    const session = createBaseSession();
    const remaining = getFriendlyUnitsWithRemainingAp(session);

    expect(remaining).toHaveLength(1);
    expect(remaining[0].isPlayer).toBe(true);
    expect(remaining[0].currentAp).toBeGreaterThan(0);
  });

  it("returns both player and living bound construct ordered with player first", () => {
    const { session, constructId } = createSessionWithConstruct();
    const remaining = getFriendlyUnitsWithRemainingAp(session);

    expect(remaining.map((u) => u.id)).toEqual(["player", constructId]);
    expect(remaining.every((u) => u.faction === "player" && u.currentAp > 0)).toBe(true);
  });

  it("excludes enemies even when they have positive AP", () => {
    const session = createBaseSession();
    const hasEnemyWithAp = session.combat.units.some(
      (u) => u.faction === "enemy" && u.hp > 0 && u.currentAp > 0
    );
    expect(hasEnemyWithAp).toBe(true);

    const remaining = getFriendlyUnitsWithRemainingAp(session);
    expect(remaining.every((u) => u.faction === "player")).toBe(true);
  });

  it("returns only the construct when player AP is 0 and construct still has AP", () => {
    const { session, constructId } = createSessionWithConstruct();
    const modified: GameSessionState = {
      ...session,
      combat: {
        ...session.combat,
        units: session.combat.units.map((u) =>
          u.id === "player" ? { ...u, currentAp: 0 } : u
        ),
      },
    };

    const remaining = getFriendlyUnitsWithRemainingAp(modified);
    expect(remaining.map((u) => u.id)).toEqual([constructId]);
  });

  it("excludes dead constructs even if they still have positive AP", () => {
    const { session, constructId } = createSessionWithConstruct();
    const modified: GameSessionState = {
      ...session,
      combat: {
        ...session.combat,
        units: session.combat.units.map((u) =>
          u.id === constructId ? { ...u, hp: 0, currentAp: 6 } : u
        ),
      },
    };

    const remaining = getFriendlyUnitsWithRemainingAp(modified);
    expect(remaining.map((u) => u.id)).toEqual(["player"]);
  });

  it("returns an empty array when all living friendly units have 0 or negative AP", () => {
    const { session } = createSessionWithConstruct();
    const modified: GameSessionState = {
      ...session,
      combat: {
        ...session.combat,
        units: session.combat.units.map((u) =>
          u.faction === "player"
            ? { ...u, currentAp: u.isPlayer ? 0 : -1 }
            : u
        ),
      },
    };

    expect(getFriendlyUnitsWithRemainingAp(modified)).toEqual([]);
  });

  it("excludes a dead player unit and returns living constructs with AP", () => {
    const { session, constructId } = createSessionWithConstruct();
    const modified: GameSessionState = {
      ...session,
      combat: {
        ...session.combat,
        units: session.combat.units.map((u) =>
          u.isPlayer ? { ...u, hp: 0 } : u
        ),
      },
    };

    const remaining = getFriendlyUnitsWithRemainingAp(modified);
    expect(remaining.map((u) => u.id)).toEqual([constructId]);
  });

  it("does not mutate the session units array order", () => {
    const { session, constructId } = createSessionWithConstruct();
    const reversed: GameSessionState = {
      ...session,
      combat: {
        ...session.combat,
        units: [...session.combat.units].reverse(),
      },
    };
    const originalOrder = reversed.combat.units.map((u) => u.id);

    const remaining = getFriendlyUnitsWithRemainingAp(reversed);
    expect(remaining.map((u) => u.id)).toEqual(["player", constructId]);
    expect(reversed.combat.units.map((u) => u.id)).toEqual(originalOrder);
  });
});
