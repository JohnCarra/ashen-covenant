import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CORE_DIR = path.join(ROOT, "src", "core");
const UI_DIR = path.join(ROOT, "src", "ui");
const DATA_DIR = path.join(ROOT, "data");

const CORE_FORBIDDEN = [
  {
    name: "browser/DOM/Canvas/Storage/Audio API in src/core/",
    pattern:
      /\b(window|document|navigator|HTMLElement|HTMLCanvasElement|CanvasRenderingContext2D|localStorage|sessionStorage|AudioContext|webkitAudioContext)\b/,
  },
  {
    name: "forbidden layer import in src/core/",
    pattern: /from\s+["'](?:\.\.\/(?:render|ui|audio)\/|pixi)/,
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

function checkJsonNoBom(dir, violations) {
  const files = listFiles(dir, ".json");
  for (const filePath of files) {
    const buf = fs.readFileSync(filePath);
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      const relPath = path.relative(ROOT, filePath).replace(/\\/g, "/");
      violations.push(`${relPath}:1 — UTF-8 BOM detected (data/*.json must be UTF-8 without BOM)`);
    }
  }
  return files.length;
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
const version = checkChangelogVersionSync(violations);

if (violations.length > 0) {
  console.error("Hygiene check failed:");
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log(
  `Hygiene check passed (v${version}, ${coreCount} src/core files, ${uiCount} src/ui files, ${dataCount} data/*.json files).`,
);
