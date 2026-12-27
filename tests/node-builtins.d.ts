/**
 * Minimal ambient type declarations for Node built-in modules used in Vitest test suites
 * (this repository does not install `@types/node` to keep the dependency footprint minimal).
 */

declare module "node:fs" {
  export interface NodeBuffer extends Uint8Array {
    toString(encoding?: "utf8"): string;
  }
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined;
  export function mkdtempSync(prefix: string): string;
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string): NodeBuffer;
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function writeFileSync(path: string, data: string, encoding?: "utf8"): void;
  const fs: {
    existsSync: typeof existsSync;
    mkdirSync: typeof mkdirSync;
    mkdtempSync: typeof mkdtempSync;
    readdirSync: typeof readdirSync;
    readFileSync: typeof readFileSync;
    rmSync: typeof rmSync;
    writeFileSync: typeof writeFileSync;
  };
  export default fs;
}

declare module "node:os" {
  export function tmpdir(): string;
  const os: { tmpdir: typeof tmpdir };
  export default os;
}

declare module "node:path" {
  export function basename(filePath: string, suffix?: string): string;
  export function dirname(filePath: string): string;
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  const path: {
    basename: typeof basename;
    dirname: typeof dirname;
    join: typeof join;
    resolve: typeof resolve;
  };
  export default path;
}

declare module "node:url" {
  export function fileURLToPath(url: string | URL): string;
}

declare module "node:zlib" {
  export function inflateSync(buf: Uint8Array): Uint8Array;
}
