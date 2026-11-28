/**
 * Unit tests: the retry contract of `executeQuerySingle`.
 *
 * Only a caller that passes `maxRetries` gets a retry, and only for a transaction conflict. The builders
 * call it with no options, so their internal reads and writes make exactly one attempt.
 */

import { describe, expect, test } from 'bun:test';
import { QueryError, type Surreal } from 'surrealdb';
import { executeQuerySingle } from '../../../src/query/executor';

const conflict = (tag: string): QueryError =>
  new QueryError({ kind: 'Query', message: tag, details: { kind: 'TransactionConflict' } });

/** A database whose n-th `query().collect()` throws or resolves with the n-th scripted outcome. */
function scriptedDb(outcomes: Array<{ throws: unknown } | { rows: unknown[] }>): {
  db: Surreal;
  queries: () => number;
} {
  let queries = 0;
  const db = {
    query: () => ({
      collect: async () => {
        const outcome = outcomes[queries++];
        if (!outcome) throw new Error('unscripted query call');
        if ('throws' in outcome) throw outcome.throws;

        return [outcome.rows];
      },
    }),
  } as unknown as Surreal;

  return { db, queries: () => queries };
}

const query = { text: 'SELECT * FROM user:1', vars: {} };

describe('executeQuerySingle retry contract', () => {
  test('a conflict with maxRetries 1 is retried and the second result is returned', async () => {
    const { db, queries } = scriptedDb([{ throws: conflict('first') }, { rows: [{ id: 'second' }] }]);

    const result = await executeQuerySingle(db, query, { maxRetries: 1 });

    expect(result).toEqual({ id: 'second' });
    expect(queries()).toBe(2);
  });

  test('a conflict with no options throws the first error after one attempt', async () => {
    const first = conflict('first');
    const { db, queries } = scriptedDb([{ throws: first }, { rows: [{ id: 'second' }] }]);

    await expect(executeQuerySingle(db, query)).rejects.toBe(first);
    expect(queries()).toBe(1);
  });

  test('a conflict with an empty options object makes one attempt', async () => {
    const first = conflict('first');
    const { db, queries } = scriptedDb([{ throws: first }, { rows: [{ id: 'second' }] }]);

    await expect(executeQuerySingle(db, query, {})).rejects.toBe(first);
    expect(queries()).toBe(1);
  });

  test('a conflict with maxRetries 0 makes one attempt', async () => {
    const first = conflict('first');
    const { db, queries } = scriptedDb([{ throws: first }, { rows: [{ id: 'second' }] }]);

    await expect(executeQuerySingle(db, query, { maxRetries: 0 })).rejects.toBe(first);
    expect(queries()).toBe(1);
  });

  test('a non-conflict error is never retried, even with retries allowed', async () => {
    const timedOut = new QueryError({ kind: 'Query', message: 'timed out', details: { kind: 'TimedOut' } });
    const { db, queries } = scriptedDb([{ throws: timedOut }, { rows: [{ id: 'second' }] }]);

    await expect(executeQuerySingle(db, query, { maxRetries: 3 })).rejects.toBe(timedOut);
    expect(queries()).toBe(1);
  });

  test('a plain error is never retried', async () => {
    const plain = new Error('connection closed');
    const { db, queries } = scriptedDb([{ throws: plain }, { rows: [{ id: 'second' }] }]);

    await expect(executeQuerySingle(db, query, { maxRetries: 3 })).rejects.toBe(plain);
    expect(queries()).toBe(1);
  });

  test('the last conflict is thrown once maxRetries is spent', async () => {
    const last = conflict('last');
    const { db, queries } = scriptedDb([{ throws: conflict('first') }, { throws: last }, { rows: [{ id: 'third' }] }]);

    await expect(executeQuerySingle(db, query, { maxRetries: 1 })).rejects.toBe(last);
    expect(queries()).toBe(2);
  });
});
