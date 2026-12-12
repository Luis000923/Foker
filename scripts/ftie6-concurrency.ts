/**
 * FTIE-6 · Concurrencia multiproceso con 2, 4, 8 y 16 competidores.
 *
 *   pnpm build && node scripts/ftie6-concurrency.ts [--reps 10] [--lock-iters 40] [--json out]
 *
 * Cada competidor es un proceso Node que espera a una barrera de inicio común (reloj de pared) y ejecuta:
 * - `approve`: todos aprueban la misma tarea AWAITING_APPROVAL. Invariante: exactamente uno gana; el ledger
 *   tiene un único COMPLETED.
 * - `commit`: todos commitean la misma tarea VALIDATED. Invariante: un único commit, tarea COMPLETED, ledger
 *   íntegro y `commit verify` en `verified`. (Tareas distintas en un mismo worktree no son concurrentes por
 *   diseño: el Baseline Integrity Gate rechaza los cambios ajenos al alcance.)
 * - `consume`: todos consumen el mismo nonce. Invariante: exactamente un consumo.
 * - `lock`: contención pura del lock de una tarea (adquirir, 1 ms de sección crítica, liberar), `--lock-iters`
 *   veces cada uno. Invariante: exclusión mutua (contador de solapes 0). Se mide la espera (p50/p95/p99/max)
 *   como indicador de inanición: el backoff es aleatorio y sin FIFO (FTIE-5), así que la cota es `waitMs`.
 * Latencias por operación y proceso desde la barrera. Medidas locales: dependen de la máquina y del disco.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { builtPath, loadBuilt } from './lib/built.mjs';

const e = await loadBuilt<typeof import('../packages/engine/src/index.js')>('engine');
const replay = await loadBuilt<typeof import('../packages/engine/src/authz/replay.js')>('engine', 'authz/replay.js');
const { TrustStore } = await loadBuilt<typeof import('../packages/policy/src/index.js')>('policy');
const { values } = parseArgs({
  options: {
    reps: { type: 'string', default: '10' },
    'lock-iters': { type: 'string', default: '40' },
    sizes: { type: 'string', default: '2,4,8,16' },
    json: { type: 'string' },
  },
});

const CHILD = `
const [engineUrl, replayUrl, storageUrl, op, root, id, startAt, extra] = process.argv.slice(2);
const { TaskStore } = await import(engineUrl);
const { consume } = await import(replayUrl);
const { acquireLock } = await import(storageUrl);
const { appendFileSync, readFileSync, writeFileSync } = await import('node:fs');
while (Date.now() < Number(startAt)) {}
const t0 = performance.now();
const out = { op, ok: 0, errors: {}, ms: 0, waits: [] };
try {
  if (op === 'approve') await new TaskStore(root).approve(id, 'cli:conc');
  else if (op === 'commit') await new TaskStore(root).commit(id, { message: 'conc' });
  else if (op === 'consume') await consume(id, JSON.parse(extra), 'sig', 'signer', async () => {});
  else if (op === 'lock') {
    const [lockPath, counter, iters] = JSON.parse(extra);
    for (let i = 0; i < iters; i++) {
      const w = performance.now();
      const held = await acquireLock(lockPath, { waitMs: 10000 });
      out.waits.push(performance.now() - w);
      const inside = Number(readFileSync(counter, 'utf8')) + 1;
      writeFileSync(counter, String(inside));
      if (inside !== 1) appendFileSync(counter + '.overlap', 'x');
      const until = performance.now() + 1;
      while (performance.now() < until) {}
      writeFileSync(counter, String(Number(readFileSync(counter, 'utf8')) - 1));
      await held.release();
    }
  }
  out.ok = 1;
} catch (error) {
  const k = error.reason ?? error.code ?? String(error.message).slice(0, 60);
  out.errors[k] = (out.errors[k] ?? 0) + 1;
}
out.ms = performance.now() - t0;
process.stdout.write(JSON.stringify(out));
`;
const work = mkdtempSync(join(tmpdir(), 'ftie6-conc-'));
const script = join(work, 'child.mjs');
writeFileSync(script, CHILD);
const urls = [
  pathToFileURL(builtPath('engine')).href,
  pathToFileURL(builtPath('engine', 'authz/replay.js')).href,
  pathToFileURL(builtPath('engine', 'tasks/storage.js')).href,
];
interface Out {
  op: string;
  ok: number;
  errors: Record<string, number>;
  ms: number;
  waits: number[];
}
const run = (args: string[]) =>
  new Promise<Out>((resolve) => {
    const p = spawn(process.execPath, [script, ...urls, ...args]);
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
    });
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('close', () => resolve(JSON.parse(out || '{"ok":0,"errors":{"crash":1},"ms":0,"waits":[]}') as Out));
  });
const many = (n: number, args: (i: number) => string[]) => {
  // Barrera: margen para que arranquen todos los procesos antes de empezar.
  const startAt = String(Date.now() + 400 + n * 40);
  return Promise.all(Array.from({ length: n }, (_, i) => run(args(i).toSpliced(3, 0, startAt))));
};

async function fixture() {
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
  for (let i = 0; i < 16; i++) write(`src/f${i}.ts`, `export const v = ${i};\n`);
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'ftie@example.invalid');
  git('config', 'user.name', 'ftie');
  git('config', 'commit.gpgsign', 'false');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  await new TrustStore(trust).approve(root, (await e.loadConfig(root)).commandsHash, 'conc');
  const store = new e.TaskStore(root, { maxActive: 64 });
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  return { root, trust, git, write, store, common };
}

const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? +(s[Math.min(s.length - 1, Math.floor(p * s.length))] as number).toFixed(1) : 0;
};
const stats = (xs: number[]) => ({ n: xs.length, p50: q(xs, 0.5), p95: q(xs, 0.95), p99: q(xs, 0.99), max: q(xs, 1) });
const merge = (outs: Out[]) => {
  const errors: Record<string, number> = {};
  for (const o of outs) for (const [k, v] of Object.entries(o.errors)) errors[k] = (errors[k] ?? 0) + v;
  return errors;
};

const report: Record<string, unknown> = { schema: 'foker.ftie6-concurrency/1', cpus: cpus().length, sizes: {} };
const violations: string[] = [];
const reps = Number(values.reps);
for (const n of values.sizes.split(',').map(Number)) {
  const row: Record<string, unknown> = {};
  // approve: misma tarea.
  {
    const lat: number[] = [];
    const outs: Out[] = [];
    let wall = 0;
    for (let r = 0; r < reps; r++) {
      const fx = await fixture();
      const { task_id: id } = await fx.store.begin({ description: 'c', scope: { paths: ['**'] } });
      fx.write('docs/a.md', 'cambio\n');
      await e.submitTask(fx.root, id, { trustBaseDir: fx.trust });
      const t = Date.now();
      const res = await many(n, () => ['approve', fx.root, id]);
      wall += Date.now() - t;
      outs.push(...res);
      lat.push(...res.map((x) => x.ms));
      const wins = res.filter((x) => x.ok).length;
      const completed = (await fx.store.ledger(id)).filter((ev) => ev.to === 'COMPLETED').length;
      if (wins !== 1 || completed !== 1) violations.push(`approve n=${n}: ganadores ${wins}, COMPLETED ${completed}`);
      if (!(await fx.store.verifyLedger(id))) violations.push(`approve n=${n}: ledger roto`);
      rmSync(fx.root, { recursive: true, force: true });
    }
    row['approve_same_task'] = { latency_ms: stats(lat), errors: merge(outs), wall_ms_avg: Math.round(wall / reps) };
  }
  // commit: misma tarea VALIDATED (las tareas distintas en un worktree chocan con el Baseline Integrity Gate).
  {
    const lat: number[] = [];
    const outs: Out[] = [];
    for (let r = 0; r < reps; r++) {
      const fx = await fixture();
      const { task_id: id } = await fx.store.begin({ description: 'c', scope: { paths: ['src/**'] } }, undefined, {
        commit_required: true,
      });
      fx.write('src/f0.ts', 'export const v = 100;\n');
      const s = await e.submitTask(fx.root, id, { trustBaseDir: fx.trust });
      if (s.state !== 'VALIDATED') throw new Error(`fixture commit: ${s.state}`);
      const head = fx.git('rev-parse', 'HEAD');
      const res = await many(n, () => ['commit', fx.root, id]);
      outs.push(...res);
      lat.push(...res.map((x) => x.ms));
      const ok = res.filter((x) => x.ok).length;
      const count = Number(fx.git('rev-list', '--count', `${head}..HEAD`));
      const st = (await fx.store.inspect(id)).state;
      if (ok !== 1 || count !== 1 || st !== 'COMPLETED')
        violations.push(`commit n=${n}: éxitos ${ok}, commits ${count}, estado ${st}`);
      if (!(await fx.store.verifyLedger(id))) violations.push(`commit n=${n}: ledger roto`);
      const v = await e.verifyCommit(fx.root, 'HEAD', {});
      if (v.status !== 'verified') violations.push(`commit n=${n}: verify ${v.status}`);
      rmSync(fx.root, { recursive: true, force: true });
    }
    row['commit_same_task'] = { latency_ms: stats(lat), errors: merge(outs) };
  }
  // consume: mismo nonce.
  {
    const lat: number[] = [];
    const outs: Out[] = [];
    for (let r = 0; r < reps; r++) {
      const fx = await fixture();
      const c = { schema: 'synthetic', operation: 'trust.grant', nonce: `${n}-${r}-${Math.random()}` };
      // biome-ignore lint/suspicious/noExplicitAny: desafío sintético mínimo.
      await replay.recordPending(fx.common, c as any);
      const res = await many(n, () => ['consume', fx.root, fx.common, JSON.stringify(c)]);
      outs.push(...res);
      lat.push(...res.map((x) => x.ms));
      const wins = res.filter((x) => x.ok).length;
      if (wins !== 1) violations.push(`consume n=${n}: ${wins} consumos`);
      rmSync(fx.root, { recursive: true, force: true });
    }
    row['consume_same_nonce'] = { latency_ms: stats(lat), errors: merge(outs) };
  }
  // lock: contención pura.
  {
    const fx = await fixture();
    const lockPath = join(fx.root, '.foker/tasks/conc.lock');
    const counter = join(work, `counter-${n}`);
    writeFileSync(counter, '0');
    const iters = Number(values['lock-iters']);
    const t = Date.now();
    const res = await many(n, () => ['lock', fx.root, '-', JSON.stringify([lockPath, counter, iters])]);
    const wall = Date.now() - t - (400 + n * 40);
    const waits = res.flatMap((x) => x.waits);
    const overlaps = (() => {
      try {
        return readFileSync(`${counter}.overlap`, 'utf8').length;
      } catch {
        return 0;
      }
    })();
    if (overlaps) violations.push(`lock n=${n}: ${overlaps} solapes`);
    const failed = res.filter((x) => !x.ok).length;
    if (failed) violations.push(`lock n=${n}: ${failed} procesos sin terminar (${JSON.stringify(merge(res))})`);
    row['lock_contention'] = {
      wait_ms: stats(waits),
      acquisitions: waits.length,
      throughput_per_s: +((waits.length / Math.max(wall, 1)) * 1000).toFixed(1),
      overlaps,
      errors: merge(res),
    };
    rmSync(fx.root, { recursive: true, force: true });
  }
  (report['sizes'] as Record<string, unknown>)[n] = row;
  console.error(`n=${n}: ${JSON.stringify(row)}`);
}
report['violations'] = violations;
console.log(`concurrencia · violaciones ${violations.length}${violations.length ? `: ${violations.join('; ')}` : ''}`);
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
rmSync(work, { recursive: true, force: true });
process.exitCode = violations.length ? 1 : 0;
