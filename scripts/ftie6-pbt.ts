/**
 * FTIE-6 · Driver de pruebas generativas sobre `dist/` comprobado (contrato P2-08).
 *
 *   pnpm build && node scripts/ftie6-pbt.ts [--ledger 1000] [--replay 2000] [--seed 6006] [--len 14] [--json out]
 *
 * Cada secuencia usa un repositorio y un trust temporales. Un fallo se reduce (eliminación greedy) y el
 * contraejemplo mínimo se guarda en el JSON con su semilla. Cobertura experimental, no garantía estadística.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadBuilt } from './lib/built.mjs';

type Lib = typeof import('./lib/ftie6-pbt.js');
const lib = (await import(new URL('./lib/ftie6-pbt.ts', import.meta.url).href)) as Lib;
const engine = await loadBuilt<typeof import('../packages/engine/src/index.js')>('engine');
const replay = await loadBuilt<typeof import('../packages/engine/src/authz/replay.js')>('engine', 'authz/replay.js');
const challenge = await loadBuilt<typeof import('../packages/engine/src/authz/challenge.js')>(
  'engine',
  'authz/challenge.js',
);
const policy = await loadBuilt<typeof import('../packages/policy/src/index.js')>('policy');

const { values } = parseArgs({
  options: {
    ledger: { type: 'string', default: '1000' },
    replay: { type: 'string', default: '2000' },
    seed: { type: 'string', default: '6006' },
    len: { type: 'string', default: '14' },
    json: { type: 'string' },
  },
});
const deps = {
  engine,
  replay: { ...replay, challengeDigest: challenge.challengeDigest },
  policy,
} as unknown as Parameters<Lib['runLedger']>[0];
const seed = Number(values.seed);
const len = Number(values.len);
const counterexamples: unknown[] = [];
const opsCount: Record<string, number> = {};
const t0 = Date.now();

const ledgerRuns = Number(values.ledger);
for (let i = 0; i < ledgerRuns; i++) {
  const ops = lib.generateLedger(seed + i, len);
  for (const op of ops) opsCount[op.k] = (opsCount[op.k] ?? 0) + 1;
  const failure = await lib.runLedger(deps, ops);
  if (failure) {
    const min = await lib.shrink(ops, (o) => lib.runLedger(deps, o), failure);
    counterexamples.push({
      family: 'ledger',
      seed: seed + i,
      failure: min.failure,
      ops: min.ops,
      original: ops.length,
    });
    console.error(`ledger semilla ${seed + i}: ${min.failure.message}`);
  }
  if ((i + 1) % 100 === 0) console.error(`ledger ${i + 1}/${ledgerRuns}`);
}
const ledgerMs = Date.now() - t0;
const replayRuns = Number(values.replay);
const t1 = Date.now();
for (let i = 0; i < replayRuns; i++) {
  const ops = lib.generateReplay(seed + i, 20);
  const failure = await lib.runReplay(deps, ops, seed + i);
  if (failure) {
    const min = await lib.shrink(ops, (o) => lib.runReplay(deps, o, seed + i), failure);
    counterexamples.push({ family: 'replay', seed: seed + i, failure: min.failure, ops: min.ops });
    console.error(`replay semilla ${seed + i}: ${min.failure.message}`);
  }
}
const report = {
  schema: 'foker.ftie6-pbt/1',
  seed,
  ledger: { sequences: ledgerRuns, length: len, operations: opsCount, ms: ledgerMs },
  replay: { sequences: replayRuns, length: 20, ms: Date.now() - t1 },
  counterexamples,
};
console.log(
  `ledger ${ledgerRuns} secuencias (${ledgerRuns * len} operaciones, ${Math.round(ledgerMs / 1000)} s) · replay ${replayRuns} · contraejemplos ${counterexamples.length}`,
);
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
process.exitCode = counterexamples.length ? 1 : 0;
