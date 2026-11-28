/**
 * Comments inside an enum body, on a block's last line before the closing brace, and after a closing brace
 * as a block comment keep their place instead of moving above the block or onto its opening line.
 */

import { describe, expect, test } from 'bun:test';
import { formatCerialSource } from '../../../src/formatter/formatter';
import { parse } from '../../../src/parser/parser';
import { removeComments } from '../../../src/utils/string-utils';

function format(source: string): string {
  const result = formatCerialSource(source);
  if (result.error) throw new Error(result.error.message);

  return result.formatted;
}

function expectKept(source: string): void {
  expect(format(source)).toBe(source);
  expect(format(format(source))).toBe(source);
}

describe('comments inside an enum body', () => {
  test('a comment between two values stays between them', () => {
    expectKept('enum Role {\n  A,\n  // mid\n  B\n}\n');
  });

  test('a comment before the first value stays before it', () => {
    expectKept('enum Role {\n  // first\n  A,\n  B\n}\n');
  });

  test('a comment after the last value stays before the closing brace', () => {
    expectKept('enum Role {\n  A,\n  B\n  // last\n}\n');
  });

  test('a trailing comment stays on its value, last value included', () => {
    expectKept('enum Role {\n  A, // a\n  B // b\n}\n');
  });

  test('a comment on the opening line stays there', () => {
    expectKept('enum Role { // open\n  A\n}\n');
  });

  test('values separated by newlines gain commas and keep their comments', () => {
    expect(format('enum Role {\n  A // a\n  // before b\n  B\n}\n')).toBe(
      'enum Role {\n  A, // a\n  // before b\n  B\n}\n',
    );
  });

  test('every comment of a one-line enum is kept', () => {
    const out = format('enum Role { A, B } // note\n');

    expect(out).toBe('enum Role {\n  A,\n  B\n} // note\n');
  });

  test('an enum with no comment inside still expands as before', () => {
    expect(format('enum Role { A, B }\n')).toBe('enum Role {\n  A,\n  B\n}\n');
  });

  test('a comment inside an empty enum stays inside', () => {
    expectKept('enum Role {\n  // none yet\n}\n');
  });
});

describe('comments on the last line of a model or object', () => {
  test('a comment after the last field stays before the closing brace', () => {
    expectKept('model M {\n  id Record @id\n  // last\n}\n');
    expectKept('object O {\n  a Int\n  // last\n}\n');
  });

  test('several comments after the last field keep their order', () => {
    expectKept('model M {\n  id Record @id\n  n  Int\n  // one\n  // two\n}\n');
  });

  test('a comment after the last directive stays after it', () => {
    expectKept('model M {\n  id Record @id\n\n  @@index(i, [id])\n  // last\n}\n');
  });

  test('the opening-line comment is not replaced by a last-line comment', () => {
    expectKept('model M { // open\n  id Record @id\n  // last\n} // close\n');
  });

  test('a comment in an empty model stays inside', () => {
    expectKept('model M {\n  // only\n}\n');
  });

  test('a comment on the last field line stays on that line', () => {
    expectKept('model M {\n  id Record @id\n  n  Int // x\n}\n');
  });
});

describe('a block comment after a closing brace', () => {
  const blocks = [
    ['model', 'model M {\n  id Record @id\n}'],
    ['object', 'object O {\n  a Int\n}'],
    ['enum', 'enum R {\n  A\n}'],
    ['literal', "literal L {\n  'a'\n}"],
    ['tuple', 'tuple T {\n  Int,\n  Int\n}'],
  ] as const;

  for (const [kind, block] of blocks) {
    test(`${kind} keeps it on the closing brace`, () => {
      expectKept(`${block} /* note */\n`);
    });
  }

  test('a single-line block keeps it after the brace', () => {
    expect(format("literal L { 'a', 'b' } /* note */\n")).toBe("literal L {\n  'a',\n  'b'\n} /* note */\n");
  });

  test('two block comments in a row are both kept', () => {
    expectKept('model M {\n  id Record @id\n} /* a */ /* b */\n');
  });

  test('the next block is unaffected', () => {
    const out = format('model M {\n  id Record @id\n} /* c */\nmodel N {\n  id Record @id\n}\n');

    expect(out).toContain('} /* c */');
    expect(parse(out).ast.models.map((m) => m.name)).toEqual(['M', 'N']);
  });

  test('a block comment left open after the brace is refused with its line', () => {
    const result = formatCerialSource('model M {\n  id Record @id\n} /* open\n');

    expect(result.error?.message).toBe('Unterminated block comment');
    expect(result.error?.line).toBe(3);
  });

  test('the parser accepts it and reports no error', () => {
    expect(parse('model M {\n  id Record @id\n} /* note */\n').errors).toEqual([]);
  });
});

describe('removeComments with block comments', () => {
  test('cuts a closed block comment and keeps the rest', () => {
    expect(removeComments('a /* x */ b')).toBe('a  b');
  });

  test('an open block comment runs to the end of the line', () => {
    expect(removeComments('a /* x')).toBe('a ');
  });

  test('a block comment marker inside quotes is kept', () => {
    expect(removeComments("@default('a/*b')")).toBe("@default('a/*b')");
  });
});
