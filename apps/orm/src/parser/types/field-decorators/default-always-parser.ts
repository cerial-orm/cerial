/**
 * Parser for @defaultAlways(value) decorator
 */

import type { ASTDecorator, SourceRange } from '../../../types';
import { createDecorator } from '../ast';

/** Extract value from @defaultAlways(value) */
export function extractDefaultAlwaysValue(token: string): unknown {
  // The s flag lets '.' match U+2028 and U+2029, which are legal inside a quoted value
  const match = token.match(/^@defaultAlways\((.+)\)$/s);
  if (!match) return undefined;

  const valueStr = match[1]!.trim();

  // Parse the value
  if (valueStr === 'true') return true;
  if (valueStr === 'false') return false;
  if (valueStr === 'null') return null;
  if (/^-?\d+$/.test(valueStr)) return parseInt(valueStr, 10);
  if (/^-?\d+\.\d+$/.test(valueStr)) return parseFloat(valueStr);
  if ((valueStr.startsWith('"') && valueStr.endsWith('"')) || (valueStr.startsWith("'") && valueStr.endsWith("'"))) {
    return valueStr.slice(1, -1);
  }

  return valueStr;
}

/** Parse @defaultAlways(value) decorator */
export function parseDefaultAlwaysDecorator(token: string, range: SourceRange): ASTDecorator {
  const value = extractDefaultAlwaysValue(token);

  return createDecorator('defaultAlways', range, value);
}
