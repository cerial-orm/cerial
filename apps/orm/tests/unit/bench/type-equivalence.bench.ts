import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CASES } from '../../../bench/cases';
import { compareTrees, readTypeTree } from '../../../bench/type-equivalence';

// Opt-in (bun run bench:tests): compiles the whole generated e2e tree twice, which takes
// 20 s or more on a loaded machine.
const DIST = join(import.meta.dir, '..', '..', '..', 'dist', 'index.d.mts');
const GENERATED = join(import.meta.dir, '..', '..', 'e2e', 'generated');
const withGenerated = existsSync(DIST) && existsSync(join(GENERATED, 'index.ts')) ? describe : describe.skip;

const roots: string[] = [];

afterAll(() => {
  for (const dir of roots) rmSync(dir, { recursive: true, force: true });
});

withGenerated('the generated e2e tree', () => {
  test('the flat select form the benchmark uses as a bound is not identical to the generated one', async () => {
    const tree = new Map<string, string>([['consumer.ts', '']]);
    for (const [path, text] of readTypeTree(GENERATED)) tree.set(`gen/${path}`, text);

    const flat = mkdtempSync(join(tmpdir(), 'cerial-type-equivalence-bench-'));
    roots.push(flat);
    for (const [path, text] of CASES['flat-select'].transform(tree)) {
      if (!path.startsWith('gen/')) continue;
      mkdirSync(dirname(join(flat, path.slice(4))), { recursive: true });
      writeFileSync(join(flat, path.slice(4)), text);
    }

    const identical = await compareTrees(GENERATED, GENERATED, { compilers: ['7'] });
    const report = await compareTrees(GENERATED, flat, { compilers: ['7'] });

    expect(identical.failures).toEqual([]);
    expect(identical.ok).toBe(true);
    expect(report.ok).toBe(false);
    expect(report.failures.map((failure) => failure.sample)).toContain('ObjectTestUserSelect#0');
  });
});
