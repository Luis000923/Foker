/**
 * FTIE-4 · Commit Integrity Engine (R5) y Commit Attestation.
 *
 * Crea el commit del árbol aprobado sin pasar por el índice real:
 *   1. precondiciones Git: rama simbólica (no detached ni unborn), sin merge/rebase/cherry-pick/revert/bisect
 *      en curso, índice igual al padre esperado o al árbol aprobado (sin staging parcial), hooks declarados;
 *   2. `git commit-tree T -p P` con trailers Foker-Task/Foker-Attempt/Foker-Evidence (respeta
 *      commit.gpgSign del usuario: si firma, firma con su configuración);
 *   3. attestation canónica `foker.commit-attestation/1` en `refs/notes/foker-attest` y en `.foker/runs`;
 *   4. `git update-ref R C P` (compare-and-swap: falla si la rama se movió);
 *   5. el índice pasa a C solo si estaba igual a P o a T (nunca se pisa staging ajeno).
 * Nunca hace push, nunca reescribe historial, nunca crea merges. Las operaciones no soportadas se rechazan.
 * Hooks: `commit-tree` y `update-ref` no ejecutan pre-commit/commit-msg/post-commit; si existen, el commit
 * se rechaza salvo reconocimiento explícito (`hooks: 'acknowledge'`), que queda en la attestation.
 */

import { spawnSync } from 'node:child_process';
import { access, constants, mkdir, readFile, stat } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { FokerError } from '@foker/core';
import type { TaskEvent, TaskRecord } from '@foker/schemas';
import { AuthorizationError } from '../authz/model.js';
import { faultPoint } from '../tasks/storage.js';
import type { CandidateIntegrity } from './approval.js';
import { canonicalDigest, canonicalJson } from './canonical.js';
import { writeDurable } from './evidence.js';
import { gitOptional, gitRaw, gitText } from './git-io.js';
import { NOTES_REF, type NotePublication, publishedNote, publishNote } from './notes.js';
import { repoIdFor, repoInfo } from './snapshot.js';

export const ATTESTATION_SCHEMA = 'foker.commit-attestation/1';
export { NOTES_REF } from './notes.js';
/** Hooks que `git commit` ejecutaría y que este motor no ejecuta. */
export const COMMIT_HOOKS = [
  'pre-commit',
  'prepare-commit-msg',
  'commit-msg',
  'post-commit',
  'reference-transaction',
] as const;

export interface CommitAttestation {
  schema: typeof ATTESTATION_SCHEMA;
  commit: string;
  tree: string;
  parent: string;
  ref: string;
  object_format: 'sha1' | 'sha256';
  repo_id: string;
  task_id: string;
  attempt: number;
  evidence_ref: string;
  evidence_digest: string;
  manifest_digest: string;
  mode: string;
  policy_digest: string | null;
  config_digest: string | null;
  commands_hash: string | null;
  verifier: { name: string; version: string; build_digest: string | null };
  level: 'none' | 'L0' | 'L1' | 'L2' | 'L3';
  authorization: {
    actor: string;
    at: string;
    challenge_digest: string | null;
    signature_digest: string | null;
    identity: string | null;
    fingerprint: string | null;
    ref: string | null;
  } | null;
  hooks: { present: string[]; executed: false; acknowledged: boolean };
  signed: boolean;
  attestation_digest: string;
}

export interface CommitOptions {
  message: string;
  /** Reconoce que los hooks de commit presentes no se ejecutan (queda registrado). */
  hooks?: 'reject' | 'acknowledge';
}

export interface CommitResult {
  commit: string;
  ref: string;
  parent: string;
  tree: string;
  attestation: CommitAttestation;
  attestation_ref: string;
  recovered: boolean;
  /** FTIE-6.1: métricas de la publicación CAS de la nota (ausente si no se publicó en esta llamada). */
  publication?: NotePublication;
}

const reject = (reason: string, message: string, paths?: string[]) => new AuthorizationError(reason, message, paths);

/** Hooks presentes y ejecutables según la configuración real del usuario (sin la neutralización de git-io). */
const ATTESTATION_KEYS: (keyof CommitAttestation)[] = [
  'schema',
  'commit',
  'tree',
  'parent',
  'ref',
  'object_format',
  'repo_id',
  'task_id',
  'attempt',
  'evidence_ref',
  'evidence_digest',
  'manifest_digest',
  'mode',
  'policy_digest',
  'config_digest',
  'commands_hash',
  'verifier',
  'level',
  'authorization',
  'hooks',
  'signed',
  'attestation_digest',
];

/** Forma exacta de una attestation: esquema y exactamente sus claves (la misma regla que `verifyCommit`). */
export function attestationShapeOk(a: CommitAttestation): boolean {
  return (
    a.schema === ATTESTATION_SCHEMA &&
    Object.keys(a).length === ATTESTATION_KEYS.length &&
    ATTESTATION_KEYS.every((k) => k in a)
  );
}

export async function presentHooks(root: string): Promise<string[]> {
  const run = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) return [];
  const raw = run.stdout.trim();
  const dir = isAbsolute(raw) ? raw : join(root, raw);
  const out: string[] = [];
  for (const name of COMMIT_HOOKS) {
    const file = join(dir, name);
    const ok = await access(file, constants.X_OK).then(
      () => stat(file).then((s) => s.isFile()),
      () => false,
    );
    if (ok) out.push(name);
  }
  return out;
}

/** Operaciones Git en curso que un commit de una sola rama no puede integrar. */
async function operationInProgress(gitDir: string): Promise<string | null> {
  for (const name of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'BISECT_LOG']) {
    if (
      await stat(join(gitDir, name)).then(
        () => true,
        () => false,
      )
    )
      return name;
  }
  return null;
}

/** Mensaje con trailers Foker (sustituye trailers Foker previos del usuario: los fija el motor). */
export function commitMessage(message: string, task: Pick<TaskRecord, 'task_id' | 'attempt'>, evidence: string) {
  const body = message
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !/^Foker-(Task|Attempt|Evidence):/i.test(line))
    .join('\n')
    .trim();
  if (!body) throw new FokerError('FKR-INP-001', 'El mensaje del commit no puede estar vacío');
  return `${body}\n\nFoker-Task: ${task.task_id}\nFoker-Attempt: ${task.attempt}\nFoker-Evidence: ${evidence}\n`;
}

export async function readAttestation(root: string, commit: string): Promise<unknown | null> {
  const text = await gitOptional(root, ['notes', `--ref=${NOTES_REF}`, 'show', commit]);
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { invalid: text };
  }
}

function approvalOf(
  events: TaskEvent[],
  task: TaskRecord,
): (NonNullable<CommitAttestation['authorization']> & { level: string }) | null {
  const event = [...events].reverse().find((e) => e.from === 'AWAITING_APPROVAL' && e.to === 'APPROVED');
  if (task.state !== 'APPROVED' || !event) return null;
  return {
    level: event.assurance ?? 'L0',
    actor: event.actor,
    at: event.ts,
    challenge_digest: event.authorization?.challenge_digest ?? null,
    signature_digest: event.authorization?.signature_digest ?? null,
    identity: event.authorization?.identity ?? null,
    fingerprint: event.authorization?.fingerprint ?? null,
    ref: event.authorization?.ref ?? null,
  };
}

/**
 * Crea (o recupera tras una interrupción) el commit verificado de una tarea en VALIDATED o APPROVED. El
 * llamador ya comprobó la integridad del candidato (`checkCandidateIntegrity`) bajo el lock de la tarea.
 */
export async function createVerifiedCommit(
  root: string,
  task: TaskRecord,
  events: TaskEvent[],
  integrity: CandidateIntegrity,
  options: CommitOptions,
): Promise<CommitResult> {
  const info = await repoInfo(root);
  const parent = integrity.head;
  if (!parent) throw reject('git_unsupported', 'Rama sin commits (unborn): crea el primer commit fuera de Foker');
  const ref = await gitOptional(root, ['symbolic-ref', '-q', 'HEAD']);
  if (!ref?.startsWith('refs/heads/'))
    throw reject('git_unsupported', 'HEAD desacoplado: el commit verificado exige una rama');
  const tree = integrity.tree;
  if ((await gitOptional(root, ['cat-file', '-t', tree])) !== 'tree')
    throw reject('manifest_invalid', `El árbol aprobado ${tree} no está en la base de objetos`);
  const current = await gitOptional(root, ['rev-parse', '--verify', '-q', ref]);
  const sealed = integrity.sealed;
  const auth = approvalOf(events, task);
  // Recuperación: un commit anterior de esta misma tarea e intento ya publicado en la rama.
  if (current && current !== parent) {
    const found = await findRecoverable(root, task, { tree, parent, evidence_digest: integrity.evidence_digest });
    if (found) return found;
    throw reject('head_changed', `${ref} ya no apunta al padre validado (${parent.slice(0, 12)})`);
  }
  if (current !== parent) throw reject('head_changed', `${ref} no apunta al padre validado`);
  // Un submódulo sucio se validó con su contenido de trabajo, pero el commit solo fijaría su puntero.
  const issues = sealed.candidate?.issues ?? [];
  if (issues.includes('submodule_dirty'))
    throw reject('git_unsupported', 'Submódulo con cambios sin commitear: commitea dentro del submódulo y revalida');
  const busy = await operationInProgress(info.gitDir);
  if (busy) throw reject('git_unsupported', `Operación Git en curso (${busy}): termínala o abórtala antes`);
  // Staging: el índice real solo puede estar vacío respecto del padre o contener exactamente el árbol aprobado.
  const indexEqual = async (rev: string) =>
    (await gitRaw(root, ['diff-index', '--cached', '--quiet', rev, '--'], { allow: [1] })).code === 0;
  const indexAtParent = await indexEqual(parent);
  if (!indexAtParent && !(await indexEqual(tree)))
    throw reject('partial_staging', 'El índice contiene cambios preparados distintos del árbol aprobado');
  const hooks = await presentHooks(root);
  if (hooks.length && options.hooks !== 'acknowledge')
    throw reject(
      'hooks_present',
      `Hooks de commit presentes (${hooks.join(', ')}): Foker no los ejecuta. Ejecútalos tú o reconoce con --ack-hooks`,
    );
  const message = commitMessage(options.message, task, integrity.evidence_digest);
  const commit = (
    await gitRaw(root, ['commit-tree', tree, '-p', parent], { input: message, timeoutMs: 120_000 })
  ).stdout
    .toString('utf8')
    .trim();
  const raw = await gitText(root, ['cat-file', 'commit', commit]);
  const body: Omit<CommitAttestation, 'attestation_digest'> = {
    schema: ATTESTATION_SCHEMA,
    commit,
    tree,
    parent,
    ref,
    object_format: info.objectFormat,
    repo_id: await repoIdFor(info, parent),
    task_id: task.task_id,
    attempt: task.attempt,
    ...ledgerBinding(integrity.evidence_ref, sealed, auth),
    hooks: { present: hooks, executed: false, acknowledged: hooks.length > 0 },
    signed: /^gpgsig(-sha256)? /m.test(raw.split('\n\n')[0] ?? ''),
  };
  const attestation: CommitAttestation = { ...body, attestation_digest: canonicalDigest(body) };
  faultPoint('commit.after-commit-tree');
  // La nota se publica antes que la rama: si la rama se mueve, la attestation ya existe. FTIE-6.1: con CAS
  // sobre refs/notes/foker-attest (FPC-002); un conflicto rechaza el commit antes de mover la rama.
  // La copia local se escribe después (orden de FTIE-4): una muerte entre ambas no deja una copia sin nota
  // que bloquee el reintento con otro commit.
  const text = `${canonicalJson(attestation)}\n`;
  const publication = await publishOrRecordConflict(root, task, commit, text);
  faultPoint('commit.after-note');
  const file = await storeAttestation(root, task, attestation);
  const cas = await gitRaw(root, ['update-ref', '-m', `foker: commit ${task.task_id}`, ref, commit, parent], {
    allow: [1, 128],
  });
  if (cas.code !== 0) throw reject('head_changed', `${ref} cambió durante el commit (compare-and-swap fallido)`);
  faultPoint('commit.after-update-ref');
  // El índice solo se actualiza si no contenía staging ajeno (igual al padre o al árbol aprobado).
  await gitRaw(root, ['read-tree', commit]);
  await gitRaw(root, ['update-index', '-q', '--refresh'], { allow: [1] });
  // FTIE-6.1 · Antes de COMPLETED: la nota publicada debe ser exactamente la attestation de este commit.
  await confirmAttestation(root, task, commit, text);
  return { commit, ref, parent, tree, attestation, attestation_ref: file, recovered: false, publication };
}

/**
 * Campos de la attestation que se derivan del ledger (evidencia sellada y aprobación). Una sola derivación
 * para crear la attestation y para validar una copia local en la recuperación.
 */
function ledgerBinding(
  evidenceRef: string,
  sealed: CandidateIntegrity['sealed'],
  auth: ReturnType<typeof approvalOf>,
): Pick<
  CommitAttestation,
  | 'evidence_ref'
  | 'evidence_digest'
  | 'manifest_digest'
  | 'mode'
  | 'policy_digest'
  | 'config_digest'
  | 'commands_hash'
  | 'verifier'
  | 'level'
  | 'authorization'
> {
  return {
    evidence_ref: evidenceRef,
    evidence_digest: sealed.evidence_digest,
    manifest_digest: sealed.candidate?.manifest_digest ?? '',
    mode: sealed.mode,
    policy_digest: sealed.policy?.digest ?? null,
    config_digest: sealed.config?.digest ?? null,
    commands_hash: sealed.config?.commands_hash ?? null,
    verifier: {
      name: sealed.verifier.name,
      version: sealed.verifier.version,
      build_digest: sealed.verifier.build_digest ?? null,
    },
    level: (auth?.level as CommitAttestation['level']) ?? 'none',
    authorization: auth
      ? {
          actor: auth.actor,
          at: auth.at,
          challenge_digest: auth.challenge_digest,
          signature_digest: auth.signature_digest,
          identity: auth.identity,
          fingerprint: auth.fingerprint,
          ref: auth.ref,
        }
      : null,
  };
}

/** Publica con CAS; ante una nota distinta deja evidencia del conflicto junto a la copia local y falla. */
async function publishOrRecordConflict(
  root: string,
  task: TaskRecord,
  commit: string,
  text: string,
): Promise<NotePublication> {
  try {
    return await publishNote(root, commit, text);
  } catch (error) {
    if (error instanceof AuthorizationError && error.reason === 'attestation_conflict') {
      const dir = join(root, '.foker/runs', task.task_id, String(task.attempt), 'commit');
      await mkdir(dir, { recursive: true });
      const evidence = {
        schema: 'foker.attestation-conflict/1',
        commit,
        notes_ref: NOTES_REF,
        expected: text,
        existing: error.details[0] ?? null,
        at: new Date().toISOString(),
      };
      await writeDurable(join(dir, `conflict-${Date.now()}.json`), `${canonicalJson(evidence)}\n`).catch(() => {});
    }
    throw error;
  }
}

/**
 * Relee la nota publicada del commit y exige igualdad exacta con la attestation canónica (que fija commit,
 * árbol, padre, tarea, intento y evidencia). Si falta, la republica con CAS (el mismo proceso la acaba de
 * crear); si difiere o no se puede restablecer, falla cerrado: la tarea no llega a COMPLETED.
 */
async function confirmAttestation(root: string, task: TaskRecord, commit: string, text: string): Promise<void> {
  let current = await publishedNote(root, commit);
  if (current === null) {
    await publishOrRecordConflict(root, task, commit, text);
    current = await publishedNote(root, commit);
  }
  if (current !== text)
    throw reject(
      current === null ? 'attestation_missing' : 'attestation_conflict',
      `La nota de ${commit} en ${NOTES_REF} ${current === null ? 'no existe' : 'no coincide con la attestation'} tras publicar la rama`,
    );
}

export type PublishedCommit =
  | { kind: 'attested'; result: CommitResult }
  | { kind: 'unattested'; commit: string }
  | { kind: 'none' };

/**
 * FTIE-5 · Localiza el commit de esta tarea e intento ya publicado en la rama (`parent..ref`, hijos directos
 * del padre esperado), aunque la rama haya avanzado después. Nunca crea, mueve ni borra commits.
 * - `attested`: attestation canónica que nombra el commit, árbol, padre, tarea, intento y evidencia;
 * - `unattested`: commit con los trailers de la tarea pero sin attestation válida (falla cerrado);
 * - `none`: la rama no contiene el commit.
 */
export async function locatePublished(
  root: string,
  task: TaskRecord,
  expected: { tree: string; parent: string | null; evidence_digest: string },
): Promise<PublishedCommit> {
  const ref = await gitOptional(root, ['symbolic-ref', '-q', 'HEAD']);
  if (!ref || !expected.parent) return { kind: 'none' };
  const current = await gitOptional(root, ['rev-parse', '--verify', '-q', ref]);
  if (!current) return { kind: 'none' };
  const range = (await gitText(root, ['rev-list', '--max-count=1000', '--parents', `${expected.parent}..${current}`]))
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' '))
    .filter((parts) => parts.length === 2 && parts[1] === expected.parent)
    .map((parts) => parts[0] as string);
  let unattested: string | null = null;
  for (const sha of range) {
    const note = (await readAttestation(root, sha)) as CommitAttestation | null;
    const valid =
      note?.schema === ATTESTATION_SCHEMA &&
      note.task_id === task.task_id &&
      note.attempt === task.attempt &&
      note.tree === expected.tree &&
      note.parent === expected.parent &&
      note.evidence_digest === expected.evidence_digest &&
      note.commit === sha &&
      (await gitText(root, ['rev-parse', `${sha}^{tree}`])) === expected.tree &&
      (() => {
        const { attestation_digest, ...body } = note;
        return canonicalDigest(body) === attestation_digest;
      })();
    if (valid && note) {
      const file = await storeAttestation(root, task, note);
      return {
        kind: 'attested',
        result: {
          commit: sha,
          ref,
          parent: expected.parent,
          tree: expected.tree,
          attestation: note,
          attestation_ref: file,
          recovered: true,
        },
      };
    }
    const message = await gitText(root, ['log', '-1', '--format=%B', sha]);
    if (
      !unattested &&
      message.includes(`Foker-Task: ${task.task_id}\n`) &&
      message.includes(`Foker-Attempt: ${task.attempt}\n`)
    )
      unattested = sha;
  }
  return unattested ? { kind: 'unattested', commit: unattested } : { kind: 'none' };
}

/**
 * FTIE-6.1 · Republica la attestation de un commit de la tarea que está en la rama sin nota (publicación
 * incompleta o nota perdida por FPC-002). Solo a petición explícita: nunca la ejecuta `recover` por sí solo.
 *
 * La copia local `.foker/runs/<tarea>/<intento>/commit/attestation.json` no basta: debe estar en forma
 * canónica, con digest correcto, y cada campo debe coincidir con lo que fija el ledger (evidencia sellada,
 * aprobación, tarea, intento) y con el objeto commit (árbol, padre único, trailers, firma, formato, rama).
 * Republica con el mismo CAS; una nota distinta ya publicada es un conflicto y no se toca. Idempotente.
 * Nunca fabrica una attestation: sin copia local válida, falla cerrado.
 */
export async function republishAttestation(
  root: string,
  task: TaskRecord,
  events: TaskEvent[],
  sealed: { ref: string; evidence: CandidateIntegrity['sealed'] },
): Promise<PublishedCommit> {
  const s = sealed.evidence;
  const expected = {
    tree: s.candidate?.tree ?? '',
    parent: s.head?.commit ?? null,
    evidence_digest: s.evidence_digest,
  };
  const found = await locatePublished(root, task, expected);
  if (found.kind !== 'unattested') return found;
  const sha = found.commit;
  const fail = (message: string) => reject('attestation_unrecoverable', `${sha}: ${message}`);
  const file = join(root, '.foker/runs', task.task_id, String(task.attempt), 'commit', 'attestation.json');
  const text = await readFile(file, 'utf8').catch(() => null);
  if (text === null) throw fail('sin copia local de la attestation');
  let a: CommitAttestation;
  try {
    a = JSON.parse(text) as CommitAttestation;
  } catch {
    throw fail('copia local ilegible');
  }
  if (`${canonicalJson(a)}\n` !== text) throw fail('copia local no canónica');
  const { attestation_digest, ...body } = a;
  if (!attestationShapeOk(a) || canonicalDigest(body) !== attestation_digest)
    throw fail('esquema o digest de la copia local inválidos');
  const info = await repoInfo(root);
  const raw = await gitText(root, ['cat-file', 'commit', sha]);
  const parents = (await gitText(root, ['rev-list', '--parents', '-n', '1', sha])).split(' ').slice(1);
  const message = await gitText(root, ['log', '-1', '--format=%B', sha]);
  const hooks = a.hooks;
  const want: Partial<CommitAttestation> = {
    commit: sha,
    tree: await gitText(root, ['rev-parse', `${sha}^{tree}`]),
    parent: parents.length === 1 ? (parents[0] ?? '') : '',
    ref: (await gitOptional(root, ['symbolic-ref', '-q', 'HEAD'])) ?? '',
    object_format: info.objectFormat,
    repo_id: await repoIdFor(info, expected.parent),
    task_id: task.task_id,
    attempt: task.attempt,
    signed: /^gpgsig(-sha256)? /m.test(raw.split('\n\n')[0] ?? ''),
    ...ledgerBinding(sealed.ref, s, approvalOf(events, task)),
  };
  const mismatched = Object.entries(want)
    .filter(([key, value]) => canonicalJson(value) !== canonicalJson((a as unknown as Record<string, unknown>)[key]))
    .map(([key]) => key);
  if (a.tree !== expected.tree || a.parent !== expected.parent) mismatched.push('candidato');
  if (!message.split('\n').includes(`Foker-Evidence: ${s.evidence_digest}`)) mismatched.push('trailer Foker-Evidence');
  // La copia es la única fuente del reconocimiento: se exige además que coincida con los hooks presentes
  // ahora. Si cambiaron desde el commit, no se puede confirmar y se falla cerrado (intervención humana).
  const current = await presentHooks(root);
  const hooksOk =
    hooks?.executed === false &&
    hooks.acknowledged === hooks.present.length > 0 &&
    hooks.present.every((h) => (COMMIT_HOOKS as readonly string[]).includes(h)) &&
    canonicalJson([...hooks.present].sort()) === canonicalJson([...current].sort());
  if (!hooksOk) mismatched.push('hooks');
  if (mismatched.length) throw fail(`la copia local no corresponde a la transacción (${mismatched.join(', ')})`);
  await publishOrRecordConflict(root, task, sha, text);
  const after = await locatePublished(root, task, expected);
  if (after.kind !== 'attested') throw fail('la nota republicada no se verifica');
  return after;
}

/** Compatibilidad FTIE-4: solo el caso atestado. */
export async function findRecoverable(
  root: string,
  task: TaskRecord,
  expected: { tree: string; parent: string | null; evidence_digest: string },
): Promise<CommitResult | null> {
  const found = await locatePublished(root, task, expected);
  return found.kind === 'attested' ? found.result : null;
}

async function storeAttestation(root: string, task: TaskRecord, attestation: CommitAttestation) {
  const dir = join(root, '.foker/runs', task.task_id, String(task.attempt), 'commit');
  await mkdir(dir, { recursive: true });
  const file = join(dir, 'attestation.json');
  const text = `${canonicalJson(attestation)}\n`;
  // Escritura única: una recuperación solo admite la misma attestation ya guardada.
  try {
    await writeDurable(file, text);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || (await readFile(file, 'utf8')) !== text)
      throw reject('evidence_invalid', `Attestation previa distinta en ${relative(root, file)}`);
  }
  return relative(root, file);
}
