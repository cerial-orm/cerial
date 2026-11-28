/**
 * Comment attacher for the formatter
 * Takes the full token stream (with comments preserved) and the parsed AST,
 * returns a map of comments attached to their nearest AST nodes by position.
 */

import type { CerialToken, SchemaAST } from '../types';

/**
 * Map of comment attachments.
 * Keys are node identifier strings:
 * - `'top'` — file-level header comments (before first declaration)
 * - `'bottom'` — EOF trailing comments (after last declaration)
 * - `'model:Name'` — model-level comments
 * - `'object:Name'` — object-level comments
 * - `'enum:Name'` — enum-level comments
 * - `'literal:Name'` — literal-level comments
 * - `'tuple:Name'` — tuple-level comments
 * - `'field:BlockName.fieldName'` — field-level comments
 * - `'directive:ModelName.@@name'` — directive-level comments
 * - `'close:<block key>'` — the comment after a block's closing `}`, kept in `trailing`
 * - `'end:<block key>'` — comments after a block's last child, before its closing `}`, kept in `leading`
 * - `'enumValue:Name.Value'` — comments on an enum value
 * - `'between:N'` — orphan comments that can't be attached to any node
 */
export type CommentMap = Map<string, { leading: CerialToken[]; trailing: CerialToken[] }>;

/** A block-level AST node with position info for attachment */
interface BlockNode {
  key: string;
  startLine: number;
  endLine: number;
  /** Child nodes within this block (fields, directives) */
  children?: { key: string; line: number }[];
}

/** Get or create a comment entry in the map */
function getOrCreate(map: CommentMap, key: string): { leading: CerialToken[]; trailing: CerialToken[] } {
  let entry = map.get(key);
  if (!entry) {
    entry = { leading: [], trailing: [] };
    map.set(key, entry);
  }

  return entry;
}

/**
 * The line of each value of an enum, read from its tokens: the AST keeps the values, not where they sit.
 * Undefined when the tokens do not account for every value, so the comments fall back to the block.
 */
function enumValueChildren(
  name: string,
  values: string[],
  startLine: number,
  endLine: number,
  tokens: CerialToken[],
): { key: string; line: number }[] | undefined {
  const inBody = tokens.filter((t) => t.position.line >= startLine && t.position.line <= endLine);
  const open = inBody.findIndex((t) => t.type === 'punctuation' && t.value === '{');
  if (open === -1) return undefined;

  const found = inBody
    .slice(open + 1)
    .filter((t) => !['whitespace', 'newline', 'comment'].includes(t.type) && t.type !== 'punctuation');
  if (found.length !== values.length) return undefined;

  return values.map((v, i) => ({ key: `enumValue:${name}.${v}`, line: found[i]!.position.line }));
}

/** Collect all block-level AST nodes sorted by start line */
function collectBlocks(ast: SchemaAST, tokens: CerialToken[]): BlockNode[] {
  const blocks: BlockNode[] = [];

  for (const m of ast.models) {
    const children: { key: string; line: number }[] = [];
    for (const f of m.fields) {
      children.push({ key: `field:${m.name}.${f.name}`, line: f.range.start.line });
    }
    if (m.directives) {
      for (const d of m.directives) {
        children.push({ key: `directive:${m.name}.@@${d.name}`, line: d.range.start.line });
      }
    }
    children.sort((a, b) => a.line - b.line);
    blocks.push({
      key: `model:${m.name}`,
      startLine: m.range.start.line,
      endLine: m.range.end.line,
      children,
    });
  }

  for (const o of ast.objects) {
    const children: { key: string; line: number }[] = [];
    for (const f of o.fields) {
      children.push({ key: `field:${o.name}.${f.name}`, line: f.range.start.line });
    }
    children.sort((a, b) => a.line - b.line);
    blocks.push({
      key: `object:${o.name}`,
      startLine: o.range.start.line,
      endLine: o.range.end.line,
      children,
    });
  }

  for (const e of ast.enums) {
    blocks.push({
      key: `enum:${e.name}`,
      startLine: e.range.start.line,
      endLine: e.range.end.line,
      children: enumValueChildren(e.name, e.values, e.range.start.line, e.range.end.line, tokens),
    });
  }

  for (const l of ast.literals) {
    blocks.push({
      key: `literal:${l.name}`,
      startLine: l.range.start.line,
      endLine: l.range.end.line,
    });
  }

  for (const t of ast.tuples) {
    blocks.push({
      key: `tuple:${t.name}`,
      startLine: t.range.start.line,
      endLine: t.range.end.line,
    });
  }

  blocks.sort((a, b) => a.startLine - b.startLine);

  return blocks;
}

/**
 * Determine which comment lines before the first block are "attached" to it.
 * Scans backwards from the block's start line; any line that is not a comment line (a blank
 * line) breaks attachment. Attached comments become leading of the first block; the rest go to 'top'.
 */
function findAttachedLines(blockStartLine: number, commentLineNums: Set<number>): Set<number> {
  const attached = new Set<number>();
  for (let l = blockStartLine - 1; l >= 1 && commentLineNums.has(l); l--) {
    attached.add(l);
  }

  return attached;
}

/**
 * Attach comments from the token stream to their nearest AST nodes by position.
 *
 * Algorithm:
 * 1. Collect all comment tokens from the token stream
 * 2. Collect all AST nodes with their ranges, sorted by start position
 * 3. For each comment, determine attachment:
 *    - Inside a block → attach to nearest field/directive, or to the block itself
 *    - Before first block, attached (no blank line gap) → leading of first block
 *    - Before first block, separated by blank line → `'top'`
 *    - Between blocks → leading of the next block
 *    - After last block → `'bottom'`
 *    - No attachment target → `'between:N'`
 */
export function attachComments(tokens: CerialToken[], ast: SchemaAST): CommentMap {
  const map: CommentMap = new Map();
  const comments = tokens.filter((t) => t.type === 'comment');

  if (!comments.length) return map;

  const blocks = collectBlocks(ast, tokens);

  // No AST nodes — all comments go to 'top'
  if (!blocks.length) {
    const entry = getOrCreate(map, 'top');
    for (const c of comments) {
      entry.leading.push(c);
    }

    return map;
  }

  const firstBlock = blocks[0]!;
  const lastBlock = blocks[blocks.length - 1]!;

  // Determine which pre-first-block comment lines are attached to the first block
  const commentLineNums = new Set(comments.map((c) => c.position.line));
  const attachedToFirst = findAttachedLines(firstBlock.startLine, commentLineNums);

  let betweenIdx = 0;

  for (const comment of comments) {
    const commentLine = comment.position.line;

    // 1. Inside a block?
    const containingBlock = findContainingBlock(blocks, commentLine);
    if (containingBlock) {
      attachToBlock(map, containingBlock, comment, commentLine);
      continue;
    }

    // 2. Before first block?
    if (commentLine < firstBlock.startLine) {
      if (attachedToFirst.has(commentLine)) {
        getOrCreate(map, firstBlock.key).leading.push(comment);
      } else {
        getOrCreate(map, 'top').leading.push(comment);
      }
      continue;
    }

    // 3. After last block?
    if (commentLine > lastBlock.endLine) {
      getOrCreate(map, 'bottom').leading.push(comment);
      continue;
    }

    // 4. Between blocks → leading of the next block
    const nextBlock = blocks.find((b) => b.startLine > commentLine);
    if (nextBlock) {
      getOrCreate(map, nextBlock.key).leading.push(comment);
      continue;
    }

    // 5. Fallback — orphan comment
    getOrCreate(map, `between:${betweenIdx++}`).leading.push(comment);
  }

  return map;
}

/** The text to append after a block's closing `}`: the comment that followed it in the source, or '' */
export function formatCloseComment(comments: CommentMap, blockKey: string): string {
  const entry = comments.get(`close:${blockKey}`);

  return entry?.trailing.length ? ` ${entry.trailing.map((c) => c.value).join(' ')}` : '';
}

/** The lines to print before a block's closing brace for the comments that sat after its last child */
export function formatEndComments(comments: CommentMap, blockKey: string, indent: string): string[] {
  return (comments.get(`end:${blockKey}`)?.leading ?? []).map((c) => `${indent}${c.value}`);
}

/** Find which block contains the given line */
function findContainingBlock(blocks: BlockNode[], line: number): BlockNode | undefined {
  return blocks.find((b) => line >= b.startLine && line <= b.endLine);
}

/** Attach a comment to a node within or on a block */
function attachToBlock(map: CommentMap, block: BlockNode, comment: CerialToken, commentLine: number): void {
  // A line comment runs to the end of its line, so on the line of the closing brace it can only follow it
  const closeLine =
    commentLine === block.endLine &&
    (block.startLine === block.endLine || !block.children?.some((c) => c.line === commentLine));
  if (closeLine) {
    getOrCreate(map, `close:${block.key}`).trailing.push(comment);

    return;
  }

  if (block.children) {
    // Block has field/directive/value children — try to attach to nearest child

    // Same line as block declaration → trailing on block
    if (commentLine === block.startLine) {
      getOrCreate(map, block.key).trailing.push(comment);

      return;
    }

    // Same line as a child → trailing on that child
    const sameLineChild = block.children.find((c) => c.line === commentLine);
    if (sameLineChild) {
      getOrCreate(map, sameLineChild.key).trailing.push(comment);

      return;
    }

    // Before a child → leading on the next child
    const nextChild = block.children.find((c) => c.line > commentLine);
    if (nextChild) {
      getOrCreate(map, nextChild.key).leading.push(comment);

      return;
    }

    // After all children (before closing brace) → kept on the line before the closing brace
    getOrCreate(map, `end:${block.key}`).leading.push(comment);

    return;
  }

  // No child-level granularity (literals, tuples, or an enum whose values could not be located)
  if (commentLine === block.startLine) {
    getOrCreate(map, block.key).trailing.push(comment);
  } else {
    getOrCreate(map, block.key).leading.push(comment);
  }
}

/**
 * Detect the predominant comment style used in a token stream.
 *
 * - All comments start with `#` → `'hash'`
 * - All comments start with `//` or `/*` → `'slash'`
 * - Mixed → `'mixed'`
 * - No comments → `'hash'` (default)
 */
export function detectCommentStyle(tokens: CerialToken[]): 'hash' | 'slash' | 'mixed' {
  const comments = tokens.filter((t) => t.type === 'comment');
  if (!comments.length) return 'hash';

  let hasHash = false;
  let hasSlash = false;

  for (const c of comments) {
    const value = c.value.trimStart();
    if (value.startsWith('#')) {
      hasHash = true;
    } else if (value.startsWith('//') || value.startsWith('/*')) {
      hasSlash = true;
    }
  }

  if (hasHash && hasSlash) return 'mixed';
  if (hasSlash) return 'slash';

  return 'hash';
}
