/**
 * The generated registry carries each field's uuid decorator, because the runtime validator and the
 * tuple-element default filler read it to leave an omitted key to the database.
 */

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSchemaMetadata } from '../../src/cli/schema-metadata';
import { generateFullRegistryCode } from '../../src/generators/metadata/registry-generator';
import { resolveInheritance } from '../../src/resolver';
import type { FieldMetadata, ModelMetadata, ObjectMetadata } from '../../src/types';
import { loadCorpus } from './parity-corpus';

const scratch = mkdtempSync(join(tmpdir(), 'cerial-registry-uuid-'));

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

interface Registries {
  modelRegistry: Record<string, ModelMetadata>;
  objectRegistry: Record<string, ObjectMetadata>;
}

const field = (name: string, extra: Partial<FieldMetadata> = {}): FieldMetadata => ({
  name,
  type: 'uuid',
  isId: false,
  isUnique: false,
  isIndexed: false,
  isRequired: true,
  ...extra,
});

const load = async (models: ModelMetadata[], objects: ObjectMetadata[], file: string): Promise<Registries> => {
  const path = join(scratch, file);
  writeFileSync(path, generateFullRegistryCode(models, objects, []));

  return (await import(path)) as Registries;
};

const find = (fields: FieldMetadata[] | undefined, name: string): FieldMetadata | undefined =>
  fields?.find((f) => f.name === name);

describe('registry: uuidDecorator', () => {
  test.each(['uuid', 'uuid4', 'uuid7'] as const)('a model field with @%s keeps its decorator', async (decorator) => {
    const model: ModelMetadata = { name: 'M', tableName: 'm', fields: [field('token', { uuidDecorator: decorator })] };
    const registry = await load([model], [], `model-${decorator}.ts`);

    expect(find(registry.modelRegistry.M?.fields, 'token')?.uuidDecorator).toBe(decorator);
  });

  test('an object sub-field keeps its decorator', async () => {
    const object: ObjectMetadata = { name: 'O', fields: [field('token', { uuidDecorator: 'uuid7' })] };
    const registry = await load([], [object], 'object.ts');

    expect(find(registry.objectRegistry.O?.fields, 'token')?.uuidDecorator).toBe('uuid7');
  });

  test('a uuid field with no decorator emits no key', async () => {
    const model: ModelMetadata = { name: 'M', tableName: 'm', fields: [field('token')] };
    const registry = await load([model], [], 'model-plain.ts');

    expect(find(registry.modelRegistry.M?.fields, 'token')).not.toHaveProperty('uuidDecorator');
  });

  test('the parsed corpus reaches the registry for model, object and tuple-element object fields', async () => {
    const resolved = resolveInheritance(loadCorpus().ast);
    const meta = buildSchemaMetadata({ ...resolved, models: resolved.models.filter((m) => !m.abstract) });
    const registry = await load(meta.models, meta.objects, 'corpus.ts');

    const decorated = registry.modelRegistry.UuidDecorated?.fields;
    expect(find(decorated, 'autoId')?.uuidDecorator).toBe('uuid');
    expect(find(decorated, 'autoV4')?.uuidDecorator).toBe('uuid4');
    expect(find(decorated, 'autoV7')?.uuidDecorator).toBe('uuid7');
    expect(find(decorated, 'name')).not.toHaveProperty('uuidDecorator');

    const objectFields = find(registry.modelRegistry.UuidAutoObject?.fields, 'meta')?.objectInfo?.fields;
    expect(find(objectFields, 'autoV7')?.uuidDecorator).toBe('uuid7');
    expect(find(objectFields, 'plainId')).not.toHaveProperty('uuidDecorator');

    const pair = find(registry.modelRegistry.UuidAutoTuple?.fields, 'pair')?.tupleInfo;
    const element = pair?.elements.find((e) => e.index === 1)?.objectInfo?.fields;
    expect(find(element, 'autoV4')?.uuidDecorator).toBe('uuid4');
  });
});
