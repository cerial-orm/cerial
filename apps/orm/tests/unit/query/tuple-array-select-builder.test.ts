/**
 * Unit Tests: Tuple Array Select Builder
 *
 * A sub-select on an array-of-tuples field narrows every entry the way a single tuple is narrowed, and a
 * field that is not an array keeps the single-tuple expression.
 */

import { describe, expect, test } from 'bun:test';
import { buildSelectFields } from '../../../src/query/builders/select-builder';
import type { FieldMetadata, ModelMetadata, SelectClause } from '../../../src/types';
import { elem, field, tupleInfo } from './helpers';

const addrFields: FieldMetadata[] = [
  field({ name: 'street', type: 'string', isRequired: true }),
  field({ name: 'city', type: 'string', isRequired: true }),
];

const locatedInfo = tupleInfo('Located', [
  elem({ index: 0, type: 'string', name: 'tag' }),
  elem({ index: 1, type: 'object', objectInfo: { objectName: 'TupleAddress', fields: addrFields } }),
]);

const outerInfo = tupleInfo('Outer', [
  elem({ index: 0, type: 'string' }),
  elem({ index: 1, type: 'tuple', tupleInfo: locatedInfo }),
]);

function makeModel(fields: Partial<FieldMetadata>[]): ModelMetadata {
  return {
    name: 'Doc',
    tableName: 'doc',
    fields: [field({ name: 'id', type: 'record', isId: true }), ...fields.map((f) => field(f))],
  };
}

const arrayModel = makeModel([
  { name: 'name', type: 'string', isRequired: true },
  { name: 'places', type: 'tuple', isRequired: true, isArray: true, tupleInfo: locatedInfo },
  { name: 'nested', type: 'tuple', isRequired: true, isArray: true, tupleInfo: outerInfo },
]);

function select(clause: Record<string, unknown>): SelectClause {
  return clause as SelectClause;
}

describe('Tuple Array Select Builder', () => {
  test('maps the element narrowing over every entry', () => {
    const result = buildSelectFields(select({ places: { 1: { city: true } } }), arrayModel);

    expect(result).toBe(
      '(IF type::is_array(places) { places.map(|$entry| [$entry[0], { city: $entry[1].city }]) } ELSE { places }) as places',
    );
  });

  test('keeps whole entries for an element selected as true', () => {
    const result = buildSelectFields(select({ places: { 1: true } }), arrayModel);

    expect(result).toBe(
      '(IF type::is_array(places) { places.map(|$entry| [$entry[0], $entry[1]]) } ELSE { places }) as places',
    );
  });

  test('narrows a tuple nested in an entry', () => {
    const result = buildSelectFields(select({ nested: { 1: { 1: { city: true } } } }), arrayModel);

    expect(result).toBe(
      '(IF type::is_array(nested) { nested.map(|$entry| [$entry[0], [$entry[1][0], { city: $entry[1][1].city }]]) } ELSE { nested }) as nested',
    );
  });

  test('combines with a plain field and leaves true selects alone', () => {
    const result = buildSelectFields(select({ name: true, places: true }), arrayModel);

    expect(result).toBe('name, places');
  });

  test('a single tuple field keeps the unmapped expression', () => {
    const model = makeModel([{ name: 'loc', type: 'tuple', isRequired: true, tupleInfo: locatedInfo }]);

    expect(buildSelectFields(select({ loc: { 1: { city: true } } }), model)).toBe(
      '[loc[0], { city: loc[1].city }] as loc',
    );
  });
});
