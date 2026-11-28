/**
 * The formatter writes nothing whose parse differs from the input's parse. The parser reads an open
 * block comment across lines as code while the tokenizer reads it as a comment, so these inputs,
 * accepted by the parser, used to be rewritten into a schema with a different meaning.
 */

import { describe, expect, it } from 'bun:test';
import { formatCerialSource } from '../../../src/formatter/formatter';
import { parse } from '../../../src/parser/parser';

const DRIFTING = [
  'model M {\n  id Record @id\n  f0 String[] #\n  f1 String[]  /*\'\n  f2 Int ")/*/*@default(x \')\n  f3 String /**/"*/\'"//\n}\n',
  "model M {\n  id Record @id\n  f0 String /* )\"#)'\n  f1 Int //'\n  f2 Int /*)@unique#*/)*/\n  f3 String[]  )*/@default(#'*/))\n  f4 String? //)*/*/'\n}\n",
  "model M {\n  id Record @id\n  f0 String @default( */\")'\n  f1 String[] )'///*\n  f2 String[] */#@unique)#\"\n  f3 String @default(x)//''//@uniquex\n}\n",
];

const SAME_MEANING = [
  "model M {\n  id Record @id\n  f0 Int *///##))'x@default(\n  f1 String? @default(x@unique')#\n}\ntuple T {\n  Int #',\n  String\n}\n",
  "model M {\n  id Record @id\n  f0 String \"//@default(''\n  f1 Int @default(*/#'\"@default(#')\n  f2 String '\n  f3 String )'\n  f4 String[] )x\"/*)//\") \n}\n",
  "model M {\n  id Record @id\n  f0 String[]  x*/#x)/*) \n  f1 Int */@default(/*@unique')\n}\ntuple T {\n  Int //)'x//,\n  String\n}\n",
  "model M {\n  id Record @id\n  f0 String x\n  f1 String[] x@default(@unique')\n  f2 String[]  '#\n  f3 String[] /*\n  f4 String? x'\n}\ntuple T {\n  Int ///*@default(,\n  String\n}\n",
];

describe('formatter refuses output that parses differently', () => {
  for (const [index, source] of DRIFTING.entries()) {
    it(`should refuse drifting input ${index + 1} and name what changed`, () => {
      expect(parse(source).errors).toEqual([]);

      const result = formatCerialSource(source);

      expect(result.formatted).toBeUndefined();
      expect(result.error?.message).toContain('Formatting would');
      expect(result.error?.line).toBeGreaterThan(0);
    });
  }

  for (const [index, source] of SAME_MEANING.entries()) {
    it(`should still format input ${index + 1}, whose parse is unchanged`, () => {
      const result = formatCerialSource(source);

      expect(result.error).toBeUndefined();
      expect(parse(result.formatted ?? '').errors).toEqual([]);
    });
  }

  it('should still format a well-formed file whose text changes but whose meaning does not', () => {
    const source = "model M {\n  id Record @id\n  name String @default('a') // note\n  age Int\n}\n";
    const result = formatCerialSource(source);

    expect(result.error).toBeUndefined();
    expect(result.changed).toBe(true);
    expect(parse(result.formatted!).errors).toEqual([]);
  });

  it('should leave an already formatted file unchanged', () => {
    const source = 'model M {\n  id   Record @id\n  name String\n}\n';
    const first = formatCerialSource(source);
    const second = formatCerialSource(first.formatted ?? '');

    expect(second.changed).toBe(false);
  });
});
