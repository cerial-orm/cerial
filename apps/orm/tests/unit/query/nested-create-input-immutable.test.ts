/**
 * A nested create compiles from the object it is handed without writing to it: the foreign key a
 * single connect sets reaches the emitted content, and the caller's `data` stays as it was.
 */

import { describe, expect, test } from 'bun:test';
import { astToRegistry } from '../../../src/parser/model-metadata';
import { parse } from '../../../src/parser/parser';
import { buildCreateWithNestedTransaction } from '../../../src/query/builders/nested-builder';

const { ast } = parse(`
model User {
  id Record @id
  email Email @unique
  name String
  profileId Record?
  profile Relation? @field(profileId) @model(Profile)
}

model Profile {
  id Record @id
  bio String?
}
`);
const userModel = astToRegistry(ast).User!;
const registry = astToRegistry(ast);

const deepFreeze = <T extends object>(value: T): T => {
  for (const inner of Object.values(value)) {
    if (inner && typeof inner === 'object') deepFreeze(inner);
  }

  return Object.freeze(value);
};

const connectOps = () => new Map([['profile', { connect: 'profile:123' }]]);

describe('nested create leaves the caller input untouched', () => {
  test('a single connect compiles from a deep-frozen data object without throwing', () => {
    const data = deepFreeze({ email: 'a@x.io', name: 'A' });

    expect(() => buildCreateWithNestedTransaction(userModel, data, connectOps(), registry)).not.toThrow();
  });

  test('the data object has no foreign key after a single connect', () => {
    const data: Record<string, unknown> = { email: 'a@x.io', name: 'A' };
    buildCreateWithNestedTransaction(userModel, data, connectOps(), registry);

    expect(data).toEqual({ email: 'a@x.io', name: 'A' });
  });

  test('the foreign key the connect set is in the emitted content', () => {
    const query = buildCreateWithNestedTransaction(
      userModel,
      deepFreeze({ email: 'a@x.io', name: 'A' }),
      connectOps(),
      registry,
    );
    const content = Object.values(query.vars).find(
      (value) => typeof value === 'object' && value !== null && 'email' in value,
    ) as Record<string, unknown>;

    expect(content.email).toBe('a@x.io');
    expect(content.name).toBe('A');
    expect(content.profileId).toBeDefined();
  });

  test('compiling twice from one data object gives the same query text and content', () => {
    const data = { email: 'a@x.io', name: 'A' };
    const first = buildCreateWithNestedTransaction(userModel, data, connectOps(), registry);
    const second = buildCreateWithNestedTransaction(userModel, data, connectOps(), registry);

    expect(second.text).toBe(first.text);
    expect(second.vars.content_main).toEqual(first.vars.content_main);
  });

  test('a nested create compiles from a deep-frozen data object', () => {
    const ops = new Map([['profile', { create: { bio: 'b' } }]]);

    expect(() =>
      buildCreateWithNestedTransaction(userModel, deepFreeze({ email: 'a@x.io', name: 'A' }), ops, registry),
    ).not.toThrow();
  });
});
