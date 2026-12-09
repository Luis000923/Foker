import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { type IO, main } from '../src/main.js';

// Los hooks se ejecutan como en Git real: un script sh que invoca la CLI compilada.
const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'foker-gs-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const wrapper = join(mkdtempSync(join(tmpdir(), 'foker-gs-bin-')), 'foker');
  writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${bin}" "$@"\n`);
  chmodSync(wrapper, 0o755);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FOKER_BIN: wrapper,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  };
  delete env['FOKER_SANITIZER_SKIP'];
  let n = 0;
  const commit = (args: string[], extra: NodeJS.ProcessEnv = {}) => {
    writeFileSync(join(root, `f${++n}`), String(n));
    execFileSync('git', ['add', '-A'], { cwd: root });
    execFileSync('git', ['commit', '-q', ...args], { cwd: root, env: { ...env, ...extra }, stdio: 'pipe' });
    return execFileSync('git', ['log', '-1', '--format=%B'], { cwd: root, encoding: 'utf8' }).replace(/\n+$/, '\n');
  };
  return { root, env, commit, hook: (name: string) => join(root, '.git/hooks', name) };
}

async function cli(root: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  const out: string[] = [];
  const io: IO = { stdout: (t) => out.push(t), stderr: () => {}, isTTY: false };
  const code = await main(['git-sanitizer', ...args, '--json', '--cwd', root], env, io);
  return { code, data: (JSON.parse(out.join('')) as { data: Record<string, unknown> }).data };
}

describe('foker git-sanitizer', () => {
  it('limpia en git commit -m y con editor; Git registra solo el mensaje limpio', async () => {
    const { root, env, commit } = repo();
    expect((await cli(root, ['install'], env)).code).toBe(0);
    expect(
      commit(['-m', 'feat(auth): add JWT authentication\n\n@claude @codex\nImplemented middleware.\nCloses #42']),
    ).toBe('feat(auth): add JWT authentication\n\nImplemented middleware.\nCloses #42\n');
    // Editor (o agente/IDE que escribe el archivo): actúa commit-msg, la segunda validación.
    const editor = `sh -c 'printf "fix: x\\n\\nBody for dev@claude.ai\\n@devin\\n" > "$1"' -`;
    expect(commit([], { GIT_EDITOR: editor })).toBe('fix: x\n\nBody for dev@claude.ai\n');
    // Autor y fecha los decide Git, no el sanitizer.
    expect(execFileSync('git', ['log', '-1', '--format=%an <%ae>'], { cwd: root, encoding: 'utf8' }).trim()).toBe(
      't <t@t>',
    );
  });

  it('desactivado (config o FOKER_SANITIZER_SKIP) respeta el comportamiento normal de Git', async () => {
    const { root, env, commit } = repo();
    await cli(root, ['install'], env);
    expect(commit(['-m', 'fix: keep @claude'], { FOKER_SANITIZER_SKIP: '1' })).toBe('fix: keep @claude\n');
    writeFileSync(join(root, 'foker.config.yaml'), 'version: 1\ncommit_sanitizer:\n  enabled: false\n');
    expect(commit(['-m', 'fix: keep @codex'])).toBe('fix: keep @codex\n');
  });

  it('compone con un hook ajeno y la desinstalación lo deja byte a byte como estaba', async () => {
    const { root, env, commit, hook } = repo();
    const foreign = '#!/bin/sh\nhead -1 "$1" > "$(git rev-parse --git-dir)/seen"\n';
    writeFileSync(hook('commit-msg'), foreign);
    chmodSync(hook('commit-msg'), 0o750);
    const install = await cli(root, ['install'], env);
    expect((install.data['changes'] as { hook: string; action: string }[]).map((c) => `${c.hook}:${c.action}`)).toEqual(
      ['prepare-commit-msg:created', 'commit-msg:composed'],
    );
    expect((await cli(root, ['install'], env)).data['changes']).toMatchObject([
      { action: 'unchanged' },
      { action: 'unchanged' },
    ]);
    commit(['-m', '@claude feat: hello']);
    // El hook ajeno sigue ejecutándose y recibe el mensaje ya limpio.
    expect(readFileSync(join(root, '.git/seen'), 'utf8')).toBe('feat: hello\n');
    const status = await cli(root, ['status'], env);
    expect(status.data).toMatchObject({ active: true, hooks: [{ state: 'installed' }, { state: 'composed' }] });

    const uninstall = await cli(root, ['uninstall'], env);
    expect((uninstall.data['changes'] as { action: string }[]).map((c) => c.action)).toEqual(['deleted', 'removed']);
    expect(readFileSync(hook('commit-msg'), 'utf8')).toBe(foreign);
    if (process.platform !== 'win32') expect(statSync(hook('commit-msg')).mode & 0o777).toBe(0o750);
    expect(existsSync(hook('prepare-commit-msg'))).toBe(false);
    expect(commit(['-m', 'fix: now @claude stays'])).toBe('fix: now @claude stays\n');
  });

  it('no toca hooks que no puede componer y respeta husky (core.hooksPath)', async () => {
    const { root, env, hook } = repo();
    const python = '#!/usr/bin/env python3\nprint("x")\n';
    writeFileSync(hook('commit-msg'), python);
    const result = await cli(root, ['install'], env);
    expect(result.data['changes']).toMatchObject([{ action: 'created' }, { action: 'skipped' }]);
    expect(readFileSync(hook('commit-msg'), 'utf8')).toBe(python);

    const husky = repo();
    mkdirSync(join(husky.root, '.husky/_'), { recursive: true });
    writeFileSync(join(husky.root, '.husky/commit-msg'), 'npx --no -- commitlint --edit "$1"\n');
    execFileSync('git', ['config', 'core.hooksPath', '.husky/_'], { cwd: husky.root });
    const installed = await cli(husky.root, ['install'], husky.env);
    expect(installed.data).toMatchObject({ manager: 'husky', dir: join(husky.root, '.husky') });
    expect(readFileSync(join(husky.root, '.husky/commit-msg'), 'utf8')).toMatch(
      /^# >>> foker git-sanitizer >>>[\s\S]*# <<< foker git-sanitizer <<<\nnpx --no -- commitlint --edit "\$1"\n$/,
    );
    expect(existsSync(join(husky.root, '.husky/_/commit-msg'))).toBe(false);
  });

  it('hook: nunca corrompe ni bloquea por un fallo propio', async () => {
    const { root, env } = repo();
    const latin1 = join(root, 'MSG');
    writeFileSync(latin1, Buffer.from([0x66, 0x69, 0x78, 0x20, 0xe9, 0x20, 0x40, 0x63, 0x6c, 0x61, 0x75, 0x64, 0x65]));
    const before = readFileSync(latin1);
    expect((await cli(root, ['hook', 'commit-msg', 'MSG'], env)).code).toBe(0);
    expect(readFileSync(latin1)).toEqual(before);
    expect((await cli(root, ['hook', 'commit-msg', 'missing'], env)).data).toMatchObject({ changed: false });
    writeFileSync(join(root, 'foker.config.yaml'), 'version: 1\ncommit_sanitizer: {agents: [1]}\n');
    writeFileSync(join(root, 'MSG2'), 'fix: @claude');
    expect((await cli(root, ['hook', 'prepare-commit-msg', 'MSG2', 'message'], env)).code).toBe(0);
    expect(readFileSync(join(root, 'MSG2'), 'utf8')).toBe('fix: @claude');
  });

  it('test y config: prueba sin commits y gestiona agentes y reglas', async () => {
    const { root, env, commit } = repo();
    expect((await cli(root, ['test'], env)).code).toBe(0);
    const single = await cli(root, ['test', 'fix: a @claude'], env);
    expect(single.data).toMatchObject({ output: 'fix: a', changed: true });
    await expect(cli(root, ['config', '--add-agent', 'mybot'], env)).resolves.toMatchObject({ code: 2 });

    writeFileSync(join(root, 'foker.config.yaml'), '# comentario propio\nversion: 1\n');
    const edited = await cli(
      root,
      ['config', '--add-agent', '@MyBot', '--remove-agent', 'foker', '--rule', 'remove_empty_lines=false'],
      env,
    );
    expect(edited.data).toMatchObject({ agents: ['claude', 'codex', 'devin', 'opencode', 'antigravity', 'mybot'] });
    expect(readFileSync(join(root, 'foker.config.yaml'), 'utf8')).toMatch(/^# comentario propio\n/);
    expect((await cli(root, ['config', '--rule', 'evil=true'], env)).code).toBe(2);
    expect((await cli(root, ['test', 'fix: @mybot ok @foker'], env)).data).toMatchObject({ output: 'fix: ok @foker' });

    await cli(root, ['install'], env);
    commit(['-m', 'feat: one\n\n@claude']);
    commit(['-m', 'feat: two'], { FOKER_SANITIZER_SKIP: '1' });
    expect((await cli(root, ['test', '--limit', '5'], env)).data).toMatchObject({ commits: [] });
    commit(['-m', 'feat: three @codex'], { FOKER_SANITIZER_SKIP: '1' });
    const history = await cli(root, ['test', '--limit', '5'], env);
    expect((history.data['commits'] as unknown[]).length).toBe(1);
  });
});
