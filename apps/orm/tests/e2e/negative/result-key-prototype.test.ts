/**
 * E2E Negative: a stored `__proto__` key reaches the caller as an own data property.
 *
 * SurrealDB keeps a `__proto__` key in an Any value. The SDK decoder used to turn it into the decoded
 * object's prototype, so `row.data.isAdmin` read as set with no key carrying it, and a sized sibling
 * stayed wrapped. Every read path must hand back a plain object instead.
 */

import { describe, expect, test } from 'bun:test';
import { sql } from 'cerial';
import { tables } from '../test-helper';
import { setupDataTypeTests } from '../data-types/test-factory';

describe('E2E Negative: stored __proto__ key in an Any value', () => {
  const { getClient } = setupDataTypeTests(tables.any);

  const seed = async (): Promise<void> => {
    const client = getClient();
    await client.$raw(
      sql`CREATE any_basic:hostile SET name = 'hostile', data = { "__proto__": { "isAdmin": true }, "n": 300u16 }`,
    );
    await client.$raw(sql`CREATE any_basic:control SET name = 'control', data = { "n": 300u16 }`);
  };

  /** Read as a plain record: the Any field is typed loosely */
  const dataOf = (row: { data?: unknown } | null): Record<string, unknown> =>
    (row?.data ?? {}) as Record<string, unknown>;

  // A client-level $raw has no model, so it never unwraps sized numbers, hostile row or not
  const expectPlainKeepingStoredObject = (data: Record<string, unknown>, unwrapsSized = true): void => {
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
    expect(data.isAdmin).toBeUndefined();
    expect('isAdmin' in data).toBe(false);
    expect(Object.hasOwn(data, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(data, '__proto__')!.value).toEqual({ isAdmin: true });
    if (unwrapsSized) expect(data.n).toBe(300);
  };

  test('findMany returns a plain object with the stored object under its own __proto__ key', async () => {
    await seed();
    const rows = await getClient().db.AnyBasic.findMany({ where: { name: 'hostile' } });

    expect(rows).toHaveLength(1);
    expectPlainKeepingStoredObject(dataOf(rows[0]!));
  });

  test('findOne returns a plain object', async () => {
    await seed();
    const row = await getClient().db.AnyBasic.findOne({ where: { name: 'hostile' } });

    expectPlainKeepingStoredObject(dataOf(row));
  });

  test('findUnique by id returns a plain object', async () => {
    await seed();
    const row = await getClient().db.AnyBasic.findUnique({ where: { id: 'hostile' } });

    expectPlainKeepingStoredObject(dataOf(row));
  });

  test('a model $raw read returns a plain object', async () => {
    await seed();
    const rows = await getClient().db.AnyBasic.$raw(sql`SELECT * FROM any_basic:hostile`);

    expectPlainKeepingStoredObject(dataOf(rows[0] as { data?: unknown }));
  });

  test('a client $raw read returns a plain object', async () => {
    await seed();
    const rows = await getClient().$raw(sql`SELECT * FROM any_basic:hostile`);

    expectPlainKeepingStoredObject(dataOf(rows[0] as { data?: unknown }), false);
  });

  test('the control row reads as before', async () => {
    await seed();
    const row = await getClient().db.AnyBasic.findOne({ where: { name: 'control' } });

    expect(dataOf(row)).toEqual({ n: 300 });
    expect(Object.hasOwn(dataOf(row), '__proto__')).toBe(false);
  });

  test('the global prototype is untouched', async () => {
    await seed();
    await getClient().$raw(
      sql`CREATE any_basic:polluter SET name = 'polluter', data = { "__proto__": { "polluted": true }, "constructor": { "polluted": true } }`,
    );
    await getClient().db.AnyBasic.findMany();

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('a non-object __proto__ value is stored and read back as an own key', async () => {
    await getClient().$raw(sql`CREATE any_basic:scalar SET name = 'scalar', data = { "__proto__": 7, "k": 1 }`);
    const data = dataOf(await getClient().db.AnyBasic.findOne({ where: { name: 'scalar' } }));

    expect(data.k).toBe(1);
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
  });
});
