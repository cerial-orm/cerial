/**
 * Unit Tests: canonical form of a string literal holding a quote
 *
 * The server reads `'it\\'s'` back as `"it's"`; both spellings must canonicalise to one text, while a
 * different string, or one differing only by which quote it holds, must stay different.
 */

import { describe, expect, test } from 'bun:test';
import { canonicalExpression, canonicalType } from '../../../src/migrations';

describe('canonicalType - string literal variants', () => {
  test('an escaped single quote and the double-quoted spelling are one text', () => {
    expect(canonicalType("'it\\'s' | 'b'")).toBe(canonicalType("\"it's\" | 'b'"));
    expect(canonicalType("'it\\'s'")).toBe('"it\'s"');
  });

  test('a variant holding both quotes is written the way the server writes it', () => {
    expect(canonicalType("'it\\'s \"x\"'")).toBe('"it\'s \\"x\\""');
    expect(canonicalType('"it\'s \\"x\\""')).toBe('"it\'s \\"x\\""');
  });

  test('variants without a single quote keep their text', () => {
    expect(canonicalType("'plain' | 'say \"hi\"'")).toBe("'plain' | 'say \"hi\"'");
    expect(canonicalType("'back\\\\slash'")).toBe("'back\\\\slash'");
    expect(canonicalType("'a\\nb'")).toBe("'a\\nb'");
  });

  test('inside generics, tuples and object types too', () => {
    expect(canonicalType("array<'it\\'s' | 'b'>")).toBe(canonicalType("array<\"it's\" | 'b'>"));
    expect(canonicalType("['it\\'s', int]")).toBe('["it\'s", int]');
    expect(canonicalType("{ k: 'it\\'s' }")).toBe('{ k: "it\'s" }');
  });

  test('a different string is still a different text', () => {
    expect(canonicalType("'it\\'s'")).not.toBe(canonicalType("'its'"));
    expect(canonicalType("'it\\'s'")).not.toBe(canonicalType("'it\"s'"));
    expect(canonicalType("'a\\'b' | 'c'")).not.toBe(canonicalType("'a\\'c' | 'c'"));
  });

  test('a string that is not one whole literal is left to the existing handling', () => {
    expect(canonicalType("'unterminated")).toBe("'unterminated");
  });
});

describe('canonicalExpression - string literal defaults', () => {
  test('an escaped single quote and the double-quoted spelling are one text', () => {
    expect(canonicalExpression("'it\\'s'")).toBe('"it\'s"');
    expect(canonicalExpression('"it\'s"')).toBe('"it\'s"');
  });

  test('a plain double-quoted string is still written with single quotes', () => {
    expect(canonicalExpression('"plain"')).toBe("'plain'");
    expect(canonicalExpression('\'say "x"\'')).toBe('\'say "x"\'');
  });

  test('a different default is still a different text', () => {
    expect(canonicalExpression("'it\\'s'")).not.toBe(canonicalExpression("'its'"));
  });

  test('an expression that merely contains a string is not rewritten', () => {
    expect(canonicalExpression("string::concat('a', 'it\\'s')")).toBe("string::concat('a', 'it\\'s')");
  });
});
