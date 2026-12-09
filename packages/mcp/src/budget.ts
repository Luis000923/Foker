import { FokerError } from '@foker/engine';

// El contrato de ejecución reserva espacio para estado, referencia y cursor, incluso si no cabe texto.
export function responseBudget(value: unknown = 600): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 128 || value > 4096)
    throw new FokerError('FKR-INP-001', 'Presupuesto MCP fuera de 128..4096 tokens estimados.');
  return value;
}

export function responseBytes(data: Record<string, unknown>, text: string): number {
  return Buffer.byteLength(
    JSON.stringify({ isError: false, structuredContent: data, content: [{ type: 'text', text }] }),
  );
}
