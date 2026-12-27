import { describe, expect, it } from "vitest";
import type { CombatVisualEvent } from "../src/core";
import {
  DEATH_FADE_MS,
  HIT_STOP_CRIT_MS,
  HIT_STOP_HEAVY_MS,
  HIT_STOP_MAX_MS,
  HIT_STOP_MELEE_MS,
  HIT_STOP_MIN_MS,
  MAX_ASH_DISSOLVE_PARTICLES,
  advanceCombatAnimations,
  clearCombatAnimations,
  computeHitStopDurationMs,
  createCombatAnimationTimeline,
  enqueueCombatEvent,
  flushCombatAnimations,
  getArchetypeCombatCue,
  isHitStopActive,
  resolveCombatActorPose,
  resolveCombatAudioSoundId,
  resolveWeaponChoreographyProfile,
  setCombatEffectsReduced,
} from "../src/render/combatAnimations";
import { resolveEntitySprite } from "../src/render/sprites";
import {
  DEFAULT_UNIT_WALK_SPEED_TILES_PER_SEC,
  MAX_FOOTSTEP_DUST_PUFFS,
  MAX_FRAME_DELTA_MS,
  WalkMotionSystem,
  clampDeltaSeconds,
  facingToIsometricPose,
  resolveDirectionalAnimationEntityKey,
  resolveFacingFromVector,
  resolveNpcAnimationEntityKey,
  stepPositionTowards,
} from "../src/render/walkMotion";

function makeMeleeEvent(
  overrides: Partial<CombatVisualEvent> = {}
): CombatVisualEvent {
  return {
    kind: "melee",
    actorId: "player",
    actorName: "Iron-Warden",
    actorFaction: "player",
    actorIsPlayer: true,
    actorPosition: { x: 4, y: 4 },
    targetPosition: { x: 5, y: 4 },
    skillKey: "melee_strike",
    vfx: "melee",
    aoeRadius: 0,
    targets: [
      {
        targetId: "warden_1",
        targetName: "Iron Warden",
        targetPosition: { x: 5, y: 4 },
        targetFaction: "enemy",
        hit: true,
        critical: false,
        damage: 11,
        heal: 0,
        hpBefore: 30,
        hpAfter: 19,
        killed: false,
        appliedStatuses: [],
      },
    ],
    ...overrides,
  };
}

describe("0.33.0 — 4-way isometric facing resolution", () => {
  it("maps cardinal and diagonal grid vectors to the 4 isometric facing quadrants", () => {
    expect(resolveFacingFromVector(1, 0)).toBe("se");
    expect(resolveFacingFromVector(0, 1)).toBe("sw");
    expect(resolveFacingFromVector(-1, 0)).toBe("nw");
    expect(resolveFacingFromVector(0, -1)).toBe("ne");

    expect(facingToIsometricPose("sw")).toBe("front_left");
    expect(facingToIsometricPose("se")).toBe("front_right");
    expect(facingToIsometricPose("nw")).toBe("back_left");
    expect(facingToIsometricPose("ne")).toBe("back_right");

    // Zero or non-finite vectors preserve the provided fallback
    expect(resolveFacingFromVector(0, 0, "nw")).toBe("nw");
    expect(resolveFacingFromVector(Number.NaN, 1, "sw")).toBe("sw");
  });

  it("maps playable classes to directional animation keys and preserves clean mirror flips", () => {
    for (const cls of ["artificer", "player_iron_warden", "ash_hexer"] as const) {
      expect(resolveDirectionalAnimationEntityKey(cls, "sw")).toBe(cls);
      expect(resolveDirectionalAnimationEntityKey(cls, "se")).toBe(`${cls}_front_right`);
      expect(resolveDirectionalAnimationEntityKey(cls, "nw")).toBe(`${cls}_back_left`);
      expect(resolveDirectionalAnimationEntityKey(cls, "ne")).toBe(`${cls}_back_left`);

      // Back quadrants mirror cleanly between ne (unflipped) and nw (flipped)
      const backNe = resolveEntitySprite(cls, "ne", false);
      const backNw = resolveEntitySprite(cls, "nw", false);
      expect(backNe.flipX).toBe(false);
      expect(backNw.flipX).toBe(true);
    }

    // Non-playable actors keep their canonical entity key and flip horizontally by facing
    expect(resolveDirectionalAnimationEntityKey("clay_hound", "se")).toBe("clay_hound");
    expect(resolveDirectionalAnimationEntityKey("ash_golem", "nw")).toBe("ash_golem");
    expect(resolveNpcAnimationEntityKey("npcs/blacksmith.png")).toBe("npc_blacksmith");
    expect(resolveNpcAnimationEntityKey("sprites/magister_veylan.png")).toBe("veylan");
  });
});

describe("0.33.0 — deltaMS-based walk interpolation, step-hop, dust pool & NPC strolling", () => {
  it("clamps tab-switch deltaMS spikes and produces identical travel speed across 60/120/144 Hz", () => {
    expect(clampDeltaSeconds(16)).toBeCloseTo(0.016, 6);
    expect(clampDeltaSeconds(4500)).toBeCloseTo(MAX_FRAME_DELTA_MS / 1000, 6);
    expect(clampDeltaSeconds(0)).toBe(0);
    expect(clampDeltaSeconds(-25)).toBe(0);
    expect(clampDeltaSeconds(Number.NaN)).toBe(0);

    // Simulate 0.12s of travel at 60 Hz, 120 Hz, and 144 Hz -> identical distance
    const simulateHz = (hz: number): number => {
      const steps = Math.round(0.12 * hz);
      const deltaMS = 1000 / hz;
      let x = 0;
      for (let i = 0; i < steps; i++) {
        const res = stepPositionTowards(
          x,
          0,
          3,
          0,
          DEFAULT_UNIT_WALK_SPEED_TILES_PER_SEC,
          clampDeltaSeconds(deltaMS)
        );
        x = res.x;
      }
      return x;
    };

    const dist60 = simulateHz(60);
    const dist120 = simulateHz(120);
    const dist144 = simulateHz(144);
    expect(Math.abs(dist60 - dist120)).toBeLessThan(0.06);
    expect(Math.abs(dist120 - dist144)).toBeLessThan(0.06);
  });

  it("drives smooth walk hop, forward lean, pooled footstep dust, step-synced audio & NPC facing", () => {
    const walk = new WalkMotionSystem();
    const unitRenderPos = new Map<string, { x: number; y: number }>();
    const npcRenderPos = new Map<string, { x: number; y: number }>();

    walk.syncPositionsImmediate(
      [{ id: "player", position: { x: 2, y: 2 } }],
      [{ id: "npc_1", position: { x: 6, y: 6 } }],
      { player: "se", npc_1: "se" }
    );

    // Advance player +1 tile SW (y+1) and town NPC -1 tile NW (x-1)
    let footsteps = 0;
    let sawHop = false;
    let sawLean = false;
    let sawDust = false;
    for (let i = 0; i < 20; i++) {
      const res = walk.update({
        deltaMS: 16.67,
        units: [{ id: "player", position: { x: 2, y: 3 }, hp: 80 }],
        npcs: [{ id: "npc_1", position: { x: 5, y: 6 } }],
        facingByUnitId: { player: "sw" },
        unitRenderPos,
        npcRenderPos,
        effectsReduced: false,
      });
      if (res.footstepTriggered) footsteps++;
      if (res.activeDustCount > 0) sawDust = true;

      const pMotion = walk.getUnitMotion("player");
      if (pMotion && pMotion.hopOffsetPx > 0.2) sawHop = true;
      if (pMotion && Math.abs(pMotion.leanRad) > 0.01) sawLean = true;
    }

    expect(footsteps).toBeGreaterThanOrEqual(1);
    expect(sawHop).toBe(true);
    expect(sawLean).toBe(true);
    expect(sawDust).toBe(true);
    expect(walk.getDustPool()).toHaveLength(MAX_FOOTSTEP_DUST_PUFFS);
    expect(walk.getUnitMotion("player")?.facing).toBe("sw");
    expect(walk.getNpcMotion("npc_1")?.facing).toBe("nw");
    expect(unitRenderPos.get("player")).toEqual({ x: 2, y: 3 });
    expect(npcRenderPos.get("npc_1")).toEqual({ x: 5, y: 6 });

    // Under Effects: Reduced, footstep dust puffs are suppressed
    const reducedRes = walk.update({
      deltaMS: 16.67,
      units: [{ id: "player", position: { x: 3, y: 3 }, hp: 80 }],
      npcs: [{ id: "npc_1", position: { x: 5, y: 6 } }],
      facingByUnitId: { player: "se" },
      unitRenderPos,
      npcRenderPos,
      effectsReduced: true,
    });
    expect(reducedRes.activeDustCount).toBe(0);

    // Clean teardown clears all actor states and active dust puffs
    walk.clear();
    expect(walk.getUnitMotion("player")).toBeUndefined();
    expect(walk.getNpcMotion("npc_1")).toBeUndefined();
    expect(walk.getDustPool().every((p) => !p.active)).toBe(true);
  });
});

describe("0.33.0 — 4-phase combat choreography, hit-stop clamping & ash-dissolve deaths", () => {
  it("clamps hit-stop durations strictly to 45-60ms and skips under Effects: Reduced", () => {
    expect(
      computeHitStopDurationMs({ isMelee: true, isCrit: false, isHeavy: false })
    ).toBe(HIT_STOP_MELEE_MS);
    expect(
      computeHitStopDurationMs({ isMelee: true, isCrit: false, isHeavy: true })
    ).toBe(HIT_STOP_HEAVY_MS);
    expect(
      computeHitStopDurationMs({ isMelee: true, isCrit: true, isHeavy: false })
    ).toBe(HIT_STOP_CRIT_MS);
    expect(
      computeHitStopDurationMs({ isMelee: false, isCrit: true, isHeavy: false })
    ).toBe(HIT_STOP_MIN_MS);
    expect(
      computeHitStopDurationMs({ isMelee: false, isCrit: false, isHeavy: false })
    ).toBe(0);

    const meleeStop = computeHitStopDurationMs({ isMelee: true, isCrit: false });
    expect(meleeStop).toBeGreaterThanOrEqual(HIT_STOP_MIN_MS);
    expect(meleeStop).toBeLessThanOrEqual(HIT_STOP_MAX_MS);

    expect(
      computeHitStopDurationMs({
        isMelee: true,
        isCrit: true,
        isHeavy: true,
        effectsReduced: true,
      })
    ).toBe(0);
  });

  it("spawns directional slash-arc / spell-smear sweeps, white hit-flash, and 45-60ms hit-stop on impact", () => {
    const timeline = createCombatAnimationTimeline();
    const melee = makeMeleeEvent();
    enqueueCombatEvent(timeline, melee, {
      nowMs: 1000,
      playerClassId: "iron_warden",
    });

    // Action phase spawns a directional slash_arc sweep
    advanceCombatAnimations(timeline, 1100, 100);
    expect(timeline.sweeps.length).toBe(1);
    expect(timeline.sweeps[0].style).toBe("slash_arc");

    // Impact phase triggers 45-60ms hit-stop and crisp white #ffffff silhouette flash
    advanceCombatAnimations(timeline, 1210, 40);
    expect(timeline.hitStopTriggeredCount).toBe(1);
    expect(isHitStopActive(timeline)).toBe(true);
    expect(timeline.hitStopRemainingMs).toBeGreaterThanOrEqual(HIT_STOP_MIN_MS);
    expect(timeline.hitStopRemainingMs).toBeLessThanOrEqual(HIT_STOP_MAX_MS);

    const victimOverride = timeline.actorOverrides.get("warden_1");
    expect(victimOverride).toBeDefined();
    expect(victimOverride!.hitFlashColor).toBe("#ffffff");
    expect(victimOverride!.hitFlashAlpha).toBeGreaterThan(0.9);

    // Hit-stop expires cleanly within 60ms without stalling recovery
    advanceCombatAnimations(timeline, 1270, 60);
    expect(isHitStopActive(timeline)).toBe(false);
    expect(timeline.hitStopRemainingMs).toBe(0);

    // Spell casts emit spell_smear sweeps
    const spellEvent: CombatVisualEvent = {
      kind: "spell",
      actorId: "player",
      actorName: "Artificer",
      actorFaction: "player",
      actorIsPlayer: true,
      actorPosition: { x: 4, y: 4 },
      targetPosition: { x: 7, y: 4 },
      skillKey: "cinder_bolt",
      vfx: "ember_bolt",
      aoeRadius: 0,
      targets: [
        {
          targetId: "warden_1",
          targetName: "Iron Warden",
          targetPosition: { x: 7, y: 4 },
          targetFaction: "enemy",
          hit: true,
          critical: false,
          damage: 10,
          heal: 0,
          hpBefore: 19,
          hpAfter: 9,
          killed: false,
          appliedStatuses: [],
        },
      ],
    };
    flushCombatAnimations(timeline, 1300);
    enqueueCombatEvent(timeline, spellEvent, {
      nowMs: 1400,
      playerClassId: "artificer",
    });
    advanceCombatAnimations(timeline, 1500, 100);
    expect(timeline.sweeps.some((s) => s.style === "spell_smear")).toBe(true);
  });

  it("runs stagger -> rising ash/ember dissolve on kill, respects Effects: Reduced, and tears down cleanly", () => {
    const timeline = createCombatAnimationTimeline();
    const killEvent = makeMeleeEvent({
      targets: [
        {
          targetId: "warden_1",
          targetName: "Iron Warden",
          targetPosition: { x: 5, y: 4 },
          targetFaction: "enemy",
          hit: true,
          critical: true,
          damage: 22,
          heal: 0,
          hpBefore: 14,
          hpAfter: 0,
          killed: true,
          appliedStatuses: [],
        },
      ],
    });

    enqueueCombatEvent(timeline, killEvent, {
      nowMs: 2000,
      playerClassId: "iron_warden",
    });

    // Impact spawns death stagger + pooled rising ash/ember dispersion particles
    advanceCombatAnimations(timeline, 2220, 60);
    expect(timeline.deathFades).toHaveLength(1);
    expect(timeline.ashParticles).toHaveLength(MAX_ASH_DISSOLVE_PARTICLES);
    const activeAsh = timeline.ashParticles.filter((p) => p.active);
    expect(activeAsh.length).toBeGreaterThanOrEqual(12);
    expect(activeAsh.some((p) => p.isEmber)).toBe(true);
    expect(activeAsh.some((p) => !p.isEmber)).toBe(true);

    // Early stagger holds full opacity with directional stagger nudge
    advanceCombatAnimations(timeline, 2270, 50);
    expect(timeline.deathFades[0].dissolveProgress).toBe(0);
    expect(timeline.deathFades[0].alpha).toBe(1);

    // Mid dissolve fades out and particles rise upward (negative oy)
    advanceCombatAnimations(timeline, 2220 + Math.floor(DEATH_FADE_MS * 0.65), 80);
    expect(timeline.deathFades[0].dissolveProgress).toBeGreaterThan(0.4);
    expect(timeline.deathFades[0].alpha).toBeLessThan(0.8);

    // Teardown clears pooled ash particles, sweeps, and hit-stop cleanly
    clearCombatAnimations(timeline);
    expect(timeline.sweeps).toHaveLength(0);
    expect(timeline.hitStopRemainingMs).toBe(0);
    expect(timeline.ashParticles.every((p) => !p.active)).toBe(true);

    // Effects: Reduced skips hit-stop and ash-dissolve particles (simple fade fallback)
    setCombatEffectsReduced(timeline, true);
    enqueueCombatEvent(timeline, killEvent, {
      nowMs: 4000,
      playerClassId: "iron_warden",
    });
    advanceCombatAnimations(timeline, 4220, 60);
    expect(isHitStopActive(timeline)).toBe(false);
    expect(timeline.deathFades).toHaveLength(1);
    expect(timeline.ashParticles.every((p) => !p.active)).toBe(true);
  });
});

describe("0.34.0 — weapon-accurate combat choreography & projectile-arrival timing", () => {
  it("maps every actor archetype to its explicit weapon choreography profile", () => {
    expect(resolveWeaponChoreographyProfile("iron_warden")).toBe("thrust");
    expect(resolveWeaponChoreographyProfile("town_guard")).toBe("thrust");
    expect(resolveWeaponChoreographyProfile("vigil_arbalest")).toBe("crossbow");
    expect(resolveWeaponChoreographyProfile("outlands_raider")).toBe("crossbow");
    expect(resolveWeaponChoreographyProfile("player_iron_warden")).toBe("cleave");
    expect(resolveWeaponChoreographyProfile("arch_warden_malakor")).toBe("cleave");
    expect(resolveWeaponChoreographyProfile("gate_captain_varek")).toBe("hammer");
    expect(resolveWeaponChoreographyProfile("ash_golem")).toBe("hammer");
    expect(resolveWeaponChoreographyProfile("obsidian_sentinel")).toBe("hammer");
    expect(resolveWeaponChoreographyProfile("clay_hound")).toBe("bite");
    expect(resolveWeaponChoreographyProfile("ironback_boar")).toBe("bite");
    expect(resolveWeaponChoreographyProfile("ash_stalker")).toBe("bite");
    expect(resolveWeaponChoreographyProfile("lantern_wisp")).toBe("spell");
    expect(resolveWeaponChoreographyProfile("cinder_weaver")).toBe("spell");
    expect(resolveWeaponChoreographyProfile("bile_crawler")).toBe("spell");
    expect(resolveWeaponChoreographyProfile("ash_hexer")).toBe("spell");
    expect(resolveWeaponChoreographyProfile("artificer")).toBe("spell");

    // Casting a spell overrides melee profiles to "spell"
    expect(
      resolveWeaponChoreographyProfile("player_iron_warden", {
        kind: "spell",
        vfx: "ward_shield",
        skillKey: "war_ward",
      })
    ).toBe("spell");
  });

  it("dispatches halberd thrust, warhammer slam, beast bite, and flame cleave with distinct non-generic sweeps", () => {
    const timeline = createCombatAnimationTimeline();

    // 1. Halberd thrust (Guard Iron Warden & Town Guard) emits thrust_streak, NEVER a curved slash_arc
    enqueueCombatEvent(
      timeline,
      makeMeleeEvent({
        actorId: "guard_1",
        actorName: "Iron Warden",
        actorFaction: "enemy",
        actorIsPlayer: false,
      }),
      { nowMs: 100 }
    );
    advanceCombatAnimations(timeline, 195, 40);
    expect(timeline.sweeps.some((s) => s.style === "thrust_streak")).toBe(true);
    expect(timeline.sweeps.some((s) => s.style === "slash_arc")).toBe(false);
    flushCombatAnimations(timeline, 350);

    // 2. Town Guard also thrusts linearly with thrust_streak
    enqueueCombatEvent(
      timeline,
      makeMeleeEvent({
        actorId: "town_guard_1",
        actorName: "Town Guard",
        actorFaction: "enemy",
        actorIsPlayer: false,
      }),
      { nowMs: 400 }
    );
    advanceCombatAnimations(timeline, 495, 40);
    expect(timeline.sweeps.some((s) => s.style === "thrust_streak")).toBe(true);
    flushCombatAnimations(timeline, 650);

    // 3. Warhammer slam (Gate-Captain Varek) uses heavy raised windup + slam_arc + hammer_slam burst
    const varekCue = getArchetypeCombatCue("gate_captain_varek");
    expect(varekCue.windupLiftPx).toBeLessThan(-4);
    expect(varekCue.impactStyle).toBe("hammer_slam");
    enqueueCombatEvent(
      timeline,
      makeMeleeEvent({
        actorId: "varek",
        actorName: "Gate-Captain Varek",
        actorFaction: "enemy",
        actorIsPlayer: false,
      }),
      { nowMs: 700 }
    );
    advanceCombatAnimations(timeline, 850, 40);
    expect(timeline.sweeps.some((s) => s.style === "slam_arc")).toBe(true);
    advanceCombatAnimations(timeline, 970, 40);
    expect(timeline.vfxBursts.some((b) => b.style === "hammer_slam")).toBe(true);
    flushCombatAnimations(timeline, 1150);

    // 4. Beast pounce (Clay Hound / Ash Stalker) uses bite_lunge
    enqueueCombatEvent(
      timeline,
      makeMeleeEvent({
        actorId: "hound_1",
        actorName: "Clay Hound",
        actorFaction: "player",
        actorIsPlayer: false,
      }),
      { nowMs: 1200 }
    );
    advanceCombatAnimations(timeline, 1295, 40);
    expect(timeline.sweeps.some((s) => s.style === "bite_lunge")).toBe(true);
    flushCombatAnimations(timeline, 1500);

    // 5. Arch-Warden Malakor flame greatsword uses wide fiery slash_arc
    enqueueCombatEvent(
      timeline,
      makeMeleeEvent({
        actorId: "malakor",
        actorName: "Arch-Warden Malakor",
        actorFaction: "enemy",
        actorIsPlayer: false,
      }),
      { nowMs: 1600 }
    );
    advanceCombatAnimations(timeline, 1750, 40);
    expect(timeline.sweeps.some((s) => s.style === "slash_arc" && s.isHeavy)).toBe(true);
  });

  it("synchronizes crossbow aim-lock, muzzle bolt launch, and arrival-strict impact hit-flash, recoil, hit-stop & SFX", () => {
    const timeline = createCombatAnimationTimeline();
    const crossbowEvent: CombatVisualEvent = {
      kind: "ranged",
      actorId: "arbalest_1",
      actorName: "Vigil Arbalest",
      actorFaction: "enemy",
      actorIsPlayer: false,
      actorPosition: { x: 2, y: 4 },
      targetPosition: { x: 7, y: 4 },
      skillKey: "attack_ranged",
      vfx: "melee",
      aoeRadius: 0,
      targets: [
        {
          targetId: "player",
          targetName: "Artificer",
          targetPosition: { x: 7, y: 4 },
          targetFaction: "player",
          hit: true,
          critical: false,
          damage: 9,
          heal: 0,
          hpBefore: 70,
          hpAfter: 61,
          killed: false,
          appliedStatuses: [],
        },
      ],
    };

    const cue = getArchetypeCombatCue("vigil_arbalest", crossbowEvent);
    expect(cue.windupMs).toBeGreaterThanOrEqual(105);
    expect(cue.windupMs).toBeLessThanOrEqual(120);

    enqueueCombatEvent(timeline, crossbowEvent, { nowMs: 1000 });

    // During ~110ms aim-lock windup: idle pose, telegraph active, ZERO projectile, ZERO impact
    const windupAudio = advanceCombatAnimations(timeline, 1060, 30);
    expect(resolveCombatActorPose("vigil_arbalest", "ranged", "windup")).toBe("idle");
    expect(timeline.actorOverrides.get("arbalest_1")?.pose).toBe("idle");
    expect(timeline.projectiles).toHaveLength(0);
    expect(timeline.hitFlashes).toHaveLength(0);
    expect(windupAudio).toHaveLength(0);

    // At release (1115ms): swap to _attack pose, launch muzzle bolt + bowstring_puff + crossbow_fire SFX ONLY
    const launchAudio = advanceCombatAnimations(timeline, 1115, 30);
    expect(timeline.actorOverrides.get("arbalest_1")?.pose).toBe("attack");
    expect(timeline.projectiles).toHaveLength(1);
    expect(timeline.projectiles[0].style).toBe("crossbow_bolt");
    expect(timeline.projectiles[0].muzzleOffsetPx).toBeGreaterThan(0);
    expect(timeline.sweeps.some((s) => s.style === "bowstring_puff")).toBe(true);
    expect(launchAudio).toHaveLength(1);
    expect(resolveCombatAudioSoundId(launchAudio[0])).toBe("crossbow_fire");

    // Mid-flight (1200ms): bolt still traveling -> STRICTLY NO target hit-flash, recoil, hit-stop, or impact SFX yet!
    const midFlightAudio = advanceCombatAnimations(timeline, 1200, 30);
    expect(midFlightAudio).toHaveLength(0);
    expect(timeline.hitFlashes).toHaveLength(0);
    expect(timeline.hitStopTriggeredCount).toBe(0);
    expect(timeline.pendingHpByUnitId.get("player")).toBe(70);

    // Exact arrival (1000 + 110 + 150 = 1260ms): target hit-flash, recoil, hit-stop, HP drop & crossbow_hit SFX trigger!
    const arrivalAudio = advanceCombatAnimations(timeline, 1265, 30);
    expect(timeline.hitFlashes).toHaveLength(1);
    expect(timeline.hitFlashes[0].unitId).toBe("player");
    expect(timeline.hitStopTriggeredCount).toBe(1);
    expect(isHitStopActive(timeline)).toBe(true);
    expect(timeline.pendingHpByUnitId.get("player")).toBe(61);
    expect(arrivalAudio).toHaveLength(1);
    expect(resolveCombatAudioSoundId(arrivalAudio[0])).toBe("crossbow_hit");
    expect(resolveCombatAudioSoundId(arrivalAudio[0], { targetArmor: 4 })).toBe(
      "crossbow_armor_hit"
    );
  });
});
