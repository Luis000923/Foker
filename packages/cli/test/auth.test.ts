/**
 * FTIE-3 en la CLI: --ci/CI=true ya no aprueban (R3), un TTY simulado no basta en modo enforced (R3c) y
 * `foker auth status` informa del modo. Repositorios y anclas temporales; nunca la configuración real.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mcpTools } from '@foker/schemas';
import { afterEach, describe, expect, it } from 'vitest';
import { type IO, main } from '../src/main.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  dirs.push(d);
  return d;
};
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function io(base: string, confirm?: boolean) {
  const out: string[] = [];
  const err: string[] = [];
  const value: IO = {
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    isTTY: confirm !== undefined,
    trustBaseDir: base,
    ...(confirm !== undefined ? { confirm: async () => confirm } : {}),
  };
  return { io: value, out, err };
}

async function awaitingTask() {
  const root = temp('ftie3-cli-');
  const base = temp('ftie3-cli-base-');
  const write = (p: string, t: string) => {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), t);
  };
  write(
    'foker.config.yaml',
    'version: 1\nvalidation:\n  profiles:\n    default: { checks: [secrets] }\n  checks:\n    secrets: { builtin: secret-scan }\n',
  );
  write('AGENTS.md', '# Reglas\n');
  write('src/a.ts', 'export const a = 1;\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'ftie@example.invalid');
  git(root, 'config', 'user.name', 'ftie');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  expect(await main(['trust', '--cwd', root], {}, io(base, true).io)).toBe(0);
  const begin = io(base);
  expect(
    await main(
      ['task', 'begin', 'ftie3', '--scope', 'AGENTS.md', '--scope', 'src/**', '--json', '--cwd', root],
      {},
      begin.io,
    ),
  ).toBe(0);
  const id = JSON.parse(begin.out.join('')).data.task_id as string;
  write('AGENTS.md', '# Reglas\n- nueva\n');
  expect(await main(['task', 'submit', id, '--json', '--cwd', root], {}, io(base).io)).toBe(6);
  return { root, base, id };
}

const state = async (root: string, base: string, id: string) => {
  const r = io(base);
  await main(['task', 'status', id, '--json', '--cwd', root], {}, r.io);
  return JSON.parse(r.out.join('')).data.state as string;
};

describe('FTIE-3 · CLI', () => {
  it('R3: --ci con CI=true ya no aprueba ni desbloquea', async () => {
    const { root, base, id } = await awaitingTask();
    const r = io(base);
    const code = await main(['task', 'approve', id, '--ci', '--json', '--cwd', root], { CI: 'true' }, r.io);
    expect(code).toBe(6);
    expect(await state(root, base, id)).toBe('AWAITING_APPROVAL');
  });

  it('legacy: con TTY y confirmación aprueba como L1 declarativo', async () => {
    const { root, base, id } = await awaitingTask();
    expect(await main(['task', 'approve', id, '--cwd', root], {}, io(base, true).io)).toBe(0);
    expect(await state(root, base, id)).toBe('COMPLETED');
    const events = readFileSync(join(root, `.foker/tasks/${id}.events.jsonl`), 'utf8')
      .trim()
      .split('\n');
    expect(JSON.parse(events.at(-1) as string)).toMatchObject({ assurance: 'L1', to: 'COMPLETED' });
  });

  it('auth status informa legacy y auth challenge sin registro falla cerrado', async () => {
    const { root, base, id } = await awaitingTask();
    const s = io(base);
    expect(await main(['auth', 'status', '--json', '--cwd', root], {}, s.io)).toBe(0);
    expect(JSON.parse(s.out.join('')).data).toMatchObject({ mode: 'legacy', profile: 'legacy' });
    const c = io(base);
    const code = await main(
      ['auth', 'challenge', 'task.approve', '--task', id, '--identity', 'approver', '--json', '--cwd', root],
      {},
      c.io,
    );
    expect(code).not.toBe(0);
    expect(c.out.join('')).toContain('registry_missing');
  });

  it('auth sign exige TTY de la persona', async () => {
    const { root, base } = await awaitingTask();
    const r = io(base);
    expect(await main(['auth', 'sign', 'x.json', '--key', 'k', '--json', '--cwd', root], {}, r.io)).not.toBe(0);
    expect(r.out.join('')).toContain('terminal interactivo');
  });
});

describe('FTIE-3 · auditoría MCP', () => {
  it('ninguna herramienta MCP concede permisos reservados (approve, reject, unblock, trust, auth)', () => {
    const names = mcpTools().map((t) => t.name);
    for (const name of names) expect(name).not.toMatch(/approve|reject|unblock|trust|auth|registry|sign/);
  });
});
