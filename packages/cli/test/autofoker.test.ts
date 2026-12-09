import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type IO, main } from '../src/main.js';

function io(tty = false) {
  const out: string[] = [];
  const value: IO = {
    stdout: (t) => out.push(t),
    stderr: () => {},
    isTTY: tty,
    prompt: async () => '',
    confirm: async () => false,
  };
  return { io: value, out };
}
const json = (out: string[]) =>
  JSON.parse(out.join('')) as { ok: boolean; exit_code: number; data: Record<string, unknown> };

const ANSWERS = {
  schema_version: 1,
  name: 'TareaApp',
  app_kind: 'saas',
  problem: 'Equipos pequeños pierden tareas en chats',
  requirements: { schema_version: 1, idea: 'Gestor de tareas', product: { type: 'saas' } },
};

describe('foker autofoker', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'foker-autofoker-'));
    await writeFile(join(root, 'package.json'), '{"name":"tareas"}\n');
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('sin TTY y sin --answers no se cuelga: exit 6 con needs_answers', async () => {
    const { io: value, out } = io();
    expect(await main(['autofoker', '--plan', '--json', '--cwd', root], {}, value)).toBe(6);
    expect(json(out).data['needs_answers']).toBe(true);
    expect(existsSync(join(root, 'foker/project/PROJECT.md'))).toBe(false);
  });

  it('--plan --answers genera los documentos; --status y next informan el estado', async () => {
    await writeFile(join(root, 'answers.json'), JSON.stringify(ANSWERS));
    const plan = io();
    expect(await main(['autofoker', '--plan', '--json', '--cwd', root, '--answers', 'answers.json'], {}, plan.io)).toBe(
      0,
    );
    for (const p of ['PROJECT.md', 'PLAN.md', 'BACKLOG.md', 'ARCHITECTURE.md'])
      expect(existsSync(join(root, 'foker/project', p))).toBe(true);
    expect(existsSync(join(root, 'foker/config/models.yaml'))).toBe(true);

    const status = io();
    expect(await main(['autofoker', '--status', '--json', '--cwd', root], {}, status.io)).toBe(0);
    expect(json(status.out).data).toMatchObject({ mode: 'plan', phase: 'planning', design_approved: false });

    const next = io();
    expect(await main(['autofoker', 'next', '--json', '--cwd', root], {}, next.io)).toBe(0);
    expect(JSON.stringify(json(next.out).data)).toContain('P01');
  });
});
