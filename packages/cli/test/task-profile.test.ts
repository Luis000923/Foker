import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { main } from '../src/main.js';

async function run(root: string, args: string[]) {
  let out = '';
  const code = await main(
    [...args, '--cwd', root, '--json'],
    {},
    {
      stdout: (s) => {
        out += s;
      },
      stderr: (s) => {
        out += s;
      },
      isTTY: false,
    },
  );
  return { code, json: JSON.parse(out) };
}

async function tasks(root: string) {
  return readdir(join(root, '.foker/tasks')).then(
    (names) => names.filter((n) => n.startsWith('tsk_') && n.endsWith('.json')),
    () => [],
  );
}

// FSDE-P1-05: `task begin` aceptaba un perfil inexistente y el fallo aparecía en `submit`.
it('task begin rechaza un perfil inexistente antes de crear la tarea', async () => {
  const root = await mkdtemp(join(tmpdir(), 'foker-profile-'));
  try {
    await writeFile(join(root, 'a.ts'), 'export const a = 1;\n');
    const missing = await run(root, ['task', 'begin', 'x', '--scope', 'a.ts']);
    expect(missing.code).not.toBe(0);
    expect(JSON.stringify(missing.json.errors)).toContain('FKR-VAL-001');
    expect(JSON.stringify(missing.json.errors)).toContain('ninguno');
    expect(await tasks(root)).toEqual([]);

    await writeFile(
      join(root, 'foker.config.yaml'),
      'version: 1\nvalidation:\n  profiles:\n    quick: { checks: [secrets] }\n  checks:\n    secrets: { builtin: secret-scan }\n',
    );
    const wrong = await run(root, ['task', 'begin', 'x', '--scope', 'a.ts', '--profile', 'default']);
    expect(JSON.stringify(wrong.json.errors)).toContain('quick');
    expect(await tasks(root)).toEqual([]);

    const ok = await run(root, ['task', 'begin', 'x', '--scope', 'a.ts', '--profile', 'quick']);
    expect(ok.code, JSON.stringify(ok.json)).toBe(0);
    expect(ok.json.data.profile).toBe('quick');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
