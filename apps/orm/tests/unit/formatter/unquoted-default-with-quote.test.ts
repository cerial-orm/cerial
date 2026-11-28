/**
 * An unquoted @default holding a quote (@default(it's)) next to a comment with a lone quote on a later
 * line formats to a quoted default, exactly as the previous release did, instead of being refused.
 */

import { describe, expect, it } from 'bun:test';
import { formatCerialSource } from '../../../src/formatter/formatter';
import { parse } from '../../../src/parser/parser';

const SOURCE =
  "model Note {\n  id Record @id\n  title String @default(it's)\n  // don't touch\n  body String @default('plain')\n}\n";
const FORMATTED =
  "model Note {\n  id    Record @id\n  title String @default(\"it's\")\n  // don't touch\n  body  String @default('plain')\n}\n";

describe('unquoted default holding a quote', () => {
  it('formats a file with a later lone quote in a comment', () => {
    expect(formatCerialSource(SOURCE)).toEqual({ formatted: FORMATTED, changed: true });
  });

  it('formats the default alone', () => {
    expect(formatCerialSource("model Note {\n  id Record @id\n  title String @default(it's)\n}\n")).toEqual({
      formatted: 'model Note {\n  id    Record @id\n  title String @default("it\'s")\n}\n',
      changed: true,
    });
  });

  it('is stable on a second format and parses to the same value', () => {
    expect(formatCerialSource(FORMATTED)).toEqual({ formatted: FORMATTED, changed: false });
    const field = parse(SOURCE).ast.models[0]!.fields.find((f) => f.name === 'title');
    expect(field?.decorators.find((d) => d.type === 'default')).toMatchObject({ value: "it's" });
  });

  it("still refuses @default('a) with no partner quote", () => {
    const result = formatCerialSource("model Note {\n  id Record @id\n  a String @default('a)\n}\n");

    expect(result).toHaveProperty('error');
  });
});
