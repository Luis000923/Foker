/**
 * FTIE-6 · Inyección de fallos en entornos aislados (SIGKILL real en un proceso hijo).
 *
 *   pnpm build && node scripts/ftie6-faults.ts [--runs 10] [--minor 3] [--timed 20] [--seed 6006] [--json out]
 *
 * Escenarios:
 * - Puntos nombrados: cada operación × cada punto de `faultPoint` (13). `--runs` repeticiones en los puntos
 *   críticos (journal, commit, authz) y `--minor` en durable/lock. Un punto que la operación no alcanza se
 *   cuenta como «no alcanzado», no como superado.
 * - Kills temporizados: SIGKILL tras un retardo aleatorio con semilla entre 0 y la duración medida de la
 *   operación. Cubre posiciones sin punto nombrado.
 * Tras cada interrupción: `recover` dos veces y comprobación de invariantes (ledger íntegro, sin journal
 * pendiente, recuperación idempotente, estado ∈ {origen, destino}, sin duplicados, commit ⇔ COMPLETED con
 * nota verificable, marcador de nonce resuelto y sin doble consumo) y reintento de la operación.
 * Solo repositorios, trust y desafíos sintéticos en temporales. No usa privilegios.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { builtPath, loadBuilt } from './lib/built.mjs';

// Node ejecuta el .ts directamente; el import estático `.js` solo vale para el typecheck.
const { rng } = (await import(
  new URL('./lib/ftie6-pbt.ts', import.meta.url).href
)) as typeof import('./lib/ftie6-pbt.js');
type Engine = typeof import('../packages/engine/src/index.js');
const e = await loadBuilt<Engine>('engine');
const replay = await loadBuilt<typeof import('../packages/engine/src/authz/replay.js')>('engine', 'authz/replay.js');
const challengeMod = await loadBuilt<typeof import('../packages/engine/src/authz/challenge.js')>(
  'engine',
  'authz/challenge.js',
);
const { TrustStore } = await loadBuilt<typeof import('../packages/policy/src/index.js')>('policy');

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '10' },
    minor: { type: 'string', default: '3' },
    timed: { type: 'string', default: '20' },
    seed: { type: 'string', default: '6006' },
    only: { type: 'string' },
    json: { type: 'string' },
  },
});

const POINTS = [
  'task.after-intent',
  'task.after-append',
  'task.after-record',
  'task.after-anchor',
  'commit.after-commit-tree',
  'commit.after-note',
  'commit.after-update-ref',
  'authz.after-marker',
  'authz.after-apply',
  'durable.before-sync',
  'durable.before-rename',
  'durable.after-rename',
  'lock.acquired',
];
const CRITICAL = (p: string) => /^(task|commit|authz)\./.test(p);
/** Operación, estado de partida, estados finales admitidos. */
const OPS = {
  // VALIDATING interrumpido: `recover` no lo toca; el siguiente submit lo recupera bajo lock (FTIE-2).
  'submit-approval': { from: 'RUNNING', to: ['RUNNING', 'VALIDATING', 'AWAITING_APPROVAL'] },
  'submit-validated': { from: 'RUNNING', to: ['RUNNING', 'VALIDATING', 'VALIDATED'] },
  approve: { from: 'AWAITING_APPROVAL', to: ['AWAITING_APPROVAL', 'COMPLETED'] },
  'approve-commit': { from: 'AWAITING_APPROVAL', to: ['AWAITING_APPROVAL', 'APPROVED'] },
  'commit-validated': { from: 'VALIDATED', to: ['VALIDATED', 'COMPLETED'] },
  'commit-approved': { from: 'APPROVED', to: ['APPROVED', 'COMPLETED'] },
  reject: { from: 'AWAITING_APPROVAL', to: ['AWAITING_APPROVAL', 'REJECTED', 'RUNNING', 'FAILED'] },
  cancel: { from: 'RUNNING', to: ['RUNNING', 'CANCELLED'] },
  consume: { from: '-', to: ['-'] },
} as const;
type Op = keyof typeof OPS;

const CHILD = `
const [engineUrl, replayUrl, op, root, id, trust, extra] = process.argv.slice(2);
const { TaskStore, submitTask } = await import(engineUrl);
const { consume } = await import(replayUrl);
const store = new TaskStore(root);
try {
  if (op.startsWith('submit')) await submitTask(root, id, { trustBaseDir: trust });
  else if (op.startsWith('approve')) await store.approve(id, 'cli:faults');
  else if (op.startsWith('commit')) await store.commit(id, { message: 'faults' });
  else if (op === 'reject') await store.reject(id, 'cli:faults');
  else if (op === 'cancel') await store.cancel(id);
  else if (op === 'consume') await consume(id, JSON.parse(extra), 'sig', 'signer', async () => {});
  process.stdout.write('ok');
} catch (error) {
  process.stdout.write('error:' + (error.reason ?? error.code ?? error.message));
}
`;
const work = mkdtempSync(join(tmpdir(), 'ftie6-faults-'));
const script = join(work, 'child.mjs');
writeFileSync(script, CHILD);
const engineUrl = pathToFileURL(builtPath('engine')).href;
const replayUrl = pathToFileURL(builtPath('engine', 'authz/replay.js')).href;

function child(args: string[], fault?: string, killAfterMs?: number) {
  return new Promise<{ out: string; signal: NodeJS.Signals | null; ms: number }>((resolve) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, [script, engineUrl, replayUrl, ...args], {
      env: { ...process.env, ...(fault ? { FOKER_FAULT_INJECT: fault } : {}) },
    });
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
    });
    const timer = killAfterMs === undefined ? null : setTimeout(() => p.kill('SIGKILL'), killAfterMs);
    p.on('close', (_c, signal) => {
      if (timer) clearTimeout(timer);
      resolve({ out, signal, ms: Date.now() - t0 });
    });
  });
}

async function fixture(op: Op) {
  const root = mkdtempSync(join(work, 'repo-'));
  const trust = mkdtempSync(join(work, 'trust-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write(
    'foker.config.yaml',
    'version: 1\nvalidation:\n  profiles:\n    default: { checks: [s] }\n  checks:\n    s: { builtin: secret-scan }\npolicy:\n  approval_required:\n    paths: ["docs/**"]\n',
  );
  write('.gitignore', '.foker/\n');
  write('docs/a.md', 'a\n');
  write('src/a.ts', 'export const a = 0;\n');
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'ftie@example.invalid');
  git('config', 'user.name', 'ftie');
  git('config', 'commit.gpgsign', 'false');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  await new TrustStore(trust).approve(root, (await e.loadConfig(root)).commandsHash, 'faults');
  const store = new e.TaskStore(root);
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  if (op === 'consume') {
    const challenge = { schema: 'synthetic', operation: 'trust.grant', nonce: `${Math.random()}` };
    // biome-ignore lint/suspicious/noExplicitAny: desafío sintético mínimo (como ftie5.test.ts).
    await replay.recordPending(common, challenge as any);
    return { root, trust, git, store, common, id: common, challenge, write };
  }
  const commit =
    op === 'submit-validated' || op === 'commit-validated' || op === 'approve-commit' || op === 'commit-approved';
  const { task_id: id } = await store.begin({ description: 'faults', scope: { paths: ['**'] } }, undefined, {
    commit_required: commit,
  });
  const approval = !['submit-validated', 'commit-validated', 'cancel'].includes(op);
  write(approval ? 'docs/a.md' : 'src/a.ts', `cambio ${id}\n`);
  if (!op.startsWith('submit') && op !== 'cancel') await e.submitTask(root, id, { trustBaseDir: trust });
  if (op === 'commit-approved') await store.approve(id, 'cli:faults');
  return { root, trust, git, store, common, id, challenge: null, write };
}

type Fx = Awaited<ReturnType<typeof fixture>>;
async function check(op: Op, fx: Fx, headBefore: string): Promise<string[]> {
  const bad: string[] = [];
  const first = await e.recoverRepository(fx.root, fx.store);
  const refs = fx.git('for-each-ref', '--format=%(refname) %(objectname)');
  const second = await e.recoverRepository(fx.root, fx.store);
  // FTIE-5 §7 [P]: un consumo sin tarea (trust.*, registry.*) cortado queda gastado e indeterminado y se
  // informa como human_required en cada recover. Es la única excepción admitida.
  const orphan = (h: string) => op === 'consume' && h.includes('sin tarea verificable');
  const human = first.human_required.filter((h) => !orphan(h));
  if (human.length) bad.push(`human_required: ${human.join('; ')}`);
  if (
    second.tasks.some((t) => t.journal !== 'none' || t.commit !== 'none') ||
    second.human_required.some((h) => !orphan(h)) ||
    (second.authorizations.length && op !== 'consume')
  )
    bad.push('recover no idempotente');
  if (fx.git('for-each-ref', '--format=%(refname) %(objectname)') !== refs) bad.push('recover 2 cambió refs');
  try {
    fx.git('fsck', '--no-dangling', '--no-progress');
  } catch {
    bad.push('git fsck falla');
  }
  if (op === 'consume') {
    const digest = challengeMod.challengeDigest(fx.challenge as never);
    const marker = await replay.readMarker(fx.common, digest);
    if (marker?.status === 'consuming' && !first.human_required.some(orphan))
      bad.push('marcador consuming sin resolver ni informar');
    let applied = 0;
    const retry = await replay
      .consume(fx.common, fx.challenge as never, 'sig', 'signer', async () => {
        applied++;
      })
      .then(
        () => 'ok',
        (x: { reason?: string }) => x.reason ?? 'error',
      );
    if (marker && retry === 'ok') bad.push(`reconsumo aceptado con marcador ${marker.status}`);
    if (!marker && retry !== 'ok') bad.push(`sin marcador y reconsumo rechazado (${retry})`);
    if (applied > 1) bad.push('doble aplicación');
    return bad;
  }
  const id = fx.id;
  if (existsSync(join(fx.root, '.foker/tasks', `${id}.txn.json`))) bad.push('journal pendiente');
  if (!(await fx.store.verifyLedger(id))) bad.push('ledger roto');
  const task = await fx.store.inspect(id);
  const allowed: readonly string[] = OPS[op].to;
  if (!allowed.includes(task.state)) bad.push(`estado ${task.state} fuera de ${allowed.join('|')}`);
  const events = await fx.store.ledger(id);
  if (events.at(-1)?.to !== task.state) bad.push('último evento ≠ estado');
  const head = fx.git('rev-parse', 'HEAD');
  const committed = head !== headBefore;
  if (committed !== (task.state === 'COMPLETED' && op.startsWith('commit')))
    bad.push(`HEAD ${committed ? 'avanzó' : 'no avanzó'} con estado ${task.state}`);
  if (committed) {
    const v = await e.verifyCommit(fx.root, 'HEAD', {});
    if (v.status === 'failed' || v.checks.find((c) => c.name === 'evidence')?.status !== 'pass')
      bad.push(`commit no verificable: ${v.status}`);
  }
  // Reintento: la operación converge al destino sin duplicados.
  if (task.state === OPS[op].from || (op.startsWith('submit') && task.state === 'VALIDATING')) {
    const r = await child([op, fx.root, id, fx.trust]);
    if (!r.out.startsWith('ok')) bad.push(`reintento falla: ${r.out}`);
  }
  const final = await fx.store.inspect(id);
  const to = OPS[op].to[OPS[op].to.length - 1] as string;
  if (op !== 'reject' && final.state !== to) bad.push(`tras reintento ${final.state} ≠ ${to}`);
  const counts = new Map<string, number>();
  for (const ev of await fx.store.ledger(id)) counts.set(ev.to ?? '', (counts.get(ev.to ?? '') ?? 0) + 1);
  if ((counts.get('COMPLETED') ?? 0) > 1) bad.push('COMPLETED duplicado');
  if (op.startsWith('commit') && fx.git('rev-list', '--count', `${headBefore}..HEAD`) !== '1')
    bad.push('número de commits ≠ 1');
  return bad;
}

const results: { op: Op; point: string; run: number; reached: boolean; violations: string[]; ms: number }[] = [];
const t0 = Date.now();
async function scenario(op: Op, point: string, run: number, killAfterMs?: number) {
  const fx = await fixture(op);
  const headBefore = fx.git('rev-parse', 'HEAD');
  const args =
    op === 'consume'
      ? [op, fx.root, fx.common, fx.trust, JSON.stringify(fx.challenge)]
      : [op, fx.root, fx.id, fx.trust];
  const r = await child(args, killAfterMs === undefined ? point : undefined, killAfterMs);
  const reached = r.signal === 'SIGKILL';
  const violations = await check(op, fx, headBefore).catch((x: Error) => [`excepción: ${x.message.slice(0, 200)}`]);
  results.push({ op, point, run, reached, violations, ms: r.ms });
  if (violations.length) console.error(`${op} @ ${point} #${run}: ${violations.join(' | ')}`);
  rmSync(fx.root, { recursive: true, force: true });
  rmSync(fx.trust, { recursive: true, force: true });
  return r.ms;
}

const ops = (values.only ? values.only.split(',') : Object.keys(OPS)) as Op[];
const r = rng(Number(values.seed));
for (const op of ops) {
  for (const point of POINTS) {
    const n = CRITICAL(point) ? Number(values.runs) : Number(values.minor);
    for (let i = 0; i < n; i++) {
      await scenario(op, point, i);
      if (i === 0 && !results.at(-1)?.reached) break; // No alcanzado: no repetir.
    }
  }
  // Duración de referencia sin fallo y kills temporizados con semilla.
  const ref = await scenario(op, 'none', 0, 600_000);
  for (let i = 0; i < Number(values.timed); i++) await scenario(op, 'timed', i, Math.floor(r.next() * ref));
  console.error(`${op}: ${results.filter((x) => x.op === op).length} ejecuciones`);
}

const named = results.filter((x) => x.point !== 'timed' && x.point !== 'none');
const scenarios = new Set(named.filter((x) => x.reached).map((x) => `${x.op}@${x.point}`));
const unreached = [...new Set(named.filter((x) => !x.reached).map((x) => `${x.op}@${x.point}`))];
const timed = results.filter((x) => x.point === 'timed');
const failures = results.filter((x) => x.violations.length);
const report = {
  schema: 'foker.ftie6-faults/1',
  seed: Number(values.seed),
  runs_critical: Number(values.runs),
  runs_minor: Number(values.minor),
  executions: results.length,
  named_scenarios_reached: scenarios.size,
  named_unreached: unreached,
  timed: { executions: timed.length, killed: timed.filter((x) => x.reached).length },
  ms: Date.now() - t0,
  failures,
  per_scenario: Object.fromEntries(
    [...scenarios].map((s) => [s, named.filter((x) => `${x.op}@${x.point}` === s && x.reached).length]),
  ),
};
console.log(
  `ejecuciones ${results.length} · escenarios nombrados alcanzados ${scenarios.size} · no alcanzados ${unreached.length} · temporizados ${timed.length} (${report.timed.killed} interrumpidos) · violaciones ${failures.length} · ${Math.round(report.ms / 1000)} s`,
);
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
rmSync(work, { recursive: true, force: true });
process.exitCode = failures.length ? 1 : 0;
