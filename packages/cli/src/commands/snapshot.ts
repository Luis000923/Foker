import { captureCandidate, compareManifests, loadConfig, loadManifest, storeManifest } from '@foker/engine';
import { type Command, flag } from '../types.js';

/**
 * `foker snapshot` (FTIE-1): identidad del contenido candidato. Solo lectura del worktree y del índice;
 * con `--store` guarda el manifiesto en `.foker/objects/` y con `--against` lo compara con uno guardado.
 * No autoriza nada ni modifica tareas.
 */
export const snapshotCommand: Command = {
  name: 'snapshot',
  description: 'Captura el árbol candidato y su manifiesto SHA-256 (FTIE-1)',
  maxArgs: 0,
  flags: [
    flag('baseline', 'string', 'Commit del baseline operativo (por defecto HEAD)'),
    flag('store', 'boolean', 'Guarda el manifiesto en .foker/objects/'),
    flag('against', 'string', 'Compara con un manifiesto guardado (sha256:…); sale con 1 si difiere'),
  ],
  async run(ctx) {
    const loaded = await loadConfig(ctx.cwd, ctx.flags['config'] ? { configPath: String(ctx.flags['config']) } : {});
    const snapshot = await captureCandidate(ctx.cwd, {
      ...(ctx.flags['baseline'] ? { baseline: String(ctx.flags['baseline']) } : {}),
      secretGlobs: loaded.policy.secret_globs,
      envAllowlist: loaded.policy.env_allowlist,
    });
    const { header, entries, issues } = snapshot.manifest;
    const stored = ctx.flags['store'] ? await storeManifest(ctx.cwd, snapshot.manifest) : null;
    const diff = ctx.flags['against']
      ? compareManifests(await loadManifest(ctx.cwd, String(ctx.flags['against'])), snapshot.manifest)
      : null;
    const counts = { added: 0, modified: 0, deleted: 0, unchanged: 0 };
    for (const e of entries) counts[e.status]++;
    const issueCodes: Record<string, number> = {};
    for (const i of issues) issueCodes[i.code] = (issueCodes[i.code] ?? 0) + 1;
    const data = {
      candidate_tree: header.candidate_tree,
      manifest_digest: snapshot.manifest_digest,
      inputs_digest: snapshot.inputs.digest,
      head: header.head,
      baseline: header.baseline,
      counts,
      issues: issueCodes,
      ...(stored ? { stored: stored.path } : {}),
      ...(diff ? { diff } : {}),
      ms: snapshot.stats.ms.total,
    };
    const human =
      `snapshot: árbol ${header.candidate_tree} · manifiesto ${snapshot.manifest_digest}\n` +
      `entradas ${header.entries_count} (+${counts.added} ~${counts.modified} -${counts.deleted})` +
      (issues.length
        ? ` · avisos ${Object.entries(issueCodes)
            .map(([k, v]) => `${k}=${v}`)
            .join(' ')}`
        : '') +
      '\n' +
      (diff
        ? diff.equal
          ? 'igual al manifiesto guardado\n'
          : `difiere: cabecera [${diff.header.join(', ')}] +${diff.added.length} -${diff.removed.length} ~${diff.changed.length}\n`
        : '');
    return { data, warnings: [], exitCode: diff && !diff.equal ? 1 : 0, human };
  },
};
