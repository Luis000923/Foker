import { constants } from 'node:fs';
import { mkdir, open, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { FokerError } from '@foker/core';
import type { CheckResult, Finding, GateResult, SealedEvidence, SealedTelemetry, SealRecord } from '@foker/schemas';
import { validate } from '@foker/schemas';
import { canonicalDigest, canonicalJson, compareBytes } from './canonical.js';

/**
 * Sealed Evidence v2 (FTIE-2).
 *
 * - `evidence.json` (`foker.evidence/2`): parte **estable**. Identidad, candidato, contexto, resultados
 *   normalizados y verificador. `evidence_digest` es el SHA-256 de su JSON canónico sin ese campo.
 * - `telemetry.json` (`foker.telemetry/1`): horas, duraciones, colas de salida y mensajes. Lleva el
 *   digest de la evidencia a la que pertenece y no entra en la equivalencia.
 * - `seal.json`: se escribe el último. Un directorio de revisión sin sello es un registro incompleto
 *   (interrupción) y nunca cuenta como evidencia.
 *
 * Cada revisión vive en `.foker/runs/<task>/<attempt>/r<n>/` y se crea con `mkdir` exclusivo; los
 * archivos se escriben con `wx` y `fsync`. No son inmutables: un proceso con permisos sobre `.foker/`
 * puede reescribirlos. La alteración es detectable contra un ancla externa (el digest en el evento del
 * ledger, más adelante en una aprobación firmada).
 */

export const EVIDENCE_SCHEMA = 'foker.evidence/2';
export const TELEMETRY_SCHEMA = 'foker.telemetry/1';

export type StableFinding = SealedEvidence['gates'][number]['findings'][number];

/** Hallazgo normalizado: lo que identifica el problema, sin el texto variable. */
export function stableFinding(f: Finding): StableFinding {
  return {
    rule: f.rule ?? null,
    code: f.code ?? null,
    file: f.file ?? null,
    line: f.line ?? null,
    severity: f.severity ?? null,
  };
}

function sortFindings(list: StableFinding[]) {
  return list
    .map((f) => [canonicalJson(f), f] as const)
    .sort(([a], [b]) => compareBytes(a, b))
    .map(([, f]) => f);
}

export function stableGates(gates: GateResult[]): SealedEvidence['gates'] {
  return gates.map((g) => ({
    gate: g.gate,
    status: g.status,
    findings: sortFindings(g.findings.map(stableFinding)),
  }));
}

export function stableChecks(gates: GateResult[], commandDigests: Record<string, string>): SealedEvidence['checks'] {
  return gates.flatMap((g) =>
    (g.checks ?? []).map((c: CheckResult) => ({
      gate: g.gate,
      check: c.check,
      command_digest: commandDigests[c.check] ?? null,
      status: c.status,
      exit_code: c.exit_code,
      findings_digest: canonicalDigest(sortFindings(c.findings.map(stableFinding))),
    })),
  );
}

export function telemetryFrom(
  evidenceDigest: string,
  gates: GateResult[],
  extra: Omit<SealedTelemetry, 'schema' | 'evidence_digest' | 'checks' | 'messages'>,
): SealedTelemetry {
  return {
    schema: TELEMETRY_SCHEMA,
    evidence_digest: evidenceDigest,
    ...extra,
    checks: gates.flatMap((g) =>
      (g.checks ?? []).map((c) => ({
        gate: g.gate,
        check: c.check,
        duration_ms: c.duration_ms,
        output_tail: c.output_tail,
      })),
    ),
    messages: gates.flatMap((g) =>
      g.findings
        .filter((f) => f.message)
        .map((f) => ({ gate: g.gate, ...stableFinding(f), message: f.message as string })),
    ),
  };
}

/** Calcula `evidence_digest` y devuelve la evidencia sellada. */
export function sealEvidence(body: Omit<SealedEvidence, 'evidence_digest'>): SealedEvidence {
  return { ...body, evidence_digest: canonicalDigest(body) } as SealedEvidence;
}

export interface EvidenceCheck {
  ok: boolean;
  problems: string[];
}

/** Comprueba esquema y digest de una evidencia v2 ya leída. */
export function verifySealedEvidence(value: unknown): EvidenceCheck {
  const problems: string[] = [];
  const schema = validate('evidence-v2', value);
  if (!schema.ok) problems.push(`esquema: ${JSON.stringify(schema.issues).slice(0, 300)}`);
  const evidence = value as SealedEvidence;
  if (evidence && typeof evidence === 'object' && 'evidence_digest' in evidence) {
    const { evidence_digest, ...body } = evidence;
    try {
      if (canonicalDigest(body) !== evidence_digest) problems.push('evidence_digest no corresponde al contenido');
    } catch (error) {
      problems.push(`no canónica: ${(error as Error).message}`);
    }
  }
  return { ok: problems.length === 0, problems };
}

export async function fsyncDir(path: string) {
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY).catch(() => null);
  if (!handle) return;
  try {
    await handle.sync();
  } catch {
    // Algunos sistemas de archivos no permiten fsync de directorios.
  } finally {
    await handle.close();
  }
}

/** Escritura exclusiva (`wx`) y durable (`fsync` del archivo y del directorio). Nunca sobrescribe. */
export async function writeDurable(path: string, data: string): Promise<void> {
  const handle = await open(
    path,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  );
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fsyncDir(dirname(path));
}

export interface StoredEvidence {
  dir: string;
  revision: number;
  evidence: string;
  telemetry: string;
  seal: string;
}

/** Reserva la siguiente revisión libre con `mkdir` exclusivo (dos procesos nunca comparten una). */
export async function reserveRevision(
  root: string,
  taskId: string,
  attempt: number,
): Promise<{ dir: string; revision: number }> {
  const parent = join(root, '.foker/runs', taskId, String(attempt));
  await mkdir(parent, { recursive: true });
  for (let revision = 1; revision < 10_000; revision++) {
    const dir = join(parent, `r${revision}`);
    try {
      await mkdir(dir, { mode: 0o700 });
      return { dir, revision };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new FokerError('FKR-VAL-003', 'Demasiadas revisiones de evidencia');
}

export async function storeSealed(
  dir: string,
  evidence: SealedEvidence,
  telemetry: SealedTelemetry,
): Promise<{ seal: SealRecord; paths: { evidence: string; telemetry: string; seal: string } }> {
  const check = verifySealedEvidence(evidence);
  if (!check.ok) throw new FokerError('FKR-INT-001', `Evidencia v2 inválida: ${check.problems.join('; ')}`);
  const evidenceText = `${canonicalJson(evidence)}\n`;
  const telemetryText = `${canonicalJson(telemetry)}\n`;
  const paths = {
    evidence: join(dir, 'evidence.json'),
    telemetry: join(dir, 'telemetry.json'),
    seal: join(dir, 'seal.json'),
  };
  await writeDurable(paths.evidence, evidenceText);
  await writeDurable(paths.telemetry, telemetryText);
  const seal: SealRecord = {
    schema: 'foker.seal/1',
    evidence_digest: evidence.evidence_digest,
    telemetry_digest: canonicalDigest(telemetry),
    result: evidence.result,
  };
  await writeDurable(paths.seal, `${canonicalJson(seal)}\n`);
  return { seal, paths };
}

export interface LoadedSealed {
  evidence: SealedEvidence;
  telemetry: SealedTelemetry | null;
  seal: SealRecord;
  problems: string[];
}

/** Lee y comprueba una revisión: sello presente, digests coherentes, esquema válido. */
export async function loadSealed(dir: string): Promise<LoadedSealed> {
  const read = async (name: string) => JSON.parse(await readFile(join(dir, name), 'utf8')) as unknown;
  const seal = (await read('seal.json').catch(() => null)) as SealRecord | null;
  if (!seal) throw new FokerError('FKR-INT-001', `Registro de evidencia incompleto (sin sello): ${dir}`);
  const evidence = (await read('evidence.json')) as SealedEvidence;
  const telemetry = (await read('telemetry.json').catch(() => null)) as SealedTelemetry | null;
  const problems = [...verifySealedEvidence(evidence).problems];
  if (!validate('evidence-v2#/$defs/seal', seal).ok) problems.push('sello con formato inválido');
  if (seal.evidence_digest !== evidence.evidence_digest) problems.push('el sello no corresponde a la evidencia');
  if (seal.result !== evidence.result) problems.push('el resultado del sello no coincide');
  if (!telemetry) problems.push('falta la telemetría');
  else {
    if (canonicalDigest(telemetry) !== seal.telemetry_digest) problems.push('telemetría alterada');
    if (telemetry.evidence_digest !== evidence.evidence_digest) problems.push('telemetría de otra evidencia');
  }
  return { evidence, telemetry, seal, problems };
}

/** Revisiones sin sello (escritura interrumpida) de una tarea. */
export async function incompleteRevisions(root: string, taskId: string): Promise<string[]> {
  const out: string[] = [];
  const base = join(root, '.foker/runs', taskId);
  for (const attempt of await readdir(base).catch(() => [] as string[])) {
    if (!/^\d+$/.test(attempt)) continue;
    for (const rev of await readdir(join(base, attempt)).catch(() => [] as string[])) {
      if (!/^r\d+$/.test(rev)) continue;
      const sealed = await readFile(join(base, attempt, rev, 'seal.json')).then(
        () => true,
        () => false,
      );
      if (!sealed) out.push(`.foker/runs/${taskId}/${attempt}/${rev}`);
    }
  }
  return out.sort(compareBytes);
}
