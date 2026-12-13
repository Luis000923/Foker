/**
 * FST-006 · B-05: si `ssh-keygen` termina sin leer stdin (binario roto, opción rechazada, versión antigua), la
 * escritura del mensaje recibe EPIPE. Sin manejador, ese error del stream era una excepción no capturada que
 * tumbaba el proceso (CLI o servidor MCP) en vez de devolver «firma no válida». Se reproduce en un proceso hijo
 * con el engine compilado para que una excepción no capturada se vea como salida anómala, no como aviso de Vitest.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { builtPath } from '../../../scripts/lib/built.mjs';
import { signFile } from '../src/authz/sshsig.js';

const hasKeygen = spawnSync('ssh-keygen', ['-?'], { encoding: 'utf8' }).error === undefined;
const posix = process.platform !== 'win32';
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const CHILD = `
const [url, args] = process.argv.slice(2);
const { verifySignature } = await import(url);
const req = JSON.parse(args);
try {
  await verifySignature({ ...req, message: Buffer.alloc(8 * 1024 * 1024, 120) });
  process.stdout.write('ok');
} catch (error) {
  process.stdout.write('rechazo:' + (error.reason ?? error.code ?? error.message));
}
`;

describe('ssh-keygen que no lee stdin', () => {
  it.skipIf(!hasKeygen || !posix)('verifySignature rechaza la firma sin excepción no capturada', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'foker-epipe-'));
    dirs.push(dir);
    const key = join(dir, 'id');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fst', '-f', key]);
    writeFileSync(join(dir, 'msg'), 'desafío');
    const signature = await signFile({ keyPath: key, file: join(dir, 'msg') });
    // Sale al instante con 1 sin leer stdin: el mensaje de 8 MiB no cabe en el buffer de la tubería.
    const fake = join(dir, 'fake-keygen');
    writeFileSync(fake, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const script = join(dir, 'child.mjs');
    writeFileSync(script, CHILD);
    const req = {
      signature,
      principal: 'fst',
      publicKey: readFileSync(`${key}.pub`, 'utf8'),
      sshKeygen: fake,
    };
    const url = pathToFileURL(builtPath('engine', 'authz/sshsig.js')).href;
    const run = spawnSync(process.execPath, [script, url, JSON.stringify(req)], { encoding: 'utf8', timeout: 30_000 });
    expect(run.stderr).not.toContain('EPIPE');
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('rechazo:signature_invalid');
  });
});
