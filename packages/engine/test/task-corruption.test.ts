/**
 * FST-006 · B-03: un registro de tarea truncado (escritura externa, disco lleno, edición a mano) no debe tumbar
 * `list`, `get` ni `recover` con un error interno anónimo. Se nombra el archivo, se clasifica como
 * intervención humana (FKR-TSK-006) y no se modifica ni se borra nada.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FokerError } from '@foker/core';
import { afterEach, describe, expect, it } from 'vitest';
import { recoverRepository, TaskStore } from '../src/tasks/index.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'foker-task-corrupt-'));
  dirs.push(root);
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'foker.config.yaml'), 'version: 1\n');
  writeFileSync(join(root, 'src/a.ts'), 'export const a = 1;\n');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'fst@example.invalid');
  git('config', 'user.name', 'fst');
  git('config', 'commit.gpgsign', 'false');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const store = new TaskStore(root);
  const good = await store.begin({ description: 'sana', scope: { paths: ['src/**'] } });
  const bad = await store.begin({ description: 'rota', scope: { paths: ['src/**'] } });
  const badPath = join(root, '.foker/tasks', `${bad.task_id}.json`);
  const truncated = readFileSync(badPath, 'utf8').slice(0, 50);
  writeFileSync(badPath, truncated);
  return { root, store, good, bad, badPath, truncated };
}

const code = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof FokerError ? e.code : `no-FokerError:${(e as Error).name}`),
  );

describe('registro de tarea corrupto', () => {
  it('get y list fallan con FKR-TSK-006 y nombran el archivo', async () => {
    const f = await fixture();
    expect(await code(f.store.get(f.bad.task_id))).toBe('FKR-TSK-006');
    expect(await code(f.store.list())).toBe('FKR-TSK-006');
    await f.store.get(f.bad.task_id).catch((e: Error) => {
      expect(e.message).toContain(`.foker/tasks/${f.bad.task_id}.json`);
    });
    // La tarea sana sigue legible.
    expect((await f.store.get(f.good.task_id)).description).toBe('sana');
  });

  it('recover informa la tarea corrupta como intervención humana y no toca el archivo', async () => {
    const f = await fixture();
    const report = await recoverRepository(f.root, f.store);
    expect(report.human_required.some((h) => h.startsWith(f.bad.task_id) && h.includes('corrupto'))).toBe(true);
    expect(report.tasks.find((t) => t.task_id === f.good.task_id)?.state).toBe('RUNNING');
    expect(readFileSync(f.badPath, 'utf8')).toBe(f.truncated);
  });
});
