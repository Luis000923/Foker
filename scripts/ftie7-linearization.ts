/**
 * FTIE-7.1 · Concurrencia y benchmark de la linealización L2 (A1, opción B): baseline frente a candidato.
 *
 *   pnpm build && node scripts/ftie7-linearization.ts --baseline <checkout compilado> [--reps 5] [--json out]
 *
 * Los repositorios (registro enforced, identidades y claves sintéticas en temporales) se preparan con el motor
 * del candidato; los formatos persistentes no cambian, así que el baseline opera sobre los mismos fixtures. Cada
 * competidor es un proceso Node que carga el motor de la variante y espera a una barrera de inicio común.
 * Escenarios por variante y tamaño K (2, 4, 8, 16):
 * - `uncontended`: approve L2 firmado sin competencia (latencia base).
 * - `same`: K approve firmados (desafíos distintos) sobre la misma tarea. Invariante: exactamente uno gana.
 * - `distinct`: K approve firmados, cada uno sobre su tarea en su propio worktree (registro común). Invariante:
 *   todos ganan. En el candidato se serializan en registry.lock: es el coste de la opción B.
 * - `race`: K approve sobre tareas distintas y una revocación del aprobador lanzadas a la vez. Violación de
 *   linealización: un approve aceptado cuyo evento del ledger es posterior al fin de la revocación (conservador:
 *   la ventana entre la escritura del registro y el fin de la llamada no se cuenta).
 * El tiempo de posesión de registry.lock se estima como makespan/K en `distinct` del candidato (serializado);
 * no se instrumenta el lock. Medidas locales, muestras pequeñas: indicativas, no estadísticamente concluyentes.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { builtPath, loadBuilt } from './lib/built.mjs';

const e = await loadBuilt<typeof import('../packages/engine/src/index.js')>('engine');
const admin = await loadBuilt<typeof import('../packages/engine/src/authz/admin.js')>('engine', 'authz/admin.js');
const ch = await loadBuilt<typeof import('../packages/engine/src/authz/challenge.js')>('engine', 'authz/challenge.js');
const ssh = await loadBuilt<typeof import('../packages/engine/src/authz/sshsig.js')>('engine', 'authz/sshsig.js');
const { TrustStore } = await loadBuilt<typeof import('../packages/policy/src/index.js')>('policy');
const { values } = parseArgs({
  options: {
    baseline: { type: 'string' },
    reps: { type: 'string', default: '5' },
    samples: { type: 'string', default: '15' },
    sizes: { type: 'string', default: '2,4,8,16' },
    json: { type: 'string' },
  },
});
if (!values.baseline) throw new Error('--baseline <checkout compilado del baseline> es obligatorio');
const VARIANTS = {
  baseline: pathToFileURL(resolve(values.baseline, 'packages/engine/dist/index.js')).href,
  candidate: pathToFileURL(builtPath('engine')).href,
};
const REPS = Number(values.reps);
const SAMPLES = Number(values.samples);
const SIZES = values.sizes.split(',').map(Number);

const CHILD = `
const [engineUrl, op, startAt, payload] = process.argv.slice(2);
const { TaskStore, applyRegistryChange } = await import(engineUrl);
const p = JSON.parse(payload);
while (Date.now() < Number(startAt)) {}
const t0 = performance.now();
const out = { op, ok: false, error: null, ms: 0, end: 0 };
try {
  if (op === 'approve')
    await new TaskStore(p.root, { authzBaseDir: p.base }).approve(p.id, 'cli:bench', undefined, { authorization: p.auth });
  else await applyRegistryChange(p.root, p.auth, { baseDir: p.base });
  out.ok = true;
} catch (error) {
  out.error = String(error.reason ?? error.code ?? error.message).slice(0, 80);
}
out.ms = performance.now() - t0;
out.end = Date.now();
process.stdout.write(JSON.stringify(out));
`;
const work = mkdtempSync(join(tmpdir(), 'ftie7-lin-'));
const script = join(work, 'child.mjs');
writeFileSync(script, CHILD);
const keys = join(work, 'keys');
mkdirSync(keys);
const key = (name: string) => {
  const priv = join(keys, name);
  if (!existsSync(priv)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', priv]);
  return { priv, pub: readFileSync(`${priv}.pub`, 'utf8').trim() };
};
const adminKey = key('admin');
const approverKey = key('approver');
const ident = (id: string, type: string, pub: string, operations: string[]) => ({
  id,
  type,
  public_key: pub,
  operations,
  scope: { repos: ['*'] },
  assurance: 'L2',
  key_options: { verify_required: false },
  status: 'active',
  valid_from: '2026-01-01T00:00:00Z',
  valid_until: null,
  revocation: null,
});
let signs = 0;
const sign = async (keyPath: string, challenge: object) => {
  const file = join(work, `c-${signs++}.json`);
  writeFileSync(file, ch.challengeBytes(challenge as never));
  return ssh.signFile({ keyPath, file });
};
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
let seq = 0;

type Auth = { challenge: object; signature: string };
/** Repo enforced con `worktrees` worktrees (incluido el principal), cada uno con una tarea AWAITING_APPROVAL. */
async function fixture(worktrees: number) {
  const dir = join(work, `fx-${seq++}`);
  const root = join(dir, 'main');
  const base = join(dir, 'base');
  mkdirSync(root, { recursive: true });
  mkdirSync(base);
  writeFileSync(join(dir, 'check.mjs'), 'process.exit(0);\n');
  writeFileSync(
    join(root, 'foker.config.yaml'),
    `version: 1\nvalidation:\n  isolation: { mode: snapshot }\n  profiles:\n    default: { checks: [content] }\n  checks:\n    content: { run: ["node", ${JSON.stringify(join(dir, 'check.mjs'))}], timeout_s: 60 }\n`,
  );
  writeFileSync(join(root, 'AGENTS.md'), '# Reglas\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'ftie@example.invalid');
  git(root, 'config', 'user.name', 'ftie');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  const roots = [root];
  for (let i = 1; i < worktrees; i++) {
    const wt = join(dir, `wt${i}`);
    git(root, 'worktree', 'add', '-q', '-b', `wt${i}`, wt);
    roots.push(wt);
  }
  // Trust en serie: TrustStore.approve es lectura-modificación-escritura del mismo archivo.
  for (const r of roots) await new TrustStore(base).approve(r, (await e.loadConfig(r)).commandsHash, 'bench');
  const tasks = await Promise.all(
    roots.map(async (r) => {
      const store = new e.TaskStore(r, { authzBaseDir: base });
      const t = await store.begin({ description: 'ftie7', scope: { paths: ['**'] } });
      writeFileSync(join(r, 'AGENTS.md'), '# Reglas\n- cambio\n');
      const s = await e.submitTask(r, t.task_id, { trustBaseDir: base });
      if (s.state !== 'AWAITING_APPROVAL') throw new Error(`fixture: ${s.state} ${JSON.stringify(s).slice(0, 600)}`);
      return { root: r, id: t.task_id, store };
    }),
  );
  const { challenge } = await admin.genesisChallenge(
    root,
    {
      identities: [
        ident('admin', 'policy_admin', adminKey.pub, [
          'registry.genesis',
          'registry.add',
          'registry.update',
          'registry.revoke',
          'security.level',
          'trust.grant',
        ]),
        ident('approver', 'approver', approverKey.pub, ['task.approve']),
      ],
      profile: 'standard',
      authorizer: 'admin',
      requester: 'bench',
    } as never,
    { baseDir: base },
  );
  await admin.applyRegistryChange(
    root,
    { challenge, signature: await sign(adminKey.priv, challenge) },
    { baseDir: base },
  );
  const approve = async (t: (typeof tasks)[number]): Promise<Auth> => {
    const { challenge: c } = await t.store.challenge(t.id, 'task.approve', { authorizer: 'approver', requester: 'b' });
    return { challenge: c, signature: await sign(approverKey.priv, c) };
  };
  const revoke = async (): Promise<Auth> => {
    const { challenge: c } = await admin.registryChallenge(
      root,
      { change: { op: 'revoke', identity_id: 'approver', reason: 'bench' }, authorizer: 'admin', requester: 'b' },
      { baseDir: base },
    );
    return { challenge: c, signature: await sign(adminKey.priv, c) };
  };
  return { root, base, tasks, approve, revoke };
}

type Out = { op: string; ok: boolean; error: string | null; ms: number; end: number };
function run(engine: string, jobs: { op: string; payload: object }[]): Promise<{ outs: Out[]; makespan: number }> {
  const startAt = Date.now() + 800 + jobs.length * 60;
  return new Promise((done) => {
    const outs: Out[] = [];
    let pending = jobs.length;
    for (const job of jobs) {
      const p = spawn(process.execPath, [script, engine, job.op, String(startAt), JSON.stringify(job.payload)]);
      let data = '';
      p.stdout.on('data', (d) => {
        data += d;
      });
      p.on('close', () => {
        outs.push(JSON.parse(data || '{"op":"?","ok":false,"error":"sin salida","ms":0,"end":0}'));
        if (--pending === 0) done({ outs, makespan: Math.max(...outs.map((o) => o.end)) - startAt });
      });
    }
  });
}
const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? Number(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]?.toFixed(1)) : null;
};
const stats = (xs: number[]) => ({
  n: xs.length,
  p50: pct(xs, 50),
  p95: pct(xs, 95),
  p99: pct(xs, 99),
  max: pct(xs, 100),
});

const results: Record<string, unknown>[] = [];
const violations: string[] = [];
const eventAt = async (t: { store: InstanceType<typeof e.TaskStore>; id: string }) =>
  (await t.store.ledger(t.id))
    .filter((ev) => ev.authorization)
    .map((ev) => Date.parse(ev.ts))
    .at(-1);

for (const [variant, engine] of Object.entries(VARIANTS)) {
  // Sin competencia.
  const lat: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const f = await fixture(1);
    const t = f.tasks[0] as (typeof f.tasks)[number];
    const { outs } = await run(engine, [
      { op: 'approve', payload: { root: t.root, base: f.base, id: t.id, auth: await f.approve(t) } },
    ]);
    if (!outs[0]?.ok) violations.push(`${variant} uncontended: ${outs[0]?.error}`);
    lat.push(outs[0]?.ms ?? 0);
  }
  results.push({ variant, scenario: 'uncontended', k: 1, latency_ms: stats(lat) });
  process.stderr.write(`${variant} uncontended ${JSON.stringify(stats(lat))}\n`);
  for (const k of SIZES) {
    for (const scenario of ['same', 'distinct', 'race'] as const) {
      const lats: number[] = [];
      const makespans: number[] = [];
      let accepted = 0;
      let rejected = 0;
      let linViolations = 0;
      for (let rep = 0; rep < REPS; rep++) {
        const f = await fixture(scenario === 'same' ? 1 : k);
        const jobs: { op: string; payload: object }[] = [];
        if (scenario === 'same') {
          const t = f.tasks[0] as (typeof f.tasks)[number];
          for (let i = 0; i < k; i++)
            jobs.push({ op: 'approve', payload: { root: t.root, base: f.base, id: t.id, auth: await f.approve(t) } });
        } else
          for (const t of f.tasks)
            jobs.push({ op: 'approve', payload: { root: t.root, base: f.base, id: t.id, auth: await f.approve(t) } });
        if (scenario === 'race')
          jobs.push({ op: 'revoke', payload: { root: f.root, base: f.base, auth: await f.revoke() } });
        const { outs, makespan } = await run(engine, jobs);
        makespans.push(makespan);
        const approvals = outs.filter((o) => o.op === 'approve');
        for (const o of approvals) lats.push(o.ms);
        accepted += approvals.filter((o) => o.ok).length;
        rejected += approvals.filter((o) => !o.ok).length;
        if (scenario === 'same' && approvals.filter((o) => o.ok).length !== 1)
          violations.push(`${variant} same k=${k}: ganadores=${approvals.filter((o) => o.ok).length}`);
        if (scenario === 'distinct' && approvals.some((o) => !o.ok))
          violations.push(`${variant} distinct k=${k}: ${approvals.find((o) => !o.ok)?.error}`);
        if (scenario === 'race') {
          const rv = outs.find((o) => o.op === 'revoke') as Out;
          if (!rv.ok) violations.push(`${variant} race k=${k}: revoke ${rv.error}`);
          for (const t of f.tasks) {
            const at = await eventAt(t);
            if (at !== undefined && at > rv.end) linViolations++;
          }
          for (const o of approvals)
            if (!o.ok && o.error !== 'identity_revoked') violations.push(`${variant} race k=${k}: ${o.error}`);
        }
        rmSync(join(f.root, '..'), { recursive: true, force: true });
      }
      const ops = REPS * k;
      const total = makespans.reduce((a, b) => a + b, 0);
      const row = {
        variant,
        scenario,
        k,
        reps: REPS,
        latency_ms: stats(lats),
        makespan_ms: stats(makespans),
        throughput_ops_s: Number(((ops / total) * 1000).toFixed(1)),
        accepted,
        rejected,
        ...(scenario === 'race' ? { linearization_violations: linViolations } : {}),
        ...(scenario === 'distinct' ? { est_hold_ms: Number((total / ops).toFixed(1)) } : {}),
      };
      // El candidato no debe tener ninguna aprobación posterior a una revocación confirmada; el baseline sí puede
      // tenerlas (es el defecto A1 que FTIE-7.1 corrige) y solo se informa.
      if (variant === 'candidate' && linViolations > 0)
        violations.push(`${variant} race k=${k}: ${linViolations} aprobaciones tras la revocación`);
      results.push(row);
      process.stderr.write(`${JSON.stringify(row)}\n`);
    }
  }
}

const report = {
  generated_at: new Date().toISOString(),
  machine: { cpus: cpus().length, node: process.version, platform: process.platform, tmp: tmpdir() },
  reps: REPS,
  samples: SAMPLES,
  results,
  violations,
};
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
rmSync(work, { recursive: true, force: true });
process.stdout.write(`violaciones de invariante: ${violations.length}\n`);
for (const v of violations.slice(0, 20)) process.stdout.write(`  ${v}\n`);
if (violations.length) process.exitCode = 1;
