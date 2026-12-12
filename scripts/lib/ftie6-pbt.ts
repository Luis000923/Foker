/**
 * FTIE-6 · Núcleo de pruebas generativas (property-based) con semilla reproducible y reducción de contraejemplos.
 *
 * Sin dependencias nuevas (ADR-048, decisión 7): PRNG mulberry32 y reducción greedy por eliminación de
 * operaciones. Lo usan `scripts/ftie6-pbt.ts` (1000+ secuencias) y `packages/engine/test/ftie6-pbt.test.ts`
 * (pocas, en la suite). Inyecta el motor para que el script use `dist/` comprobado y el test `src/`.
 *
 * Familias:
 * - `ledger`: secuencias de begin/edit/submit/approve/reject/cancel/commit/recover/config/duplicadas/tareas
 *   inexistentes sobre TaskStore (legacy). Invariantes tras cada operación.
 * - `replay`: secuencias concurrentes de consumo, duplicados, invalidación y fallo de la transición sobre
 *   `consume()` con desafíos sintéticos.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync as readdirRaw, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const readdirSync = (dir: string) => (existsSync(dir) ? readdirRaw(dir) : []);
type Engine = typeof import('../../packages/engine/src/index.js');
type Replay = typeof import('../../packages/engine/src/authz/replay.js');
type Challenge = typeof import('../../packages/engine/src/authz/challenge.js');
type Policy = typeof import('../../packages/policy/src/index.js');

export interface Deps {
  engine: Pick<Engine, 'TaskStore' | 'submitTask' | 'recoverRepository' | 'verifyCommit' | 'loadConfig'>;
  replay: Pick<Replay, 'consume' | 'recordPending' | 'invalidate' | 'readMarker'> & Pick<Challenge, 'challengeDigest'>;
  policy: Pick<Policy, 'TrustStore'>;
}

/** PRNG determinista (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)] as T,
  };
}

// ── Familia ledger ─────────────────────────────────────────────────────────────────────────────────
export type LedgerOp =
  | { k: 'begin'; commit: boolean }
  | { k: 'edit'; path: 'src/a.ts' | 'docs/a.md' | 'AGENTS.md' }
  | { k: 'submit' | 'approve' | 'reject' | 'cancel' | 'commit'; t: number }
  | { k: 'recover' }
  | { k: 'config' }
  | { k: 'ghost'; op: 'submit' | 'approve' | 'commit' | 'cancel' }
  | { k: 'dup' };

export function generateLedger(seed: number, length: number): LedgerOp[] {
  const r = rng(seed);
  const ops: LedgerOp[] = [{ k: 'begin', commit: r.next() < 0.5 }];
  const weights: [LedgerOp['k'], number][] = [
    ['begin', 1],
    ['edit', 4],
    ['submit', 3],
    ['approve', 2],
    ['reject', 1],
    ['cancel', 1],
    ['commit', 2],
    ['recover', 1],
    ['config', 0.5],
    ['ghost', 0.5],
    ['dup', 1],
  ];
  const total = weights.reduce((s, [, w]) => s + w, 0);
  while (ops.length < length) {
    const x = r.next() * total;
    let acc = 0;
    let k: LedgerOp['k'] = 'edit';
    for (const [name, w] of weights) {
      acc += w;
      if (x < acc) {
        k = name;
        break;
      }
    }
    if (k === 'begin') ops.push({ k, commit: r.next() < 0.5 });
    else if (k === 'edit') ops.push({ k, path: r.pick(['src/a.ts', 'docs/a.md', 'AGENTS.md'] as const) });
    else if (k === 'ghost') ops.push({ k, op: r.pick(['submit', 'approve', 'commit', 'cancel'] as const) });
    else if (k === 'recover' || k === 'config' || k === 'dup') ops.push({ k });
    else ops.push({ k, t: r.int(4) });
  }
  return ops;
}

const CONFIG = (n: number) =>
  [
    'version: 1',
    'validation:',
    '  profiles:',
    '    default: { checks: [secrets] }',
    '  checks:',
    '    secrets: { builtin: secret-scan }',
    'policy:',
    '  approval_required:',
    `    paths: ["docs/**"${n ? `, "extra${n}/**"` : ''}]`,
    '',
  ].join('\n');

const TERMINAL = new Set(['COMPLETED', 'FAILED', 'CANCELLED']);

interface TaskModel {
  id: string;
  commit: boolean;
  /** Versión del contenido/configuración y de HEAD capturadas en el último submit que produjo evidencia. */
  submitted: { content: number; head: number } | null;
}

export type Failure = { step: number; op: LedgerOp | ReplayOp | null; message: string };

/** Ejecuta una secuencia y comprueba las invariantes tras cada operación. `null` si todas se cumplen. */
export async function runLedger(deps: Deps, ops: LedgerOp[]): Promise<Failure | null> {
  const { TaskStore, submitTask, recoverRepository, verifyCommit, loadConfig } = deps.engine;
  const root = mkdtempSync(join(tmpdir(), 'ftie6-pbt-'));
  const trustBase = mkdtempSync(join(tmpdir(), 'ftie6-pbt-trust-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  let content = 0;
  let head = 0;
  let configN = 0;
  const tasks: TaskModel[] = [];
  const last: { op: LedgerOp | null } = { op: null };
  try {
    write('foker.config.yaml', CONFIG(0));
    write('.gitignore', '.foker/\n');
    write('README.md', 'base\n');
    write('src/a.ts', 'export const a = 0;\n');
    write('docs/a.md', 'a\n');
    write('AGENTS.md', '# Reglas\n');
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'ftie@example.invalid');
    git('config', 'user.name', 'ftie');
    git('config', 'commit.gpgsign', 'false');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    const trust = async () =>
      new deps.policy.TrustStore(trustBase).approve(root, (await loadConfig(root)).commandsHash, 'pbt');
    await trust();
    const store = new TaskStore(root);
    const refs = () => git('for-each-ref', '--format=%(refname) %(objectname)');
    const state = async (id: string) => (await store.get(id)).state;
    const expectThrow = async (step: number, op: LedgerOp, f: () => Promise<unknown>, why: string) => {
      try {
        await f();
      } catch {
        return null;
      }
      return { step, op, message: `debía fallar: ${why}` } satisfies Failure;
    };

    const apply = async (step: number, op: LedgerOp): Promise<Failure | null> => {
      const task = 't' in op ? tasks[op.t % Math.max(tasks.length, 1)] : undefined;
      switch (op.k) {
        case 'begin': {
          const before = readdirSync(join(root, '.foker/tasks')).filter((n) => n.endsWith('.json')).length;
          try {
            const { task_id } = await store.begin({ description: 'pbt', scope: { paths: ['**'] } }, undefined, {
              commit_required: op.commit,
            });
            tasks.push({ id: task_id, commit: op.commit, submitted: null });
          } catch {
            // Rechazo legítimo (p. ej. tasks.max_active): no debe dejar archivos.
            if (readdirSync(join(root, '.foker/tasks')).filter((n) => n.endsWith('.json')).length !== before)
              return { step, op, message: 'begin rechazado dejó archivos de tarea' };
          }
          return null;
        }
        case 'edit':
          content++;
          write(op.path, `${op.path} v${content}\n`);
          return null;
        case 'config':
          content++;
          configN++;
          write('foker.config.yaml', CONFIG(configN));
          await trust();
          return null;
        case 'ghost': {
          const before = readdirSync(join(root, '.foker/tasks')).length;
          const id = 'tsk_00000000000000000000000000';
          const f =
            op.op === 'submit'
              ? () => submitTask(root, id, { trustBaseDir: trustBase })
              : op.op === 'approve'
                ? () => store.approve(id, 'cli:pbt')
                : op.op === 'commit'
                  ? () => store.commit(id, { message: 'x' })
                  : () => store.cancel(id);
          const failure = await expectThrow(step, op, f, `${op.op} sobre una tarea inexistente`);
          if (failure) return failure;
          if (readdirSync(join(root, '.foker/tasks')).length !== before)
            return { step, op, message: 'una operación sobre una tarea inexistente creó archivos' };
          return null;
        }
        case 'recover': {
          const before = refs();
          await recoverRepository(root, store);
          const second = await recoverRepository(root, store);
          const acted = second.tasks.filter((t) => t.journal !== 'none' || t.commit !== 'none');
          if (acted.length || second.authorizations.length || second.human_required.length)
            return { step, op, message: `recover no idempotente: ${JSON.stringify(second)}` };
          if (refs() !== before) return { step, op, message: 'recover modificó referencias Git' };
          return null;
        }
        case 'dup':
          return last.op && last.op.k !== 'dup' ? apply(step, last.op) : null;
        default: {
          if (!task) return null;
          const from = await state(task.id);
          const fresh = task.submitted?.content === content && task.submitted?.head === head;
          try {
            if (op.k === 'submit') {
              const s = await submitTask(root, task.id, { trustBaseDir: trustBase });
              if (['AWAITING_APPROVAL', 'VALIDATED', 'COMPLETED'].includes(s.state)) task.submitted = { content, head };
            } else if (op.k === 'approve') await store.approve(task.id, 'cli:pbt');
            else if (op.k === 'reject') await store.reject(task.id, 'cli:pbt');
            else if (op.k === 'cancel') await store.cancel(task.id);
            else {
              await store.commit(task.id, { message: 'pbt' });
              head++;
            }
          } catch {
            // Rechazo esperado según el estado; las invariantes se comprueban igual.
          }
          const to = await state(task.id);
          if (TERMINAL.has(from) && to !== from) return { step, op, message: `estado terminal ${from} cambió a ${to}` };
          // Integridad: aprobar o commitear solo vale sobre el contenido y HEAD validados.
          if (op.k === 'approve' && from === 'AWAITING_APPROVAL' && ['APPROVED', 'COMPLETED'].includes(to) && !fresh)
            return { step, op, message: 'approve aceptó contenido, configuración o HEAD distintos de los validados' };
          if (op.k === 'commit' && to === 'COMPLETED' && from !== 'COMPLETED' && !fresh)
            return { step, op, message: 'commit aceptó contenido, configuración o HEAD distintos de los validados' };
          return null;
        }
      }
    };

    for (let step = 0; step < ops.length; step++) {
      const op = ops[step] as LedgerOp;
      const failure = await apply(step, op);
      if (failure) return failure;
      if (op.k !== 'dup') last.op = op;
      // Invariantes globales tras cada operación.
      for (const t of tasks) {
        if (!(await store.verifyLedger(t.id))) return { step, op, message: `ledger íntegro (I1/I2) roto en ${t.id}` };
        if (existsSync(join(root, '.foker/tasks', `${t.id}.txn.json`)))
          return { step, op, message: `journal pendiente sin interrupción en ${t.id}` };
        const record = await store.get(t.id);
        if (record.state === 'COMPLETED' && t.commit) {
          const log = git('log', '--format=%H %(trailers:key=Foker-Task,valueonly,separator=)', 'HEAD');
          const line = log.split('\n').find((l) => l.endsWith(t.id));
          if (!line)
            return { step, op, message: `COMPLETED con commit obligatorio sin commit en la rama (I4): ${t.id}` };
          const v = await verifyCommit(root, line.split(' ')[0] as string, { require: true });
          if (v.status === 'failed' || v.checks.find((c) => c.name === 'evidence')?.status !== 'pass')
            return { step, op, message: `commit de ${t.id} no verificable: ${v.status}` };
        }
      }
    }
    return null;
  } catch (error) {
    return { step: -1, op: last.op, message: `excepción no controlada: ${(error as Error).message.slice(0, 300)}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(trustBase, { recursive: true, force: true });
  }
}

// ── Familia replay ─────────────────────────────────────────────────────────────────────────────────
export type ReplayOp =
  | { k: 'issue' }
  | { k: 'consume'; c: number; parallel: number; fail: boolean }
  | { k: 'invalidate'; c: number }
  | { k: 'forged'; c: number };

export function generateReplay(seed: number, length: number): ReplayOp[] {
  const r = rng(seed);
  const ops: ReplayOp[] = [{ k: 'issue' }];
  while (ops.length < length) {
    const x = r.next();
    if (x < 0.2) ops.push({ k: 'issue' });
    else if (x < 0.8) ops.push({ k: 'consume', c: r.int(4), parallel: 1 + r.int(4), fail: r.next() < 0.2 });
    else if (x < 0.9) ops.push({ k: 'invalidate', c: r.int(4) });
    else ops.push({ k: 'forged', c: r.int(4) });
  }
  return ops;
}

export async function runReplay(deps: Deps, ops: ReplayOp[], seed: number): Promise<Failure | null> {
  const { consume, recordPending, invalidate, readMarker, challengeDigest } = deps.replay;
  const common = mkdtempSync(join(tmpdir(), 'ftie6-replay-'));
  const issued: { c: Record<string, unknown>; digest: string }[] = [];
  const applied = new Map<string, number>();
  const settled = new Set<string>();
  try {
    for (let step = 0; step < ops.length; step++) {
      const op = ops[step] as ReplayOp;
      if (op.k === 'issue') {
        const c = { schema: 'synthetic', operation: 'trust.grant', nonce: `${seed}-${step}` };
        // biome-ignore lint/suspicious/noExplicitAny: desafío sintético mínimo (como ftie5.test.ts).
        await recordPending(common, c as any);
        issued.push({ c, digest: challengeDigest(c as never) });
        continue;
      }
      const target = issued[op.c % issued.length];
      if (!target) continue;
      if (op.k === 'invalidate') {
        await invalidate(common, target.digest, 'pbt').catch(() => {});
        settled.add(target.digest);
      } else {
        const c = op.k === 'forged' ? { ...target.c, nonce: `${target.c['nonce']}-x` } : target.c;
        const results = await Promise.allSettled(
          Array.from({ length: op.k === 'forged' ? 1 : op.parallel }, () =>
            // biome-ignore lint/suspicious/noExplicitAny: desafío sintético.
            consume(common, c as any, 'sig', 'pbt', async () => {
              if (op.k === 'consume' && op.fail) throw new Error('transición fallida');
              applied.set(target.digest, (applied.get(target.digest) ?? 0) + 1);
            }),
          ),
        );
        const ok = results.filter((x) => x.status === 'fulfilled').length;
        if (op.k === 'forged' && ok) return { step, op, message: 'se consumió un desafío no emitido' };
        if (ok > 1) return { step, op, message: `${ok} consumos simultáneos del mismo desafío (I6)` };
        if (ok && settled.has(target.digest))
          return { step, op, message: 'se consumió un desafío ya gastado o invalidado' };
        if (op.k === 'consume') settled.add(target.digest);
      }
      for (const [digest, n] of applied)
        if (n > 1) return { step, op, message: `transición aplicada ${n} veces para ${digest}` };
      for (const d of settled)
        if (issued.some((i) => i.digest === d) && !(await readMarker(common, d)))
          return { step, op, message: `marcador de un desafío gastado desaparecido: ${d}` };
    }
    return null;
  } finally {
    rmSync(common, { recursive: true, force: true });
  }
}

/** Reducción greedy: elimina operaciones mientras el fallo (mismo mensaje inicial) se mantenga. */
export async function shrink<O>(
  ops: O[],
  fails: (ops: O[]) => Promise<Failure | null>,
  first: Failure,
  budget = 60,
): Promise<{ ops: O[]; failure: Failure }> {
  let best = ops;
  let failure = first;
  const key = (f: Failure) => f.message.split(':')[0];
  for (let changed = true; changed && budget > 0; ) {
    changed = false;
    for (let i = best.length - 1; i >= 1 && budget > 0; i--) {
      const candidate = [...best.slice(0, i), ...best.slice(i + 1)];
      budget--;
      const f = await fails(candidate);
      if (f && key(f) === key(failure)) {
        best = candidate;
        failure = f;
        changed = true;
      }
    }
  }
  return { ops: best, failure };
}
