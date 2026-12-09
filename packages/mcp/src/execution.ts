import { execCheck, execExitCode, FokerError, loadConfig, readLog, TrustStore } from '@foker/engine';

// El operador selecciona los checks y fija su hash al registrar el servidor. No es un grant.
export interface ExecutionBinding {
  checks: string[];
  hash: string;
}

export async function executionTool(
  root: string,
  binding: ExecutionBinding,
  issued: Set<string>,
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
  trustBaseDir?: string,
): Promise<{ data: Record<string, unknown>; text: string }> {
  if (name === 'foker_exec') {
    const check = String(args['check']);
    if (!binding.checks.includes(check)) throw new FokerError('FKR-POL-001', 'Check no publicado en este servidor.');
    const r = await execCheck(root, check, {
      mode: 'adaptive',
      expectedCommandsHash: binding.hash,
      budgetTokens: 600,
      signal,
      ...(trustBaseDir ? { trustBaseDir } : {}),
    });
    // No convertir un id secuencial en acceso a los logs de otros clientes o sesiones.
    issued.add(r.ref);
    if (issued.size > 100) issued.delete(issued.values().next().value as string);
    const incomplete = Boolean(r.optimizer_error || r.log.dropped_bytes);
    return {
      data: { ref: r.ref, exit: execExitCode(r), status: r.command.status, ...(incomplete ? { incomplete } : {}) },
      text:
        Buffer.byteLength(r.summary.text) <= 4096
          ? r.summary.text
          : `exit=${execExitCode(r)} ${r.command.status}: foker_log ${r.ref}`,
    };
  }
  const ref = String(args['ref']);
  if (!issued.has(ref)) throw new FokerError('FKR-POL-001', 'Referencia no emitida en esta conexión.');
  const { commandsHash } = await loadConfig(root);
  if (commandsHash !== binding.hash || !(await new TrustStore(trustBaseDir).isTrusted(root, commandsHash)))
    throw new FokerError('FKR-POL-010', 'Confianza obsoleta.');
  const from = Number(args['line'] ?? 1);
  const offset = Number(args['offset'] ?? 0);
  const { lines } = await readLog(root, ref, { from, to: from + 8, limit: 9 });
  if (offset > (lines[0]?.text.length ?? 0)) throw new FokerError('FKR-INP-001', 'Offset fuera de línea.');
  let left = 1024;
  const page = [];
  let next: { line: number; offset: number } | undefined;
  for (const l of lines) {
    const start = l.n === from ? offset : 0;
    if (!left || page.length === 8) {
      next = { line: l.n, offset: start };
      break;
    }
    const part = l.text.slice(start, start + left);
    page.push([l.n, l.stream, part]);
    left -= part.length;
    if (start + part.length < l.text.length) {
      next = { line: l.n, offset: start + part.length };
      break;
    }
  }
  // JSON escapa controles; el contenido nunca forma parte del contrato de autorización.
  return { data: { ref, ...(next ? { next } : {}) }, text: JSON.stringify({ tool_output: page }) };
}
