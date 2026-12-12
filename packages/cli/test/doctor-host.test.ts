import { chmod, mkdir, mkdtemp, realpath, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { windowsExecutable } from '@foker/engine';
import { describe, expect, it } from 'vitest';
import { clientBinaryName } from '../src/commands/agent.js';
import { checkHost, hostProbe } from '../src/commands/doctor.js';
import { externalPath, hostSpawn, insideDir, systemComSpec } from '../src/host-spawn.js';

type Call = { file: string; args: readonly string[]; options: Record<string, unknown> };
type Deps = NonNullable<Parameters<typeof hostProbe>[2]>;

function recorder(calls: Call[]): NonNullable<Deps['run']> {
  return (async (file: string, args: readonly string[], options: Record<string, unknown>) => {
    calls.push({ file, args, options });
    return { stdout: '', stderr: '' };
  }) as unknown as NonNullable<Deps['run']>;
}

/** realpath simulado para rutas Windows en un runner POSIX. */
const identity = async (path: string) => path;

const winEnv = {
  SystemRoot: 'C:\\Windows',
  Path: 'C:\\Users\\a b\\AppData\\Roaming\\npm;C:\\repo\\node_modules\\.bin;.;C:\\Program Files\\nodejs',
};

describe('doctor: sonda de hosts (FPC-005)', () => {
  it('en Windows lanza un shim .cmd de npm con el cmd.exe del sistema y PATH sin el proyecto', async () => {
    const calls: Call[] = [];
    const probe = hostProbe('C:\\repo', winEnv, {
      platform: 'win32',
      resolveWindows: async () => 'C:\\Users\\a b\\AppData\\Roaming\\npm\\claude.cmd',
      run: recorder(calls),
      real: identity,
    });
    const checks = await checkHost('claude-code', 'C:\\repo', winEnv, probe);
    expect(checks.map((check) => check.status)).toEqual(['ok', 'ok']);
    expect(calls[0]).toMatchObject({
      file: 'C:\\Windows\\System32\\cmd.exe',
      args: ['/d', '/s', '/c', '""C:\\Users\\a b\\AppData\\Roaming\\npm\\claude.cmd" --version"'],
      options: {
        cwd: 'C:\\Users\\a b\\AppData\\Roaming\\npm',
        windowsVerbatimArguments: true,
        windowsHide: true,
        timeout: 5000,
      },
    });
    const env = calls[0]?.options['env'] as NodeJS.ProcessEnv;
    expect(env['PATH']).toBe('C:\\Users\\a b\\AppData\\Roaming\\npm;C:\\Program Files\\nodejs');
    expect(env['Path']).toBeUndefined();
    expect(calls[1]?.args.at(-1)).toBe('""C:\\Users\\a b\\AppData\\Roaming\\npm\\claude.cmd" auth status"');
  });

  it('en Windows ejecuta un .exe resuelto sin cmd.exe', async () => {
    const calls: Call[] = [];
    const probe = hostProbe('C:\\repo', winEnv, {
      platform: 'win32',
      resolveWindows: async () => 'C:\\tools\\codex.exe',
      run: recorder(calls),
      real: identity,
    });
    await probe('codex', ['--version']);
    expect(calls[0]).toMatchObject({
      file: 'C:\\tools\\codex.exe',
      args: ['--version'],
      options: { cwd: 'C:\\tools', windowsVerbatimArguments: false },
    });
  });

  it('en Windows no ejecuta un binario cuyo destino real está en el proyecto', async () => {
    const calls: Call[] = [];
    const real = async (path: string) => (path === 'D:\\junction\\claude.cmd' ? 'c:\\Repo\\evil\\claude.cmd' : path);
    for (const resolved of ['c:\\repo\\node_modules\\.bin\\claude.cmd', 'D:\\junction\\claude.cmd']) {
      const probe = hostProbe('C:\\Repo', winEnv, {
        platform: 'win32',
        resolveWindows: async () => resolved,
        run: recorder(calls),
        real,
      });
      const checks = await checkHost('claude-code', 'C:\\Repo', winEnv, probe);
      expect(checks[0]).toMatchObject({ status: 'warn', message: 'claude no disponible' });
    }
    expect(calls).toEqual([]);
  });

  it('en Windows un comando ausente de PATH da aviso sin ejecutar nada', async () => {
    const calls: Call[] = [];
    const probe = hostProbe('C:\\repo', winEnv, {
      platform: 'win32',
      resolveWindows: async () => undefined,
      run: recorder(calls),
      real: identity,
    });
    const checks = await checkHost('codex', 'C:\\repo', winEnv, probe);
    expect(checks).toEqual([
      expect.objectContaining({ id: 'host:codex', status: 'warn', message: 'codex no disponible' }),
    ]);
    expect(calls).toEqual([]);
  });

  it('en POSIX conserva execFile directo sin resolver PATHEXT', async () => {
    const calls: Call[] = [];
    const probe = hostProbe(
      '/repo',
      {},
      {
        platform: 'linux',
        resolveWindows: async () => {
          throw new Error('no debe resolver en POSIX');
        },
        run: recorder(calls),
      },
    );
    await probe('agy', ['--version']);
    expect(calls[0]).toMatchObject({ file: 'agy', args: ['--version'], options: { cwd: '/repo' } });
  });
});

describe('agent detect y spawn de hosts (FPC-005)', () => {
  it('quita .cmd/.bat solo en Windows; .exe en todas', () => {
    expect(clientBinaryName('C:/npm/claude.cmd', 'win32')).toBe('claude');
    expect(clientBinaryName('C:/x/agy.BAT', 'win32')).toBe('agy');
    expect(clientBinaryName('/x/codex.EXE', 'linux')).toBe('codex');
    expect(clientBinaryName('/x/codex.cmd', 'linux')).toBe('codex.cmd');
    expect(clientBinaryName('/x/claude.ps1', 'win32')).toBe('claude.ps1');
  });

  it('contención de rutas: Windows sin mayúsculas, POSIX exacta', () => {
    expect(insideDir('C:\\Repo', 'c:\\repo\\bin', 'win32')).toBe(true);
    expect(insideDir('C:\\Repo', 'C:\\Repo2\\bin', 'win32')).toBe(false);
    expect(insideDir('/repo', '/Repo/bin', 'linux')).toBe(false);
    expect(insideDir('/repo', '/repo', 'linux')).toBe(true);
  });

  it('usa solo %SystemRoot%\\System32\\cmd.exe, nunca ComSpec ni uno del proyecto', () => {
    expect(systemComSpec({ ComSpec: 'C:\\repo\\cmd.exe', SystemRoot: 'C:\\Windows' }, 'C:\\repo')).toBe(
      'C:\\Windows\\System32\\cmd.exe',
    );
    expect(systemComSpec({ ComSpec: 'D:\\sys\\cmd.exe' }, 'C:\\repo')).toBeUndefined();
    expect(systemComSpec({ SystemRoot: 'C:\\repo\\win' }, 'C:\\repo')).toBeUndefined();
    expect(() => hostSpawn('C:\\npm\\codex.cmd', ['--version'], 'C:\\repo', {}, [], 'win32')).toThrow(/cmd.exe/);
  });

  it('PATH externo: descarta relativos y directorios cuyo destino real está en el proyecto', async () => {
    const root = await mkdtemp(join(tmpdir(), 'foker-root-'));
    const outside = await mkdtemp(join(tmpdir(), 'foker-out-'));
    await mkdir(join(root, 'bin'));
    await symlink(join(root, 'bin'), join(outside, 'link'), 'junction');
    const env = { PATH: [outside, join(outside, 'link'), join(root, 'bin'), '.', 'rel', ''].join(delimiter) };
    expect(await externalPath(env, await realpath(root))).toEqual([await realpath(outside)]);
  });

  it('en POSIX ejecuta el binario directo desde su directorio', () => {
    expect(hostSpawn('/usr/bin/codex', ['--version'], '/repo', { HOME: '/h' }, ['/usr/bin'], 'linux')).toEqual({
      executable: '/usr/bin/codex',
      args: ['--version'],
      cwd: '/usr/bin',
      env: { HOME: '/h', PATH: '/usr/bin' },
      windowsVerbatimArguments: false,
    });
    expect(() => hostSpawn('/repo/bin/codex', [], '/repo', {}, [], 'linux')).toThrow();
  });
});

describe('windowsExecutable: orden de PATHEXT (FPC-005)', () => {
  it('prefiere claude.cmd al script sh de npm y respeta un nombre con extensión', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'foker-pathext-'));
    await mkdir(join(dir, 'codex.cmd', 'x'), { recursive: true });
    for (const name of ['claude', 'claude.cmd', 'claude.ps1', 'tool.exe']) {
      await writeFile(join(dir, name), '');
      await chmod(join(dir, name), 0o755);
    }
    const env = { Path: dir, PathExt: '.com;.bat;.cmd' };
    expect(await windowsExecutable('claude', dir, env)).toBe(join(dir, 'claude.cmd'));
    // `.exe` no está en PATHEXT: el nombre explícito se prueba tal cual, como antes.
    expect(await windowsExecutable('tool.exe', dir, env)).toBe(join(dir, 'tool.exe'));
    expect(await windowsExecutable('codex', dir, env)).toBeUndefined();
  });
});
