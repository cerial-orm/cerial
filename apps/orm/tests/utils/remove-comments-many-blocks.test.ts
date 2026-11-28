/**
 * removeComments on a line holding a very large number of block comments: the cost stays linear and the
 * result is the same as for a few.
 */

import { describe, expect, test } from 'bun:test';
import { removeComments } from '../../src/utils/string-utils';

describe('removeComments with many block comments on one line', () => {
  test('100,000 comments are stripped without overflowing the stack', () => {
    const start = performance.now();
    const result = removeComments(`model X {${'/**/'.repeat(100_000)}`);

    expect(result).toBe('model X {');
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test('text between the comments and a trailing line comment keep their positions', () => {
    expect(removeComments(`${'a/* c */'.repeat(50_000)}b // tail`)).toBe(`${'a'.repeat(50_000)}b `);
  });

  test('a quote after a stripped comment still opens a string', () => {
    expect(removeComments("/* c */ 'x // y' // z")).toBe(" 'x // y' ");
  });

  test('an unclosed comment after many closed ones runs to the end', () => {
    expect(removeComments(`${'a/**/'.repeat(50_000)}b /* open`)).toBe(`${'a'.repeat(50_000)}b `);
  });
});
