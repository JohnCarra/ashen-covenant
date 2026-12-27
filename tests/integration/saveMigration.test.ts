import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rawEpilogue from "../../data/epilogue.json";
import rawFactions from "../../data/factions.json";
import rawItems from "../../data/items.json";
import rawQuests from "../../data/quests.json";
import rawRelics from "../../data/relics.json";
import rawWorldMap from "../../data/worldMap.json";
import { rawZones } from "../../src/data/zoneData";
import {
  absorbAshRelicInSession,
  assembleModularEpilogue,
  createEpilogueCatalog,
  createFactionCatalog,
  createItemCatalog,
  createQuestCatalog,
  createRelicCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  deserializeSession,
  getAshCorruptionTier,
  serializeSession,
  shouldShowFullZoneTransition,
  travelToZone,
  travelViaExit,
  type GameSessionState,
} from "../../src/core";

/**
 * Frozen legacy-save compatibility suite (0.29.1).
 *
 * The JSON files in tests/fixtures/saves/ are FROZEN snapshots of save shapes written by earlier
 * releases. Never regenerate or "upgrade" them — add a new fixture instead when the save shape
 * changes. Each one must load losslessly, crash-free, and with clean defaults for every field
 * introduced after it was written.
 */

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.resolve(TEST_DIR, "../fixtures/saves");

const factionCatalog = createFactionCatalog(rawFactions);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);
const relicCatalog = createRelicCatalog(rawRelics, zoneCatalog);
const epilogueCatalog = createEpilogueCatalog(rawEpilogue);
const travelOptions = { questCatalog, itemCatalog, factionCatalog };

const MAJOR_FACTIONS = ["iron_covenant", "ashbound", "free_artificers"] as const;

type RawSave = Record<string, unknown> & {
  zoneId: string;
  gold: number;
  xp: number;
  level: number;
  inventory: unknown[];
  completedQuestIds: string[];
  log: string[];
  equippedSkillIds: string[];
  props: unknown[];
  exits: unknown[];
  npcs: unknown[];
  factions: {
    standings: Record<string, { reputation: number; hostile: boolean }>;
    corruption: number;
    flags: Record<string, boolean>;
    orderAxis?: number;
    allegiance?: string | null;
  };
  combat: { units: Array<{ id: string; hp: number; position: { x: number; y: number }; isPlayer?: boolean }> };
  zoneStatesById?: Record<string, unknown>;
};

interface FixtureSpec {
  readonly file: string;
  readonly era: string;
  /** Fields that were introduced AFTER this save was written and must be absent from the fixture. */
  readonly absentFields: readonly string[];
}

const FIXTURES: readonly FixtureSpec[] = [
  {
    file: "pre-faction-v0.17.json",
    era: "pre-faction (regional houses only, no major factions, Order axis, or allegiance)",
    absentFields: [
      "seenPrologue",
      "visitedZones",
      "consumedRelics",
      "sealedRelics",
      "activeRelicId",
      "trainedSkillRanks",
      "hostileTowns",
      "day",
      "npcRoutineStatesByNpcId",
      "townTick",
      "endingTriggered",
      "zoneStatesById",
    ],
  },
  {
    file: "pre-prologue-v0.27.json",
    era: "pre-prologue (major factions present, no prologue or visited-zone tracking)",
    absentFields: ["seenPrologue", "visitedZones", "consumedRelics", "sealedRelics", "activeRelicId"],
  },
  {
    file: "pre-relic-v0.28.json",
    era: "pre-relic (sworn allegiance and prologue tracking, no Unstable Ash Relic state)",
    absentFields: ["consumedRelics", "sealedRelics", "activeRelicId"],
  },
];

function readFixtureText(file: string): string {
  const buffer = fs.readFileSync(path.join(FIXTURE_DIR, file));
  expect(
    buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf,
    `${file} must be UTF-8 without BOM`
  ).toBe(false);
  return buffer.toString("utf8");
}

function loadFixture(file: string): { raw: RawSave; session: GameSessionState } {
  const text = readFixtureText(file);
  const raw = JSON.parse(text) as RawSave;
  const result = deserializeSession(text);
  if (!result.ok) {
    throw new Error(`${file} failed to load: ${result.error.message}`);
  }
  return { raw, session: result.session };
}

function assertLosslessCoreFields(raw: RawSave, session: GameSessionState): void {
  expect(session.zoneId).toBe(raw.zoneId);
  expect(session.gold).toBe(raw.gold);
  expect(session.xp).toBe(raw.xp);
  expect(session.level).toBe(raw.level);
  expect(session.inventory).toEqual(raw.inventory);
  expect(session.completedQuestIds).toEqual(raw.completedQuestIds);
  expect(session.equippedSkillIds).toEqual(raw.equippedSkillIds);
  expect(session.log).toEqual(raw.log);
  expect(session.props).toEqual(raw.props);
  expect(session.exits).toEqual(raw.exits);
  expect(session.npcs).toEqual(raw.npcs);
  expect(session.factions.corruption).toBe(raw.factions.corruption);
  expect(session.factions.flags).toEqual(raw.factions.flags);
  for (const [factionId, standing] of Object.entries(raw.factions.standings)) {
    expect(session.factions.standings[factionId]?.reputation, `standing ${factionId}`).toBe(
      standing.reputation
    );
    expect(session.factions.standings[factionId]?.hostile, `hostile ${factionId}`).toBe(standing.hostile);
  }
  for (const rawUnit of raw.combat.units) {
    const unit = session.combat.units.find((u) => u.id === rawUnit.id);
    expect(unit, `unit ${rawUnit.id} must survive migration`).toBeDefined();
    expect(unit?.hp).toBe(rawUnit.hp);
    expect(unit?.position).toEqual(rawUnit.position);
  }
}

function assertCleanModernDefaults(session: GameSessionState): void {
  for (const factionId of MAJOR_FACTIONS) {
    expect(session.factions.standings[factionId], `major faction ${factionId}`).toBeDefined();
  }
  expect(Array.isArray(session.consumedRelics)).toBe(true);
  expect(Array.isArray(session.sealedRelics)).toBe(true);
  expect(session.visitedZones).toContain(session.zoneId);
  expect(typeof session.seenPrologue).toBe("boolean");
  expect(typeof session.skills.mechanics).toBe("number");
  expect(typeof session.skills.leadership).toBe("number");
  expect(Number.isFinite(session.factions.orderAxis)).toBe(true);
  expect(session.combat.units.some((u) => u.isPlayer)).toBe(true);
  expect(session.fog.length).toBe(session.combat.grid.height);
  expect(session.surfaces.length).toBe(session.combat.grid.height);
}

describe("tests/fixtures/saves/ inventory", () => {
  it("covers every frozen fixture on disk and keeps each one in its historical shape", () => {
    const onDisk = fs
      .readdirSync(FIXTURE_DIR)
      .filter((name) => name.endsWith(".json"))
      .sort();
    expect(onDisk).toEqual(FIXTURES.map((f) => f.file).sort());

    for (const spec of FIXTURES) {
      const raw = JSON.parse(readFixtureText(spec.file)) as Record<string, unknown>;
      for (const field of spec.absentFields) {
        expect(Object.hasOwn(raw, field), `${spec.file} must stay frozen without "${field}"`).toBe(false);
      }
    }
  });
});

describe.each(FIXTURES.map((spec) => [spec.file, spec] as const))("legacy save %s", (_file, spec) => {
  it(`loads the ${spec.era} shape losslessly with clean modern defaults`, () => {
    const { raw, session } = loadFixture(spec.file);
    assertLosslessCoreFields(raw, session);
    assertCleanModernDefaults(session);
  });

  it("re-serializes idempotently (load → save → load is a fixed point)", () => {
    const { session } = loadFixture(spec.file);
    const once = serializeSession(session);
    const reloaded = deserializeSession(once);
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;
    expect(reloaded.session).toEqual(session);
    expect(serializeSession(reloaded.session)).toBe(once);
  });

  it("assembles a Modular Epilogue without crashing", () => {
    const { session } = loadFixture(spec.file);
    const epilogue = assembleModularEpilogue(session, epilogueCatalog);
    expect(epilogue.slides.length).toBeGreaterThanOrEqual(4);
    expect(epilogue.corruptionTier).toBe(getAshCorruptionTier(session.factions.corruption));
  });

  it("rejects truncated or tampered copies cleanly instead of throwing", () => {
    const text = readFixtureText(spec.file);
    const truncated = deserializeSession(text.slice(0, Math.floor(text.length / 2)));
    expect(truncated.ok).toBe(false);
    if (!truncated.ok) expect(truncated.error.code).toBe("INVALID_SAVE");

    const tampered = JSON.parse(text) as RawSave;
    tampered.factions.corruption = 999;
    const rejected = deserializeSession(JSON.stringify(tampered));
    expect(rejected.ok).toBe(false);

    const noPlayer = JSON.parse(text) as RawSave;
    noPlayer.combat.units = noPlayer.combat.units.filter((u) => u.isPlayer !== true);
    expect(deserializeSession(JSON.stringify(noPlayer)).ok).toBe(false);
  });
});

describe("era-specific migration defaults", () => {
  it("pre-faction: seeds the 3 major factions at Neutral, Order 0, unaligned, and skips the prologue", () => {
    const { session } = loadFixture("pre-faction-v0.17.json");
    for (const factionId of MAJOR_FACTIONS) {
      expect(session.factions.standings[factionId]).toEqual({
        reputation: 0,
        hostile: false,
        hostileLocked: false,
      });
    }
    expect(session.factions.orderAxis).toBe(0);
    expect(session.factions.allegiance).toBeNull();
    expect(session.seenPrologue).toBe(true);
    expect(session.visitedZones).toEqual(["foundry_cellar"]);
    expect(session.day).toBe(1);
    expect(session.hostileTowns).toEqual([]);
    expect(session.trainedSkillRanks).toEqual({});
    expect(session.endingTriggered).toBe(false);
    expect(session.consumedRelics).toEqual([]);
    expect(session.sealedRelics).toEqual([]);
    expect(session.activeRelicId).toBeNull();
  });

  it("pre-faction: continues play — the cellar relic and both cellar exits work after migration", () => {
    const { session } = loadFixture("pre-faction-v0.17.json");
    const nearRelic: GameSessionState = {
      ...session,
      combat: {
        ...session.combat,
        units: session.combat.units.map((u) => (u.isPlayer ? { ...u, position: { x: 25, y: 5 } } : u)),
      },
    };
    const absorbed = absorbAshRelicInSession(nearRelic, "relic_cellar_crucible", relicCatalog);
    expect(absorbed.ok).toBe(true);
    if (!absorbed.ok) return;
    expect(absorbed.session.factions.corruption).toBe(session.factions.corruption + 20);

    const upstairs = travelViaExit(session, "cellar_to_quarters", worldMap, zoneCatalog, travelOptions);
    expect(upstairs.ok).toBe(true);
    if (upstairs.ok) expect(upstairs.session.zoneId).toBe("foundry_quarters");
  });

  it("pre-prologue: derives visited zones from snapshots and only shows full transitions for new zones", () => {
    const { raw, session } = loadFixture("pre-prologue-v0.27.json");
    expect(session.seenPrologue).toBe(true);
    for (const snapZoneId of Object.keys(raw.zoneStatesById ?? {})) {
      expect(session.visitedZones).toContain(snapZoneId);
    }
    expect(session.visitedZones).toContain("foundry_courtyard");
    expect(shouldShowFullZoneTransition(session, "foundry_courtyard")).toBe(false);
    expect(shouldShowFullZoneTransition(session, "foundry_cellar")).toBe(false);
    expect(shouldShowFullZoneTransition(session, "wardens_gate")).toBe(true);
    expect(session.factions.orderAxis).toBe(raw.factions.orderAxis);

    const back = travelToZone(session, "foundry_cellar", worldMap, zoneCatalog, travelOptions);
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.session.zoneId).toBe("foundry_cellar");
  });

  it("pre-relic: preserves sworn allegiance and Corruption, defaults relic state, and yields a 4-slide epilogue", () => {
    const { raw, session } = loadFixture("pre-relic-v0.28.json");
    expect(session.factions.allegiance).toBe("iron_covenant");
    expect(session.factions.allegiance).toBe(raw.factions.allegiance);
    expect(session.factions.corruption).toBe(30);
    expect(session.visitedZones).toEqual(raw.visitedZones);
    expect(session.consumedRelics).toEqual([]);
    expect(session.sealedRelics).toEqual([]);
    expect(session.activeRelicId).toBeNull();

    const epilogue = assembleModularEpilogue(session, epilogueCatalog);
    expect(epilogue.allegianceKey).toBe("iron_covenant");
    expect(epilogue.corruptionTier).toBe("ashen");
    expect(epilogue.relicLegacy).toBe("untouched");
    expect(epilogue.slides).toHaveLength(4);

    const northGate = travelViaExit(session, "ashfall_north_gate", worldMap, zoneCatalog, travelOptions);
    expect(northGate.ok).toBe(true);
    if (northGate.ok) expect(northGate.session.zoneId).toBe("ashen_causeway");
  });

  it("deterministically snaps out-of-bounds or wall-blocked legacy unit coordinates to nearest walkable tiles on load", () => {
    const rawText = readFixtureText("pre-relic-v0.28.json");
    const mutated = JSON.parse(rawText) as RawSave & {
      combat: {
        grid: { width: number; height: number; tiles: string[][] };
        units: Array<{ id: string; hp: number; position: { x: number; y: number }; isPlayer?: boolean }>;
      };
    };

    // Place player on a solid wall tile (0, 0) and verify BFS snapping moves them onto a valid walkable tile
    mutated.combat.units = mutated.combat.units.map((u) =>
      u.isPlayer ? { ...u, position: { x: 0, y: 0 } } : u
    );
    const wallLoaded = deserializeSession(JSON.stringify(mutated));
    expect(wallLoaded.ok).toBe(true);
    if (!wallLoaded.ok) return;
    const snappedFromWall = wallLoaded.session.combat.units.find((u) => u.isPlayer)!;
    expect(
      wallLoaded.session.combat.grid.tiles[snappedFromWall.position.y][snappedFromWall.position.x]
    ).toBe("floor");

    // Place player out of grid bounds (99, 99) and verify deterministic BFS snap back inside bounds
    mutated.combat.units = mutated.combat.units.map((u) =>
      u.isPlayer ? { ...u, position: { x: 99, y: 99 } } : u
    );
    const oobLoaded = deserializeSession(JSON.stringify(mutated));
    expect(oobLoaded.ok).toBe(true);
    if (!oobLoaded.ok) return;
    const snappedFromOob = oobLoaded.session.combat.units.find((u) => u.isPlayer)!;
    expect(snappedFromOob.position.x).toBeGreaterThanOrEqual(0);
    expect(snappedFromOob.position.x).toBeLessThan(oobLoaded.session.combat.grid.width);
    expect(snappedFromOob.position.y).toBeGreaterThanOrEqual(0);
    expect(snappedFromOob.position.y).toBeLessThan(oobLoaded.session.combat.grid.height);
    expect(
      oobLoaded.session.combat.grid.tiles[snappedFromOob.position.y][snappedFromOob.position.x]
    ).toBe("floor");
  });
});
