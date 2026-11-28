/**
 * Tokenizer for .cerial files
 * Converts raw text into tokens
 */

import type { CerialToken, SourcePosition, TokenType } from '../types';

/** Input the tokenizer read to the end of the file without finding the close of a construct */
export interface TokenizerDiagnostic {
  readonly message: string;
  readonly position: SourcePosition;
}

/** Keywords in the schema language */
const KEYWORDS = new Set(['model', 'object', 'tuple', 'literal', 'enum']);

/** Punctuation characters */
const PUNCTUATION = new Set(['{', '}', ':', '?', '(', ')', '[', ']', ',']);

/** Valid type names (UpperFirst) */
const TYPES = new Set(['String', 'Email', 'Int', 'Float', 'Bool', 'Date', 'Record', 'Relation']);

/** Create a token */
function createToken(type: TokenType, value: string, position: SourcePosition): CerialToken {
  return { type, value, position };
}

/** Tokenizer state */
interface TokenizerState {
  diagnostics?: TokenizerDiagnostic[];
  source: string;
  position: number;
  line: number;
  column: number;
}

/** Create initial tokenizer state */
function createState(source: string, diagnostics?: TokenizerDiagnostic[]): TokenizerState {
  return { source, diagnostics, position: 0, line: 1, column: 0 };
}

/** Get current character */
function current(state: TokenizerState): string {
  return state.source[state.position] ?? '';
}

/** Peek ahead */
function peek(state: TokenizerState, offset: number = 1): string {
  return state.source[state.position + offset] ?? '';
}

/** Advance position */
function advance(state: TokenizerState): void {
  if (current(state) === '\n') {
    state.line++;
    state.column = 0;
  } else {
    state.column++;
  }
  state.position++;
}

/** Check if at end */
function isEnd(state: TokenizerState): boolean {
  return state.position >= state.source.length;
}

/** Get current position as SourcePosition */
function getPosition(state: TokenizerState): SourcePosition {
  return { line: state.line, column: state.column, offset: state.position };
}

/** Read whitespace */
function readWhitespace(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  let value = '';

  while (!isEnd(state) && /[ \t]/.test(current(state))) {
    value += current(state);
    advance(state);
  }

  return createToken('whitespace', value, pos);
}

/** Read newline */
function readNewline(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  const value = current(state);
  advance(state);
  return createToken('newline', value, pos);
}

/** Read single-line comment */
function readSingleLineComment(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  let value = '';

  while (!isEnd(state) && current(state) !== '\n') {
    value += current(state);
    advance(state);
  }

  return createToken('comment', value, pos);
}

/** Read multi-line comment */
function readMultiLineComment(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  let value = '/*';
  advance(state); // skip /
  advance(state); // skip *
  let closed = false;

  while (!isEnd(state)) {
    if (current(state) === '*' && peek(state) === '/') {
      value += '*/';
      advance(state);
      advance(state);
      closed = true;
      break;
    }
    value += current(state);
    advance(state);
  }
  if (!closed) state.diagnostics?.push({ message: 'Unterminated block comment', position: pos });

  return createToken('comment', value, pos);
}

/** Read string literal */
function readString(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  const quote = current(state);
  let value = quote;
  advance(state);

  while (!isEnd(state) && current(state) !== quote) {
    if (current(state) === '\\') {
      value += current(state);
      advance(state);
    }
    value += current(state);
    advance(state);
  }

  if (current(state) === quote) {
    value += quote;
    advance(state);
  } else {
    state.diagnostics?.push({ message: 'Unterminated string', position: pos });
  }

  return createToken('string', value, pos);
}

/** Read number */
function readNumber(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  let value = '';

  if (current(state) === '-') {
    value += current(state);
    advance(state);
  }

  while (!isEnd(state) && /[0-9]/.test(current(state))) {
    value += current(state);
    advance(state);
  }

  if (current(state) === '.' && /[0-9]/.test(peek(state))) {
    value += current(state);
    advance(state);
    while (!isEnd(state) && /[0-9]/.test(current(state))) {
      value += current(state);
      advance(state);
    }
  }

  return createToken('number', value, pos);
}

/** The whole-string form of the rule `readIdentifier` applies, for names that arrive other than as text. */
export const IDENTIFIER_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Read identifier or keyword */
function readIdentifier(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  let value = '';

  while (!isEnd(state) && /[a-zA-Z0-9_]/.test(current(state))) {
    value += current(state);
    advance(state);
  }

  let type: TokenType = 'identifier';

  if (KEYWORDS.has(value.toLowerCase())) {
    type = 'keyword';
  } else if (TYPES.has(value)) {
    type = 'type';
  } else if (value === 'true' || value === 'false') {
    type = 'boolean';
  }

  return createToken(type, value, pos);
}

/** Read decorator (@name or @name(value)) */
function readDecorator(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  let value = '@';
  advance(state); // skip @

  // Read decorator name
  while (!isEnd(state) && /[a-zA-Z0-9_]/.test(current(state))) {
    value += current(state);
    advance(state);
  }

  // Check for parentheses (e.g., @default(value))
  if (current(state) === '(') {
    value += current(state);
    advance(state);

    // Read until the closing paren outside quotes, within the line. A quote with a partner later on the
    // same line holds a whole string (a ')' inside it does not end the list, a backslash is literal); a
    // lone quote is a plain character. This is the rule the parser's decorator scan applies.
    const lineEnd = state.source.indexOf('\n', state.position);
    const limit = lineEnd === -1 ? state.source.length : lineEnd;
    let depth = 1;
    while (state.position < limit && depth > 0) {
      const ch = current(state);
      if (ch === "'" || ch === '"') {
        const close = state.source.indexOf(ch, state.position + 1);
        if (close !== -1 && close < limit) {
          while (state.position <= close) {
            value += current(state);
            advance(state);
          }
          continue;
        }
      }
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      value += ch;
      advance(state);
    }
    if (depth > 0) state.diagnostics?.push({ message: 'Unterminated decorator argument list', position: pos });
  }

  return createToken('decorator', value, pos);
}

/** Read punctuation */
function readPunctuation(state: TokenizerState): CerialToken {
  const pos = getPosition(state);
  const value = current(state);
  advance(state);
  return createToken('punctuation', value, pos);
}

/** Tokenize a schema source string; unterminated constructs are appended to `diagnostics` when given */
export function tokenize(source: string, diagnostics?: TokenizerDiagnostic[]): CerialToken[] {
  const state = createState(source, diagnostics);
  const tokens: CerialToken[] = [];

  while (!isEnd(state)) {
    const char = current(state);

    // Whitespace (not newlines)
    if (/[ \t]/.test(char)) {
      tokens.push(readWhitespace(state));
      continue;
    }

    // Newlines
    if (char === '\n' || char === '\r') {
      tokens.push(readNewline(state));
      continue;
    }

    // Comments
    if (char === '/' && peek(state) === '/') {
      tokens.push(readSingleLineComment(state));
      continue;
    }
    if (char === '/' && peek(state) === '*') {
      tokens.push(readMultiLineComment(state));
      continue;
    }
    if (char === '#') {
      tokens.push(readSingleLineComment(state));
      continue;
    }

    // Strings
    if (char === '"' || char === "'") {
      tokens.push(readString(state));
      continue;
    }

    // Numbers
    if (/[0-9]/.test(char) || (char === '-' && /[0-9]/.test(peek(state)))) {
      tokens.push(readNumber(state));
      continue;
    }

    // Decorators
    if (char === '@') {
      tokens.push(readDecorator(state));
      continue;
    }

    // Identifiers/keywords
    if (/[a-zA-Z_]/.test(char)) {
      tokens.push(readIdentifier(state));
      continue;
    }

    // Punctuation
    if (PUNCTUATION.has(char)) {
      tokens.push(readPunctuation(state));
      continue;
    }

    // Unknown character - skip it
    advance(state);
  }

  // Add EOF token
  tokens.push(createToken('eof', '', getPosition(state)));

  return tokens;
}

/** Filter out whitespace and comment tokens */
export function filterTokens(tokens: CerialToken[]): CerialToken[] {
  return tokens.filter((t) => t.type !== 'whitespace' && t.type !== 'comment' && t.type !== 'newline');
}
