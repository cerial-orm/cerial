// Reading the staged tree, and the two scans that run over it.

import {
  E2E_SETUP_PATTERNS,
  firstHit,
  hasTombstone,
  type Pattern,
  PLANNING_PATH,
  type Rule,
  STUB_PATTERNS,
  SUPPRESSION,
  SUPPRESSION_DIRECTIVE,
  SUPPRESSION_INLINE_REASON,
  SUPPRESSION_NEXT_LINE_REASON,
  TOMBSTONE_MARKER,
  TOMBSTONE_MIN_REASON,
  TRACKER_EXEMPT_PATHS,
  TRACKER_PATTERNS,
} from './patterns.ts';

export interface Refusal {
  /** The rule that refused, named so a test holds it without matching prose. */
  readonly rule: string;
  readonly gate: string;
  /** Where the hit is: a path with a line number, or the name of the input. */
  readonly where: string;
  /** The offending line, trimmed and shortened for the report. */
  readonly line: string;
  readonly hint: string;
}

export interface StagedFile {
  readonly path: string;
  readonly content: string;
}

const MAX_REPORTED_LINE = 120;

/** Runs git and returns its stdout, or null when git refused the request. */
export function git(args: string[]): Uint8Array | null {
  const run = Bun.spawnSync(['git', ...args], { stdout: 'pipe', stderr: 'pipe' });

  return run.exitCode === 0 ? run.stdout : null;
}

/** The same, decoded as text. */
export function gitText(args: string[]): string | null {
  const out = git(args);

  return out === null ? null : new TextDecoder().decode(out);
}

/**
 * Paths added, copied, modified or renamed in the index, or null when git refused
 * the request. An empty list means nothing is staged; null means nobody knows, and
 * the two must not be read as the same answer.
 */
export function stagedPaths(): string[] | null {
  const out = git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR']);
  if (out === null) return null;
  return new TextDecoder()
    .decode(out)
    .split('\0')
    .filter((path) => path.length > 0);
}

/**
 * The staged content of a path, which is what the commit will carry. It differs
 * from the file on disk whenever only part of a file was added.
 *
 * Returns null for a path git will not hand back and for anything holding a NUL
 * byte, which is how a text scan recognises a file it has no business reading.
 */
export function stagedContent(path: string): string | null {
  const blob = git(['show', `:0:${path}`]);
  if (blob === null) return null;
  if (blob.includes(0)) return null;
  return new TextDecoder().decode(blob);
}

/**
 * Extensions whose files are source and are therefore text. A file with one of
 * these that git will not hand back as text is refused rather than skipped: it
 * would otherwise pass every scan below without being read, which is the one
 * way a marker or a planning identifier reaches a commit unexamined.
 */
const TEXT_SUFFIXES: readonly string[] = [
  '.cerial',
  '.cjs',
  '.css',
  '.html',
  '.js',
  '.json',
  '.jsonc',
  '.jsx',
  '.md',
  '.mdx',
  '.mjs',
  '.res',
  '.resi',
  '.rs',
  '.sh',
  '.surql',
  '.toml',
  '.txt',
  '.ts',
  '.tsx',
  '.vue',
  '.yaml',
  '.yml',
];

export function isSourcePath(path: string): boolean {
  return TEXT_SUFFIXES.some((suffix) => path.endsWith(suffix));
}

export interface Staged {
  /** What the scans below read. */
  readonly files: StagedFile[];
  /** Source files that could not be read as text, which is itself a refusal. */
  readonly refusals: Refusal[];
}

export function readStaged(): Staged {
  const files: StagedFile[] = [];
  const refusals: Refusal[] = [];
  for (const path of stagedPaths() ?? []) {
    const content = stagedContent(path);
    if (content !== null) {
      files.push({ path, content });
      continue;
    }
    if (isSourcePath(path)) {
      refusals.push({
        rule: 'scan.unreadable-source',
        gate: 'unreadable source',
        where: path,
        line: '',
        hint: 'A source file holding a NUL byte is not read by the scans, so it would reach a commit unexamined. Write the byte as an escape.',
      });
    }
  }
  return { files, refusals };
}

/** The planning tree, which is the one place a planning identifier belongs. */
export function isPlanningPath(path: string): boolean {
  return PLANNING_PATH.test(path);
}

/** Test trees, which the stub scan leaves alone and the tracker scan reads. */
export function isTestPath(path: string): boolean {
  const segments = path.split('/');
  if (segments.some((s) => s === 'tests' || s === 'test' || s === '__tests__')) return true;
  if (segments.some((s) => s === 'vectors' || s === 'fixtures' || s === 'testdata')) return true;
  const name = segments[segments.length - 1] ?? '';
  return /\.(?:test|spec)\.[a-z]+$/.test(name) || /_test\.[a-z.]+$/.test(name);
}

/**
 * Paths whose content reaches a user or a contributor's machine: the ORM and the
 * extension sources, and the tooling that gates every commit. Documentation and
 * schemas may discuss an unfinished marker without being unfinished.
 */
const SHIPPING_PREFIXES: readonly string[] = [
  'apps/orm/src/',
  'apps/orm/bin/',
  'apps/vscode-extension/client/',
  'apps/vscode-extension/server/src/',
  'tooling/',
];

export function isShippingPath(path: string): boolean {
  return SHIPPING_PREFIXES.some((prefix) => path.startsWith(prefix));
}

const CODE_SUFFIXES: readonly string[] = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

export function isCodePath(path: string): boolean {
  return CODE_SUFFIXES.some((suffix) => path.endsWith(suffix));
}

/** The one refusal shape, taking what refused from the rule that did. */
export function report(found: Rule, path: string, index: number, line: string): Refusal {
  const shown = line.trim();
  return {
    rule: found.rule,
    gate: found.gate,
    where: `${path}:${index + 1}`,
    line: shown.length > MAX_REPORTED_LINE ? `${shown.slice(0, MAX_REPORTED_LINE)}…` : shown,
    hint: found.hint,
  };
}

function applicable(path: string, pattern: Pattern): boolean {
  if (pattern.gate !== 'planning path') return true;
  return !TRACKER_EXEMPT_PATHS.includes(path);
}

/**
 * Planning identifiers in a file that is about to be committed. Everything
 * committed is in scope except the planning tree itself.
 */
export function scanTracker(path: string, content: string): Refusal[] {
  if (isPlanningPath(path)) return [];
  const patterns = TRACKER_PATTERNS.filter((pattern) => applicable(path, pattern));
  const refusals: Refusal[] = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const hit = firstHit(line, patterns);
    if (hit !== null) {
      refusals.push(report(hit.pattern, path, index, line));
    }
  }
  return refusals;
}

/**
 * Code that admits it is unfinished, in a path that ships. A line carrying a
 * tombstone with a reason is exempt; a bare tombstone marker is refused, so the
 * exemption cannot be taken without paying for it.
 */
export function scanStubs(path: string, content: string): Refusal[] {
  if (isPlanningPath(path) || isTestPath(path) || !isShippingPath(path)) return [];
  const refusals: Refusal[] = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    if (hasTombstone(line)) continue;
    if (TOMBSTONE_MARKER.test(line)) {
      refusals.push(
        report(
          {
            rule: 'stub.tombstone-without-a-reason',
            gate: 'tombstone without a reason',
            hint: `A tombstone carries a reason of at least ${TOMBSTONE_MIN_REASON} characters on the same line.`,
          },
          path,
          index,
          line,
        ),
      );
      continue;
    }
    const hit = firstHit(line, STUB_PATTERNS);
    if (hit !== null) {
      refusals.push(report(hit.pattern, path, index, line));
    }
  }
  return refusals;
}

/** A lint suppression with no rule, or with no reason on its line or the next one. */
export function scanSuppressions(path: string, content: string): Refusal[] {
  if (!isCodePath(path)) return [];
  const refusals: Refusal[] = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    if (!SUPPRESSION_DIRECTIVE.test(line)) continue;
    const explained = SUPPRESSION_INLINE_REASON.test(line) || SUPPRESSION_NEXT_LINE_REASON.test(lines[index + 1] ?? '');
    if (SUPPRESSION.regex.test(line) || !explained) refusals.push(report(SUPPRESSION, path, index, line));
  }

  return refusals;
}

/** The end-to-end tree, minus the two files whose job is the global setup. */
export function isE2eSpecPath(path: string): boolean {
  if (!isCodePath(path) || !path.startsWith('apps/orm/tests/e2e/')) return false;
  // The generated client emits migration statements, and it is not a spec. It is
  // ignored by git so it is never staged, but a whole-tree scan reads it off disk. The mixed type-check
  // client is the same kind of file, written under typechecks/mixed/generated.
  if (path.startsWith('apps/orm/tests/e2e/generated/')) return false;
  if (path.startsWith('apps/orm/tests/e2e/typechecks/mixed/generated/')) return false;

  return !E2E_SETUP_EXEMPT_PATHS.includes(path);
}

/**
 * Paths allowed to do their own schema work.
 *
 * The preload and the helper own the global setup, so they are where it belongs.
 * The injection test is the one spec that may: it creates and removes a table of
 * its own that no other file and no registry knows about, which is the only way
 * to prove a crafted key cannot drop one. It races nothing, because nothing else
 * can see that table. A spec touching a registered table does race the preload,
 * which is what this rule exists to stop, so add to this list only with a reason
 * of that kind.
 */
// A hostile-input suite carries DDL inside payload strings on purpose, so the scan cannot tell it
// from the real thing: the dangerous shape, a statement passed to the executor, is also a string
// literal. Each exemption is therefore a deliberate entry rather than a directory rule.
const E2E_SETUP_EXEMPT_PATHS: readonly string[] = [
  'apps/orm/tests/e2e/preload.ts',
  'apps/orm/tests/e2e/test-helper.ts',
  'apps/orm/tests/e2e/complex-types/objects/flexible-key-injection.test.ts',
  'apps/orm/tests/e2e/negative/hostile-keys.test.ts',
  'apps/orm/tests/e2e/negative/identifier-sites.test.ts',
  'apps/orm/tests/e2e/negative/include-order-by.test.ts',
  // The multi-schema specs build their own generated clients from their own fixtures and migrate
  // each one themselves, because migration sequencing across two clients is the behaviour under
  // test: you cannot assert "the first client re-runs its migration" without clearing that
  // client's own migration memo. Their tables are `ms_rt_*`, declared in fixtures no registry
  // knows, and they run against a database of their own that they remove afterwards. They race
  // nothing, because nothing else can see any of it.
  'apps/orm/tests/e2e/multi-schema/runtime-helpers.ts',
  'apps/orm/tests/e2e/multi-schema/runtime.test.ts',
  'apps/orm/tests/e2e/multi-schema/same-model-name.test.ts',
  // Builds its own client from a TS and `.cerial` fixture whose tables no registry knows, and migrates it itself.
  'apps/orm/tests/e2e/mixed/mixed-client-runtime.test.ts',
  // Same shape for the TS-only and mixed multi-schema entries: own fixtures, own database, invisible to the registry.
  'apps/orm/tests/e2e/multi-schema/ts-and-mixed-entries.test.ts',
  // The raw-query surface specs exercise graph edges, vector indexes and time-series views, which
  // cannot be declared in a schema, so their `rawsf_` tables are invisible to the registry and to
  // every other file. Each spec defines and removes its own tables and races nothing. Other specs
  // under `raw/` use registered tables and stay subject to the scan.
  'apps/orm/tests/e2e/raw/surfaces/graph-edges.test.ts',
  'apps/orm/tests/e2e/raw/surfaces/vector-indexes.test.ts',
  'apps/orm/tests/e2e/raw/surfaces/time-series.test.ts',
  'apps/orm/tests/e2e/raw/surfaces/live-queries.test.ts',
];

/** Schema setup in an end-to-end file, for the lines the caller names (every line when none). */
export function scanE2eSetup(path: string, content: string, only?: ReadonlySet<number>): Refusal[] {
  if (!isE2eSpecPath(path)) return [];
  const refusals: Refusal[] = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (only && !only.has(index + 1)) continue;
    const line = lines[index] as string;
    const hit = firstHit(line, E2E_SETUP_PATTERNS);
    if (hit !== null) refusals.push(report(hit.pattern, path, index, line));
  }

  return refusals;
}

const TEST_TIMEOUT: Rule = {
  rule: 'test-timeout.budget',
  gate: 'test timeout of 60 s or more',
  hint: 'A test that needs a minute is hiding slow setup. Move the setup to beforeAll, shrink the workload or move the case to the bench suite; a budget stays under 60 s and is the measured slowest run times three.',
};

const MIN_TEST_TIMEOUT_MS = 60_000;
// A number or a product of numbers, so `60_000` and `60 * 1000` both read as a value.
const TIMEOUT_VALUE = String.raw`(\d[\d_]*(?:\s*\*\s*\d[\d_]*)*)`;
// The third argument of a test call on one line, the closer of a multi-line call, an options
// object, the global default and mocha's setter. A script's own `--timeout` flag is a command-line
// argument in package.json, which this code-file scan never reads.
const TEST_TIMEOUT_FORMS: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:test|it|describe)\b.*,\s*${TIMEOUT_VALUE}\s*\)\s*;?\s*$`),
  new RegExp(String.raw`^\s*\}\s*,\s*${TIMEOUT_VALUE}\s*\)`),
  new RegExp(String.raw`\btimeout\s*:\s*${TIMEOUT_VALUE}`),
  new RegExp(String.raw`\bsetDefaultTimeout\s*\(\s*${TIMEOUT_VALUE}`),
  new RegExp(String.raw`\.timeout\s*\(\s*${TIMEOUT_VALUE}`),
];
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;

function isTimeoutScopePath(path: string): boolean {
  if (!isCodePath(path)) return false;

  return (
    /^apps\/[^/]+\/tests\//.test(path) ||
    path === 'apps/vscode-extension/.vscode-test.mjs' ||
    path.startsWith('tooling/')
  );
}

function timeoutMs(expression: string): number {
  return expression
    .replaceAll('_', '')
    .split('*')
    .reduce((product, factor) => product * Number(factor), 1);
}

/** A test budget of 60 s or more, in the test trees, the extension's runner config and the tooling. */
export function scanTestTimeouts(path: string, content: string): Refusal[] {
  if (!isTimeoutScopePath(path)) return [];
  const refusals: Refusal[] = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    if (COMMENT_LINE.test(line)) continue;
    const over = TEST_TIMEOUT_FORMS.some((form) => {
      const value = form.exec(line)?.[1];

      return value !== undefined && timeoutMs(value) >= MIN_TEST_TIMEOUT_MS;
    });
    if (over) refusals.push(report(TEST_TIMEOUT, path, index, line));
  }

  return refusals;
}

export function scanFiles(files: readonly StagedFile[]): Refusal[] {
  const refusals: Refusal[] = [];
  for (const file of files) {
    refusals.push(...scanStubs(file.path, file.content));
    refusals.push(...scanTracker(file.path, file.content));
    refusals.push(...scanSuppressions(file.path, file.content));
    refusals.push(...scanTestTimeouts(file.path, file.content));
  }

  return refusals;
}
