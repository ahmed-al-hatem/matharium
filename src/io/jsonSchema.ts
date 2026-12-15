/**
 * A small JSON Schema (draft 2020-12) validator for the keywords Matharium's own schemas use (schema/*.schema.json).
 * It is not a general validator: a schema that uses any other keyword is refused (see SUPPORTED_KEYWORDS), so a keyword
 * can never be silently ignored. Every error is collected, in document order, up to a limit.
 */

export type JsonPath = (string | number)[];
export type JsonType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

export type SchemaError =
  | { path: JsonPath; keyword: 'type'; expected: JsonType[]; actual: JsonType; value: unknown }
  | { path: JsonPath; keyword: 'required'; property: string }
  /** additionalProperties: false and the object has a key the schema does not name */
  | { path: JsonPath; keyword: 'additionalProperties'; property: string }
  | { path: JsonPath; keyword: 'const'; expected: unknown; actual: unknown }
  | { path: JsonPath; keyword: 'enum'; expected: unknown[]; actual: unknown }
  | { path: JsonPath; keyword: 'minimum' | 'maximum' | 'exclusiveMinimum' | 'exclusiveMaximum'; limit: number; actual: number };

export interface Schema {
  $ref?: string;
  type?: JsonType | JsonType[];
  const?: unknown;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  $defs?: Record<string, Schema>;
  [annotation: string]: unknown;
}

/** Keywords that constrain a value; the validator implements each of them. */
export const VALIDATION_KEYWORDS = [
  '$ref', 'type', 'const', 'enum', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'required', 'properties', 'additionalProperties', 'items',
] as const;
/** Keywords that only describe (or hold definitions); they never make a value invalid. */
export const ANNOTATION_KEYWORDS = ['$schema', '$id', '$defs', '$comment', 'title', 'description', 'default', 'examples'] as const;
export const SUPPORTED_KEYWORDS: ReadonlySet<string> = new Set([...VALIDATION_KEYWORDS, ...ANNOTATION_KEYWORDS]);

/** Every keyword the schema uses that this validator does not know, with where it is (empty: the schema is usable). */
export function unsupportedKeywords(schema: Schema, at = '#'): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(schema)) {
    if (!SUPPORTED_KEYWORDS.has(k)) out.push(`${at}/${k}`);
    else if ((k === 'properties' || k === '$defs') && v && typeof v === 'object') {
      for (const [name, sub] of Object.entries(v as Record<string, Schema>)) out.push(...unsupportedKeywords(sub, `${at}/${k}/${name}`));
    } else if ((k === 'items' || k === 'additionalProperties') && v && typeof v === 'object') out.push(...unsupportedKeywords(v as Schema, `${at}/${k}`));
  }
  return out;
}

export function jsonType(v: unknown): JsonType {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v as JsonType;
}

const typeMatches = (t: JsonType, v: unknown) => {
  const actual = jsonType(v);
  return t === actual || (t === 'number' && actual === 'integer');
};

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** A local reference such as #/$defs/object. */
function resolve(root: Schema, ref: string): Schema {
  if (!ref.startsWith('#')) throw new Error(`Only local $ref is supported: ${ref}`);
  let node: unknown = root;
  for (const part of ref.slice(1).split('/').filter(Boolean)) {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
    node = node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined;
  }
  if (!node || typeof node !== 'object') throw new Error(`Unresolved $ref: ${ref}`);
  return node as Schema;
}

/** The errors of `value` against `schema` (empty when it is valid), at most `limit` of them. */
export function validate(schema: Schema, value: unknown, limit = 50): SchemaError[] {
  const errors: SchemaError[] = [];
  const full = () => errors.length >= limit;
  const push = (e: SchemaError) => { if (!full()) errors.push(e); };

  const walk = (s: Schema, v: unknown, path: JsonPath): void => {
    if (full()) return;
    if (s.$ref) walk(resolve(schema, s.$ref), v, path);
    if (s.type !== undefined) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => typeMatches(t, v))) {
        // the other keywords would only repeat the same problem
        push({ path, keyword: 'type', expected: types, actual: jsonType(v), value: v });
        return;
      }
    }
    if ('const' in s && !same(s.const, v)) push({ path, keyword: 'const', expected: s.const, actual: v });
    if (s.enum && !s.enum.some((e) => same(e, v))) push({ path, keyword: 'enum', expected: s.enum, actual: v });
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) push({ path, keyword: 'minimum', limit: s.minimum, actual: v });
      if (s.maximum !== undefined && v > s.maximum) push({ path, keyword: 'maximum', limit: s.maximum, actual: v });
      if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) push({ path, keyword: 'exclusiveMinimum', limit: s.exclusiveMinimum, actual: v });
      if (s.exclusiveMaximum !== undefined && v >= s.exclusiveMaximum) push({ path, keyword: 'exclusiveMaximum', limit: s.exclusiveMaximum, actual: v });
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      // JSON has no undefined: a key set to undefined (by code that built the value) is a missing key
      for (const p of s.required ?? []) if (obj[p] === undefined) push({ path, keyword: 'required', property: p });
      for (const [k, item] of Object.entries(obj)) {
        if (item === undefined) continue;
        const sub = s.properties && Object.prototype.hasOwnProperty.call(s.properties, k) ? s.properties[k] : s.additionalProperties;
        if (sub === false) push({ path, keyword: 'additionalProperties', property: k });
        else if (sub && sub !== true) walk(sub, item, [...path, k]);
      }
    }
    if (Array.isArray(v) && s.items) v.forEach((item, i) => walk(s.items!, item, [...path, i]));
  };

  walk(schema, value, []);
  return errors;
}
