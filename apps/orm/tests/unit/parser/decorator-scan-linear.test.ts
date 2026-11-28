/**
 * Unit Tests: the decorator scan stays linear on an unclosed argument list followed by many quotes
 *
 * The earlier pattern tried every way to split the quotes into strings and plain characters, which took
 * seconds per line and, once the engine gave up, dropped the malformed decorator without an error.
 */

import { describe, expect, test } from 'bun:test';
import { parse } from '../../../src/parser/parser';
import { findDecorators, stripDecorators } from '../../../src/parser/types/model/field-declaration-parser';

/** The pattern the scan replaced; kept here to prove both read ordinary lines the same way */
const BACKTRACKING_TOKEN = /@\w+(?:\((?:'[^']*'|"[^"]*"|[^)])*\))?/g;

const hostileModel = (lines: number, quotes: string): string =>
  `model Victim {\n  id Record @id\n${Array.from({ length: lines }, (_, i) => `  f${i} String @default(${quotes}`).join('\n')}\n}\n`;

describe('decorator scan: unclosed argument list followed by quotes', () => {
  test('ten lines of an unclosed @default( and 25 quote pairs parse in under a second', () => {
    const start = performance.now();
    const { errors } = parse(hostileModel(10, '\'"'.repeat(25)));
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(1000);
    expect(errors).toHaveLength(10);
    for (const error of errors) expect(error.message).toContain("'@default'");
  });

  test('a single line of 40 quotes is scanned well inside the old cost and refused', () => {
    const start = performance.now();
    const { errors } = parse(hostileModel(1, "'".repeat(40)));

    expect(performance.now() - start).toBeLessThan(500);
    expect(errors).toHaveLength(1);
  });

  test('a line of many unclosed decorators is scanned in linear time', () => {
    const line = '@a('.repeat(5000);
    const start = performance.now();
    const found = findDecorators(line);

    expect(performance.now() - start).toBeLessThan(500);
    expect(found).toHaveLength(5000);
  });
});

describe('decorator scan: ordinary lines read as before', () => {
  test.each([
    "a String @default('a)b')",
    'a String @default("(x)")',
    "a String @default('))')",
    "a String @default(it's) @unique",
    "a String @default('a) @unique",
    "a String @default('a)'",
    "a String @default(it's)  'x",
    'a String @default() @index(a, b) @unique',
    'a String @default(1) @@tail',
  ])('%s', (line) => {
    const expected = [...line.matchAll(BACKTRACKING_TOKEN)].map((m) => ({ token: m[0], index: m.index }));

    expect(findDecorators(line)).toEqual(expected);
    expect(stripDecorators(line)).toBe(line.replace(BACKTRACKING_TOKEN, ''));
  });

  test('every short line over the quote and parenthesis alphabet matches the earlier pattern', () => {
    const alphabet = ['@d(', "'", '"', ')', 'x', ' '];
    let state = 12345;
    const next = (): number => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;

      return state;
    };

    for (let i = 0; i < 3000; i++) {
      const length = 1 + (next() % 12);
      const line = Array.from({ length }, () => alphabet[next() % alphabet.length]).join('');
      const expected = [...line.matchAll(BACKTRACKING_TOKEN)].map((m) => ({ token: m[0], index: m.index }));

      expect({ line, found: findDecorators(line) }).toEqual({ line, found: expected });
    }
  });
});
