/**
 * FTIE-4 · Baseline Integrity Gate.
 *
 * El delta de una tarea (`diffSinceBaseline`) compara con el estado del working tree en `begin`. Lo que ya
 * estaba modificado antes de `begin` (cambios preexistentes) no aparece en él, pero sí en el commit: así
 * fue como el primer cierre de FTIE-3 evaluó un delta vacío con 45 cambios reales.
 *
 * Estrategia elegida: validación completa del candidato contra la referencia confiable (el commit de
 * `begin`). Cada ruta sucia en `begin` cuyo contenido actual (modo y oid Git) difiere del commit de
 * `begin` se adopta de forma explícita: entra en el delta de seguridad que ven scope, policy y
 * secret-scan, y queda registrada en la evidencia sellada. Abrir la tarea tarde no excluye nada.
 */
import { lstat, readFile, readlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { TaskChange } from '@foker/schemas';
import { gitOptional } from './git-io.js';
import { blobOid, treeEntries } from './snapshot.js';

export interface PreexistingChange extends TaskChange {
  /** Modo Git en la referencia confiable y en el candidato (`null`: no existe). */
  base_mode: string | null;
  mode: string | null;
}

async function currentEntry(root: string, path: string, format: 'sha1' | 'sha256') {
  const full = join(root, path);
  const stat = await lstat(full).catch(() => null);
  if (!stat) return null;
  if (stat.isSymbolicLink()) return { mode: '120000', oid: blobOid(Buffer.from(await readlink(full)), format) };
  if (!stat.isFile()) return { mode: 'other', oid: '' };
  return { mode: stat.mode & 0o111 ? '100755' : '100644', oid: blobOid(await readFile(full), format) };
}

/**
 * Cambios preexistentes que siguen formando parte del candidato.
 * @param gitRoot repositorio donde se lee la referencia confiable (el working tree real).
 * @param contentRoot raíz cuyo contenido se evalúa (el working tree o el snapshot aislado).
 * @param seen rutas que el delta de la tarea ya contiene.
 */
export async function preexistingChanges(
  gitRoot: string,
  contentRoot: string,
  trustedBase: string | null,
  dirtyAtBegin: readonly string[],
  seen: ReadonlySet<string>,
): Promise<PreexistingChange[]> {
  const pending = dirtyAtBegin.filter((p) => !seen.has(p));
  if (!pending.length) return [];
  const format = ((await gitOptional(gitRoot, ['rev-parse', '--show-object-format']))?.trim() ?? 'sha1') as
    | 'sha1'
    | 'sha256';
  const base = trustedBase ? await treeEntries(gitRoot, trustedBase) : new Map<string, { mode: string; oid: string }>();
  const out: PreexistingChange[] = [];
  for (const path of [...new Set(pending)].sort()) {
    const before = base.get(path) ?? null;
    const now = await currentEntry(contentRoot, path, format);
    if (!before && !now) continue;
    if (before && now && before.mode === now.mode && before.oid === now.oid) continue;
    out.push({
      path,
      change: !before ? 'added' : !now ? 'deleted' : 'modified',
      base_mode: before?.mode ?? null,
      mode: now?.mode ?? null,
    });
  }
  return out;
}
