#!/usr/bin/env node
/**
 * Tiled (https://www.mapeditor.org/) isometric JSON map importer for Ashen Covenant.
 *
 *   npm run import:tiled -- <input.tmj|input.json> <zoneId> [--dry-run]
 *
 * Converts a Tiled isometric map into a zone definition, validates it against the game's Zod
 * `ZoneDefinitionSchema`, writes `data/zones/<zoneId>.json` (UTF-8, no BOM) and registers the
 * zone in `data/zones/index.json`.
 *
 * ── Supported Tiled input ──────────────────────────────────────────────────────────────────
 *  Map:     orientation "isometric", finite (`infinite: false`), CSV/array tile data only.
 *           Optional map properties: `name`, `description`, `theme`
 *           ("foundry_interior" | "historic_daylight").
 *  Tileset: exactly one tileset named `ashen_terrain` (embedded, or external `ashen_terrain.tsx`
 *           / `.tsj` / `.json`). GIDs are resolved as `localId = gid - firstgid` (flip flags are
 *           masked off) and mapped through TERRAIN_TILE_MAP below.
 *  Tile layers (type "tilelayer"):
 *    ground  floor / surface tiles (local ids 0–4). GID 0 = plain floor.
 *    walls   wall tiles (local id 5). GID 0 = no wall.
 *    props   decorative props (local ids 6–8). GID 0 = no prop.
 *  Object layers (type "objectgroup") — tile position = floor(center / tileheight) on both axes
 *  (Tiled stores isometric object coordinates in tileheight-sized "pixel" units):
 *    spawns   objects with class/type (or name) `player_start` and `exit` — exactly one each.
 *    npcs     name = display name; properties: id, title, dialogueId.
 *    chests   name = label; properties: id, gold?, loot? ("itemId:qty, itemId"), flagId?, label?.
 *    enemies  name = display name; properties: id, hp, maxHp?, maxAp, initiative?, armor?,
 *             accuracy?, evasion?, critChance?, critMultiplier?, aggroRadius?,
 *             patrolRoute? ("x,y;x,y"), attackType, attackDamage, attackRange,
 *             attackApCost?, ignoresWalls?, attackStatusKind? ("acid"|"stun"|"snare"),
 *             attackStatusDuration?, attackStatusDamage?, attackStatusArmorReduction?,
 *             attackStatusChance?.
 *    doors    name = display name; properties: id, locked?, lockDifficulty?, linkedLeverId?,
 *             keyItemId?, isOpen?.
 *    levers   name = display name; properties: id, targetDoorId, pulled?.
 *    traps    name = display name; properties: id, armed?, detected?, disarmDifficulty?,
 *             detectDifficulty?, damage?, effect? ("burn" | "poison" | "snare" | "blast").
 *    forges   name = display name; properties: id.
 *
 * Fails fast (TiledImportError) on: non-isometric/infinite maps, missing player spawn or exit,
 * unknown tile GIDs or tilesets, tiles placed on the wrong layer, unknown layers/properties,
 * out-of-bounds objects, entities on walls, duplicate ids, and Zod schema failures.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import {
  NpcRoleSchema,
  NpcTownRoutineSchema,
  NpcTrainerConfigSchema,
  TacticalStatusKindSchema,
  TrapEffectSchema,
  ZoneDefinitionSchema,
  ZoneLightingSchema,
  ZoneThemeSchema,
} from "../src/core/zoneSchema.ts";

export const TERRAIN_TILESET_NAME = "ashen_terrain";

/** Local tile id (gid - firstgid) → zone semantics. Keep in sync with maps/README.md. */
export const TERRAIN_TILE_MAP = Object.freeze({
  0: Object.freeze({ layer: "ground", kind: "floor" }),
  1: Object.freeze({ layer: "ground", kind: "surface", surface: "cobblestone" }),
  2: Object.freeze({ layer: "ground", kind: "surface", surface: "flagstone" }),
  3: Object.freeze({ layer: "ground", kind: "surface", surface: "ash" }),
  4: Object.freeze({ layer: "ground", kind: "surface", surface: "water" }),
  5: Object.freeze({ layer: "walls", kind: "wall" }),
  6: Object.freeze({ layer: "props", kind: "prop", prop: "brazier" }),
  7: Object.freeze({ layer: "props", kind: "prop", prop: "pillar" }),
  8: Object.freeze({ layer: "props", kind: "prop", prop: "doorway" }),
  9: Object.freeze({ layer: "ground", kind: "surface", surface: "grass" }),
  10: Object.freeze({ layer: "ground", kind: "surface", surface: "dirt_road" }),
  11: Object.freeze({ layer: "walls", kind: "wall", wallProp: "ruined_wall" }),
  12: Object.freeze({ layer: "walls", kind: "wall", wallProp: "timber_wall" }),
  13: Object.freeze({ layer: "props", kind: "prop", prop: "ash_tree" }),
  14: Object.freeze({ layer: "props", kind: "prop", prop: "boulder" }),
  15: Object.freeze({ layer: "props", kind: "prop", prop: "market_stall" }),
  16: Object.freeze({ layer: "props", kind: "prop", prop: "bonfire" }),
  17: Object.freeze({ layer: "props", kind: "prop", prop: "supply_crates" }),
  18: Object.freeze({ layer: "props", kind: "prop", prop: "town_gate" }),
  19: Object.freeze({ layer: "props", kind: "prop", prop: "faction_banner_order" }),
  20: Object.freeze({ layer: "props", kind: "prop", prop: "faction_banner_frontier" }),
  21: Object.freeze({ layer: "props", kind: "prop", prop: "faction_banner_rebel" }),
});

export const SUPPORTED_TILE_LAYERS = Object.freeze(["ground", "walls", "props"]);
export const SUPPORTED_OBJECT_LAYERS = Object.freeze([
  "spawns",
  "exits",
  "npcs",
  "chests",
  "enemies",
  "doors",
  "levers",
  "traps",
  "forges",
]);

const GID_FLAG_MASK = 0x1fffffff;
const ZONE_ID_PATTERN = /^[a-z0-9_]+$/;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

export class TiledImportError extends Error {
  constructor(message) {
    super(message);
    this.name = "TiledImportError";
  }
}

// ── Tiled JSON schema (subset we consume; unknown Tiled metadata keys are ignored) ──────────

const TiledPropertySchema = z.object({
  name: z.string().min(1),
  type: z.string().optional(),
  value: z.unknown(),
});

const TiledObjectSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().default(""),
  type: z.string().optional(),
  class: z.string().optional(),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(0).default(0),
  height: z.number().finite().min(0).default(0),
  properties: z.array(TiledPropertySchema).default([]),
});

const TiledTileLayerSchema = z.object({
  type: z.literal("tilelayer"),
  name: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  encoding: z.literal("csv").optional(),
  compression: z.literal("", { message: "Compressed tile layers are not supported" }).optional(),
  data: z.array(z.number().int().min(0), {
    message: "Tile layer data must be a CSV/numeric GID array (base64 encoding is not supported)",
  }),
});

const TiledObjectLayerSchema = z.object({
  type: z.literal("objectgroup"),
  name: z.string().min(1),
  objects: z.array(TiledObjectSchema).default([]),
});

const TiledLayerSchema = z.discriminatedUnion("type", [
  TiledTileLayerSchema,
  TiledObjectLayerSchema,
]);

const TiledTilesetSchema = z.object({
  firstgid: z.number().int().min(1),
  name: z.string().optional(),
  source: z.string().optional(),
  tilecount: z.number().int().min(0).optional(),
});

export const TiledMapSchema = z.object({
  orientation: z.literal("isometric", {
    message: 'Only isometric Tiled maps are supported (orientation must be "isometric")',
  }),
  infinite: z.literal(false, { message: "Infinite Tiled maps are not supported" }).optional(),
  width: z.number().int().min(3),
  height: z.number().int().min(3),
  tilewidth: z.number().int().positive(),
  tileheight: z.number().int().positive(),
  properties: z.array(TiledPropertySchema).default([]),
  tilesets: z.array(TiledTilesetSchema).min(1),
  layers: z.array(TiledLayerSchema).min(1),
});

// ── Helpers ──────────────────────────────────────────────────────────────────────────────

function formatZodIssues(error) {
  return error.issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join(".") : "(root)"}: ${issue.message}`)
    .join("; ");
}

function propertiesToRecord(properties, context) {
  const record = {};
  for (const property of properties) {
    if (Object.hasOwn(record, property.name)) {
      throw new TiledImportError(`${context}: duplicate property "${property.name}"`);
    }
    record[property.name] = property.value;
  }
  return record;
}

function assertKnownProperties(record, allowed, context) {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      throw new TiledImportError(
        `${context}: unknown property "${key}" (allowed: ${allowed.join(", ")})`
      );
    }
  }
}

function tilesetName(tileset) {
  if (tileset.name) return tileset.name;
  if (tileset.source) return path.basename(tileset.source).replace(/\.(tsx|tsj|json)$/i, "");
  return "";
}

function resolveTile(gid, tilesets, context) {
  const rawGid = gid & GID_FLAG_MASK;
  if (rawGid === 0) return null;
  let owner = null;
  for (const tileset of tilesets) {
    if (tileset.firstgid <= rawGid && (!owner || tileset.firstgid > owner.firstgid)) {
      owner = tileset;
    }
  }
  if (!owner) {
    throw new TiledImportError(`${context}: unknown tile GID ${rawGid} (no tileset covers it)`);
  }
  const name = tilesetName(owner);
  if (name !== TERRAIN_TILESET_NAME) {
    throw new TiledImportError(
      `${context}: tile GID ${rawGid} belongs to unsupported tileset "${name}" (expected "${TERRAIN_TILESET_NAME}")`
    );
  }
  const localId = rawGid - owner.firstgid;
  const tile = Object.hasOwn(TERRAIN_TILE_MAP, localId) ? TERRAIN_TILE_MAP[localId] : undefined;
  if (!tile || (owner.tilecount !== undefined && localId >= owner.tilecount)) {
    throw new TiledImportError(
      `${context}: unknown tile GID ${rawGid} (local id ${localId} has no terrain/prop mapping)`
    );
  }
  return tile;
}

function objectToTile(object, map, context) {
  const centerX = object.x + object.width / 2;
  const centerY = object.y + object.height / 2;
  const position = {
    x: Math.floor(centerX / map.tileheight),
    y: Math.floor(centerY / map.tileheight),
  };
  if (
    centerX < 0 ||
    centerY < 0 ||
    position.x < 0 ||
    position.y < 0 ||
    position.x >= map.width ||
    position.y >= map.height
  ) {
    throw new TiledImportError(
      `${context} is out of bounds at tile (${position.x}, ${position.y}) for a ${map.width}x${map.height} map`
    );
  }
  return position;
}

function objectClass(object) {
  return (object.class || object.type || object.name || "").trim();
}

function requireString(record, key, context) {
  const value = record[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TiledImportError(`${context}: missing required string property "${key}"`);
  }
  return value.trim();
}

function optionalNumber(record, key, context) {
  if (!Object.hasOwn(record, key)) return undefined;
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TiledImportError(`${context}: property "${key}" must be a number`);
  }
  return value;
}

function requireNumber(record, key, context) {
  const value = optionalNumber(record, key, context);
  if (value === undefined) {
    throw new TiledImportError(`${context}: missing required number property "${key}"`);
  }
  return value;
}

function optionalBoolean(record, key, context) {
  if (!Object.hasOwn(record, key)) return undefined;
  const value = record[key];
  if (typeof value !== "boolean") {
    throw new TiledImportError(`${context}: property "${key}" must be a bool`);
  }
  return value;
}

function optionalString(record, key, context) {
  if (!Object.hasOwn(record, key)) return undefined;
  const value = record[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TiledImportError(`${context}: property "${key}" must be a non-empty string`);
  }
  return value.trim();
}

function parseLoot(value, context) {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new TiledImportError(`${context}: property "loot" must be a string like "itemId:2, itemId"`);
  }
  const entries = value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^([a-z0-9_]+)(?::(\d+))?$/);
      if (!match) {
        throw new TiledImportError(`${context}: invalid loot entry "${part}" (expected "itemId" or "itemId:qty")`);
      }
      return { itemId: match[1], quantity: match[2] ? Number(match[2]) : 1 };
    });
  return entries.length > 0 ? entries : undefined;
}

function parseWaypointRoute(value, map, wallKeys, context, propName = "patrolRoute") {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TiledImportError(
      `${context}: property "${propName}" must be a non-empty string like "x,y;x,y"`
    );
  }
  const parts = value.split(";");
  const waypoints = [];
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].trim();
    const match = raw.match(/^(\d+)\s*,\s*(\d+)$/);
    if (!match) {
      throw new TiledImportError(
        `${context}: invalid ${propName} waypoint "${raw}" at index ${i} (expected "x,y;x,y")`
      );
    }
    const wp = { x: Number(match[1]), y: Number(match[2]) };
    if (wp.x < 0 || wp.y < 0 || wp.x >= map.width || wp.y >= map.height) {
      throw new TiledImportError(
        `${context}: ${propName} waypoint (${wp.x}, ${wp.y}) is out of bounds for a ${map.width}x${map.height} map`
      );
    }
    if (wallKeys.has(posKey(wp))) {
      throw new TiledImportError(
        `${context}: ${propName} waypoint (${wp.x}, ${wp.y}) is placed on a wall`
      );
    }
    waypoints.push(wp);
  }
  return waypoints.length > 0 ? waypoints : undefined;
}

function parseNpcBarks(value, context) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TiledImportError(
      `${context}: property "barks" must be a non-empty pipe-separated string like "Line 1|Line 2"`
    );
  }
  const lines = value
    .split("|")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) {
    throw new TiledImportError(
      `${context}: property "barks" must contain at least one non-empty line`
    );
  }
  return lines;
}

function parseTrainerSkills(value, context) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TiledImportError(
      `${context}: property "trainerSkills" must be a non-empty JSON string describing trainer skills`
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    throw new TiledImportError(
      `${context}: invalid trainerSkills JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const normalized = Array.isArray(parsed) ? { skills: parsed } : parsed;
  const validated = NpcTrainerConfigSchema.safeParse(normalized);
  if (!validated.success) {
    throw new TiledImportError(
      `${context}: invalid trainerSkills schema: ${formatZodIssues(validated.error)}`
    );
  }
  return validated.data;
}

function posKey(position) {
  return `${position.x},${position.y}`;
}

// ── Conversion ───────────────────────────────────────────────────────────────────────────

/**
 * Pure conversion of a parsed Tiled isometric map into a validated zone definition.
 * @param {unknown} tiledJson Parsed Tiled map JSON.
 * @param {{ zoneId: string, name?: string, description?: string, theme?: string }} options
 * @returns {import("../src/core/zoneSchema.ts").ZoneDefinition}
 */
export function convertTiledMapToZone(tiledJson, options) {
  const zoneId = options?.zoneId;
  if (typeof zoneId !== "string" || !ZONE_ID_PATTERN.test(zoneId)) {
    throw new TiledImportError(
      `Invalid zoneId ${JSON.stringify(zoneId)} (must be lowercase snake_case: a-z, 0-9, _)`
    );
  }

  const parsed = TiledMapSchema.safeParse(tiledJson);
  if (!parsed.success) {
    throw new TiledImportError(`Invalid Tiled map: ${formatZodIssues(parsed.error)}`);
  }
  const map = parsed.data;
  const mapProps = propertiesToRecord(map.properties, "Map properties");
  assertKnownProperties(
    mapProps,
    ["name", "description", "theme", "isTown", "lighting", "controllingFactionId"],
    "Map properties"
  );

  const seenLayerNames = new Set();
  const tileLayers = {};
  const objectLayers = {};
  for (const layer of map.layers) {
    if (seenLayerNames.has(layer.name)) {
      throw new TiledImportError(`Duplicate layer name "${layer.name}"`);
    }
    seenLayerNames.add(layer.name);
    if (layer.type === "tilelayer") {
      if (!SUPPORTED_TILE_LAYERS.includes(layer.name)) {
        throw new TiledImportError(
          `Unknown tile layer "${layer.name}" (supported: ${SUPPORTED_TILE_LAYERS.join(", ")})`
        );
      }
      if (layer.width !== map.width || layer.height !== map.height) {
        throw new TiledImportError(
          `Tile layer "${layer.name}" is ${layer.width}x${layer.height} but the map is ${map.width}x${map.height}`
        );
      }
      if (layer.data.length !== map.width * map.height) {
        throw new TiledImportError(
          `Tile layer "${layer.name}" has ${layer.data.length} tiles; expected ${map.width * map.height}`
        );
      }
      tileLayers[layer.name] = layer;
    } else {
      if (!SUPPORTED_OBJECT_LAYERS.includes(layer.name)) {
        throw new TiledImportError(
          `Unknown object layer "${layer.name}" (supported: ${SUPPORTED_OBJECT_LAYERS.join(", ")})`
        );
      }
      objectLayers[layer.name] = layer;
    }
  }
  if (!tileLayers.ground) {
    throw new TiledImportError('Missing required tile layer "ground"');
  }
  if (!objectLayers.spawns) {
    throw new TiledImportError('Missing required object layer "spawns" (player spawn and exit)');
  }

  // Tile layers → walls / surfaces / props (row-major order).
  const walls = [];
  const wallKeys = new Set();
  const surfaces = [];
  const props = [];
  for (const layerName of SUPPORTED_TILE_LAYERS) {
    const layer = tileLayers[layerName];
    if (!layer) continue;
    for (let index = 0; index < layer.data.length; index++) {
      const x = index % map.width;
      const y = Math.floor(index / map.width);
      const context = `Layer "${layerName}" tile (${x}, ${y})`;
      const tile = resolveTile(layer.data[index], map.tilesets, context);
      if (!tile) continue;
      if (tile.layer !== layerName) {
        throw new TiledImportError(
          `${context}: ${tile.kind} tile (${tile.surface ?? tile.prop ?? tile.kind}) belongs on the "${tile.layer}" layer`
        );
      }
      if (tile.kind === "surface") {
        surfaces.push({ x, y, surface: tile.surface });
      } else if (tile.kind === "wall") {
        walls.push({ x, y });
        wallKeys.add(posKey({ x, y }));
        if (tile.wallProp) {
          props.push({
            id: `${zoneId}_${tile.wallProp}_${x}_${y}`,
            type: tile.wallProp,
            position: { x, y },
          });
        }
      } else if (tile.kind === "prop") {
        props.push({ id: `${zoneId}_${tile.prop}_${x}_${y}`, type: tile.prop, position: { x, y } });
      }
    }
  }

  const assertWalkable = (position, context) => {
    if (wallKeys.has(posKey(position))) {
      throw new TiledImportError(`${context} at (${position.x}, ${position.y}) is placed on a wall`);
    }
  };

  // spawns
  let playerStart = null;
  let exitTile = null;
  const namedSpawns = {};
  for (const object of objectLayers.spawns.objects) {
    const kind = objectClass(object);
    const context = `Spawn object ${JSON.stringify(object.name || kind)}`;
    const position = objectToTile(object, map, context);
    if (kind === "player_start") {
      if (playerStart) throw new TiledImportError("Multiple player_start objects in layer \"spawns\"");
      assertWalkable(position, "Player spawn");
      playerStart = position;
    } else if (kind === "exit") {
      if (exitTile) throw new TiledImportError("Multiple exit objects in layer \"spawns\"");
      assertWalkable(position, "Exit tile");
      exitTile = position;
    } else if (kind === "spawn") {
      const record = propertiesToRecord(object.properties, context);
      assertKnownProperties(record, ["id", "spawnId"], context);
      const spawnId =
        optionalString(record, "id", context) ??
        optionalString(record, "spawnId", context) ??
        object.name.trim();
      if (!spawnId) {
        throw new TiledImportError(
          `${context}: named spawn requires an "id" property or object name`
        );
      }
      if (Object.hasOwn(namedSpawns, spawnId)) {
        throw new TiledImportError(`Duplicate named spawn "${spawnId}" in layer "spawns"`);
      }
      assertWalkable(position, `Named spawn "${spawnId}"`);
      namedSpawns[spawnId] = position;
    } else {
      throw new TiledImportError(
        `${context}: unknown spawn class "${kind}" (expected "player_start", "exit", or "spawn")`
      );
    }
  }
  if (!playerStart) {
    throw new TiledImportError('Missing player spawn: add a "player_start" object to the "spawns" layer');
  }

  // exits (multi-exit portals)
  const exits = [];
  const exitProps = ["id", "targetZoneId", "targetSpawnId", "requiresFlag"];
  for (const object of objectLayers.exits?.objects ?? []) {
    const context = `Exit object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, exitProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: exit objects need a name`);
    const exit = {
      id: requireString(record, "id", context),
      name: object.name.trim(),
      x: position.x,
      y: position.y,
      targetZoneId: requireString(record, "targetZoneId", context),
    };
    const targetSpawnId = optionalString(record, "targetSpawnId", context);
    if (targetSpawnId !== undefined) exit.targetSpawnId = targetSpawnId;
    const requiresFlag = optionalString(record, "requiresFlag", context);
    if (requiresFlag !== undefined) exit.requiresFlag = requiresFlag;
    exits.push(exit);
  }
  if (!exitTile && exits.length > 0) {
    exitTile = { x: exits[0].x, y: exits[0].y };
  }
  if (!exitTile) {
    throw new TiledImportError('Missing exit: add an "exit" object to the "spawns" layer');
  }

  // npcs
  const npcProps = [
    "id",
    "title",
    "dialogueId",
    "factionId",
    "role",
    "spriteId",
    "townRoutine",
    "pauseTurns",
    "wanderRadius",
    "barks",
    "trainerSkills",
  ];
  const npcs = [];
  for (const object of objectLayers.npcs?.objects ?? []) {
    const context = `NPC object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, npcProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: NPC objects need a name`);
    const npc = {
      id: requireString(record, "id", context),
      name: object.name.trim(),
      title: requireString(record, "title", context),
      position,
      dialogueId: requireString(record, "dialogueId", context),
    };
    const factionId = optionalString(record, "factionId", context);
    if (factionId !== undefined) npc.factionId = factionId;
    const roleRaw = optionalString(record, "role", context);
    if (roleRaw !== undefined) {
      const roleCheck = NpcRoleSchema.safeParse(roleRaw);
      if (!roleCheck.success) {
        throw new TiledImportError(
          `${context}: invalid role "${roleRaw}" (expected blacksmith, merchant, trainer, guard, envoy, townsfolk, or elder)`
        );
      }
      npc.role = roleCheck.data;
    }
    const spriteId = optionalString(record, "spriteId", context);
    if (spriteId !== undefined) npc.spriteId = spriteId;

    const pauseTurns = optionalNumber(record, "pauseTurns", context);
    if (pauseTurns !== undefined) {
      if (!Number.isInteger(pauseTurns) || pauseTurns < 0) {
        throw new TiledImportError(
          `${context}: property "pauseTurns" must be an integer >= 0`
        );
      }
      if (!Object.hasOwn(record, "townRoutine")) {
        throw new TiledImportError(
          `${context}: property "pauseTurns" requires "townRoutine" to be set`
        );
      }
    }
    if (Object.hasOwn(record, "townRoutine")) {
      const waypoints = parseWaypointRoute(
        record.townRoutine,
        map,
        wallKeys,
        context,
        "townRoutine"
      );
      const routineCheck = NpcTownRoutineSchema.safeParse({
        waypoints,
        ...(pauseTurns !== undefined ? { pauseTurns } : {}),
      });
      if (!routineCheck.success) {
        throw new TiledImportError(
          `${context}: invalid townRoutine schema: ${formatZodIssues(routineCheck.error)}`
        );
      }
      npc.townRoutine = routineCheck.data;
    }

    const wanderRadius = optionalNumber(record, "wanderRadius", context);
    if (wanderRadius !== undefined) {
      if (!Number.isInteger(wanderRadius) || wanderRadius < 0) {
        throw new TiledImportError(
          `${context}: property "wanderRadius" must be an integer >= 0`
        );
      }
      npc.wanderRadius = wanderRadius;
    }

    if (Object.hasOwn(record, "barks")) {
      npc.barks = parseNpcBarks(record.barks, context);
    }

    const trainer = parseTrainerSkills(record.trainerSkills, context);
    if (trainer) npc.trainer = trainer;
    npcs.push(npc);
  }

  // chests → chest props
  for (const object of objectLayers.chests?.objects ?? []) {
    const context = `Chest object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(
      record,
      ["id", "label", "loreNote", "gold", "loot", "flagId", "isOwned", "ownerFaction"],
      context
    );
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    const id = requireString(record, "id", context);
    const label = typeof record.label === "string" && record.label.trim() ? record.label.trim() : object.name.trim();
    const chest = {
      id,
      type: "chest",
      position,
      flagId: typeof record.flagId === "string" && record.flagId.trim() ? record.flagId.trim() : `chest_opened_${id}`,
    };
    if (label) chest.label = label;
    const loreNote = optionalString(record, "loreNote", context);
    if (loreNote !== undefined) chest.loreNote = loreNote;
    const gold = optionalNumber(record, "gold", context);
    if (gold !== undefined) chest.gold = gold;
    const loot = parseLoot(record.loot, context);
    if (loot) chest.loot = loot;
    const isOwned = optionalBoolean(record, "isOwned", context);
    if (isOwned !== undefined) chest.isOwned = isOwned;
    const ownerFaction = optionalString(record, "ownerFaction", context);
    if (ownerFaction !== undefined) chest.ownerFaction = ownerFaction;
    props.push(chest);
  }

  // enemies
  const enemyProps = [
    "id", "hp", "maxHp", "maxAp", "initiative", "armor", "accuracy", "evasion", "critChance",
    "critMultiplier", "aggroRadius", "patrolRoute", "attackType", "attackDamage", "attackRange",
    "attackApCost", "ignoresWalls", "attackStatusKind", "attackStatusDuration",
    "attackStatusDamage", "attackStatusArmorReduction", "attackStatusChance",
  ];
  const enemies = [];
  for (const object of objectLayers.enemies?.objects ?? []) {
    const context = `Enemy object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, enemyProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: enemy objects need a name`);
    const hp = requireNumber(record, "hp", context);
    const attack = {
      type: requireString(record, "attackType", context),
      damage: requireString(record, "attackDamage", context),
      range: requireNumber(record, "attackRange", context),
    };
    const apCost = optionalNumber(record, "attackApCost", context);
    if (apCost !== undefined) attack.apCost = apCost;
    if (Object.hasOwn(record, "ignoresWalls")) {
      if (typeof record.ignoresWalls !== "boolean") {
        throw new TiledImportError(`${context}: property "ignoresWalls" must be a bool`);
      }
      attack.ignoresWalls = record.ignoresWalls;
    }
    const statusKindRaw = optionalString(record, "attackStatusKind", context);
    if (statusKindRaw !== undefined) {
      const kindCheck = TacticalStatusKindSchema.safeParse(statusKindRaw);
      if (!kindCheck.success) {
        throw new TiledImportError(
          `${context}: invalid attackStatusKind "${statusKindRaw}" (expected acid, stun, or snare)`
        );
      }
      const statusEffect = { kind: kindCheck.data };
      const durationRounds = optionalNumber(record, "attackStatusDuration", context);
      if (durationRounds !== undefined) statusEffect.durationRounds = durationRounds;
      const damagePerTurn = optionalNumber(record, "attackStatusDamage", context);
      if (damagePerTurn !== undefined) statusEffect.damagePerTurn = damagePerTurn;
      const armorReduction = optionalNumber(record, "attackStatusArmorReduction", context);
      if (armorReduction !== undefined) statusEffect.armorReduction = armorReduction;
      const chance = optionalNumber(record, "attackStatusChance", context);
      if (chance !== undefined) statusEffect.chance = chance;
      attack.statusEffect = statusEffect;
    }
    const enemy = {
      id: requireString(record, "id", context),
      name: object.name.trim(),
      position,
      hp,
      maxHp: optionalNumber(record, "maxHp", context) ?? hp,
      maxAp: requireNumber(record, "maxAp", context),
    };
    for (const key of ["initiative", "armor", "accuracy", "evasion", "critChance", "critMultiplier"]) {
      const value = optionalNumber(record, key, context);
      if (value !== undefined) enemy[key] = value;
    }
    const aggroRadius = optionalNumber(record, "aggroRadius", context);
    if (aggroRadius !== undefined) {
      if (!Number.isInteger(aggroRadius) || aggroRadius < 1) {
        throw new TiledImportError(`${context}: property "aggroRadius" must be an integer >= 1`);
      }
      enemy.aggroRadius = aggroRadius;
    }
    if (Object.hasOwn(record, "patrolRoute")) {
      enemy.patrolRoute = parseWaypointRoute(record.patrolRoute, map, wallKeys, context, "patrolRoute");
    }
    enemy.attack = attack;
    enemies.push(enemy);
  }

  // doors
  const doorProps = ["id", "locked", "lockDifficulty", "linkedLeverId", "keyItemId", "isOpen"];
  const doors = [];
  for (const object of objectLayers.doors?.objects ?? []) {
    const context = `Door object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, doorProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: door objects need a name`);
    const door = {
      id: requireString(record, "id", context),
      name: object.name.trim(),
      x: position.x,
      y: position.y,
    };
    const locked = optionalBoolean(record, "locked", context);
    if (locked !== undefined) door.locked = locked;
    const lockDifficulty = optionalNumber(record, "lockDifficulty", context);
    if (lockDifficulty !== undefined) door.lockDifficulty = lockDifficulty;
    const linkedLeverId = optionalString(record, "linkedLeverId", context);
    if (linkedLeverId !== undefined) door.linkedLeverId = linkedLeverId;
    const keyItemId = optionalString(record, "keyItemId", context);
    if (keyItemId !== undefined) door.keyItemId = keyItemId;
    const isOpen = optionalBoolean(record, "isOpen", context);
    if (isOpen !== undefined) door.isOpen = isOpen;
    doors.push(door);
  }

  // levers
  const leverProps = ["id", "targetDoorId", "pulled"];
  const levers = [];
  for (const object of objectLayers.levers?.objects ?? []) {
    const context = `Lever object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, leverProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: lever objects need a name`);
    const lever = {
      id: requireString(record, "id", context),
      name: object.name.trim(),
      x: position.x,
      y: position.y,
      targetDoorId: requireString(record, "targetDoorId", context),
    };
    const pulled = optionalBoolean(record, "pulled", context);
    if (pulled !== undefined) lever.pulled = pulled;
    levers.push(lever);
  }

  // traps
  const trapProps = [
    "id",
    "armed",
    "detected",
    "disarmDifficulty",
    "detectDifficulty",
    "damage",
    "effect",
  ];
  const traps = [];
  for (const object of objectLayers.traps?.objects ?? []) {
    const context = `Trap object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, trapProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: trap objects need a name`);
    const trap = {
      id: requireString(record, "id", context),
      name: object.name.trim(),
      x: position.x,
      y: position.y,
    };
    const armed = optionalBoolean(record, "armed", context);
    if (armed !== undefined) trap.armed = armed;
    const detected = optionalBoolean(record, "detected", context);
    if (detected !== undefined) trap.detected = detected;
    const disarmDifficulty = optionalNumber(record, "disarmDifficulty", context);
    if (disarmDifficulty !== undefined) trap.disarmDifficulty = disarmDifficulty;
    const detectDifficulty = optionalNumber(record, "detectDifficulty", context);
    if (detectDifficulty !== undefined) trap.detectDifficulty = detectDifficulty;
    const damage = optionalNumber(record, "damage", context);
    if (damage !== undefined) trap.damage = damage;
    const effect = optionalString(record, "effect", context);
    if (effect !== undefined) {
      const effectCheck = TrapEffectSchema.safeParse(effect);
      if (!effectCheck.success) {
        throw new TiledImportError(
          `${context}: invalid trap effect "${effect}" (expected burn, poison, snare, or blast)`
        );
      }
      trap.effect = effectCheck.data;
    }
    traps.push(trap);
  }

  // forges
  const forgeProps = ["id"];
  const forges = [];
  for (const object of objectLayers.forges?.objects ?? []) {
    const context = `Forge object ${JSON.stringify(object.name)}`;
    const record = propertiesToRecord(object.properties, context);
    assertKnownProperties(record, forgeProps, context);
    const position = objectToTile(object, map, context);
    assertWalkable(position, context);
    if (!object.name.trim()) throw new TiledImportError(`${context}: forge objects need a name`);
    forges.push({
      id: requireString(record, "id", context),
      name: object.name.trim(),
      x: position.x,
      y: position.y,
    });
  }

  // Cross-entity integrity: unique ids, no stacked units, valid lever/door references.
  const propIds = new Set();
  for (const prop of props) {
    if (propIds.has(prop.id)) throw new TiledImportError(`Duplicate prop id "${prop.id}"`);
    propIds.add(prop.id);
  }
  const doorIds = new Set();
  const doorTiles = new Map();
  for (const door of doors) {
    if (doorIds.has(door.id)) throw new TiledImportError(`Duplicate door id "${door.id}"`);
    doorIds.add(door.id);
    const key = posKey(door);
    if (doorTiles.has(key)) {
      throw new TiledImportError(
        `Door "${door.id}" overlaps door "${doorTiles.get(key)}" at (${door.x}, ${door.y})`
      );
    }
    doorTiles.set(key, door.id);
  }
  const leverIds = new Set();
  const leverTiles = new Map();
  for (const lever of levers) {
    if (leverIds.has(lever.id)) throw new TiledImportError(`Duplicate lever id "${lever.id}"`);
    leverIds.add(lever.id);
    const key = posKey(lever);
    if (leverTiles.has(key)) {
      throw new TiledImportError(
        `Lever "${lever.id}" overlaps lever "${leverTiles.get(key)}" at (${lever.x}, ${lever.y})`
      );
    }
    leverTiles.set(key, lever.id);
    if (!doorIds.has(lever.targetDoorId)) {
      throw new TiledImportError(
        `Lever "${lever.id}" references unknown targetDoorId "${lever.targetDoorId}"`
      );
    }
  }
  for (const door of doors) {
    if (door.linkedLeverId && !leverIds.has(door.linkedLeverId)) {
      throw new TiledImportError(
        `Door "${door.id}" references unknown linkedLeverId "${door.linkedLeverId}"`
      );
    }
  }
  const trapIds = new Set();
  const trapTiles = new Map();
  for (const trap of traps) {
    if (trapIds.has(trap.id)) throw new TiledImportError(`Duplicate trap id "${trap.id}"`);
    trapIds.add(trap.id);
    const key = posKey(trap);
    if (trapTiles.has(key)) {
      throw new TiledImportError(
        `Trap "${trap.id}" overlaps trap "${trapTiles.get(key)}" at (${trap.x}, ${trap.y})`
      );
    }
    trapTiles.set(key, trap.id);
  }
  const forgeIds = new Set();
  const forgeTiles = new Map();
  for (const forge of forges) {
    if (forgeIds.has(forge.id)) throw new TiledImportError(`Duplicate forge id "${forge.id}"`);
    forgeIds.add(forge.id);
    const key = posKey(forge);
    if (forgeTiles.has(key)) {
      throw new TiledImportError(
        `Forge "${forge.id}" overlaps forge "${forgeTiles.get(key)}" at (${forge.x}, ${forge.y})`
      );
    }
    forgeTiles.set(key, forge.id);
  }
  const unitIds = new Set(["player"]);
  const occupied = new Map([[posKey(playerStart), "player_start"]]);
  for (const forge of forges) {
    const key = posKey(forge);
    if (occupied.has(key)) {
      throw new TiledImportError(
        `Forge "${forge.id}" overlaps "${occupied.get(key)}" at (${forge.x}, ${forge.y})`
      );
    }
    occupied.set(key, forge.id);
  }
  for (const unit of [...npcs, ...enemies]) {
    if (unitIds.has(unit.id)) throw new TiledImportError(`Duplicate entity id "${unit.id}"`);
    unitIds.add(unit.id);
    const key = posKey(unit.position);
    if (occupied.has(key)) {
      throw new TiledImportError(
        `Entity "${unit.id}" overlaps "${occupied.get(key)}" at (${unit.position.x}, ${unit.position.y})`
      );
    }
    occupied.set(key, unit.id);
  }

  const exitIds = new Set();
  for (const exit of exits) {
    if (exitIds.has(exit.id)) throw new TiledImportError(`Duplicate exit id "${exit.id}"`);
    exitIds.add(exit.id);
  }

  const themeResult = ZoneThemeSchema.safeParse(options.theme ?? mapProps.theme ?? "foundry_interior");
  if (!themeResult.success) {
    throw new TiledImportError(`Invalid theme: ${formatZodIssues(themeResult.error)}`);
  }

  const isTown = optionalBoolean(mapProps, "isTown", "Map properties");
  let lighting;
  if (Object.hasOwn(mapProps, "lighting")) {
    const lightingResult = ZoneLightingSchema.safeParse(mapProps.lighting);
    if (!lightingResult.success) {
      throw new TiledImportError(`Invalid lighting: ${formatZodIssues(lightingResult.error)}`);
    }
    lighting = lightingResult.data;
  }

  const controllingFactionId = optionalString(
    mapProps,
    "controllingFactionId",
    "Map properties"
  );

  const zone = {
    id: zoneId,
    name: options.name ?? mapProps.name ?? zoneId,
    description: options.description ?? mapProps.description ?? "",
    theme: themeResult.data,
    ...(isTown !== undefined ? { isTown } : {}),
    ...(lighting !== undefined ? { lighting } : {}),
    ...(controllingFactionId !== undefined ? { controllingFactionId } : {}),
    width: map.width,
    height: map.height,
    walls,
    surfaces,
    props,
    playerStart,
    exitTile,
    ...(Object.keys(namedSpawns).length > 0 ? { spawns: namedSpawns } : {}),
    ...(exits.length > 0 ? { exits } : {}),
    npcs,
    enemies,
    doors,
    levers,
    traps,
    forges,
  };

  const result = ZoneDefinitionSchema.safeParse(zone);
  if (!result.success) {
    throw new TiledImportError(`Converted zone "${zoneId}" failed schema validation: ${formatZodIssues(result.error)}`);
  }
  return result.data;
}

/** Pure: returns a manifest with `zoneId` appended (unchanged copy if already registered). */
export function registerZoneInIndex(rawIndex, zoneId) {
  const zones = Array.isArray(rawIndex?.zones) ? rawIndex.zones : null;
  if (!zones) {
    throw new TiledImportError("data/zones/index.json must contain a `zones` array");
  }
  return { ...rawIndex, zones: zones.includes(zoneId) ? [...zones] : [...zones, zoneId] };
}

/** Parses Tiled JSON text, tolerating a leading UTF-8 BOM. */
export function parseTiledJson(text) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new TiledImportError(`Tiled map is not valid JSON: ${error.message}`);
  }
}

function writeJsonNoBom(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8" });
}

/** Reads a .tmj/.json file, converts it, writes data/zones/<zoneId>.json and registers it. */
export function importTiledFile(inputPath, zoneId, { rootDir = DEFAULT_ROOT_DIR, dryRun = false } = {}) {
  if (!/\.(tmj|json)$/i.test(inputPath)) {
    throw new TiledImportError(`Unsupported input "${inputPath}" (expected a .tmj or .json Tiled export)`);
  }
  const zone = convertTiledMapToZone(parseTiledJson(fs.readFileSync(inputPath, "utf8")), { zoneId });
  const zonesDir = path.join(rootDir, "data", "zones");
  const zonePath = path.join(zonesDir, `${zoneId}.json`);
  const indexPath = path.join(zonesDir, "index.json");
  if (!dryRun) {
    const index = registerZoneInIndex(parseTiledJson(fs.readFileSync(indexPath, "utf8")), zoneId);
    writeJsonNoBom(zonePath, zone);
    writeJsonNoBom(indexPath, index);
  }
  return { zone, zonePath, indexPath };
}

function runCli(argv) {
  const args = argv.filter((arg) => !arg.startsWith("--"));
  const dryRun = argv.includes("--dry-run");
  if (args.length !== 2) {
    console.error("Usage: npm run import:tiled -- <input.tmj|input.json> <zoneId> [--dry-run]");
    return 1;
  }
  const [inputPath, zoneId] = args;
  try {
    const { zone, zonePath } = importTiledFile(path.resolve(inputPath), zoneId, { dryRun });
    const chests = zone.props.filter((prop) => prop.type === "chest").length;
    const rel = path.relative(process.cwd(), zonePath).replace(/\\/g, "/");
    console.log(
      `${dryRun ? "[dry-run] Validated" : "Imported"} "${zone.name}" (${zone.id}): ${zone.width}x${zone.height}, ` +
        `${zone.walls.length} walls, ${zone.surfaces.length} surfaces, ${zone.props.length - chests} props, ` +
        `${chests} chests, ${zone.npcs.length} NPCs, ${zone.enemies.length} enemies, ` +
        `${zone.doors.length} doors, ${zone.levers.length} levers, ${zone.traps.length} traps, ${zone.forges.length} forges${dryRun ? "" : ` → ${rel}`}`
    );
    return 0;
  } catch (error) {
    console.error(`import:tiled failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = runCli(process.argv.slice(2));
}
