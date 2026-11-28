/**
 * Unit Tests: `cerial init` in a TypeScript-only project and in a mixed project
 *
 * Runs the real command in a temp project: it writes the config it writes today, never touches an
 * existing schema file, and a second run refuses without changing anything.
 */

import { describe, expect, it } from 'bun:test';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PROJECT_TMP = resolve(__dirname, '../../../../tmp-schema-generates');
const CLI = resolve(__dirname, '../../../../bin/cerial.ts');

const TS_SCHEMA = "export const marker = 'ts schema, must stay as written';\n";
const CERIAL_SCHEMA = 'model Mixed {\n  id Record @id\n  name String\n}\n';

function createTempDir(): string {
  const dir = join(PROJECT_TMP, `cerial-init-ts-mixed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(dir, { recursive: true });

  return dir;
}

function write(dir: string, rel: string, content: string): void {
  mkdirSync(join(dir, rel, '..'), { recursive: true });
  writeFileSync(join(dir, rel), content);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf-8' }).sort();
}

async function runInit(cwd: string): Promise<{ code: number; out: string }> {
  const proc = Bun.spawn(['bun', 'run', CLI, 'init', '-y'], { cwd, stdout: 'pipe', stderr: 'pipe' });
  const out = (await new Response(proc.stdout).text()) + (await new Response(proc.stderr).text());

  return { code: await proc.exited, out };
}

describe('cerial init - TypeScript-only project', () => {
  it('writes the default-shaped config pointing at the schema folder and leaves the schema file alone', async () => {
    const dir = createTempDir();

    try {
      write(dir, 'src/user.schema.ts', TS_SCHEMA);
      const { code } = await runInit(dir);

      expect(code).toBe(0);
      expect(readFileSync(join(dir, 'cerial.config.ts'), 'utf-8')).toBe(
        "import { defineConfig } from 'cerial';\n\nexport default defineConfig({\n  schema: './src',\n  output: './client',\n});\n",
      );
      expect(readFileSync(join(dir, 'src/user.schema.ts'), 'utf-8')).toBe(TS_SCHEMA);
      expect(listFiles(dir)).toEqual(['cerial.config.ts', 'src', 'src/user.schema.ts']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a second init refuses and leaves every file unchanged', async () => {
    const dir = createTempDir();

    try {
      write(dir, 'src/user.schema.ts', TS_SCHEMA);
      await runInit(dir);
      const configBefore = readFileSync(join(dir, 'cerial.config.ts'), 'utf-8');
      const filesBefore = listFiles(dir);
      const { code, out } = await runInit(dir);

      expect(code).toBe(1);
      expect(out).toContain('A config file already exists: cerial.config.ts');
      expect(readFileSync(join(dir, 'cerial.config.ts'), 'utf-8')).toBe(configBefore);
      expect(readFileSync(join(dir, 'src/user.schema.ts'), 'utf-8')).toBe(TS_SCHEMA);
      expect(listFiles(dir)).toEqual(filesBefore);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('cerial init - mixed project', () => {
  it('writes the config for the .cerial folder and leaves both schema forms alone', async () => {
    const dir = createTempDir();

    try {
      write(dir, 'db/main.cerial', CERIAL_SCHEMA);
      write(dir, 'src/user.schema.ts', TS_SCHEMA);
      const { code } = await runInit(dir);

      expect(code).toBe(0);
      expect(readFileSync(join(dir, 'cerial.config.ts'), 'utf-8')).toBe(
        "import { defineConfig } from 'cerial';\n\nexport default defineConfig({\n  schema: './db',\n  output: './client',\n});\n",
      );
      expect(readFileSync(join(dir, 'db/main.cerial'), 'utf-8')).toBe(CERIAL_SCHEMA);
      expect(readFileSync(join(dir, 'src/user.schema.ts'), 'utf-8')).toBe(TS_SCHEMA);
      expect(listFiles(dir)).toEqual(['cerial.config.ts', 'db', 'db/main.cerial', 'src', 'src/user.schema.ts']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a second init refuses and leaves both schema forms and the config unchanged', async () => {
    const dir = createTempDir();

    try {
      write(dir, 'db/main.cerial', CERIAL_SCHEMA);
      write(dir, 'src/user.schema.ts', TS_SCHEMA);
      await runInit(dir);
      const configBefore = readFileSync(join(dir, 'cerial.config.ts'), 'utf-8');
      const filesBefore = listFiles(dir);
      const { code, out } = await runInit(dir);

      expect(code).toBe(1);
      expect(out).toContain('A config file already exists: cerial.config.ts');
      expect(readFileSync(join(dir, 'cerial.config.ts'), 'utf-8')).toBe(configBefore);
      expect(readFileSync(join(dir, 'db/main.cerial'), 'utf-8')).toBe(CERIAL_SCHEMA);
      expect(readFileSync(join(dir, 'src/user.schema.ts'), 'utf-8')).toBe(TS_SCHEMA);
      expect(listFiles(dir)).toEqual(filesBefore);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('both forms in one folder configure that folder', async () => {
    const dir = createTempDir();

    try {
      write(dir, 'schemas/main.cerial', CERIAL_SCHEMA);
      write(dir, 'schemas/user.schema.ts', TS_SCHEMA);
      const { code } = await runInit(dir);

      expect(code).toBe(0);
      expect(readFileSync(join(dir, 'cerial.config.ts'), 'utf-8')).toContain("schema: './schemas',");
      expect(readFileSync(join(dir, 'schemas/main.cerial'), 'utf-8')).toBe(CERIAL_SCHEMA);
      expect(readFileSync(join(dir, 'schemas/user.schema.ts'), 'utf-8')).toBe(TS_SCHEMA);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
