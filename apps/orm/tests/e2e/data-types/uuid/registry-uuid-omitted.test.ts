import { describe, expect, test } from 'bun:test';
import { CerialUuid } from 'cerial';
import { tables } from '../../test-helper';
import { setupDataTypeTests } from '../test-factory';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_V7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_A = '550e8400-e29b-41d4-a716-446655440000';
const UUID_B = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

describe('E2E UUID: omitted decorated sub-fields', () => {
  const { getClient } = setupDataTypeTests(tables.uuid);

  describe('object field', () => {
    test('omitted @uuid, @uuid4 and @uuid7 sub-fields are generated at the declared version', async () => {
      const client = getClient();
      const result = await client.db.UuidAutoObject.create({
        data: { name: 'obj', meta: { label: 'l', plainId: UUID_A } },
      });

      expect(CerialUuid.is(result.meta.autoId)).toBe(true);
      expect(result.meta.autoV4!.toString()).toMatch(UUID_V4_REGEX);
      expect(result.meta.autoV7!.toString()).toMatch(UUID_V7_REGEX);
      expect(result.meta.plainId.toString()).toBe(UUID_A);
    });

    test('the generated values are read back unchanged', async () => {
      const client = getClient();
      const created = await client.db.UuidAutoObject.create({
        data: { name: 'obj', meta: { label: 'l', plainId: UUID_A } },
      });
      const found = await client.db.UuidAutoObject.findOne({ where: { id: created.id } });

      expect(found?.meta.autoV7!.toString()).toBe(created.meta.autoV7!.toString());
      expect(found?.meta.autoV7!.toString()).toMatch(UUID_V7_REGEX);
    });

    test('an explicit value wins over generation', async () => {
      const client = getClient();
      const result = await client.db.UuidAutoObject.create({
        data: { name: 'obj', meta: { label: 'l', plainId: UUID_A, autoV7: UUID_B } },
      });

      expect(result.meta.autoV7!.toString()).toBe(UUID_B);
    });

    test('each create generates its own value', async () => {
      const client = getClient();
      const first = await client.db.UuidAutoObject.create({
        data: { name: 'a', meta: { label: 'l', plainId: UUID_A } },
      });
      const second = await client.db.UuidAutoObject.create({
        data: { name: 'b', meta: { label: 'l', plainId: UUID_A } },
      });

      expect(first.meta.autoV7!.toString()).not.toBe(second.meta.autoV7!.toString());
    });

    test('an omitted required sub-field without a decorator still refuses', async () => {
      const client = getClient();

      await expect(
        (async () => {
          // @ts-expect-error plainId is required and has no decorator
          await client.db.UuidAutoObject.create({ data: { name: 'obj', meta: { label: 'l' } } });
        })(),
      ).rejects.toThrow(/plainId/);
    });
  });

  describe('tuple element object', () => {
    test('omitted decorated sub-fields are generated at the declared version', async () => {
      const client = getClient();
      const result = await client.db.UuidAutoTuple.create({
        data: { name: 'tup', pair: ['l', { label: 'inner', plainId: UUID_A }] },
      });
      const element = result.pair[1];

      expect(CerialUuid.is(element.autoId)).toBe(true);
      expect(element.autoV4!.toString()).toMatch(UUID_V4_REGEX);
      expect(element.autoV7!.toString()).toMatch(UUID_V7_REGEX);
      expect(element.plainId.toString()).toBe(UUID_A);
    });

    test('an explicit value wins over generation', async () => {
      const client = getClient();
      const result = await client.db.UuidAutoTuple.create({
        data: { name: 'tup', pair: ['l', { label: 'inner', plainId: UUID_A, autoV7: UUID_B }] },
      });

      expect(result.pair[1].autoV7!.toString()).toBe(UUID_B);
    });

    test('an omitted required sub-field without a decorator still refuses', async () => {
      const client = getClient();

      await expect(
        (async () => {
          // @ts-expect-error plainId is required and has no decorator
          await client.db.UuidAutoTuple.create({ data: { name: 'tup', pair: ['l', { label: 'inner' }] } });
        })(),
      ).rejects.toThrow(/plainId/);
    });
  });
});
