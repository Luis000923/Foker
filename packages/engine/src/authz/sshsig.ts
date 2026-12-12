/**
 * FTIE-3 · Proveedor SSHSIG sobre `ssh-keygen -Y` (ADR-048, decisión 2).
 *
 * - Sin criptografía propia: la verificación la hace `ssh-keygen -Y verify`. Este módulo solo analiza el
 *   formato (PROTOCOL.sshsig) para identificar la clave y el algoritmo antes de llamarlo, y para leer las
 *   marcas FIDO2 (UP/UV) que `ssh-keygen` ya ha comprobado.
 * - Foker nunca pide ni lee claves privadas. `sign` delega en `ssh-keygen -Y sign`, que pide la
 *   passphrase o el toque a la persona; sin `useAgent` se retira `SSH_AUTH_SOCK` para que una clave
 *   cargada en `ssh-agent` no firme en silencio.
 * - Una clave accesible al agente no es frontera de autorización humana (ADR-048, decisión 2).
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthorizationError } from './model.js';

/** Namespace SSHSIG de Foker: separa estas firmas de las de Git (`git`), ficheros (`file`) u otros usos. */
export const SSHSIG_NAMESPACE = 'foker-authz-v1';

/** Algoritmos de clave admitidos. Se excluyen RSA (firmas `ssh-rsa`/SHA-1 heredadas) y DSA. */
export const ALLOWED_KEY_TYPES = [
  'ssh-ed25519',
  'sk-ssh-ed25519@openssh.com',
  'ecdsa-sha2-nistp256',
  'sk-ecdsa-sha2-nistp256@openssh.com',
] as const;
export const ALLOWED_HASHES = ['sha512', 'sha256'] as const;
export const MIN_OPENSSH = { major: 8, minor: 2 };

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;

export interface PublicKey {
  type: string;
  blob: Buffer;
  /** `SHA256:<base64 sin relleno>`, como `ssh-keygen -l`. */
  fingerprint: string;
  /** Línea normalizada `tipo base64`, sin comentario. */
  line: string;
  fido2: boolean;
}

export interface ParsedSignature {
  publicKey: PublicKey;
  namespace: string;
  hashAlgorithm: string;
  signatureType: string;
  /** Marcas FIDO2 (solo claves `sk-*`). */
  flags: number | null;
  counter: number | null;
}

class Reader {
  private offset = 0;
  constructor(private readonly buf: Buffer) {}
  u32(): number {
    if (this.offset + 4 > this.buf.length) throw new Error('truncado');
    const v = this.buf.readUInt32BE(this.offset);
    this.offset += 4;
    return v;
  }
  byte(): number {
    if (this.offset + 1 > this.buf.length) throw new Error('truncado');
    return this.buf[this.offset++] as number;
  }
  bytes(n: number): Buffer {
    if (n > this.buf.length - this.offset) throw new Error('truncado');
    const out = this.buf.subarray(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }
  string(): Buffer {
    return this.bytes(this.u32());
  }
  done(): boolean {
    return this.offset === this.buf.length;
  }
}

const isAllowedType = (type: string) => (ALLOWED_KEY_TYPES as readonly string[]).includes(type);

function fingerprint(blob: Buffer): string {
  return `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`;
}

/** Analiza una clave pública OpenSSH (`tipo base64 [comentario]`). Rechaza tipos no admitidos. */
export function parsePublicKey(text: string): PublicKey {
  const parts = text.trim().split(/\s+/);
  const [type, b64] = parts;
  if (!type || !b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64))
    throw new AuthorizationError('key_invalid', 'Clave pública con formato inválido');
  if (!isAllowedType(type)) throw new AuthorizationError('algorithm_not_allowed', `Algoritmo no admitido: ${type}`);
  const blob = Buffer.from(b64, 'base64');
  let inner: string;
  try {
    inner = new Reader(blob).string().toString('latin1');
  } catch {
    throw new AuthorizationError('key_invalid', 'Clave pública truncada');
  }
  if (inner !== type) throw new AuthorizationError('key_invalid', 'El tipo declarado no coincide con la clave');
  return { type, blob, fingerprint: fingerprint(blob), line: `${type} ${b64}`, fido2: type.startsWith('sk-') };
}

/** Analiza una firma SSHSIG armada sin verificarla. */
export function parseSignature(armored: string): ParsedSignature {
  const text = armored.replace(/\r\n/g, '\n').trim();
  const m = /^-----BEGIN SSH SIGNATURE-----\n([A-Za-z0-9+/=\n]+)\n-----END SSH SIGNATURE-----$/.exec(text);
  if (!m?.[1]) throw new AuthorizationError('signature_invalid', 'Firma SSHSIG con armadura inválida');
  try {
    const r = new Reader(Buffer.from(m[1].replace(/\n/g, ''), 'base64'));
    if (r.bytes(6).toString('latin1') !== 'SSHSIG' || r.u32() !== 1) throw new Error('magia o versión');
    const keyBlob = r.string();
    const namespace = r.string().toString('utf8');
    r.string(); // reservado
    const hashAlgorithm = r.string().toString('latin1');
    const sig = new Reader(r.string());
    if (!r.done()) throw new Error('datos sobrantes');
    const keyType = new Reader(keyBlob).string().toString('latin1');
    const publicKey = parsePublicKey(`${keyType} ${keyBlob.toString('base64')}`);
    const signatureType = sig.string().toString('latin1');
    sig.string();
    let flags: number | null = null;
    let counter: number | null = null;
    if (publicKey.fido2) {
      flags = sig.byte();
      counter = sig.u32();
    }
    if (!sig.done()) throw new Error('firma con datos sobrantes');
    return { publicKey, namespace, hashAlgorithm, signatureType, flags, counter };
  } catch (error) {
    if (error instanceof AuthorizationError) throw error;
    throw new AuthorizationError('signature_invalid', `Firma SSHSIG mal formada (${(error as Error).message})`);
  }
}

export interface SshRun {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Entorno mínimo: sin agente SSH, sin variables del usuario que alteren `ssh-keygen`. */
/** Variables que Windows necesita para arrancar procesos (sin ellas OpenSSH for Windows no funciona). */
const WINDOWS_ENV = [
  'SystemRoot',
  'SYSTEMROOT',
  'windir',
  'SystemDrive',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'ProgramData',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'ProgramW6432',
  'CommonProgramFiles',
  'ALLUSERSPROFILE',
  'OS',
  'PROCESSOR_ARCHITECTURE',
  'NUMBER_OF_PROCESSORS',
  'USERNAME',
  'COMPUTERNAME',
];

function minimalEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'] ?? '/usr/bin:/bin', LC_ALL: 'C', HOME: tmpdir() };
  if (process.platform === 'win32') {
    for (const name of WINDOWS_ENV) if (process.env[name] !== undefined) env[name] = process.env[name];
    env['USERPROFILE'] = tmpdir();
    env['Path'] = env['PATH'] ?? '';
  }
  return { ...env, ...extra };
}

function run(
  bin: string,
  args: string[],
  options: { input?: Buffer; env: NodeJS.ProcessEnv; timeoutMs?: number; inherit?: boolean },
): Promise<SshRun> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      env: options.env,
      stdio: options.inherit ? ['inherit', 'pipe', 'inherit'] : ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = options.timeoutMs ? setTimeout(() => child.kill('SIGKILL'), options.timeoutMs) : null;
    child.stdout?.on('data', (d) => {
      stdout += d;
    });
    child.stderr?.on('data', (d) => {
      stderr += d;
    });
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      resolve({ code: null, stdout, stderr: String(error) });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    // Si ssh-keygen termina sin leer stdin, la escritura recibe EPIPE: el resultado lo dan su código de salida
    // y su stderr (evento close). Sin este manejador, el error del stream era una excepción no capturada que
    // tumbaba el proceso. Cualquier otro error de stdin queda en stderr del resultado.
    child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') stderr += `\n${String(error)}`;
    });
    if (!options.inherit) child.stdin?.end(options.input ?? Buffer.alloc(0));
  });
}

export interface VerifyRequest {
  message: Buffer;
  signature: string;
  /** Principal del allowed_signers temporal (el id de la identidad). */
  principal: string;
  /** Clave pública registrada. */
  publicKey: string;
  namespace?: string;
  /** Exige UV (PIN o biometría) en claves `sk-*`. */
  verifyRequired?: boolean;
  sshKeygen?: string;
  timeoutMs?: number;
}

export interface VerifiedSignature {
  parsed: ParsedSignature;
  fingerprint: string;
  userPresence: boolean | null;
  userVerification: boolean | null;
}

/**
 * Verifica una firma con `ssh-keygen -Y verify` contra un `allowed_signers` de una sola línea creado en un
 * directorio privado. Comprueba antes namespace, clave y algoritmos para dar motivos precisos.
 */
export async function verifySignature(req: VerifyRequest): Promise<VerifiedSignature> {
  const namespace = req.namespace ?? SSHSIG_NAMESPACE;
  if (!/^[A-Za-z0-9._@-]{1,64}$/.test(req.principal))
    throw new AuthorizationError('identity_invalid', 'Principal con caracteres no admitidos');
  const parsed = parseSignature(req.signature);
  const registered = parsePublicKey(req.publicKey);
  if (parsed.namespace !== namespace)
    throw new AuthorizationError('namespace_mismatch', `Namespace ${parsed.namespace}, se esperaba ${namespace}`);
  if (!(ALLOWED_HASHES as readonly string[]).includes(parsed.hashAlgorithm))
    throw new AuthorizationError('algorithm_not_allowed', `Hash no admitido: ${parsed.hashAlgorithm}`);
  if (!parsed.publicKey.blob.equals(registered.blob))
    throw new AuthorizationError('signer_mismatch', 'La firma no corresponde a la credencial de la identidad');
  if (parsed.signatureType !== registered.type)
    throw new AuthorizationError('algorithm_not_allowed', `Tipo de firma ${parsed.signatureType} inesperado`);
  const dir = await mkdtemp(join(tmpdir(), 'foker-sshsig-'));
  try {
    const options = [`namespaces="${namespace}"`];
    if (registered.fido2 && req.verifyRequired) options.push('verify-required');
    await writeFile(join(dir, 'allowed_signers'), `${req.principal} ${options.join(',')} ${registered.line}\n`, {
      mode: 0o600,
    });
    await writeFile(join(dir, 'msg.sig'), `${req.signature.trim()}\n`, { mode: 0o600 });
    const result = await run(
      req.sshKeygen ?? 'ssh-keygen',
      [
        '-Y',
        'verify',
        '-f',
        join(dir, 'allowed_signers'),
        '-I',
        req.principal,
        '-n',
        namespace,
        '-s',
        join(dir, 'msg.sig'),
      ],
      { input: req.message, env: minimalEnv(), timeoutMs: req.timeoutMs ?? 10_000 },
    );
    if (result.code === null) throw new AuthorizationError('verifier_unavailable', 'ssh-keygen no disponible');
    if (result.code !== 0 || !result.stdout.startsWith(`Good "${namespace}" signature for ${req.principal}`))
      throw new AuthorizationError('signature_invalid', 'Firma no válida para este desafío');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const flags = parsed.flags;
  const fido = flags !== null;
  const up = flags === null ? null : (flags & FLAG_UP) !== 0;
  const uv = flags === null ? null : (flags & FLAG_UV) !== 0;
  if (fido && !up) throw new AuthorizationError('presence_missing', 'Firma FIDO2 sin presencia de usuario');
  if (fido && req.verifyRequired && !uv)
    throw new AuthorizationError('verification_missing', 'Firma FIDO2 sin verificación de usuario (UV)');
  return { parsed, fingerprint: registered.fingerprint, userPresence: up, userVerification: uv };
}

export interface SignRequest {
  /** Ruta a la clave privada (o a la pública si `useAgent`). Foker no la lee: la abre `ssh-keygen`. */
  keyPath: string;
  file: string;
  namespace?: string;
  useAgent?: boolean;
  /** Hereda stdin/stderr para que la persona escriba la passphrase o vea la petición de toque. */
  interactive?: boolean;
  sshKeygen?: string;
  env?: NodeJS.ProcessEnv;
}

/** Firma un archivo con `ssh-keygen -Y sign`; devuelve la firma armada (`<file>.sig`). */
export async function signFile(req: SignRequest): Promise<string> {
  const env = { ...(req.env ?? process.env) };
  if (!req.useAgent) delete env['SSH_AUTH_SOCK'];
  const result = await run(
    req.sshKeygen ?? 'ssh-keygen',
    ['-Y', 'sign', '-q', '-f', req.keyPath, '-n', req.namespace ?? SSHSIG_NAMESPACE, req.file],
    { env, ...(req.interactive ? { inherit: true } : { timeoutMs: 30_000 }) },
  );
  if (result.code !== 0) throw new AuthorizationError('sign_failed', 'ssh-keygen no pudo firmar el desafío');
  return readFile(`${req.file}.sig`, 'utf8');
}

export interface SshCapabilities {
  available: boolean;
  version: string | null;
  major: number | null;
  minor: number | null;
  supported: boolean;
  fido2Types: boolean;
}

/** Versión de OpenSSH (`ssh -V`) y soporte de `-Y verify` con marcas FIDO2 (OpenSSH ≥ 8.2). */
export async function sshCapabilities(sshBin = 'ssh'): Promise<SshCapabilities> {
  const r = await run(sshBin, ['-V'], { env: minimalEnv(), timeoutMs: 5000 });
  const text = `${r.stderr}${r.stdout}`;
  const m = /OpenSSH_(?:for_Windows_)?(\d+)\.(\d+)/.exec(text);
  if (r.code === null || !m)
    return { available: false, version: null, major: null, minor: null, supported: false, fido2Types: false };
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const supported = major > MIN_OPENSSH.major || (major === MIN_OPENSSH.major && minor >= MIN_OPENSSH.minor);
  return {
    available: true,
    version: text.trim().split(/[,\s]/)[0] ?? null,
    major,
    minor,
    supported,
    fido2Types: supported,
  };
}
