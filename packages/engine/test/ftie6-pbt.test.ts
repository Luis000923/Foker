/**
 * FTIE-6 · Pruebas generativas en la suite (pocas secuencias; el script `scripts/ftie6-pbt.ts` ejecuta 1000+).
 * Semillas fijas y reproducibles: `FTIE6_PBT_SEED`/`FTIE6_PBT_RUNS` amplían la exploración.
 */
import { TrustStore } from '@foker/policy';
import { describe, expect, it } from 'vitest';
import { generateLedger, generateReplay, runLedger, runReplay } from '../../../scripts/lib/ftie6-pbt.js';
import { challengeDigest } from '../src/authz/challenge.js';
import { consume, invalidate, readMarker, recordPending } from '../src/authz/replay.js';
import { loadConfig } from '../src/config.js';
import { verifyCommit } from '../src/integrity/verify-commit.js';
import { recoverRepository, submitTask, TaskStore } from '../src/tasks/index.js';

const deps = {
  engine: { TaskStore, submitTask, recoverRepository, verifyCommit, loadConfig },
  replay: { consume, recordPending, invalidate, readMarker, challengeDigest },
  policy: { TrustStore },
};
const SEED = Number(process.env['FTIE6_PBT_SEED'] ?? 6006);
const RUNS = Number(process.env['FTIE6_PBT_RUNS'] ?? 8);

describe('FTIE-6 · PBT', () => {
  it(`ledger: ${RUNS} secuencias (semilla ${SEED}) cumplen I1–I4, I9 y la integridad de approve/commit`, async () => {
    for (let i = 0; i < RUNS; i++) {
      const ops = generateLedger(SEED + i, 14);
      const failure = await runLedger(deps, ops);
      expect(failure, `semilla ${SEED + i}: ${JSON.stringify({ failure, ops })}`).toBeNull();
    }
  }, 120_000);
  it(`replay: ${RUNS * 5} secuencias concurrentes cumplen I6`, async () => {
    for (let i = 0; i < RUNS * 5; i++) {
      const ops = generateReplay(SEED + i, 20);
      const failure = await runReplay(deps, ops, SEED + i);
      expect(failure, `semilla ${SEED + i}: ${JSON.stringify({ failure, ops })}`).toBeNull();
    }
  }, 60_000);
});
