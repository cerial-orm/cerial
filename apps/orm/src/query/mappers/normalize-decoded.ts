/**
 * The SDK decoder assigns a stored key with `obj[key] = value`, so a stored `__proto__` becomes the
 * decoded object's prototype instead of a key. The caller would then read inherited properties no own
 * key carries. This rebuilds such an object as a plain one and keeps the stored value as an own data
 * property named `__proto__`.
 */

/** A class instance (Date, RecordId, Decimal, a Cerial wrapper) has its class prototype, which owns a function `constructor`; a decoded value never does. */
function isClassPrototype(proto: object): boolean {
  return Object.hasOwn(proto, 'constructor') && typeof (proto as { constructor: unknown }).constructor === 'function';
}

function defineOwn(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * Walk a decoded value through arrays and plain objects. An object whose prototype is neither
 * `Object.prototype` nor null nor a class prototype is rebuilt; anything else is returned as it came
 * (the same reference when nothing below it changed).
 */
export function normalizeDecodedPrototypes(value: unknown): unknown {
  if (Array.isArray(value)) {
    let copy: unknown[] | undefined;
    for (let i = 0; i < value.length; i++) {
      const next = normalizeDecodedPrototypes(value[i]);
      if (next === value[i]) continue;
      copy ??= value.slice();
      copy[i] = next;
    }

    return copy ?? value;
  }
  if (!value || typeof value !== 'object') return value;

  const proto = Object.getPrototypeOf(value) as object | null;
  if (proto === null) return value;
  const hostile = proto !== Object.prototype;
  if (hostile && isClassPrototype(proto)) return value;

  const entries = Object.entries(value);
  const next = entries.map(([, item]) => normalizeDecodedPrototypes(item));
  if (!hostile && next.every((item, i) => item === entries[i]![1])) return value;

  const rebuilt: Record<string, unknown> = {};
  entries.forEach(([key], i) => defineOwn(rebuilt, key, next[i]));
  if (hostile) defineOwn(rebuilt, '__proto__', normalizeDecodedPrototypes(proto));

  return rebuilt;
}

/** Set a key as an own data property: `target.__proto__ = x` would change the prototype instead. */
export function setOwnKey(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') defineOwn(target, key, value);
  else target[key] = value;
}
