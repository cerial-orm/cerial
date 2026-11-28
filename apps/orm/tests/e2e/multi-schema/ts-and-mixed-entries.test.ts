import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import {
  connectionFor,
  type GeneratedFixture,
  generateFixture,
  importClient,
  type RuntimeClient,
  rawQuery,
} from './runtime-helpers';

const TS_DB = 'ms_tm_tsonly';
const MIXED_DB = 'ms_tm_mixed';

/** Table names the entry defined in a database, read from INFO FOR DB, without the migration bookkeeping tables. */
async function definedTables(database: string): Promise<string[]> {
  const res = (await rawQuery('INFO FOR DB;', database)) as { result?: { tables?: Record<string, string> } }[];

  return Object.keys(res[0]?.result?.tables ?? {})
    .filter((name) => !name.startsWith('_cerial'))
    .sort();
}

describe('a TypeScript-only entry and a mixed entry in one project', () => {
  let fixture: GeneratedFixture;
  let tsOnly: RuntimeClient;
  let mixed: RuntimeClient;

  beforeAll(async () => {
    await rawQuery(`DEFINE DATABASE IF NOT EXISTS ${TS_DB};`);
    await rawQuery(`DEFINE DATABASE IF NOT EXISTS ${MIXED_DB};`);
    fixture = await generateFixture('ts-and-mixed');
    expect(fixture.result.success).toBe(true);

    const TsOnlyClient = await importClient(fixture.outputs.tsonly!, 'TsonlyCerialClient');
    const MixedClient = await importClient(fixture.outputs.mixed!, 'MixedCerialClient');
    tsOnly = new TsOnlyClient();
    mixed = new MixedClient();
    await tsOnly.connect(connectionFor(TS_DB));
    await mixed.connect(connectionFor(MIXED_DB));
    await tsOnly.migrate();
    await mixed.migrate();
  });

  afterAll(async () => {
    await tsOnly?.disconnect();
    await mixed?.disconnect();
    await rawQuery(`REMOVE DATABASE IF EXISTS ${TS_DB};`);
    await rawQuery(`REMOVE DATABASE IF EXISTS ${MIXED_DB};`);
    await fixture?.cleanup();
  });

  it('exposes each entry only its own models', () => {
    expect(Object.keys(tsOnly.db)).toEqual(['MsTmItem']);
    expect(Object.keys(mixed.db).sort()).toEqual(['MsTmNote', 'MsTmThing']);
  });

  it('does not expose the TypeScript model of one entry on the other client', () => {
    expect(() => mixed.db.MsTmItem).toThrow('Unknown model "MsTmItem"');
    expect(() => tsOnly.db.MsTmThing).toThrow('Unknown model "MsTmThing"');
    expect(() => tsOnly.db.MsTmNote).toThrow('Unknown model "MsTmNote"');
  });

  it('migrates only the tables of its own entry into its database', async () => {
    expect(await definedTables(TS_DB)).toEqual(['ms_tm_item']);
    expect(await definedTables(MIXED_DB)).toEqual(['ms_tm_note', 'ms_tm_thing']);
  });

  it('creates and reads a TypeScript-declared model, applying its default', async () => {
    const item = await tsOnly.db.MsTmItem!.create({ data: { label: 'first' } });

    expect(await tsOnly.db.MsTmItem!.findOne({ where: { id: item.id } })).toMatchObject({ label: 'first', count: 0 });
    expect(await tsOnly.db.MsTmItem!.count()).toBe(1);
  });

  it('writes a TypeScript model and a schema-language model side by side in the mixed entry', async () => {
    const thing = await mixed.db.MsTmThing!.create({ data: { title: 'ts thing' } });
    const note = await mixed.db.MsTmNote!.create({ data: { body: 'cerial note', thingId: thing.id } });
    expect(await mixed.db.MsTmNote!.findOne({ where: { thingId: thing.id } })).toMatchObject({ body: 'cerial note' });

    expect(await mixed.db.MsTmThing!.findOne({ where: { id: thing.id } })).toMatchObject({ title: 'ts thing' });
    expect(await mixed.db.MsTmNote!.findOne({ where: { id: note.id } })).toMatchObject({ body: 'cerial note' });
  });

  it('keeps rows written through one client out of the other entry database', async () => {
    expect(await rawQuery('SELECT * FROM ms_tm_item;', MIXED_DB)).toMatchObject([{ status: 'ERR', kind: 'NotFound' }]);
    expect(await rawQuery('SELECT * FROM ms_tm_thing;', TS_DB)).toMatchObject([{ status: 'ERR', kind: 'NotFound' }]);
  });

  it('refuses a write to a model the entry does not have', async () => {
    expect(() => mixed.db.MsTmItem).toThrow('Unknown model "MsTmItem"');
    expect(await rawQuery('SELECT * FROM ms_tm_item;', MIXED_DB)).toMatchObject([{ status: 'ERR' }]);
  });
});
