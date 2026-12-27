import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawEpilogue from "../data/epilogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawQuests from "../data/quests.json";
import rawRelics from "../data/relics.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "../src/data/zoneData";
import {
  MAX_ACTIVE_NPC_BARKS,
  MAX_NPC_BARK_COOLDOWN_MS,
  MIN_NPC_BARK_COOLDOWN_MS,
  NPC_BARK_GLOBAL_GAP_MS,
  NPC_BARK_HEAR_RADIUS,
  absorbAshRelicInSession,
  advanceTownNpcs,
  assembleModularEpilogue,
  chooseDialogueOptionInSession,
  closeAshRelicInSession,
  createDialogueCatalog,
  createEmptyBarkThrottleState,
  createEpilogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createQuestCatalog,
  createRelicCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  describeRelicTooltip,
  deserializeSession,
  evaluateDialogueChoices,
  filterThrottledNpcBarks,
  findExplorationPath,
  formatAshCorruptionTier,
  getAshCorruptionTier,
  getExitAt,
  getNpcBarkCooldownMs,
  getPlayerLeadership,
  getPlayerMechanics,
  getRelicAt,
  getRelicResolution,
  getRelicsInZone,
  getSessionDialogueSkills,
  isRelicConsumed,
  isRelicSealed,
  openAshRelicInSession,
  resolveDialogueNodeText,
  sealAshRelicInSession,
  serializeSession,
  startDialogueInSession,
  stepUnitInExploration,
  travelViaExit,
  type GameSessionState,
  type NpcBarkEvent,
  type ZoneDefinition,
} from "../src/core";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(TEST_DIR, "../public/assets");

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const itemCatalog = createItemCatalog(rawItems);
const questCatalog = createQuestCatalog(rawQuests);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMap = createWorldMapCatalog(rawWorldMap, zoneCatalog);
const relicCatalog = createRelicCatalog(rawRelics, zoneCatalog);
const epilogueCatalog = createEpilogueCatalog(rawEpilogue);

function movePlayerTo(
  session: GameSessionState,
  x: number,
  y: number
): GameSessionState {
  return {
    ...session,
    combat: {
      ...session.combat,
      units: session.combat.units.map((u) =>
        u.isPlayer ? { ...u, position: { x, y } } : u
      ),
    },
  };
}

function withCorruption(
  session: GameSessionState,
  corruption: number
): GameSessionState {
  return {
    ...session,
    factions: {
      ...session.factions,
      corruption,
    },
  };
}

function floodFillReachable(zone: ZoneDefinition): Set<string> {
  const walls = new Set(zone.walls.map((w) => `${w.x},${w.y}`));
  const doorByPos = new Map(zone.doors.map((d) => [`${d.x},${d.y}`, d]));
  const openDoors = new Set(zone.doors.filter((d) => d.isOpen).map((d) => d.id));
  const dirs = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];

  let reached = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    reached = new Set([`${zone.playerStart.x},${zone.playerStart.y}`]);
    const queue = [zone.playerStart];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const d of dirs) {
        const nx = cur.x + d.x;
        const ny = cur.y + d.y;
        const k = `${nx},${ny}`;
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= zone.width ||
          ny >= zone.height ||
          walls.has(k) ||
          reached.has(k)
        ) {
          continue;
        }
        const door = doorByPos.get(k);
        if (door && !openDoors.has(door.id)) continue;
        reached.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    const touches = (pos: { x: number; y: number }) =>
      reached.has(`${pos.x},${pos.y}`) ||
      dirs.some((d) => reached.has(`${pos.x + d.x},${pos.y + d.y}`));

    for (const lever of zone.levers) {
      if (!openDoors.has(lever.targetDoorId) && touches(lever)) {
        openDoors.add(lever.targetDoorId);
        progress = true;
      }
    }
    for (const door of zone.doors) {
      if (openDoors.has(door.id)) continue;
      if (door.locked && door.linkedLeverId && door.lockDifficulty <= 0) continue;
      if (touches(door)) {
        openDoors.add(door.id);
        progress = true;
      }
    }
  }
  return reached;
}

describe("Phase 1: foundry_cellar Clickable Exit Gate", () => {
  it("restores a visible, reachable, clickable Exit Gate at (29, 15) leading to foundry_courtyard", () => {
    const cellar = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    expect(cellar.exitTile).toEqual({ x: 29, y: 15 });

    const exitGate = getExitAt(cellar, { x: 29, y: 15 });
    expect(exitGate).toBeDefined();
    expect(exitGate?.id).toBe("cellar_exit_gate");
    expect(exitGate?.name).toMatch(/Exit Gate/i);
    expect(exitGate?.targetZoneId).toBe("foundry_courtyard");

    // Quarters stairs exit remains intact alongside the Exit Gate
    expect(getExitAt(cellar, { x: 1, y: 18 })?.id).toBe("cellar_to_quarters");

    // Pathfinding from playerStart to the Exit Gate succeeds once enemies are cleared
    const clearedCellar: GameSessionState = {
      ...cellar,
      combat: {
        ...cellar.combat,
        units: cellar.combat.units.map((u) =>
          u.faction === "enemy" ? { ...u, hp: 0 } : u
        ),
      },
    };
    const pathToGate = findExplorationPath(clearedCellar, "player", {
      x: 29,
      y: 15,
    });
    expect(pathToGate).not.toBeNull();
    expect(pathToGate!.length).toBeGreaterThan(0);
    expect(pathToGate![pathToGate!.length - 1]).toEqual({ x: 29, y: 15 });

    // Triggering the Exit Gate transitions cleanly into foundry_courtyard
    const exited = travelViaExit(
      clearedCellar,
      "cellar_exit_gate",
      worldMap,
      zoneCatalog,
      { questCatalog, itemCatalog, factionCatalog }
    );
    expect(exited.ok).toBe(true);
    if (!exited.ok) return;
    expect(exited.session.zoneId).toBe("foundry_courtyard");
  });
});

describe("Phase 1: Camp/Town NPC Bark Throttling, Proximity Gate & Perf", () => {
  it("enforces deterministic 18-30s per-NPC bark cooldowns, global active cap <= 2, and proximity gating", () => {
    for (const npcId of [
      "camp_merchant_cora",
      "camp_smith_hal",
      "camp_guard_dorn",
      "outpost_trainer_torin",
      "outpost_smith_brann",
    ]) {
      const cd = getNpcBarkCooldownMs(npcId, 0);
      expect(cd).toBeGreaterThanOrEqual(MIN_NPC_BARK_COOLDOWN_MS);
      expect(cd).toBeLessThanOrEqual(MAX_NPC_BARK_COOLDOWN_MS);
    }

    const playerPos = { x: 6, y: 6 };
    const nearEvents: NpcBarkEvent[] = [
      { npcId: "npc_a", npcName: "A", text: "Line A", x: 7, y: 6 },
      { npcId: "npc_b", npcName: "B", text: "Line B", x: 6, y: 8 },
      { npcId: "npc_c", npcName: "C", text: "Line C", x: 5, y: 6 },
    ];
    const farEvent: NpcBarkEvent = {
      npcId: "npc_far",
      npcName: "Far",
      text: "Too far to hear.",
      x: 6 + NPC_BARK_HEAR_RADIUS + 2,
      y: 6,
    };

    // Out-of-range NPC bark is suppressed by proximity gating
    let state = createEmptyBarkThrottleState();
    const farRes = filterThrottledNpcBarks([farEvent], state, {
      nowMs: 10_000,
      playerPosition: playerPos,
      activeBarks: [],
    });
    expect(farRes.accepted).toHaveLength(0);

    // First nearby bark passes, second simultaneous bark is held by global gap
    const t0 = 10_000;
    const r1 = filterThrottledNpcBarks(nearEvents, state, {
      nowMs: t0,
      playerPosition: playerPos,
      activeBarks: [],
    });
    expect(r1.accepted).toHaveLength(1);
    expect(r1.accepted[0].npcId).toBe("npc_a");
    state = r1.state;

    const active = [
      { npcId: "npc_a", startedAt: t0, durationMs: 30_000 },
    ];

    // After global gap passes, a second distinct NPC can speak -> hits MAX_ACTIVE_NPC_BARKS (2)
    const t1 = t0 + NPC_BARK_GLOBAL_GAP_MS + 100;
    const r2 = filterThrottledNpcBarks([nearEvents[1]], state, {
      nowMs: t1,
      playerPosition: playerPos,
      activeBarks: active,
    });
    expect(r2.accepted).toHaveLength(1);
    expect(r2.accepted[0].npcId).toBe("npc_b");
    state = r2.state;
    active.push({ npcId: "npc_b", startedAt: t1, durationMs: 30_000 });

    // A 3rd NPC cannot speak while 2 bubbles are still active (global cap = 2)
    const t2 = t1 + NPC_BARK_GLOBAL_GAP_MS + 100;
    const r3 = filterThrottledNpcBarks([nearEvents[2]], state, {
      nowMs: t2,
      playerPosition: playerPos,
      activeBarks: active,
      maxActiveBarks: MAX_ACTIVE_NPC_BARKS,
    });
    expect(r3.accepted).toHaveLength(0);

    // Even after bubbles expire, npc_a is blocked until its 18-30s cooldown elapses
    const tooSoon = filterThrottledNpcBarks([nearEvents[0]], state, {
      nowMs: t0 + MIN_NPC_BARK_COOLDOWN_MS - 1_000,
      playerPosition: playerPos,
      activeBarks: [],
    });
    expect(tooSoon.accepted).toHaveLength(0);

    const afterCooldown = filterThrottledNpcBarks([nearEvents[0]], state, {
      nowMs: t0 + MAX_NPC_BARK_COOLDOWN_MS + 500,
      playerPosition: playerPos,
      activeBarks: [],
    });
    expect(afterCooldown.accepted).toHaveLength(1);
    expect(afterCooldown.accepted[0].npcId).toBe("npc_a");
  });

  it("keeps camp and outpost ambient barks out of the Chronicle log and supports throttled exploration steps", () => {
    for (const zoneId of ["ash_gate_camp", "ashfall_outpost"] as const) {
      let s = createGameSession(zoneCatalog[zoneId], factionCatalog);
      const startLogLen = s.log.length;
      for (let i = 0; i < 16; i++) {
        const res = advanceTownNpcs(s);
        expect(res.barks.length).toBeLessThanOrEqual(1);
        s = res.session;
      }
      expect(s.log.length).toBe(startLogLen);
    }

    // Passing advanceTown: false during continuous walking skips unnecessary NPC pathfinding ticks
    const outpost = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const outpostStart = zoneCatalog.ashfall_outpost.playerStart;
    const stepNoTown = stepUnitInExploration(
      outpost,
      "player",
      { x: outpostStart.x, y: outpostStart.y - 1 },
      { advanceTown: false }
    );
    expect(stepNoTown.ok).toBe(true);
    if (!stepNoTown.ok) return;
    expect(stepNoTown.session.townTick).toBe(0);
    expect(stepNoTown.movedNpcIds).toEqual([]);
    expect(stepNoTown.npcBarks).toEqual([]);
  });
});

describe("Phase 2: Unstable Ash Relics, Corruption Tiers & Legacy Save Safety", () => {
  it("validates all 6 Unstable Ash Relics across zones as walkable and reachable", () => {
    expect(relicCatalog.list.length).toBe(6);

    for (const relic of relicCatalog.list) {
      const zone = zoneCatalog[relic.zoneId];
      expect(zone, `relic ${relic.id} zone missing`).toBeDefined();
      const reached = floodFillReachable(zone);
      expect(
        reached.has(`${relic.position.x},${relic.position.y}`),
        `relic ${relic.id} at (${relic.position.x},${relic.position.y}) in ${relic.zoneId} must be reachable`
      ).toBe(true);
      expect(["vial_pedestal", "brazier"]).toContain(relic.propSprite);
      expect(relic.corruptionGain).toBeGreaterThanOrEqual(15);
      expect(relic.corruptionGain).toBeLessThanOrEqual(25);
      expect(describeRelicTooltip(relic, "unclaimed")).not.toMatch(/\b\d+d\d+\b/i);
    }

    expect(getRelicsInZone(relicCatalog, "foundry_cellar")).toHaveLength(1);
    expect(
      getRelicAt(relicCatalog, "foundry_cellar", { x: 25, y: 4 })?.id
    ).toBe("relic_cellar_crucible");

    // Schema/catalog error checks
    expect(() =>
      createRelicCatalog([rawRelics[0], rawRelics[0]], zoneCatalog)
    ).toThrow(/Duplicate Ash Relic id/);
    expect(() =>
      createRelicCatalog(
        [{ ...rawRelics[0], id: "bad_zone", zoneId: "ghost_zone" }],
        zoneCatalog
      )
    ).toThrow(/unknown zone/);
    expect(() =>
      createRelicCatalog(
        [{ ...rawRelics[0], id: "on_wall", position: { x: 0, y: 0 } }],
        zoneCatalog
      )
    ).toThrow(/placed on a wall/);
  });

  it("classifies all 4 Corruption Tiers accurately across boundary thresholds", () => {
    expect(getAshCorruptionTier(-5)).toBe("unblemished");
    expect(getAshCorruptionTier(0)).toBe("unblemished");
    expect(getAshCorruptionTier(14)).toBe("unblemished");
    expect(getAshCorruptionTier(15)).toBe("ashen");
    expect(getAshCorruptionTier(39)).toBe("ashen");
    expect(getAshCorruptionTier(40)).toBe("frayed");
    expect(getAshCorruptionTier(69)).toBe("frayed");
    expect(getAshCorruptionTier(70)).toBe("consumed");
    expect(getAshCorruptionTier(100)).toBe("consumed");
    expect(getAshCorruptionTier(150)).toBe("consumed");
    expect(formatAshCorruptionTier("frayed")).toBe("Frayed");
  });

  it("applies permanent rewards & corruption on Absorb, restraint rewards with 0 corruption on Seal, and blocks repeats", () => {
    // 1. Absorb Cracked Kiln Censer in foundry_cellar (+15 Max Soul-Breath, +20 Corruption)
    const cellar = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    const farOpen = openAshRelicInSession(
      cellar,
      "relic_cellar_crucible",
      relicCatalog
    );
    expect(farOpen.ok).toBe(false);
    if (!farOpen.ok) expect(farOpen.error.code).toBe("OUT_OF_RANGE");

    const nearRelic = movePlayerTo(cellar, 25, 5);
    const opened = openAshRelicInSession(
      nearRelic,
      "relic_cellar_crucible",
      relicCatalog
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.session.activeRelicId).toBe("relic_cellar_crucible");

    const closed = closeAshRelicInSession(opened.session);
    expect(closed.activeRelicId).toBeNull();

    const breathBefore = nearRelic.combat.bindingState.maxSoulBreath;
    const absorbed = absorbAshRelicInSession(
      opened.session,
      "relic_cellar_crucible",
      relicCatalog,
      { factionCatalog, questCatalog, itemCatalog, zoneCatalog }
    );
    expect(absorbed.ok).toBe(true);
    if (!absorbed.ok) return;
    expect(absorbed.corruptionBefore).toBe(0);
    expect(absorbed.corruptionAfter).toBe(20);
    expect(absorbed.tierBefore).toBe("unblemished");
    expect(absorbed.tierAfter).toBe("ashen");
    expect(absorbed.session.combat.bindingState.maxSoulBreath).toBe(
      breathBefore + 15
    );
    expect(isRelicConsumed(absorbed.session, "relic_cellar_crucible")).toBe(true);
    expect(getRelicResolution(absorbed.session, "relic_cellar_crucible")).toBe(
      "absorbed"
    );
    expect(absorbed.session.activeRelicId).toBeNull();

    // Re-absorbing or sealing an already absorbed relic fails cleanly
    const repeatAbsorb = absorbAshRelicInSession(
      absorbed.session,
      "relic_cellar_crucible",
      relicCatalog
    );
    expect(repeatAbsorb.ok).toBe(false);
    if (!repeatAbsorb.ok) expect(repeatAbsorb.error.code).toBe("RELIC_ALREADY_RESOLVED");

    // 2. Absorb Smoldering Oath-Brazier in foundry_courtyard (+1 Power / +2 Attack Damage)
    const yard = movePlayerTo(
      createGameSession(zoneCatalog.foundry_courtyard, factionCatalog),
      16,
      5
    );
    const playerBefore = yard.combat.units.find((u) => u.isPlayer)!;
    const yardAbsorb = absorbAshRelicInSession(
      yard,
      "relic_courtyard_brazier",
      relicCatalog
    );
    expect(yardAbsorb.ok).toBe(true);
    if (!yardAbsorb.ok) return;
    expect(yardAbsorb.session.attributes.power).toBe(yard.attributes.power + 1);
    expect(
      yardAbsorb.session.combat.units.find((u) => u.isPlayer)!.bonusDamage
    ).toBe((playerBefore.bonusDamage ?? 0) + 2);

    // 3. Absorb Drowned Marrow Conduit (+1 Leadership, +2 Spell Damage) & Wayfarer's Pyre (+1 Mechanics)
    const cistern = movePlayerTo(
      createGameSession(zoneCatalog.sunken_cistern, factionCatalog),
      19,
      11
    );
    const leadBefore = getPlayerLeadership(cistern);
    const cisternAbsorb = absorbAshRelicInSession(
      cistern,
      "relic_cistern_conduit",
      relicCatalog
    );
    expect(cisternAbsorb.ok).toBe(true);
    if (!cisternAbsorb.ok) return;
    expect(getPlayerLeadership(cisternAbsorb.session)).toBe(leadBefore + 1);
    expect(
      cisternAbsorb.session.combat.units.find((u) => u.isPlayer)!.bonusSpellDamage
    ).toBe(2);

    const causeway = movePlayerTo(
      createGameSession(zoneCatalog.ashen_causeway, factionCatalog),
      4,
      14
    );
    const mechBefore = getPlayerMechanics(causeway);
    const causewayAbsorb = absorbAshRelicInSession(
      causeway,
      "relic_causeway_pyre",
      relicCatalog
    );
    expect(causewayAbsorb.ok).toBe(true);
    if (!causewayAbsorb.ok) return;
    expect(getPlayerMechanics(causewayAbsorb.session)).toBe(mechBefore + 1);

    // 4. Seal Warden's Soot-Reliquary: +5 orderAxis, +40 XP, +5 Iron Covenant, 0 Corruption
    const gate = movePlayerTo(
      createGameSession(zoneCatalog.wardens_gate, factionCatalog),
      4,
      5
    );
    const sealed = sealAshRelicInSession(
      gate,
      "relic_wardens_reliquary",
      relicCatalog,
      { factionCatalog, questCatalog, itemCatalog, zoneCatalog }
    );
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    expect(sealed.session.factions.corruption).toBe(0);
    expect(sealed.session.factions.orderAxis).toBe(5);
    expect(sealed.xpAwarded).toBe(40);
    expect(sealed.session.xp).toBe(40);
    expect(sealed.session.factions.standings.iron_covenant.reputation).toBe(5);
    expect(isRelicSealed(sealed.session, "relic_wardens_reliquary")).toBe(true);
    expect(getRelicResolution(sealed.session, "relic_wardens_reliquary")).toBe(
      "sealed"
    );

    // Wrong-zone relic rejected
    const wrongZone = absorbAshRelicInSession(
      gate,
      "relic_cellar_crucible",
      relicCatalog
    );
    expect(wrongZone.ok).toBe(false);
    if (!wrongZone.ok) expect(wrongZone.error.code).toBe("RELIC_WRONG_ZONE");
  });

  it("persists consumedRelics & sealedRelics and migrates pre-0.29.0 legacy saves cleanly", () => {
    const cellar = movePlayerTo(
      createGameSession(zoneCatalog.foundry_cellar, factionCatalog),
      25,
      5
    );
    const absorbed = absorbAshRelicInSession(
      cellar,
      "relic_cellar_crucible",
      relicCatalog
    );
    expect(absorbed.ok).toBe(true);
    if (!absorbed.ok) return;

    // Round-trip 0.29.0 save
    const restored = deserializeSession(serializeSession(absorbed.session));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.session.consumedRelics).toEqual(["relic_cellar_crucible"]);
    expect(restored.session.sealedRelics).toEqual([]);
    expect(restored.session.factions.corruption).toBe(20);

    // Legacy pre-0.29.0 save missing new fields
    const legacy = JSON.parse(serializeSession(absorbed.session)) as Record<
      string,
      unknown
    >;
    delete legacy.consumedRelics;
    delete legacy.sealedRelics;
    delete legacy.activeRelicId;

    const migrated = deserializeSession(JSON.stringify(legacy));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.session.consumedRelics).toEqual([]);
    expect(migrated.session.sealedRelics).toEqual([]);
    expect(migrated.session.activeRelicId).toBeNull();
    expect(migrated.session.factions.corruption).toBe(20);
  });
});

describe("Phase 2: Dialogue Corruption Reactivity & Hijack Rules", () => {
  it("reacts to minCorruption / maxCorruption and warps calm choices via corruptionHijack at high corruption", () => {
    // 1. Veylan: low corruption -> normal greeting + calm persuade choice
    const lowCellar = createGameSession(zoneCatalog.foundry_cellar, factionCatalog);
    const veylanTree = dialogueCatalog.foundry_veylan;
    const lowEval = evaluateDialogueChoices(
      veylanTree,
      veylanTree.startNodeId,
      {
        factionState: lowCellar.factions,
        skills: getSessionDialogueSkills(lowCellar),
        rngState: lowCellar.combat.rngState,
        playerClassId: lowCellar.playerClassId,
      },
      factionCatalog
    );
    expect(lowEval.ok).toBe(true);
    if (!lowEval.ok) return;
    expect(lowEval.resolvedText).not.toContain("cracked kiln-glass");
    const calmPersuade = lowEval.choices.find(
      (c) => c.choice.id === "persuade_veylan"
    )!;
    expect(calmPersuade.hijacked).toBe(false);
    expect(calmPersuade.skillCheckPreview).not.toBeNull();

    // High corruption (45 = frayed) -> Veylan reacts AND persuade_veylan is hijacked!
    const frayedCellar = withCorruption(lowCellar, 45);
    const highEval = evaluateDialogueChoices(
      veylanTree,
      veylanTree.startNodeId,
      {
        factionState: frayedCellar.factions,
        skills: getSessionDialogueSkills(frayedCellar),
        rngState: frayedCellar.combat.rngState,
        playerClassId: frayedCellar.playerClassId,
      },
      factionCatalog
    );
    expect(highEval.ok).toBe(true);
    if (!highEval.ok) return;
    expect(highEval.resolvedText).toContain("cracked kiln-glass");
    const warpedPersuade = highEval.choices.find(
      (c) => c.choice.id === "persuade_veylan"
    )!;
    expect(warpedPersuade.hijacked).toBe(true);
    expect(warpedPersuade.hijackTag).toBe("Ash-Warped");
    expect(warpedPersuade.originalText).toContain("Press Veylan");
    expect(warpedPersuade.choice.text).toContain("Drop the lecture");

    // Selecting the hijacked choice executes the volatile branch in session
    const talked = startDialogueInSession(
      frayedCellar,
      "veylan",
      dialogueCatalog
    );
    expect(talked.ok).toBe(true);
    if (!talked.ok) return;
    const chosen = chooseDialogueOptionInSession(
      talked.session,
      "persuade_veylan",
      dialogueCatalog,
      factionCatalog,
      questCatalog,
      itemCatalog
    );
    expect(chosen.ok).toBe(true);
    if (!chosen.ok) return;
    expect(chosen.wasCorruptionHijacked).toBe(true);
    expect(chosen.session.activeDialogue?.nodeId).toBe("veylan_ash_intimidated");
    expect(chosen.session.factions.flags.veylan_key).toBe(true);
    expect(chosen.session.factions.standings.iron_covenant.reputation).toBe(-10);

    // 2. Envoy Kaelen: maxCorruption choice visible when unblemished, hidden when frayed,
    //    and report_outlands hijacked at 50+ corruption, consumed greeting at 70+
    const outpost = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);
    const kaelenTree = dialogueCatalog.ashfall_envoy_kaelen;

    const cleanKaelen = evaluateDialogueChoices(
      kaelenTree,
      kaelenTree.startNodeId,
      {
        factionState: outpost.factions,
        skills: getSessionDialogueSkills(outpost),
        rngState: outpost.combat.rngState,
      },
      factionCatalog
    );
    expect(cleanKaelen.ok).toBe(true);
    if (!cleanKaelen.ok) return;
    expect(
      cleanKaelen.choices.some(
        (c) => c.choice.id === "kaelen_unblemished_counsel"
      )
    ).toBe(true);
    expect(
      cleanKaelen.choices.find((c) => c.choice.id === "kaelen_report_outlands")
        ?.hijacked
    ).toBe(false);

    const consumedOutpost = withCorruption(outpost, 75);
    const consumedKaelen = evaluateDialogueChoices(
      kaelenTree,
      kaelenTree.startNodeId,
      {
        factionState: consumedOutpost.factions,
        skills: getSessionDialogueSkills(consumedOutpost),
        rngState: consumedOutpost.combat.rngState,
      },
      factionCatalog
    );
    expect(consumedKaelen.ok).toBe(true);
    if (!consumedKaelen.ok) return;
    expect(consumedKaelen.resolvedText).toContain("Consumed by unstable ash-cores");
    expect(
      consumedKaelen.choices.some(
        (c) => c.choice.id === "kaelen_unblemished_counsel"
      )
    ).toBe(false);
    expect(
      consumedKaelen.choices.find(
        (c) => c.choice.id === "kaelen_report_outlands"
      )?.hijacked
    ).toBe(true);

    // Brenna consumed greeting at 70+
    const brennaGreeting = dialogueCatalog.envoy_vigil_brenna.nodes.brenna_greeting;
    const brennaConsumedText = resolveDialogueNodeText(
      brennaGreeting,
      {
        factionState: consumedOutpost.factions,
        skills: {},
        rngState: 1,
      },
      factionCatalog
    );
    expect(brennaConsumedText).toContain("violet ash is weeping");
  });

  it("rejects invalid corruptionHijack target nodes or unknown factions during catalog creation", () => {
    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "bad_hijack",
            startNodeId: "n1",
            nodes: [
              {
                id: "n1",
                speaker: "Test",
                text: "Hello",
                isTerminal: false,
                choices: [
                  {
                    id: "c1",
                    text: "Calm",
                    nextNodeId: "n2",
                    corruptionHijack: {
                      minCorruption: 40,
                      text: "Volatile",
                      nextNodeId: "missing_node",
                    },
                  },
                ],
              },
              { id: "n2", speaker: "Test", text: "Done", isTerminal: true, choices: [] },
            ],
          },
        ],
        factionCatalog
      )
    ).toThrow(/missing nextNodeId/);
  });
});

describe("Phase 3: Modular Epilogue Slide Deck Engine (data/epilogue.json & src/core/epilogue.ts)", () => {
  it("validates every epilogue art assetKey exists on disk and assembles 4-5 slides across allegiance & corruption paths", () => {
    const allTemplates = [
      ...Object.values(epilogueCatalog.allegianceSlides),
      ...Object.values(epilogueCatalog.indentureSlides),
      ...Object.values(epilogueCatalog.corruptionSlides),
      ...Object.values(epilogueCatalog.marchesSlides),
      ...Object.values(epilogueCatalog.relicLegacySlides),
    ];
    for (const tpl of allTemplates) {
      const fullPath = path.join(ASSETS_DIR, tpl.assetKey);
      expect(
        fs.existsSync(fullPath),
        `epilogue asset "${tpl.assetKey}" must exist on disk`
      ).toBe(true);
    }

    const base = createGameSession(zoneCatalog.ashfall_outpost, factionCatalog);

    // Path 1: Iron Covenant + Unblemished + Sealed Relics -> 5 slides
    const loyalistClean: GameSessionState = {
      ...base,
      factions: {
        ...base.factions,
        allegiance: "iron_covenant",
        corruption: 0,
        orderAxis: 35,
      },
      sealedRelics: ["relic_cellar_crucible", "relic_wardens_reliquary"],
      consumedRelics: [],
    };
    const ep1 = assembleModularEpilogue(loyalistClean, epilogueCatalog);
    expect(ep1.allegianceKey).toBe("iron_covenant");
    expect(ep1.indentureFate).toBe("pardoned");
    expect(ep1.corruptionTier).toBe("unblemished");
    expect(ep1.marchesOutcome).toBe("order_restored");
    expect(ep1.relicLegacy).toBe("sealed_majority");
    expect(ep1.slides).toHaveLength(5);
    expect(ep1.slides.map((s) => s.category)).toEqual([
      "allegiance",
      "indenture",
      "corruption",
      "marches",
      "relics",
    ]);

    // Path 2: Ashbound + Consumed + Absorbed Relics -> 5 slides
    const ashboundConsumed: GameSessionState = {
      ...base,
      factions: {
        ...base.factions,
        allegiance: "ashbound",
        corruption: 85,
        orderAxis: -40,
      },
      consumedRelics: [
        "relic_cellar_crucible",
        "relic_courtyard_brazier",
        "relic_cinderwood_monolith",
      ],
      sealedRelics: [],
    };
    const ep2 = assembleModularEpilogue(ashboundConsumed, epilogueCatalog);
    expect(ep2.allegianceKey).toBe("ashbound");
    expect(ep2.indentureFate).toBe("shattered");
    expect(ep2.corruptionTier).toBe("consumed");
    expect(ep2.marchesOutcome).toBe("ashbound_uprising");
    expect(ep2.relicLegacy).toBe("absorbed_majority");
    expect(ep2.slides).toHaveLength(5);
    expect(ep2.slides[2].title).toContain("Consumed");

    // Path 3: Free Artificers + Ashen + Balanced Relics -> 5 slides
    const guildBalanced: GameSessionState = {
      ...base,
      factions: {
        ...base.factions,
        allegiance: "free_artificers",
        corruption: 25,
        orderAxis: 0,
      },
      consumedRelics: ["relic_courtyard_brazier"],
      sealedRelics: ["relic_causeway_pyre"],
    };
    const ep3 = assembleModularEpilogue(guildBalanced, epilogueCatalog);
    expect(ep3.allegianceKey).toBe("free_artificers");
    expect(ep3.indentureFate).toBe("bought_out");
    expect(ep3.corruptionTier).toBe("ashen");
    expect(ep3.marchesOutcome).toBe("guild_roads");
    expect(ep3.relicLegacy).toBe("balanced_relics");
    expect(ep3.slides).toHaveLength(5);

    // Path 4: Unaligned + Frayed + No Relics Touched -> 4 slides
    const unalignedFrayed: GameSessionState = {
      ...base,
      factions: {
        ...base.factions,
        allegiance: null,
        corruption: 50,
        orderAxis: 0,
      },
      consumedRelics: [],
      sealedRelics: [],
    };
    const ep4 = assembleModularEpilogue(unalignedFrayed, epilogueCatalog);
    expect(ep4.allegianceKey).toBe("unaligned");
    expect(ep4.indentureFate).toBe("still_bound");
    expect(ep4.corruptionTier).toBe("frayed");
    expect(ep4.marchesOutcome).toBe("frontier_truce");
    expect(ep4.relicLegacy).toBe("untouched");
    expect(ep4.slides).toHaveLength(4);
  });
});
