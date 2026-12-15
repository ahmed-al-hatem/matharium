// The node:fs functions the tests use (contrast.test.ts, src/io/mthFile.test.ts, src/io/mthSchema.sync.test.ts). Tests run
// in node (vitest), but the project has no @types/node, and Vitest turns CSS imports (also ?raw) into empty strings, so
// the tests read CSS, schema and .mth files with node's fs.
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
  export function readdirSync(path: URL | string): string[];
  export function existsSync(path: URL | string): boolean;
}
