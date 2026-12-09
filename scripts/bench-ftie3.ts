/**
 * FTIE-3 · Benchmark del Trusted Identity Engine. Mide solo tiempo de procesamiento (sin tiempo humano):
 * generación y serialización de desafíos, verificación SSHSIG (ssh-keygen -Y verify), persistencia de
 * pendientes y consumo, reproducción del registro, detección de replay, CPU, RAM y almacenamiento.
 * Claves sintéticas en un temporal. No ejecuta modelos.
 * Uso: node --experimental-strip-types scripts/bench-ftie3.ts [--json salida.json] [--n 50]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const repo = resolve(import.meta.dirname, '..');
// biome-ignore lint/suspicious/noExplicitAny: script de medición sobre el build
const e: any = await import(join(repo, 'packages/engine/dist/index.js'));
const { values } = parseArgs({ options: { json: { type: 'string' }, n: { type: 'string', default: '50' } } });
const N = Number(values.n);

const work = mkdtempSync(join(tmpdir(), 'ftie3-bench-'));
const root = join(work, 'repo');
mkdirSync(root);
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, stdio: 'pipe' });
git('init', '-q', '-b', 'main');
writeFileSync(
  join(root, 'foker.config.yaml'),
  'version: 1\nvalidation:\n  profiles:\n    default: { checks: [s] }\n  checks:\n    s: { builtin: secret-scan }\n',
);
git('-c', 'user.email=b@example.invalid', '-c', 'user.name=b', 'add', '-A');
git('-c', 'user.email=b@example.invalid', '-c', 'user.name=b', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'b');
const base = join(work, 'cfg');
const key = join(work, 'admin');
execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'admin', '-f', key]);
const pub = readFileSync(`${key}.pub`, 'utf8').trim();
const identity = {
  id: 'admin',
  type: 'policy_admin',
  public_key: pub,
  operations: [
    'registry.genesis',
    'registry.add',
    'registry.update',
    'registry.revoke',
    'security.level',
    'trust.grant',
  ],
  scope: { repos: ['*'] },
  assurance: 'L2',
  key_options: { verify_required: false },
  status: 'active',
  valid_from: '2026-01-01T00:00:00Z',
  valid_until: null,
  revocation: null,
};

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] as number;
  return {
    n: s.length,
    p50_ms: +q(0.5).toFixed(3),
    p95_ms: +q(0.95).toFixed(3),
    max_ms: +(s.at(-1) as number).toFixed(3),
  };
};
async function time(f: () => unknown, n = N) {
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    await f();
    xs.push(performance.now() - t);
  }
  return stats(xs);
}
const du = (dir: string): number => {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    total += st.isDirectory() ? du(p) : st.size;
  }
  return total;
};

const cpu0 = process.cpuUsage();
const t0 = performance.now();
const g = await e.genesisChallenge(
  root,
  { identities: [identity], profile: 'standard', authorizer: 'admin', requester: 'bench' },
  { baseDir: base },
);
const gfile = join(work, 'g.json');
writeFileSync(gfile, e.challengeBytes(g.challenge));
await e.applyRegistryChange(
  root,
  { challenge: g.challenge, signature: await e.signFile({ keyPath: key, file: gfile }) },
  { baseDir: base },
);
const genesisMs = performance.now() - t0;
const mode = await e.resolveAuthz(root, { baseDir: base });

const subject = { kind: 'registry', registry_head: mode.state.head, seq: mode.state.seq };
const mk = () =>
  e.buildChallenge({
    operation: 'trust.grant',
    profile: 'standard',
    repo_id: mode.repo_id,
    worktree_id: mode.worktree_id,
    subject,
    requester: { actor: 'bench' },
    authorizer: { identity: 'admin', type: 'policy_admin' },
    now: Date.now(),
  });
const sample = mk();
const bytes = e.challengeBytes(sample);
const sfile = join(work, 's.json');
writeFileSync(sfile, bytes);
const sig = await e.signFile({ keyPath: key, file: sfile });

const results = {
  genesis_ms: +genesisMs.toFixed(1),
  challenge_build: await time(mk, N * 10),
  challenge_serialize: await time(() => e.challengeBytes(sample), N * 10),
  challenge_parse: await time(() => e.parseChallenge(bytes.toString()), N * 10),
  signature_verify: await time(() =>
    e.verifySignature({ message: bytes, signature: sig, principal: 'admin', publicKey: pub }),
  ),
  identity_validate: await time(() => e.validateIdentity(identity), N * 10),
  registry_resolve: await time(() => e.resolveAuthz(root, { baseDir: base })),
  pending_persist: await time(() => e.recordPending(mode.commonDir, mk())),
  consume: await time(async () => {
    const c = mk();
    await e.recordPending(mode.commonDir, c);
    await e.consume(mode.commonDir, c, sig, 'admin', async () => null);
  }),
  replay_detect: await (async () => {
    const c = mk();
    await e.recordPending(mode.commonDir, c);
    await e.consume(mode.commonDir, c, sig, 'admin', async () => null);
    return time(async () => {
      try {
        await e.consume(mode.commonDir, c, sig, 'admin', async () => null);
        throw new Error('replay no detectado');
      } catch (err) {
        if ((err as { reason?: string }).reason !== 'replay') throw err;
      }
    });
  })(),
};
const cpu = process.cpuUsage(cpu0);
const authzDir = join(mode.commonDir, 'foker', 'authz');
const report = {
  schema: 'foker.bench.ftie3/1',
  node: process.version,
  openssh: (await e.sshCapabilities()).version,
  n: N,
  note: 'Solo procesamiento. El tiempo humano (leer el resumen, tocar la llave, teclear la passphrase) no se mide.',
  ...results,
  cpu_user_ms: Math.round(cpu.user / 1000),
  cpu_system_ms: Math.round(cpu.system / 1000),
  rss_mb: +(process.memoryUsage().rss / 2 ** 20).toFixed(1),
  storage: {
    challenge_bytes: bytes.length,
    signature_bytes: Buffer.byteLength(sig),
    registry_bytes: statSync(join(authzDir, 'registry.json')).size,
    authz_dir_bytes: du(authzDir),
    consumed_markers: readdirSync(join(authzDir, 'consumed')).length,
  },
  output_tokens: { describe_challenge: Math.ceil((Buffer.byteLength(e.describeChallenge(sample)) * 5) / 16) },
};
console.log(JSON.stringify(report, null, 2));
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
rmSync(work, { recursive: true, force: true });
