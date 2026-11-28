/**
 * Unit Tests: a ')' inside a quoted @default / @defaultAlways argument
 *
 * The argument ends at the closing quote, not at the first ')'. A backslash stays literal.
 */

import { describe, expect, test } from 'bun:test';
import { parse } from '../../../src/parser/parser';
import { parseFieldDeclaration } from '../../../src/parser/types/model/field-declaration-parser';

const defaultOf = (line: string) => {
  const result = parseFieldDeclaration(line, 1);
  const decorator = result.field?.decorators.find((d) => d.type === 'default' || d.type === 'defaultAlways');

  return { error: result.error, decorator, field: result.field };
};

describe('quoted default holding a closing parenthesis', () => {
  test.each([
    ["a String @default('a)b')", 'a)b'],
    ['a String @default("(x)")', '(x)'],
    ["a String @default('))')", '))'],
    ["a String @default('(')", '('],
  ])('%s keeps its whole value', (line, value) => {
    const { error, decorator, field } = defaultOf(line);
    expect(error).toBeNull();
    expect(field?.name).toBe('a');
    expect(field?.type).toBe('string');
    expect(decorator).toMatchObject({ type: 'default', value });
  });

  test('@defaultAlways keeps a closing parenthesis too', () => {
    const { error, decorator } = defaultOf("a String @defaultAlways('x)y')");
    expect(error).toBeNull();
    expect(decorator).toMatchObject({ type: 'defaultAlways', value: 'x)y' });
  });

  test('a decorator after the quoted default is still read', () => {
    const { field } = defaultOf("a String @default('a)b') @unique");
    expect(field?.decorators.map((d) => d.type)).toEqual(['default', 'unique']);
  });

  test('the value reaches the model through parse()', () => {
    const { ast } = parse("model M {\n  id Record @id\n  a String @default('a)b') // note\n}\n");
    const field = ast.models[0]!.fields.find((f) => f.name === 'a');
    expect(field?.decorators.find((d) => d.type === 'default')).toMatchObject({ value: 'a)b' });
  });
});

describe('unchanged behaviour', () => {
  test('a trailing backslash stays literal and the comment is stripped', () => {
    const { ast } = parse("model M {\n  id Record @id\n  a String @default('C:\\') // note\n}\n");
    const field = ast.models[0]!.fields.find((f) => f.name === 'a');
    expect(field?.decorators.find((d) => d.type === 'default')).toMatchObject({ value: 'C:\\' });
  });

  test('unquoted defaults are read as before', () => {
    expect(defaultOf('a Duration @default(1h30m)').decorator).toMatchObject({ type: 'default', value: '1h30m' });
    expect(defaultOf('a String? @default(null)').decorator).toMatchObject({ type: 'default', value: null });
  });
});

describe('unterminated quoted default', () => {
  test("@default('a) is refused naming the field", () => {
    const { errors } = parse("model M {\n  id Record @id\n  a String @default('a)\n}\n");
    expect(errors.map((e) => e.message)).toEqual(["Decorator '@default' on 'a' has an unterminated string argument"]);
  });

  test('a bare @default is still reported as missing its value', () => {
    const { errors } = parse('model M {\n  id Record @id\n  a String @default\n}\n');
    expect(errors.map((e) => e.message)).toEqual(["Decorator '@default' requires a value. Use @default(value)"]);
  });
});
