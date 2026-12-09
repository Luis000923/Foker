import { FokerError } from '@foker/engine';
import type { AutofokerModels } from '@foker/schemas';
import { PATHS, StateStore } from './store.js';

/**
 * Consumo informado por el anfitrión (ADR-043 §11). Foker no observa las llamadas al proveedor:
 * registra lo que el anfitrión reporta. El coste solo es «real» si viene del proveedor; si se
 * calcula con el precio del catálogo se marca como estimado.
 */
export interface UsageRecord {
  at: string;
  item: string | null;
  task_id: string | null;
  agent: string;
  model: string | null;
  host: string | null;
  input_tokens: number;
  output_tokens: number;
  cost: number | null;
  currency: string | null;
  cost_source: 'provider' | 'catalog-estimate' | 'unknown';
}

export interface UsageInput {
  item?: string;
  task_id?: string;
  agent: string;
  model?: string;
  host?: string;
  input_tokens: number;
  output_tokens: number;
  cost?: number;
  currency?: string;
}

const count = (value: number, name: string) => {
  if (!Number.isInteger(value) || value < 0 || value > 1e12) throw new FokerError('FKR-INP-001', `${name} inválido`);
  return value;
};

export async function recordUsage(
  root: string,
  input: UsageInput,
  models: AutofokerModels | null,
  clock?: () => number,
): Promise<UsageRecord> {
  if (!/^foker-[a-z0-9-]+$/.test(input.agent)) throw new FokerError('FKR-INP-001', 'agent inválido');
  const model = input.model ? models?.models?.find((m) => m.id === input.model) : undefined;
  let cost: number | null = null;
  let source: UsageRecord['cost_source'] = 'unknown';
  if (input.cost !== undefined) {
    if (!(input.cost >= 0)) throw new FokerError('FKR-INP-001', 'cost inválido');
    cost = input.cost;
    source = 'provider';
  } else if (model?.cost?.input_per_mtok !== undefined || model?.cost?.output_per_mtok !== undefined) {
    cost =
      (input.input_tokens / 1e6) * (model.cost?.input_per_mtok ?? 0) +
      (input.output_tokens / 1e6) * (model.cost?.output_per_mtok ?? 0);
    source = 'catalog-estimate';
  }
  const store = new StateStore(root, clock);
  const record: UsageRecord = {
    at: store.now(),
    item: input.item ?? null,
    task_id: input.task_id ?? null,
    agent: input.agent,
    model: input.model ?? null,
    host: input.host ?? null,
    input_tokens: count(input.input_tokens, 'input_tokens'),
    output_tokens: count(input.output_tokens, 'output_tokens'),
    cost,
    currency: input.currency ?? model?.cost?.currency ?? null,
    cost_source: source,
  };
  await store.append(PATHS.usage, record as unknown as Record<string, unknown>);
  return record;
}

export async function readUsage(root: string): Promise<UsageRecord[]> {
  return new StateStore(root).readLog<UsageRecord>(PATHS.usage);
}

/** Gasto acumulado para el control de presupuesto del router. */
export async function spentSoFar(
  root: string,
  _models?: AutofokerModels | null,
): Promise<{ tokens: number; cost: number }> {
  const records = await readUsage(root);
  return {
    tokens: records.reduce((s, r) => s + r.input_tokens + r.output_tokens, 0),
    cost: records.reduce((s, r) => s + (r.cost ?? 0), 0),
  };
}

type Bucket = { calls: number; input_tokens: number; output_tokens: number; cost: number; cost_unknown: number };
const empty = (): Bucket => ({ calls: 0, input_tokens: 0, output_tokens: 0, cost: 0, cost_unknown: 0 });

/** `--cost`: consumo por agente, tarea y modelo, separando coste del proveedor y estimado. */
export async function costReport(root: string, models: AutofokerModels | null) {
  const records = await readUsage(root);
  const group = (key: (r: UsageRecord) => string) => {
    const out: Record<string, Bucket> = {};
    for (const r of records) {
      const k = key(r);
      const bucket = out[k] ?? empty();
      out[k] = bucket;
      bucket.calls += 1;
      bucket.input_tokens += r.input_tokens;
      bucket.output_tokens += r.output_tokens;
      if (r.cost === null) bucket.cost_unknown += 1;
      else bucket.cost += r.cost;
    }
    return out;
  };
  const total = group(() => 'total')['total'] ?? empty();
  return {
    total,
    by_agent: group((r) => r.agent),
    by_item: group((r) => r.item ?? '(sin tarea)'),
    by_model: group((r) => r.model ?? '(modelo del anfitrión)'),
    provider_cost: records.filter((r) => r.cost_source === 'provider').reduce((s, r) => s + (r.cost ?? 0), 0),
    estimated_cost: records.filter((r) => r.cost_source === 'catalog-estimate').reduce((s, r) => s + (r.cost ?? 0), 0),
    budget: models?.budget ?? null,
    note: 'Tokens y costes informados por el anfitrión; "catalog-estimate" usa los precios de models.yaml.',
  };
}
