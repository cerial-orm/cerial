/**
 * Unit tests: a stored `__proto__` key reaches the caller as an own data property.
 *
 * The SDK decoder assigns `obj[key] = value`, so a stored `__proto__` becomes the decoded object's prototype
 * before Cerial sees the row. `Object.setPrototypeOf` builds the same shape here. The caller must get a plain
 * object: no inherited property, the stored value kept under an own `__proto__` key, sized numbers unwrapped.
 */

import { describe, expect, test } from 'bun:test';
import { Decimal, RecordId, U16 } from 'surrealdb';
import { mapRawResult, mapRecord, mapResult } from '../../../src/query/mappers';
import { normalizeDecodedPrototypes } from '../../../src/query/mappers/normalize-decoded';
import { CerialDecimal } from '../../../src/utils/cerial-decimal';
import { CerialId } from '../../../src/utils/cerial-id';
import { field, model } from './helpers';

/** What the decoder builds for `{ "__proto__": stored, ...own }` */
function decoded(own: Record<string, unknown>, stored: object | null): Record<string, unknown> {
  return Object.setPrototypeOf({ ...own }, stored) as Record<string, unknown>;
}

const anyModel = model('AnyBasic', [
  field({ name: 'id', type: 'record', isId: true }),
  field({ name: 'data', type: 'any', isRequired: true }),
]);

/** A mapped Any value, read as the plain record it is */
function dataOf(row: unknown): Record<string, unknown> {
  return (row as { data: Record<string, unknown> }).data;
}

describe('normalizeDecodedPrototypes', () => {
  test('an object whose prototype a stored key set becomes a plain object', () => {
    const out = normalizeDecodedPrototypes(decoded({ n: 1 }, { isAdmin: true })) as Record<string, unknown>;

    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(out.isAdmin).toBeUndefined();
    expect('isAdmin' in out).toBe(false);
    expect(out.n).toBe(1);
  });

  test('the stored value survives as an own enumerable writable configurable __proto__ property', () => {
    const out = normalizeDecodedPrototypes(decoded({ n: 1 }, { isAdmin: true })) as Record<string, unknown>;

    expect(Object.hasOwn(out, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(out, '__proto__')).toEqual({
      value: { isAdmin: true },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    expect(Object.keys(out)).toEqual(['n', '__proto__']);
  });

  test('a stored prototype that is itself hostile is normalised too', () => {
    const inner = decoded({ level: 'inner' }, { deep: true });
    const out = normalizeDecodedPrototypes(decoded({ level: 'outer' }, inner)) as Record<string, unknown>;
    const stored = Object.getOwnPropertyDescriptor(out, '__proto__')!.value as Record<string, unknown>;

    expect(Object.getPrototypeOf(stored)).toBe(Object.prototype);
    expect(stored.deep).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(stored, '__proto__')!.value).toEqual({ deep: true });
  });

  test('a hostile object inside an array or a plain object is found', () => {
    const out = normalizeDecodedPrototypes({
      list: [1, decoded({ a: 1 }, { isAdmin: true })],
      k: { v: decoded({}, { x: 1 }) },
    });
    const { list, k } = out as { list: Array<Record<string, unknown>>; k: { v: Record<string, unknown> } };

    expect(Object.getPrototypeOf(list[1])).toBe(Object.prototype);
    expect(list[1]!.isAdmin).toBeUndefined();
    expect(Object.getPrototypeOf(k.v)).toBe(Object.prototype);
    expect(k.v.x).toBeUndefined();
  });

  test('a non-object stored __proto__ value was ignored by the decoder, so nothing changes', () => {
    const row = { k: 1 };

    expect(normalizeDecodedPrototypes(row)).toBe(row);
  });

  test('ordinary values come back as the same reference', () => {
    const plain = { a: 1, nested: { b: [1, 2, { c: 3 }] } };

    expect(normalizeDecodedPrototypes(plain)).toBe(plain);
    expect(normalizeDecodedPrototypes(null)).toBeNull();
    expect(normalizeDecodedPrototypes(undefined)).toBeUndefined();
    expect(normalizeDecodedPrototypes('s')).toBe('s');
  });

  test('wrapper and SDK class instances are left alone', () => {
    const date = new Date(0);
    const id = CerialId.fromString('user:1');
    const dec = CerialDecimal.from('1.5');
    const bytes = new Uint8Array([1, 2]);
    const rid = new RecordId('user', 1);
    const native = new Decimal('2.5');
    const sized = new U16(300);
    const values = [date, id, dec, bytes, rid, native, sized, new Set([1])];

    for (const value of values) expect(normalizeDecodedPrototypes(value)).toBe(value);
  });

  test('a null-prototype object is left alone', () => {
    const bare = Object.create(null) as object;

    expect(normalizeDecodedPrototypes(bare)).toBe(bare);
  });

  test('the global prototype is untouched', () => {
    normalizeDecodedPrototypes(decoded({ n: 1 }, { polluted: true }));

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('mapRecord with a hostile Any value', () => {
  const hostileRow = () => ({
    id: new RecordId('any_basic', 'a'),
    data: decoded({ n: new U16(300) }, { isAdmin: true }),
  });

  test('the caller reads no inherited property', () => {
    const row = mapRecord(hostileRow(), anyModel);

    expect(dataOf(row).isAdmin).toBeUndefined();
    expect('isAdmin' in dataOf(row)).toBe(false);
  });

  test('the stored object is an own __proto__ property', () => {
    const data = dataOf(mapRecord(hostileRow(), anyModel));

    expect(Object.hasOwn(data, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(data, '__proto__')!.value).toEqual({ isAdmin: true });
  });

  test('a sized sibling still unwraps to a number', () => {
    const data = dataOf(mapRecord(hostileRow(), anyModel));

    expect(data.n).toBe(300);
    expect(typeof data.n).toBe('number');
  });

  test('a control row without the key maps the same', () => {
    const data = dataOf(mapRecord({ id: new RecordId('any_basic', 'b'), data: { n: new U16(300) } }, anyModel));

    expect(data).toEqual({ n: 300 });
  });

  test('a hostile row itself maps, its own keys kept and nothing inherited', () => {
    const row = mapRecord(decoded({ id: new RecordId('any_basic', 'c'), data: 1 }, { isAdmin: true }), anyModel);

    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect((row as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(row.data).toBe(1);
  });

  test('an undeclared key named __proto__ is an own property of the result, not its prototype', () => {
    const input = { id: new RecordId('any_basic', 'd'), data: 1 };
    Object.defineProperty(input, '__proto__', {
      value: { isAdmin: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    const row = mapRecord(input, anyModel);

    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect((row as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(row, '__proto__')!.value).toEqual({ isAdmin: true });
  });

  test('an included record holding the key keeps it as an own property', () => {
    const include = model('Holder', [
      field({ name: 'id', type: 'record', isId: true }),
      field({ name: 'owner', type: 'relation', isRequired: false }),
    ]);
    const owner = decoded({ id: new RecordId('owner', 1), name: 'o' }, { isAdmin: true });
    const row = mapRecord({ id: new RecordId('holder', 1), owner }, include) as { owner: Record<string, unknown> };

    expect(Object.getPrototypeOf(row.owner)).toBe(Object.prototype);
    expect(row.owner.isAdmin).toBeUndefined();
    expect(Object.hasOwn(row.owner, '__proto__')).toBe(true);
  });

  test('mapResult maps every hostile row in an array', () => {
    const rows = mapResult<{ data: Record<string, unknown> }>([hostileRow(), hostileRow()], anyModel);

    for (const row of rows) {
      expect(row.data.isAdmin).toBeUndefined();
      expect(row.data.n).toBe(300);
    }
  });
});

describe('mapRawResult with a hostile row', () => {
  test('a hostile row is mapped, not passed through with its prototype', () => {
    const rows = mapRawResult<Record<string, unknown>>(
      [decoded({ id: new RecordId('any_basic', 'e'), data: 5 }, { isAdmin: true })],
      anyModel,
    );

    expect(Object.getPrototypeOf(rows[0])).toBe(Object.prototype);
    expect(rows[0]!.isAdmin).toBeUndefined();
    expect(rows[0]!.id).toBeInstanceOf(CerialId);
  });

  test('a hostile value inside a selected Any field is normalised', () => {
    const rows = mapRawResult<{ data: Record<string, unknown> }>(
      [{ data: decoded({ n: new U16(300) }, { isAdmin: true }) }],
      anyModel,
    );

    expect(rows[0]!.data.isAdmin).toBeUndefined();
    expect(rows[0]!.data.n).toBe(300);
  });

  test('a scalar row passes through', () => {
    expect(mapRawResult([1, 'a', null], anyModel)).toEqual([1, 'a', null]);
  });
});
