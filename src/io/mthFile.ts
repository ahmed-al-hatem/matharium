import { FILE_VERSION, migrateProject, type ProjectFile } from '../store/project';
import { jsonType, validate, type JsonPath, type Schema, type SchemaError } from './jsonSchema';
import schemaV7 from '../../schema/mth-v7.schema.json';

/** The schema of the current file version (schema/mth-v<FILE_VERSION>.schema.json); see docs/FILE-FORMAT.md. */
export const PROJECT_SCHEMA = schemaV7 as Schema;

/** At most this many problems are collected; the dialog shows fewer (see FileErrorDialog). */
const MAX_ISSUES = 20;

/** A problem with a file that is being opened, in a form the UI translates (src/i18n/fileErrors.ts). */
export type FileIssue =
  /** not JSON at all; `detail` is the parser's own (English) message */
  | { code: 'json'; detail: string }
  /** JSON, but not an object */
  | { code: 'notObject' }
  /** an object without "app": "matharium" */
  | { code: 'notMatharium' }
  /** saved by a newer Matharium than this one (`max`: the newest version this one reads) */
  | { code: 'newerVersion'; found: number; max: number }
  /** the file breaks the schema at `path`; `object` names the object (objects[i].name) the path is in, if any */
  | { code: 'schema'; path: JsonPath; error: SchemaError; object?: string };

export type ReadResult = { ok: true; project: ProjectFile } | { ok: false; issues: FileIssue[] };

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The name of the innermost object (an item of an `objects` list) that `path` goes through. */
function objectNameAt(root: unknown, path: JsonPath): string | undefined {
  let node = root, name: string | undefined;
  for (let i = 0; i < path.length; i++) {
    if (!isRec(node) && !Array.isArray(node)) break;
    node = (node as Record<string | number, unknown>)[path[i]];
    if (typeof path[i] === 'number' && path[i - 1] === 'objects' && isRec(node) && typeof node.name === 'string' && node.name) name = node.name;
  }
  return name;
}

/** The schema's problems with a file that is already at the current version. */
export function checkProject(file: unknown): FileIssue[] {
  return validate(PROJECT_SCHEMA, file, MAX_ISSUES).map((error) => {
    const object = objectNameAt(file, error.path);
    return { code: 'schema', path: error.path, error, ...(object ? { object } : {}) };
  });
}

/**
 * A project from parsed JSON, ready for the store: checked to be a Matharium file this version can read, brought up to
 * the current version (migrateProject), then checked against the schema. A file that fails names what is wrong.
 */
export function readProject(raw: unknown): ReadResult {
  if (!isRec(raw)) return { ok: false, issues: [{ code: 'notObject' }] };
  if (raw.app !== 'matharium') return { ok: false, issues: [{ code: 'notMatharium' }] };
  const v = raw.version;
  // no version at all: a hand-made or very early file, read as the oldest format
  if (v !== undefined) {
    if (typeof v !== 'number' || !Number.isInteger(v)) {
      const error: SchemaError = { path: ['version'], keyword: 'type', expected: ['integer'], actual: jsonType(v), value: v };
      return { ok: false, issues: [{ code: 'schema', path: error.path, error }] };
    }
    if (v < 1) {
      const error: SchemaError = { path: ['version'], keyword: 'minimum', limit: 1, actual: v };
      return { ok: false, issues: [{ code: 'schema', path: error.path, error }] };
    }
    if (v > FILE_VERSION) return { ok: false, issues: [{ code: 'newerVersion', found: v, max: FILE_VERSION }] };
  }
  const project = migrateProject(raw);
  const issues = checkProject(project);
  return issues.length ? { ok: false, issues } : { ok: true, project };
}

/** readProject for the text of a file. */
export function readProjectText(text: string): ReadResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, '')); // a byte order mark from some editors is not an error
  } catch (e) {
    return { ok: false, issues: [{ code: 'json', detail: (e as Error).message }] };
  }
  return readProject(raw);
}
