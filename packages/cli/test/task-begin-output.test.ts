import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASELINE_DIRTY_SAMPLE } from '@foker/engine';
import { expect, it } from 'vitest';
import { main } from '../src/main.js';

const CONFIG =
  'version: 1\nvalidation:\n  profiles:\n    quick: { checks: [secrets] }\n  checks:\n    secrets: { builtin: secret-scan }\n';

async function begin(root: string) {
  let out = '';
  const code = await main(
    ['task', 'begin', 'x', '--scope', 'a.ts', '--profile', 'quick', '--cwd', root, '--json'],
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
  const json = JSON.parse(out);
  expect(code, out).toBe(0);
  const stored = JSON.parse(await readFile(join(root, '.foker/tasks', `${json.data.task_id}.json`), 'utf8'));
  return { out, baseline: json.data.baseline, stored: stored.baseline };
}

async function repo(files: string[]) {
  const root = await mkdtemp(join(tmpdir(), 'foker-dirty-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  await writeFile(join(root, 'a.ts'), 'export const a = 1;\n');
  await writeFile(join(root, 'foker.config.yaml'), CONFIG);
  for (const f of files) {
    await mkdir(join(root, f, '..'), { recursive: true });
    await writeFile(join(root, f), 'x\n');
  }
  return root;
}

// ADF-003 / ADR-049: `task begin --json` volcaba todos los archivos sin rastrear en baseline.dirty_files.
it('task begin proyecta dirty_files como MCP y conserva la lista completa en el registro', async () => {
  const files = [
    ...Array.from({ length: 300 }, (_, i) => `node_modules/pkg/f${i}.js`),
    ...Array.from({ length: 5 }, (_, i) => `junk/f${String(i).padStart(2, '0')}.txt`),
  ];
  const root = await repo(files);
  try {
    const { out, baseline, stored } = await begin(root);
    expect(BASELINE_DIRTY_SAMPLE).toBe(20);
    expect(baseline.dirty_files).toContain('junk/f04.txt');
    // Sin filtro, las rutas node_modules/ entrarían en la muestra: hay menos de 20 de otro tipo.
    const others = stored.dirty_files.filter((p: string) => !p.startsWith('node_modules/')).sort();
    expect(others.length).toBeLessThan(20);
    expect(baseline.dirty_files).toEqual(others);
    expect(baseline.dirty_files_truncated).toBe(true);
    expect(baseline.dirty_files_total).toBe(stored.dirty_files.length);
    expect(stored.dirty_files.length).toBeGreaterThanOrEqual(files.length);
    expect(stored.dirty_files_total).toBeUndefined();
    expect(out.length).toBeLessThan(5000);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('task begin filtra node_modules por segmento y lo marca como recorte', async () => {
  const root = await repo(['a/node_modules/x.js', 'a/my_node_modules/x.js']);
  try {
    const { baseline, stored } = await begin(root);
    expect(baseline.dirty_files).toContain('a/my_node_modules/x.js');
    expect(baseline.dirty_files).not.toContain('a/node_modules/x.js');
    expect(stored.dirty_files).toContain('a/node_modules/x.js');
    expect(baseline.dirty_files_truncated).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('task begin añade los contadores aunque no haya recorte', async () => {
  const root = await repo([]);
  try {
    const { baseline, stored } = await begin(root);
    expect(baseline.dirty_files).toEqual([...stored.dirty_files].sort());
    expect(baseline.dirty_files_total).toBe(stored.dirty_files.length);
    expect(baseline.dirty_files_truncated).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
