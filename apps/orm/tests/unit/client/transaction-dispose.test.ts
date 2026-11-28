import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import type { SurrealTransaction } from 'surrealdb';
import { CerialTransaction } from '../../../src/client';
import type { ModelRegistry } from '../../../src/types';

function stubTransaction(cancel: () => Promise<void>): CerialTransaction {
  const txn = { cancel } as unknown as SurrealTransaction;

  return new CerialTransaction(txn, {} as ModelRegistry);
}

// The cancel is not awaited by the sync dispose, so let its promise settle before asserting.
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('CerialTransaction [Symbol.dispose]', () => {
  let warn: ReturnType<typeof spyOn>;

  beforeEach(() => {
    warn = spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  test('a cancel that resolves warns nothing and marks the transaction cancelled', async () => {
    const txn = stubTransaction(async () => {});

    txn[Symbol.dispose]();
    await settle();

    expect(txn.state).toBe('cancelled');
    expect(warn).not.toHaveBeenCalled();
  });

  test('a cancel that rejects warns once with the database error message', async () => {
    const txn = stubTransaction(async () => {
      throw new Error('connection lost');
    });

    txn[Symbol.dispose]();
    await settle();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('connection lost');
    expect(txn.state).toBe('cancelled');
  });

  test('a non-Error rejection is still reported', async () => {
    const txn = stubTransaction(() => Promise.reject('plain failure'));

    txn[Symbol.dispose]();
    await settle();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('plain failure');
  });

  test('disposing an already cancelled transaction does not cancel again', async () => {
    let calls = 0;
    const txn = stubTransaction(async () => {
      calls++;
    });

    txn[Symbol.dispose]();
    txn[Symbol.dispose]();
    await settle();

    expect(calls).toBe(1);
  });
});
