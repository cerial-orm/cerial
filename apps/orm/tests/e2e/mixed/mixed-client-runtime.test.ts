import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { generateSingleSchema } from '../../../src/cli/generate';
import { cleanupTempDir, createTempOutputDir, getFixturePath } from '../../fixtures/multi-schema/helpers';
import {
  connectionFor,
  importClient,
  type ModelDelegate,
  rawQuery,
  type Row,
  type RuntimeClient,
} from '../multi-schema/runtime-helpers';

// The mixed client's tables are not in the e2e registry, so this spec owns a database of its own and removes it after
const DATABASE = 'mixed_client_runtime';

interface UpdatableDelegate extends ModelDelegate {
  updateMany(args: { where: Row; data: Row }): Promise<Row[]>;
}

const account = (id: number, name: string): Record<string, unknown> => ({
  id,
  name,
  address: { street: 'Main St', city: 'Oslo' },
  spot: [1.5, 2.5],
  tier: 'basic',
  role: 'USER',
});

const purchase = (id: number, accountId: unknown): Record<string, unknown> => ({
  id,
  accountId,
  meta: { note: 'first', weight: 3 },
  pair: [1, 2],
  priority: 'low',
  status: 'OPEN',
});

describe('client generated from a .cerial and a TypeScript model', () => {
  let tempDir: string;
  let client: RuntimeClient;

  beforeAll(async () => {
    tempDir = await createTempOutputDir();
    // The TypeScript half imports handles written beside its sources, so generate from a copy of the fixture
    const source = join(tempDir, 'source');
    const output = join(tempDir, 'client');
    await mkdir(source, { recursive: true });
    await cp(getFixturePath('../mixed/schema'), source, { recursive: true });
    const result = await generateSingleSchema({ schemaPath: source, outputDir: output, logLevel: 'minimal' });
    expect(result.errors).toEqual([]);
    expect(result.success).toBe(true);

    const Client = await importClient(output, 'CerialClient');
    client = new Client();
    await client.connect(connectionFor(DATABASE));
    await client.migrate();
  });

  afterAll(async () => {
    await client?.disconnect();
    await rawQuery(`REMOVE DATABASE IF EXISTS ${DATABASE};`);
    await cleanupTempDir(tempDir);
  });

  beforeEach(async () => {
    for (const model of ['Ticket', 'Purchase', 'Account']) await client.db[model]!.deleteMany({ where: {} });
  });

  it('exposes the models of both authoring forms', () => {
    expect(Object.keys(client.db).sort()).toEqual(['Account', 'Purchase', 'Ticket']);
  });

  it('creates and finds a .cerial model that uses TypeScript-declared types', async () => {
    await client.db.Account!.create({ data: account(1, 'Ada') });

    expect(await client.db.Account!.findOne({ where: { name: 'Ada' } })).toMatchObject({
      name: 'Ada',
      address: { street: 'Main St', city: 'Oslo' },
      spot: [1.5, 2.5],
      tier: 'basic',
      role: 'USER',
    });
  });

  it('creates and finds a TypeScript model that uses .cerial-declared types', async () => {
    const owner = await client.db.Account!.create({ data: account(1, 'Ada') });
    await client.db.Purchase!.create({ data: purchase(10, owner.id) });

    expect(await client.db.Purchase!.findOne({ where: { id: 10 } })).toMatchObject({
      meta: { note: 'first', weight: 3 },
      pair: [1, 2],
      priority: 'low',
      status: 'OPEN',
    });
  });

  it('updates and deletes on both sides', async () => {
    const owner = await client.db.Account!.create({ data: account(1, 'Ada') });
    await client.db.Purchase!.create({ data: purchase(10, owner.id) });

    const accounts = client.db.Account as UpdatableDelegate;
    const purchases = client.db.Purchase as UpdatableDelegate;
    const updatedAccounts = await accounts.updateMany({ where: { id: 1 }, data: { name: 'Grace', tier: 'premium' } });
    const updatedPurchases = await purchases.updateMany({
      where: { id: 10 },
      data: { status: 'CLOSED', meta: { note: 'second', weight: 4 } },
    });
    expect(updatedAccounts).toEqual([expect.objectContaining({ name: 'Grace', tier: 'premium' })]);
    expect(updatedPurchases).toEqual([
      expect.objectContaining({ status: 'CLOSED', meta: { note: 'second', weight: 4 } }),
    ]);

    expect(await client.db.Purchase!.deleteMany({ where: { id: 10 } })).toBe(1);
    expect(await client.db.Account!.deleteMany({ where: { id: 1 } })).toBe(1);
    expect(await client.db.Purchase!.count()).toBe(0);
    expect(await client.db.Account!.count()).toBe(0);
  });

  it('follows a relation from the TypeScript model to the .cerial model and back', async () => {
    const owner = await client.db.Account!.create({ data: account(1, 'Ada') });
    await client.db.Purchase!.create({ data: purchase(10, owner.id) });
    await client.db.Purchase!.create({ data: purchase(11, owner.id) });

    const purchaseArgs = { where: { id: 10 }, include: { account: true } };
    const accountArgs = { where: { id: 1 }, include: { purchases: true } };
    const purchaseWithAccount = await client.db.Purchase!.findOne(purchaseArgs);
    const accountWithPurchases = await client.db.Account!.findOne(accountArgs);

    expect(purchaseWithAccount?.account).toMatchObject({ name: 'Ada' });
    expect(accountWithPurchases?.purchases).toHaveLength(2);
  });

  it('follows a relation from the .cerial model to the TypeScript model', async () => {
    const owner = await client.db.Account!.create({ data: account(1, 'Ada') });
    const bought = await client.db.Purchase!.create({ data: purchase(10, owner.id) });
    await client.db.Ticket!.create({ data: { id: 1, title: 'refund', purchaseId: bought.id } });

    const ticketArgs = { where: { id: 1 }, include: { purchase: true } };
    const ticket = await client.db.Ticket!.findOne(ticketArgs);

    expect(ticket?.purchase).toMatchObject({ meta: { note: 'first', weight: 3 } });
  });

  it('refuses a TypeScript model row without its required foreign key', async () => {
    await expect(
      (async () => {
        await client.db.Purchase!.create({ data: purchase(10, undefined) });
      })(),
    ).rejects.toThrow();
    expect(await client.db.Purchase!.count()).toBe(0);
  });

  it('refuses an undeclared key on the TypeScript-declared model', async () => {
    const owner = await client.db.Account!.create({ data: account(1, 'Ada') });

    await expect(
      (async () => {
        await client.db.Purchase!.create({ data: { ...purchase(10, owner.id), bogus: 'x' } });
      })(),
    ).rejects.toThrow();
    expect(await client.db.Purchase!.count()).toBe(0);
  });

  it('refuses an undeclared key on the .cerial model, as it does on the TypeScript one', async () => {
    await expect(
      (async () => {
        await client.db.Account!.create({ data: { ...account(1, 'Ada'), bogus: 'x' } });
      })(),
    ).rejects.toThrow();
    expect(await client.db.Account!.count()).toBe(0);
  });
});
