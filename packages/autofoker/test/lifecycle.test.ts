import { describe, expect, it } from 'vitest';
import { audit, claimItem, reconcile, StateStore } from '../src/index.js';
import { planned, project, work } from './helpers.js';

/** Clave con forma de AWS montada por partes para que el propio repositorio no la contenga literal. */
const FAKE_KEY = ['AKIA', 'Q3VZ7M2K9XP4TRW8'].join('');

describe('Escenario 4: detección y corrección de vulnerabilidades', () => {
  it('una credencial expuesta crea F01 crítica para Security; corregida y auditada, queda resuelta', async () => {
    const env = await project();
    await planned(env.root, 'full');
    env.write('src/config.ts', `export const awsKey = '${FAKE_KEY}';\n`);
    const first = await audit(env.root);
    expect(first.blocking).toBeGreaterThan(0);
    expect(first.created).toEqual(['F01']);
    const state = await new StateStore(env.root).load();
    const f01 = state.items.find((i) => i.id === 'F01');
    expect(f01).toMatchObject({ agent: 'foker-security', kind: 'security', priority: 0, origin: 'audit' });
    expect(f01?.finding).toMatchObject({
      source: 'secrets',
      severity: 'critical',
      file: 'src/config.ts',
      resolved: false,
    });
    expect(JSON.stringify(first)).not.toContain(FAKE_KEY);

    // Un segundo audit no duplica el hallazgo.
    expect((await audit(env.root)).created).toEqual([]);

    await claimItem(env.root, 'F01');
    const claimed = (await new StateStore(env.root).load()).items.find((i) => i.id === 'F01');
    await work(env.root, env.trustBaseDir, claimed?.task_id as string, claimed?.scope ?? [], env.write);
    await reconcile(env.root);
    const after = await audit(env.root);
    expect(after.resolved).toEqual(['F01']);
    const done = (await new StateStore(env.root).load()).items.find((i) => i.id === 'F01');
    expect(done?.status).toBe('done');
    expect(done?.finding?.resolved).toBe(true);

    // Si el hallazgo reaparece tras COMPLETED, la tarea se reabre con escalado.
    env.write('src/config.ts', `export const awsKey = '${FAKE_KEY}';\n`);
    const again = await audit(env.root);
    expect(again.reopened).toEqual(['F01']);
    const reopened = (await new StateStore(env.root).load()).items.find((i) => i.id === 'F01');
    expect(reopened).toMatchObject({ status: 'pending', escalations: 1 });
  }, 60_000);
});
