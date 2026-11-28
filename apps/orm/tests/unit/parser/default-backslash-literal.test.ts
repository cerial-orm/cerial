/**
 * Unit Tests: a backslash inside a quoted @default is a literal character
 *
 * The schema language has no escape rule: a quote always ends its string, so the
 * comment stripper and the decorator reader must agree on where a string stops.
 */

import { describe, expect, test } from 'bun:test';
import { parse } from '../../../src/parser/parser';

const defaultValue = (fieldLine: string) => {
  const { ast, errors } = parse(`model M {\n  id Record @id\n  ${fieldLine}\n}\n`);
  const field = ast.models[0]?.fields.find((f) => f.name === 'a');

  return { errors, value: field?.decorators.find((d) => d.type === 'default')?.value };
};

describe('backslash in a quoted default', () => {
  test('a trailing backslash stays and the comment after the string is stripped', () => {
    expect(defaultValue("a String @default('C:\\') // note")).toEqual({ errors: [], value: 'C:\\' });
  });

  test("'it\\'s' keeps its text between the outer quotes", () => {
    expect(defaultValue("a String @default('it\\'s')")).toEqual({ errors: [], value: "it\\'s" });
  });

  test('a // outside the quotes is a comment', () => {
    expect(defaultValue("a String @default('x') // @default('y')")).toEqual({ errors: [], value: 'x' });
  });
});
