// The handoff gate against a scratch repository: one ready tree, and one test per way it must refuse.

import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import type { Scratch } from '../hooks/scratch.ts';
import { newScratch, removeScratchesAfterAll, seed, write } from '../hooks/test-support.ts';
import { checkHandoff, parseBands, runbook, type Published } from './check-handoff.ts';

removeScratchesAfterAll();

const CHECK = join(import.meta.dir, 'check-handoff.ts');
const ORM_NOTES = 'apps/docs/content/docs/releases/orm/0/3.mdx';
const EXT_NOTES = 'apps/docs/content/docs/releases/extension/0/2.mdx';
const REQUIRED_ROWS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '13'] as const;
const RUNBOOK = { version: '0.3.1', review: 'review.md', sha: 'abc123' } as const;
const NOT_PUBLISHED = (): Published => 'no';

function statusTable(overrides: Record<string, string> = {}): string {
  const rows = [...REQUIRED_ROWS.slice(0, 11), '12', '13'].map((id) => {
    const cells = overrides[id] ?? (id === '12' ? '2/32 | in progress' : '5/5 | done');

    return `| ${id} | title | ${cells} |`;
  });

  return ['# Program status', '', '| id | title | done | state |', '|---|---|---|---|', ...rows, ''].join('\n');
}

function fixture(): { scratch: Scratch; dir: string; status: string; git: (...args: string[]) => { out: string } } {
  const scratch = newScratch();
  seed(scratch, {
    'apps/orm/package.json': '{ "name": "cerial", "version": "0.3.0" }\n',
    'apps/vscode-extension/package.json': '{ "name": "cerial-vscode", "version": "0.2.0" }\n',
    [ORM_NOTES]: '## 0.3.0\n\nNotes.\n',
    [EXT_NOTES]:
      '## 0.2.0\n\n### Download\n\n| Version | Download |\n|---|---|\n| v0.2.0 | [vsix](https://example.com/a.vsix) |\n',
  });
  write(scratch, 'STATUS.md', statusTable());

  return {
    scratch,
    dir: scratch.dir,
    status: join(scratch.dir, 'STATUS.md'),
    git: (...args) => ({ out: scratch.git(...args).stdout }),
  };
}

function run(f: ReturnType<typeof fixture>, extra: Partial<Parameters<typeof checkHandoff>[0]> = {}): string[] {
  return checkHandoff({
    repo: f.dir,
    status: f.status,
    version: '0.3.0',
    bands: REQUIRED_ROWS,
    extVersion: '0.2.0',
    published: NOT_PUBLISHED,
    ...extra,
  });
}

describe('check-handoff', () => {
  test('a ready tree passes', () => {
    expect(run(fixture())).toEqual([]);
  });

  test('the runbook prints commands and runs none', () => {
    expect(runbook({ ...RUNBOOK, version: '0.3.0' }).join('\n')).toContain('orm-v0.3.0');
  });

  test('the runbook names the extension tag only when there is an extension', () => {
    expect(runbook({ ...RUNBOOK }).join('\n')).not.toContain('ext-v');
    expect(runbook({ ...RUNBOOK, extVersion: '0.2.1' }).join('\n')).toContain('ext-v0.2.1');
  });

  test('the runbook orders the review check, the push, the CI wait, the tag and dev last', () => {
    const steps = runbook(RUNBOOK).slice(1);
    const at = (needle: string): number => steps.findIndex((line) => line.includes(needle));
    expect(steps).toHaveLength(5);
    expect(at('check-review.ts review.md --final')).toBe(0);
    expect(at('git push origin')).toBe(1);
    expect(at('gh run list --workflow')).toBe(2);
    expect(at('tag orm-v0.3.1')).toBe(3);
    expect(at('refs/heads/dev')).toBe(4);
  });

  test('the runbook quotes its refspecs and never pushes dev before the CI wait', () => {
    const steps = runbook(RUNBOOK).slice(1);
    expect(steps[1]).toContain(`"\${S}:refs/heads/0.3.1" "\${S}:refs/heads/main"`);
    expect(steps[1]).not.toMatch(/refs\/heads\/dev/);
    expect(steps[2]).toContain('--commit "$S"');
    expect(steps[2]).not.toContain('--branch');
    expect(steps[4]).toContain(`"\${S}:refs/heads/dev"`);
    expect(steps.slice(0, 4).join('\n')).not.toMatch(/refs\/heads\/dev/);
  });

  test('the extension CI is awaited only when there is an extension', () => {
    expect(runbook(RUNBOOK)[3]).not.toContain('extension-ci.yml');
    expect(runbook({ ...RUNBOOK, extVersion: '0.2.1' })[3]).toContain('extension-ci.yml');
  });

  test('a malformed version is refused', () => {
    expect(run(fixture(), { version: 'latest' })).toEqual(['--version latest is not a version like 1.2.3']);
  });

  test('a missing status table is refused', () => {
    const f = fixture();
    expect(run(f, { status: join(f.dir, 'nope.md') }).join('\n')).toContain('does not exist');
  });

  for (const id of REQUIRED_ROWS) {
    test(`row ${id} not finished is refused`, () => {
      const f = fixture();
      write(f.scratch, 'STATUS.md', statusTable({ [id]: '4/5 | in progress' }));
      expect(run(f)).toEqual([`status row ${id} is 4/5 and in progress, not done`]);
    });
  }

  test('a row at n/n whose state is not done is refused', () => {
    const f = fixture();
    write(f.scratch, 'STATUS.md', statusTable({ '04': '5/5 | blocked' }));
    expect(run(f)).toEqual(['status row 04 is 5/5 and blocked, not done']);
  });

  test('a row with zero tasks is refused', () => {
    const f = fixture();
    write(f.scratch, 'STATUS.md', statusTable({ '07': '0/0 | done' }));
    expect(run(f)).toEqual(['status row 07 is 0/0 and done, not done']);
  });

  test('a missing row is refused, so twelve rows must be read', () => {
    const f = fixture();
    write(f.scratch, 'STATUS.md', statusTable().replace(/^\| 13 .*$/m, ''));
    expect(run(f)).toEqual(['status row 13 is missing']);
  });

  test('the orm package at another version is refused', () => {
    const f = fixture();
    write(f.scratch, 'apps/orm/package.json', '{ "version": "0.2.0" }\n');
    expect(run(f)).toEqual(['apps/orm/package.json holds 0.2.0, not 0.3.0 (orm)']);
  });

  test('the extension package at another version is refused', () => {
    const f = fixture();
    write(f.scratch, 'apps/vscode-extension/package.json', '{ "version": "0.1.0" }\n');
    expect(run(f)).toEqual(['apps/vscode-extension/package.json holds 0.1.0, not 0.2.0 (extension)']);
  });

  test('an unreadable package.json is refused', () => {
    const f = fixture();
    write(f.scratch, 'apps/orm/package.json', '{ not json');
    expect(run(f)).toEqual(['apps/orm/package.json holds no version, not 0.3.0 (orm)']);
  });

  test('an orm notes page without the version heading is refused', () => {
    const f = fixture();
    write(f.scratch, ORM_NOTES, '## 0.2.9\n');
    expect(run(f)).toEqual([`${ORM_NOTES} has no "## 0.3.0" heading`]);
  });

  test('a missing orm notes page is refused', () => {
    const f = fixture();
    expect(run(f, { version: '0.4.0' }).join('\n')).toContain('orm notes page');
  });

  test('extension notes without the version heading are refused', () => {
    const f = fixture();
    write(f.scratch, EXT_NOTES, '## 0.1.9\n\n### Download\n\n| v0.1.9 | x |\n');
    expect(run(f)).toEqual([`${EXT_NOTES} has no "## 0.2.0" heading`]);
  });

  test('extension notes without a Download row are refused', () => {
    const f = fixture();
    write(f.scratch, EXT_NOTES, '## 0.2.0\n\nNotes only.\n');
    expect(run(f)).toEqual([`${EXT_NOTES} has no "### Download" row for 0.2.0`]);
  });

  test('a Download row belonging to another version is refused', () => {
    const f = fixture();
    write(f.scratch, EXT_NOTES, '## 0.2.0\n\n### Download\n\n| v0.1.0 | x |\n');
    expect(run(f)).toEqual([`${EXT_NOTES} has no "### Download" row for 0.2.0`]);
  });

  test('an existing orm tag is refused', () => {
    const f = fixture();
    f.git('tag', 'orm-v0.3.0');
    expect(run(f)).toEqual(['tag orm-v0.3.0 already exists locally']);
  });

  test('an existing extension tag is refused', () => {
    const f = fixture();
    f.git('tag', 'ext-v0.2.0');
    expect(run(f)).toEqual(['tag ext-v0.2.0 already exists locally']);
  });

  test('a version already on npm is refused', () => {
    expect(run(fixture(), { published: () => 'yes' })).toEqual(['cerial@0.3.0 is already on npm']);
  });

  test('a registry lookup that fails is not a pass', () => {
    const lines = run(fixture(), { published: () => ({ error: 'ENOTFOUND' }) });
    expect(lines).toEqual(['cannot tell whether cerial@0.3.0 is on npm: ENOTFOUND']);
  });

  test('only the named bands are required; unplanned bands are ignored', () => {
    const f = fixture();
    write(
      f.scratch,
      'STATUS.md',
      [
        '| id | title | done | state |',
        '|---|---|---|---|',
        '| 01 | t | 35/35 | done |',
        '| 03 | t | 0/0 | planned |',
      ].join('\n'),
    );
    expect(run(f, { bands: ['01'] })).toEqual([]);
  });

  test('a named band short of done is refused naming the row', () => {
    const f = fixture();
    write(f.scratch, 'STATUS.md', '| 01 | t | 34/35 | in progress |\n');
    expect(run(f, { bands: ['01'] })).toEqual(['status row 01 is 34/35 and in progress, not done']);
  });

  test('a named band absent from the table is refused', () => {
    expect(run(fixture(), { bands: ['01', '14'] })).toEqual(['status row 14 is missing']);
  });

  test('an empty or malformed band list is refused', () => {
    expect(run(fixture(), { bands: [] })).toEqual(['--bands needs ids of two digits']);
    expect(run(fixture(), { bands: ['1'] })).toEqual(['--bands needs ids of two digits']);
    expect(parseBands('01,02')).toEqual(['01', '02']);
    expect(parseBands('1')).toBeUndefined();
    expect(parseBands('')).toBeUndefined();
    expect(parseBands('01,')).toBeUndefined();
  });

  test('without an extension version its package, notes and tag are not checked', () => {
    const f = fixture();
    write(f.scratch, 'apps/vscode-extension/package.json', '{ "version": "9.9.9" }\n');
    write(f.scratch, EXT_NOTES, 'nothing\n');
    f.git('tag', 'ext-v0.2.0');

    expect(run(f, { extVersion: undefined })).toEqual([]);
    expect(run(f)).not.toEqual([]);
  });

  test('the command line exits 2 on a malformed or missing --bands,', () => {
    const f = fixture();
    const run2 = (...args: string[]) =>
      spawnSync(process.execPath, [CHECK, f.status, ...args], { cwd: f.dir, encoding: 'utf8' });
    const bad = run2('--version', '0.3.0', '--bands', '1', '--review', 'r.md');
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('--bands');
    expect(run2('--version', '0.3.0').status).toBe(2);
    const noReview = run2('--version', '0.3.0', '--bands', '01');
    expect(noReview.status).toBe(2);
    expect(noReview.stderr).toContain('--review');
    // 0.3.0 is on the registry, so the run is refused, but not for its bands.
    expect(run2('--version', '0.3.0', '--bands', '01,02', '--review', 'r.md').stdout).not.toContain('status row');
  });

  test('the command line exits 2 without a version and 1 on a refusal', () => {
    const f = fixture();
    const missing = spawnSync(process.execPath, [CHECK, f.status], { cwd: f.dir, encoding: 'utf8' });
    expect(missing.status).toBe(2);
    const refused = spawnSync(
      process.execPath,
      [CHECK, f.status, '--version', '9.9.9', '--bands', '01', '--review', 'r.md', '--ext-version', '0.2.0'],
      {
        cwd: f.dir,
        encoding: 'utf8',
      },
    );
    expect(refused.status).toBe(1);
    expect(refused.stdout).toContain('apps/orm/package.json holds 0.3.0, not 9.9.9');
  });
});
