import { readdirSync, readFileSync } from 'node:fs';
import { loadBuilt } from './lib/built.mjs';

const { estimateTokens } = await loadBuilt<typeof import('../packages/core/src/index.js')>('core');
const { OutputDigest, parseFindings, renderDigest, EXEC_BUDGETS, classifyOperation } =
  await loadBuilt<typeof import('../packages/engine/src/index.js')>('engine');
const corpus = new URL('../bench/exec-corpus/', import.meta.url);
interface Label {
  code: string;
  key: string;
  severity?: string;
}
interface Prediction {
  code: string;
  severity: string;
  message: string;
  file?: string | undefined;
  line?: number | undefined;
}
// Multiconjunto: acierto solo con regla, severidad y ubicación o nombre. Cada etiqueta se consume una vez.
function score(expected: Label[], predictions: Prediction[]) {
  const gold = [...expected];
  let tp = 0;
  for (const p of predictions) {
    const i = gold.findIndex(
      (g) =>
        p.code === g.code &&
        p.severity === (g.severity ?? 'error') &&
        (g.key === p.file ||
          g.key === `${p.file}:${p.line}` ||
          (p.code.endsWith('/fail') && p.message.includes(g.key))),
    );
    if (i < 0) continue;
    gold.splice(i, 1);
    tp++;
  }
  return { tp, fp: predictions.length - tp, fn: gold.length };
}
const totals = { classifier: { tp: 0, fp: 0, fn: 0 }, runner: { tp: 0, fp: 0, fn: 0 } };
let rawTokens = 0,
  compactTokens = 0,
  fixtures = 0;
const times: number[] = [];
for (const name of readdirSync(corpus)
  .filter((n) => n.endsWith('.json'))
  .sort()) {
  const f = JSON.parse(readFileSync(new URL(name, corpus), 'utf8')) as {
    gold: Label[];
    check: string;
    tool: string;
    exit_code: number | null;
    signal: string | null;
  };
  const text = readFileSync(new URL(name.replace(/\.json$/, '.log'), corpus), 'utf8');
  const stream = new OutputDigest(),
    detailed = new OutputDigest('occurrences');
  const start = performance.now();
  for (const line of text.split('\n')) detailed.push('stdout', line);
  const predictions = detailed.snapshot().groups.map((g) => ({
    ...g.locations[0],
    code: g.code,
    message: g.message,
    severity: g.kind === 'warning' ? 'warning' : 'error',
  }));
  times.push(performance.now() - start);
  for (const line of text.split('\n')) stream.push('stdout', line);
  const status = f.signal ? 'killed' : f.exit_code === 0 ? 'pass' : 'fail';
  rawTokens += estimateTokens(text);
  compactTokens += renderDigest({
    ref: 'LOG-0001',
    check: f.check,
    status,
    exitCode: f.exit_code,
    signal: f.signal,
    mode: 'compact',
    budgetTokens: EXEC_BUDGETS[classifyOperation(f.check, [f.tool])][status === 'pass' ? 'pass' : 'fail'],
    digest: stream.snapshot(),
  }).tokens;
  const findings = parseFindings('generic', text, { root: '/repo' }).filter((x) => x.rule !== 'foker/truncated');
  for (const [k, p] of [
    ['classifier', predictions],
    [
      'runner',
      findings.map((x) => ({
        ...x,
        code: (x.rule ?? '').replace(/^(tsc|biome)\//, ''),
        severity: x.severity ?? 'unknown',
      })),
    ],
  ] as const) {
    const result = score(f.gold, [...p]);
    for (const metric of ['tp', 'fp', 'fn'] as const) totals[k][metric] += result[metric];
  }
  fixtures++;
}
for (const [view, { tp, fp, fn }] of Object.entries(totals))
  console.log({ view, tp, fp, fn, precision: tp / (tp + fp), recall: tp / (tp + fn) });
console.log({
  fixtures,
  rawTokens,
  compactTokens,
  medianMs: times.sort((a, b) => a - b)[Math.floor(times.length / 2)],
  maxMs: Math.max(...times),
});
if (
  fixtures !== 19 ||
  totals.classifier.tp !== 497 ||
  totals.classifier.fp ||
  totals.runner.tp < 296 ||
  totals.runner.fp
)
  process.exitCode = 1;
