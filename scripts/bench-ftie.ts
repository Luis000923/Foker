/**
 * FTIE-1 · Benchmark local del Candidate Snapshot y del Manifest Engine.
 *
 *   pnpm build && node scripts/bench-ftie.ts [--runs 7] [--json out.json] [--skip-large]
 *
 * Mide sobre este repositorio y sobre fixtures sintéticos (100, 1.000 y 10.000 archivos, y un archivo
 * de 64 MiB): latencia (mediana y p90), CPU propia y de los procesos git hijos, RSS máximo del proceso,
 * bytes y archivos procesados, rendimiento de hashing, almacenamiento del manifiesto, coste de verificación
 * y tokens de salida del CLI (estimación `bytes-lf/3.2`). Sin cachés: cada captura rehashea todo.
 * Referencia FTIE-0 (script de shell): árbol 5 ms, SHA-256 de todos los archivos 38 ms.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const repo = resolve(import.meta.dirname, '..');
const engine = (await import(
  join(repo, 'packages/engine/dist/index.js')
)) as typeof import('../packages/engine/src/index.js');
const { values: args } = parseArgs({
  options: { runs: { type: 'string', default: '7' }, json: { type: 'string' }, 'skip-large': { type: 'boolean' } },
});
const runs = Number(args.runs);

/** CPU de hijos ya esperados (cutime + cstime de /proc/self/stat), en ms. */
function childCpuMs(): number {
  const fields = readFileSync('/proc/self/stat', 'utf8').split(') ')[1]?.split(' ') ?? [];
  const ticks = Number(fields[13]) + Number(fields[14]);
  return (ticks * 1000) / 100;
}

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] as number;
};

function gitAddTreeMs(root: string): number {
  const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' }).trim();
  const index = join(gitDir, 'bench-ref-index');
  const env = { ...process.env, GIT_INDEX_FILE: index };
  const t = performance.now();
  execFileSync('git', ['read-tree', 'HEAD'], { cwd: root, env });
  execFileSync('git', ['add', '-A'], { cwd: root, env });
  execFileSync('git', ['write-tree'], { cwd: root, env });
  const ms = performance.now() - t;
  unlinkSync(index);
  return ms;
}

interface Row {
  fixture: string;
  files: number;
  mib: number;
  median_ms: number;
  p90_ms: number;
  no_verify_ms: number;
  phases_ms: Record<string, number>;
  cpu_self_ms: number;
  cpu_git_ms: number;
  hash_mib_s: number;
  verify_manifest_ms: number;
  compare_ms: number;
  manifest_kib: number;
  git_add_tree_ms: number;
}

async function measure(fixture: string, root: string, secretGlobs: string[] = []): Promise<Row> {
  await engine.captureCandidate(root, { secretGlobs }); // calentamiento (escribe los blobs nuevos)
  const times: number[] = [];
  let last: Awaited<ReturnType<typeof engine.captureCandidate>> | undefined;
  const cpu0 = process.cpuUsage();
  const child0 = childCpuMs();
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    last = await engine.captureCandidate(root, { secretGlobs });
    times.push(performance.now() - t);
  }
  const cpu = process.cpuUsage(cpu0);
  const childMs = childCpuMs() - child0;
  const noVerify: number[] = [];
  for (let i = 0; i < Math.min(3, runs); i++) {
    const t = performance.now();
    await engine.captureCandidate(root, { secretGlobs, verify: false });
    noVerify.push(performance.now() - t);
  }
  const snap = last as NonNullable<typeof last>;
  let t = performance.now();
  for (let i = 0; i < runs; i++) engine.verifyManifest(snap.manifest);
  const verifyMs = (performance.now() - t) / runs;
  t = performance.now();
  for (let i = 0; i < runs; i++) engine.compareManifests(snap.manifest, snap.manifest);
  const compareMs = (performance.now() - t) / runs;
  const stored = await engine.storeManifest(root, snap.manifest);
  const median = quantile(times, 0.5);
  return {
    fixture,
    files: snap.stats.files,
    mib: +(snap.stats.bytes_hashed / 2 ** 20).toFixed(1),
    median_ms: Math.round(median),
    p90_ms: Math.round(quantile(times, 0.9)),
    no_verify_ms: Math.round(quantile(noVerify, 0.5)),
    phases_ms: snap.stats.ms,
    cpu_self_ms: Math.round((cpu.user + cpu.system) / 1000 / runs),
    cpu_git_ms: Math.round(childMs / runs),
    hash_mib_s: Math.round(snap.stats.bytes_hashed / 2 ** 20 / ((snap.stats.ms.hash || 1) / 1000)),
    verify_manifest_ms: +verifyMs.toFixed(2),
    compare_ms: +compareMs.toFixed(2),
    manifest_kib: +(statSync(stored.path).size / 1024).toFixed(1),
    git_add_tree_ms: Math.round(gitAddTreeMs(root)),
  };
}

function synthetic(files: number, size: number, big = 0) {
  const root = mkdtempSync(join(tmpdir(), `ftie-bench-${files}-`));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'bench@example.invalid');
  git('config', 'user.name', 'bench');
  const chunk = 'x'.repeat(size);
  for (let i = 0; i < files; i++) {
    const dir = join(root, `d${i % 50}`, `e${i % 7}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `f${i}.txt`), `${i}\n${chunk}`);
  }
  if (big) writeFileSync(join(root, 'big.bin'), Buffer.alloc(big, 7));
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  // 1 % de archivos modificados y uno nuevo, como en una tarea típica.
  for (let i = 0; i < Math.max(1, files / 100); i++)
    writeFileSync(join(root, `d${i % 50}`, `e${i % 7}`, `f${i}.txt`), `${i} mod\n`);
  writeFileSync(join(root, 'nuevo.txt'), 'nuevo\n');
  return root;
}

const rows: Row[] = [];
const cleanup: string[] = [];
const loaded = await engine.loadConfig(repo);
rows.push(await measure('foker (este repo)', repo, loaded.policy.secret_globs));
for (const [files, size] of [
  [100, 2048],
  [1000, 2048],
  [10000, 2048],
] as const) {
  const root = synthetic(files, size);
  cleanup.push(root);
  rows.push(await measure(`${files} archivos × 2 KiB`, root));
}
if (!args['skip-large']) {
  const root = synthetic(10, 16, 64 * 2 ** 20);
  cleanup.push(root);
  rows.push(await measure('1 archivo de 64 MiB', root));
}
for (const d of cleanup) rmSync(d, { recursive: true, force: true });

// Tokens de salida del CLI sobre este repo.
const cli = join(repo, 'packages/cli/dist/bin.js');
const human = execFileSync(process.execPath, [cli, 'snapshot'], { cwd: repo, encoding: 'utf8' });
const json = execFileSync(process.execPath, [cli, 'snapshot', '--json'], { cwd: repo, encoding: 'utf8' });
const tokens = (s: string) => Math.ceil(Buffer.byteLength(s.replace(/\r\n/g, '\n')) / 3.2);
const rss = Math.round(process.resourceUsage().maxRSS / 1024);

const table = [
  '| Fixture | Archivos | MiB | Mediana ms | p90 ms | Sin 2.ª pasada ms | list/hash/tree/verify ms | CPU propia ms | CPU git ms | Hash MiB/s | verifyManifest ms | compare ms | Manifiesto KiB | git add -A ms |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map(
    (r) =>
      `| ${r.fixture} | ${r.files} | ${r.mib} | ${r.median_ms} | ${r.p90_ms} | ${r.no_verify_ms} | ${r.phases_ms['list']}/${r.phases_ms['hash']}/${r.phases_ms['tree']}/${r.phases_ms['verify']} | ${r.cpu_self_ms} | ${r.cpu_git_ms} | ${r.hash_mib_s} | ${r.verify_manifest_ms} | ${r.compare_ms} | ${r.manifest_kib} | ${r.git_add_tree_ms} |`,
  ),
].join('\n');
console.log(table);
console.log(
  `\nRSS máximo del proceso: ${rss} MiB · salida CLI: humana ${tokens(human)} tokens, JSON ${tokens(json)} tokens · runs=${runs}`,
);
if (args.json)
  writeFileSync(
    args.json,
    `${JSON.stringify({ runs, rows, rss_mib: rss, tokens: { human: tokens(human), json: tokens(json) }, node: process.version }, null, 2)}\n`,
  );
