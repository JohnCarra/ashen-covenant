/**
 * Bundler-side loader for the per-zone data layout (`data/zones/<zoneId>.json`).
 *
 * `import.meta.glob` is resolved at build time by Vite and at test time by Vitest, so the same
 * module works in the browser bundle and in Node test runs. All validation/ordering logic lives
 * in the pure `src/core/zoneRegistry.ts`; this file only gathers the JSON modules.
 *
 * Usage (unchanged catalog API):
 *   import { rawZones } from "./data/zoneData";
 *   const zoneCatalog = createZoneCatalog(rawZones);
 */
import zoneIndex from "../../data/zones/index.json";
import { assembleZoneList, toZoneFileName } from "../core/zoneRegistry";

const zoneModules = import.meta.glob<unknown>("../../data/zones/*.json", {
  eager: true,
  import: "default",
});

const zoneFilesByName: Record<string, unknown> = {};
for (const [modulePath, rawZone] of Object.entries(zoneModules)) {
  zoneFilesByName[toZoneFileName(modulePath)] = rawZone;
}

/** Raw (unvalidated) zone definitions in `data/zones/index.json` order. */
export const rawZones: unknown[] = assembleZoneList(zoneIndex, zoneFilesByName);

/** Ordered zone ids from the manifest. */
export const zoneIds: readonly string[] = Object.freeze([...zoneIndex.zones]);
