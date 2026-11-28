/**
 * Result mapper - maps query results to typed responses
 */

import { Decimal, Duration, Geometry, RecordId, SizedNumber, Uuid } from 'surrealdb';
import type {
  ModelMetadata,
  ObjectFieldMetadata,
  SchemaFieldType,
  SelectClause,
  TupleFieldMetadata,
} from '../../types';
import { CerialBytes } from '../../utils/cerial-bytes';
import { CerialDecimal } from '../../utils/cerial-decimal';
import { CerialDuration } from '../../utils/cerial-duration';
import { CerialGeometry } from '../../utils/cerial-geometry';
import { CerialId } from '../../utils/cerial-id';
import { CerialUuid } from '../../utils/cerial-uuid';
import { normalizeDecodedPrototypes, setOwnKey } from './normalize-decoded';

/** Check if value is a RecordId instance */
function isRecordId(value: unknown): value is RecordId {
  return value instanceof RecordId;
}

/**
 * A sized number field reads back as the SDK's SizedNumber over cbor.2. The unwrapped value is a number,
 * or a bigint for u64 whatever its size, so one type holds the whole range. Plain numbers (an older
 * server, or a value already unwrapped) take the same shape.
 */
function mapSizedNumber(value: unknown, fieldType: SchemaFieldType): number | bigint | null {
  const inner = value instanceof SizedNumber ? value.value : value;

  if (fieldType === 'uint64') {
    if (typeof inner === 'bigint') return inner;

    return typeof inner === 'number' && Number.isInteger(inner) ? BigInt(inner) : null;
  }
  if (typeof inner === 'bigint') return Number(inner);

  return typeof inner === 'number' ? inner : null;
}

/** Map a single field value from SurrealDB result */
export function mapFieldValue(value: unknown, fieldType: 'record'): CerialId | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'uuid'): CerialUuid | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'duration'): CerialDuration | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'decimal'): CerialDecimal | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'bytes'): CerialBytes | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'geometry'): CerialGeometry | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'date'): Date | null | undefined;
export function mapFieldValue(value: unknown, fieldType: 'any'): unknown;
export function mapFieldValue(value: unknown, fieldType: SchemaFieldType): unknown;
export function mapFieldValue(value: unknown, fieldType: SchemaFieldType): unknown {
  // Preserve null/undefined distinction: null = stored null (@nullable), undefined = absent (NONE)
  if (value === null || value === undefined) return value;

  switch (fieldType) {
    case 'date':
      // Native Date
      if (value instanceof Date) return value;
      // String - parse to Date
      if (typeof value === 'string') {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
      }
      // SurrealDB DateTime object - has toString() method that returns ISO string
      if (
        typeof value === 'object' &&
        value !== null &&
        typeof (value as { toString: () => string }).toString === 'function'
      ) {
        const dateStr = (value as { toString: () => string }).toString();
        const date = new Date(dateStr);
        return Number.isNaN(date.getTime()) ? null : date;
      }
      return null;

    case 'int':
      if (typeof value === 'number') return Math.floor(value);
      return null;

    case 'float':
      if (typeof value === 'number') return value;
      return null;

    case 'number':
      if (typeof value === 'number') return value;
      // A sized value written raw keeps its kind in a `number` field; a u64 loses precision past 2^53
      if (value instanceof SizedNumber) return Number(value.value);
      return null;

    case 'int8':
    case 'uint8':
    case 'int16':
    case 'uint16':
    case 'int32':
    case 'uint32':
    case 'uint64':
    case 'float16':
    case 'float32':
      return mapSizedNumber(value, fieldType);

    case 'bool':
      return Boolean(value);

    case 'string':
    case 'email':
      return String(value);

    case 'uuid':
      if (value instanceof Uuid) return CerialUuid.fromNative(value);
      if (typeof value === 'string') return CerialUuid.fromString(value);

      return value;

    case 'duration':
      if (value instanceof Duration) return CerialDuration.from(value);
      if (typeof value === 'string') return CerialDuration.from(value);

      return value;

    case 'decimal':
      if (value instanceof Decimal) return CerialDecimal.from(value);
      if (typeof value === 'number') return CerialDecimal.from(value);
      if (typeof value === 'string') return CerialDecimal.from(value);

      return value;

    case 'bytes':
      if (value instanceof Uint8Array) return CerialBytes.from(value);
      if (value instanceof ArrayBuffer) return CerialBytes.from(new Uint8Array(value));

      return value;

    case 'geometry':
      if (value instanceof Geometry) return CerialGeometry.fromNative(value);

      return value;

    case 'any':
      return unwrapSizedDeep(value);

    case 'record':
      if (isRecordId(value)) {
        return transformRecordIdToCerialId(value);
      }
      // If it's a string, parse it to CerialId
      if (typeof value === 'string') {
        return CerialId.fromString(value);
      }

      return value;

    case 'relation':
      // Relation fields contain included records - process them to transform ids
      return processNestedValue(value);

    default:
      return value;
  }
}

/** Unwrap every SizedNumber in an `any` value, at any depth: `.value`, so a u64 is a bigint. */
function unwrapSizedDeep(value: unknown): unknown {
  if (value instanceof SizedNumber) return value.value;
  if (Array.isArray(value)) return value.map(unwrapSizedDeep);
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unwrapSizedDeep(item)]));

  return value;
}

/**
 * Transform a RecordId to CerialId
 * @param recordId The record id from SurrealDB
 * @returns CerialId instance
 */
export function transformRecordIdToCerialId(recordId: RecordId): CerialId {
  return CerialId.fromRecordId(recordId);
}

/**
 * Transform a RecordId to plain ID string (without table prefix)
 * @deprecated Use transformRecordIdToCerialId instead
 * @param recordId The record id
 * @returns The id value without table prefix
 */
export function transformRecordIdToValue(recordId: RecordId): string {
  return recordId.id.toString();
}

/**
 * Transform an id string that may be in "table:id" format to CerialId
 */
function transformIdString(value: string): CerialId {
  return CerialId.fromString(value);
}

/**
 * Process a nested value (from included relations) to transform ids to CerialId
 * Handles objects, arrays, and RecordIds
 */
function processNestedValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;

  // Handle RecordId - convert to CerialId
  if (isRecordId(value)) {
    return transformRecordIdToCerialId(value);
  }

  if (value instanceof SizedNumber) return value.value;

  // Handle arrays (array of included records)
  if (Array.isArray(value)) {
    return value.map((element) => processNestedValue(element));
  }

  // Handle objects (included record)
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};

    for (const [key, val] of Object.entries(obj)) {
      if (key === 'id') {
        // Transform id field to CerialId
        if (isRecordId(val)) {
          result.id = transformRecordIdToCerialId(val);
        } else if (typeof val === 'string') {
          result.id = transformIdString(val);
        } else {
          result.id = val;
        }
      } else {
        // The driver hands back NONE as an explicit undefined for a projected to-one include whose
        // filter excluded the row; the top level reads that as null, so the nested level must too
        setOwnKey(result, key, val === undefined ? null : processNestedValue(val));
      }
    }

    return result;
  }

  return value;
}

/**
 * Map an object record from SurrealDB result using objectInfo field definitions.
 * Handles Record fields within objects (RecordId → CerialId), nested objects, and arrays.
 */
function mapObjectRecord(obj: Record<string, unknown>, objectInfo: ObjectFieldMetadata): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    const field = objectInfo.fields.find((f) => f.name === key);

    if (!field) {
      // Unknown field - pass through (might be extra SurrealDB data)
      setOwnKey(result, key, value);
      continue;
    }

    // Preserve null/undefined distinction
    if (value === null || value === undefined) {
      result[key] = value;
      continue;
    }

    // Nested object field
    if (field.type === 'object' && field.objectInfo) {
      if (field.isArray && Array.isArray(value)) {
        result[key] = value.map((item) =>
          typeof item === 'object' && item !== null
            ? mapObjectRecord(item as Record<string, unknown>, field.objectInfo!)
            : item,
        );
      } else if (typeof value === 'object') {
        result[key] = mapObjectRecord(value as Record<string, unknown>, field.objectInfo);
      } else {
        result[key] = value;
      }
      continue;
    }

    // Tuple field in objects
    if (field.type === 'tuple' && field.tupleInfo) {
      if (field.isArray && Array.isArray(value)) {
        result[key] = value.map((item) => (Array.isArray(item) ? mapTupleRecord(item, field.tupleInfo!) : item));
      } else if (Array.isArray(value)) {
        result[key] = mapTupleRecord(value, field.tupleInfo);
      } else {
        result[key] = value;
      }
      continue;
    }

    // Array fields
    if (field.isArray && Array.isArray(value)) {
      result[key] = value.map((element) => mapFieldValue(element, field.type));
      continue;
    }

    // Standard fields
    result[key] = mapFieldValue(value, field.type);
  }

  return result;
}

/**
 * Map a tuple result array from SurrealDB using tupleInfo element definitions.
 * Handles object elements, nested tuple elements, record elements (RecordId → CerialId), and primitives.
 */
function mapTupleRecord(arr: unknown[], tupleInfo: TupleFieldMetadata): unknown[] {
  const result = [...arr];

  for (const element of tupleInfo.elements) {
    const value = result[element.index];
    if (value === null || value === undefined) continue;

    if (element.type === 'object' && element.objectInfo) {
      if (typeof value === 'object' && !Array.isArray(value)) {
        result[element.index] = mapObjectRecord(value as Record<string, unknown>, element.objectInfo);
      }
    } else if (element.type === 'tuple' && element.tupleInfo) {
      if (Array.isArray(value)) {
        result[element.index] = mapTupleRecord(value, element.tupleInfo);
      }
    } else {
      result[element.index] = mapFieldValue(value, element.type);
    }
  }

  return result;
}

/** Map a single record from SurrealDB result */
export function mapRecord(
  record: Record<string, unknown>,
  model: ModelMetadata,
  select?: SelectClause,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  // First, map fields that are present in the record
  for (const [key, value] of Object.entries(normalizeDecodedPrototypes(record) as Record<string, unknown>)) {
    if (key === 'id') {
      // Handle both RecordId objects and string IDs - convert to CerialId
      if (isRecordId(value)) {
        result.id = transformRecordIdToCerialId(value);
      } else if (typeof value === 'string') {
        // Parse string to CerialId
        result.id = transformIdString(value);
      } else {
        result.id = value;
      }
      continue;
    }

    const field = model.fields.find((f) => f.name === key);
    if (field) {
      // Handle object fields - recursively map
      if (field.type === 'object' && field.objectInfo) {
        if (value === null || value === undefined) {
          // Preserve null/undefined distinction
          result[key] = value;
        } else if (field.isArray && Array.isArray(value)) {
          result[key] = value.map((item) =>
            typeof item === 'object' && item !== null
              ? mapObjectRecord(item as Record<string, unknown>, field.objectInfo!)
              : item,
          );
        } else if (typeof value === 'object') {
          result[key] = mapObjectRecord(value as Record<string, unknown>, field.objectInfo);
        } else {
          result[key] = value;
        }
      } else if (field.type === 'tuple' && field.tupleInfo) {
        // Handle tuple fields - map each element by type
        if (value === null || value === undefined) {
          // Preserve null/undefined distinction
          result[key] = value;
        } else if (field.isArray && Array.isArray(value)) {
          result[key] = value.map((item) => (Array.isArray(item) ? mapTupleRecord(item, field.tupleInfo!) : item));
        } else if (Array.isArray(value)) {
          result[key] = mapTupleRecord(value, field.tupleInfo);
        } else {
          result[key] = value;
        }
      } else if (field.type === 'relation') {
        // Handle included relation fields
        // For non-array relations, normalize missing/null results:
        // - SurrealDB dot-notation (forward) may return [null] for null record links
        // - SurrealDB subquery (reverse) may return undefined for no match
        // Both should map to null for singular relations
        if (field.isArray) {
          result[key] = processNestedValue(value);
        } else {
          let mapped = processNestedValue(value);
          if (Array.isArray(mapped)) {
            mapped = mapped[0] ?? null;
          }
          result[key] = mapped ?? null;
        }
      } else if (field.isArray) {
        // Convert Set objects to arrays (SurrealDB returns native Set for set<T> fields)
        const arrayValue = value instanceof Set ? [...value] : value;
        if (Array.isArray(arrayValue)) {
          result[key] = arrayValue.map((element) => mapFieldValue(element, field.type));
        } else {
          result[key] = mapFieldValue(value, field.type);
        }
      } else {
        result[key] = mapFieldValue(value, field.type);
      }
    } else {
      // Field not in schema - might be an included relation
      // Process nested objects to transform ids to CerialId
      setOwnKey(result, key, processNestedValue(value));
    }
  }

  // Then, ensure optional Record fields not in the result are set correctly:
  // @nullable fields → null (absent = stored null for queryability)
  // Non-@nullable fields → leave absent (undefined — field doesn't exist in result object)
  // A select narrows the row to the requested keys, so only those may be backfilled
  const narrowed = select && Object.values(select).some(Boolean);
  for (const field of model.fields) {
    if (narrowed && !select[field.name]) continue;
    if (field.type === 'record' && !field.isRequired && !(field.name in result)) {
      if (field.isNullable) {
        result[field.name] = null;
      }
      // Non-@nullable: field stays absent (undefined when accessed)
    }
  }

  return result;
}

/** Map query result to typed response */
export function mapResult<T>(result: unknown, model: ModelMetadata, select?: SelectClause): T[] {
  if (!result) return [];

  // SurrealDB returns arrays
  if (!Array.isArray(result)) {
    return [mapRecord(result as Record<string, unknown>, model, select)] as T[];
  }

  return result
    .map((record) => {
      if (!record || typeof record !== 'object') return null;
      return mapRecord(record as Record<string, unknown>, model, select);
    })
    .filter(Boolean) as T[];
}

/** Map single record result */
export function mapSingleResult<T>(result: unknown, model: ModelMetadata, select?: SelectClause): T | null {
  const mapped = mapResult<T>(result, model, select);
  return mapped[0] ?? null;
}

/**
 * Map the rows of a raw statement bound to a model. Object rows take the normal path; anything else
 * (`SELECT VALUE name`, `RETURN 1`) passes through, where `mapResult` would drop it.
 */
export function mapRawResult<T>(rows: unknown[], model: ModelMetadata): T[] {
  return rows.map((decoded) => {
    const row = normalizeDecodedPrototypes(decoded);
    // Plain objects only: a RecordId, Date or Decimal from `SELECT VALUE` is a value, not a row
    if (!row || Object.getPrototypeOf(row) !== Object.prototype) return row;

    // Selecting the row's own keys keeps the mapper from adding fields the statement never returned
    const record = row as Record<string, unknown>;
    const keys = Object.keys(record);
    if (!keys.length) return row;
    const select: SelectClause = Object.fromEntries(keys.map((key) => [key, true]));

    return mapRecord(record, model, select);
  }) as T[];
}
