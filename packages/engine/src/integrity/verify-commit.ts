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
 *
 * FTIE-6 (FSDE-P1-10, P1-11) · contrato de tres estados:
 * - `verified`: todos los checks obligatorios pasan. Nunca con un check `unavailable`.
 * - `failed`: algún check demuestra un incumplimiento (contenido, vínculo, firma o política).
 * - `indeterminate`: nada falla, pero alguna garantía obligatoria no puede demostrarse (evidencia ausente,
 *   registro no disponible, aprobación declarativa L0/L1, identidad revocada sin ancla temporal confiable).
 * La attestation no está firmada: sus campos son declaraciones. Lo que exige autorización se decide con la
 * policy confiable (`foker.config.yaml` del padre unida a la del commit: el commit no puede retirar
 * protecciones) y el diff padre → commit, nunca con `level`. Una fecha de la attestation (`authorization.at`)
 * no prueba cuándo se firmó: una firma de una identidad que ya no es confiable queda `unavailable`.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { matchGlobs } from '@foker/core';
import type { TaskEvidence } from '@foker/schemas';
import { type FokerConfig, validate } from '@foker/schemas';
import { parse } from 'yaml';
import { resolveAuthz } from '../authz/authority.js';
import { type AuthzChallenge, challengeDigest } from '../authz/challenge.js';
import { identityUsable, verifyWithIdentity } from '../authz/registry.js';
import { resolveConfig } from '../config.js';
import { canonicalDigest, sha256 } from './canonical.js';
import { ATTESTATION_SCHEMA, type CommitAttestation, readAttestation } from './commit.js';
import { loadSealed } from './evidence.js';
import { gitOptional, gitRaw, gitText, splitZ } from './git-io.js';
import { repoIdFor, repoInfo } from './snapshot.js';

/** `not_required`: la policy confiable no exige esa garantía (distinto de `unavailable`: exigida y no demostrable). */
export type CheckStatus = 'pass' | 'fail' | 'unavailable' | 'not_required';
export interface CommitCheck {
  name: string;
  status: CheckStatus;
  detail?: string;
}
export type VerificationStatus = 'verified' | 'failed' | 'indeterminate' | 'unattested';
/** Requisito de autorización según la policy confiable y estado de la autorización presentada (FTIE-6). */
export interface AuthorizationAssessment {
  /** `undetermined`: la policy depende de datos que el verificador no tiene (p. ej. el scope de la tarea). */
  required: 'required' | 'not_required' | 'undetermined';
  reasons: string[];
  policy_source: 'parent+commit' | 'default' | 'invalid';
  /** Nivel declarado por la attestation (no autenticado). */
  claimed_level: CommitAttestation['level'] | null;
  /** Validez matemática de la firma SSHSIG con la clave registrada. */
  signature: 'valid' | 'invalid' | 'unavailable' | 'absent';
  /** Confianza actual en la identidad según el registro vigente. */
  identity: 'trusted' | 'untrusted' | 'unknown' | 'unavailable' | 'absent';
  /** Sin ancla temporal confiable, la validez histórica solo queda cubierta si la identidad es confiable hoy. */
  historical: 'covered_by_current_trust' | 'not_demonstrable' | 'not_applicable';
}
export interface CommitVerification {
  commit: string;
  status: VerificationStatus;
  level: CommitAttestation['level'] | null;
  task_id: string | null;
  attempt: number | null;
  /** `signed`: una firma L2 verificada liga árbol y manifiesto; `declarative`: solo datos no firmados. */
  assurance: 'signed' | 'declarative' | null;
  authorization: AuthorizationAssessment | null;
  checks: CommitCheck[];
}
export interface VerifyCommitOptions {
  require?: boolean;
  /** `signed`: exige una autorización L2 verificada; si no se alcanza, `indeterminate`. */
  minAssurance?: 'declarative' | 'signed';
  sshKeygen?: string;
  authzBaseDir?: string;
  /** Reloj para evaluar la confianza actual de la identidad (pruebas). */
  now?: number;
}

const decide = (checks: CommitCheck[]): VerificationStatus =>
  checks.some((c) => c.status === 'fail')
    ? 'failed'
    : checks.some((c) => c.status === 'unavailable')
      ? 'indeterminate'
      : 'verified';

const DEPENDENCY_LOCKS = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/;

type Policy = ReturnType<typeof resolveConfig>['config']['policy'];

/** Policy de una revisión desde su `foker.config.yaml` (por defecto si no existe; `null` si es inválida). */
async function policyAt(root: string, rev: string): Promise<{ policy: Policy; found: boolean } | null> {
  const text = await gitOptional(root, ['show', `${rev}:foker.config.yaml`]);
  if (text === null) return { policy: resolveConfig({ version: 1 }).config.policy, found: false };
  try {
    const result = validate<FokerConfig>('foker-config', parse(text));
    return result.ok ? { policy: resolveConfig(result.value).config.policy, found: true } : null;
  } catch {
    return null;
  }
}

const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];

/**
 * Requisito de autorización con datos confiables: policy del padre ∪ policy del commit y el diff padre → commit.
 * Superconjunto conservador de la policy de las tareas (gates.ts): lo que aquí es `undetermined` deja la
 * autorización como exigida si no se presenta una verificable.
 */
async function authorizationRequirement(
  root: string,
  parent: string,
  commit: string,
): Promise<Pick<AuthorizationAssessment, 'required' | 'reasons' | 'policy_source'>> {
  const [before, after] = await Promise.all([policyAt(root, parent), policyAt(root, commit)]);
  if (!before || !after)
    return {
      required: 'required',
      reasons: ['foker.config.yaml inválido en el padre o el commit'],
      policy_source: 'invalid',
    };
  const p = before.policy;
  const q = after.policy;
  const approval = union(p.approval_required.paths, q.approval_required.paths);
  const protectedPaths = union(p.protected_paths, q.protected_paths);
  const dependencies = p.approval_required.dependency_changes || q.approval_required.dependency_changes;
  const deletions =
    p.approval_required.file_deletions_outside_scope || q.approval_required.file_deletions_outside_scope;
  const raw = (
    await gitRaw(root, ['diff-tree', '-r', '--no-renames', '--no-commit-id', '--name-status', '-z', parent, commit])
  ).stdout;
  const parts = splitZ(raw);
  const reasons: string[] = [];
  let undetermined = false;
  // Mismo criterio que gates.ts: borrado o symlink → cambio; añadido → solo si declara dependencias.
  const depsOf = async (rev: string, path: string) => {
    const text = await gitOptional(root, ['show', `${rev}:${path}`]);
    if (text === null) return null;
    const doc = JSON.parse(text) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(doc).filter(([k]) => /dependencies/i.test(k)));
  };
  const isLink = async (rev: string, path: string) =>
    (await gitOptional(root, ['ls-tree', rev, '--', path]))?.startsWith('120000') ?? false;
  const dependencyChange = async (status: string, path: string) => {
    if (status === 'D' || (await isLink(commit, path))) return true;
    const after = (await depsOf(commit, path)) ?? {};
    if (status === 'A') return Object.keys(after).length > 0;
    return canonicalDigest((await depsOf(parent, path)) ?? {}) !== canonicalDigest(after);
  };
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const status = parts[i] as string;
    const path = parts[i + 1] as string;
    if (matchGlobs(path, protectedPaths)) reasons.push(`${path}: ruta protegida`);
    else if (matchGlobs(path, approval)) reasons.push(`${path}: approval_required.paths`);
    else if (dependencies && DEPENDENCY_LOCKS.test(path)) reasons.push(`${path}: cambio de dependencias`);
    else if (dependencies && /(^|\/)package\.json$/.test(path)) {
      try {
        if (await dependencyChange(status, path)) reasons.push(`${path}: cambio de dependencias`);
      } catch {
        reasons.push(`${path}: package.json ilegible (cambio de dependencias no descartable)`);
      }
    } else if (deletions && status === 'D') {
      undetermined = true;
      reasons.push(`${path}: borrado (el scope de la tarea no es verificable)`);
    }
  }
  const required =
    reasons.length === 0
      ? 'not_required'
      : undetermined && reasons.every((r) => r.includes('borrado'))
        ? 'undetermined'
        : 'required';
  return { required, reasons, policy_source: before.found || after.found ? 'parent+commit' : 'default' };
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
  options: VerifyCommitOptions = {},
): Promise<CommitVerification> {
  const commit = await gitOptional(root, ['rev-parse', '--verify', '-q', `${rev}^{commit}`]);
  if (!commit)
    return {
      commit: rev,
      status: 'failed',
      level: null,
      task_id: null,
      attempt: null,
      assurance: null,
      authorization: null,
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
      assurance: null,
      authorization: null,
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
  if (!shapeOk)
    return {
      commit,
      status: 'failed',
      level: null,
      task_id: null,
      attempt: null,
      assurance: null,
      authorization: null,
      checks,
    };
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
  // Evidencia sellada (solo donde exista .foker/runs: el clon del autor o un artefacto de CI). Obligatoria:
  // ausente → `unavailable` (indeterminate); presente pero incoherente → `fail`.
  const v1Text = await readFile(join(root, a.evidence_ref), 'utf8').catch((error: NodeJS.ErrnoException) =>
    error.code === 'ENOENT' || error.code === 'ENOTDIR' ? null : '',
  );
  let v1: (TaskEvidence & { sealed?: { ref: string } }) | null = null;
  try {
    v1 = v1Text ? (JSON.parse(v1Text) as TaskEvidence & { sealed?: { ref: string } }) : null;
  } catch {
    v1 = null;
  }
  if (v1Text === null) add('evidence', null, `Evidencia no disponible: ${a.evidence_ref}`);
  else if (!v1?.sealed) add('evidence', false, `Evidencia ilegible o sin sello: ${a.evidence_ref}`);
  else {
    const sealedDir = join(root, dirname(v1.sealed.ref));
    const stored = await loadSealed(sealedDir).catch((error: NodeJS.ErrnoException) =>
      error.code === 'ENOENT' ? undefined : null,
    );
    const s = stored?.evidence;
    const expected = a.level === 'none' ? 'COMPLETED' : 'AWAITING_APPROVAL';
    if (stored === undefined) add('evidence', null, `Evidencia sellada no disponible: ${v1.sealed.ref}`);
    else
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
  // Autorización: lo que se exige lo decide la policy confiable, no el `level` declarado (P1-10).
  const requirement = await authorizationRequirement(root, a.parent, commit).catch(() => null);
  const authorization: AuthorizationAssessment = {
    ...(requirement ?? {
      required: 'required',
      reasons: ['diff padre → commit no evaluable'],
      policy_source: 'invalid',
    }),
    claimed_level: a.level,
    signature: 'absent',
    identity: 'absent',
    historical: 'not_applicable',
  };
  const verdict = await assessAuthorization(root, a, authorization, options);
  add('authorization', verdict.ok, verdict.detail);
  if (verdict.notRequired) {
    const last = checks[checks.length - 1] as CommitCheck;
    last.status = 'not_required';
  }
  // signed: firma válida, ligada y de una identidad confiable hoy. Una firma no exigida y no confiable no eleva nada.
  const assurance =
    authorization.signature === 'valid' && authorization.identity === 'trusted' && verdict.ok === true
      ? 'signed'
      : 'declarative';
  if (options.minAssurance === 'signed')
    add(
      'assurance',
      assurance === 'signed' ? true : null,
      assurance === 'signed' ? 'Autorización L2 verificada' : 'Se exige una autorización L2 verificada',
    );
  return {
    commit,
    status: decide(checks),
    level: a.level,
    task_id: a.task_id,
    attempt: a.attempt,
    assurance,
    authorization,
    checks,
  };
}

/**
 * Evalúa la autorización presentada frente al requisito. `ok`: true (pass), false (fail: incumple o es
 * inválida), null (unavailable: exigida y no demostrable). Muta `auth` con los ejes firma / identidad / histórico.
 */
async function assessAuthorization(
  root: string,
  a: CommitAttestation,
  auth: AuthorizationAssessment,
  options: VerifyCommitOptions,
): Promise<{ ok: boolean | null; detail: string; notRequired?: boolean }> {
  const presented = a.level !== 'none' && a.authorization !== null;
  const needed = auth.required !== 'not_required';
  if (!presented) {
    if (!needed) return { ok: true, detail: 'No exigida por la policy confiable', notRequired: true };
    // Exigida y la attestation no declara ninguna: incumplimiento demostrable salvo que el requisito dependa
    // del scope (borrados), que el verificador no conoce.
    return auth.required === 'required'
      ? { ok: false, detail: `Autorización exigida y ausente: ${auth.reasons.join('; ')}` }
      : { ok: null, detail: `Autorización posiblemente exigida (no determinable): ${auth.reasons.join('; ')}` };
  }
  if (a.level !== 'L2') {
    // L0/L1: aprobación declarativa, sin firma. No demuestra autorización humana.
    if (!needed)
      return { ok: true, detail: `Nivel ${a.level} declarativo; la policy no exige autorización`, notRequired: true };
    return { ok: null, detail: `Aprobación ${a.level} declarativa: no demostrable criptográficamente` };
  }
  const result = await verifyL2(root, a, auth, options);
  if (!needed && result.ok !== false)
    return { ...result, ok: true, notRequired: result.ok !== true, detail: `${result.detail} (no exigida)` };
  return result;
}

async function verifyL2(
  root: string,
  a: CommitAttestation,
  auth: AuthorizationAssessment,
  options: VerifyCommitOptions,
): Promise<{ ok: boolean | null; detail: string }> {
  const meta = a.authorization;
  const stored = meta?.ref
    ? ((await readFile(join(root, meta.ref), 'utf8')
        .then((t) => JSON.parse(t) as { challenge: AuthzChallenge; signature: string })
        .catch(() => null)) as { challenge: AuthzChallenge; signature: string } | null)
    : null;
  if (!meta || !stored) {
    auth.signature = 'unavailable';
    auth.identity = 'unavailable';
    return { ok: null, detail: 'Desafío firmado no disponible' };
  }
  const c = stored.challenge;
  const subject = c.subject as {
    task_id?: string;
    attempt?: number;
    candidate?: { tree?: string; manifest_digest?: string } | null;
  };
  const bound =
    challengeDigest(c) === meta.challenge_digest &&
    sha256(stored.signature.trim()) === meta.signature_digest &&
    c.operation === 'task.approve' &&
    c.repo_id === a.repo_id &&
    c.authorizer?.identity === meta.identity &&
    subject.task_id === a.task_id &&
    subject.attempt === a.attempt &&
    subject.candidate?.tree === a.tree &&
    subject.candidate?.manifest_digest === a.manifest_digest;
  if (!bound) return { ok: false, detail: 'El desafío no corresponde a esta tarea, intento, árbol o identidad' };
  const mode = await resolveAuthz(root, options.authzBaseDir ? { baseDir: options.authzBaseDir } : {}).catch(
    () => null,
  );
  if (mode?.mode !== 'enforced') {
    auth.signature = 'unavailable';
    auth.identity = 'unavailable';
    return { ok: null, detail: 'Registro de identidades no disponible' };
  }
  const identity = mode.state.identities.get(meta.identity ?? '');
  if (!identity || identity.type !== c.authorizer.type) {
    auth.identity = 'unknown';
    return { ok: false, detail: 'Identidad no registrada o de otro tipo' };
  }
  const valid = await verifyWithIdentity(c, stored.signature, identity, mode.profile, {
    ...(options.sshKeygen ? { sshKeygen: options.sshKeygen } : {}),
  }).then(
    () => true,
    () => false,
  );
  auth.signature = valid ? 'valid' : 'invalid';
  if (!valid) return { ok: false, detail: 'Firma SSHSIG inválida para la identidad registrada' };
  // P1-11: sin ancla temporal confiable, una firma solo cuenta si la identidad es confiable hoy. Ni
  // `authorization.at` (no firmado) ni `issued_at` (lo elige quien firma) prueban cuándo se firmó.
  const unusable = identityUsable(identity, 'task.approve', a.repo_id, options.now ?? Date.now());
  if (unusable) {
    auth.identity = 'untrusted';
    auth.historical = 'not_demonstrable';
    return {
      ok: null,
      detail: `Firma matemáticamente válida; identidad no confiable hoy (${unusable}${identity.revocation ? `, revocada ${identity.revocation.at}` : ''}): validez histórica no demostrable`,
    };
  }
  auth.identity = 'trusted';
  auth.historical = 'covered_by_current_trust';
  return { ok: true, detail: 'Firma SSHSIG válida de una identidad confiable' };
}
