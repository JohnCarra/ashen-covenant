import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const START_MARKER = "<!-- AUTO-STATS:START -->";
const END_MARKER = "<!-- AUTO-STATS:END -->";

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

function countFiles(relDir, suffix) {
  const dir = path.join(ROOT, relDir);
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      count += countFiles(path.join(relDir, entry.name), suffix);
    } else if (entry.name.endsWith(suffix)) {
      count += 1;
    }
  }
  return count;
}

function readZones() {
  const index = readJson("data/zones/index.json");
  if (!Array.isArray(index.zones)) {
    throw new Error("data/zones/index.json must contain a `zones` array");
  }
  return index.zones.map((zoneId) => readJson(`data/zones/${zoneId}.json`));
}

const pkg = readJson("package.json");
const zones = readZones();
const items = readJson("data/items.json");
const quests = readJson("data/quests.json");
const dialogues = readJson("data/dialogue.json");
const factions = readJson("data/factions.json");
const manifest = readJson("public/assets/manifest.json");

const coreModules = countFiles("src/core", ".ts");
const testSuites = countFiles("tests", ".test.ts");
const dataFiles = countFiles("data", ".json");
const manifestKeys = Object.keys(manifest);
const totalPngs = manifestKeys.length;
const spriteCount = manifestKeys.filter(
  (k) =>
    k.startsWith("sprites/") ||
    k.startsWith("npcs/") ||
    k.startsWith("creatures/")
).length;
const npcCount = zones.reduce(
  (sum, zone) => sum + (Array.isArray(zone.npcs) ? zone.npcs.length : 0),
  0
);

const statsBlock = [
  START_MARKER,
  `| Metric | Count |`,
  `| --- | --- |`,
  `| Release Version | \`${pkg.version}\` |`,
  `| Playable Zones | ${zones.length} (${npcCount} NPCs) |`,
  `| Factions / Dialogues | ${factions.length} factions · ${dialogues.length} dialogue trees |`,
  `| Quests & Items | ${quests.length} quests · ${items.length} items |`,
  `| Pure Core Modules | ${coreModules} modules (\`src/core/\`) · ${dataFiles} Zod JSON files |`,
  `| Bundled Art Assets | ${totalPngs} PNGs (${spriteCount} sprites) |`,
  `| Automated Test Suites | ${testSuites} Vitest suites (\`tests/\`) |`,
  END_MARKER,
].join("\n");

const readmePath = path.join(ROOT, "README.md");
const readme = fs.readFileSync(readmePath, "utf8");
const startIdx = readme.indexOf(START_MARKER);
const endIdx = readme.indexOf(END_MARKER);

if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
  console.error(
    `Could not find valid ${START_MARKER} ... ${END_MARKER} markers in README.md`
  );
  process.exit(1);
}

const newline = readme.includes("\r\n") ? "\r\n" : "\n";
const normalizedBlock = statsBlock.replace(/\n/g, newline);
const updated =
  readme.slice(0, startIdx) +
  normalizedBlock +
  readme.slice(endIdx + END_MARKER.length);

fs.writeFileSync(readmePath, updated, "utf8");
console.log(
  `Synced README.md AUTO-STATS (v${pkg.version}: ${zones.length} zones, ${npcCount} NPCs, ${quests.length} quests, ${items.length} items, ${coreModules} core modules, ${totalPngs} PNGs, ${testSuites} test suites).`
);
