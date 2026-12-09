import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FokerError } from '@foker/core';
import { type CandidateManifest, type ManifestEntry, validate } from '@foker/schemas';
import { canonicalDigest, canonicalJson, compareBytes } from './canonical.js';
import { linesDigest } from './snapshot.js';

/**
 * Manifest Engine (FTIE-1): verificación, comparación y almacén direccionado por contenido.
 *
 * Un manifiesto guardado en `.foker/` es evidencia manipulable por quien pueda escribir ahí (A8): su
 * digest solo detecta una alteración si se compara contra un digest conservado en otro lugar (una
 * aprobación firmada, un trailer de commit o el recibo de la persona).
 */
export interface ManifestCheck {
  ok: boolean;
  digest: string;
  problems: string[];
}

/** Comprueba esquema, orden, unicidad, contadores y digests internos. No recaptura el worktree. */
export function verifyManifest(manifest: unknown): ManifestCheck {
  const result = validate<CandidateManifest>('candidate-manifest', manifest);
  if (!result.ok)
    return { ok: false, digest: '', problems: result.issues.map((i) => `${i.path || '/'}: ${i.message}`) };
  const m = result.value;
  const problems: string[] = [];
  for (let i = 1; i < m.entries.length; i++)
    if (compareBytes((m.entries[i - 1] as ManifestEntry).path, (m.entries[i] as ManifestEntry).path) >= 0)
      problems.push(`entradas fuera de orden o duplicadas en ${(m.entries[i] as ManifestEntry).path}`);
  if (m.header.entries_count !== m.entries.length) problems.push('entries_count no coincide');
  if (m.header.deleted_count !== m.entries.filter((e) => e.status === 'deleted').length)
    problems.push('deleted_count no coincide');
  if (m.header.bytes_total !== m.entries.reduce((n, e) => n + e.size, 0)) problems.push('bytes_total no coincide');
  if (linesDigest(m.entries) !== m.header.entries_digest) problems.push('entries_digest no coincide');
  if (linesDigest(m.issues) !== m.header.issues_digest) problems.push('issues_digest no coincide');
  for (const e of m.entries) {
    const consistent =
      e.status === 'deleted'
        ? e.sha256 === null && e.git_oid === null && (e.base !== null || e.redacted === true)
        : e.redacted
          ? e.sha256 === null && e.git_oid === null && e.base === null
          : e.type === 'gitlink'
            ? e.sha256 === null && e.git_oid !== null
            : e.sha256 !== null && e.git_oid !== null;
    if (!consistent) problems.push(`entrada incoherente: ${e.path}`);
  }
  return { ok: problems.length === 0, digest: canonicalDigest(m.header), problems };
}

export interface ManifestDiff {
  equal: boolean;
  header: string[];
  added: string[];
  removed: string[];
  changed: { path: string; fields: string[] }[];
}

/** Diferencias entre dos manifiestos: campos de cabecera y entradas por ruta. */
const field = (o: object, k: string) => canonicalJson((o as Record<string, unknown>)[k] ?? null);

export function compareManifests(a: CandidateManifest, b: CandidateManifest): ManifestDiff {
  const ignore = new Set(['entries_digest', 'issues_digest']);
  const header = Object.keys({ ...a.header, ...b.header })
    .filter((k) => !ignore.has(k))
    .filter((k) => field(a.header, k) !== field(b.header, k))
    .sort();
  const left = new Map(a.entries.map((e) => [e.path, e]));
  const right = new Map(b.entries.map((e) => [e.path, e]));
  const added = [...right.keys()].filter((p) => !left.has(p)).sort(compareBytes);
  const removed = [...left.keys()].filter((p) => !right.has(p)).sort(compareBytes);
  const changed: ManifestDiff['changed'] = [];
  for (const [path, x] of left) {
    const y = right.get(path);
    if (!y) continue;
    const fields = Object.keys({ ...x, ...y })
      .filter((k) => field(x, k) !== field(y, k))
      .sort();
    if (fields.length) changed.push({ path, fields });
  }
  changed.sort((p, q) => compareBytes(p.path, q.path));
  if (canonicalJson(a.issues) !== canonicalJson(b.issues)) header.push('issues');
  return {
    equal: !header.length && !added.length && !removed.length && !changed.length,
    header,
    added,
    removed,
    changed,
  };
}

function objectPath(root: string, digest: string) {
  const hex = /^sha256:([0-9a-f]{64})$/.exec(digest)?.[1];
  if (!hex) throw new FokerError('FKR-INP-001', `Digest inválido: ${digest}`);
  return join(root, '.foker', 'objects', 'sha256', hex.slice(0, 2), `${hex.slice(2)}.manifest.json`);
}

/** Guarda el manifiesto bajo su digest (`wx`); si ya existe, exige que sea idéntico. */
export async function storeManifest(
  root: string,
  manifest: CandidateManifest,
): Promise<{ digest: string; path: string }> {
  const check = verifyManifest(manifest);
  if (!check.ok) throw new FokerError('FKR-INP-001', `Manifiesto inválido: ${check.problems.join('; ')}`);
  const path = objectPath(root, check.digest);
  const text = `${canonicalJson(manifest)}\n`;
  await mkdir(join(path, '..'), { recursive: true });
  try {
    await writeFile(path, text, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    if ((await readFile(path, 'utf8')) !== text)
      throw new FokerError('FKR-INP-001', `Objeto existente distinto para ${check.digest}`);
  }
  return { digest: check.digest, path };
}

/** Lee un manifiesto por digest y comprueba que su contenido corresponde a ese digest. */
export async function loadManifest(root: string, digest: string): Promise<CandidateManifest> {
  const manifest = JSON.parse(await readFile(objectPath(root, digest), 'utf8')) as CandidateManifest;
  const check = verifyManifest(manifest);
  if (!check.ok || check.digest !== digest)
    throw new FokerError('FKR-INP-001', `Manifiesto alterado o inválido: ${digest} ${check.problems.join('; ')}`);
  return manifest;
}
