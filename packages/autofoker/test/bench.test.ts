import { describe, expect, it } from 'vitest';
import { benchContext, TOKEN_ESTIMATOR } from '../src/index.js';
import { planned, project } from './helpers.js';

describe('Escenario 6: eficiencia de contexto', () => {
  it('cada tarea carga menos contexto que el enfoque «todo a todos», de forma determinista', async () => {
    const { root } = await project();
    await planned(root, 'full');
    const a = await benchContext(root);
    const b = await benchContext(root);
    expect(a).toEqual(b);
    expect(a.estimator).toBe(TOKEN_ESTIMATOR);
    expect(a.items).toBeGreaterThan(10);
    expect(a.totals.reduction).toBeGreaterThan(0.5);
    for (const row of a.rows) expect(row.autofoker_bytes).toBeLessThan(row.reference_bytes);
    expect(a.missing_skills).toEqual([]);
  });
});
