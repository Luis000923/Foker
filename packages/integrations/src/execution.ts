import { formatJson } from './json.js';
import { detectHosts } from './sync.js';
import type { HostId } from './types.js';

export type ExecutionHost = HostId | 'devin';
export const hostBinaries = {
  'claude-code': 'claude',
  codex: 'codex',
  opencode: 'opencode',
  antigravity: 'agy',
  devin: 'devin',
};
export const executionPaths = {
  'claude-code': '.mcp.json',
  codex: '.codex/config.toml',
  devin: '.devin/mcp_config.json',
  opencode: 'opencode.json',
  antigravity: '.agents/mcp_config.json',
} satisfies Record<ExecutionHost, string>;

export function detectExecutionHosts(exists: (p: string) => boolean, env: NodeJS.ProcessEnv) {
  const project: ExecutionHost[] = detectHosts(exists);
  if (exists('.devin')) project.push('devin');
  const signals = [
    ...(env['DEVIN_PROJECT_DIR'] ? ['devin'] : []),
    ...(env['CLAUDE_PROJECT_DIR'] ? ['claude-code'] : []),
    ...(env['CODEX_THREAD_ID'] ? ['codex'] : []),
  ];
  return { project, active_hint: signals.length === 1 ? signals[0] : null };
}

export interface Registration {
  hash: string;
  checks: string[];
}

export function executionConfig(host: ExecutionHost, root: string, node: string, bin: string, binding: Registration) {
  const args = [
    bin,
    'mcp',
    '--root',
    root,
    '--commands-hash',
    binding.hash,
    ...binding.checks.flatMap((c) => ['--expose-check', c]),
  ];
  if (host === 'codex')
    return `[mcp_servers.foker-exec]\ncommand = ${JSON.stringify(node)}\nargs = ${JSON.stringify(args)}\ncwd = ${JSON.stringify(root)}\n`;
  if (host === 'opencode')
    return formatJson({ mcp: { 'foker-exec': { type: 'local', command: [node, ...args], enabled: true } } });
  return formatJson({ mcpServers: { 'foker-exec': { command: node, args } } });
}

export interface RouteContext {
  root: string;
  hash: string;
  checks: Record<
    string,
    { run: readonly string[]; cwd?: string; timeout_s?: number; network?: boolean } | { builtin: string } | undefined
  >;
  trusted: boolean;
  published: readonly string[];
}

// Los importes incluyen solicitudes, respuestas y lecturas adicionales esperadas.
// El adaptador omite el coste de cualquier transporte que no pueda autorizar.
function cheapestRoute(input: unknown, published: boolean): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'native';
  const c = input as Record<string, unknown>;
  const keys = ['native', 'cli', 'mcp', 'operations', 'setup'];
  if (
    Object.entries(c).some(
      ([key, value]) =>
        !keys.includes(key) ||
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > 1_000_000_000,
    )
  )
    return 'native';
  const n = c['operations'];
  if (typeof n !== 'number' || n < 1 || typeof c['native'] !== 'number') return 'native';
  const cli = typeof c['cli'] === 'number' ? c['cli'] : Infinity;
  const mcp =
    published && typeof c['mcp'] === 'number' && typeof c['setup'] === 'number' ? c['mcp'] + c['setup'] / n : Infinity;
  if (c['native'] <= Math.min(cli, mcp)) return 'native';
  return cli <= mcp ? 'exec' : 'mcp';
}

/** Recomendación, nunca ejecución. Solo un adaptador que conoce AMBOS permisos y el contrato
 * efectivo de spawn puede presentar un argv. Texto de shell (incluso aparentemente simple) no lo es. */
export function executionRoute(ctx: RouteContext, request: unknown): { route: string; check?: string } {
  if (!request || typeof request !== 'object' || Array.isArray(request)) return { route: 'native' };
  const r = request as Record<string, unknown>;
  if (r['original'] === 'deny') return { route: 'reject' };
  if (r['original'] === 'ask') return { route: 'authorize' };
  // Recuperar un resultado solicitado explícitamente nunca vuelve a ejecutar el check.
  if (r['intent'] === 'read-result') {
    if (
      r['original'] !== 'allow' ||
      r['adapter'] === 'deny' ||
      r['hash'] !== ctx.hash ||
      Object.keys(r).some(
        (key) => !['intent', 'original', 'adapter', 'hash', 'ref', 'available', 'connected', 'check'].includes(key),
      ) ||
      typeof r['ref'] !== 'string' ||
      !/^LOG-[0-9]{4,9}$/.test(r['ref']) ||
      typeof r['check'] !== 'string' ||
      !ctx.published.includes(r['check'])
    )
      return { route: 'native' };
    if (!ctx.trusted || r['adapter'] !== 'allow') return { route: 'authorize' };
    if (r['connected'] !== true) return { route: 'native' };
    if (r['available'] === true) return { route: 'existing' };
    return { route: 'page' };
  }
  if (
    r['original'] !== 'allow' ||
    r['contract'] !== 'foker-spawn/v1' ||
    r['hash'] !== ctx.hash ||
    Object.keys(r).some(
      (k) => !['original', 'adapter', 'contract', 'hash', 'argv', 'cwd', 'timeout_s', 'transport', 'costs'].includes(k),
    )
  )
    return { route: 'native' };
  const argv = r['argv'];
  if (
    !Array.isArray(argv) ||
    !['pnpm', 'cargo'].includes(argv[0]) ||
    argv.some((s) => typeof s !== 'string' || !/^[a-zA-Z0-9_@./:-]+$/.test(s))
  )
    return { route: 'native' };
  const matches = Object.entries(ctx.checks).filter(
    ([, c]) =>
      c &&
      'run' in c &&
      !c.network &&
      (c.cwd ?? '.') === '.' &&
      ctx.root === r['cwd'] &&
      (c.timeout_s ?? 300) === r['timeout_s'] &&
      c.run.length === argv.length &&
      c.run.every((s, i) => s === argv[i]),
  );
  const name = matches[0]?.[0];
  if (
    !name ||
    matches.length !== 1 ||
    (r['transport'] !== 'auto' && r['transport'] !== 'cli' && r['transport'] !== 'mcp') ||
    (r['transport'] === 'mcp' && !ctx.published.includes(name)) ||
    r['adapter'] === 'deny'
  )
    return { route: 'native' };
  if (r['adapter'] !== 'allow' || !ctx.trusted) return { route: 'authorize' };
  if (r['transport'] === 'auto') {
    const route = cheapestRoute(r['costs'], ctx.published.includes(name));
    return route === 'native' ? { route } : { route, check: name };
  }
  return { route: r['transport'] === 'mcp' ? 'mcp' : 'exec', check: name };
}
