/**
 * FTIE-5 · Benchmark de concurrencia, durabilidad y recuperación.
 *
 * Reproducir: `pnpm build && node scripts/bench-ftie5.ts [--n 30] [--baseline <dist de engine FTIE-4>] [--json out]`.
 * `--baseline` apunta a `packages/engine/dist/index.js` de un checkout de FTIE-4 (p. ej. el CLI aprobado
 * 4e38b94) para comparar la transición del ledger. Repositorios, trust y desafíos sintéticos en temporales.
 * No se ejecutan modelos. Se mide procesamiento local en esta máquina; los tiempos de fsync dependen del
 * sistema de archivos y del disco.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { builtPath, loadBuilt } from './lib/built.mjs';

type Engine = typeof import('../packages/engine/src/index.js');
const engine = await loadBuilt<Engine>('engine');
const storage = await loadBuilt<typeof import('../packages/engine/src/tasks/storage.js')>('engine', 'tasks/storage.js');
const replay = await loadBuilt<typeof import('../packages/engine/src/authz/replay.js')>('engine', 'authz/replay.js');
const { TrustStore } = await loadBuilt<typeof import('../packages/policy/src/index.js')>('policy');
const { estimateTokens } = await loadBuilt<typeof import('../packages/core/src/index.js')>('core');

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const N = Number(arg('n') ?? 30);
const baselinePath = arg('baseline');
const out = arg('json');
const temps: string[] = [];
const temp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  temps.push(d);
  return d;
};
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { n: s.length, p50: +q(0.5).toFixed(3), p95: +q(0.95).toFixed(3) };
};
async function time(fn: () => Promise<unknown>) {
  const t = performance.now();
  await fn();
  return performance.now() - t;
}

async function repo() {
  const root = temp('bench-ftie5-');
  const trustBaseDir = temp('bench-ftie5-trust-');
  writeFileSync(
    join(root, 'foker.config.yaml'),
    'version: 1\nvalidation:\n  profiles:\n    default: { checks: [secrets] }\n  checks:\n    secrets: { builtin: secret-scan }\n',
  );
  writeFileSync(join(root, '.gitignore'), '.foker/\n');
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/a.ts'), 'export const a = 1;\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'bench@example.invalid');
  git(root, 'config', 'user.name', 'bench');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  const loaded = await engine.loadConfig(root);
  await new TrustStore(trustBaseDir).approve(root, loaded.commandsHash, 'bench');
  return { root, trustBaseDir };
}

const results: Record<string, unknown> = {
  schema: 'foker.bench.ftie5/1',
  n: N,
  node: process.version,
  tmpdir: tmpdir(),
  tmpdir_fs: execFileSync('stat', ['-f', '-c', '%T', tmpdir()], { encoding: 'utf8' }).trim(),
};
const cpu0 = process.cpuUsage();

// 1. Persistencia: durable (fsync archivo + directorio) frente a escritura+rename sin fsync.
{
  const d = temp('bench-durable-');
  const payload = JSON.stringify({ x: 'y'.repeat(2000) });
  const durable: number[] = [];
  const plain: number[] = [];
  for (let i = 0; i < N; i++) {
    durable.push(await time(() => storage.replaceFileDurable(join(d, 'a.json'), payload)));
    plain.push(
      await time(async () => {
        await writeFile(join(d, 'b.tmp'), payload);
        await rename(join(d, 'b.tmp'), join(d, 'b.json'));
      }),
    );
  }
  results['persistence_ms'] = { durable: stats(durable), without_fsync: stats(plain) };
}

// 2. Locks: sin contención y con 8 adquirentes concurrentes en el mismo proceso.
{
  const d = temp('bench-lock-');
  const solo: number[] = [];
  for (let i = 0; i < N; i++)
    solo.push(
      await time(async () => {
        const l = await storage.acquireLock(join(d, 'x.lock'));
        await l.release();
      }),
    );
  const contended: number[] = [];
  for (let i = 0; i < Math.max(3, Math.floor(N / 10)); i++)
    contended.push(
      await time(() =>
        Promise.all(
          Array.from({ length: 8 }, () => storage.withLock(join(d, 'y.lock'), async () => {}, { waitMs: 30_000 })),
        ),
      ),
    );
  results['lock_ms'] = { acquire_release: stats(solo), contended_8_total: stats(contended) };
}

// 3. Transición del ledger (begin + cancel): FTIE-5 frente a FTIE-4.
async function ledgerCycle(Store: Engine['TaskStore']) {
  const r = await repo();
  const store = new Store(r.root);
  const xs: number[] = [];
  for (let i = 0; i < N; i++)
    xs.push(
      await time(async () => {
        const { task_id } = await store.begin({ description: 'b', scope: { paths: ['src/**'] } });
        await store.cancel(task_id);
      }),
    );
  const bytes = readdirSync(join(r.root, '.foker/tasks')).reduce(
    (sum, f) => sum + statSync(join(r.root, '.foker/tasks', f)).size,
    0,
  );
  return { cycle: stats(xs), storage_bytes_per_task: Math.round(bytes / N) };
}
results['ledger_ms'] = { ftie5: await ledgerCycle(engine.TaskStore) };
if (baselinePath) {
  const old = (await import(pathToFileURL(baselinePath).href)) as Engine;
  (results['ledger_ms'] as Record<string, unknown>)['ftie4'] = await ledgerCycle(old.TaskStore);
}

// 4. Consumo de autorización (marcador O_EXCL + applied) con desafíos sintéticos.
{
  const r = await repo();
  const common = git(r.root, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const xs: number[] = [];
  for (let i = 0; i < N; i++) {
    const challenge = { schema: 'synthetic', operation: 'trust.grant', nonce: `b${i}` } as never;
    await replay.recordPending(common, challenge);
    xs.push(await time(() => replay.consume(common, challenge, 'sig', 'signer', async () => {})));
  }
  results['authz_consume_ms'] = stats(xs);
}

// 5. Commit atestado, recuperación tras update-ref (proceso hijo con SIGKILL) y `recover` del repositorio.
{
  const commit: number[] = [];
  const recoverCommit: number[] = [];
  const recoverRepo: number[] = [];
  const actions: string[] = [];
  let tokens = 0;
  const reps = Math.max(3, Math.floor(N / 6));
  const child = join(temp('bench-child-'), 'child.mjs');
  writeFileSync(
    child,
    `const [u, root, id] = process.argv.slice(2); const { TaskStore } = await import(u); await new TaskStore(root).commit(id, { message: 'b' });`,
  );
  for (let i = 0; i < reps; i++) {
    const r = await repo();
    const store = new engine.TaskStore(r.root);
    const mk = async () => {
      const { task_id } = await store.begin({ description: 'b', scope: { paths: ['src/**'] } }, undefined, {
        commit_required: true,
      });
      writeFileSync(join(r.root, 'src/a.ts'), `export const a = ${Math.random()};\n`);
      const sub = await engine.submitTask(r.root, task_id, { trustBaseDir: r.trustBaseDir });
      if (sub.state !== 'VALIDATED') process.stderr.write(`submit ${sub.state} ${JSON.stringify(sub).slice(0, 600)}\n`);
      return task_id;
    };
    const a = await mk();
    commit.push(await time(() => store.commit(a, { message: 'b' })));
    const b = await mk();
    await new Promise<void>((resolve) => {
      const p = spawn(process.execPath, [child, pathToFileURL(builtPath('engine')).href, r.root, b], {
        env: { ...process.env, FOKER_FAULT_INJECT: 'commit.after-update-ref' },
      });
      p.stderr.on('data', (d) => process.stderr.write(d));
      p.on('close', (_code, signal) => {
        actions.push(`child:${signal ?? 'exit'}`);
        resolve();
      });
    });
    recoverCommit.push(
      await time(async () => {
        actions.push((await store.recoverCommit(b)).action);
      }),
    );
    let report: unknown;
    recoverRepo.push(
      await time(async () => {
        report = await engine.recoverRepository(r.root, store);
      }),
    );
    tokens = estimateTokens(JSON.stringify(report));
  }
  results['commit_ms'] = {
    create: stats(commit),
    recover_after_update_ref: stats(recoverCommit),
    recover_repository: stats(recoverRepo),
    recover_report_tokens: tokens,
    recover_actions: actions,
  };
}

const cpu = process.cpuUsage(cpu0);
results['resources'] = {
  cpu_user_ms: Math.round(cpu.user / 1000),
  cpu_system_ms: Math.round(cpu.system / 1000),
  rss_mb: +(process.memoryUsage().rss / 2 ** 20).toFixed(1),
};
for (const d of temps) rmSync(d, { recursive: true, force: true });
const text = `${JSON.stringify(results, null, 2)}\n`;
if (out) writeFileSync(out, text);
process.stdout.write(text);
