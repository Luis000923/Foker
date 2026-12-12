import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type IO, main } from '../src/main.js';

let root: string;
let config: string;

async function init() {
  const out: string[] = [];
  const io: IO = {
    stdout: (t) => out.push(t),
    stderr: () => {},
    isTTY: false,
    confirm: async () => false,
    prompt: async () => '',
  };
  const env = { XDG_CONFIG_HOME: config, APPDATA: config };
  const code = await main(['init', '--skip-spec', '--non-interactive', '--json', '--cwd', root], env, io);
  return { code, files: (JSON.parse(out.join('')) as { data: { files: string[] } }).data.files };
}
const gitignore = () => readFile(join(root, '.gitignore'), 'utf8');
const ignored = (path: string) => {
  try {
    execFileSync('git', ['check-ignore', '-q', path], { cwd: root });
    return true;
  } catch {
    return false;
  }
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'foker-init-ignore-'));
  config = await mkdtemp(join(tmpdir(), 'foker-init-ignore-cfg-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(config, { recursive: true, force: true });
});

describe('foker init · .gitignore', () => {
  it('en un proyecto npm sin .gitignore ignora node_modules además del estado de Foker', async () => {
    await writeFile(join(root, 'package.json'), '{"name":"demo","version":"1.0.0"}\n');
    const { code, files } = await init();
    expect(code).toBe(0);
    expect(files).toContain('.gitignore');
    expect(await gitignore()).toBe('.foker/*\n!.foker/project.json\nnode_modules/\n');
    expect(ignored('node_modules/foo/index.js')).toBe(true);
    expect(ignored('.foker/x.json')).toBe(true);
    expect(ignored('.foker/project.json')).toBe(false);
  });

  it('respeta las reglas del usuario: no reordena ni duplica node_modules', async () => {
    await writeFile(join(root, 'package.json'), '{"name":"demo"}\n');
    await writeFile(join(root, '.gitignore'), 'dist\n/node_modules\n# mío');
    expect((await init()).code).toBe(0);
    expect(await gitignore()).toBe('dist\n/node_modules\n# mío\n.foker/*\n!.foker/project.json\n');
  });

  it.each([['node_modules/**\n'], ['node_modules/*\n!node_modules/keep.js\n'], ['node_modules/\n!node_modules/\n']])(
    'no altera reglas propias sobre node_modules: %j',
    async (rules) => {
      await writeFile(join(root, 'package.json'), '{"name":"demo"}\n');
      await writeFile(join(root, '.gitignore'), rules);
      expect((await init()).code).toBe(0);
      expect(await gitignore()).toBe(`${rules}.foker/*\n!.foker/project.json\n`);
    },
  );

  it('un comentario sobre node_modules no cuenta como regla', async () => {
    await writeFile(join(root, 'package.json'), '{"name":"demo"}\n');
    await writeFile(join(root, '.gitignore'), '# node_modules\n.foker/\n');
    expect((await init()).code).toBe(0);
    expect(await gitignore()).toBe('# node_modules\n.foker/\nnode_modules/\n');
  });

  it('conserva CRLF al añadir reglas', async () => {
    await writeFile(join(root, 'package.json'), '{"name":"demo"}\n');
    await writeFile(join(root, '.gitignore'), '.foker/\r\n');
    expect((await init()).code).toBe(0);
    expect(await gitignore()).toBe('.foker/\r\nnode_modules/\r\n');
  });

  it('sin package.json no añade node_modules', async () => {
    expect((await init()).code).toBe(0);
    expect(await gitignore()).toBe('.foker/*\n!.foker/project.json\n');
  });

  it('si ya ignora ambos no reescribe el archivo', async () => {
    await writeFile(join(root, 'package.json'), '{"name":"demo"}\n');
    const before = 'node_modules/\r\n.foker/\r\n';
    await writeFile(join(root, '.gitignore'), before);
    const { code, files } = await init();
    expect(code).toBe(0);
    expect(files).not.toContain('.gitignore');
    expect(await gitignore()).toBe(before);
  });
});
