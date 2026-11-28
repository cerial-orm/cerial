/**
 * String utils tests
 */

import { describe, expect, test } from 'bun:test';
import {
  capitalize,
  removeComments,
  escapeRegex,
  escapeString,
  toCamelCase,
  toPascalCase,
  toSnakeCase,
  uncapitalize,
} from '../../src/utils/string-utils';

describe('string-utils', () => {
  describe('toSnakeCase', () => {
    test('converts PascalCase to snake_case', () => {
      expect(toSnakeCase('UserProfile')).toBe('user_profile');
      expect(toSnakeCase('User')).toBe('user');
      expect(toSnakeCase('HTTPRequest')).toBe('h_t_t_p_request');
    });
  });

  describe('toCamelCase', () => {
    test('converts PascalCase to camelCase', () => {
      expect(toCamelCase('UserProfile')).toBe('userProfile');
      expect(toCamelCase('User')).toBe('user');
    });
  });

  describe('toPascalCase', () => {
    test('converts snake_case to PascalCase', () => {
      expect(toPascalCase('user_profile')).toBe('UserProfile');
      expect(toPascalCase('user')).toBe('User');
    });
  });

  describe('escapeRegex', () => {
    test('escapes regex special characters', () => {
      expect(escapeRegex('hello.world')).toBe('hello\\.world');
      expect(escapeRegex('test*')).toBe('test\\*');
      expect(escapeRegex('[a-z]')).toBe('\\[a-z\\]');
    });
  });

  describe('escapeString', () => {
    test('escapes quotes', () => {
      expect(escapeString("it's")).toBe("it\\'s");
      expect(escapeString('say "hello"')).toBe('say \\"hello\\"');
    });

    test('escapes the backslash before the quotes, so an added escape is not itself escaped', () => {
      expect(escapeString('a\\b')).toBe('a\\\\b');
      expect(escapeString('end\\')).toBe('end\\\\');
      expect(escapeString('\\"')).toBe('\\\\\\"');
    });
  });

  describe('capitalize', () => {
    test('capitalizes first letter', () => {
      expect(capitalize('hello')).toBe('Hello');
      expect(capitalize('HELLO')).toBe('HELLO');
    });
  });

  describe('uncapitalize', () => {
    test('uncapitalizes first letter', () => {
      expect(uncapitalize('Hello')).toBe('hello');
      expect(uncapitalize('hello')).toBe('hello');
    });
  });

  describe('removeComments', () => {
    test('strips a // comment outside quotes', () => {
      expect(removeComments('a String // note')).toBe('a String ');
    });

    test('keeps a // inside a quoted string', () => {
      expect(removeComments("a String @default('//')")).toBe("a String @default('//')");
      expect(removeComments('a String @default("http://x") // note')).toBe('a String @default("http://x") ');
    });

    test('a backslash is literal, so the quote after it still ends the string', () => {
      expect(removeComments("a String @default('C:\\') // note")).toBe("a String @default('C:\\') ");
    });

    test('a quote after a backslash ends the string, so the next quote opens a new one', () => {
      expect(removeComments("'it\\' // x")).toBe("'it\\' ");
      expect(removeComments("'it\\'s' // x")).toBe("'it\\'s' // x");
    });

    test('keeps a block comment marker inside quotes and strips only the real comment', () => {
      expect(removeComments("a String @default('/* x */') /* note */")).toBe("a String @default('/* x */') ");
      expect(removeComments('a String @default("a/*b") /* note */')).toBe('a String @default("a/*b") ');
      expect(removeComments("a String @default('a*/b') /* note */")).toBe("a String @default('a*/b') ");
      expect(removeComments("a String @default('//') /* note */")).toBe("a String @default('//') ");
      expect(removeComments("a String @default('/*') /* note */ b")).toBe("a String @default('/*')  b");
      expect(removeComments("'x /* y */' | 'z'")).toBe("'x /* y */' | 'z'");
    });

    test('a block comment holding a quote does not open a string', () => {
      expect(removeComments("a /* it's */ b")).toBe('a  b');
      expect(removeComments("a /* it's */ b // c")).toBe('a  b ');
    });
  });
});
