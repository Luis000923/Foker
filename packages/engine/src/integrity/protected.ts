import { matchGlobs } from '@foker/core';
import type { CandidateManifest, ProtectedClassification } from '@foker/schemas';
import { compareBytes } from './canonical.js';
import { repoInfo, treeEntries } from './snapshot.js';

/**
 * Primitivas de R8 (FTIE-1). Separan cuatro conceptos que hoy el baseline de la tarea mezcla:
 *
 * - **Baseline operativo**: HEAD y archivos sucios en `begin`; mide el delta de la tarea.
 * - **Baseline confiable**: un commit que la persona designa (rama protegida, commit autorizado o, en
 *   FTIE-4, un commit con atestación verificada). Por defecto no hay ninguno: nada se presume autorizado.
 * - **Pendiente de autorización**: contenido protegido distinto del confiable, se haya modificado antes
 *   de `begin` (`pending_before_begin`) o durante la tarea (`pending_task`).
 * - **Previamente autorizado**: contenido cuyo SHA-256 figura en una autorización aportada por el
 *   llamante (en FTIE-3, una aprobación firmada).
 *
 * Solo clasifica: R8 no queda corregido hasta que policy use esta clasificación (FTIE-2/FTIE-4).
 */
export interface ProtectedOptions {
  /** Globs protegidos y de aprobación obligatoria (policy efectiva). */
  globs: string[];
  /** Commit confiable; `null` = ninguno (todo contenido protegido presente queda pendiente). */
  trusted: string | null;
  /** Rutas sucias al empezar la tarea (`baseline.dirty_files`). */
  dirtyAtBegin?: string[];
  /** Autorizaciones previas por ruta: SHA-256 autorizado o `'deleted'`. */
  authorized?: Record<string, string>;
}

export async function classifyProtected(
  root: string,
  manifest: CandidateManifest,
  options: ProtectedOptions,
): Promise<ProtectedClassification[]> {
  const info = await repoInfo(root);
  const trusted = options.trusted
    ? await treeEntries(info.toplevel, options.trusted)
    : new Map<string, { mode: string; oid: string }>();
  const dirty = new Set(options.dirtyAtBegin ?? []);
  const current = new Map(manifest.entries.filter((e) => e.status !== 'deleted').map((e) => [e.path, e]));
  const paths = new Set(
    [...current.keys(), ...trusted.keys()].filter((p) => options.globs.length > 0 && matchGlobs(p, options.globs)),
  );
  const result: ProtectedClassification[] = [];
  for (const path of [...paths].sort(compareBytes)) {
    const entry = current.get(path);
    const t = trusted.get(path);
    const trusted_oid = t?.oid ?? null;
    const pending = dirty.has(path) ? 'pending_before_begin' : 'pending_task';
    if (!entry) {
      // Ausente en el candidato y presente en el confiable: borrado pendiente salvo autorización.
      result.push({
        path,
        class: options.authorized?.[path] === 'deleted' ? 'authorized' : 'deleted_pending',
        sha256: null,
        trusted_oid,
      });
      continue;
    }
    let cls: ProtectedClassification['class'];
    // Una entrada redactada no tiene oid en el manifiesto: nunca se presume confiable.
    if (t && entry.git_oid !== null && entry.git_oid === t.oid && entry.mode === t.mode) cls = 'trusted';
    else if (entry.sha256 !== null && options.authorized?.[path] === entry.sha256) cls = 'authorized';
    else cls = pending;
    result.push({ path, class: cls, sha256: entry.sha256, trusted_oid });
  }
  return result;
}
