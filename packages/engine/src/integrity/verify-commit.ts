/**
 * FTIE-4 · verificador independiente de commits.
 *
 * No consulta TaskStore ni el ledger: parte del commit y de su attestation (`refs/notes/foker-attest`) y
 * comprueba con Git lo que se puede comprobar en cualquier clon (árbol, padre único, trailers, repo_id,
 * digest canónico de la attestation). Si además están disponibles la evidencia sellada (`.foker/runs`, que
 * no viaja con el repositorio) y el registro de autorización, los verifica: evidencia íntegra que liga el
 * mismo árbol y manifiesto, y firma SSHSIG del desafío de aprobación con la identidad registrada (L2).
 *
 * `require: true`: la ausencia de attestation es un fallo (para CI o ramas que exigen commits verificados).
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { TaskEvidence } from '@foker/schemas';
import { resolveAuthz } from '../authz/authority.js';
import { type AuthzChallenge, challengeDigest } from '../authz/challenge.js';
import { verifyWithIdentity } from '../authz/registry.js';
import { canonicalDigest, sha256 } from './canonical.js';
import { ATTESTATION_SCHEMA, type CommitAttestation, readAttestation } from './commit.js';
import { loadSealed } from './evidence.js';
import { gitOptional, gitText } from './git-io.js';
import { repoIdFor, repoInfo } from './snapshot.js';

export type CheckStatus = 'pass' | 'fail' | 'unavailable';
export interface CommitCheck {
  name: string;
  status: CheckStatus;
  detail?: string;
}
export interface CommitVerification {
  commit: string;
  status: 'verified' | 'failed' | 'unattested';
  level: CommitAttestation['level'] | null;
  task_id: string | null;
  attempt: number | null;
  checks: CommitCheck[];
}

const KEYS: (keyof CommitAttestation)[] = [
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

export async function verifyCommit(
  root: string,
  rev: string,
  options: { require?: boolean; sshKeygen?: string; authzBaseDir?: string } = {},
): Promise<CommitVerification> {
  const commit = await gitOptional(root, ['rev-parse', '--verify', '-q', `${rev}^{commit}`]);
  if (!commit)
    return {
      commit: rev,
      status: 'failed',
      level: null,
      task_id: null,
      attempt: null,
      checks: [{ name: 'commit', status: 'fail', detail: `No existe el commit ${rev}` }],
    };
  const checks: CommitCheck[] = [];
  const add = (name: string, ok: boolean | null, detail?: string) =>
    checks.push({ name, status: ok === null ? 'unavailable' : ok ? 'pass' : 'fail', ...(detail ? { detail } : {}) });
  const note = (await readAttestation(root, commit)) as Partial<CommitAttestation> | { invalid: string } | null;
  if (!note) {
    add('attestation', options.require ? false : null, 'Sin attestation en refs/notes/foker-attest');
    return {
      commit,
      status: options.require ? 'failed' : 'unattested',
      level: null,
      task_id: null,
      attempt: null,
      checks,
    };
  }
  const a = note as CommitAttestation;
  const shapeOk =
    !('invalid' in note) &&
    a.schema === ATTESTATION_SCHEMA &&
    Object.keys(a).length === KEYS.length &&
    KEYS.every((k) => k in a);
  add('attestation_schema', shapeOk, shapeOk ? undefined : 'Attestation con formato inválido');
  if (!shapeOk) return { commit, status: 'failed', level: null, task_id: null, attempt: null, checks };
  const { attestation_digest, ...body } = a;
  add('attestation_digest', canonicalDigest(body) === attestation_digest, 'Digest canónico de la attestation');
  add('commit', a.commit === commit, 'Commit nombrado en la attestation');
  add('tree', (await gitText(root, ['rev-parse', `${commit}^{tree}`])) === a.tree, 'Árbol del commit');
  const parents = (await gitText(root, ['rev-list', '--parents', '-n', '1', commit])).split(' ').slice(1);
  add('parent', parents.length === 1 && parents[0] === a.parent, `Padres: ${parents.join(', ') || 'ninguno'}`);
  const message = await gitText(root, ['log', '-1', '--format=%B', commit]);
  const trailer = (key: string) => [...message.matchAll(new RegExp(`^${key}: (.+)$`, 'gm'))].map((m) => m[1]);
  add(
    'trailers',
    trailer('Foker-Task').join() === a.task_id &&
      trailer('Foker-Attempt').join() === String(a.attempt) &&
      trailer('Foker-Evidence').join() === a.evidence_digest,
    'Trailers Foker-Task/Foker-Attempt/Foker-Evidence',
  );
  const info = await repoInfo(root);
  add('repo_id', (await repoIdFor(info, a.parent)) === a.repo_id, 'Identidad del repositorio');
  const signed = /^gpgsig(-sha256)? /m.test(
    (await gitText(root, ['cat-file', 'commit', commit])).split('\n\n')[0] ?? '',
  );
  add('signature_flag', signed === a.signed, 'Firma Git declarada en la attestation');
  // Evidencia sellada (solo donde exista .foker/runs: el clon del autor o un artefacto de CI).
  const v1 = (await readFile(join(root, a.evidence_ref), 'utf8')
    .then((t) => JSON.parse(t) as TaskEvidence)
    .catch(() => null)) as (TaskEvidence & { sealed?: { ref: string } }) | null;
  if (!v1?.sealed) add('evidence', null, `Evidencia no disponible: ${a.evidence_ref}`);
  else {
    const stored = await loadSealed(join(root, dirname(v1.sealed.ref))).catch(() => null);
    const s = stored?.evidence;
    const expected = a.level === 'none' ? 'COMPLETED' : 'AWAITING_APPROVAL';
    add(
      'evidence',
      !!s &&
        !stored?.problems.length &&
        s.evidence_digest === a.evidence_digest &&
        s.task_id === a.task_id &&
        s.attempt === a.attempt &&
        s.candidate?.tree === a.tree &&
        s.candidate?.manifest_digest === a.manifest_digest &&
        s.head?.commit === a.parent &&
        s.result === expected,
      'Evidencia sellada: digest, tarea, intento, árbol, manifiesto, padre y resultado',
    );
  }
  // Autorización L2: desafío y firma guardados, verificados con la identidad del registro.
  if (a.level === 'L2') {
    const auth = a.authorization;
    const stored = auth?.ref
      ? ((await readFile(join(root, auth.ref), 'utf8')
          .then((t) => JSON.parse(t) as { challenge: AuthzChallenge; signature: string })
          .catch(() => null)) as { challenge: AuthzChallenge; signature: string } | null)
      : null;
    if (!auth || !stored) add('authorization', null, 'Desafío firmado no disponible');
    else {
      const c = stored.challenge;
      const subject = c.subject as {
        task_id?: string;
        attempt?: number;
        candidate?: { tree?: string; manifest_digest?: string } | null;
      };
      const bound =
        challengeDigest(c) === auth.challenge_digest &&
        sha256(stored.signature.trim()) === auth.signature_digest &&
        c.operation === 'task.approve' &&
        subject.task_id === a.task_id &&
        subject.attempt === a.attempt &&
        subject.candidate?.tree === a.tree &&
        subject.candidate?.manifest_digest === a.manifest_digest;
      if (!bound) add('authorization', false, 'El desafío no corresponde a esta tarea, intento o árbol');
      else {
        const mode = await resolveAuthz(root, options.authzBaseDir ? { baseDir: options.authzBaseDir } : {}).catch(
          () => null,
        );
        const identity = mode?.mode === 'enforced' ? mode.state.identities.get(auth.identity ?? '') : undefined;
        if (mode?.mode !== 'enforced' || !identity) add('authorization', null, 'Registro de identidades no disponible');
        else if (identity.revocation && identity.revocation.at <= (auth.at ?? ''))
          add('authorization', false, `Identidad revocada antes de aprobar (${identity.revocation.at})`);
        else {
          const ok = await verifyWithIdentity(c, stored.signature, identity, mode.profile, {
            ...(options.sshKeygen ? { sshKeygen: options.sshKeygen } : {}),
          }).then(
            () => true,
            () => false,
          );
          add(
            'authorization',
            ok,
            identity.revocation
              ? `Firma válida; identidad revocada después (${identity.revocation.at})`
              : 'Firma SSHSIG',
          );
        }
      }
    }
  }
  return {
    commit,
    status: checks.some((c) => c.status === 'fail') ? 'failed' : 'verified',
    level: a.level,
    task_id: a.task_id,
    attempt: a.attempt,
    checks,
  };
}
