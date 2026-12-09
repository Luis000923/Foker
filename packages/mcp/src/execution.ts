import { execCheck, execExitCode, FokerError, isTrustedAuthorized, loadConfig, readLog } from '@foker/engine';

import { responseBudget, responseBytes } from './budget.js';

// El operador selecciona los checks y fija su hash al registrar el servidor. No es un grant.
export interface ExecutionBinding {
  checks: string[];
  hash: string;
  budgetTokens?: number;
}

export async function executionTool(
  root: string,
  binding: ExecutionBinding,
  issued: Map<string, string>,
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
  trustBaseDir?: string,
): Promise<{ data: Record<string, unknown>; text: string }> {
  const budget = responseBudget(binding.budgetTokens);
  const maxBytes = Math.floor(budget * 3.2);
  if (name === 'foker_exec') {
    const check = String(args['check']);
    if (!binding.checks.includes(check)) throw new FokerError('FKR-POL-001', 'Check no publicado en este servidor.');
    const r = await execCheck(root, check, {
      mode: 'adaptive',
      expectedCommandsHash: binding.hash,
      budgetTokens: budget - 48,
      signal,
      ...(trustBaseDir ? { trustBaseDir } : {}),
    });
    // No convertir un id secuencial en acceso a los logs de otros clientes o sesiones.
    if (r.log.revision) issued.set(r.ref, r.log.revision);
    if (issued.size > 100) issued.delete(issued.keys().next().value as string);
    const incomplete = Boolean(r.optimizer_error || r.log.dropped_bytes);
    const data = { ref: r.ref, exit: execExitCode(r), status: r.command.status, ...(incomplete ? { incomplete } : {}) };
    let text = r.summary.text;
    if (!incomplete && r.digest.small_output !== undefined) {
      const header = `exit=${data.exit} ${data.status} ${data.ref}`;
      const raw = r.digest.small_output
        ? `${header}\n${JSON.stringify({ tool_output: r.digest.small_output })}`
        : header;
      if (responseBytes(data, raw) < responseBytes(data, text)) text = raw;
    }
    if (responseBytes(data, text) <= maxBytes) return { data, text };
    const counts = { critical: 0, fail: 0, error: 0, warning: 0 };
    for (const group of r.digest.groups) counts[group.kind] += group.count;
    const severity = Object.entries(counts)
      .filter(([, n]) => n)
      .map(([kind, n]) => `${kind}=${n}`)
      .join(' ');
    return {
      data: { ...data, incomplete: true },
      text: [
        `exit=${data.exit} ${data.status}`,
        severity,
        r.digest.overflow.diagnostics ? `extra=${r.digest.overflow.diagnostics}` : '',
        `foker_log ${r.ref}`,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
  const ref = String(args['ref']);
  const expectedRevision = issued.get(ref);
  if (!expectedRevision) throw new FokerError('FKR-POL-001', 'Referencia no emitida en esta conexión.');
  const { commandsHash } = await loadConfig(root);
  if (
    commandsHash !== binding.hash ||
    !(await isTrustedAuthorized(root, commandsHash, trustBaseDir ? { trustBaseDir } : {}))
  )
    throw new FokerError('FKR-POL-010', 'Confianza obsoleta.');
  const from = Number(args['line'] ?? 1);
  const offset = Number(args['offset'] ?? 0);
  const { lines } = await readLog(root, ref, { expectedRevision, from, to: from + 8, limit: 9 });
  if ((from > 1 && !lines.length) || offset > (lines[0]?.text.length ?? 0))
    throw new FokerError('FKR-INP-001', 'Offset fuera de línea.');
  // Ensayar el tamaño serializado incluye ambos niveles de escape y el cursor.
  let left = 1024;
  const page: [number, string, string][] = [];
  let next: { line: number; offset: number } | undefined;
  for (const l of lines) {
    const start = l.n === from ? offset : 0;
    if (!left || page.length === 8) {
      next = { line: l.n, offset: start };
      break;
    }
    // Monotonicidad: reservar el peor cursor evita oscilación en un límite decimal.
    const fits = (count: number) =>
      responseBytes(
        { ref, next: { line: 2147483647, offset: 2147483647 } },
        JSON.stringify({ tool_output: [...page, [l.n, l.stream, l.text.slice(start, start + count)]] }),
      ) <= maxBytes;
    let high = Math.min(left, l.text.length - start);
    if (!fits(high)) {
      let low = 0;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (fits(middle)) low = middle;
        else high = middle - 1;
      }
      if (!low) {
        next = { line: l.n, offset: start };
        break;
      }
      high = low;
    }
    const part = l.text.slice(start, start + high);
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
