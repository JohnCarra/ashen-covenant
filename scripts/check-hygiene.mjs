import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CORE_DIR = path.join(ROOT, "src", "core");
const UI_DIR = path.join(ROOT, "src", "ui");
const DATA_DIR = path.join(ROOT, "data");
const ZONES_DIR = path.join(DATA_DIR, "zones");
const MAPS_DIR = path.join(ROOT, "maps");
const ASSETS_DIR = path.join(ROOT, "public", "assets");
const RENDER_DIR = path.join(ROOT, "src", "render");

/**
 * Retired lore vocabulary that must never return. The project standardized on "Binder" for
 * construct-binding practitioners; any reappearance of the retired term is a regression.
 */
const LEGACY_TERMS = [{ pattern: /\bshapers?\b/i, retired: "Shaper", replacement: "Binder" }];
const TERMINOLOGY_SCAN_TARGETS = ["src", "data", "docs", "maps", "tests", "README.md", "CHANGELOG.md", "index.html"];
const TERMINOLOGY_EXTENSIONS = new Set([".ts", ".mjs", ".js", ".json", ".md", ".html", ".css", ".tmj"]);

/** Asset-key string literals (e.g. "npcs/guard.png") hard-coded in render/UI code. */
const ASSET_LITERAL_PATTERN = /["'`]((?:npcs|sprites|tiles|props|creatures|icons|vfx)\/[A-Za-z0-9_\-]+\.png)["'`]/g;

const CORE_FORBIDDEN = [
  {
    name: "browser/DOM/Canvas/Storage/Audio API in src/core/",
    pattern:
      /\b(window|document|navigator|HTMLElement|HTMLCanvasElement|CanvasRenderingContext2D|localStorage|sessionStorage|AudioContext|webkitAudioContext)\b/,
  },
  {
    name: "pixi.js import in src/core/",
    pattern:
      /(?:from\s+|import\s*\(?\s*|require\s*\(\s*)["'](?:pixi\.js(?:\/[^"']*)?|@pixi\/[^"']*)["']/,
  },
  {
    name: "forbidden layer import in src/core/",
    pattern: /from\s+["'](?:\.\.\/(?:render|ui|audio)\/)/,
  },
];

const UI_FORBIDDEN = [
  {
    name: "unsafe DOM sink or dynamic code eval in src/ui/",
    pattern: /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b|\beval\s*\(|\bnew\s+Function\s*\(/,
  },
  {
    name: "raw dice notation in src/ui/",
    pattern: /\b\d+d\d+\b/i,
  },
];

function listFiles(dir, ext) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(fullPath, ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripBlockCommentsPreserveLines(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "));
}

function scanDirectory(dir, ext, rules, violations) {
  const files = listFiles(dir, ext);
  for (const filePath of files) {
    const raw = fs.readFileSync(filePath, "utf8");
    const cleaned = stripBlockCommentsPreserveLines(raw);
    const lines = cleaned.split(/\r?\n/);
    const relPath = path.relative(ROOT, filePath).replace(/\\/g, "/");
    lines.forEach((line, index) => {
      const codeOnly = line.replace(/\/\/.*$/, "");
      for (const rule of rules) {
        if (rule.pattern.test(codeOnly)) {
          violations.push(`${relPath}:${index + 1} — ${rule.name}: ${line.trim()}`);
        }
      }
    });
  }
  return files.length;
}

function checkJsonNoBom(dir, violations, ext = ".json") {
  // listFiles is recursive, so DATA_DIR covers data/*.json AND data/zones/*.json.
  const files = listFiles(dir, ext);
  for (const filePath of files) {
    const buf = fs.readFileSync(filePath);
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      const relPath = path.relative(ROOT, filePath).replace(/\\/g, "/");
      violations.push(`${relPath}:1 — UTF-8 BOM detected (JSON data files must be UTF-8 without BOM)`);
    }
  }
  return files.length;
}

function checkZoneManifest(violations) {
  if (fs.existsSync(path.join(DATA_DIR, "zones.json"))) {
    violations.push("data/zones.json — legacy monolithic zone file must not exist (use data/zones/<zoneId>.json)");
  }
  const indexPath = path.join(ZONES_DIR, "index.json");
  if (!fs.existsSync(indexPath)) {
    violations.push("data/zones/index.json — zone manifest is missing");
    return 0;
  }
  let index;
  try {
    index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
  } catch (error) {
    violations.push(`data/zones/index.json — invalid JSON: ${error.message}`);
    return 0;
  }
  const registered = Array.isArray(index?.zones) ? index.zones : [];
  if (registered.length === 0) {
    violations.push("data/zones/index.json — `zones` must be a non-empty array of zone ids");
  }
  const zoneFiles = fs
    .readdirSync(ZONES_DIR)
    .filter((name) => name.endsWith(".json") && name !== "index.json");
  for (const zoneId of registered) {
    if (!zoneFiles.includes(`${zoneId}.json`)) {
      violations.push(`data/zones/index.json — registered zone "${zoneId}" has no data/zones/${zoneId}.json`);
    }
  }
  for (const fileName of zoneFiles) {
    if (!registered.includes(fileName.replace(/\.json$/, ""))) {
      violations.push(`data/zones/${fileName} — zone file is not registered in data/zones/index.json`);
    }
  }
  return zoneFiles.length;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function relative(filePath) {
  return path.relative(ROOT, filePath).replace(/\\/g, "/");
}

const posKey = (pos) => `${pos.x},${pos.y}`;
const ORTHOGONAL = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function isInteractable(reached, pos) {
  return reached.has(posKey(pos)) || ORTHOGONAL.some((d) => reached.has(posKey({ x: pos.x + d.x, y: pos.y + d.y })));
}

/**
 * Unlock-aware BFS from playerStart: closed doors block until a reachable lever opens them or,
 * for non lever-only doors (unlocked, keyed, or pickable), the door itself is reached.
 */
function floodFillZone(zone) {
  const walls = new Set((zone.walls ?? []).map(posKey));
  const doors = zone.doors ?? [];
  const levers = zone.levers ?? [];
  const doorByPos = new Map(doors.map((d) => [posKey(d), d]));
  const openDoorIds = new Set(doors.filter((d) => d.isOpen).map((d) => d.id));
  let reached = new Set();
  let progress = true;
  while (progress) {
    progress = false;
    reached = new Set([posKey(zone.playerStart)]);
    const queue = [zone.playerStart];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const d of ORTHOGONAL) {
        const next = { x: cur.x + d.x, y: cur.y + d.y };
        const k = posKey(next);
        if (next.x < 0 || next.y < 0 || next.x >= zone.width || next.y >= zone.height) continue;
        if (walls.has(k) || reached.has(k)) continue;
        const door = doorByPos.get(k);
        if (door && !openDoorIds.has(door.id)) continue;
        reached.add(k);
        queue.push(next);
      }
    }
    for (const lever of levers) {
      if (!openDoorIds.has(lever.targetDoorId) && isInteractable(reached, lever)) {
        openDoorIds.add(lever.targetDoorId);
        progress = true;
      }
    }
    for (const door of doors) {
      if (openDoorIds.has(door.id)) continue;
      const leverOnly = door.locked && Boolean(door.linkedLeverId) && (door.lockDifficulty ?? 0) <= 0;
      if (!leverOnly && isInteractable(reached, door)) {
        openDoorIds.add(door.id);
        progress = true;
      }
    }
  }
  return reached;
}

/** Mirrors resolveNpcSpriteKey in src/render/sprites.ts for data-level spriteId values. */
function npcSpriteAssetKey(spriteId) {
  const clean = spriteId.trim().replace(/^\/+/, "").replace(/\.png$/i, "");
  if (clean === "elder" || clean === "magister_veylan") return "sprites/magister_veylan.png";
  if (
    clean === "faction_guard_order" ||
    clean === "faction_guard_frontier" ||
    clean === "faction_guard_rebel"
  ) {
    return `sprites/${clean}.png`;
  }
  if (
    clean === "forge_warden_automaton" ||
    clean === "hearth_ward_mastiff" ||
    clean === "pyre_reaver"
  ) {
    return `creatures/${clean}.png`;
  }
  return `npcs/${clean}.png`;
}

function assetExists(assetKey) {
  return fs.existsSync(path.join(ASSETS_DIR, assetKey));
}

/**
 * Zone graph invariants: every registered zone has an in-bounds, walkable, BFS-reachable primary
 * exit (plus every named exit), a data/transitions.json entry, a world-map node, and is reachable
 * from the campaign start zone through world-map neighbors and in-zone exits. NPC sprites (which
 * double as dialogue portraits) must resolve to PNGs on disk.
 */
function checkZoneInvariants(violations) {
  const indexPath = path.join(ZONES_DIR, "index.json");
  const transitionsPath = path.join(DATA_DIR, "transitions.json");
  const worldMapPath = path.join(DATA_DIR, "worldMap.json");
  if (![indexPath, transitionsPath, worldMapPath].every((p) => fs.existsSync(p))) {
    violations.push("zone invariants — data/zones/index.json, data/transitions.json, or data/worldMap.json is missing");
    return 0;
  }
  let zoneIds;
  let transitions;
  let worldMap;
  try {
    zoneIds = readJson(indexPath).zones ?? [];
    transitions = readJson(transitionsPath);
    worldMap = readJson(worldMapPath);
  } catch (error) {
    violations.push(`zone invariants — could not parse zone metadata: ${error.message}`);
    return 0;
  }

  const transitionZoneIds = new Set();
  for (const entry of Array.isArray(transitions) ? transitions : []) {
    if (transitionZoneIds.has(entry.zoneId)) {
      violations.push(`data/transitions.json — duplicate transition entry for zone "${entry.zoneId}"`);
    }
    transitionZoneIds.add(entry.zoneId);
    if (!zoneIds.includes(entry.zoneId)) {
      violations.push(`data/transitions.json — entry references unregistered zone "${entry.zoneId}"`);
    }
  }

  const nodes = Array.isArray(worldMap.nodes) ? worldMap.nodes : [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const adjacency = new Map(zoneIds.map((id) => [id, new Set()]));
  const link = (a, b) => {
    adjacency.get(a)?.add(b);
    adjacency.get(b)?.add(a);
  };
  for (const node of nodes) {
    for (const neighbor of node.neighbors ?? []) {
      if (!nodeById.has(neighbor)) {
        violations.push(`data/worldMap.json — node "${node.id}" lists unknown neighbor "${neighbor}"`);
        continue;
      }
      link(node.id, neighbor);
    }
  }

  let checked = 0;
  for (const zoneId of zoneIds) {
    const zonePath = path.join(ZONES_DIR, `${zoneId}.json`);
    if (!fs.existsSync(zonePath)) continue; // reported by checkZoneManifest
    let zone;
    try {
      zone = readJson(zonePath);
    } catch (error) {
      violations.push(`data/zones/${zoneId}.json — invalid JSON: ${error.message}`);
      continue;
    }
    checked++;
    const rel = `data/zones/${zoneId}.json`;
    const walls = new Set((zone.walls ?? []).map(posKey));
    const inBounds = (p) => p && p.x >= 0 && p.y >= 0 && p.x < zone.width && p.y < zone.height;

    if (!transitionZoneIds.has(zoneId)) {
      violations.push(`${rel} — zone has no data/transitions.json entry`);
    }
    if (!nodeById.has(zoneId)) {
      violations.push(`${rel} — zone has no data/worldMap.json node`);
    }
    if (!inBounds(zone.playerStart) || walls.has(posKey(zone.playerStart))) {
      violations.push(`${rel} — playerStart is out of bounds or on a wall`);
      continue;
    }

    const reached = floodFillZone(zone);
    if (!inBounds(zone.exitTile) || walls.has(posKey(zone.exitTile))) {
      violations.push(`${rel} — exitTile is out of bounds or on a wall`);
    } else if (!reached.has(posKey(zone.exitTile))) {
      violations.push(`${rel} — exitTile (${zone.exitTile.x}, ${zone.exitTile.y}) is unreachable from playerStart`);
    }
    for (const exit of zone.exits ?? []) {
      if (!zoneIds.includes(exit.targetZoneId)) {
        violations.push(`${rel} — exit "${exit.id}" targets unregistered zone "${exit.targetZoneId}"`);
      } else {
        link(zoneId, exit.targetZoneId);
      }
      if (!inBounds(exit) || walls.has(posKey(exit)) || !reached.has(posKey(exit))) {
        violations.push(`${rel} — exit "${exit.id}" at (${exit.x}, ${exit.y}) is blocked or unreachable`);
      }
    }

    for (const npc of zone.npcs ?? []) {
      if (typeof npc.spriteId === "string" && npc.spriteId.trim().length > 0) {
        const assetKey = npcSpriteAssetKey(npc.spriteId);
        if (!assetExists(assetKey)) {
          violations.push(`${rel} — NPC "${npc.id}" sprite/portrait "${assetKey}" is missing from public/assets/`);
        }
      }
    }
  }

  const start = worldMap.startZoneId;
  if (!zoneIds.includes(start)) {
    violations.push(`data/worldMap.json — startZoneId "${start}" is not a registered zone`);
  } else {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length > 0) {
      for (const next of adjacency.get(queue.shift()) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    for (const zoneId of zoneIds) {
      if (!seen.has(zoneId)) {
        violations.push(`data/zones/${zoneId}.json — zone is unreachable from start zone "${start}" via world-map links or exits`);
      }
    }
  }
  return checked;
}

/** Optional drop-in tile override maps in assetLoader.ts that fall back to procedural rendering. */
const OPTIONAL_ASSET_BLOCK_PATTERN =
  /export\s+const\s+OPTIONAL_(?:FLOOR|PROP)_TILE_KEYS\b[^=]*=\s*\{[\s\S]*?\};/g;

/** Epilogue art, manifest entries, and required render/UI asset literals must resolve to PNGs on disk. */
function checkArtReferences(violations) {
  let count = 0;
  const manifestPath = path.join(ASSETS_DIR, "manifest.json");
  if (fs.existsSync(manifestPath)) {
    const manifest = readJson(manifestPath);
    for (const key of Object.keys(manifest)) {
      count++;
      if (!assetExists(key)) {
        violations.push(`public/assets/manifest.json — entry "${key}" is missing from public/assets/`);
      }
    }
  }
  const epiloguePath = path.join(DATA_DIR, "epilogue.json");
  if (fs.existsSync(epiloguePath)) {
    const epilogue = readJson(epiloguePath);
    for (const [group, slides] of Object.entries(epilogue)) {
      for (const [slideId, slide] of Object.entries(slides ?? {})) {
        count++;
        if (typeof slide?.assetKey !== "string" || !assetExists(slide.assetKey)) {
          violations.push(`data/epilogue.json — ${group}.${slideId} assetKey "${slide?.assetKey}" is missing from public/assets/`);
        }
      }
    }
  }
  for (const filePath of [...listFiles(UI_DIR, ".ts"), ...listFiles(RENDER_DIR, ".ts")]) {
    const raw = fs.readFileSync(filePath, "utf8");
    const rel = relative(filePath);
    // Strip only explicit OPTIONAL_*_TILE_KEYS fallback blocks in assetLoader.ts; required keys stay enforced.
    const source =
      rel === "src/render/assetLoader.ts" ? raw.replace(OPTIONAL_ASSET_BLOCK_PATTERN, "") : raw;
    for (const match of source.matchAll(ASSET_LITERAL_PATTERN)) {
      count++;
      if (!assetExists(match[1])) {
        violations.push(`${rel} — asset reference "${match[1]}" is missing from public/assets/`);
      }
    }
  }
  return count;
}

function listTerminologyFiles() {
  const files = [];
  for (const target of TERMINOLOGY_SCAN_TARGETS) {
    const full = path.join(ROOT, target);
    if (!fs.existsSync(full)) continue;
    if (fs.statSync(full).isDirectory()) {
      for (const ext of TERMINOLOGY_EXTENSIONS) files.push(...listFiles(full, ext));
    } else {
      files.push(full);
    }
  }
  return [...new Set(files)].sort();
}

function checkLegacyTerminology(violations) {
  const files = listTerminologyFiles();
  for (const filePath of files) {
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const term of LEGACY_TERMS) {
        if (term.pattern.test(line)) {
          violations.push(
            `${relative(filePath)}:${index + 1} — retired term "${term.retired}" reintroduced (use "${term.replacement}")`
          );
        }
      }
    });
  }
  return files.length;
}

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const VALID_LIGHTING_MODES = new Set(["dungeon", "twilight", "overcast", "daylight"]);

function checkLightingCoverage(violations) {
  const indexPath = path.join(ZONES_DIR, "index.json");
  const lightingPath = path.join(DATA_DIR, "lighting.json");
  if (!fs.existsSync(lightingPath)) {
    violations.push("data/lighting.json — lighting preset file is missing");
    return 0;
  }
  if (!fs.existsSync(indexPath)) {
    return 0; // reported by checkZoneManifest
  }
  let zoneIds;
  let lightingEntries;
  try {
    zoneIds = readJson(indexPath).zones ?? [];
    lightingEntries = readJson(lightingPath);
  } catch (error) {
    violations.push(`data/lighting.json — invalid JSON: ${error.message}`);
    return 0;
  }
  if (!Array.isArray(lightingEntries)) {
    violations.push("data/lighting.json — root value must be an array of zone lighting presets");
    return 0;
  }

  const seen = new Set();
  for (const entry of lightingEntries) {
    const zid = typeof entry?.zoneId === "string" ? entry.zoneId.trim() : "";
    if (!zid) {
      violations.push("data/lighting.json — entry is missing a valid zoneId");
      continue;
    }
    if (seen.has(zid)) {
      violations.push(`data/lighting.json — duplicate lighting preset for zone "${zid}"`);
      continue;
    }
    seen.add(zid);
    if (!zoneIds.includes(zid)) {
      violations.push(`data/lighting.json — preset references unregistered zone "${zid}"`);
    }
    if (typeof entry.lightingMode !== "string" || !VALID_LIGHTING_MODES.has(entry.lightingMode)) {
      violations.push(
        `data/lighting.json — zone "${zid}" lightingMode must be "dungeon", "twilight", "overcast", or "daylight"`
      );
    }
    if (typeof entry.ambientTint !== "string" || !HEX_COLOR_PATTERN.test(entry.ambientTint)) {
      violations.push(`data/lighting.json — zone "${zid}" ambientTint must be a #RRGGBB hex color`);
    }
    if (
      typeof entry.darknessOpacity !== "number" ||
      !Number.isFinite(entry.darknessOpacity) ||
      entry.darknessOpacity < 0 ||
      entry.darknessOpacity > 0.9
    ) {
      violations.push(`data/lighting.json — zone "${zid}" darknessOpacity must be between 0 and 0.9`);
    }
  }

  for (const zoneId of zoneIds) {
    if (!seen.has(zoneId)) {
      violations.push(`data/lighting.json — missing lighting preset for registered zone "${zoneId}"`);
    }
  }
  return seen.size;
}

function checkAudioManifest(violations) {
  const indexPath = path.join(ZONES_DIR, "index.json");
  const audioPath = path.join(DATA_DIR, "audio.json");
  if (!fs.existsSync(audioPath)) {
    violations.push("data/audio.json — audio manifest file is missing");
    return { sfxPaths: 0, ambienceZones: 0 };
  }
  if (!fs.existsSync(indexPath)) {
    return { sfxPaths: 0, ambienceZones: 0 };
  }

  let zoneIds;
  let audioManifest;
  try {
    zoneIds = readJson(indexPath).zones ?? [];
    audioManifest = readJson(audioPath);
  } catch (error) {
    violations.push(`data/audio.json — invalid JSON: ${error.message}`);
    return { sfxPaths: 0, ambienceZones: 0 };
  }

  const publicDir = path.join(ROOT, "public");
  let sfxPaths = 0;
  const sfxEntries = audioManifest?.sfx ?? {};
  for (const [cueId, cue] of Object.entries(sfxEntries)) {
    const files = Array.isArray(cue?.files) ? cue.files : [];
    if (files.length === 0) {
      violations.push(`data/audio.json — sfx.${cueId} must list at least one audio file`);
      continue;
    }
    for (const relFile of files) {
      sfxPaths++;
      if (typeof relFile !== "string" || !fs.existsSync(path.join(publicDir, relFile))) {
        violations.push(`data/audio.json — sfx.${cueId} file "${relFile}" is missing under public/`);
      }
    }
  }

  const ambienceEntries = audioManifest?.ambience ?? {};
  const mappedZones = new Set();
  for (const [zoneId, entry] of Object.entries(ambienceEntries)) {
    mappedZones.add(zoneId);
    if (!zoneIds.includes(zoneId)) {
      violations.push(`data/audio.json — ambience references unregistered zone "${zoneId}"`);
    }
    const relFile = entry?.file;
    if (typeof relFile !== "string" || !fs.existsSync(path.join(publicDir, relFile))) {
      violations.push(`data/audio.json — ambience.${zoneId} file "${relFile}" is missing under public/`);
    }
  }

  for (const zoneId of zoneIds) {
    if (!mappedZones.has(zoneId)) {
      violations.push(`data/audio.json — missing ambience mapping for registered zone "${zoneId}"`);
    }
  }

  return { sfxPaths, ambienceZones: mappedZones.size };
}

const VALID_ANIMATION_STATES = new Set(["idle", "walk", "attack", "cast", "hit", "death"]);

function checkAnimationRegistry(violations) {
  const animPath = path.join(DATA_DIR, "animations.json");
  if (!fs.existsSync(animPath)) {
    violations.push("data/animations.json — animation registry file is missing");
    return { entities: 0, clips: 0 };
  }
  let registry;
  try {
    registry = readJson(animPath);
  } catch (error) {
    violations.push(`data/animations.json — invalid JSON: ${error.message}`);
    return { entities: 0, clips: 0 };
  }

  const publicDir = path.join(ROOT, "public");
  const entities = registry?.entities ?? {};
  let entityCount = 0;
  let clipCount = 0;
  for (const [entityKey, entry] of Object.entries(entities)) {
    entityCount++;
    const states = entry?.states ?? {};
    const stateEntries = Object.entries(states);
    if (stateEntries.length === 0) {
      violations.push(`data/animations.json — entity "${entityKey}" must define at least one clip state`);
      continue;
    }
    for (const [stateName, clip] of stateEntries) {
      if (!VALID_ANIMATION_STATES.has(stateName)) {
        violations.push(`data/animations.json — entity "${entityKey}" has invalid animation state "${stateName}"`);
        continue;
      }
      clipCount++;
      const sheet = clip?.sheet;
      if (typeof sheet !== "string" || !fs.existsSync(path.join(publicDir, sheet))) {
        violations.push(`data/animations.json — ${entityKey}.${stateName} sheet "${sheet}" is missing under public/`);
      }
      if (!Number.isInteger(clip?.frameWidth) || clip.frameWidth < 1) {
        violations.push(`data/animations.json — ${entityKey}.${stateName} frameWidth must be a positive integer`);
      }
      if (!Number.isInteger(clip?.frameHeight) || clip.frameHeight < 1) {
        violations.push(`data/animations.json — ${entityKey}.${stateName} frameHeight must be a positive integer`);
      }
      if (typeof clip?.fps !== "number" || !Number.isFinite(clip.fps) || clip.fps <= 0) {
        violations.push(`data/animations.json — ${entityKey}.${stateName} fps must be a positive number`);
      }
    }
  }
  return { entities: entityCount, clips: clipCount };
}

function checkChangelogVersionSync(violations) {
  const pkgPath = path.join(ROOT, "package.json");
  const changelogPath = path.join(ROOT, "CHANGELOG.md");
  if (!fs.existsSync(pkgPath) || !fs.existsSync(changelogPath)) {
    violations.push("package.json or CHANGELOG.md is missing");
    return null;
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const version = typeof pkg.version === "string" ? pkg.version.trim() : "";
  if (!version) {
    violations.push("package.json: version is empty or invalid");
    return null;
  }
  const changelog = fs.readFileSync(changelogPath, "utf8");
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headingPattern = new RegExp(`^##\\s+\\[?${escaped}\\]?(?:\\s|$)`, "m");
  if (!headingPattern.test(changelog)) {
    violations.push(
      `CHANGELOG.md — missing release heading for package.json version "${version}" (expected "## [${version}]")`
    );
  }
  return version;
}

const violations = [];
const coreCount = scanDirectory(CORE_DIR, ".ts", CORE_FORBIDDEN, violations);
const uiCount = scanDirectory(UI_DIR, ".ts", UI_FORBIDDEN, violations);
const dataCount = checkJsonNoBom(DATA_DIR, violations);
const zoneCount = checkZoneManifest(violations);
const mapCount = checkJsonNoBom(MAPS_DIR, violations, ".tmj");
const invariantZoneCount = checkZoneInvariants(violations);
const lightingZoneCount = checkLightingCoverage(violations);
const audioCounts = checkAudioManifest(violations);
const animCounts = checkAnimationRegistry(violations);
const artCount = checkArtReferences(violations);
const terminologyCount = checkLegacyTerminology(violations);
const version = checkChangelogVersionSync(violations);

if (violations.length > 0) {
  console.error("Hygiene check failed:");
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log(
  `Hygiene check passed (v${version}, ${coreCount} src/core files, ${uiCount} src/ui files, ${dataCount} data JSON files incl. ${zoneCount} data/zones/*.json zones, ${mapCount} maps/*.tmj sources).`,
);
console.log(
  `Invariant guards passed (${invariantZoneCount} zones with reachable exits, transitions, world-map links & NPC art; ${lightingZoneCount}/${invariantZoneCount} zone lighting presets; ${audioCounts.sfxPaths} audio SFX refs & ${audioCounts.ambienceZones}/${invariantZoneCount} zone ambience beds; ${animCounts.entities} animated entities / ${animCounts.clips} clips; ${artCount} art references; ${terminologyCount} files free of retired terminology).`,
);
