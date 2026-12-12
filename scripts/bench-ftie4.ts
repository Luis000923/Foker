/**
 * FTIE-4 · Benchmark del Approval & Commit Integrity Engine. Mide tiempo de procesamiento sobre repositorios
 * temporales propios (sin tiempo humano, sin modelos, trust en un XDG temporal):
 * - Baseline Integrity Gate: submit con 0, 45 y 450 cambios previos a begin;
 * - Approval Integrity Gate: recaptura y comparación en approve;
 * - Commit Integrity Engine: commit-tree + nota + update-ref CAS + índice;
 * - verificador independiente (`verifyCommit`), con y sin evidencia local.
 * Uso: node scripts/bench-ftie4.ts [--json salida.json] [--n 5]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const repo = resolve(import.meta.dirname, '..');
// biome-ignore lint/suspicious/noExplicitAny: script de medición sobre el build
const e: any = await import(join(repo, 'packages/engine/dist/index.js'));
// biome-ignore lint/suspicious/noExplicitAny: script de medición sobre el build
const p: any = await import(join(repo, 'packages/policy/dist/index.js'));
const { values } = parseArgs({ options: { json: { type: 'string' }, n: { type: 'string', default: '5' } } });
const N = Number(values.n);

const work = mkdtempSync(join(tmpdir(), 'ftie4-bench-'));
process.env['XDG_CONFIG_HOME'] = join(work, 'cfg');

async function fixture(files: number) {
  const root = mkdtempSync(join(work, 'r-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'b@example.invalid');
  git('config', 'user.name', 'b');
  git('config', 'commit.gpgsign', 'false');
  writeFileSync(
    join(root, 'foker.config.yaml'),
    'version: 1\nvalidation:\n  profiles:\n    default: { checks: [s] }\n  checks:\n    s: { builtin: secret-scan }\npolicy:\n  approval_required:\n    paths: ["docs/**"]\n',
  );
  writeFileSync(join(root, '.gitignore'), '.foker/\n');
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/a.md'), 'a\n');
  for (let i = 0; i < files; i++) writeFileSync(join(root, `src/f${i}.ts`), `export const v${i} = ${i};\n`);
  git('add', '-A');
  git('commit', '-qm', 'base');
  await new p.TrustStore().approve(root, (await e.loadConfig(root)).commandsHash, 'bench', 'cli');
  return { root, git };
}

const ms = (t: bigint) => Number(process.hrtime.bigint() - t) / 1e6;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.floor(s.length / 2)] as number);
};
const rows: Record<string, number[]> = {};
const add = (k: string, v: number) => {
  rows[k] ??= [];
  rows[k].push(v);
};

for (let run = 0; run < N; run++) {
  for (const pre of [0, 45, 450]) {
    const { root } = await fixture(Math.max(pre, 45));
    for (let i = 0; i < pre; i++) writeFileSync(join(root, `src/f${i}.ts`), `export const v${i} = ${i + 1};\n`);
    const store = new e.TaskStore(root, { actor: 'cli:bench' });
    const { task_id: id } = await store.begin(
      { description: 'bench', scope: { paths: ['src/**', 'docs/**'] } },
      undefined,
      { commit_required: true },
    );
    writeFileSync(join(root, 'docs/a.md'), 'cambio\n');
    let t = process.hrtime.bigint();
    const s = await e.submitTask(root, id);
    add(`submit_pre${pre}`, ms(t));
    if (s.state !== 'AWAITING_APPROVAL') throw new Error(`submit ${pre}: ${s.state}`);
    t = process.hrtime.bigint();
    await store.approve(id, 'cli:bench');
    add(`approve_gate_pre${pre}`, ms(t));
    t = process.hrtime.bigint();
    await store.commit(id, { message: 'feat: bench' });
    add(`commit_pre${pre}`, ms(t));
    t = process.hrtime.bigint();
    const v = await e.verifyCommit(root, 'HEAD', { require: true });
    add(`verify_pre${pre}`, ms(t));
    // FTIE-6A: docs/** exige aprobación y la aprobación del bench es L0 (declarativa): nunca `verified`.
    if (
      v.status !== 'indeterminate' ||
      v.checks.find((c: { name: string; status: string }) => c.name === 'evidence')?.status !== 'pass'
    )
      throw new Error(`verify ${pre}: ${v.status}`);
    rmSync(join(root, '.foker'), { recursive: true, force: true });
    t = process.hrtime.bigint();
    const w = await e.verifyCommit(root, 'HEAD', { require: true });
    add(`verify_sin_evidencia_pre${pre}`, ms(t));
    // FTIE-6A: sin evidencia local la garantía no es demostrable (antes daba `verified`, FSDE-P1-10).
    if (w.status !== 'indeterminate') throw new Error(`verify sin evidencia ${pre}: ${w.status}`);
  }
}
rmSync(work, { recursive: true, force: true });

const report = {
  schema: 'foker.bench-ftie4/1',
  runs: N,
  node: process.version,
  median_ms: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, median(v)])),
  max_ms: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, Math.round(Math.max(...v))])),
};
console.log('| medida | mediana ms | máx ms |\n|---|---|---|');
for (const k of Object.keys(rows)) console.log(`| ${k} | ${report.median_ms[k]} | ${report.max_ms[k]} |`);
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
