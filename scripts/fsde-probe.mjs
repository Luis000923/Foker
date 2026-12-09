// Sonda de recuperación de Fase 0. Ejecutar desde la raíz con el CLI compilado.
import { main } from '../packages/cli/dist/main.js';

const anchor = 'packages/cli/src/commands/map.ts';
const task = 'Comprender el comando map';
let output = '';
const code = await main(
  ['context', task, '--anchor', anchor, '--intent', 'explain', '--budget', '1000', '--format', 'json'],
  {},
  {
    isTTY: false,
    stdout: (text) => {
      output += text;
    },
    stderr: (text) => process.stderr.write(text),
  },
);
if (code !== 0) {
  process.stderr.write(output);
  process.exit(code);
}
/** @type {{data: import('../packages/schemas/src/generated/types.js').ContextPack, warnings: unknown[]}} */
const { data, warnings } = JSON.parse(output);
if (typeof data.rendered !== 'string') throw new Error('El pack carece de texto medible.');
const files = data.files.map((file) => file.id);
const report = {
  task,
  anchor,
  map_hash: data.map_hash,
  estimator: data.budget.estimator,
  budget: data.budget.limit,
  estimated_tokens: data.budget.used,
  rendered_bytes: Buffer.byteLength(data.rendered),
  envelope_bytes: Buffer.byteLength(output),
  files,
  warnings,
};
console.log(JSON.stringify(report, null, 2));
if (!files.includes(anchor) || files.some((file) => file.startsWith('.claude/worktrees/'))) process.exitCode = 1;
