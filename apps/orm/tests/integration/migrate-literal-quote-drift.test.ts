/**
 * A literal variant holding a quote reads back from `INFO FOR TABLE` in the server's own quoting, so
 * `migrate status` must compare it by value. Each case runs in a scratch database of its own.
 */

import { afterAll, describe, expect, test } from 'bun:test';
import { Surreal } from 'surrealdb';
import { migrateStatus } from '../../src/cli/migrate/status';
import type { StatusResult } from '../../src/cli/migrate/status';
import { buildSchemaMetadata } from '../../src/cli/schema-metadata';
import { buildResolvedSchemaAst } from '../../src/cli/resolvers';
import { generateRegistryDefineStatements } from '../../src/generators/migrations';
import { mixedProject, removeMixedProjects } from './mixed-merge-project';

const URL = 'http://127.0.0.1:8000';
const opened: Surreal[] = [];
const names: string[] = [];

async function admin(): Promise<Surreal> {
  const db = new Surreal();
  await db.connect(URL, { namespace: 'main', authentication: { username: 'root', password: 'root' } });
  opened.push(db);

  return db;
}

async function scratch(label: string): Promise<{ db: Surreal; name: string }> {
  const name = `litquote_${label}_${process.pid}_${Date.now().toString(36)}`;
  const db = await admin();
  await db.query(`DEFINE DATABASE ${name}`).collect();
  await db.use({ namespace: 'main', database: name });
  names.push(name);

  return { db, name };
}

afterAll(async () => {
  const root = await admin();
  for (const name of names) await root.query(`REMOVE DATABASE IF EXISTS ${name}`).collect();
  for (const db of opened) await db.close().catch(() => {});
  await removeMixedProjects();
});

const envFor = (database: string) => ({
  CERIAL_DB_URL: URL,
  CERIAL_DB_NAMESPACE: 'main',
  CERIAL_DB_DATABASE: database,
  CERIAL_DB_USERNAME: 'root',
  CERIAL_DB_PASSWORD: 'root',
});

const status = (dir: string, database: string): Promise<StatusResult> =>
  migrateStatus({ argv: [], env: envFor(database), cwd: dir });

function schemaWith(variants: string[]): string {
  return [
    `literal Mood { ${variants.join(', ')} }`,
    '',
    'model Note {',
    '  id Record(int) @id',
    '  mood Mood',
    '  moods Mood[]',
    '}',
    '',
  ].join('\n');
}

async function applyVariants(label: string, variants: string[]) {
  const dir = await mixedProject({ 'app/schema.cerial': schemaWith(variants) });
  const target = await scratch(label);
  const built = await buildResolvedSchemaAst({ schemaPath: `${dir}/app`, preserveHandles: true });
  const meta = buildSchemaMetadata(built.resolvedAST!);
  const statements = generateRegistryDefineStatements(
    meta.modelRegistry,
    undefined,
    undefined,
    meta.objectRegistry ?? {},
    meta.tupleRegistry ?? {},
    meta.literalRegistry ?? {},
  );
  const responses = await target.db.query(statements.join(';\n')).responses();
  const failed = responses.find((response) => !response.success);
  if (failed && !failed.success) throw new Error(`could not define the schema: ${failed.error.message}`);

  return { dir, ...target };
}

describe('a literal variant holding a quote after apply', () => {
  test.each([
    ['single quote', ["'it\\'s'", "'plain'"]],
    ['double quote', ['\'say "hi"\'', "'plain'"]],
    ['both quotes', ["'it\\'s \"x\"'", "'plain'"]],
    ['backslash', ["'back\\\\slash'", "'plain'"]],
    ['no quote', ["'one'", "'two'"]],
  ])('%s reads back in sync', async (label, variants) => {
    const { dir, name } = await applyVariants(label.replace(/\W/g, ''), variants);
    const result = await status(dir, name);

    expect(result.stdout).toContain('In sync.');
    expect(result.stdout).not.toContain('Drift');
    expect(result.exitCode).toBe(0);
  });

  test('changing a variant to a different string still shows drift', async () => {
    const { dir, db, name } = await applyVariants('changed', ["'it\\'s'", "'plain'"]);
    await db.query('DEFINE FIELD OVERWRITE mood ON TABLE note TYPE "its" | \'plain\'').collect();
    const result = await status(dir, name);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('[definition differs]');
    expect(result.stdout).toContain('field `mood` on table `note`');
  });

  test('a variant that differs only by the quote it holds still shows drift', async () => {
    const { dir, db, name } = await applyVariants('quotediff', ["'it\\'s'", "'plain'"]);
    await db.query('DEFINE FIELD OVERWRITE mood ON TABLE note TYPE "it\\"s" | \'plain\'').collect();
    const result = await status(dir, name);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('field `mood` on table `note`');
  });
});
