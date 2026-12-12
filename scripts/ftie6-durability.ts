/**
 * FTIE-6 · Orden de durabilidad observado (sin privilegios) y coste de fsync en ext4 frente a tmpfs.
 *
 *   pnpm build && node scripts/ftie6-durability.ts [--dir <ruta en ext4>] [--reps 5] [--json out]
 *
 * Intercepta en proceso `open`, `FileHandle.sync/datasync`, `rename`, `link` y `unlink` de `node:fs/promises`
 * antes de cargar el motor y ejecuta begin → submit → approve → commit. Comprueba, para los archivos de
 * Foker (`.foker/**` y `<git-common>/foker/**`):
 * - D1: todo `rename`/`link` publica un temporal ya sincronizado (`sync` del temporal antes).
 * - D2: toda entrada de directorio creada, renombrada, enlazada o borrada va seguida de `fsync` del directorio
 *   antes de que termine la operación de alto nivel.
 * No sustituye a una prueba de pérdida de energía (dm-flakey, VM con corte): solo demuestra el orden de
 * llamadas que el código emite. Git (objetos, refs, notas) queda fuera: su durabilidad depende de `core.fsync`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    dir: { type: 'string', default: join(homedir(), '.cache') },
    reps: { type: 'string', default: '5' },
    json: { type: 'string' },
  },
});

type Ev = {
  k: 'create' | 'open' | 'sync' | 'rename' | 'link' | 'unlink' | 'mark';
  path: string;
  to?: string;
  t: number;
};
const log: Ev[] = [];
let tracing = false;
const require = createRequire(import.meta.url);
const promises = require('node:fs/promises') as typeof fsp;
const handles = new WeakMap<object, string>();
const orig = { open: promises.open, rename: promises.rename, link: promises.link, unlink: promises.unlink };
const now = () => performance.now();
promises.open = (async (path: string, flags?: number | string, mode?: number) => {
  const created = typeof flags === 'number' && (flags & fsp.constants.O_CREAT) !== 0 && !existsSync(path);
  const h = await orig.open(path, flags, mode);
  handles.set(h, String(path));
  if (tracing) log.push({ k: created ? 'create' : 'open', path: String(path), t: now() });
  return h;
}) as typeof fsp.open;
promises.rename = (async (a: string, b: string) => {
  await orig.rename(a, b);
  if (tracing) log.push({ k: 'rename', path: String(a), to: String(b), t: now() });
}) as typeof fsp.rename;
promises.link = (async (a: string, b: string) => {
  await orig.link(a, b);
  if (tracing) log.push({ k: 'link', path: String(a), to: String(b), t: now() });
}) as typeof fsp.link;
promises.unlink = (async (p: string) => {
  await orig.unlink(p);
  if (tracing) log.push({ k: 'unlink', path: String(p), t: now() });
}) as typeof fsp.unlink;
const probe = await orig.open(join(mkdtempSync(join(tmpdir(), 'ftie6-probe-')), 'x'), 'w');
const proto = Object.getPrototypeOf(probe) as { sync: () => Promise<void>; datasync: () => Promise<void> };
await probe.close();
for (const name of ['sync', 'datasync'] as const) {
  const f = proto[name];
  proto[name] = async function (this: object) {
    const t0 = now();
    await f.call(this);
    if (tracing) log.push({ k: 'sync', path: handles.get(this) ?? '?', t: now(), to: String(now() - t0) });
  };
}
syncBuiltinESMExports();

const { loadBuilt } = await import('./lib/built.mjs');
const e = await loadBuilt<typeof import('../packages/engine/src/index.js')>('engine');
const { TrustStore } = await loadBuilt<typeof import('../packages/policy/src/index.js')>('policy');

async function flow(base: string) {
  const root = mkdtempSync(join(base, 'ftie6-dur-'));
  const trust = mkdtempSync(join(base, 'ftie6-dur-trust-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const write = (p: string, d: string) => {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), d);
  };
  write(
    'foker.config.yaml',
    'version: 1\nvalidation:\n  profiles:\n    default: { checks: [s] }\n  checks:\n    s: { builtin: secret-scan }\npolicy:\n  approval_required:\n    paths: ["docs/**"]\n',
  );
  write('.gitignore', '.foker/\n');
  write('docs/a.md', 'a\n');
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'ftie@example.invalid');
  git('config', 'user.name', 'ftie');
  git('config', 'commit.gpgsign', 'false');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  await new TrustStore(trust).approve(root, (await e.loadConfig(root)).commandsHash, 'dur');
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  const store = new e.TaskStore(root);
  const ops: [string, () => Promise<unknown>][] = [];
  let id = '';
  ops.push([
    'begin',
    async () => {
      id = (await store.begin({ description: 'd', scope: { paths: ['**'] } }, undefined, { commit_required: true }))
        .task_id;
      write('docs/a.md', 'cambio\n');
    },
  ]);
  ops.push(['submit', () => e.submitTask(root, id, { trustBaseDir: trust })]);
  ops.push(['approve', () => store.approve(id, 'cli:dur')]);
  ops.push(['commit', () => store.commit(id, { message: 'dur' })]);
  const times: Record<string, number> = {};
  const issues: string[] = [];
  const syncs: number[] = [];
  for (const [name, f] of ops) {
    log.length = 0;
    tracing = true;
    const t0 = now();
    await f();
    times[name] = now() - t0;
    tracing = false;
    const ours = (p: string) => p.startsWith(`${join(root, '.foker')}/`) || p.startsWith(`${join(common, 'foker')}/`);
    for (const [i, ev] of log.entries()) {
      if (ev.k === 'sync' && ev.to) syncs.push(Number(ev.to));
      if (!ours(ev.to ?? ev.path)) continue;
      const later = log.slice(i + 1);
      const dirSynced = (d: string) => later.some((x) => x.k === 'sync' && x.path === d);
      if (ev.k === 'rename' || ev.k === 'link') {
        const synced = log.slice(0, i).some((x) => x.k === 'sync' && x.path === ev.path);
        if (!synced) issues.push(`${name} D1 ${ev.k} sin sync previo: ${rel(ev.path, root, common)}`);
        if (!dirSynced(dirname(ev.to as string)))
          issues.push(`${name} D2 ${ev.k} sin fsync de directorio: ${rel(ev.to as string, root, common)}`);
      } else if ((ev.k === 'create' || ev.k === 'unlink') && !/\.tmp$/.test(ev.path) && !dirSynced(dirname(ev.path)))
        issues.push(`${name} D2 ${ev.k} sin fsync de directorio: ${rel(ev.path, root, common)}`);
    }
  }
  rmSync(root, { recursive: true, force: true });
  rmSync(trust, { recursive: true, force: true });
  return { times, issues: [...new Set(issues)], syncs };
}
const rel = (p: string, root: string, common: string) =>
  p
    .replace(root, '<repo>')
    .replace(common, '<git>')
    .replace(/[0-9A-Z]{26}/g, '<id>')
    .replace(/[0-9a-f-]{36}/g, '<uuid>');

const fsType = (p: string) => {
  try {
    return execFileSync('findmnt', ['-T', p, '-no', 'FSTYPE'], { encoding: 'utf8' }).trim();
  } catch {
    return 'desconocido';
  }
};
const targets = [values.dir, tmpdir()];
const out: Record<string, unknown> = { schema: 'foker.ftie6-durability/1' };
const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return +(s[Math.floor(s.length / 2)] ?? 0).toFixed(2);
};
for (const dir of targets) {
  const runs: Awaited<ReturnType<typeof flow>>[] = [];
  for (let i = 0; i < Number(values.reps); i++) runs.push(await flow(dir));
  const keys = Object.keys(runs[0]?.times ?? {});
  out[fsType(dir)] = {
    ms_median: Object.fromEntries(keys.map((k) => [k, med(runs.map((r) => r.times[k] as number))])),
    fsync_ms_median: med(runs.flatMap((r) => r.syncs)),
    fsync_calls_per_flow: Math.round(runs.reduce((s, r) => s + r.syncs.length, 0) / runs.length),
    issues: [...new Set(runs.flatMap((r) => r.issues))],
  };
}
console.log(JSON.stringify(out, null, 2));
if (values.json) writeFileSync(values.json, `${JSON.stringify(out, null, 2)}\n`);
