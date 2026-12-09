import { createHash } from 'node:crypto';
import { FokerError } from '@foker/core';

/**
 * JSON canónico para identidades de seguridad (FTIE, ADR-044).
 *
 * - Tipos admitidos: objetos, arrays, strings Unicode bien formados, enteros seguros, booleanos y null.
 *   Se rechazan floats, `undefined`, enteros fuera de rango y surrogates sueltos: así no hay
 *   ambigüedad de representación numérica ni de codificación.
 * - Claves ordenadas por bytes UTF-8 (equivale a ordenar por punto de código) y sin espacios.
 * - Con esa restricción coincide con `foker-map/src/canonical.rs` y con RFC 8785 (JCS) para claves ASCII.
 */
export type CanonicalValue = null | boolean | number | string | CanonicalValue[] | { [key: string]: CanonicalValue };

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

export function compareBytes(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isSafeInteger(value)) throw new FokerError('FKR-INP-001', `Número no canónico: ${value}`);
      return String(value);
    case 'string':
      if (LONE_SURROGATE.test(value)) throw new FokerError('FKR-INP-001', 'String con surrogates sueltos');
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
      const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
      entries.sort(([a], [b]) => compareBytes(a, b));
      return `{${entries.map(([k, v]) => `${canonicalJson(k)}:${canonicalJson(v)}`).join(',')}}`;
    }
    default:
      throw new FokerError('FKR-INP-001', `Tipo no canónico: ${typeof value}`);
  }
}

/** `sha256:<hex>` de unos bytes. */
export function sha256(bytes: string | Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** `sha256:<hex>` del JSON canónico de un valor. */
export function canonicalDigest(value: unknown): string {
  return sha256(canonicalJson(value));
}
