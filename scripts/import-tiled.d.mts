import type { ZoneDefinition } from "../src/core/zoneSchema";

export declare const TERRAIN_TILESET_NAME: "ashen_terrain";

export type TerrainTileMapping =
  | { readonly layer: "ground"; readonly kind: "floor" }
  | {
      readonly layer: "ground";
      readonly kind: "surface";
      readonly surface: "cobblestone" | "flagstone" | "ash" | "water" | "grass" | "dirt_road";
    }
  | {
      readonly layer: "walls";
      readonly kind: "wall";
      readonly wallProp?: "ruined_wall" | "timber_wall";
    }
  | {
      readonly layer: "props";
      readonly kind: "prop";
      readonly prop: "brazier" | "pillar" | "doorway" | "ash_tree" | "boulder" | "market_stall";
    };

export declare const TERRAIN_TILE_MAP: Readonly<Record<number, TerrainTileMapping>>;
export declare const SUPPORTED_TILE_LAYERS: readonly string[];
export declare const SUPPORTED_OBJECT_LAYERS: readonly string[];
export declare const DEFAULT_ROOT_DIR: string;

export declare class TiledImportError extends Error {
  constructor(message: string);
}

export interface ConvertTiledMapOptions {
  readonly zoneId: string;
  readonly name?: string;
  readonly description?: string;
  readonly theme?: string;
}

export declare function convertTiledMapToZone(
  tiledJson: unknown,
  options: ConvertTiledMapOptions
): ZoneDefinition;

export declare function registerZoneInIndex(
  rawIndex: unknown,
  zoneId: string
): { zones: string[] };

export declare function parseTiledJson(text: string): unknown;

export declare function importTiledFile(
  inputPath: string,
  zoneId: string,
  options?: { rootDir?: string; dryRun?: boolean }
): { zone: ZoneDefinition; zonePath: string; indexPath: string };
