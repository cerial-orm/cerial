/**
 * E2E: one `data` object, with a nested connect inside it, handed to `create` twice. Each call must
 * write a complete row linked to the connected record, so the first call leaves nothing behind in the
 * object that changes the second.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { type CerialClient, cleanupTables, createTestClient, tables, testConfig, truncateTables } from '../test-helper';

const TABLES = tables.basics;

describe('E2E Nested create reusing one data object', () => {
  let client: CerialClient;

  beforeAll(async () => {
    client = createTestClient();
    await client.connect(testConfig);
    await cleanupTables(client, TABLES);
  });

  afterAll(async () => {
    await client.disconnect();
  });

  beforeEach(async () => {
    await truncateTables(client, TABLES);
  });

  test('two creates from one object with a connect both link to the connected record', async () => {
    const user = await client.db.BasicsUser.create({
      data: { name: 'n', email: 'n@x.io', isActive: true },
    });
    const data = { bio: 'shared', user: { connect: user.id } };

    const first = await client.db.BasicsProfile.create({ data });
    const second = await client.db.BasicsProfile.create({ data });

    expect(first.id).not.toEqual(second.id);
    for (const row of [first, second]) {
      expect(row.bio).toBe('shared');
      expect(String(row.userId)).toBe(String(user.id));
    }
  });

  test('the reused object still holds only what the caller wrote', async () => {
    const user = await client.db.BasicsUser.create({
      data: { name: 'n', email: 'n@x.io', isActive: true },
    });
    const data = { bio: 'shared', user: { connect: user.id } };
    await client.db.BasicsProfile.create({ data });

    expect(Object.keys(data).sort()).toEqual(['bio', 'user']);
  });
});
