/**
 * Coerces loosely typed payload values (backend/mock JSON, `unknown` fields)
 * into strings.
 *
 * Primitives keep their natural string form; objects and arrays are serialised
 * so callers never display the useless `[object Object]`. Nullish values fall
 * back to `fallback` (default `''`).
 */
export function toText(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (typeof value !== 'object') return fallback;
  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
}
