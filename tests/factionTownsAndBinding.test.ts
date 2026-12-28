import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import rawAnimations from "../data/animations.json";
import rawConstructs from "../data/constructs.json";
import rawFactions from "../data/factions.json";
import rawWorldMap from "../data/worldMap.json";
import rawManifest from "../public/assets/manifest.json";
import {
  CONSTRUCT_CATEGORIES,
  changeReputation,
  createConstructCatalog,
  createFactionCatalog,
  createGameSession,
  createWorldMapCatalog,
  createZoneCatalog,
  evaluateConstructUnlock,
  getWorldMapState,
  isConstructUnlocked,
  setFactionHostile,
  shapeConstructInSession,
} from "../src/core";
import { rawZones } from "../src/data/zoneData";
import { createAnimationRegistry } from "../src/render/animationPipeline";
import {
  ACTOR_ATTACK_SPRITE_KEYS,
  FACTION_ASSET_KEYS,
  FACTION_ATTACK_SPRITE_KEYS,
  FACTION_BANNER_PROP_KEYS,
  FACTION_CONSTRUCT_SPRITE_KEYS,
  FACTION_GUARD_SPRITE_KEYS,
} from "../src/render/assetLoader";
import {
  ARCHETYPE_COMBAT_CUES,
  resolveCombatAudioSoundId,
  resolveWeaponChoreographyProfile,
} from "../src/render/combatAnimations";
import {
  inferFigureKind,
  resolveEntitySprite,
  resolveNpcSpriteKey,
  type FigureKind,
} from "../src/render/sprites";
import { resolveNpcAnimationEntityKey } from "../src/render/walkMotion";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(TEST_DIR, "../public/assets");
const manifest = rawManifest as Record<string, { width: number; height: number }>;

const factionCatalog = createFactionCatalog(rawFactions);
const constructCatalog = createConstructCatalog(rawConstructs);
const zoneCatalog = createZoneCatalog(rawZones);
const worldMapCatalog = createWorldMapCatalog(rawWorldMap, zoneCatalog);
const animRegistry = createAnimationRegistry(rawAnimations);

function decodePngRgba(filePath: string): { width: number; height: number; data: Uint8Array } {
  const rawBytes = fs.readFileSync(filePath);
  const bytes = new Uint8Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) throw new Error(`Invalid PNG header: ${filePath}`);
  }
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idatParts: Uint8Array[] = [];
  let totalIdatLen = 0;
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    const chunkStart = offset + 8;
    const chunk = bytes.subarray(chunkStart, chunkStart + length);
    if (type === "IHDR") {
      const ihdr = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      width = ihdr.getUint32(0, false);
      height = ihdr.getUint32(4, false);
      colorType = chunk[9];
    } else if (type === "IDAT") {
      idatParts.push(chunk);
      totalIdatLen += chunk.length;
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  const combined = new Uint8Array(totalIdatLen);
  let writePos = 0;
  for (const part of idatParts) {
    combined.set(part, writePos);
    writePos += part.length;
  }
  const inflated = zlib.inflateSync(combined);
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 4;
  const stride = width * bpp;
  const raw = new Uint8Array(width * height * bpp);
  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = inflated[srcOff + x];
      const a = x >= bpp ? raw[dstOff + x - bpp] : 0;
      const b = y > 0 ? raw[dstOff - stride + x] : 0;
      const c = x >= bpp && y > 0 ? raw[dstOff - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff;
      raw[dstOff + x] = recon;
    }
  }
  if (bpp === 4) return { width, height, data: raw };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < raw.length; i += 3, j += 4) {
    rgba[j] = raw[i];
    rgba[j + 1] = raw[i + 1];
    rgba[j + 2] = raw[i + 2];
    rgba[j + 3] = 255;
  }
  return { width, height, data: rgba };
}

function countTrappedPureWhitePockets(filePath: string): number {
  const { width, height, data } = decodePngRgba(filePath);
  const isPureWhite = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    return a >= 200 && Math.min(r, g, b) >= 244 && Math.max(r, g, b) - Math.min(r, g, b) <= 10;
  };
  const isEmissiveBorder = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    return a >= 120 && Math.max(r, g, b) >= 180 && Math.max(r, g, b) - Math.min(r, g, b) >= 24;
  };
  const seen = new Uint8Array(width * height);
  let trappedCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (seen[start] || !isPureWhite(x, y)) continue;
      const comp: Array<[number, number]> = [];
      const queue: Array<[number, number]> = [[x, y]];
      seen[start] = 1;
      for (let head = 0; head < queue.length; head++) {
        const [cx, cy] = queue[head];
        comp.push([cx, cy]);
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (!seen[nIdx] && isPureWhite(nx, ny)) {
            seen[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }
      if (comp.length < 3) continue;
      const compSet = new Set(comp.map(([cx, cy]) => cy * width + cx));
      let borderTotal = 0;
      let borderEmissive = 0;
      for (const [cx, cy] of comp) {
        for (const [nx, ny] of [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ]) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (!compSet.has(ny * width + nx)) {
            borderTotal++;
            if (isEmissiveBorder(nx, ny)) borderEmissive++;
          }
        }
      }
      if (borderTotal > 0 && borderEmissive / borderTotal >= 0.4) continue;
      trappedCount++;
    }
  }
  return trappedCount;
}

describe("0.38.0 Faction Assets, Baked Idle Strips & Combat Choreography", () => {
  it("verifies all 15 new faction PNGs exist on disk, appear in manifest.json, and have zero trapped pure-white background pockets", () => {
    expect(FACTION_ASSET_KEYS).toHaveLength(15);
    expect(Object.keys(FACTION_GUARD_SPRITE_KEYS)).toHaveLength(3);
    expect(Object.keys(FACTION_CONSTRUCT_SPRITE_KEYS)).toHaveLength(3);
    expect(Object.keys(FACTION_BANNER_PROP_KEYS)).toHaveLength(3);
    expect(Object.keys(FACTION_ATTACK_SPRITE_KEYS)).toHaveLength(6);

    for (const key of FACTION_ASSET_KEYS) {
      expect(manifest[key], `manifest missing ${key}`).toBeDefined();
      const fullPath = path.join(PUBLIC_ASSETS_DIR, key);
      expect(fs.existsSync(fullPath), `PNG missing on disk: ${fullPath}`).toBe(true);
      expect(
        countTrappedPureWhitePockets(fullPath),
        `${key} contains trapped flat pure-white background pockets`
      ).toBe(0);
    }
  });

  it("verifies all 6 new faction units have baked 4-frame idle strips, _attack pose assets, and exact weapon choreography profiles", () => {
    const specs: ReadonlyArray<{
      readonly kind: FigureKind;
      readonly expectedProfile: "thrust" | "crossbow" | "cleave" | "hammer" | "bite" | "spell";
      readonly expectedActionState: "attack" | "cast";
    }> = [
      { kind: "faction_guard_order", expectedProfile: "thrust", expectedActionState: "attack" },
      { kind: "faction_guard_frontier", expectedProfile: "crossbow", expectedActionState: "attack" },
      { kind: "faction_guard_rebel", expectedProfile: "cleave", expectedActionState: "attack" },
      { kind: "forge_warden_automaton", expectedProfile: "hammer", expectedActionState: "attack" },
      { kind: "hearth_ward_mastiff", expectedProfile: "bite", expectedActionState: "attack" },
      { kind: "pyre_reaver", expectedProfile: "spell", expectedActionState: "cast" },
    ];

    for (const { kind, expectedProfile, expectedActionState } of specs) {
      const animEntry = animRegistry.entities[kind];
      expect(animEntry, `missing animations.json entry for ${kind}`).toBeDefined();
      expect(animEntry.states.idle?.frameCount).toBe(4);
      const idleFile = path.join(
        PUBLIC_ASSETS_DIR,
        animEntry.states.idle!.sheet.replace(/^assets\//, "")
      );
      expect(fs.existsSync(idleFile), `missing baked idle strip ${idleFile}`).toBe(true);
      expect(animEntry.states[expectedActionState]).toBeDefined();

      // Verify _attack pose never got baked as an idle loop
      expect(animRegistry.entities[`${kind}_attack`]).toBeUndefined();

      const attackKey = ACTOR_ATTACK_SPRITE_KEYS[kind as keyof typeof ACTOR_ATTACK_SPRITE_KEYS];
      expect(attackKey).toBeDefined();
      expect(resolveEntitySprite(kind, "se", "attack").key).toBe(attackKey);

      expect(ARCHETYPE_COMBAT_CUES[kind].choreographyProfile).toBe(expectedProfile);
      expect(resolveWeaponChoreographyProfile(kind)).toBe(expectedProfile);
    }

    // Verify Frontier Ranger uses crossbow launch + arrival-synced hit/armor-hit SFX
    expect(
      resolveCombatAudioSoundId({
        kind: "launch",
        vfx: "melee",
        actorKind: "faction_guard_frontier",
        skillKey: "primary_ranged",
        profile: "crossbow",
      })
    ).toBe("crossbow_fire");
    expect(
      resolveCombatAudioSoundId(
        {
          kind: "impact",
          vfx: "melee",
          actorKind: "faction_guard_frontier",
          skillKey: "primary_ranged",
          profile: "crossbow",
        },
        { targetArmor: 1 }
      )
    ).toBe("crossbow_hit");
    expect(
      resolveCombatAudioSoundId(
        {
          kind: "impact",
          vfx: "melee",
          actorKind: "faction_guard_frontier",
          skillKey: "primary_ranged",
          profile: "crossbow",
        },
        { targetArmor: 4 }
      )
    ).toBe("crossbow_armor_hit");

    // Verify inferFigureKind maps names cleanly
    expect(inferFigureKind("Forge-Warden Automaton")).toBe("forge_warden_automaton");
    expect(inferFigureKind("Hearth-Ward Mastiff")).toBe("hearth_ward_mastiff");
    expect(inferFigureKind("Pyre Reaver")).toBe("pyre_reaver");
    expect(inferFigureKind("Frontier Ranger")).toBe("faction_guard_frontier");
    expect(inferFigureKind("Ashbound Sentinel")).toBe("faction_guard_rebel");
    expect(inferFigureKind("Order Sentinel")).toBe("faction_guard_order");
  });
});

describe("0.38.0 Faction-Standing Construct Unlock Gating & 9-Construct Categorized Roster", () => {
  it("categorizes all 9 constructs cleanly across vanguard, cinder, and aether", () => {
    const all = Object.values(constructCatalog);
    expect(all).toHaveLength(9);
    for (const cat of CONSTRUCT_CATEGORIES) {
      expect(all.filter((t) => t.category === cat)).toHaveLength(3);
    }
    expect(constructCatalog.forge_warden_automaton.requiredFactionId).toBe("iron_covenant");
    expect(constructCatalog.hearth_ward_mastiff.requiredFactionId).toBe("free_artificers");
    expect(constructCatalog.pyre_reaver.requiredFactionId).toBe("ashbound");
  });

  it("blocks unaligned or hostile players and allows Trusted (15+) aligned players to bind faction constructs", () => {
    const base = {
      ...createGameSession(zoneCatalog.foundry_quarters, factionCatalog),
      level: 3,
    };

    // Unaligned (reputation 0) is blocked for all 3 faction constructs
    for (const id of ["forge_warden_automaton", "hearth_ward_mastiff", "pyre_reaver"] as const) {
      const status = evaluateConstructUnlock(constructCatalog[id], {
        level: base.level,
        factions: base.factions,
        factionCatalog,
      });
      expect(status.unlocked).toBe(false);
      expect(status.factionLocked).toBe(true);
      expect(isConstructUnlocked(constructCatalog[id], { level: base.level, factions: base.factions })).toBe(false);

      const attempt = shapeConstructInSession(
        base,
        constructCatalog,
        id,
        undefined,
        undefined,
        undefined,
        factionCatalog
      );
      expect(attempt.ok).toBe(false);
      if (!attempt.ok) {
        expect(attempt.error.code).toBe("CONSTRUCT_LOCKED");
      }
    }

    // Trusted (15+) with The Iron Covenant unlocks Forge-Warden Automaton but keeps rivals locked
    const covenantRep = changeReputation(base.factions, factionCatalog, "iron_covenant", 20);
    expect(covenantRep.ok).toBe(true);
    if (!covenantRep.ok) return;
    const alignedSession = { ...base, factions: covenantRep.state };

    expect(
      isConstructUnlocked(constructCatalog.forge_warden_automaton, {
        level: alignedSession.level,
        factions: alignedSession.factions,
        factionCatalog,
      })
    ).toBe(true);
    expect(
      isConstructUnlocked(constructCatalog.pyre_reaver, {
        level: alignedSession.level,
        factions: alignedSession.factions,
        factionCatalog,
      })
    ).toBe(false);

    const shaped = shapeConstructInSession(
      alignedSession,
      constructCatalog,
      "forge_warden_automaton",
      undefined,
      undefined,
      undefined,
      factionCatalog
    );
    expect(shaped.ok).toBe(true);

    // Hostile faction blocks even if standing was previously high
    const hostileRes = setFactionHostile(covenantRep.state, factionCatalog, "iron_covenant", true);
    expect(hostileRes.ok).toBe(true);
    if (!hostileRes.ok) return;
    const hostileStatus = evaluateConstructUnlock(constructCatalog.forge_warden_automaton, {
      level: 3,
      factions: hostileRes.state,
      factionCatalog,
    });
    expect(hostileStatus.unlocked).toBe(false);
    expect(hostileStatus.factionLocked).toBe(true);
    expect(hostileStatus.reason).toContain("hostile");
  });
});

describe("0.38.0 Faction Territory Ownership & Expanded Town Garrisons", () => {
  it("surfaces controllingFactionId on world map views and validates town garrison banners, guards & constructs", () => {
    const session = createGameSession(zoneCatalog.foundry_quarters, factionCatalog);
    const view = getWorldMapState(session, worldMapCatalog, zoneCatalog);

    const campNode = view.nodes.find((n) => n.id === "ash_gate_camp");
    const outpostNode = view.nodes.find((n) => n.id === "ashfall_outpost");
    expect(campNode?.controllingFactionId).toBe("ashbound");
    expect(outpostNode?.controllingFactionId).toBe("free_artificers");

    for (const node of view.nodes) {
      if (node.controllingFactionId) {
        expect(factionCatalog[node.controllingFactionId]).toBeDefined();
      }
    }

    // Expanded town dimensions & controlling faction metadata
    const ashGateCamp = zoneCatalog.ash_gate_camp;
    const ashfallOutpost = zoneCatalog.ashfall_outpost;
    expect(ashGateCamp.width).toBeGreaterThanOrEqual(36);
    expect(ashGateCamp.height).toBeGreaterThanOrEqual(36);
    expect(ashGateCamp.controllingFactionId).toBe("ashbound");

    expect(ashfallOutpost.width).toBeGreaterThanOrEqual(46);
    expect(ashfallOutpost.height).toBeGreaterThanOrEqual(46);
    expect(ashfallOutpost.controllingFactionId).toBe("free_artificers");

    // Controlling faction banners, posted static guards & stationed constructs
    const campBanners = ashGateCamp.props.filter((p) => p.type === "faction_banner_rebel");
    const campFactionGuards = ashGateCamp.npcs.filter((n) => n.spriteId === "faction_guard_rebel");
    const campConstructs = ashGateCamp.npcs.filter((n) => n.spriteId === "pyre_reaver");
    expect(campBanners.length).toBeGreaterThanOrEqual(4);
    expect(campFactionGuards.length).toBeGreaterThanOrEqual(3);
    expect(campConstructs.length).toBeGreaterThanOrEqual(1);
    for (const guard of campFactionGuards) {
      expect(guard.barks && guard.barks.length > 0).toBe(true);
      expect(resolveNpcAnimationEntityKey(resolveNpcSpriteKey(guard))).toBe("faction_guard_rebel");
    }

    const outpostBanners = ashfallOutpost.props.filter((p) => p.type === "faction_banner_frontier");
    const outpostFactionGuards = ashfallOutpost.npcs.filter(
      (n) => n.spriteId === "faction_guard_frontier"
    );
    const outpostConstructs = ashfallOutpost.npcs.filter(
      (n) => n.spriteId === "hearth_ward_mastiff" || n.spriteId === "forge_warden_automaton"
    );
    expect(outpostBanners.length).toBeGreaterThanOrEqual(6);
    expect(outpostFactionGuards.length).toBeGreaterThanOrEqual(4);
    expect(outpostConstructs.length).toBeGreaterThanOrEqual(2);
    for (const guard of outpostFactionGuards) {
      expect(guard.barks && guard.barks.length > 0).toBe(true);
      expect(resolveNpcAnimationEntityKey(resolveNpcSpriteKey(guard))).toBe("faction_guard_frontier");
    }
  });
});
