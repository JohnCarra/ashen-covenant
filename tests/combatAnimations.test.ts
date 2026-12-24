import { describe, expect, it } from "vitest";
import rawClasses from "../data/classes.json";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawSkills from "../data/skills.json";
import rawManifest from "../public/assets/manifest.json";
import {
  createClassCatalog,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createSkillCatalog,
  runEnemyTurn,
  shapeConstructInSession,
  toggleCombatMode,
  useSkill,
  type CombatVisualEvent,
  type ZoneDefinition,
} from "../src/core";
import { applyCameraShakeOffset } from "../src/render/camera";
import {
  ARCHETYPE_COMBAT_CUES,
  DEATH_FADE_MS,
  SUMMON_MATERIALIZE_MS,
  addCameraTrauma,
  advanceCombatAnimations,
  clearCombatAnimations,
  computeIsometricDirection,
  createCombatAnimationTimeline,
  enqueueCombatEvent,
  enqueueCombatEvents,
  enqueueFloatingPopup,
  flushCombatAnimations,
  getArchetypeCombatCue,
  resolveCombatActorPose,
} from "../src/render/combatAnimations";
import {
  inferFigureKind,
  resolveEntitySprite,
  type FigureKind,
} from "../src/render/sprites";

const manifest = rawManifest as Readonly<
  Record<string, { readonly width: number; readonly height: number }>
>;

const factionCatalog = createFactionCatalog(rawFactions);
const skillCatalog = createSkillCatalog(rawSkills);
const constructCatalog = createConstructCatalog(rawConstructs);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);

const testArenaZone: ZoneDefinition = {
  id: "anim_test_arena",
  name: "Animation Test Arena",
  description: "Compact deterministic arena for combat animation tests.",
  theme: "foundry_interior",
  width: 10,
  height: 10,
  walls: [],
  surfaces: [],
  props: [],
  playerStart: { x: 2, y: 5 },
  exitTile: { x: 9, y: 9 },
  npcs: [],
  doors: [],
  levers: [],
  traps: [],
  forges: [],
  enemies: [
    {
      id: "warden_1",
      name: "Iron Warden",
      position: { x: 3, y: 5 },
      hp: 30,
      maxHp: 30,
      maxAp: 6,
      initiative: 5,
      armor: 0,
      accuracy: 40,
      evasion: 0,
      critChance: 10,
      critMultiplier: 1.5,
      attack: { type: "melee", damage: "1d6+2", range: 1, apCost: 4 },
    },
    {
      id: "arbalest_1",
      name: "Vigil Arbalest",
      position: { x: 6, y: 5 },
      hp: 25,
      maxHp: 25,
      maxAp: 6,
      initiative: 5,
      armor: 0,
      accuracy: 40,
      evasion: 0,
      critChance: 10,
      critMultiplier: 1.5,
      attack: { type: "ranged", damage: "1d6+2", range: 6, apCost: 4 },
    },
  ],
};

function makeSampleEvent(
  overrides: Partial<CombatVisualEvent> = {}
): CombatVisualEvent {
  return {
    kind: "melee",
    actorId: "warden_1",
    actorName: "Iron Warden",
    actorFaction: "enemy",
    actorPosition: { x: 3, y: 5 },
    targetPosition: { x: 2, y: 5 },
    skillKey: "attack_melee",
    vfx: "melee",
    aoeRadius: 0,
    targets: [
      {
        targetId: "player",
        targetName: "Artificer",
        targetPosition: { x: 2, y: 5 },
        targetFaction: "player",
        hit: true,
        critical: false,
        damage: 9,
        heal: 0,
        hpBefore: 75,
        hpAfter: 66,
        killed: false,
        appliedStatuses: [],
      },
    ],
    ...overrides,
  };
}

describe("0.19.0 combat animations — pure timeline, cues, and core events", () => {
  it("emits structured CombatVisualEvent payloads from core skills, summons, and enemy turns", () => {
    let session = createGameSession(testArenaZone, factionCatalog, {
      seed: 42,
      classCatalog,
      skillCatalog,
      creation: {
        name: "Talia",
        classId: "artificer",
        attributes: { vitality: 0, soulBreath: 0, power: 1, guile: 0 },
        skillIds: ["melee_strike", "cinder_bolt", "mend_construct", "shatter_hex"],
      },
    });
    const combatOn = toggleCombatMode(session, "combat");
    expect(combatOn.ok).toBe(true);
    if (!combatOn.ok) return;
    session = combatOn.session;

    // 1. Construct summon emits pure summon event
    const summonRes = shapeConstructInSession(
      session,
      constructCatalog,
      "clay_hound",
      undefined,
      undefined,
      { x: 2, y: 4 }
    );
    expect(summonRes.ok).toBe(true);
    if (!summonRes.ok) return;
    expect(summonRes.combatEvent.kind).toBe("summon");
    expect(summonRes.combatEvent.summonedActor).toEqual({
      unitId: summonRes.unitId,
      name: "Hound of Clay",
      templateId: "clay_hound",
      position: { x: 2, y: 4 },
    });
    session = summonRes.session;

    // 2. Player spell skill emits structured spell event
    const boltRes = useSkill(
      session,
      "player",
      "cinder_bolt",
      { unitId: "arbalest_1" },
      skillCatalog
    );
    expect(boltRes.ok).toBe(true);
    if (!boltRes.ok) return;
    expect(boltRes.combatEvent.kind).toBe("spell");
    expect(boltRes.combatEvent.vfx).toBe("ember_bolt");
    expect(boltRes.combatEvent.actorId).toBe("player");
    expect(boltRes.combatEvent.targets).toHaveLength(1);
    expect(boltRes.combatEvent.targets[0].targetId).toBe("arbalest_1");
    session = boltRes.session;

    // 3. Enemy turn emits ordered enemy combat events
    const enemyTurn = runEnemyTurn(session);
    expect(enemyTurn.ok).toBe(true);
    if (!enemyTurn.ok) return;
    expect(enemyTurn.events.length).toBeGreaterThanOrEqual(2);
    expect(enemyTurn.events[0].actorId).toBe("warden_1");
    expect(enemyTurn.events[0].kind).toBe("melee");
    expect(enemyTurn.events[1].actorId).toBe("arbalest_1");
    expect(enemyTurn.events[1].kind).toBe("ranged");
  });

  it("maps playable classes to attack/cast frames and every named enemy/construct/boss to distinct cues and valid VFX keys", () => {
    // Playable classes switch to attack/cast sprite frames and return cleanly to idle
    const playableKinds: readonly FigureKind[] = [
      "artificer",
      "player_iron_warden",
      "ash_hexer",
    ];
    for (const kind of playableKinds) {
      expect(resolveCombatActorPose(kind, "melee", "action")).toBe("attack");
      expect(resolveCombatActorPose(kind, "ranged", "action")).toBe("attack");
      expect(resolveCombatActorPose(kind, "spell", "action")).toBe("cast");
      expect(resolveCombatActorPose(kind, "summon", "windup")).toBe("cast");
      expect(resolveCombatActorPose(kind, "melee", "recover")).toBe("idle");

      const idleSpec = resolveEntitySprite(kind, "se", "idle");
      const attackSpec = resolveEntitySprite(kind, "se", "attack");
      const castSpec = resolveEntitySprite(kind, "se", "cast");
      expect(attackSpec.key).not.toBe(idleSpec.key);
      expect(castSpec.key).toMatch(/_(attack|cast)\.png$/);
      expect(manifest[attackSpec.key]).toEqual({ width: 128, height: 104 });
      expect(manifest[castSpec.key]).toEqual({ width: 128, height: 104 });
    }

    // All 8 named enemies, constructs & bosses verified with compact 220-380ms active windows
    const namedRoster: readonly {
      readonly name: string;
      readonly expectedKind: FigureKind;
      readonly expectsProjectile: boolean;
      readonly minShake: number;
    }[] = [
      {
        name: "Iron Warden",
        expectedKind: "iron_warden",
        expectsProjectile: false,
        minShake: 0.15,
      },
      {
        name: "Vigil Arbalest",
        expectedKind: "vigil_arbalest",
        expectsProjectile: true,
        minShake: 0.1,
      },
      {
        name: "Hound of Clay",
        expectedKind: "clay_hound",
        expectsProjectile: false,
        minShake: 0.12,
      },
      {
        name: "Lantern Wisp",
        expectedKind: "lantern_wisp",
        expectsProjectile: true,
        minShake: 0.1,
      },
      {
        name: "Ironback Boar",
        expectedKind: "ironback_boar",
        expectsProjectile: false,
        minShake: 0.25,
      },
      {
        name: "Ash Golem",
        expectedKind: "ash_golem",
        expectsProjectile: false,
        minShake: 0.4,
      },
      {
        name: "Gate-Captain Varek",
        expectedKind: "gate_captain_varek",
        expectsProjectile: false,
        minShake: 0.45,
      },
      {
        name: "Arch-Warden Malakor",
        expectedKind: "arch_warden_malakor",
        expectsProjectile: false,
        minShake: 0.5,
      },
    ];

    const impactStyles = new Set<string>();
    for (const entry of namedRoster) {
      const kind = inferFigureKind(entry.name);
      expect(kind).toBe(entry.expectedKind);

      const cue = getArchetypeCombatCue(kind);
      const activeWindowMs = cue.windupMs + cue.actionMs + cue.impactMs;
      expect(activeWindowMs).toBeGreaterThanOrEqual(220);
      expect(activeWindowMs).toBeLessThanOrEqual(380);
      expect(cue.pullbackPx).toBeGreaterThan(0);
      expect(cue.shakeTrauma).toBeGreaterThanOrEqual(entry.minShake);

      if (entry.expectsProjectile) {
        expect(cue.projectileStyle).not.toBeNull();
        expect(cue.lungePx).toBeLessThan(0); // Ranged recoil away from target
      } else {
        expect(cue.projectileStyle).toBeNull();
        expect(cue.lungePx).toBeGreaterThan(0); // Forward melee lunge
      }

      impactStyles.add(cue.impactStyle);
    }
    // Every one of the 8 archetypes has its own distinct impact style
    expect(impactStyles.size).toBe(8);

    // Every referenced VFX sprite key across all archetype & skill cues exists in manifest.json
    for (const cue of Object.values(ARCHETYPE_COMBAT_CUES)) {
      if (cue.projectileSpriteKey) {
        expect(manifest[cue.projectileSpriteKey]).toBeDefined();
      }
      if (cue.impactSpriteKey) {
        expect(manifest[cue.impactSpriteKey]).toBeDefined();
      }
      if (cue.accentSpriteKey) {
        expect(manifest[cue.accentSpriteKey]).toBeDefined();
      }
    }
    for (const vfx of [
      "ember_bolt",
      "blight_dart",
      "arcane_pulse",
      "heal_shimmer",
      "ward_shield",
      "summon",
    ] as const) {
      const cue = getArchetypeCombatCue("artificer", {
        kind: vfx === "summon" ? "summon" : "spell",
        vfx,
        skillKey: vfx,
      });
      if (cue.projectileSpriteKey) {
        expect(manifest[cue.projectileSpriteKey]).toBeDefined();
      }
      if (cue.impactSpriteKey) {
        expect(manifest[cue.impactSpriteKey]).toBeDefined();
      }
    }
  });

  it("sequences multi-enemy beats through windup -> action -> impact -> recover with overlapping recovery pacing", () => {
    const timeline = createCombatAnimationTimeline();
    const wardenEvent = makeSampleEvent({
      actorId: "warden_1",
      actorName: "Iron Warden",
    });
    const arbalestEvent = makeSampleEvent({
      kind: "ranged",
      actorId: "arbalest_1",
      actorName: "Vigil Arbalest",
      actorPosition: { x: 6, y: 5 },
      vfx: "ember_bolt",
      skillKey: "attack_ranged",
      targets: [
        {
          targetId: "player",
          targetName: "Artificer",
          targetPosition: { x: 2, y: 5 },
          targetFaction: "player",
          hit: true,
          critical: true,
          damage: 14,
          heal: 0,
          hpBefore: 66,
          hpAfter: 52,
          killed: false,
          appliedStatuses: [],
        },
      ],
    });

    enqueueCombatEvents(timeline, [wardenEvent, arbalestEvent], { nowMs: 1000 });
    expect(timeline.inputLocked).toBe(true);
    expect(timeline.beats[0].phase).toBe("windup");
    expect(timeline.beats[1].phase).toBe("pending");
    // Pending HP holds pre-impact HP until beat 1 actually connects
    expect(timeline.pendingHpByUnitId.get("player")).toBe(75);

    // Mid-windup: pullback offset opposite target direction + telegraph glow
    const dir = computeIsometricDirection(
      wardenEvent.actorPosition,
      wardenEvent.targetPosition
    );
    advanceCombatAnimations(timeline, 1050, 50);
    const windupOverride = timeline.actorOverrides.get("warden_1");
    expect(windupOverride).toBeDefined();
    expect(windupOverride!.telegraphAlpha).toBeGreaterThan(0);
    expect(
      windupOverride!.offsetX * dir.dx + windupOverride!.offsetY * dir.dy
    ).toBeLessThan(0);

    // Action phase: forward lunge toward target + swing audio cue
    const actionAudio = advanceCombatAnimations(timeline, 1150, 100);
    expect(timeline.beats[0].phase).toBe("action");
    expect(actionAudio.some((c) => c.kind === "swing")).toBe(true);
    const lungeOverride = timeline.actorOverrides.get("warden_1");
    expect(
      lungeOverride!.offsetX * dir.dx + lungeOverride!.offsetY * dir.dy
    ).toBeGreaterThan(0);

    // Impact phase: damage popup, hit-flash, particles, camera trauma, HP drops to 66
    const impactAudio = advanceCombatAnimations(timeline, 1220, 70);
    expect(timeline.beats[0].phase).toBe("impact");
    expect(impactAudio.some((c) => c.kind === "impact")).toBe(true);
    expect(timeline.pendingHpByUnitId.get("player")).toBe(66);
    expect(timeline.hitFlashes.length).toBeGreaterThan(0);
    expect(timeline.particles.length).toBeGreaterThan(0);
    expect(timeline.popups.some((p) => p.text === "-9")).toBe(true);
    expect(timeline.cameraShake.trauma).toBeGreaterThan(0);

    // Recover phase of beat 1 immediately starts beat 2 (overlapping recovery!)
    advanceCombatAnimations(timeline, 1280, 60);
    expect(timeline.beats[0].phase).toBe("recover");
    expect(timeline.beats[1].phase).toBe("windup");

    // Beat 2 launches crossbow bolt projectile
    const launchAudio = advanceCombatAnimations(timeline, 1410, 130);
    expect(launchAudio.some((c) => c.kind === "launch")).toBe(true);
    expect(timeline.projectiles).toHaveLength(1);
    expect(timeline.projectiles[0].style).toBe("crossbow_bolt");
    expect(timeline.projectiles[0].progress).toBeGreaterThanOrEqual(0);

    // Mid-flight projectile interpolates smoothly between (6,5) and (2,5)
    advanceCombatAnimations(timeline, 1470, 60);
    expect(timeline.projectiles[0].currentGx).toBeLessThan(6);
    expect(timeline.projectiles[0].currentGx).toBeGreaterThan(2);

    // Beat 2 impact: critical hit audio, crit popup "-14!", HP drops to 52
    const critAudio = advanceCombatAnimations(timeline, 1560, 90);
    expect(critAudio.some((c) => c.kind === "crit")).toBe(true);
    expect(timeline.popups.some((p) => p.text === "-14!" && p.kind === "crit")).toBe(true);
    expect(timeline.pendingHpByUnitId.get("player")).toBe(52);

    // Entering beat 2 recovery unlocks player input immediately
    advanceCombatAnimations(timeline, 1630, 70);
    expect(timeline.inputLocked).toBe(false);
  });

  it("handles summon materialization, persistent death collapse/fade, popup jitter, and camera shake decay", () => {
    const timeline = createCombatAnimationTimeline();

    // 1. Summon materialization
    const summonEvent: CombatVisualEvent = {
      kind: "summon",
      actorId: "player",
      actorName: "Artificer",
      actorFaction: "player",
      actorIsPlayer: true,
      actorPosition: { x: 2, y: 5 },
      targetPosition: { x: 3, y: 5 },
      skillKey: "shape_construct",
      vfx: "summon",
      aoeRadius: 0,
      targets: [],
      summonedActor: {
        unitId: "construct_1",
        name: "Hound of Clay",
        templateId: "clay_hound",
        position: { x: 3, y: 5 },
      },
    };
    enqueueCombatEvent(timeline, summonEvent, { nowMs: 100, lockInput: false });
    const summonAudio = advanceCombatAnimations(timeline, 200, 100);
    expect(summonAudio.some((c) => c.kind === "summon")).toBe(true);
    expect(timeline.summons).toHaveLength(1);
    const midSummon = timeline.actorOverrides.get("construct_1");
    expect(midSummon?.summonProgress).not.toBeNull();
    expect(midSummon!.alpha).toBeLessThan(1);

    // Advance past summon duration -> settles cleanly
    advanceCombatAnimations(timeline, 200 + SUMMON_MATERIALIZE_MS + 40, 100);
    expect(timeline.summons).toHaveLength(0);

    // 2. Killing blow triggers persistent death fade-out animation + death audio
    const killEvent = makeSampleEvent({
      actorId: "player",
      actorName: "Artificer",
      actorFaction: "player",
      actorIsPlayer: true,
      actorPosition: { x: 2, y: 5 },
      targetPosition: { x: 3, y: 5 },
      targets: [
        {
          targetId: "warden_1",
          targetName: "Iron Warden",
          targetPosition: { x: 3, y: 5 },
          targetFaction: "enemy",
          hit: true,
          critical: false,
          damage: 20,
          heal: 0,
          hpBefore: 12,
          hpAfter: 0,
          killed: true,
          appliedStatuses: [],
        },
      ],
    });
    enqueueCombatEvent(timeline, killEvent, {
      nowMs: 1000,
      facingByUnitId: { warden_1: "nw" },
    });
    const deathAudio = advanceCombatAnimations(timeline, 1220, 100);
    expect(deathAudio.some((c) => c.kind === "death")).toBe(true);
    expect(timeline.deathFades).toHaveLength(1);
    expect(timeline.deathFades[0].unitId).toBe("warden_1");
    expect(timeline.deathFades[0].kind).toBe("iron_warden");

    // Mid-death collapse: sinks downward, squashes vertically, fades out
    advanceCombatAnimations(timeline, 1220 + Math.floor(DEATH_FADE_MS / 2), 80);
    expect(timeline.deathFades).toHaveLength(1);
    expect(timeline.deathFades[0].alpha).toBeLessThan(1);
    expect(timeline.deathFades[0].alpha).toBeGreaterThan(0);
    expect(timeline.deathFades[0].offsetY).toBeGreaterThan(0);
    expect(timeline.deathFades[0].scaleY).toBeLessThan(1);

    // Past death fade duration: cleanly pruned
    advanceCombatAnimations(timeline, 1220 + DEATH_FADE_MS + 50, 80);
    expect(timeline.deathFades).toHaveLength(0);

    // 3. Floating popups receive distinct horizontal jitter to prevent overlap
    const p1 = enqueueFloatingPopup(
      timeline,
      { kind: "damage", text: "-8", gx: 3, gy: 5, color: "#ffde7a" },
      2000
    );
    const p2 = enqueueFloatingPopup(
      timeline,
      { kind: "status", text: "SHATTERED", gx: 3, gy: 5, color: "#cf94ff" },
      2000
    );
    expect(p1.jitterPx).not.toBe(p2.jitterPx);
    advanceCombatAnimations(timeline, 2900, 100);
    expect(timeline.popups.every((p) => p.risePx > 0 && p.alpha < 1)).toBe(true);
    advanceCombatAnimations(timeline, 4000, 100);
    expect(timeline.popups).toHaveLength(0);

    // 4. Camera trauma decays to zero and applyCameraShakeOffset never mutates authoritative camera
    const baseCamera = { x: 120, y: 240, zoom: 1.25 };
    addCameraTrauma(timeline, 0.8);
    advanceCombatAnimations(timeline, 4050, 50);
    const shaken = applyCameraShakeOffset(
      baseCamera,
      timeline.cameraShake.offsetX,
      timeline.cameraShake.offsetY
    );
    expect(baseCamera).toEqual({ x: 120, y: 240, zoom: 1.25 });
    expect(shaken.x !== baseCamera.x || shaken.y !== baseCamera.y).toBe(true);

    // Decay fully back to zero
    let t = 4050;
    for (let step = 0; step < 15; step++) {
      t += 80;
      advanceCombatAnimations(timeline, t, 80);
    }
    expect(timeline.cameraShake.trauma).toBe(0);
    expect(timeline.cameraShake.offsetX).toBe(0);
    expect(timeline.cameraShake.offsetY).toBe(0);
    expect(applyCameraShakeOffset(baseCamera, 0, 0)).toBe(baseCamera);
  });

  it("enforces input-lock watchdog fail-safe, queue cap, flush(), and clear()", () => {
    const timeline = createCombatAnimationTimeline({
      maxInputLockMs: 500,
      maxQueuedBeats: 3,
    });

    enqueueCombatEvents(
      timeline,
      [
        makeSampleEvent({ actorId: "e1" }),
        makeSampleEvent({ actorId: "e2" }),
        makeSampleEvent({ actorId: "e3" }),
      ],
      { nowMs: 1000 }
    );
    expect(timeline.inputLocked).toBe(true);

    // Watchdog fires once elapsed lock time >= maxInputLockMs (500ms)
    advanceCombatAnimations(timeline, 1550, 50);
    expect(timeline.watchdogTrippedCount).toBe(1);
    expect(timeline.inputLocked).toBe(false);
    expect(timeline.beats).toHaveLength(0);
    expect(timeline.pendingHpByUnitId.size).toBe(0);

    // Queue cap prevents runaway beat accumulation
    enqueueCombatEvents(
      timeline,
      [
        makeSampleEvent({ actorId: "e1" }),
        makeSampleEvent({ actorId: "e2" }),
        makeSampleEvent({ actorId: "e3" }),
        makeSampleEvent({ actorId: "e4" }),
      ],
      { nowMs: 2000 }
    );
    expect(timeline.beats.length).toBeLessThanOrEqual(3);

    // Explicit flush() settles pending impacts & unlocks input immediately
    flushCombatAnimations(timeline, 2050);
    expect(timeline.inputLocked).toBe(false);
    expect(timeline.beats).toHaveLength(0);
    expect(timeline.projectiles).toHaveLength(0);
    expect(timeline.popups.length).toBeGreaterThan(0);

    // Explicit clear() wipes all transient effects, shake, and locks (zone change / load / combat exit)
    addCameraTrauma(timeline, 0.9);
    enqueueCombatEvent(timeline, makeSampleEvent({ actorId: "e5" }), {
      nowMs: 2100,
    });
    clearCombatAnimations(timeline);
    expect(timeline.inputLocked).toBe(false);
    expect(timeline.beats).toHaveLength(0);
    expect(timeline.popups).toHaveLength(0);
    expect(timeline.particles).toHaveLength(0);
    expect(timeline.vfxBursts).toHaveLength(0);
    expect(timeline.deathFades).toHaveLength(0);
    expect(timeline.summons).toHaveLength(0);
    expect(timeline.actorOverrides.size).toBe(0);
    expect(timeline.cameraShake.trauma).toBe(0);
  });

  it("handles misses, ally heals/wards, boss 128x120 dimensions, and invalid math inputs safely", () => {
    const timeline = createCombatAnimationTimeline();

    // 1. Miss event emits MISS popup and miss audio without hit-flash
    const missEvent = makeSampleEvent({
      targets: [
        {
          targetId: "player",
          targetName: "Artificer",
          targetPosition: { x: 2, y: 5 },
          targetFaction: "player",
          hit: false,
          critical: false,
          damage: 0,
          heal: 0,
          hpBefore: 75,
          hpAfter: 75,
          killed: false,
          appliedStatuses: [],
        },
      ],
    });
    enqueueCombatEvent(timeline, missEvent, { nowMs: 100 });
    const missAudio = advanceCombatAnimations(timeline, 330, 100);
    expect(missAudio.some((c) => c.kind === "miss")).toBe(true);
    expect(timeline.popups.some((p) => p.text === "MISS" && p.kind === "miss")).toBe(true);
    expect(timeline.hitFlashes).toHaveLength(0);
    advanceCombatAnimations(timeline, 460, 100);

    // 2. Ally heal & ward status event emits heal + status popups and heal audio
    const healEvent: CombatVisualEvent = {
      kind: "spell",
      actorId: "player",
      actorName: "Artificer",
      actorFaction: "player",
      actorIsPlayer: true,
      actorPosition: { x: 2, y: 5 },
      targetPosition: { x: 2, y: 4 },
      skillKey: "mend_construct",
      vfx: "heal_shimmer",
      aoeRadius: 0,
      targets: [
        {
          targetId: "construct_1",
          targetName: "Hound of Clay",
          targetPosition: { x: 2, y: 4 },
          targetFaction: "player",
          hit: true,
          critical: false,
          damage: 0,
          heal: 18,
          hpBefore: 20,
          hpAfter: 38,
          killed: false,
          appliedStatuses: ["Warded"],
        },
      ],
    };
    enqueueCombatEvent(timeline, healEvent, { nowMs: 500 });
    const healAudio = advanceCombatAnimations(timeline, 720, 100);
    expect(healAudio.some((c) => c.kind === "heal")).toBe(true);
    expect(timeline.popups.some((p) => p.text === "+18 HP" && p.kind === "heal")).toBe(true);
    expect(timeline.popups.some((p) => p.text === "WARDED" && p.kind === "status")).toBe(true);

    // 3. Boss & golem sprites (128x120) map cleanly alongside 128x104 humanoids
    for (const bossKind of ["ash_golem", "gate_captain_varek", "arch_warden_malakor"] as const) {
      const spec = resolveEntitySprite(bossKind, "se", "attack");
      expect(manifest[spec.key]).toEqual({ width: 128, height: 120 });
    }

    // 4. Degenerate tile direction & invalid trauma inputs remain finite
    const sameTileDir = computeIsometricDirection({ x: 4, y: 4 }, { x: 4, y: 4 });
    expect(Math.hypot(sameTileDir.dx, sameTileDir.dy)).toBeCloseTo(1, 3);
    addCameraTrauma(timeline, Number.NaN);
    addCameraTrauma(timeline, -5);
    expect(Number.isFinite(timeline.cameraShake.trauma)).toBe(true);
    expect(timeline.cameraShake.trauma).toBeGreaterThanOrEqual(0);
  });
});
