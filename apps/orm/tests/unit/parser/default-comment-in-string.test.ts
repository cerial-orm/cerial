/**
 * Unit Tests: a '//' inside a quoted @default / @defaultAlways argument
 *
 * A '//' inside quotes is part of the value; one outside quotes still starts a comment.
 */

import { describe, expect, test } from 'bun:test';
import { parse } from '../../../src/parser/parser';
import { parseFieldDeclaration } from '../../../src/parser/types/model/field-declaration-parser';

const defaultOf = (line: string) => {
  const result = parseFieldDeclaration(line, 1);
  const decorator = result.field?.decorators.find((d) => d.type === 'default' || d.type === 'defaultAlways');

  return { error: result.error, decoratorErrors: result.decoratorErrors, decorator, field: result.field };
};

describe('quoted default holding //', () => {
  test.each([
    ["a String @default('a//b')", 'a//b'],
    ['a String @default("http://x")', 'http://x'],
    ["a String @default('//')", '//'],
    ["a String @default('a // b')", 'a // b'],
    ["a String @default('x//')", 'x//'],
  ])('%s keeps its whole value', (line, value) => {
    const { error, decoratorErrors, decorator } = defaultOf(line);

    expect(error).toBeNull();
    expect(decoratorErrors).toBeUndefined();
    expect(decorator).toMatchObject({ type: 'default', value });
  });

  test('@defaultAlways keeps a // too', () => {
    expect(defaultOf("a String @defaultAlways('http://x')").decorator).toMatchObject({
      type: 'defaultAlways',
      value: 'http://x',
    });
  });

  test('a trailing comment after the closing quote is still stripped', () => {
    const { decorator, decoratorErrors } = defaultOf("a String @default('a//b') // note");

    expect(decoratorErrors).toBeUndefined();
    expect(decorator).toMatchObject({ value: 'a//b' });
  });

  test('a decorator after the quoted default is still read', () => {
    const { field } = defaultOf("a String @default('a//b') @unique // note");

    expect(field?.decorators.map((d) => d.type)).toEqual(['default', 'unique']);
  });

  test('the value reaches the model through parse()', () => {
    const { ast, errors } = parse("model M {\n  id Record @id\n  a String @default('http://x') // note\n}\n");
    const field = ast.models[0]!.fields.find((f) => f.name === 'a');

    expect(errors).toEqual([]);
    expect(field?.decorators.find((d) => d.type === 'default')).toMatchObject({ value: 'http://x' });
  });
});

describe('a // outside quotes still starts a comment', () => {
  test('after a plain field', () => {
    const { field, error } = defaultOf('a String // note @unique');

    expect(error).toBeNull();
    expect(field?.decorators).toEqual([]);
  });

  test('before a decorator, even when a quote follows', () => {
    const { field } = defaultOf("a String // @default('x')");

    expect(field?.decorators).toEqual([]);
  });

  test('after an unquoted default', () => {
    expect(defaultOf('a Duration @default(1h30m) // 1h//2').decorator).toMatchObject({ value: '1h30m' });
  });

  test('a quote that closes nothing does not hide the comment', () => {
    const { decoratorErrors } = defaultOf("a String @default('a // note");

    expect(decoratorErrors?.length).toBe(1);
  });
});
