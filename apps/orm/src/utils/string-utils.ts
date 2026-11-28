/**
 * String utility functions
 */

/** Convert PascalCase to snake_case */
export function toSnakeCase(str: string): string {
  return str
    .replace(/([A-Z])/g, '_$1')
    .toLowerCase()
    .replace(/^_/, '');
}

/** Convert PascalCase to camelCase */
export function toCamelCase(str: string): string {
  return str.charAt(0).toLowerCase() + str.slice(1);
}

/** Convert snake_case to PascalCase */
export function toPascalCase(str: string): string {
  return str
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
}

/** Escape special regex characters */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Escape string for SQL/SurrealQL; the backslash goes first so the escapes added after it are not themselves escaped */
export function escapeString(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"');
}

/** Backtick-quote a dynamic object key for SurrealQL unless it is a plain identifier */
export function quoteSubKey(key: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return key;

  return `\`${key.replace(/[\\`]/g, '\\$&')}\``;
}

/** Capitalize first letter */
export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/** Lowercase first letter */
export function uncapitalize(str: string): string {
  return str.charAt(0).toLowerCase() + str.slice(1);
}

/** Trim and normalize whitespace */
export function normalizeWhitespace(str: string): string {
  return str.trim().replace(/\s+/g, ' ');
}

/**
 * Remove comments from a line (supports //, # and slash-star block comments, respects quoted strings).
 * A block comment that closes on the line is cut out and the rest is kept; one left open runs to the end.
 */
export function removeComments(line: string): string {
  let inSingleQuote = false;
  let inDoubleQuote = false;
  // Text kept so far; a block comment is cut out in place so one line of many comments needs no recursion
  const kept: string[] = [];
  let from = 0;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (ch === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote;
      continue;
    }
    if (ch === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      continue;
    }

    if (inSingleQuote || inDoubleQuote) continue;

    // Check for // comment
    if (ch === '/' && line[i + 1] === '/') {
      return kept.join('') + line.slice(from, i);
    }
    // Check for # comment
    if (ch === '#') {
      return kept.join('') + line.slice(from, i);
    }
    // Check for block comment
    if (ch === '/' && line[i + 1] === '*') {
      const close = line.indexOf('*/', i + 2);
      if (close === -1) return kept.join('') + line.slice(from, i);

      kept.push(line.slice(from, i));
      from = close + 2;
      i = close + 1;
    }
  }

  return kept.join('') + line.slice(from);
}

/** Indent a string by a given number of spaces */
export function indent(str: string, spaces: number): string {
  const indentation = ' '.repeat(spaces);
  return str
    .split('\n')
    .map((line) => (line.trim() ? indentation + line : line))
    .join('\n');
}
