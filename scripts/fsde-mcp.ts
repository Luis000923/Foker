// Ejecutar desde la raíz. Sólo las métricas y los identificadores públicos salen por stdout.
import { Client } from '../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { StreamableHTTPClientTransport } from '../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js';

import type { Transport } from '../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/shared/transport.js';

interface Measurement {
  operation: string;
  ms: number;
  bytes?: number;
  estimated_tokens?: number;
  error?: string;
  tool_error?: boolean;
  service_error?: string;
  text_bytes?: number;
  cached_tokens?: boolean;
  exact_prefix?: boolean;
  cache_guide?: boolean;
}
const question = 'OpenAI API prompt caching: which usage field reports cached_tokens and what prefix must match?';
const timeout = { timeout: 45000 };
const docUrl = 'https://developers.openai.com/api/docs/guides/prompt-caching';
const server = process.argv[2];
if (server !== 'context7' && server !== 'openaiDeveloperDocs') throw Error('Indique context7 u openaiDeveloperDocs.');
const client = new Client({ name: 'fsde-audit', version: '1.0' });
const transport =
  server === 'context7'
    ? new StdioClientTransport({
        command: 'npx',
        args: ['-y', '@upstash/context7-mcp'],
        stderr: 'pipe',
        env: { npm_config_fetch_retries: '0' },
      })
    : new StreamableHTTPClientTransport(new URL('https://developers.openai.com/mcp'));
const operations: Measurement[] = [];
const report = {
  server,
  date: new Date().toISOString(),
  question,
  operations,
  completed: false,
  tools: [] as string[],
  version: '',
  libraryId: '',
  error_type: '',
};
const networkCodes = /ENETUNREACH|EAI_AGAIN|ENOTFOUND|ECONNRESET|ECONNREFUSED|EACCES|EPERM|ETIMEDOUT|429|503/i;
let stdioCode: string | undefined;
if (transport instanceof StdioClientTransport)
  transport.stderr?.on('data', (data) => {
    stdioCode = String(data).match(networkCodes)?.[0] ?? stdioCode;
  });

async function measure<T>(operation: string, work: () => Promise<T>) {
  const start = performance.now();
  const row: Measurement = { operation, ms: 0 };
  report.operations.push(row);
  try {
    const result = await work();
    row.ms = Math.round(performance.now() - start);
    if (result) {
      row.bytes = Buffer.byteLength(JSON.stringify(result));
      row.estimated_tokens = Math.ceil(row.bytes / 3.2);
      if (typeof result === 'object' && 'isError' in result && result.isError) {
        row.tool_error = true;
        throw Error('MCP tool error');
      }
    }
    return { row, result };
  } catch (error) {
    row.ms = Math.round(performance.now() - start);
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    row.error = stdioCode ?? (cause instanceof Error && 'code' in cause ? String(cause.code) : 'connection-error');
    throw error;
  }
}
async function call(name: string, args: Record<string, unknown>) {
  const { result: response, row } = await measure(name, () =>
    client.callTool({ name, arguments: args }, undefined, timeout),
  );
  if (!Array.isArray(response.content)) throw Error('Faltan bloques de contenido MCP.');
  const fragments: string[] = [];
  for (const part of response.content) {
    if (part?.type === 'text' && typeof part.text === 'string') fragments.push(part.text);
  }
  const text = fragments.join('\n');
  row.text_bytes = Buffer.byteLength(text);
  row.cached_tokens = /\bcached_tokens\b/i.test(text);
  row.exact_prefix = /exact.{0,40}prefix|prefix.{0,40}(?:exact|identical)|identical.{0,40}prefix/is.test(text);
  row.cache_guide = /\/guides\/prompt-caching\b/.test(text);
  const errorMessage =
    /(?:rate limit exceeded|too many requests|failed to (?:fetch|retrieve|query)|unauthorized|invalid api key)/i.exec(
      text,
    );
  if (errorMessage && !row.cached_tokens && !row.cache_guide) {
    row.service_error = errorMessage[0].toLowerCase();
    throw Error('MCP service error');
  }
  return text;
}
try {
  // El SDK 1.x tipa sessionId tanto opcional como string | undefined en su transporte HTTP.
  await measure('initialize', () => client.connect(transport as Transport, timeout));
  report.version = client.getServerVersion()?.version ?? '';
  let cursor: string | undefined;
  const tools: string[] = [];
  do {
    const { result: page } = await measure('tools/list', () => client.listTools(cursor ? { cursor } : {}, timeout));
    tools.push(...page.tools.map((tool) => tool.name));
    cursor = page.nextCursor;
  } while (cursor);
  report.tools = tools;
  if (server === 'openaiDeveloperDocs') {
    await call('search_openai_docs', { query: question, limit: 3 });
    await call('fetch_openai_doc', { url: docUrl });
  } else {
    const matches = await call('resolve-library-id', { libraryName: 'OpenAI API', query: question });
    const libraryId = ['/websites/developers_openai_api', '/websites/platform_openai', '/openai/openai-node'].find(
      (id) => matches.includes(id),
    );
    if (!libraryId) throw Error('No se encontró una biblioteca de la lista de candidatos.');
    report.libraryId = libraryId;
    await call('query-docs', { libraryId, query: question });
  }
  report.completed = true;
} catch (error) {
  report.error_type = error instanceof Error ? error.name : 'unknown';
  process.exitCode = 1;
} finally {
  await client.close();
  console.log(JSON.stringify(report, null, 2));
}
