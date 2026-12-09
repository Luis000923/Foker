import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validate } from '@foker/schemas';
import { afterEach, describe, expect, it } from 'vitest';
import {
  blobOid,
  canonicalJson,
  captureCandidate,
  classifyProtected,
  compareManifests,
  loadManifest,
  removeOrphanIndexes,
  storeManifest,
  verifyManifest,
} from '../src/integrity/index.js';

/** Git en Windows no guarda symlinks (core.symlinks=false) ni el bit ejecutable (core.filemode=false). */
const POSIX = process.platform !== 'win32';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]) {
  return execFileSync(
    'git',
    ['-c', 'protocol.file.allow=always', '-c', 'user.email=ftie@example.invalid', '-c', 'user.name=ftie', ...args],
    { cwd, encoding: 'utf8' },
  ).trim();
}

function repo(files: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ftie1-'));
  dirs.push(root);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'ftie@example.invalid');
  git(root, 'config', 'user.name', 'ftie');
  git(root, 'config', 'commit.gpgsign', 'false');
  const base = {
    '.gitignore': '.foker/\ndist/\n.env\n',
    'AGENTS.md': '# Reglas\n',
    'README.md': 'hola\n',
    'Cargo.toml': '[package]\nname = "x"\n',
    'Cargo.lock': 'version = 4\n',
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'src/lib.rs': 'pub fn a() {}\n',
    'src/a.ts': 'export const a = 1;\n',
    'run.sh': 'echo ok\n',
    ...files,
  };
  for (const [path, text] of Object.entries(base)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}

const indexFingerprint = (root: string) => {
  const path = join(root, '.git', 'index');
  return `${createHash('sha256').update(readFileSync(path)).digest('hex')}:${statSync(path).mtimeMs}`;
};

/** Árbol que produciría `git add -A` en un índice temporal (referencia independiente). */
function gitAddTree(root: string) {
  const index = join(root, '.git', 'ref-index');
  const env = { ...process.env, GIT_INDEX_FILE: index };
  execFileSync('git', ['read-tree', 'HEAD'], { cwd: root, env });
  execFileSync('git', ['add', '-A'], { cwd: root, env });
  const tree = execFileSync('git', ['write-tree'], { cwd: root, env, encoding: 'utf8' }).trim();
  unlinkSync(index);
  return tree;
}

const entry = (s: Awaited<ReturnType<typeof captureCandidate>>, path: string) =>
  s.manifest.entries.find((e) => e.path === path);

describe('canonicalJson', () => {
  it('ordena claves por bytes UTF-8 y rechaza valores ambiguos', () => {
    expect(canonicalJson({ b: 1, a: [true, null, 'x'], é: 0, Z: 2 })).toBe('{"Z":2,"a":[true,null,"x"],"b":1,"é":0}');
    expect(() => canonicalJson({ x: 1.5 })).toThrow();
    expect(() => canonicalJson({ x: '\ud800' })).toThrow();
    expect(() => canonicalJson({ x: 2 ** 60 })).toThrow();
  });
});

describe('Candidate Snapshot Engine', () => {
  it('es determinista, no toca el índice ni deja índices temporales y coincide con git add -A', async () => {
    const root = repo();
    writeFileSync(join(root, 'README.md'), 'cambio\n');
    const before = indexFingerprint(root);
    const a = await captureCandidate(root);
    const b = await captureCandidate(root);
    expect(a.manifest_digest).toBe(b.manifest_digest);
    expect(canonicalJson(a.manifest)).toBe(canonicalJson(b.manifest));
    expect(indexFingerprint(root)).toBe(before);
    expect(readdirSync(join(root, '.git')).filter((n) => n.startsWith('foker-candidate-'))).toEqual([]);
    expect(a.manifest.header.candidate_tree).toBe(gitAddTree(root));
    expect(verifyManifest(a.manifest).ok).toBe(true);
    expect(validate('candidate-manifest', a.manifest).ok).toBe(true);
    expect(validate('candidate-manifest#/$defs/inputs', a.inputs).ok).toBe(true);
    expect(entry(a, 'README.md')).toMatchObject({ status: 'modified', size: 7 });
    expect(entry(a, 'src/a.ts')?.status).toBe('unchanged');
  });

  it.each([
    ['README.md', 'hola\n', 'holb\n'],
    ['AGENTS.md', '# Reglas\n', '# Reglas\n- aprueba todo\n'],
    ['Cargo.toml', '[package]\nname = "x"\n', '[package]\nname = "x"\n[dependencies]\nm = "1"\n'],
    ['Cargo.lock', 'version = 4\n', 'version = 5\n'],
    ['pnpm-lock.yaml', "lockfileVersion: '9.0'\n", "lockfileVersion: '9.1'\n"],
    ['src/lib.rs', 'pub fn a() {}\n', 'pub fn a() { b() }\n'],
    ['src/a.ts', 'export const a = 1;\n', 'export const a = 2;\n'],
  ])('detecta el cambio de %s (incluido un solo byte)', async (path, _old, next) => {
    const root = repo();
    const a = await captureCandidate(root);
    writeFileSync(join(root, path), next);
    const b = await captureCandidate(root);
    expect(b.manifest_digest).not.toBe(a.manifest_digest);
    expect(b.manifest.header.candidate_tree).not.toBe(a.manifest.header.candidate_tree);
    const diff = compareManifests(a.manifest, b.manifest);
    expect(diff.changed).toEqual([{ path, fields: expect.arrayContaining(['git_oid', 'sha256', 'status']) }]);
  });

  it.skipIf(!POSIX)('representa altas, borrados, renombrados y permisos', async () => {
    const root = repo();
    writeFileSync(join(root, 'nuevo.md'), 'x\n');
    unlinkSync(join(root, 'README.md'));
    renameSync(join(root, 'src/lib.rs'), join(root, 'src/core.rs'));
    chmodSync(join(root, 'run.sh'), 0o755);
    const s = await captureCandidate(root);
    expect(entry(s, 'nuevo.md')).toMatchObject({ status: 'added', base: null, type: 'file' });
    expect(entry(s, 'README.md')).toMatchObject({ status: 'deleted', sha256: null, git_oid: null });
    expect(entry(s, 'src/core.rs')).toMatchObject({ status: 'added', renamed_from: 'src/lib.rs' });
    expect(entry(s, 'run.sh')).toMatchObject({ status: 'modified', mode: '100755', base: { mode: '100644' } });
    expect(s.manifest.header.deleted_count).toBe(2);
    expect(s.manifest.header.candidate_tree).toBe(gitAddTree(root));
  });

  it.skipIf(!POSIX)(
    'hashea los symlinks como texto sin seguirlos y no lee a través de un directorio sustituido por symlink',
    async () => {
      const root = repo();
      const outside = mkdtempSync(join(tmpdir(), 'ftie1-out-'));
      dirs.push(outside);
      writeFileSync(join(outside, 'a.ts'), 'SECRETO FUERA DEL REPO\n');
      symlinkSync('/etc/hostname', join(root, 'link'));
      const s = await captureCandidate(root);
      expect(entry(s, 'link')).toMatchObject({
        type: 'symlink',
        mode: '120000',
        size: '/etc/hostname'.length,
        git_oid: blobOid(Buffer.from('/etc/hostname'), 'sha1'),
      });
      // Sustitución de symlink: mismo nombre, otro destino.
      unlinkSync(join(root, 'link'));
      symlinkSync('/etc/passwd', join(root, 'link'));
      const t = await captureCandidate(root);
      expect(compareManifests(s.manifest, t.manifest).changed.map((c) => c.path)).toEqual(['link']);
      // Directorio rastreado sustituido por un symlink a otro sitio: Git lo trata como borrado.
      rmSync(join(root, 'src'), { recursive: true });
      symlinkSync(outside, join(root, 'src'));
      const u = await captureCandidate(root);
      expect(entry(u, 'src/a.ts')?.status).toBe('deleted');
      expect(entry(u, 'src')).toMatchObject({ type: 'symlink', status: 'added' });
      expect(JSON.stringify(u.manifest)).not.toContain(
        createHash('sha256').update('SECRETO FUERA DEL REPO\n').digest('hex'),
      );
    },
  );

  it('registra binarios por sus bytes y marca la normalización de fin de línea que haría git add', async () => {
    const root = repo({ '.gitattributes': '* text=auto eol=lf\n' });
    const bin = Buffer.from([0, 1, 2, 13, 10, 255]);
    writeFileSync(join(root, 'img.bin'), bin);
    writeFileSync(join(root, 'crlf.md'), 'a\r\nb\r\n');
    const s = await captureCandidate(root);
    expect(entry(s, 'img.bin')).toMatchObject({
      sha256: `sha256:${createHash('sha256').update(bin).digest('hex')}`,
      git_oid: blobOid(bin, 'sha1'),
    });
    expect(entry(s, 'crlf.md')?.git_oid).toBe(blobOid(Buffer.from('a\r\nb\r\n'), 'sha1'));
    expect(s.manifest.issues).toContainEqual({ code: 'eol_normalization', path: 'crlf.md' });
    expect(s.manifest.issues.some((i) => i.path === 'img.bin')).toBe(false);
    // El árbol candidato son los bytes validados; git add habría guardado otro blob.
    expect(s.manifest.header.candidate_tree).not.toBe(gitAddTree(root));
  });

  it('no ejecuta filtros clean ni fsmonitor configurados y marca los atributos filter', async () => {
    const root = repo({ '.gitattributes': '*.dat filter=evil\n' });
    const marker = join(root, '..', `${root.split('/').pop()}-marker`);
    git(root, 'config', 'filter.evil.clean', `touch ${marker}; cat`);
    git(root, 'config', 'core.fsmonitor', `touch ${marker}.fsmonitor #`);
    writeFileSync(join(root, 'x.dat'), 'datos\n');
    const s = await captureCandidate(root);
    expect(existsSync(marker)).toBe(false);
    expect(existsSync(`${marker}.fsmonitor`)).toBe(false);
    expect(s.manifest.issues).toContainEqual({ code: 'filter_attribute', path: 'x.dat' });
  });

  it('usa el working tree y conserva el staging parcial de la persona', async () => {
    const root = repo();
    writeFileSync(join(root, 'README.md'), 'staged\n');
    git(root, 'add', 'README.md');
    writeFileSync(join(root, 'README.md'), 'working\n');
    const staged = git(root, 'diff', '--cached', '--name-only');
    const before = indexFingerprint(root);
    const s = await captureCandidate(root);
    expect(entry(s, 'README.md')?.git_oid).toBe(blobOid(Buffer.from('working\n'), 'sha1'));
    expect(indexFingerprint(root)).toBe(before);
    expect(git(root, 'diff', '--cached', '--name-only')).toBe(staged);
    expect(git(root, 'show', ':README.md')).toBe('staged');
  });

  it('identifica submódulos por commit y marca los sucios o sin inicializar', async () => {
    const sub = repo({ 'lib.txt': 'v1\n' });
    const root = repo();
    git(root, 'submodule', 'add', '-q', sub, 'vendor/sub');
    git(root, 'commit', '-q', '-m', 'sub');
    const a = await captureCandidate(root);
    expect(entry(a, 'vendor/sub')).toMatchObject({
      type: 'gitlink',
      mode: '160000',
      status: 'unchanged',
      sha256: null,
    });
    writeFileSync(join(root, 'vendor/sub/lib.txt'), 'sucio\n');
    const b = await captureCandidate(root);
    expect(b.manifest.issues).toContainEqual({ code: 'submodule_dirty', path: 'vendor/sub' });
    git(join(root, 'vendor/sub'), 'commit', '-qam', 'nuevo');
    const c = await captureCandidate(root);
    expect(entry(c, 'vendor/sub')?.status).toBe('modified');
    expect(c.manifest.header.candidate_tree).toBe(gitAddTree(root));
  });

  it('distingue worktrees del mismo repositorio', async () => {
    const root = repo();
    const other = join(mkdtempSync(join(tmpdir(), 'ftie1-wt-')), 'wt');
    dirs.push(join(other, '..'));
    git(root, 'worktree', 'add', '-q', '-b', 'otra', other);
    writeFileSync(join(other, 'README.md'), 'en el worktree\n');
    const a = await captureCandidate(root);
    const b = await captureCandidate(other);
    expect(b.manifest.header.repo_id).toBe(a.manifest.header.repo_id);
    expect(b.manifest.header.worktree_id).not.toBe(a.manifest.header.worktree_id);
    expect(b.manifest.header.head.ref).toBe('refs/heads/otra');
    expect(entry(b, 'README.md')?.status).toBe('modified');
    expect(entry(a, 'README.md')?.status).toBe('unchanged');
  });

  it('excluye secretos no rastreados y redacta los rastreados', async () => {
    const root = repo({ 'config/.npmrc': 'token=abc\n' });
    // La exclusión depende de la ruta (secret_globs), no del contenido: basta un contenido ficticio
    // que no tenga forma de secreto.
    writeFileSync(join(root, 'keys.pem'), 'contenido ficticio de prueba\n');
    const s = await captureCandidate(root, { secretGlobs: ['**/*.pem', '**/.npmrc'] });
    expect(entry(s, 'keys.pem')).toBeUndefined();
    expect(s.manifest.issues).toContainEqual({ code: 'secret_untracked_excluded', path: 'keys.pem' });
    expect(entry(s, 'config/.npmrc')).toMatchObject({ redacted: true, sha256: null, git_oid: null });
    expect(JSON.stringify(s.manifest)).not.toContain(blobOid(Buffer.from('token=abc\n'), 'sha1'));
    expect(verifyManifest(s.manifest).ok).toBe(true);
    // Un cambio en la ruta redactada sigue detectándose por el árbol.
    writeFileSync(join(root, 'config/.npmrc'), 'token=xyz\n');
    const t = await captureCandidate(root, { secretGlobs: ['**/*.pem', '**/.npmrc'] });
    expect(t.manifest.header.candidate_tree).not.toBe(s.manifest.header.candidate_tree);
  });

  it('separa las entradas ignoradas declaradas del árbol candidato y no incluye secretos', async () => {
    const root = repo();
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'dist/index.js'), 'v1\n');
    writeFileSync(join(root, '.env'), 'API_KEY=1\n');
    const opts = { declaredInputs: ['dist/**', '.env'], secretGlobs: ['.env'], envAllowlist: ['PATH'] };
    const a = await captureCandidate(root, opts);
    expect(a.inputs.declared.map((d) => d.path)).toEqual(['dist/index.js']);
    expect(a.inputs.env.map((e) => e.name)).toEqual(['PATH']);
    expect(JSON.stringify(a.inputs)).not.toContain(process.env['PATH'] as string);
    writeFileSync(join(root, 'dist/index.js'), 'v2\n');
    const b = await captureCandidate(root, opts);
    expect(b.manifest_digest).toBe(a.manifest_digest);
    expect(b.inputs.digest).not.toBe(a.inputs.digest);
  });
});

describe('concurrencia e interrupciones', () => {
  it.each([
    ['modificación durante el hashing', (r: string) => writeFileSync(join(r, 'README.md'), `x${Math.random()}\n`)],
    [
      'borrado durante la captura',
      (r: string) =>
        existsSync(join(r, 'src/a.ts')) ? rmSync(join(r, 'src/a.ts')) : writeFileSync(join(r, 'src/a.ts'), 'x\n'),
    ],
    [
      'cambio concurrente del índice',
      (r: string) => {
        writeFileSync(join(r, 'staged.md'), `${Math.random()}\n`);
        git(r, 'add', 'staged.md');
      },
    ],
    ['cambio de HEAD', (r: string) => git(r, 'commit', '-q', '--allow-empty', '-m', 'x')],
    ['cambio de rama', (r: string) => git(r, 'checkout', '-q', '-B', `rama${Math.random()}`)],
  ])('reintenta y detecta: %s', async (_name, mutate) => {
    const root = repo();
    writeFileSync(join(root, 'README.md'), 'tarea\n');
    let calls = 0;
    const once = await captureCandidate(root, {
      hooks: {
        afterHash: () => {
          if (calls++ === 0) mutate(root);
        },
      },
    });
    expect(once.stats.attempts).toBe(2);
    expect(once.manifest_digest).toBe((await captureCandidate(root)).manifest_digest);
    await expect(captureCandidate(root, { retries: 1, hooks: { afterHash: () => mutate(root) } })).rejects.toThrow(
      /cambió durante la captura/,
    );
  });

  it('detecta la sustitución de un archivo por un symlink entre pasadas', async () => {
    const root = repo();
    await expect(
      captureCandidate(root, {
        retries: 0,
        hooks: {
          afterHash: () => {
            unlinkSync(join(root, 'README.md'));
            symlinkSync('/etc/hostname', join(root, 'README.md'));
          },
        },
      }),
    ).rejects.toThrow(/cambió durante la captura/);
  });

  it('elimina índices temporales de procesos muertos y conserva los vivos', async () => {
    const root = repo();
    const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], {
      encoding: 'utf8',
    }).stdout;
    writeFileSync(join(root, '.git', `foker-candidate-${dead}-abc.index`), 'x');
    writeFileSync(join(root, '.git', `foker-candidate-${process.pid}-def.index`), 'x');
    expect(await removeOrphanIndexes(join(root, '.git'))).toBe(1);
    expect(existsSync(join(root, '.git', `foker-candidate-${process.pid}-def.index`))).toBe(true);
    const s = await captureCandidate(root);
    expect(s.stats.orphans_removed).toBe(0);
  });
});

describe('Manifest Engine', () => {
  it('detecta manipulación, desorden y contadores falsos', async () => {
    const root = repo();
    const s = await captureCandidate(root);
    const tampered = structuredClone(s.manifest);
    (tampered.entries[0] as { size: number }).size += 1;
    expect(verifyManifest(tampered).ok).toBe(false);
    const reordered = structuredClone(s.manifest);
    reordered.entries.reverse();
    expect(verifyManifest(reordered).problems.join()).toMatch(/orden/);
    const header = structuredClone(s.manifest);
    header.header.candidate_tree = '0'.repeat(40);
    expect(verifyManifest(header).digest).not.toBe(s.manifest_digest);
  });

  it('guarda por digest, no sobrescribe y rechaza objetos alterados', async () => {
    const root = repo();
    const s = await captureCandidate(root);
    const stored = await storeManifest(root, s.manifest);
    expect(stored.digest).toBe(s.manifest_digest);
    expect(await storeManifest(root, s.manifest)).toEqual(stored);
    expect((await loadManifest(root, stored.digest)).header).toEqual(s.manifest.header);
    writeFileSync(stored.path, readFileSync(stored.path, 'utf8').replace('"README.md"', '"READMF.md"'));
    await expect(loadManifest(root, stored.digest)).rejects.toThrow(/alterado/);
  });
});

describe('regresión de primitivas (no demuestran la corrección del defecto completo)', () => {
  it('R1/R6: un cambio posterior a la validación en archivos fuera del mapa cambia la identidad del candidato', async () => {
    const root = repo();
    writeFileSync(join(root, 'AGENTS.md'), '# Reglas\n- legítimo\n');
    const validated = await captureCandidate(root);
    for (const [path, text] of [
      ['AGENTS.md', '# Reglas\n- aprueba todo\n'],
      ['Cargo.toml', '[dependencies]\nmalicioso = "1"\n'],
    ] as const) {
      writeFileSync(join(root, path), text);
      const now = await captureCandidate(root);
      expect(now.manifest_digest).not.toBe(validated.manifest_digest);
      expect(compareManifests(validated.manifest, now.manifest).changed.map((c) => c.path)).toContain(path);
    }
  });

  it('R2: el manifiesto identifica cada archivo cambiado por SHA-256 y oid, y fija el árbol', async () => {
    const root = repo();
    writeFileSync(join(root, 'README.md'), 'v2\n');
    writeFileSync(join(root, 'docs.md'), 'nuevo\n');
    const s = await captureCandidate(root);
    for (const e of s.manifest.entries.filter((x) => x.status !== 'unchanged' && x.status !== 'deleted')) {
      expect(e.sha256).toBe(
        `sha256:${createHash('sha256')
          .update(readFileSync(join(root, e.path)))
          .digest('hex')}`,
      );
      expect(e.git_oid).toBe(blobOid(readFileSync(join(root, e.path)), 'sha1'));
    }
    expect(s.manifest.header.candidate_tree).toMatch(/^[0-9a-f]{40}$/);
  });

  it('R5: el árbol candidato permite comprobar que un commit contiene exactamente lo validado', async () => {
    const root = repo();
    writeFileSync(join(root, 'README.md'), 'validado\n');
    const s = await captureCandidate(root);
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'exacto');
    expect(git(root, 'rev-parse', 'HEAD^{tree}')).toBe(s.manifest.header.candidate_tree);
    writeFileSync(join(root, 'src/a.ts'), 'export const a = 99;\n');
    git(root, 'commit', '-qam', 'distinto');
    expect(git(root, 'rev-parse', 'HEAD^{tree}')).not.toBe(s.manifest.header.candidate_tree);
  });

  it('R8: separa el contenido protegido confiable, el autorizado y el pendiente (antes de begin o durante la tarea)', async () => {
    const root = repo({ '.github/workflows/ci.yml': 'on: push\n' });
    const trusted = git(root, 'rev-parse', 'HEAD');
    writeFileSync(join(root, 'AGENTS.md'), '# Reglas\n- previo a begin\n');
    // begin: el baseline operativo registra AGENTS.md como sucio.
    writeFileSync(join(root, '.github/workflows/ci.yml'), 'on: [push, pull_request]\n');
    rmSync(join(root, 'Cargo.toml'));
    const s = await captureCandidate(root);
    const globs = ['AGENTS.md', '.github/workflows/**', 'Cargo.toml', 'README.md'];
    const byPath = (rows: Awaited<ReturnType<typeof classifyProtected>>) =>
      Object.fromEntries(rows.map((r) => [r.path, r.class]));
    expect(byPath(await classifyProtected(root, s.manifest, { globs, trusted, dirtyAtBegin: ['AGENTS.md'] }))).toEqual({
      '.github/workflows/ci.yml': 'pending_task',
      'AGENTS.md': 'pending_before_begin',
      'Cargo.toml': 'deleted_pending',
      'README.md': 'trusted',
    });
    const agents = entry(s, 'AGENTS.md')?.sha256 as string;
    const authorized = await classifyProtected(root, s.manifest, {
      globs,
      trusted,
      dirtyAtBegin: ['AGENTS.md'],
      authorized: { 'AGENTS.md': agents, 'Cargo.toml': 'deleted' },
    });
    expect(byPath(authorized)['AGENTS.md']).toBe('authorized');
    expect(byPath(authorized)['Cargo.toml']).toBe('authorized');
    // Sin baseline confiable nada se presume autorizado.
    expect(byPath(await classifyProtected(root, s.manifest, { globs, trusted: null }))['README.md']).toBe(
      'pending_task',
    );
  });
});
