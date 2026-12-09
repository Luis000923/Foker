import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { listSkills } from '@foker/engine';
import { loadRoles } from '@foker/integrations';
import type { AutofokerItem } from '@foker/schemas';
import { PROJECT_MARKER, projectSections } from './project.js';
import { PATHS, readInside, StateStore } from './store.js';

/**
 * Benchmark de contexto (ADR-043 §11). Mide bytes reales de lo que cada agente recibe con
 * Autofoker frente a un flujo de referencia que entrega todo a todos. Los tokens se calculan con el
 * estimador de Foker (bytes·5/16) y se etiquetan como estimación; los tokens reales solo existen en
 * usage.jsonl, informados por el anfitrión.
 */

export const TOKEN_ESTIMATOR = 'foker bytes*5/16';
const estimate = (bytes: number) => Math.ceil((bytes * 5) / 16);
const size = (text: string) => Buffer.byteLength(text);

export interface BenchRow {
  item: string;
  agent: string;
  autofoker_bytes: number;
  reference_bytes: number;
  autofoker_tokens_est: number;
  reference_tokens_est: number;
  reduction: number;
  parts: { role: number; skills: number; project: number };
}

export interface BenchReport {
  estimator: string;
  items: number;
  totals: {
    autofoker_bytes: number;
    reference_bytes: number;
    autofoker_tokens_est: number;
    reference_tokens_est: number;
    reduction: number;
  };
  by_agent: Record<string, { items: number; autofoker_tokens_est: number; reference_tokens_est: number }>;
  /** Skills que cargan varias tareas: candidatas a quedar en el prefijo cacheable del anfitrión. */
  repeated_skills: { skill: string; items: number }[];
  /** Skills referenciadas que no existen en el catálogo (contexto que el agente no podría cargar). */
  missing_skills: string[];
  rows: BenchRow[];
}

/** Compara, por tarea, el contexto mínimo de Autofoker con el de referencia «todo a todos». */
export async function benchContext(root: string, items?: AutofokerItem[]): Promise<BenchReport> {
  const backlog = items ?? (await new StateStore(root).load()).items;
  const roles = await loadRoles();
  const catalog = await listSkills(root);
  const skillText = new Map<string, string>();
  for (const entry of catalog) skillText.set(entry.name, await readFile(join(entry.dir, 'SKILL.md'), 'utf8'));
  const docs = await Promise.all(
    [PATHS.project, PATHS.architecture, PATHS.plan, PATHS.backlog].map(async (p) => (await readInside(root, p)) ?? ''),
  );
  const project = docs[0] ?? '';
  const reference =
    roles.reduce((s, r) => s + size(r.body), 0) +
    [...skillText.values()].reduce((s, t) => s + size(t), 0) +
    docs.reduce((s, d) => s + size(d), 0);
  const rows: BenchRow[] = [];
  const missing = new Set<string>();
  const uses = new Map<string, number>();
  for (const item of backlog) {
    const role = roles.find((r) => r.name === item.agent);
    const roleBytes = role ? size(role.body) : 0;
    let skillBytes = 0;
    for (const skill of item.skills) {
      const text = skillText.get(skill);
      if (text === undefined) missing.add(skill);
      else skillBytes += size(text);
      uses.set(skill, (uses.get(skill) ?? 0) + 1);
    }
    const projectBytes = project.startsWith(PROJECT_MARKER) ? size(projectSections(project, item.spec)) : 0;
    const bytes = roleBytes + skillBytes + projectBytes;
    rows.push({
      item: item.id,
      agent: item.agent,
      autofoker_bytes: bytes,
      reference_bytes: reference,
      autofoker_tokens_est: estimate(bytes),
      reference_tokens_est: estimate(reference),
      reduction: reference ? Number((1 - bytes / reference).toFixed(4)) : 0,
      parts: { role: roleBytes, skills: skillBytes, project: projectBytes },
    });
  }
  const sum = (k: 'autofoker_bytes' | 'reference_bytes') => rows.reduce((s, r) => s + r[k], 0);
  const byAgent: BenchReport['by_agent'] = {};
  for (const row of rows) {
    const bucket = byAgent[row.agent] ?? { items: 0, autofoker_tokens_est: 0, reference_tokens_est: 0 };
    byAgent[row.agent] = bucket;
    bucket.items += 1;
    bucket.autofoker_tokens_est += row.autofoker_tokens_est;
    bucket.reference_tokens_est += row.reference_tokens_est;
  }
  const a = sum('autofoker_bytes');
  const r = sum('reference_bytes');
  return {
    estimator: TOKEN_ESTIMATOR,
    items: rows.length,
    totals: {
      autofoker_bytes: a,
      reference_bytes: r,
      autofoker_tokens_est: estimate(a),
      reference_tokens_est: estimate(r),
      reduction: r ? Number((1 - a / r).toFixed(4)) : 0,
    },
    by_agent: byAgent,
    repeated_skills: [...uses.entries()]
      .filter(([, n]) => n > 1)
      .map(([skill, n]) => ({ skill, items: n }))
      .sort((x, y) => y.items - x.items || (x.skill < y.skill ? -1 : 1)),
    missing_skills: [...missing].sort(),
    rows,
  };
}
