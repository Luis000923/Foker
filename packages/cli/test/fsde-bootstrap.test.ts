import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { main } from '../src/main.js';

it('el mapa del checkout descarta un worktree anidado incluso al refrescar un índice previo', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fsde-map-'));
  try {
    const nested = '.claude/worktrees/revision';
    await mkdir(join(root, nested), { recursive: true });
    for (const path of ['map.ts', `${nested}/map.ts`]) {
      await writeFile(join(root, path), 'export function map() {}\n');
    }
    const refresh = async () => {
      let output = '';
      const code = await main(
        ['map', '--cwd', root, '--json'],
        {},
        {
          stdout: (s) => {
            output += s;
          },
          stderr: (s) => {
            throw new Error(s);
          },
          isTTY: false,
        },
      );
      expect(code, output).toBe(0);
      return JSON.parse(output).data;
    };
    expect((await refresh()).files).toBe(2);
    const ignores = await readFile(new URL('../../../.gitignore', import.meta.url));
    await writeFile(join(root, '.gitignore'), ignores);
    expect(await refresh()).toMatchObject({ files: 1, removed: [`${nested}/map.ts`] });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
