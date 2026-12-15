import { describe, expect, it } from 'vitest';
import { jsonType, unsupportedKeywords, validate, type Schema } from './jsonSchema';

describe('the small JSON Schema validator', () => {
  it('tells numbers, whole numbers and the other JSON types apart', () => {
    expect([1, 1.5, 'a', true, null, [], {}].map(jsonType)).toEqual(['integer', 'number', 'string', 'boolean', 'null', 'array', 'object']);
    expect(validate({ type: 'number' }, 3)).toEqual([]); // a whole number is a number too
    expect(validate({ type: 'integer' }, 3.5)).toEqual([{ path: [], keyword: 'type', expected: ['integer'], actual: 'number', value: 3.5 }]);
    expect(validate({ type: ['string', 'null'] }, null)).toEqual([]);
    expect(validate({ type: 'object' }, [])).toMatchObject([{ keyword: 'type', actual: 'array' }]);
  });

  it('checks const, enum and number limits', () => {
    expect(validate({ const: 7 }, 7)).toEqual([]);
    expect(validate({ const: 7 }, 6)).toEqual([{ path: [], keyword: 'const', expected: 7, actual: 6 }]);
    expect(validate({ enum: ['a', 'b'] }, 'c')).toEqual([{ path: [], keyword: 'enum', expected: ['a', 'b'], actual: 'c' }]);
    const range: Schema = { type: 'number', minimum: 0, maximum: 1 };
    expect(validate(range, 0)).toEqual([]);
    expect(validate(range, 1)).toEqual([]);
    expect(validate(range, -0.1)).toMatchObject([{ keyword: 'minimum', limit: 0, actual: -0.1 }]);
    expect(validate(range, 2)).toMatchObject([{ keyword: 'maximum', limit: 1, actual: 2 }]);
    expect(validate({ exclusiveMinimum: 0 }, 0)).toMatchObject([{ keyword: 'exclusiveMinimum' }]);
    expect(validate({ exclusiveMaximum: 1 }, 1)).toMatchObject([{ keyword: 'exclusiveMaximum' }]);
    expect(validate({ minimum: 5 }, 'text')).toEqual([]); // limits apply to numbers only
  });

  it('walks objects, lists and references, reporting each problem where it is', () => {
    const schema: Schema = {
      type: 'object',
      required: ['list'],
      properties: { list: { type: 'array', items: { $ref: '#/$defs/item' } } },
      $defs: { item: { type: 'object', required: ['n'], properties: { n: { type: 'integer' } } } },
    };
    expect(validate(schema, { list: [{ n: 1 }, { n: 2 }] })).toEqual([]);
    expect(validate(schema, {})).toEqual([{ path: [], keyword: 'required', property: 'list' }]);
    expect(validate(schema, { list: [{ n: 1 }, {}, { n: 'x' }] })).toEqual([
      { path: ['list', 1], keyword: 'required', property: 'n' },
      { path: ['list', 2, 'n'], keyword: 'type', expected: ['integer'], actual: 'string', value: 'x' },
    ]);
  });

  it('a wrong type is one problem, not one per keyword', () => {
    expect(validate({ type: 'object', required: ['a', 'b'] }, 'x')).toHaveLength(1);
  });

  it('allows keys the schema does not name, unless additionalProperties says otherwise', () => {
    expect(validate({ type: 'object', properties: { a: { type: 'number' } } }, { a: 1, extra: true })).toEqual([]);
    expect(validate({ type: 'object', additionalProperties: { type: 'string' } }, { A1: '1', B1: 2 }))
      .toEqual([{ path: ['B1'], keyword: 'type', expected: ['string'], actual: 'integer', value: 2 }]);
    expect(validate({ type: 'object', properties: { a: {} }, additionalProperties: false }, { a: 1, b: 2 }))
      .toEqual([{ path: [], keyword: 'additionalProperties', property: 'b' }]);
  });

  it('stops after the limit', () => {
    expect(validate({ type: 'array', items: { type: 'string' } }, Array.from({ length: 100 }, (_, i) => i), 5)).toHaveLength(5);
  });

  it('refuses references it cannot follow', () => {
    expect(() => validate({ $ref: '#/$defs/missing' }, 1)).toThrow(/Unresolved/);
    expect(() => validate({ $ref: 'https://example.com/other.json' }, 1)).toThrow(/local/);
  });

  it('lists the keywords of a schema it does not implement, so none is silently ignored', () => {
    expect(unsupportedKeywords({ type: 'object', description: 'x', properties: { a: { type: 'string', pattern: '^a' } } }))
      .toEqual(['#/properties/a/pattern']);
    expect(unsupportedKeywords({ $defs: { x: { oneOf: [] } }, items: { anyOf: [] }, additionalProperties: { format: 'date' } }))
      .toEqual(['#/$defs/x/oneOf', '#/items/anyOf', '#/additionalProperties/format']);
  });
});
