import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type IO, main } from '../src/main.js';

function io() {
  const out: string[] = [];
  const value: IO = {
    stdout: (t) => out.push(t),
    stderr: () => {},
    isTTY: false,
    prompt: async () => '',
    confirm: async () => false,
  };
  return { io: value, out };
}
const json = (out: string[]) =>
  JSON.parse(out.join('')) as {
    ok: boolean;
    exit_code: number;
    data: Record<string, unknown> & unknown[];
    errors: { message: string }[];
  };

describe('foker dev', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'foker-dev-'));
    await writeFile(join(root, 'package.json'), '{"name":"app"}\n');
    await writeFile(join(root, 'a.ts'), 'export const a = 1;\n');
    execFileSync('git', ['init', '-q'], { cwd: root });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('descubrimiento sin cargar agentes ni modelos: help, commands, agents, skills, models, status', async () => {
    const help = io();
    expect(await main(['dev', 'help', 'explain', '--json', '--cwd', root], {}, help.io)).toBe(0);
    expect(json(help.out).data).toMatchObject({ name: 'explain', agent: 'foker-analyst', source: 'builtin' });
    const list = io();
    expect(await main(['dev', 'commands', '--category', 'security', '--json', '--cwd', root], {}, list.io)).toBe(0);
    expect((json(list.out).data as unknown as { name: string }[]).map((c) => c.name)).toEqual([
      'security',
      'pentest',
      'deps',
      'hardening',
      'secrets',
    ]);
    for (const action of ['agents', 'skills', 'models', 'status']) {
      const r = io();
      expect(await main(['dev', action, '--json', '--cwd', root], {}, r.io), action).toBe(0);
    }
  });

  it('ejecuta un comando, devuelve el brief y lo cierra con finish', async () => {
    const run = io();
    expect(await main(['dev', 'explain', 'a.ts', '--json', '--cwd', root], {}, run.io)).toBe(0);
    const brief = json(run.out).data as unknown as { run_id: string; agent: { name: string }; mode: string };
    expect(brief).toMatchObject({ agent: { name: 'foker-analyst' }, mode: 'analyze' });
    const done = io();
    expect(
      await main(
        ['dev', 'finish', brief.run_id, '--result', 'success', '--input-tokens', '1200', '--json', '--cwd', root],
        {},
        done.io,
      ),
    ).toBe(0);
    expect(json(done.out).data).toMatchObject({ status: 'success', input_tokens: 1200, cost: null });
  });

  it('errores claros: comando desconocido, modo inválido y permisos con barrera sin TTY', async () => {
    const unknown = io();
    expect(await main(['dev', 'analise', '--json', '--cwd', root], {}, unknown.io)).toBe(2);
    expect(json(unknown.out).errors[0]?.message).toMatch(/analyze/);
    const mode = io();
    expect(await main(['dev', 'explain', 'a.ts', '--mode', 'yolo', '--json', '--cwd', root], {}, mode.io)).toBe(2);
    const gated = io();
    expect(
      await main(['dev', 'cherry-pick', 'abc1234', '--mode', 'execute', '--json', '--cwd', root], {}, gated.io),
    ).toBe(6);
    expect(json(gated.out).data).toMatchObject({ status: 'needs_authorization' });
  });
});
