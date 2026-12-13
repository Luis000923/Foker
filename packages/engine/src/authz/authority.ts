/**
 * FTIE-3 · Resolución del modo de autorización, emisión de desafíos y verificación completa.
 *
 * Modo `legacy`: no hay registro ni ancla. Las operaciones humanas quedan en L0/L1 (declarativas) y así se
 * registran. Modo `enforced`: hay registro o ancla; toda operación protegida exige un desafío firmado por una
 * identidad del registro. Con ancla presente, un registro ausente, inválido o distinto falla cerrado: borrar
 * el registro no devuelve al modo legacy.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { hashCanonicalJson } from '@foker/core';
import type { TaskEvent, TaskEvidence, TaskRecord } from '@foker/schemas';
import { loadConfig } from '../config.js';
import { canonicalDigest, sha256 } from '../integrity/canonical.js';
import { loadSealed } from '../integrity/evidence.js';
import { gitOptional } from '../integrity/git-io.js';
import { repoIdFor, repoInfo, worktreeIdFor } from '../integrity/snapshot.js';
import {
  type AuthzChallenge,
  buildChallenge,
  challengeDigest,
  checkFreshness,
  diffCanonical,
  type SignedAuthorization,
  type Subject,
  type TaskSubject,
} from './challenge.js';
import { AuthorizationError, OPERATION_SPECS, type Operation, type Profile, requirement } from './model.js';
import {
  type AuthzIdentity,
  entryDigest,
  identityUsable,
  type RegistryState,
  readAnchors,
  readRegistry,
  replayRegistry,
  verifyWithIdentity,
} from './registry.js';
import { recordPending } from './replay.js';

export interface AuthzOptions {
  /** Base de la configuración del usuario (anclas). Por defecto XDG_CONFIG_HOME o ~/.config. */
  baseDir?: string;
  configPath?: string;
  now?: () => number;
  sshKeygen?: string;
}

interface Location {
  repo_id: string;
  worktree_id: string;
  commonDir: string;
  toplevel: string;
}

export type AuthzMode =
  | ({ mode: 'legacy'; profile: 'legacy' } & Location)
  | ({
      mode: 'enforced';
      profile: Profile;
      state: RegistryState;
      anchors: { user: string | null; config: string | null };
    } & Location);

export async function locate(root: string): Promise<Location> {
  const info = await repoInfo(root);
  const head = await gitOptional(info.toplevel, ['rev-parse', '--verify', '-q', 'HEAD^{commit}']);
  return {
    repo_id: await repoIdFor(info, head),
    worktree_id: worktreeIdFor(info),
    commonDir: info.commonDir,
    toplevel: info.toplevel,
  };
}

async function configAnchor(root: string, configPath?: string): Promise<string | null> {
  const loaded = await loadConfig(root, configPath ? { configPath } : {});
  const anchor = (loaded.config as { authorization?: { anchor?: string } }).authorization?.anchor;
  return anchor ?? null;
}

export async function resolveAuthz(root: string, options: AuthzOptions = {}): Promise<AuthzMode> {
  const config = await configAnchor(root, options.configPath);
  let where: Location;
  try {
    where = await locate(root);
  } catch (error) {
    // Sin repositorio Git no hay registro posible. Si la configuración exige un ancla, falla cerrado.
    if (config)
      throw new AuthorizationError('registry_missing', 'La configuración exige registro y no hay repositorio Git');
    if (error instanceof AuthorizationError) throw error;
    return { mode: 'legacy', profile: 'legacy', repo_id: '', worktree_id: '', commonDir: '', toplevel: root };
  }
  const doc = await readRegistry(where.commonDir);
  const user = (await readAnchors(options.baseDir))[where.repo_id]?.genesis ?? null;
  if (!doc && !user && !config) return { mode: 'legacy', profile: 'legacy', ...where };
  if (!doc) throw new AuthorizationError('registry_missing', 'Hay un ancla de autorización pero falta el registro');
  if (doc.repo_id !== where.repo_id)
    throw new AuthorizationError('registry_invalid', 'El registro pertenece a otro repositorio');
  const state = await replayRegistry(doc, options.sshKeygen ? { sshKeygen: options.sshKeygen } : {});
  if (!user && !config)
    throw new AuthorizationError('registry_unanchored', 'Registro sin ancla: no es raíz de confianza');
  if ((user && user !== state.genesis) || (config && config !== state.genesis))
    throw new AuthorizationError('anchor_mismatch', 'El génesis del registro no coincide con el ancla');
  return { mode: 'enforced', profile: state.profile, state, anchors: { user, config }, ...where };
}

/**
 * FTIE-7.1 · Relectura de confianza bajo `registry.lock` (punto de linealización de lectura). Se lee el registro
 * y, si su cadena es la del estado ya verificado (misma longitud y misma cabeza), se reutiliza ese estado: no se
 * adopta ningún contenido sin verificar y se evita repetir la verificación SSHSIG de toda la cadena dentro de la
 * sección crítica. Cualquier cambio de la cadena (una revocación añade una entrada) obliga a resolver de nuevo.
 */
export async function refreshAuthz(root: string, previous: AuthzMode, options: AuthzOptions = {}): Promise<AuthzMode> {
  if (previous.mode === 'enforced') {
    const doc = await readRegistry(previous.commonDir);
    const last = doc?.entries.at(-1);
    if (doc && last && doc.entries.length === previous.state.seq && entryDigest(last) === previous.state.head)
      return previous;
  }
  return resolveAuthz(root, options);
}

export interface VerifiedAuthorization {
  challenge: AuthzChallenge;
  challenge_digest: string;
  signature: string;
  signature_digest: string;
  identity: Pick<AuthzIdentity, 'id' | 'type' | 'fingerprint'>;
  level: 'L2';
  variant: 'L2a' | 'L2b';
  user_presence: boolean | null;
  user_verification: boolean | null;
}

export interface Expected {
  operation: Operation;
  subject: Subject;
  params?: Record<string, unknown>;
  /** Las operaciones de registro no se ligan a un worktree. */
  worktree?: boolean;
  /** Auto-revocación: basta con que la identidad esté activa y vigente, aunque no tenga la operación. */
  selfService?: boolean;
}

/** Verificación completa de una autorización firmada frente al estado actual (sin consumirla). */
export async function verifyAuthorization(
  mode: Extract<AuthzMode, { mode: 'enforced' }>,
  auth: SignedAuthorization,
  expected: Expected,
  options: AuthzOptions = {},
): Promise<VerifiedAuthorization> {
  const c = auth.challenge;
  const now = (options.now ?? Date.now)();
  if (c.operation !== expected.operation)
    throw new AuthorizationError('operation_mismatch', `Desafío de ${c.operation}, se esperaba ${expected.operation}`);
  if (c.repo_id !== mode.repo_id) throw new AuthorizationError('repo_mismatch', 'Desafío de otro repositorio');
  if (expected.worktree !== false && c.worktree_id !== mode.worktree_id)
    throw new AuthorizationError('worktree_mismatch', 'Desafío de otro worktree');
  if (c.profile !== mode.profile)
    throw new AuthorizationError(
      'profile_mismatch',
      `Desafío emitido con el perfil ${c.profile}; vigente ${mode.profile}`,
    );
  checkFreshness(c, now);
  const subjectDiff = diffCanonical(c.subject, expected.subject);
  if (subjectDiff.length)
    throw new AuthorizationError(
      'subject_mismatch',
      `El estado cambió desde el desafío: ${subjectDiff.join(', ')}`,
      subjectDiff,
    );
  if (expected.params) {
    const paramsDiff = diffCanonical(c.params, expected.params);
    if (paramsDiff.length)
      throw new AuthorizationError('params_mismatch', `Parámetros distintos: ${paramsDiff.join(', ')}`, paramsDiff);
  }
  const identity = mode.state.identities.get(c.authorizer.identity);
  if (!identity || identity.type !== c.authorizer.type)
    throw new AuthorizationError('identity_unknown', 'Identidad autorizadora no registrada');
  const unusable = expected.selfService
    ? identity.status !== 'active'
      ? `identity_${identity.status}`
      : identity.valid_until && now >= Date.parse(identity.valid_until)
        ? 'identity_expired'
        : null
    : identityUsable(identity, c.operation, mode.repo_id, now);
  if (unusable) throw new AuthorizationError(unusable, `${identity.id} no puede autorizar ${c.operation}`);
  if (requirement(mode.profile, c.operation).level === 'L3')
    throw new AuthorizationError('level_unavailable', 'L3 no disponible');
  const sig = await verifyWithIdentity(c, auth.signature, identity, mode.profile, options);
  return {
    challenge: c,
    challenge_digest: challengeDigest(c),
    signature: auth.signature.trim(),
    signature_digest: sha256(auth.signature.trim()),
    identity: { id: identity.id, type: identity.type, fingerprint: identity.fingerprint },
    level: 'L2',
    variant: sig.parsed.flags === null ? 'L2a' : 'L2b',
    user_presence: sig.userPresence,
    user_verification: sig.userVerification,
  };
}

/** Emite un desafío firmable y registra su nonce como pendiente. */
export async function issueChallenge(
  mode: AuthzMode,
  input: {
    operation: Operation;
    subject: Subject;
    params?: Record<string, unknown>;
    authorizer: string;
    requester: string;
    ttlSeconds?: number;
    worktree?: boolean;
    selfService?: boolean;
  },
  options: AuthzOptions = {},
): Promise<{ challenge: AuthzChallenge; path: string }> {
  if (mode.mode !== 'enforced')
    throw new AuthorizationError(
      'registry_missing',
      'Sin registro de autorización: crea el génesis con «foker auth init»',
    );
  const identity = mode.state.identities.get(input.authorizer);
  if (!identity) throw new AuthorizationError('identity_unknown', `No existe la identidad ${input.authorizer}`);
  const now = (options.now ?? Date.now)();
  const unusable = input.selfService
    ? identity.status === 'active'
      ? null
      : `identity_${identity.status}`
    : identityUsable(identity, input.operation, mode.repo_id, now);
  if (unusable) throw new AuthorizationError(unusable, `${identity.id} no puede autorizar ${input.operation}`);
  const challenge = buildChallenge({
    operation: input.operation,
    profile: mode.profile,
    repo_id: mode.repo_id,
    worktree_id: input.worktree === false ? null : mode.worktree_id,
    subject: input.subject,
    params: (input.params ?? {}) as AuthzChallenge['params'],
    requester: { actor: input.requester },
    authorizer: { identity: identity.id, type: identity.type },
    now,
    ...(input.ttlSeconds ? { ttlSeconds: input.ttlSeconds } : {}),
  });
  return { challenge, path: await recordPending(mode.commonDir, challenge) };
}

// ── Sujeto de tarea ─────────────────────────────────────────────────────────

/** Mismo hash que el ledger de TaskStore (`prev_hash`). */
export const eventHash = (event: TaskEvent) => hashCanonicalJson(JSON.stringify(event));

export interface CurrentConfig {
  policy_digest: string;
  config_digest: string;
  commands_hash: string;
}

export async function currentConfig(root: string, configPath?: string): Promise<CurrentConfig> {
  const loaded = await loadConfig(root, configPath ? { configPath } : {});
  return {
    policy_digest: canonicalDigest(loaded.policy),
    config_digest: canonicalDigest(loaded.config.validation),
    commands_hash: loaded.commandsHash,
  };
}

/**
 * Construye el sujeto de una operación de tarea a partir del ledger y la evidencia sellada, y comprueba las
 * precondiciones del perfil (evidencia sellada, aislamiento, configuración sin cambios).
 */
export async function taskSubject(
  root: string,
  task: TaskRecord,
  events: TaskEvent[],
  operation: Operation,
  profile: Profile,
  configPath?: string,
): Promise<TaskSubject> {
  // FTIE-6: una operación ajena al catálogo (desafío manipulado) se rechaza con error tipado, no TypeError.
  const spec = Object.hasOwn(OPERATION_SPECS, operation) ? OPERATION_SPECS[operation] : undefined;
  if (spec?.subject !== 'task') throw new AuthorizationError('operation_mismatch', `${operation} no es de tarea`);
  if (task.state !== spec.state)
    throw new AuthorizationError('state_mismatch', `${operation} exige ${spec.state}; la tarea está en ${task.state}`);
  const last = events[events.length - 1];
  if (!last) throw new AuthorizationError('ledger_invalid', 'Ledger vacío');
  const current = await currentConfig(root, configPath);
  const event = [...events].reverse().find((e) => e.evidence_ref);
  let evidence: TaskSubject['evidence'] = null;
  let candidate: TaskSubject['candidate'] = null;
  let digests = current;
  let protectedPaths: TaskSubject['protected'] = [];
  if (event?.evidence_ref) {
    const v1 = JSON.parse(await readFile(join(root, event.evidence_ref), 'utf8')) as TaskEvidence & {
      sealed?: { ref: string; evidence_digest: string };
    };
    if (v1.sealed) {
      const stored = await loadSealed(join(root, dirname(v1.sealed.ref)));
      if (stored.problems.length || stored.evidence.evidence_digest !== v1.sealed.evidence_digest)
        throw new AuthorizationError('evidence_invalid', `Evidencia sellada inválida: ${stored.problems.join('; ')}`);
      const s = stored.evidence;
      evidence = {
        ref: event.evidence_ref,
        digest: s.evidence_digest,
        ledger_hash: event.evidence_hash ?? null,
        revision: s.revision,
        mode: s.mode,
        integrity: s.integrity.status,
      };
      candidate = s.candidate ? { tree: s.candidate.tree, manifest_digest: s.candidate.manifest_digest } : null;
      if (s.policy && s.config)
        digests = {
          policy_digest: s.policy.digest,
          config_digest: s.config.digest,
          commands_hash: s.config.commands_hash,
        };
      protectedPaths = s.protected.map((p) => ({ path: p.path, class: p.class }));
    } else
      evidence = {
        ref: event.evidence_ref,
        digest: null,
        ledger_hash: event.evidence_hash ?? null,
        revision: null,
        mode: null,
        integrity: 'legacy',
      };
  }
  if (operation === 'task.approve' && profile !== 'legacy') {
    if (!evidence || evidence.digest === null)
      throw new AuthorizationError('evidence_unsealed', 'Aprobar exige evidencia sellada v2 del último submit');
    if (evidence.integrity !== 'sealed' || !candidate)
      throw new AuthorizationError('evidence_invalid', `Evidencia ${evidence.integrity}: no se puede aprobar`);
    if (requirement(profile, operation).isolation === 'snapshot' && evidence.mode !== 'snapshot')
      throw new AuthorizationError(
        'isolation_required',
        `El perfil ${profile} exige validación en snapshot para aprobar; la evidencia es ${evidence.mode}`,
      );
  }
  const changed = diffCanonical(digests, current);
  if (changed.length)
    throw new AuthorizationError(
      'config_changed',
      `Configuración o política cambiada desde la evidencia: ${changed.join(', ')}`,
      changed,
    );
  return {
    kind: 'task',
    task_id: task.task_id,
    attempt: task.attempt,
    state: task.state,
    state_version: eventHash(last),
    evidence,
    candidate,
    base_commit: task.baseline.git_head ?? null,
    ...digests,
    protected: protectedPaths,
  };
}
