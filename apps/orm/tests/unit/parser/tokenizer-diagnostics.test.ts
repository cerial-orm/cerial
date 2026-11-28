/**
 * Unit Tests: what the tokenizer reports when a string, block comment or decorator argument list
 * reaches the end of the file unclosed.
 */

import { describe, expect, test } from 'bun:test';
import type { TokenizerDiagnostic } from '../../../src/parser/tokenizer';
import { tokenize } from '../../../src/parser/tokenizer';

function diagnose(source: string): TokenizerDiagnostic[] {
  const diagnostics: TokenizerDiagnostic[] = [];
  tokenize(source, diagnostics);

  return diagnostics;
}

describe('tokenizer diagnostics: unterminated input', () => {
  test('an unterminated string is reported at its opening quote', () => {
    const [d] = diagnose("enum E {\n  'a\n}");

    expect(d?.message).toBe('Unterminated string');
    expect(d?.position).toMatchObject({ line: 2, column: 2 });
  });

  test('an unterminated block comment is reported at its opening', () => {
    const [d] = diagnose('model A {\n}\n/* never');

    expect(d?.message).toBe('Unterminated block comment');
    expect(d?.position).toMatchObject({ line: 3, column: 0 });
  });

  test('an unterminated decorator argument list is reported at its @', () => {
    const [d] = diagnose('model A {\n  n String[] @sort(asc\n}');

    expect(d?.message).toBe('Unterminated decorator argument list');
    expect(d?.position).toMatchObject({ line: 2, column: 13 });
  });

  test('a construct that swallows the rest of the file is the only one reported', () => {
    expect(diagnose("@a(x\n'b").map((d) => d.message)).toEqual(['Unterminated decorator argument list']);
    expect(diagnose("/* a */ 'b\n/* c").map((d) => d.message)).toEqual(['Unterminated string']);
  });
});

describe('tokenizer diagnostics: well-formed input reports nothing', () => {
  test.each([
    ['a closed string', "enum E { 'a' }"],
    ['a closed block comment', '/* a */ model A {}'],
    ['a closed single-line comment', '// a\nmodel A {}'],
    ['a closed argument list', '@default(1)'],
    ['a quoted default holding a closing parenthesis', "@default('a)b')"],
    ['a double-quoted default holding parentheses', '@default("(x)")'],
    ['a lone quote default', '@default("\'")'],
    ['an unterminated quote inside a comment', "// it's\nmodel A {}"],
  ])('%s', (_label, source) => {
    expect(diagnose(source)).toEqual([]);
  });

  test('a quoted default holding a closing parenthesis stays one decorator token', () => {
    const decorators = tokenize("@default('a)b') @unique").filter((t) => t.type === 'decorator');

    expect(decorators.map((t) => t.value)).toEqual(["@default('a)b')", '@unique']);
  });

  test('tokenize without a diagnostics list still returns the tokens', () => {
    expect(tokenize('/* never').map((t) => t.type)).toEqual(['comment', 'eof']);
  });
});
