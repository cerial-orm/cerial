/**
 * A string literal the canonical form rewrites reaches emitted migration text (a DEFAULT, USING and FALLBACK, a
 * field type), so each hostile value is evaluated by the server: the rewritten literal returns the original
 * value, and a statement built from it runs as exactly one statement and leaves a canary table alone.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { escapeSurqlString } from '../../src/generators/shared';
import { canonicalExpression, canonicalType } from '../../src/migrations';
import { run, withScratchDatabase, type ScratchDatabase } from './surrealdb-facts/helpers';

const BS = String.fromCharCode(92);
const LS = String.fromCharCode(0x2028);

const VALUES: ReadonlyArray<readonly [string, string]> = [
  ['plain', 'plain'],
  ['single quote', "it's"],
  ['trailing backslash', `abc${BS}`],
  ['backslash then single quote', `a${BS}'b`],
  ['backslash before each quote kind', `x${BS}'y${BS}"z`],
  ['both quote kinds', `it's "x"`],
  ['statement breakout', "'; REMOVE TABLE canary; '"],
  ['breakout after a quote', "x'; REMOVE TABLE canary; --"],
  ['breakout with a double quote', '"; REMOVE TABLE canary; "'],
  ['breakout after a backslash', `${BS}'; REMOVE TABLE canary; --`],
  ['line separator', `a${LS}b`],
  ['line feed', 'a\nb'],
];

let db: ScratchDatabase;

beforeAll(async () => {
  db = await withScratchDatabase('litquotehostile');
});

afterAll(async () => {
  await db.remove();
});

/** The literal the DDL generator writes for a value */
const emitted = (value: string): string => `'${escapeSurqlString(value)}'`;

async function canaryExists(): Promise<boolean> {
  const [info] = await run(db, 'INFO FOR DB;');

  return 'canary' in (info!.result as { tables: Record<string, string> }).tables;
}

describe.each(VALUES)('hostile value: %s', (label, value) => {
  const table = `t_${label.replace(/\W/g, '_')}`;

  test('the rewritten default evaluates to the original value, as one statement', async () => {
    await run(db, 'DEFINE TABLE IF NOT EXISTS canary;');
    const responses = await run(db, `RETURN ${canonicalExpression(emitted(value))};`);

    expect(responses).toHaveLength(1);
    expect(responses[0]).toEqual({ status: 'OK', result: value });
    expect(await canaryExists()).toBe(true);
  });

  test('a rewritten variant accepts the original value and refuses another', async () => {
    await run(db, 'DEFINE TABLE IF NOT EXISTS canary;');
    const kind = canonicalType(`${emitted(value)} | 'other'`);
    const [define, created, refused] = await run(
      db,
      `DEFINE TABLE ${table}_v SCHEMAFULL; DEFINE FIELD f ON ${table}_v TYPE ${kind}; CREATE ${table}_v SET f = ${emitted(value)}; CREATE ${table}_v SET f = 'zzz-not-a-variant';`,
    ).then((all) => [all[1], all[2], all[3]]);

    expect(define).toEqual({ status: 'OK', result: null });
    expect(created!.status).toBe('OK');
    expect((created!.result as Array<{ f: string }>)[0]!.f).toBe(value);
    expect(refused!.status).toBe('ERR');
    expect(await canaryExists()).toBe(true);
  });

  test('a migration step built from the rewritten default runs as one statement and stores the value', async () => {
    await run(db, 'DEFINE TABLE IF NOT EXISTS canary;');
    await run(
      db,
      `DEFINE TABLE ${table}_m SCHEMAFULL; DEFINE FIELD n ON ${table}_m TYPE int; CREATE ${table}_m:1 SET n = 1;`,
    );
    const literal = canonicalExpression(emitted(value));
    const responses = await run(
      db,
      `DEFINE FIELD OVERWRITE f ON TABLE ${table}_m TYPE string DEFAULT ${literal} MIGRATE EXISTING ROWS AS cerial_probe USING ${literal} FALLBACK ${literal};`,
    );

    expect(responses).toHaveLength(1);
    expect(responses[0]!.status).toBe('OK');
    const [rows] = await run(db, `SELECT f FROM ${table}_m;`);

    expect(rows!.result).toEqual([{ f: value }]);
    expect(await canaryExists()).toBe(true);
  });
});
