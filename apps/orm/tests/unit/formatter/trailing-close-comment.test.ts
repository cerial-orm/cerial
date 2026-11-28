/**
 * A comment after a block's closing brace stays on that brace: it was moved above the block or dropped.
 */

import { describe, expect, test } from 'bun:test';
import { formatCerialSource } from '../../../src/formatter/formatter';

function format(source: string, options?: Parameters<typeof formatCerialSource>[1]): string {
  const result = formatCerialSource(source, options);
  if (result.error) throw new Error(result.error.message);

  return result.formatted;
}

function expectStable(source: string): void {
  const once = format(source);

  expect(format(once)).toBe(once);
}

const HONOR = { inlineConstructStyle: 'honor' } as const;

const MULTI_LINE = [
  ['enum', 'enum Role {\n  A,\n  B\n}'],
  ['literal', "literal Status {\n  'a',\n  'b'\n}"],
  ['model', 'model M {\n  id Record @id\n}'],
  ['object', 'object O {\n  a Int\n}'],
  ['tuple', 'tuple T {\n  Int,\n  Int\n}'],
] as const;

const SINGLE_LINE = [
  ['enum', 'enum Role { A, B }'],
  ['literal', "literal Status { 'a', 'b' }"],
  ['tuple', 'tuple T { Int, Int }'],
] as const;

describe('comment after the closing brace', () => {
  for (const marker of ['//', '#']) {
    for (const [kind, block] of MULTI_LINE) {
      test(`${kind} keeps a \`${marker}\` comment on its closing brace`, () => {
        const source = `${block} ${marker} note\n`;

        expect(format(source)).toBe(source);
        expectStable(source);
      });
    }

    for (const [kind, block] of SINGLE_LINE) {
      test(`single-line ${kind} keeps a \`${marker}\` comment after its brace`, () => {
        const source = `${block} ${marker} note\n`;

        expect(format(source, HONOR)).toBe(source);
        expect(format(format(source, HONOR), HONOR)).toBe(source);
      });
    }
  }

  test('by default a single-line enum is expanded and its comment moves to the closing brace', () => {
    expect(format('enum Role { A, B } // note\n')).toBe('enum Role {\n  A,\n  B\n} // note\n');
  });

  test('spacing before the comment is normalised to one space', () => {
    expect(format('enum Role {\n  A\n}     // note\n')).toBe('enum Role {\n  A\n} // note\n');
  });

  test('each of two consecutive blocks keeps its own comment', () => {
    const source = 'enum A {\n  X\n} // first\n\n\nmodel B {\n  id Record @id\n} // second\n';

    expect(format(source)).toBe(source);
  });

  test('comment style conversion applies to the closing comment', () => {
    expect(format('enum A {\n  X\n} // note\n', { commentStyle: 'hash' })).toBe('enum A {\n  X\n} # note\n');
  });
});

describe('comments elsewhere in the block are unaffected', () => {
  test('the opening-line comment stays on the opening line', () => {
    const source = 'model M { // open\n  id Record @id\n} // close\n';

    expect(format(source)).toBe(source);
  });

  test('a field comment and a leading field comment keep their place', () => {
    const source = 'model M {\n  // lead\n  id Record @id // field\n  n  Int\n} // close\n';

    expect(format(source)).toBe(source);
    expectStable(source);
  });

  test('a block with no closing comment prints a bare brace', () => {
    expect(format('model M {\n  id Record @id\n}\n')).toBe('model M {\n  id Record @id\n}\n');
  });

  test('a comment on the line after the closing brace is not attached to it', () => {
    expect(format('enum A {\n  X\n}\n// after\n')).toBe('enum A {\n  X\n}\n\n// after\n');
  });
});
