import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import rawAudio from "../data/audio.json";
import rawTransitions from "../data/transitions.json";
import zoneIndex from "../data/zones/index.json";
import {
  DEFAULT_AUDIO_VOLUMES,
  clampVolume,
  computeJitterMultiplier,
  createAudioManifest,
  getAllManifestAudioPaths,
  selectVariantIndex,
} from "../src/audio/audioManifest";
import { SoundEngine } from "../src/audio/soundEngine";
import { resolveCombatAudioSoundId } from "../src/render/combatAnimations";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));

describe("data/audio.json manifest & disk hygiene", () => {
  it("validates against Zod schema and maps every registered zone to an ambience bed", () => {
    const manifest = createAudioManifest(rawAudio, zoneIndex.zones);
    expect(manifest.version).toBe(1);
    expect(manifest.defaultCrossfadeMs).toBeGreaterThanOrEqual(200);

    // Every zone from transitions.json and data/zones/index.json has an ambience bed
    const transitionZoneIds = rawTransitions.map((t) => t.zoneId);
    for (const zoneId of transitionZoneIds) {
      expect(Object.hasOwn(manifest.ambience, zoneId)).toBe(true);
      expect(manifest.ambience[zoneId].loop).toBe(true);
    }

    // Core semantic SFX cues are mapped (including dedicated 0.34.0 crossbow cues)
    for (const cueId of [
      "footstep",
      "melee_swing",
      "melee_hit",
      "crit_hit",
      "ranged_shoot",
      "crossbow_fire",
      "crossbow_hit",
      "crossbow_armor_hit",
      "spell_fire",
      "spell_arcane",
      "status_acid",
      "ui_click",
      "door_open",
      "loot",
      "shape",
    ]) {
      expect(Object.hasOwn(manifest.sfx, cueId)).toBe(true);
      expect(manifest.sfx[cueId].files.length).toBeGreaterThanOrEqual(1);
    }

    // Crossbow cues declare grounded Web Audio BiquadFilter shaping and distinct files
    expect(manifest.sfx.crossbow_fire.filterType).toBe("bandpass");
    expect(manifest.sfx.crossbow_fire.filterFreq).toBeGreaterThan(1000);
    expect(manifest.sfx.crossbow_hit.filterType).toBe("lowpass");
    expect(manifest.sfx.crossbow_armor_hit.filterType).toBe("highpass");
    expect(manifest.sfx.crossbow_hit.files).not.toEqual(manifest.sfx.melee_hit.files);
    expect(manifest.sfx.crossbow_fire.files).not.toEqual(manifest.sfx.crossbow_hit.files);
  });

  it("verifies every file path in data/audio.json exists under public/ and stays within curated clip budget", () => {
    const manifest = createAudioManifest(rawAudio, zoneIndex.zones);
    const allPaths = getAllManifestAudioPaths(manifest);
    expect(allPaths.length).toBeGreaterThanOrEqual(30);
    expect(allPaths.length).toBeLessThanOrEqual(55);

    for (const relPath of allPaths) {
      const fullPath = path.join(PUBLIC_DIR, relPath);
      expect(fs.existsSync(fullPath), `Missing audio asset: ${relPath}`).toBe(true);
      expect(fs.readFileSync(fullPath).length).toBeGreaterThan(0);
    }

    expect(
      fs.existsSync(path.join(PUBLIC_DIR, "assets/audio/LICENSES.txt"))
    ).toBe(true);
  });

  it("rejects malformed paths, empty variant arrays, missing zone beds, and unknown zone ids", () => {
    expect(() =>
      createAudioManifest({
        ...rawAudio,
        sfx: {
          bad_cue: { files: ["../outside/bad.ogg"], volume: 0.8 },
        },
      })
    ).toThrow();

    expect(() =>
      createAudioManifest({
        ...rawAudio,
        sfx: {
          empty_cue: { files: [], volume: 0.8 },
        },
      })
    ).toThrow();

    expect(() =>
      createAudioManifest(rawAudio, [...zoneIndex.zones, "missing_test_zone"])
    ).toThrow(/Missing data\/audio\.json ambience entry/);

    expect(() =>
      createAudioManifest(
        {
          ...rawAudio,
          ambience: {
            ...rawAudio.ambience,
            phantom_zone: {
              file: "assets/audio/ambience/deep_cellar.ogg",
              volume: 0.3,
              loop: true,
            },
          },
        },
        zoneIndex.zones
      )
    ).toThrow(/unknown zone/);
  });
});

describe("Audio variant selection, jitter math, volume clamping & SoundEngine fallback", () => {
  it("avoids immediate variant repeats when multiple clips exist and bounds pitch/gain jitter", () => {
    expect(selectVariantIndex(1, 0, 0.5)).toBe(0);

    for (const last of [0, 1, 2]) {
      for (const r of [0, 0.25, 0.5, 0.99]) {
        const picked = selectVariantIndex(3, last, r);
        expect(picked).toBeGreaterThanOrEqual(0);
        expect(picked).toBeLessThan(3);
        expect(picked).not.toBe(last);
      }
    }

    expect(computeJitterMultiplier(0.05, 0)).toBeCloseTo(0.95, 5);
    expect(computeJitterMultiplier(0.05, 0.5)).toBeCloseTo(1.0, 5);
    expect(computeJitterMultiplier(0.05, 1)).toBeCloseTo(1.05, 5);
    expect(computeJitterMultiplier(0, 0.9)).toBe(1);

    expect(clampVolume(-0.4, 0.5)).toBe(0);
    expect(clampVolume(1.8, 0.5)).toBe(1);
    expect(clampVolume(Number.NaN, 0.75)).toBe(0.75);
    expect(clampVolume(0.64, 0.5)).toBe(0.64);
  });

  it("manages Master/SFX/Ambience volumes, zone ambience lookup, and procedural fallback safely in headless runtimes", () => {
    const manifest = createAudioManifest(rawAudio, zoneIndex.zones);
    const engine = new SoundEngine(manifest);

    expect(engine.getVolumes()).toEqual(DEFAULT_AUDIO_VOLUMES);
    expect(engine.hasFileCue("melee_hit")).toBe(true);
    expect(engine.hasFileCue("footstep")).toBe(true);
    expect(engine.hasFileCue("crossbow_fire")).toBe(true);
    expect(engine.hasFileCue("crossbow_hit")).toBe(true);
    expect(engine.hasFileCue("crossbow_armor_hit")).toBe(true);
    // Unmapped specialized cues cleanly fall back to procedural synthesis
    expect(engine.hasFileCue("trap_detect")).toBe(false);
    expect(engine.hasFileCue("leadership_success")).toBe(false);

    // Crossbow combat audio routing separates release, flesh/leather hit, and armored deflect
    expect(
      resolveCombatAudioSoundId({
        kind: "launch",
        vfx: "melee",
        actorKind: "vigil_arbalest",
        skillKey: "attack_ranged",
        profile: "crossbow",
      })
    ).toBe("crossbow_fire");
    expect(
      resolveCombatAudioSoundId({
        kind: "launch",
        vfx: "melee",
        actorKind: "outlands_raider",
        skillKey: "attack_ranged",
        profile: "crossbow",
      })
    ).toBe("crossbow_fire");
    expect(
      resolveCombatAudioSoundId({
        kind: "impact",
        vfx: "melee",
        actorKind: "vigil_arbalest",
        skillKey: "attack_ranged",
        profile: "crossbow",
      })
    ).toBe("crossbow_hit");
    expect(
      resolveCombatAudioSoundId(
        {
          kind: "impact",
          vfx: "melee",
          actorKind: "vigil_arbalest",
          skillKey: "attack_ranged",
          profile: "crossbow",
        },
        { targetArmor: 3 }
      )
    ).toBe("crossbow_armor_hit");
    expect(
      resolveCombatAudioSoundId({
        kind: "impact",
        vfx: "melee",
        actorKind: "outlands_raider",
        skillKey: "attack_ranged",
        profile: "crossbow",
        glancingHit: true,
      })
    ).toBe("crossbow_armor_hit");

    expect(engine.getZoneAmbiencePath("foundry_cellar")).toBe(
      "assets/audio/ambience/deep_cellar.ogg"
    );
    expect(engine.getZoneAmbiencePath("unknown_zone")).toBeNull();

    engine.setMasterVolume(0.6);
    engine.setSfxVolume(0.9);
    engine.setAmbienceVolume(0.4);
    expect(engine.getVolumes()).toEqual({
      master: 0.6,
      sfx: 0.9,
      ambience: 0.4,
      muted: false,
    });

    expect(engine.toggleMute()).toBe(true);
    expect(engine.isMuted()).toBe(true);
    expect(engine.toggleMute()).toBe(false);
    expect(engine.isMuted()).toBe(false);

    // Headless playback & zone crossfade calls never throw
    expect(() => {
      engine.unlock();
      engine.setZoneAmbience("foundry_quarters");
      expect(engine.getCurrentAmbienceZoneId()).toBe("foundry_quarters");
      engine.setZoneAmbience("foundry_cellar");
      expect(engine.getCurrentAmbienceZoneId()).toBe("foundry_cellar");
      engine.play("melee_hit");
      engine.play("trap_detect");
      engine.play("leadership_success");
      engine.stopAmbience();
      expect(engine.getCurrentAmbienceZoneId()).toBeNull();
    }).not.toThrow();
  });
});
