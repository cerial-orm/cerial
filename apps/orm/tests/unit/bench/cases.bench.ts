import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CaseName } from '../../../bench/cases';
import { runBench } from '../../../bench/curve';

// Opt-in (bun run bench:tests): the 5.9 compile of every case over the generated tree is slow and
// scales with machine load. cases.test.ts runs the same cases under 7.
const DIST = join(import.meta.dir, '..', '..', '..', 'dist', 'index.d.mts');
const withDist = existsSync(DIST) ? describe : describe.skip;

withDist('every case compiles clean under 5.9', () => {
  const ALL: readonly [CaseName, readonly string[]][] = [
    ['no-queries', ['3 no-queries']],
    ['no-select', ['3 no-select']],
    ['flat-select', ['3 flat-select']],
    ['no-include', ['3 no-include']],
    ['no-compute', ['3 no-compute']],
    ['dts', ['3 dts', '3 dts skipLibCheck=false']],
    ['ts', ['3 ts', '3 ts skipLibCheck=false']],
    ['barrel-models', ['3 barrel-models']],
    ['barrel-root', ['3 barrel-root']],
  ];

  test.each(ALL)('%s under 5.9', async (name, rowNames) => {
    const { rows } = await runBench(
      { sizes: [3], runs: 1, compilers: ['5.9'], fields: 3, json: null, ceiling: null, heapMb: 4096, case: name },
      { allowStale: true },
    );
    const small = rows.filter((row) => row.size === 3);

    expect([...new Set(small.map((row) => row.name))]).toEqual([...rowNames]);
    expect(small.every((row) => row.state === 'ok' && row.types !== null)).toBe(true);
    expect(small.length).toBe(rowNames.length);
  });
});
