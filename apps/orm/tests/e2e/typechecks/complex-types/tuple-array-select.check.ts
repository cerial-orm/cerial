/**
 * Type checks for a select over an array-of-tuples field whose tuple holds an object element
 *
 * This file is verified with `tsc --noEmit`, NOT executed at runtime.
 * Run: bun run typecheck
 */

import { Test } from 'ts-toolbelt';
import type { GetNmTupleDocPayload, NmTupleDocSelect } from '../../generated';
import type { CerialClient } from '../../generated/client';

declare const db: CerialClient['db'];

// A sub-select on an array of tuples narrows the object element and keeps the tuple shape per entry
type Narrowed = GetNmTupleDocPayload<{ withLeaves: { 1: { grade: true } } }>;
type Entry = Narrowed['withLeaves'][number];

Test.checks([
  Test.check<Entry[0], string, Test.Pass>(),
  Test.check<Entry[1], { grade: 'LOW' | 'MID' | 'HIGH' }, Test.Pass>(),
  Test.check<Narrowed['withLeaves'] extends unknown[] ? 1 : 0, 1, Test.Pass>(),
  // The entry is a tuple, not an object keyed by element index
  Test.check<Entry extends readonly [unknown, unknown] ? 1 : 0, 1, Test.Pass>(),
]);

// A named-element tuple takes the same path
type Named = GetNmTupleDocPayload<{ nameds: { 1: { code: true } } }>['nameds'][number];
Test.checks([Test.check<Named[0], string, Test.Pass>()]);

// true keeps the whole array
type Whole = GetNmTupleDocPayload<{ withLeaves: true }>;
Test.checks([Test.check<Whole['withLeaves'][number][0], string, Test.Pass>()]);

// Element 1 is the object; selecting it as true or as a sub-select are both accepted
export const accepted: NmTupleDocSelect[] = [
  { withLeaves: true },
  { withLeaves: { 1: true } },
  { withLeaves: { 1: { grade: true } } },
];

// @ts-expect-error -- the object element has no key 'nope'
export const unknownElementKey: NmTupleDocSelect = { withLeaves: { 1: { nope: true } } };

// @ts-expect-error -- the tuple has no element 5
export const unknownElementIndex: NmTupleDocSelect = { withLeaves: { 5: true } };

export const viaClient = (): Promise<unknown> =>
  // @ts-expect-error -- an unknown key inside the object element is refused next to a valid one
  db.NmTupleDoc.findMany({ select: { name: true, withLeaves: { 1: { nope: true } } } });
