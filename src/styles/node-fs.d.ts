// The one node:fs function contrast.test.ts uses. Tests run in node (vitest), but the project has no @types/node,
// and Vitest turns CSS imports (also ?raw) into empty strings, so the test reads the CSS files with node's fs.
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
}
