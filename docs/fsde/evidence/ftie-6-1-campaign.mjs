#!/usr/bin/env node
/**
 * FTIE-6.1 · Campaña de concurrencia sobre refs/notes/foker-attest (FPC-002).
 *
 * Uso: node docs/fsde/evidence/ftie-6-1-campaign.mjs [rondas=10] [procesos=2,4,8,16]
 *
 * Por ronda: un repositorio temporal con un worktree, N procesos Node (la mitad en cada worktree), cada uno
 * publica la nota de un commit distinto. Barrera de archivos portable (sin shell): cada proceso marca su
 * llegada justo antes del punto de publicación y espera a que lleguen todos. Dos modos:
 *   - before: `git notes add -f` directo (el comportamiento anterior a FTIE-6.1);
 *   - after:  `publishNote` (CAS) del motor compilado.
 * Al final de cada ronda, verificación global desde el repositorio principal: notas esperadas vs
 * conservadas, refs temporales abandonadas y `git fsck`. Imprime un JSON compacto; no imprime logs.
 * Resultado experimental en esta máquina: no es una demostración universal.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const notesUrl = pathToFileURL(resolve(here, '../../../packages/engine/dist/integrity/notes.js')).href;
const REF = 'refs/notes/foker-attest';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const WORKER = `
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const [notesUrl, mode, cwd, commit, gate, n, me] = process.argv.slice(2);
const text = JSON.stringify({ commit, worker: me }) + '\\n';
let arrived = false;
const wait = async () => {
  if (arrived) return;
  arrived = true;
  writeFileSync(join(gate, me), '');
  for (let i = 0; i < 20000 && readdirSync(gate).length < Number(n); i++) await delay(1);
};
const t0 = performance.now();
try {
  if (mode === 'before') {
    await wait();
    execFileSync('git', ['notes', '--ref=${REF}', 'add', '-f', '-F', '-', commit], { cwd, input: text });
    process.stdout.write(JSON.stringify({ ok: true, attempts: 1, conflicts: 0, ms: performance.now() - t0 }));
  } else {
    const { publishNote } = await import(notesUrl);
    const r = await publishNote(cwd, commit, text, { beforeCas: wait });
    process.stdout.write(JSON.stringify({ ok: true, attempts: r.attempts, conflicts: r.conflicts, ms: performance.now() - t0 }));
  }
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, reason: error.reason ?? 'other', ms: performance.now() - t0 }));
}
`;

const scratch = mkdtempSync(join(tmpdir(), 'ftie61-campaign-'));
const worker = join(scratch, 'worker.mjs');
writeFileSync(worker, WORKER);

function run(args) {
  return new Promise((done) => {
    const p = spawn(process.execPath, [worker, ...args], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
    });
    p.on('close', () => {
      try {
        done(JSON.parse(out));
      } catch {
        done({ ok: false, reason: 'crash', ms: 0 });
      }
    });
  });
}

async function round(mode, n, index) {
  const dir = join(scratch, `${mode}-${n}-${index}`);
  const root = join(dir, 'repo');
  const wt = join(dir, 'wt');
  const gate = join(dir, 'gate');
  mkdirSync(root, { recursive: true });
  mkdirSync(gate);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'ftie@example.invalid');
  git(root, 'config', 'user.name', 'ftie');
  git(root, 'config', 'commit.gpgsign', 'false');
  const commits = [];
  // Una nota previa (repositorio con notas existentes) más una por proceso.
  for (let i = 0; i <= n; i++) {
    git(root, 'commit', '-q', '--allow-empty', '-m', `c${i}`);
    commits.push(git(root, 'rev-parse', 'HEAD'));
  }
  git(root, 'notes', `--ref=${REF}`, 'add', '-m', 'previa', commits[0]);
  git(root, 'worktree', 'add', '-q', '-b', 'otra', wt);
  const t0 = performance.now();
  const results = await Promise.all(
    commits.slice(1).map((c, i) => run([notesUrl, mode, i % 2 ? wt : root, c, gate, String(n), String(i)])),
  );
  const total = performance.now() - t0;
  const listed = new Set(
    git(root, 'notes', `--ref=${REF}`, 'list')
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split(' ')[1]),
  );
  const okCommits = commits.slice(1).filter((_, i) => results[i].ok);
  const lost = okCommits.filter((c) => !listed.has(c)).length + (listed.has(commits[0]) ? 0 : 1);
  const tmp = git(root, 'for-each-ref', '--format=%(refname)', 'refs/notes/foker-tmp/');
  let fsck = true;
  try {
    git(root, 'fsck', '--no-progress', '--no-dangling');
  } catch {
    fsck = false;
  }
  rmSync(dir, { recursive: true, force: true });
  return {
    results,
    total,
    expected: okCommits.length + 1,
    preserved: listed.size,
    lost,
    tmp: tmp ? tmp.split('\n').length : 0,
    fsck,
  };
}

const rounds = Number(process.argv[2] ?? 10);
const sizes = (process.argv[3] ?? '2,4,8,16').split(',').map(Number);
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0);
};
const report = {
  schema: 'foker.ftie61-campaign/1',
  git: git(scratch, '--version'),
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  rounds,
  rows: [],
};
for (const mode of ['before', 'after'])
  for (const n of sizes) {
    const agg = {
      mode,
      processes: n,
      rounds,
      attempted: 0,
      succeeded: 0,
      conflicts: 0,
      retries: 0,
      rejected: {},
      expected: 0,
      preserved: 0,
      lost: 0,
      rounds_with_loss: 0,
      abandoned_temp_refs: 0,
      fsck_failures: 0,
    };
    const lat = [];
    const t0 = performance.now();
    for (let i = 0; i < rounds; i++) {
      const r = await round(mode, n, i);
      for (const x of r.results) {
        agg.attempted++;
        lat.push(x.ms);
        if (x.ok) {
          agg.succeeded++;
          agg.conflicts += x.conflicts;
          agg.retries += x.attempts - 1;
        } else agg.rejected[x.reason] = (agg.rejected[x.reason] ?? 0) + 1;
      }
      agg.expected += r.expected;
      agg.preserved += r.preserved;
      agg.lost += r.lost;
      if (r.lost) agg.rounds_with_loss++;
      agg.abandoned_temp_refs += r.tmp;
      if (!r.fsck) agg.fsck_failures++;
    }
    agg.latency_ms = { p50: pct(lat, 50), p95: pct(lat, 95), max: pct(lat, 100) };
    agg.total_ms = Math.round(performance.now() - t0);
    report.rows.push(agg);
  }
rmSync(scratch, { recursive: true, force: true });
report.scratch_removed = !existsSync(scratch) || readdirSync(scratch).length === 0;
process.stdout.write(`${JSON.stringify(report, null, 1)}\n`);
