/**
 * Registry generator - generates model registry code
 */

import type {
  FieldMetadata,
  LiteralMetadata,
  ModelMetadata,
  ModelRegistry,
  ObjectMetadata,
  ObjectRegistry,
  ResolvedLiteralVariant,
  TupleElementMetadata,
  TupleMetadata,
} from '../../types';
import { escapeTsString } from '../shared';

/** Serialize a default value as a TypeScript literal */
function serializeMetadataValue(value: unknown): string {
  return typeof value === 'string' ? `'${escapeTsString(value)}'` : JSON.stringify(value);
}

/** Generate FieldMetadata as TypeScript code */
function generateFieldMetadata(field: FieldMetadata): string {
  const parts = [
    `name: '${field.name}'`,
    `type: '${field.type}'`,
    `isId: ${field.isId}`,
    `isUnique: ${field.isUnique}`,
    `isIndexed: ${field.isIndexed}`,
    `timestampDecorator: ${field.timestampDecorator ? `'${field.timestampDecorator}'` : 'undefined'}`,
    `isRequired: ${field.isRequired}`,
  ];

  if (field.defaultValue !== undefined) {
    parts.push(`defaultValue: ${serializeMetadataValue(field.defaultValue)}`);
  }

  if (field.defaultAlwaysValue !== undefined) {
    parts.push(`defaultAlwaysValue: ${serializeMetadataValue(field.defaultAlwaysValue)}`);
  }

  // Include isArray when true
  if (field.isArray) {
    parts.push(`isArray: true`);
  }

  // Include isDistinct when true
  if (field.isDistinct) {
    parts.push(`isDistinct: true`);
  }

  // Include isSet when true
  if (field.isSet) {
    parts.push(`isSet: true`);
  }

  // Include sortOrder when present
  if (field.sortOrder) {
    parts.push(`sortOrder: '${field.sortOrder}'`);
  }

  // Include isFlexible when true
  if (field.isFlexible) {
    parts.push(`isFlexible: true`);
  }

  // The runtime validator and the tuple-element default filler read this to leave an omitted key to the database
  if (field.uuidDecorator) {
    parts.push(`uuidDecorator: '${field.uuidDecorator}'`);
  }

  // Include isReadonly when true
  if (field.isReadonly) {
    parts.push(`isReadonly: true`);
  }

  // Include isNullable when true
  if (field.isNullable) {
    parts.push(`isNullable: true`);
  }

  // Include recordIdTypes when present (for typed Record IDs)
  if (field.recordIdTypes?.length) {
    parts.push(`recordIdTypes: [${field.recordIdTypes.map((t) => `'${escapeTsString(t)}'`).join(', ')}]`);
  }

  // Where operands are checked against the subtypes the field accepts, as the database checks a write
  if (field.geometrySubtypes?.length) {
    parts.push(`geometrySubtypes: [${field.geometrySubtypes.map((t) => `'${escapeTsString(t)}'`).join(', ')}]`);
  }

  // Include objectInfo when present (with inline fields for runtime query building)
  if (field.objectInfo) {
    if (field.objectInfo.fields.length) {
      const inlineFields = field.objectInfo.fields.map((f) => generateFieldMetadata(f)).join(', ');
      parts.push(`objectInfo: { objectName: '${field.objectInfo.objectName}', fields: [${inlineFields}] }`);
    } else {
      parts.push(`objectInfo: { objectName: '${field.objectInfo.objectName}', fields: [] }`);
    }
  }

  // Include tupleInfo when present (with inline elements for runtime query building)
  if (field.tupleInfo) {
    if (field.tupleInfo.elements.length) {
      const inlineElements = field.tupleInfo.elements.map((e) => generateTupleElementMetadata(e)).join(', ');
      parts.push(`tupleInfo: { tupleName: '${field.tupleInfo.tupleName}', elements: [${inlineElements}] }`);
    } else {
      parts.push(`tupleInfo: { tupleName: '${field.tupleInfo.tupleName}', elements: [] }`);
    }
  }

  // Include literalInfo when present
  if (field.literalInfo) {
    if (field.literalInfo.variants.length) {
      const inlineVariants = field.literalInfo.variants.map((v) => generateLiteralVariantCode(v)).join(', ');
      parts.push(`literalInfo: { literalName: '${field.literalInfo.literalName}', variants: [${inlineVariants}] }`);
    } else {
      parts.push(`literalInfo: { literalName: '${field.literalInfo.literalName}', variants: [] }`);
    }
  }

  // Include relationInfo when present
  if (field.relationInfo) {
    const relParts = [
      `targetModel: '${field.relationInfo.targetModel}'`,
      `targetTable: '${field.relationInfo.targetTable}'`,
      `isReverse: ${field.relationInfo.isReverse}`,
    ];
    if (field.relationInfo.fieldRef) {
      relParts.push(`fieldRef: '${field.relationInfo.fieldRef}'`);
    }
    if (field.relationInfo.onDelete) {
      relParts.push(`onDelete: '${field.relationInfo.onDelete}'`);
    }
    if (field.relationInfo.key) {
      relParts.push(`key: '${field.relationInfo.key}'`);
    }
    parts.push(`relationInfo: { ${relParts.join(', ')} }`);
  }

  return `{ ${parts.join(', ')} }`;
}

/** Generate CompositeIndex as TypeScript code */
function generateCompositeDirective(directive: { kind: string; name: string; fields: string[] }): string {
  const fields = directive.fields.map((f) => `'${f}'`).join(', ');

  return `{ kind: '${directive.kind}', name: '${directive.name}', fields: [${fields}] }`;
}

/** Generate ModelMetadata as TypeScript code */
function generateModelMetadata(model: ModelMetadata): string {
  const fields = model.fields.map((f) => `      ${generateFieldMetadata(f)}`).join(',\n');
  const directives = model.compositeDirectives ?? [];
  const composites = directives.length
    ? `\n      ${directives.map(generateCompositeDirective).join(',\n      ')}\n    `
    : '';

  return `  ${model.name}: {
    name: '${model.name}',
    tableName: '${model.tableName}',
    fields: [
${fields}
    ],
    compositeDirectives: [${composites}]
  }`;
}

/** Generate a single ResolvedLiteralVariant as TypeScript code */
export function generateLiteralVariantCode(variant: ResolvedLiteralVariant): string {
  switch (variant.kind) {
    case 'string':
      return `{ kind: 'string', value: '${escapeTsString(variant.value)}' }`;
    case 'int':
      return `{ kind: 'int', value: ${variant.value} }`;
    case 'float':
      return `{ kind: 'float', value: ${variant.value} }`;
    case 'bool':
      return `{ kind: 'bool', value: ${variant.value} }`;
    case 'broadType':
      return `{ kind: 'broadType', typeName: '${variant.typeName}' }`;
    case 'tupleRef': {
      const elements = variant.tupleInfo.elements.length
        ? variant.tupleInfo.elements.map((e) => generateTupleElementMetadata(e)).join(', ')
        : '';

      return `{ kind: 'tupleRef', tupleName: '${variant.tupleName}', tupleInfo: { tupleName: '${variant.tupleInfo.tupleName}', elements: [${elements}] } }`;
    }
    case 'objectRef': {
      const fields = variant.objectInfo.fields.length
        ? variant.objectInfo.fields.map((f) => generateFieldMetadata(f)).join(', ')
        : '';

      return `{ kind: 'objectRef', objectName: '${variant.objectName}', objectInfo: { objectName: '${variant.objectInfo.objectName}', fields: [${fields}] } }`;
    }
  }
}

/** Generate LiteralMetadata as TypeScript code */
export function generateLiteralMetadataCode(literal: LiteralMetadata): string {
  const variants = literal.variants.map((v) => `      ${generateLiteralVariantCode(v)}`).join(',\n');

  return `  ${literal.name}: {
    name: '${literal.name}',
    variants: [
${variants}
    ]
  }`;
}

/** Generate literal registry code */
export function generateLiteralRegistryCode(literals: LiteralMetadata[]): string {
  if (!literals.length) return '';

  const literalEntries = literals.map(generateLiteralMetadataCode).join(',\n');

  return `
import type { LiteralRegistry } from 'cerial';

export const literalRegistry: LiteralRegistry = {
${literalEntries}
};

export type { LiteralRegistry };
`;
}

/** Generate model registry code */
export function generateRegistryCode(models: ModelMetadata[]): string {
  const modelEntries = models.map(generateModelMetadata).join(',\n');

  return `/**
 * Generated model registry
 * Do not edit manually
 */

import type { ModelRegistry } from 'cerial';

export const modelRegistry: ModelRegistry = {
${modelEntries}
};

export type { ModelRegistry };
`;
}

/** Generate ObjectMetadata as TypeScript code */
function generateObjectMetadata(object: ObjectMetadata): string {
  const fields = object.fields.map((f) => `      ${generateFieldMetadata(f)}`).join(',\n');

  return `  ${object.name}: {
    name: '${object.name}',
    fields: [
${fields}
    ]
  }`;
}

/** Generate object registry code */
export function generateObjectRegistryCode(objects: ObjectMetadata[]): string {
  if (!objects.length) return '';

  const objectEntries = objects.map(generateObjectMetadata).join(',\n');

  return `
import type { ObjectRegistry } from 'cerial';

export const objectRegistry: ObjectRegistry = {
${objectEntries}
};

export type { ObjectRegistry };
`;
}

/** Generate combined registry code (models + objects) */
export function generateCombinedRegistryCode(models: ModelMetadata[], objects: ObjectMetadata[]): string {
  const modelEntries = models.map(generateModelMetadata).join(',\n');

  let code = `/**
 * Generated model registry
 * Do not edit manually
 */

import type { ModelRegistry${objects.length ? ', ObjectRegistry' : ''} } from 'cerial';

export const modelRegistry: ModelRegistry = {
${modelEntries}
};

export type { ModelRegistry };
`;

  if (objects.length) {
    const objectEntries = objects.map(generateObjectMetadata).join(',\n');
    code += `
export const objectRegistry: ObjectRegistry = {
${objectEntries}
};

export type { ObjectRegistry };
`;
  }

  return code;
}

/** Generate TupleElementMetadata as TypeScript code */
function generateTupleElementMetadata(element: TupleElementMetadata): string {
  const parts = [`index: ${element.index}`, `type: '${element.type}'`, `isOptional: ${element.isOptional}`];

  if (element.name) {
    parts.push(`name: '${element.name}'`);
  }

  if (element.isNullable) {
    parts.push(`isNullable: true`);
  }

  // The runtime fills an omitted tuple position from these three, so they have to reach
  // the registry — the server's DEFINE FIELD DEFAULT cannot fire for a tuple element.
  if (element.timestampDecorator) {
    parts.push(`timestampDecorator: '${element.timestampDecorator}'`);
  }

  if (element.defaultValue !== undefined) {
    parts.push(`defaultValue: ${serializeMetadataValue(element.defaultValue)}`);
  }

  if (element.defaultAlwaysValue !== undefined) {
    parts.push(`defaultAlwaysValue: ${serializeMetadataValue(element.defaultAlwaysValue)}`);
  }

  if (element.objectInfo) {
    if (element.objectInfo.fields.length) {
      const inlineFields = element.objectInfo.fields.map((f) => generateFieldMetadata(f)).join(', ');
      parts.push(`objectInfo: { objectName: '${element.objectInfo.objectName}', fields: [${inlineFields}] }`);
    } else {
      parts.push(`objectInfo: { objectName: '${element.objectInfo.objectName}', fields: [] }`);
    }
  }

  if (element.tupleInfo) {
    if (element.tupleInfo.elements.length) {
      const inlineElements = element.tupleInfo.elements.map((e) => generateTupleElementMetadata(e)).join(', ');
      parts.push(`tupleInfo: { tupleName: '${element.tupleInfo.tupleName}', elements: [${inlineElements}] }`);
    } else {
      parts.push(`tupleInfo: { tupleName: '${element.tupleInfo.tupleName}', elements: [] }`);
    }
  }

  return `{ ${parts.join(', ')} }`;
}

/** Generate TupleMetadata as TypeScript code */
function generateTupleMetadata(tuple: TupleMetadata): string {
  const elements = tuple.elements.map((e) => `      ${generateTupleElementMetadata(e)}`).join(',\n');

  return `  ${tuple.name}: {
    name: '${tuple.name}',
    elements: [
${elements}
    ]
  }`;
}

/** Generate tuple registry code */
export function generateTupleRegistryCode(tuples: TupleMetadata[]): string {
  if (!tuples.length) return '';

  const tupleEntries = tuples.map(generateTupleMetadata).join(',\n');

  return `
import type { TupleRegistry } from 'cerial';

export const tupleRegistry: TupleRegistry = {
${tupleEntries}
};

export type { TupleRegistry };
`;
}

/** Generate combined registry code (models + objects + tuples + literals) */
export function generateFullRegistryCode(
  models: ModelMetadata[],
  objects: ObjectMetadata[],
  tuples: TupleMetadata[],
  literals: LiteralMetadata[] = [],
): string {
  const modelEntries = models.map(generateModelMetadata).join(',\n');
  const importTypes = ['ModelRegistry'];
  if (objects.length) importTypes.push('ObjectRegistry');
  if (tuples.length) importTypes.push('TupleRegistry');
  if (literals.length) importTypes.push('LiteralRegistry');

  let code = `/**
 * Generated model registry
 * Do not edit manually
 */

import type { ${importTypes.join(', ')} } from 'cerial';


export const modelRegistry: ModelRegistry = {
${modelEntries}
};

export type { ModelRegistry };
`;

  if (objects.length) {
    const objectEntries = objects.map(generateObjectMetadata).join(',\n');
    code += `
export const objectRegistry: ObjectRegistry = {
${objectEntries}
};

export type { ObjectRegistry };
`;
  }

  if (tuples.length) {
    const tupleEntries = tuples.map(generateTupleMetadata).join(',\n');
    code += `
export const tupleRegistry: TupleRegistry = {
${tupleEntries}
};

export type { TupleRegistry };
`;
  }

  if (literals.length) {
    const literalEntries = literals.map(generateLiteralMetadataCode).join(',\n');
    code += `
export const literalRegistry: LiteralRegistry = {
${literalEntries}
};

export type { LiteralRegistry };
`;
  }

  return code;
}

/** Create ModelRegistry object from models */
export function createRegistry(models: ModelMetadata[]): ModelRegistry {
  const registry: ModelRegistry = {};

  for (const model of models) {
    registry[model.name] = model;
  }

  return registry;
}

/** Create ObjectRegistry object from objects */
export function createObjectRegistry(objects: ObjectMetadata[]): ObjectRegistry {
  const registry: ObjectRegistry = {};

  for (const object of objects) {
    registry[object.name] = object;
  }

  return registry;
}

/** Entries per registry chunk file; a chunk's size stays fixed however large the schema grows. */
export const REGISTRY_CHUNK_SIZE = 50;

export type RegistryKind = 'models' | 'objects' | 'tuples' | 'literals';

const REGISTRY_TYPE: Record<RegistryKind, string> = {
  models: 'ModelRegistry',
  objects: 'ObjectRegistry',
  tuples: 'TupleRegistry',
  literals: 'LiteralRegistry',
};

const REGISTRY_CONST: Record<RegistryKind, string> = {
  models: 'modelRegistry',
  objects: 'objectRegistry',
  tuples: 'tupleRegistry',
  literals: 'literalRegistry',
};

/** Path of a chunk file relative to `internal/`, without extension */
export function registryChunkPath(kind: RegistryKind, index: number): string {
  return `registry/${kind}/chunk-${index}`;
}

/** One file of `REGISTRY_CHUNK_SIZE` entries per chunk, in declaration order */
export function generateRegistryChunks(
  kind: RegistryKind,
  entries: ModelMetadata[] | ObjectMetadata[] | TupleMetadata[] | LiteralMetadata[],
): string[] {
  const generate = {
    models: generateModelMetadata,
    objects: generateObjectMetadata,
    tuples: generateTupleMetadata,
    literals: generateLiteralMetadataCode,
  }[kind] as (entry: unknown) => string;
  const chunks: string[] = [];

  for (let start = 0; start < entries.length; start += REGISTRY_CHUNK_SIZE) {
    const body = entries
      .slice(start, start + REGISTRY_CHUNK_SIZE)
      .map(generate)
      .join(',\n');
    chunks.push(`/**
 * Generated registry chunk
 * Do not edit manually
 */

import type { ${REGISTRY_TYPE[kind]} } from 'cerial';

export const chunk: ${REGISTRY_TYPE[kind]} = {
${body}
};
`);
  }

  return chunks;
}

/** The aggregator: spreads the chunks in order so the key order matches a single registry */
export function generateRegistryAggregatorCode(chunkCounts: Record<RegistryKind, number>): string {
  const kinds = (Object.keys(REGISTRY_TYPE) as RegistryKind[]).filter((k) => k === 'models' || chunkCounts[k]);
  const imports: string[] = [];
  const bodies: string[] = [];

  for (const kind of kinds) {
    const names = Array.from({ length: chunkCounts[kind] }, (_, i) => `${kind}${i}`);
    names.forEach((name, i) => imports.push(`import { chunk as ${name} } from './${registryChunkPath(kind, i)}.js';`));
    bodies.push(`export const ${REGISTRY_CONST[kind]}: ${REGISTRY_TYPE[kind]} = {
${names.map((name) => `  ...${name},`).join('\n')}
};

export type { ${REGISTRY_TYPE[kind]} };
`);
  }

  return `/**
 * Generated model registry
 * Do not edit manually
 */

import type { ${kinds.map((k) => REGISTRY_TYPE[k]).join(', ')} } from 'cerial';
${imports.join('\n')}

${bodies.join('\n')}`;
}
