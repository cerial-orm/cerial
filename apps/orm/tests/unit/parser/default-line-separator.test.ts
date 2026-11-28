/**
 * Unit Tests: U+2028 and U+2029 inside a quoted @default / @defaultAlways argument
 *
 * Both are legal characters in a string and stay in the value; a plain newline is still not one.
 */

import { describe, expect, test } from 'bun:test';
import { parse } from '../../../src/parser/parser';

const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

const defaultOf = (decorator: string, value: string, quote = "'") => {
  const { ast, errors } = parse(
    `model M {\n  id Record @id\n  a String @${decorator}(${quote}${value}${quote}) // note\n  b String\n}\n`,
  );
  const field = ast.models[0]?.fields.find((f) => f.name === 'a');

  return { errors, field, decorator: field?.decorators.find((d) => d.type === decorator) };
};

describe('line separators inside a quoted default', () => {
  test.each([
    ['U+2028 alone', LS],
    ['U+2029 alone', PS],
    ['U+2028 inside', `a${LS}b`],
    ['U+2029 inside', `a${PS}b`],
    ['U+2028 leading', `${LS}a`],
    ['U+2029 trailing', `a${PS}`],
    ['both', `${LS}${PS}`],
    ['with //', `a${LS}//${PS}b`],
  ])('%s keeps its value', (_label, value) => {
    for (const quote of ["'", '"']) {
      const { errors, decorator } = defaultOf('default', value, quote);

      expect(errors).toEqual([]);
      expect(decorator).toMatchObject({ type: 'default', value });
    }
  });

  test('@defaultAlways keeps them too', () => {
    const { errors, decorator } = defaultOf('defaultAlways', `a${LS}b${PS}`);

    expect(errors).toEqual([]);
    expect(decorator).toMatchObject({ type: 'defaultAlways', value: `a${LS}b${PS}` });
  });

  test('the field after it is still its own declaration', () => {
    const { ast } = parse(`model M {\n  id Record @id\n  a String @default('a${LS}b')\n  b String\n}\n`);

    expect(ast.models[0]!.fields.map((f) => f.name)).toEqual(['id', 'a', 'b']);
  });
});

describe('a plain newline is unchanged', () => {
  test('a newline inside the quotes still ends the declaration', () => {
    const { errors } = parse("model M {\n  id Record @id\n  a String @default('a\nb')\n}\n");

    expect(errors.length).toBeGreaterThan(0);
  });
});
