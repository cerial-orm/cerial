/**
 * E2E Tests: select over an array-of-tuples field
 *
 * A sub-select on `NmWithLeaf[]` narrows the object element of every entry, the way a single tuple is narrowed:
 * each entry stays a tuple with its primitive element, and an empty array stays empty.
 *
 * Schema: nested-membership.cerial
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type CerialClient,
  cleanupTables,
  createTestClient,
  tables,
  testConfig,
  truncateTables,
} from '../../test-helper';

describe('E2E Tuples: select over an array of tuples', () => {
  let client: CerialClient;

  beforeAll(async () => {
    client = createTestClient();
    await client.connect(testConfig);
    await cleanupTables(client, tables.nestedMembership);
  });

  afterAll(async () => {
    await client.disconnect();
  });

  beforeEach(async () => {
    await truncateTables(client, tables.nestedMembership);
  });

  test('narrows the object element of a single entry', async () => {
    const created = await client.db.NmTupleDoc.create({
      data: { name: 'A', withLeaves: [['one', { grade: 'LOW', code: 'a1' }]] },
    });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: { 1: { grade: true } } },
    });

    expect(result!.withLeaves).toEqual([['one', { grade: 'LOW' }]]);
  });

  test('narrows every entry of several', async () => {
    const created = await client.db.NmTupleDoc.create({
      data: {
        name: 'A',
        withLeaves: [
          ['one', { grade: 'LOW', code: 'a1' }],
          ['two', { grade: 'HIGH', code: 7 }],
          ['three', { grade: 'MID' }],
        ],
      },
    });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: { 1: { grade: true } } },
    });

    expect(result!.withLeaves).toEqual([
      ['one', { grade: 'LOW' }],
      ['two', { grade: 'HIGH' }],
      ['three', { grade: 'MID' }],
    ]);
  });

  test('selecting another sub-key narrows to that key', async () => {
    const created = await client.db.NmTupleDoc.create({
      data: { name: 'A', withLeaves: [['one', { grade: 'LOW', code: 'a1' }]] },
    });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: { 1: { code: true } } },
    });

    expect(result!.withLeaves).toEqual([['one', { code: 'a1' }]]);
  });

  test('an element selected as true keeps the whole object', async () => {
    const created = await client.db.NmTupleDoc.create({
      data: { name: 'A', withLeaves: [['one', { grade: 'MID', code: 'b2' }]] },
    });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: { 1: true } },
    });

    expect(result!.withLeaves).toEqual([['one', { grade: 'MID', code: 'b2' }]]);
  });

  test('true returns the whole array', async () => {
    const created = await client.db.NmTupleDoc.create({
      data: { name: 'A', withLeaves: [['one', { grade: 'MID', code: 'b2' }]] },
    });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: true },
    });

    expect(result!.withLeaves).toEqual([['one', { grade: 'MID', code: 'b2' }]]);
  });

  test('an empty array stays empty', async () => {
    const created = await client.db.NmTupleDoc.create({ data: { name: 'A', withLeaves: [] } });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: { 1: { grade: true } } },
    });

    expect(result!.withLeaves).toEqual([]);
  });

  test('an omitted array reads back empty', async () => {
    const created = await client.db.NmTupleDoc.create({ data: { name: 'A' } });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { withLeaves: { 1: { grade: true } } },
    });

    expect(result!.withLeaves).toEqual([]);
  });

  test('combines with a plain field and a named-element tuple array', async () => {
    const created = await client.db.NmTupleDoc.create({
      data: {
        name: 'A',
        withLeaves: [['one', { grade: 'LOW', code: 'a1' }]],
        nameds: [{ tag: 't', leaf: { grade: 'HIGH', code: 7 } }],
      },
    });

    const result = await client.db.NmTupleDoc.findUnique({
      where: { id: created.id },
      select: { name: true, withLeaves: { 1: { grade: true } }, nameds: { leaf: { grade: true } } },
    });

    expect(result!.name).toBe('A');
    expect(result!.withLeaves).toEqual([['one', { grade: 'LOW' }]]);
    expect(result!.nameds).toEqual([['t', { grade: 'HIGH' }]]);
  });

  test('findMany narrows every row independently', async () => {
    await client.db.NmTupleDoc.create({
      data: { name: 'A', withLeaves: [['one', { grade: 'LOW', code: 'a1' }]] },
    });
    await client.db.NmTupleDoc.create({ data: { name: 'B', withLeaves: [] } });
    await client.db.NmTupleDoc.create({
      data: {
        name: 'C',
        withLeaves: [
          ['x', { grade: 'HIGH', code: 7 }],
          ['y', { grade: 'MID' }],
        ],
      },
    });

    const result = await client.db.NmTupleDoc.findMany({
      select: { name: true, withLeaves: { 1: { grade: true } } },
      orderBy: { name: 'asc' },
    });

    expect(result.map((r) => r.withLeaves)).toEqual([
      [['one', { grade: 'LOW' }]],
      [],
      [
        ['x', { grade: 'HIGH' }],
        ['y', { grade: 'MID' }],
      ],
    ]);
  });
});
