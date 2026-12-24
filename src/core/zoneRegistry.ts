import { z } from "zod";
import { NonBlankStringSchema } from "./zoneSchema";

/**
 * Per-zone data registry (0.20.0).
 *
 * Zones live in `data/zones/<zoneId>.json`, ordered by the `data/zones/index.json` manifest.
 * This module is pure: callers supply the parsed manifest and a map of file name → parsed JSON
 * (gathered by the bundler via `import.meta.glob` in `src/data/zoneData.ts`, or by Node `fs` in
 * tooling), and receive the ordered raw zone list that `createZoneCatalog` already accepts.
 */

export const ZONE_INDEX_FILE_NAME = "index.json";

const ZoneIdSchema = NonBlankStringSchema.refine((value) => /^[a-z0-9_]+$/.test(value), {
  message: "Zone ids must be lowercase snake_case (a-z, 0-9, _)",
});

export const ZoneIndexSchema = z.object({
  zones: z.array(ZoneIdSchema).min(1),
});

export type ZoneIndex = z.infer<typeof ZoneIndexSchema>;

/** File name for a zone id inside `data/zones/`. */
export function getZoneFileName(zoneId: string): string {
  return `${zoneId}.json`;
}

/** Normalizes a bundler glob key / filesystem path (any separator) to its bare file name. */
export function toZoneFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1];
}

/**
 * Validates the manifest against the supplied zone files and returns raw zone objects in
 * manifest order. Throws descriptive errors for duplicate manifest ids, missing files,
 * id/file-name mismatches, and orphan zone files that are not registered in the manifest.
 */
export function assembleZoneList(
  rawIndex: unknown,
  filesByName: Readonly<Record<string, unknown>>
): unknown[] {
  const index = ZoneIndexSchema.parse(rawIndex);
  const seen = new Set<string>();
  const zones: unknown[] = [];

  for (const zoneId of index.zones) {
    if (seen.has(zoneId)) {
      throw new Error(`Duplicate zone id "${zoneId}" in data/zones/index.json`);
    }
    seen.add(zoneId);

    const fileName = getZoneFileName(zoneId);
    if (!Object.hasOwn(filesByName, fileName)) {
      throw new Error(
        `Zone "${zoneId}" is registered in data/zones/index.json but data/zones/${fileName} is missing`
      );
    }

    const rawZone = filesByName[fileName];
    const fileZoneId =
      typeof rawZone === "object" && rawZone !== null && "id" in rawZone
        ? (rawZone as { id: unknown }).id
        : undefined;
    if (fileZoneId !== zoneId) {
      throw new Error(
        `data/zones/${fileName} declares id ${JSON.stringify(fileZoneId)} but is registered as "${zoneId}"`
      );
    }
    zones.push(rawZone);
  }

  for (const fileName of Object.keys(filesByName)) {
    if (fileName === ZONE_INDEX_FILE_NAME) continue;
    const zoneId = fileName.replace(/\.json$/, "");
    if (!seen.has(zoneId)) {
      throw new Error(
        `Orphan zone file data/zones/${fileName} is not registered in data/zones/index.json`
      );
    }
  }

  return zones;
}
