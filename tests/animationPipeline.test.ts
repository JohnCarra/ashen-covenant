import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Container, Texture, TextureSource } from "pixi.js";
import { describe, expect, it } from "vitest";
import rawAnimations from "../data/animations.json";
import {
  ANIMATION_STATES,
  PixiAnimatedEntityManager,
  computeDeterministicStartFrame,
  computeStripFrameRects,
  createAnimationRegistry,
  fpsToAnimationSpeed,
  getAllAnimationSheetPaths,
  resolveAnimationState,
  resolveClipWithFallback,
} from "../src/render/animationPipeline";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));

function makeSyntheticSheetTexture(width: number, height: number): Texture {
  const source = new TextureSource({
    width,
    height,
    scaleMode: "nearest",
    autoGenerateMipmaps: false,
  });
  return new Texture({ source });
}

describe("data/animations.json registry & schema validation", () => {
  it("validates baked cast entries and confirms every referenced spritesheet exists under public/", () => {
    const registry = createAnimationRegistry(rawAnimations);
    expect(registry.version).toBe(1);
    const entityKeys = Object.keys(registry.entities);
    expect(entityKeys.length).toBeGreaterThanOrEqual(30);
    for (const requiredKey of [
      "artificer",
      "artificer_front_right",
      "artificer_back_left",
      "player_iron_warden",
      "player_iron_warden_front_right",
      "player_iron_warden_back_left",
      "ash_hexer",
      "ash_hexer_front_right",
      "ash_hexer_back_left",
      "clay_hound",
      "lantern_wisp",
      "ironback_boar",
      "ash_golem",
      "obsidian_sentinel",
      "cinder_weaver",
      "ash_stalker",
      "outlands_raider",
      "bile_crawler",
      "gate_captain_varek",
      "arch_warden_malakor",
      "iron_warden",
      "vigil_arbalest",
      "veylan",
      "npc_blacksmith",
      "npc_merchant",
      "npc_townsfolk",
    ]) {
      expect(registry.entities[requiredKey], `Missing entity ${requiredKey}`).toBeDefined();
      expect(registry.entities[requiredKey].states.idle?.frameCount).toBe(4);
    }

    const sheets = getAllAnimationSheetPaths(registry);
    expect(sheets.length).toBeGreaterThanOrEqual(33);
    for (const relPath of sheets) {
      const fullPath = path.join(PUBLIC_DIR, relPath);
      expect(fs.existsSync(fullPath), `Missing animation sheet: ${relPath}`).toBe(
        true
      );
      const buf = fs.readFileSync(fullPath);
      expect(buf.length).toBeGreaterThan(24);
      // Verify valid PNG signature and matching strip dimensions in IHDR
      expect(Array.from(buf.subarray(0, 8))).toEqual([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
    }
    for (const [entityKey, entry] of Object.entries(registry.entities)) {
      const idle = entry.states.idle;
      if (!idle) continue;
      const buf = fs.readFileSync(path.join(PUBLIC_DIR, idle.sheet));
      const pngWidth =
        ((buf[16] << 24) | (buf[17] << 16) | (buf[18] << 8) | buf[19]) >>> 0;
      const pngHeight =
        ((buf[20] << 24) | (buf[21] << 16) | (buf[22] << 8) | buf[23]) >>> 0;
      expect(pngWidth, `${entityKey} strip width`).toBe(
        idle.frameWidth * idle.frameCount
      );
      expect(pngHeight, `${entityKey} strip height`).toBe(idle.frameHeight);
    }
  });

  it("rejects invalid paths, non-positive geometry/fps, unknown states, and empty state maps", () => {
    expect(() =>
      createAnimationRegistry({
        version: 1,
        entities: {
          bad_path: {
            states: {
              idle: {
                sheet: "../secret.png",
                frameWidth: 64,
                frameHeight: 64,
                fps: 8,
                loop: true,
              },
            },
          },
        },
      })
    ).toThrow();

    expect(() =>
      createAnimationRegistry({
        version: 1,
        entities: {
          bad_state: {
            states: {
              dance: {
                sheet: "assets/sprites/artificer_front_left.png",
                frameWidth: 128,
                frameHeight: 104,
                fps: 8,
                loop: true,
              },
            },
          },
        },
      })
    ).toThrow();

    expect(() =>
      createAnimationRegistry({
        version: 1,
        entities: {
          empty_states: {
            states: {},
          },
        },
      })
    ).toThrow(/at least one clip state/);

    expect(() =>
      createAnimationRegistry({
        version: 1,
        entities: {
          bad_fps: {
            states: {
              idle: {
                sheet: "assets/sprites/artificer_front_left.png",
                frameWidth: 128,
                frameHeight: 104,
                fps: 0,
                loop: true,
              },
            },
          },
        },
      })
    ).toThrow();
  });
});

describe("FPS-to-animationSpeed math, strip slicing & state resolution", () => {
  it("converts clip FPS to PixiJS v8 60-FPS-normalized animationSpeed accurately", () => {
    expect(fpsToAnimationSpeed(6)).toBeCloseTo(0.1, 6);
    expect(fpsToAnimationSpeed(12)).toBeCloseTo(0.2, 6);
    expect(fpsToAnimationSpeed(30)).toBeCloseTo(0.5, 6);
    expect(fpsToAnimationSpeed(60)).toBeCloseTo(1.0, 6);
    expect(fpsToAnimationSpeed(0)).toBe(0);
    expect(fpsToAnimationSpeed(-10)).toBe(0);
    expect(fpsToAnimationSpeed(Number.NaN)).toBe(0);
    expect(fpsToAnimationSpeed(240)).toBeCloseTo(2.0, 6);
  });

  it("slices horizontal strips with row and startCol offsets and respects sheet bounds", () => {
    const rects = computeStripFrameRects(
      {
        sheet: "assets/sprites/artificer_front_left.png",
        frameWidth: 32,
        frameHeight: 32,
        frameCount: 4,
        row: 1,
        startCol: 1,
        fps: 10,
        loop: true,
      },
      160,
      64
    );
    expect(rects).toEqual([
      { x: 32, y: 32, width: 32, height: 32 },
      { x: 64, y: 32, width: 32, height: 32 },
      { x: 96, y: 32, width: 32, height: 32 },
      { x: 128, y: 32, width: 32, height: 32 },
    ]);

    // Clips overflowing sheet width stop cleanly at valid frames
    const truncated = computeStripFrameRects(
      {
        sheet: "assets/sprites/artificer_front_left.png",
        frameWidth: 64,
        frameHeight: 64,
        frameCount: 4,
        row: 0,
        startCol: 0,
        fps: 8,
        loop: true,
      },
      128,
      64
    );
    expect(truncated).toHaveLength(2);
  });

  it("maps combat/movement poses to named animation states and falls back cleanly for unconfigured entities", () => {
    expect(ANIMATION_STATES).toEqual([
      "idle",
      "walk",
      "attack",
      "cast",
      "hit",
      "death",
    ]);

    expect(resolveAnimationState({})).toBe("idle");
    expect(resolveAnimationState({ isMoving: true })).toBe("walk");
    expect(resolveAnimationState({ isActing: true })).toBe("attack");
    expect(resolveAnimationState({ pose: "cast" })).toBe("cast");
    expect(resolveAnimationState({ pose: "hit" })).toBe("hit");
    expect(resolveAnimationState({ pose: "dead" })).toBe("death");

    const registry = createAnimationRegistry(rawAnimations);
    // Configured entity resolves exact state, walk -> idle fallback, cast <-> attack fallback
    expect(resolveClipWithFallback(registry, "artificer", "idle")?.resolvedState).toBe("idle");
    expect(resolveClipWithFallback(registry, "artificer", "walk")?.resolvedState).toBe("idle");
    expect(resolveClipWithFallback(registry, "artificer", "cast")?.resolvedState).toBe("cast");
    expect(resolveClipWithFallback(registry, "artificer", "attack")?.resolvedState).toBe("cast");
    expect(resolveClipWithFallback(registry, "player_iron_warden", "attack")?.resolvedState).toBe("attack");

    // Dedicated 0.34.0 enemy, construct, creature, boss, and town guard attack poses resolve cleanly
    expect(resolveClipWithFallback(registry, "ironback_boar", "attack")?.resolvedState).toBe("attack");
    expect(resolveClipWithFallback(registry, "iron_warden", "attack")?.resolvedState).toBe("attack");
    expect(resolveClipWithFallback(registry, "vigil_arbalest", "attack")?.resolvedState).toBe("attack");
    expect(resolveClipWithFallback(registry, "town_guard", "attack")?.resolvedState).toBe("attack");
    expect(resolveClipWithFallback(registry, "lantern_wisp", "attack")?.resolvedState).toBe("cast");
    expect(resolveClipWithFallback(registry, "cinder_weaver", "cast")?.resolvedState).toBe("cast");

    // Unconfigured hit/death states, non-combat NPCs, and unknown entities return null (static-sprite fallback)
    expect(resolveClipWithFallback(registry, "artificer", "hit")).toBeNull();
    expect(resolveClipWithFallback(registry, "artificer", "death")).toBeNull();
    expect(resolveClipWithFallback(registry, "unknown_actor", "idle")).toBeNull();
    expect(resolveClipWithFallback(registry, "veylan", "attack")).toBeNull();
  });

  it("staggers looping idle start frames deterministically per entity instance ID", () => {
    expect(computeDeterministicStartFrame("unit_a", 1)).toBe(0);
    expect(computeDeterministicStartFrame("unit_a", 0)).toBe(0);
    const seen = new Set<number>();
    for (let i = 0; i < 24; i++) {
      const f = computeDeterministicStartFrame(`town_npc_${i}`, 4);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(4);
      expect(f).toBe(computeDeterministicStartFrame(`town_npc_${i}`, 4));
      seen.add(f);
    }
    expect(seen.size).toBe(4);
  });
});

describe("PixiAnimatedEntityManager lifecycle, state transitions & zone VRAM teardown", () => {
  it("drives PixiJS v8 AnimatedSprite with animationSpeed = fps / 60, handles transitions, static fallback, and zone teardown", () => {
    const multiFrameRegistry = createAnimationRegistry({
      version: 1,
      entities: {
        test_warden: {
          anchorX: 0.5,
          anchorY: 1,
          states: {
            idle: {
              sheet: "assets/sprites/iron_warden_front_left.png",
              frameWidth: 32,
              frameHeight: 32,
              frameCount: 4,
              row: 0,
              startCol: 0,
              fps: 6,
              loop: true,
            },
            attack: {
              sheet: "assets/sprites/iron_warden_attack.png",
              frameWidth: 32,
              frameHeight: 32,
              frameCount: 3,
              row: 0,
              startCol: 0,
              fps: 12,
              loop: false,
            },
          },
        },
      },
    });

    const manager = new PixiAnimatedEntityManager(multiFrameRegistry);
    const layer = new Container();
    const idleSheet = makeSyntheticSheetTexture(128, 32);
    const attackSheet = makeSyntheticSheetTexture(96, 32);

    // Unconfigured entity falls back to null so renderer uses static sprite + procedural bob
    expect(manager.resolveClip("unconfigured_golem", "idle")).toBeNull();

    // Frame 1: acquire idle 4-frame clip at 6 FPS -> animationSpeed = 6 / 60 = 0.1
    manager.beginFrame();
    const idleClip = manager.resolveClip("test_warden", "idle")!;
    const sprite = manager.acquireOrUpdate("player", idleClip, idleSheet, layer, 10);
    expect(sprite).not.toBeNull();
    expect(sprite!.textures).toHaveLength(4);
    expect(sprite!.animationSpeed).toBeCloseTo(6 / 60, 6);
    expect(sprite!.loop).toBe(true);
    expect(sprite!.visible).toBe(true);
    expect(idleSheet.source.style.scaleMode).toBe("nearest");
    manager.endFrame();

    // Frame 2: transition same entity to attack 3-frame non-looping clip at 12 FPS -> 0.2
    manager.beginFrame();
    const attackClip = manager.resolveClip("test_warden", "attack")!;
    const attackedSprite = manager.acquireOrUpdate(
      "player",
      attackClip,
      attackSheet,
      layer,
      12
    );
    expect(attackedSprite).toBe(sprite); // reuses instance cleanly
    expect(attackedSprite!.textures).toHaveLength(3);
    expect(attackedSprite!.animationSpeed).toBeCloseTo(12 / 60, 6);
    expect(attackedSprite!.loop).toBe(false);
    expect(attackedSprite!.currentFrame).toBe(0);
    manager.endFrame();

    // Frame 3: entity not drawn this frame -> hidden cleanly on endFrame()
    manager.beginFrame();
    manager.endFrame();
    expect(sprite!.visible).toBe(false);

    expect(manager.getStats()).toEqual({
      activeSpriteCount: 1,
      cachedClipCount: 2,
      teardownCount: 0,
    });

    // Zone transition explicitly tears down all live AnimatedSprites & sliced sub-Textures
    manager.teardownForZoneTransition();
    expect(manager.getStats()).toEqual({
      activeSpriteCount: 0,
      cachedClipCount: 0,
      teardownCount: 1,
    });
    expect(layer.children).toHaveLength(0);

    idleSheet.destroy(true);
    attackSheet.destroy(true);
    layer.destroy();
  });
});
