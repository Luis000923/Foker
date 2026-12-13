/**
 * FTIE-3 · Trust Authorization (R7).
 *
 * - Legacy (sin registro): `TrustStore` como antes; la entrada dice quién la declaró, no lo prueba.
 * - Enforced: la entrada `foker.trust/2` guarda el desafío `trust.grant` y su firma. La verificación ocurre
 *   al **leer**: una entrada escrita por API sin firma, con firma de otra raíz o configuración, o de una
 *   identidad revocada, no concede confianza. Así no importa quién pueda escribir `trust.json`.
 * - Ligada a raíz real, repositorio, worktree, hash de comandos, digest de la configuración de validación
 *   y digest de la política efectiva: cambiar cualquier comando o la política invalida la confianza.
 */
import { realpath } from 'node:fs/promises';
import { type TrustEntry, TrustStore } from '@foker/policy';
import { loadConfig } from '../config.js';
import { canonicalDigest } from '../integrity/canonical.js';
import {
  type AuthzMode,
  type AuthzOptions,
  issueChallenge,
  refreshAuthz,
  resolveAuthz,
  type VerifiedAuthorization,
  verifyAuthorization,
} from './authority.js';
import { type AuthzChallenge, diffCanonical, type SignedAuthorization, type TrustSubject } from './challenge.js';
import { AuthorizationError } from './model.js';
import { identityUsable, verifyWithIdentity, withRegistryLock } from './registry.js';
import { consume } from './replay.js';

export const TRUST_SCHEMA_V2 = 'foker.trust/2';

export interface TrustEntryV2 extends TrustEntry {
  schema: typeof TRUST_SCHEMA_V2;
  repo_id: string;
  worktree_id: string;
  config_digest: string;
  policy_digest: string;
  identity: string;
  assurance: 'L2';
  variant: 'L2a' | 'L2b';
  authorization: { challenge: AuthzChallenge; signature: string };
}

export async function trustSubject(root: string, configPath?: string): Promise<TrustSubject> {
  const loaded = await loadConfig(root, configPath ? { configPath } : {});
  return {
    kind: 'trust',
    root_realpath: await realpath(root),
    commands_hash: loaded.commandsHash,
    config_digest: canonicalDigest(loaded.config.validation),
    policy_digest: canonicalDigest(loaded.policy),
    commands: Object.keys(loaded.config.validation.checks).sort(),
  };
}

export interface TrustOptions extends AuthzOptions {
  /** Base de `trust.json`; también de las anclas si no se da `baseDir`. */
  trustBaseDir?: string;
}
const withBase = (o: TrustOptions): TrustOptions => ({
  ...o,
  ...((o.baseDir ?? o.trustBaseDir) ? { baseDir: o.baseDir ?? o.trustBaseDir } : {}),
});

/** Emite el desafío `trust.grant` para la configuración actual. */
export async function trustChallenge(
  root: string,
  input: { authorizer: string; requester: string; ttlSeconds?: number },
  options: TrustOptions = {},
) {
  const mode = await resolveAuthz(root, withBase(options));
  return issueChallenge(
    mode,
    { operation: 'trust.grant', subject: await trustSubject(root, options.configPath), ...input },
    options,
  );
}

/** Concede confianza con una autorización firmada (modo enforced). */
export async function grantTrust(
  root: string,
  auth: SignedAuthorization,
  options: TrustOptions = {},
): Promise<{ entry: TrustEntryV2; verified: VerifiedAuthorization }> {
  const first = await resolveAuthz(root, withBase(options));
  if (first.mode !== 'enforced')
    throw new AuthorizationError('registry_missing', 'Sin registro: usa «foker trust» interactivo (L1)');
  // FTIE-7.1: lectura de confianza, verificación y consumo bajo registry.lock (linealizados con la revocación).
  return withRegistryLock(first.commonDir, async () => {
    const mode = await refreshAuthz(root, first, withBase(options));
    if (mode.mode !== 'enforced')
      throw new AuthorizationError('registry_missing', 'El registro desapareció antes de consumir');
    const subject = await trustSubject(root, options.configPath);
    const verified = await verifyAuthorization(mode, auth, { operation: 'trust.grant', subject }, options);
    const entry: TrustEntryV2 = {
      schema: TRUST_SCHEMA_V2,
      root_realpath: subject.root_realpath,
      commands_hash: subject.commands_hash,
      approved_at: new Date((options.now ?? Date.now)()).toISOString(),
      approved_by: `id:${verified.identity.id}`,
      repo_id: mode.repo_id,
      worktree_id: mode.worktree_id,
      config_digest: subject.config_digest,
      policy_digest: subject.policy_digest,
      identity: verified.identity.id,
      assurance: 'L2',
      variant: verified.variant,
      authorization: { challenge: verified.challenge, signature: verified.signature },
    };
    await consume(mode.commonDir, verified.challenge, verified.signature, verified.identity.id, () =>
      new TrustStore(options.trustBaseDir).put(entry),
    );
    return { entry, verified };
  });
}

export interface TrustState {
  trusted: boolean;
  mode: AuthzMode['mode'];
  assurance: 'L1' | 'L2' | null;
  identity: string | null;
  reason: string | null;
}

/**
 * ¿Está confiado el workspace para estos comandos? En enforced verifica la firma de la entrada y que la
 * identidad siga activa (una revocación retira la confianza).
 */
export async function trustState(
  root: string,
  commandsHash: string,
  options: TrustOptions & { mode?: AuthzMode } = {},
): Promise<TrustState> {
  const mode = options.mode ?? (await resolveAuthz(root, withBase(options)));
  const store = new TrustStore(options.trustBaseDir);
  if (mode.mode === 'legacy') {
    const trusted = await store.isTrusted(root, commandsHash);
    return {
      trusted,
      mode: 'legacy',
      assurance: trusted ? 'L1' : null,
      identity: null,
      reason: trusted ? null : 'untrusted',
    };
  }
  const canonical = await realpath(root);
  const entry = (await store.entries()).find((e) => e.root_realpath === canonical) as Partial<TrustEntryV2> | undefined;
  const deny = (reason: string): TrustState => ({
    trusted: false,
    mode: 'enforced',
    assurance: null,
    identity: null,
    reason,
  });
  if (!entry) return deny('untrusted');
  if (entry.schema !== TRUST_SCHEMA_V2 || !entry.authorization) return deny('trust_unsigned');
  if (entry.commands_hash !== commandsHash) return deny('commands_changed');
  try {
    const c = entry.authorization.challenge;
    const subject = await trustSubject(root, options.configPath);
    if (subject.commands_hash !== commandsHash) return deny('commands_changed');
    if (c.operation !== 'trust.grant' || c.repo_id !== mode.repo_id || c.worktree_id !== mode.worktree_id)
      return deny('trust_foreign');
    if (diffCanonical(c.subject, subject).length) return deny('config_changed');
    const identity = mode.state.identities.get(c.authorizer.identity);
    if (!identity) return deny('identity_unknown');
    const unusable = identityUsable(identity, 'trust.grant', mode.repo_id, (options.now ?? Date.now)());
    if (unusable) return deny(unusable);
    // La caducidad del desafío limita su consumo, no la vigencia de la confianza concedida.
    await verifyWithIdentity(c, entry.authorization.signature, identity, mode.profile, options);
    return { trusted: true, mode: 'enforced', assurance: 'L2', identity: identity.id, reason: null };
  } catch (error) {
    return deny(error instanceof AuthorizationError ? error.reason : 'trust_invalid');
  }
}

/** Opciones de trust a partir de las de un consumidor (gates, exec, MCP). */
export function trustOptions(o: { trustBaseDir?: string | undefined; configPath?: string | undefined }): TrustOptions {
  return {
    ...(o.trustBaseDir ? { trustBaseDir: o.trustBaseDir } : {}),
    ...(o.configPath ? { configPath: o.configPath } : {}),
  };
}

/** Sustituto de `TrustStore.isTrusted` para los consumidores (gates, exec, MCP). */
export async function isTrustedAuthorized(
  root: string,
  commandsHash: string,
  options: TrustOptions = {},
): Promise<boolean> {
  return (await trustState(root, commandsHash, options)).trusted;
}
