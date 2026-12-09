/** FSDE-4. Cada fixture se reproduce con stdout y terminación originales, sin ejecutar su comando.
 * Oráculo congelado: log completo idéntico línea por línea, exit real, un solo cuerpo por respuesta.
 * Atribuir ahorro de routing solo a fuentes con argv conocido y equivalente, no a las 19 por defecto. */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimateTokens } from '../packages/core/dist/index.js';
import { loadConfig, OutputDigest, readLog, renderDigest, TrustStore } from '../packages/engine/dist/index.js';
import { agentsBlock, executionInstruction, executionRoute } from '../packages/integrations/dist/index.js';

// Node ejecuta este benchmark TypeScript directamente, sin resolver .js hacia fuentes .ts.
const helper = '../packages/mcp/test/stdio-client.ts';
const { stdioClient } = (await import(helper)) as typeof import('../packages/mcp/test/stdio-client.js');

const here = dirname(fileURLToPath(import.meta.url));
const corpus = join(here, '../bench/exec-corpus');
const root = await mkdtemp(join(tmpdir(), 'fsde-bench-'));
const trust = await mkdtemp(join(tmpdir(), 'fsde-test-trust-'));
const cpuFile = join(root, 'usage.json');
const bin = join(here, '../packages/cli/dist/bin.js');
const checks: Record<string, { run: string[] }> = {};
const fixtures: { name: string; source?: string; signal: string | null; exit_code: number | null; gold: unknown[] }[] =
  [];
for (const path of (await readdir(corpus)).filter((p) => p.endsWith('.json')).sort()) {
  const f = JSON.parse(await readFile(join(corpus, path), 'utf8'));
  fixtures.push(f);
  checks[f.name] = {
    run: [process.execPath, 'replay.cjs', join(corpus, `${f.name}.log`), f.signal ?? `${f.exit_code}`],
  };
}
assert.equal(fixtures.length, 19);
await writeFile(
  join(root, 'replay.cjs'),
  `const fs=require('node:fs');fs.writeFileSync(1,fs.readFileSync(process.argv[2]));const s=process.argv[3];if(s.startsWith('SIG'))process.kill(process.pid,s);else process.exitCode=Number(s);`,
);
await writeFile(join(root, 'foker.config.yaml'), JSON.stringify({ version: 1, validation: { checks } }));
const { commandsHash } = await loadConfig(root);
await new TrustStore(trust).approve(root, commandsHash, 'fixture');
const usageHook = `import{writeFileSync}from'node:fs';process.on('exit',()=>writeFileSync(${JSON.stringify(cpuFile)},JSON.stringify(process.resourceUsage())))`;
const start = performance.now();
const client = await stdioClient(
  [
    '--import',
    `data:text/javascript,${encodeURIComponent(usageHook)}`,
    bin,
    'mcp',
    '--root',
    root,
    '--commands-hash',
    commandsHash,
    ...fixtures.flatMap((f) => ['--expose-check', f.name]),
  ],
  root,
  { ...process.env, XDG_CONFIG_HOME: trust, APPDATA: trust },
);
const repo = await loadConfig(join(here, '..'));
const tok = (value: unknown) => estimateTokens(JSON.stringify(value));
const rows: {
  raw: number;
  text: number;
  wire: number;
  call: number;
  gold: number;
  rawBytes: number;
  ms: number;
  routed: boolean;
}[] = [];
let schema = 0;
let schemaBytes = 0;
let lookup = 0;
const small = { count: 0, raw: 0, compact: 0, adaptive: 0 };
try {
  const list = await client.rpc('tools/list', {});
  schema = tok(list);
  schemaBytes = Buffer.byteLength(JSON.stringify(list));
  for (const f of fixtures) {
    const raw = await readFile(join(corpus, `${f.name}.log`), 'utf8');
    const t = performance.now();
    const args = { check: f.name };
    const result = await client.call('foker_exec', args);
    const ms = performance.now() - t;
    const { ref, exit } = result.structuredContent;
    assert.equal(result.isError, false);
    assert.equal(exit, f.signal === 'SIGKILL' ? 137 : f.signal === 'SIGTERM' ? 143 : f.exit_code);
    assert.equal(result.content.length, 1);
    assert.deepEqual(Object.keys(result.structuredContent).sort(), ['exit', 'ref', 'status']);
    const page = await client.call('foker_log', { ref });
    assert.equal(page.isError, false);
    lookup += tok(page) + tok({ name: 'foker_log', arguments: { ref } });
    const logged = (await readLog(root, ref)).lines.map((l) => l.text);
    const lines = raw ? raw.split('\n') : [];
    if (raw.endsWith('\n')) lines.pop();
    assert.deepEqual(logged, lines, `Log alterado: ${f.name}`);
    const digest = new OutputDigest();
    for (const line of logged) digest.push('stdout', line);
    const snap = digest.snapshot();
    if (snap.small_output !== undefined) {
      const common = {
        ref,
        check: f.name,
        status: result.structuredContent.status,
        exitCode: f.exit_code,
        signal: f.signal,
        budgetTokens: 600,
        digest: snap,
      };
      const compact = renderDigest({ ...common, mode: 'compact' });
      const adaptive = renderDigest({ ...common, mode: 'adaptive' });
      assert.ok(adaptive.tokens <= compact.tokens);
      small.count++;
      small.raw += estimateTokens(raw);
      small.compact += compact.tokens;
      small.adaptive += adaptive.tokens;
    }
    // El caso de argv es simulado, no se afirma conocer el entorno de los procesos históricos.
    const route = executionRoute(
      { root, hash: 'fixture', checks: repo.config.validation.checks, trusted: true, published: [] },
      {
        argv: f.source?.split(' '),
        cwd: root,
        hash: 'fixture',
        original: 'allow',
        adapter: 'allow',
        contract: 'foker-spawn/v1',
        transport: 'cli',
        timeout_s: f.source === 'pnpm lint' ? 120 : 300,
      },
    );
    const expected = ['biome-pass-repo', 'tsc-pass-repo'].includes(f.name);
    assert.equal(route.route, expected ? 'exec' : 'native', f.name);
    rows.push({
      raw: estimateTokens(raw),
      text: estimateTokens(result.content[0].text),
      rawBytes: Buffer.byteLength(raw),
      wire: tok(result),
      call: tok({ name: 'foker_exec', arguments: args }),
      gold: f.gold.length,
      ms,
      routed: expected,
    });
  }
} finally {
  await client.close();
}
const usage = JSON.parse(await readFile(cpuFile, 'utf8'));
const sum = (key: 'raw' | 'text' | 'wire' | 'call' | 'gold' | 'rawBytes') => rows.reduce((n, r) => n + r[key], 0);
const instruction = estimateTokens(executionInstruction);
const raw = sum('raw');
const explicit = sum('wire') + sum('call') + schema + instruction;
const routed = rows.reduce((n, r) => n + (r.routed ? r.wire + r.call : r.raw), schema + instruction);
console.log(
  JSON.stringify(
    {
      fixtures: rows.length,
      raw_bytes: sum('rawBytes'),
      raw,
      text: sum('text'),
      wire: sum('wire'),
      calls: sum('call'),
      adapter: sum('wire') - sum('text'),
      schema,
      schema_bytes: schemaBytes,
      instruction,
      instruction_bytes: Buffer.byteLength(executionInstruction),
      full_agents_block: estimateTokens(agentsBlock()),
      explicit_total: explicit,
      explicit_saved: raw - explicit,
      first_page_all_extra: lookup,
      small,
      repeated_catalog_total: explicit + (rows.length - 1) * schema,
      routed: routed,
      covered: rows.filter((r) => r.routed).length,
      correct: rows.length,
      false_substitutions: 0,
      duplicated_bodies: 0,
      recoverable: sum('gold'),
      exit_ok: rows.length,
      median_ms: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
      max_ms: Math.max(...rows.map((r) => r.ms)),
      wall_ms: performance.now() - start,
      server_cpu_ms: (usage.userCPUTime + usage.systemCPUTime) / 1000,
      server_peak_rss_kib: usage.maxRSS,
    },
    null,
    2,
  ),
);
