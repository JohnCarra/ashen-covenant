import { z } from "zod";
import rawWorldMap from "../../data/worldMap.json" with { type: "json" };
import type { ZoneCatalog } from "./sessionShared";

const NonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Must not be empty or whitespace-only",
  });

export const WorldMapNodeSchema = z.object({
  id: NonBlankStringSchema,
  name: NonBlankStringSchema,
  regionLabel: NonBlankStringSchema,
  controllingFactionId: NonBlankStringSchema.nullable().optional(),
  description: z.string(),
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  neighbors: z.array(NonBlankStringSchema),
  // Retained for backward compatibility with early world-map catalog schema tests.
  unlockedAtStart: z.boolean().default(false),
  unlockRequiresVisited: z.array(NonBlankStringSchema).default([]),
  // Authoritative linear progression unlock rules & lock reason (single source of truth).
  unlockRequiresClearedZoneId: NonBlankStringSchema.nullable().default(null),
  unlockRequiresQuestId: NonBlankStringSchema.nullable().default(null),
  lockReason: NonBlankStringSchema.nullable().default(null),
  isVictoryZone: z.boolean().default(false),
});

export const WorldMapDefinitionSchema = z.object({
  regionName: NonBlankStringSchema,
  startZoneId: NonBlankStringSchema,
  nodes: z.array(WorldMapNodeSchema).min(1),
});

export type WorldMapNode = Readonly<
  Omit<
    z.infer<typeof WorldMapNodeSchema>,
    "neighbors" | "unlockRequiresVisited"
  >
> & {
  readonly neighbors: readonly string[];
  readonly unlockRequiresVisited: readonly string[];
};
export type WorldMapDefinition = z.infer<typeof WorldMapDefinitionSchema>;

export interface WorldMapCatalog {
  readonly regionName: string;
  readonly startZoneId: string;
  readonly nodes: readonly WorldMapNode[];
  readonly nodesById: Readonly<Record<string, WorldMapNode>>;
}

export type WorldMapNodeStatus =
  | "current"
  | "town"
  | "cleared"
  | "hostile"
  | "locked";

export interface WorldMapNodeView {
  readonly id: string;
  readonly name: string;
  readonly regionLabel: string;
  readonly controllingFactionId?: string | null;
  readonly description: string;
  readonly x: number;
  readonly y: number;
  readonly neighbors: readonly string[];
  readonly isVictoryZone: boolean;
  readonly isTown: boolean;
  readonly isHostileTown: boolean;
  readonly unlocked: boolean;
  readonly visited: boolean;
  readonly cleared: boolean;
  readonly hostileCount: number;
  readonly isCurrent: boolean;
  readonly status: WorldMapNodeStatus;
  readonly lockReason?: string | null;
}

export interface WorldMapStateView {
  readonly regionName: string;
  readonly currentZoneId: string;
  readonly currentZoneName: string;
  readonly day: number;
  readonly canTravel: boolean;
  readonly travelBlockedReason: string | null;
  readonly nodes: readonly WorldMapNodeView[];
}

export function createWorldMapCatalog(
  rawWorldMap: unknown,
  zoneCatalog?: ZoneCatalog
): WorldMapCatalog {
  const parsed = WorldMapDefinitionSchema.parse(rawWorldMap);
  const nodesById: Record<string, WorldMapNode> = {};

  for (const node of parsed.nodes) {
    if (Object.hasOwn(nodesById, node.id)) {
      throw new Error(`Duplicate world map node id: "${node.id}"`);
    }
    if (zoneCatalog && !Object.hasOwn(zoneCatalog, node.id)) {
      throw new Error(
        `World map node "${node.id}" does not exist in zoneCatalog`
      );
    }
    nodesById[node.id] = Object.freeze({
      ...node,
      neighbors: Object.freeze([...node.neighbors]),
      unlockRequiresVisited: Object.freeze([...node.unlockRequiresVisited]),
    });
  }

  if (!Object.hasOwn(nodesById, parsed.startZoneId)) {
    throw new Error(
      `World map startZoneId "${parsed.startZoneId}" does not exist in nodes`
    );
  }

  for (const node of parsed.nodes) {
    for (const neighborId of node.neighbors) {
      if (neighborId === node.id) {
        throw new Error(
          `World map node "${node.id}" cannot list itself as a neighbor`
        );
      }
      if (!Object.hasOwn(nodesById, neighborId)) {
        throw new Error(
          `World map node "${node.id}" references unknown neighbor "${neighborId}"`
        );
      }
    }
    for (const reqId of node.unlockRequiresVisited) {
      if (!Object.hasOwn(nodesById, reqId)) {
        throw new Error(
          `World map node "${node.id}" references unknown unlock prerequisite "${reqId}"`
        );
      }
    }
    if (node.unlockRequiresClearedZoneId !== null) {
      if (node.unlockRequiresClearedZoneId === node.id) {
        throw new Error(
          `World map node "${node.id}" cannot require itself to be cleared`
        );
      }
      if (!Object.hasOwn(nodesById, node.unlockRequiresClearedZoneId)) {
        throw new Error(
          `World map node "${node.id}" references unknown cleared-zone prerequisite "${node.unlockRequiresClearedZoneId}"`
        );
      }
    }
  }

  return Object.freeze({
    regionName: parsed.regionName,
    startZoneId: parsed.startZoneId,
    nodes: Object.freeze(parsed.nodes.map((node) => nodesById[node.id])),
    nodesById: Object.freeze(nodesById),
  });
}

export const DEFAULT_WORLD_MAP_CATALOG: WorldMapCatalog =
  createWorldMapCatalog(rawWorldMap);

export function isWorldMapNodeUnlocked(
  node: WorldMapNode,
  visitedZoneIds: ReadonlySet<string>
): boolean {
  if (node.unlockedAtStart) {
    return true;
  }
  return node.unlockRequiresVisited.every((reqId) =>
    visitedZoneIds.has(reqId)
  );
}
