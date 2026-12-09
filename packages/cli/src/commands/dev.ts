import { classifyTask, type HostTarget, loadModels, route } from '@foker/autofoker';
import {
  type Brief,
  BUILTIN_COMMANDS,
  DEV_PATHS,
  devStatus,
  dispatch,
  findCommand,
  finish,
  loadCommands,
} from '@foker/devcmd';
import { FokerError, listSkills } from '@foker/engine';
import { loadRoles } from '@foker/integrations';
import type { DevMode } from '@foker/schemas';
import { type Command, flag, type Result } from '../types.js';

const ACTIONS = ['help', 'commands', 'agents', 'skills', 'models', 'status', 'finish'] as const;
const HOSTS = ['claude-code', 'codex', 'opencode', 'antigravity', 'devin'];
const ok = (data: unknown, human: string, exitCode = 0): Result => ({ data, human, warnings: [], exitCode });
const num = (value: unknown, name: string): number | undefined => {
  if (value === '' || value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new FokerError('FKR-INP-001', `--${name} debe ser un número ≥ 0`);
  return n;
};

function renderBrief(b: Brief): string {
  const lines = [
    `# foker dev ${b.command.name} · ${b.mode} · ${b.status}`,
    '',
    `- run_id: ${b.run_id}`,
    `- Agente: ${b.agent.name} (${b.agent.native}, suelo ${b.agent.tier ?? 'sesión'})${b.collaborators.length ? `; colaboran ${b.collaborators.map((c) => `${c.agent} (${c.why})`).join(', ')}` : ''}`,
    `- Modelo: nivel ${b.model.tier}${b.model.model ? `, ${b.model.model}${b.model.host_model ? ` → ${b.model.host_model}` : ''}` : ''} [${b.model.binding}]${b.model.blocked ? ` BLOQUEADO: ${b.model.blocked}` : ''}`,
    `- Skills: ${b.skills.map((s) => (s.available ? s.name : `${s.name} (no instalada)`)).join(', ') || 'ninguna'}`,
    `- Permisos: ${b.permissions.effective.join(', ')}${b.permissions.withheld.length ? ` (retenidos por el modo: ${b.permissions.withheld.join(', ')})` : ''}`,
    `- Contexto: ${b.context.strategy}, caché ${b.context.cache}${b.context.pack ? `, pack ${b.context.pack.files.length} archivos` : ''}`,
    ...(b.task_id ? [`- Tarea Foker: ${b.task_id}`] : []),
    '',
    '## Hechos de Foker',
    ...(b.facts.length
      ? b.facts.flatMap((f) => [
          `- ${f.name}: ${f.skipped ? `omitido (${f.skipped})` : f.summary}`,
          ...f.findings.slice(0, 8).map((x) => `  - [${x.severity}] ${x.file ? `${x.file}: ` : ''}${x.message}`),
        ])
      : ['- (ninguno)']),
    '',
    '## Pasos',
    ...b.steps.map((s, i) => `${i + 1}. ${s}`),
    '',
    `## Formato de salida\n${b.output.map((o) => `- ${o}`).join('\n')}`,
    '',
    `## Terminado cuando\n${b.done.map((d) => `- ${d}`).join('\n')}`,
    '',
    `Cierre: ${b.finish}`,
    '',
  ];
  return lines.join('\n');
}

export const devCommand: Command = {
  name: 'dev',
  description:
    'Developer Commands: asistencia especializada bajo demanda (analyze, explain, debug, security, review…). Ayuda: foker dev help | commands | agents | skills | models | status | finish <run_id>',
  maxArgs: 40,
  flags: [
    flag('mode', 'string', 'analyze (solo lectura) | assist (propone) | execute (edita en una tarea Foker)'),
    flag('target', 'string', 'Rutas, globs o símbolos objetivo separados por comas'),
    flag('host', 'string', 'Anfitrión: claude-code|codex|opencode|antigravity|devin'),
    flag('staged', 'boolean', 'review/diff/commit: solo cambios en staging'),
    flag('base', 'string', 'Referencia git de comparación (rama, tag o commit)'),
    flag('to', 'string', 'trace: destino (archivo o módulo)'),
    flag('log', 'string', 'logs/debug/root-cause: archivo de log dentro del proyecto'),
    flag('url', 'string', 'pentest: origen autorizado en foker/config/authorized-targets.yaml'),
    flag('retry', 'string', 'Reintenta una ejecución (run_id) escalando un nivel de modelo'),
    flag('fresh', 'boolean', 'Ignora la caché de contexto'),
    flag('budget', 'string', 'Presupuesto de tokens del pack de contexto (1000–200000)'),
    flag('category', 'string', 'commands: filtra por categoría'),
    flag('result', 'string', 'finish: success|failed|partial'),
    flag('note', 'string', 'finish: nota breve del resultado'),
    flag('input-tokens', 'string', 'finish: tokens de entrada informados por el anfitrión'),
    flag('output-tokens', 'string', 'finish: tokens de salida informados por el anfitrión'),
    flag('amount', 'string', 'finish: coste real informado por el proveedor'),
    flag('currency', 'string', 'finish: moneda ISO del coste'),
  ],
  async run(ctx) {
    const root = ctx.cwd;
    const [action = 'help', ...rest] = ctx.args;
    const roles = await loadRoles();

    if ((ACTIONS as readonly string[]).includes(action)) {
      if (action === 'help') {
        if (!rest[0]) {
          const human = [
            'Uso: foker dev <comando> [objetivo] [rutas…] [--mode analyze|assist|execute] [--target <glob>]',
            'Descubrimiento: foker dev commands | agents | skills | models | status | help <comando>',
            'Cierre: foker dev finish <run_id> --result success|failed|partial',
            `Comandos: ${BUILTIN_COMMANDS.map((c) => c.name).join(', ')}`,
            '',
          ].join('\n');
          return ok({ actions: ACTIONS, commands: BUILTIN_COMMANDS.map((c) => c.name) }, human);
        }
        // Solo lee el registro: no abre el mapa, no carga modelos ni agentes.
        const { command, source } = findCommand((await loadCommands(root, roles)).commands, rest[0]);
        const human = [
          `foker dev ${command.name} — ${command.description}`,
          `Categoría: ${command.category} · Origen: ${source}`,
          `Uso: ${command.usage ?? `foker dev ${command.name}`}`,
          `Agente: ${command.agent}${
            command.agent_by_target
              ? ` (por objetivo: ${Object.entries(command.agent_by_target)
                  .map(([k, v]) => `${k}→${v}`)
                  .join(', ')})`
              : ''
          }`,
          `Tipo de tarea (Model Router): ${command.kind}`,
          `Skills: ${(command.skills ?? []).join(', ') || 'ninguna'}`,
          `Modos: ${command.modes.join(', ')} (por defecto ${command.default_mode ?? command.modes[0]})`,
          `Permisos: ${command.permissions.join(', ')}`,
          `Contexto: ${command.context.strategy}${command.context.intent ? ` (${command.context.intent})` : ''}`,
          `Hechos deterministas: ${(command.collectors ?? []).join(', ') || 'ninguno'}`,
          `Salida: ${command.output.join('; ')}`,
          `Terminado cuando: ${command.done.join(' ')}`,
          ...(command.examples?.length ? ['Ejemplos:', ...command.examples.map((e) => `  ${e}`)] : []),
          '',
        ].join('\n');
        return ok({ ...command, source }, human);
      }
      if (action === 'commands') {
        const { commands, warnings } = await loadCommands(root, roles);
        const category = String(ctx.flags['category'] ?? '');
        const list = commands
          .filter((c) => !category || c.command.category === category)
          .map(({ command, source }) => ({
            name: command.name,
            category: command.category,
            description: command.description,
            agent: command.agent,
            kind: command.kind,
            modes: command.modes,
            permissions: command.permissions,
            source,
          }));
        const human = `${list.map((c) => `${c.category.padEnd(12)} ${c.name.padEnd(14)} ${c.description}`).join('\n')}\n`;
        return {
          data: list,
          human,
          warnings: warnings.map((message) => ({ code: 'FKR-CFG-001', message })),
          exitCode: 0,
        };
      }
      if (action === 'agents') {
        const { commands } = await loadCommands(root, roles);
        const data = roles.map((r) => ({
          name: r.name,
          native: r.native,
          tier: r.tier ?? null,
          skills: r.skills ?? [],
          commands: commands
            .filter(
              (c) =>
                c.command.agent === r.name ||
                Object.values(c.command.agent_by_target ?? {}).includes(r.name) ||
                (c.command.collaborators ?? []).some((x) => x.agent === r.name),
            )
            .map((c) => c.command.name),
        }));
        const human = `${data.map((a) => `${a.name.padEnd(22)} ${a.native.padEnd(5)} ${(a.tier ?? 'sesión').padEnd(9)} ${a.commands.join(', ')}`).join('\n')}\n`;
        return ok(data, human);
      }
      if (action === 'skills') {
        const { commands } = await loadCommands(root, roles);
        const installed = new Set((await listSkills(root)).map((s) => s.name));
        const used = new Map<string, string[]>();
        for (const { command } of commands)
          for (const s of command.skills ?? []) used.set(s, [...(used.get(s) ?? []), command.name]);
        const data = [...used]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([name, by]) => ({ name, available: installed.has(name), commands: by }));
        const human = `${data.map((s) => `${s.available ? '✓' : '✗'} ${s.name.padEnd(26)} ${s.commands.join(', ')}`).join('\n')}\n`;
        return ok(data, human);
      }
      if (action === 'models') {
        const models = await loadModels(root);
        const host = String(ctx.flags['host'] ?? '');
        const { commands } = await loadCommands(root, roles);
        const rows = commands.map(({ command }) => {
          const role = roles.find((r) => r.name === command.agent);
          const d = route({
            config: models,
            features: classifyTask(
              { title: command.name, kind: command.kind, scope: [], deps: [], escalations: 0 },
              role?.tier ?? 'economy',
            ),
            agent: command.agent,
            ...(HOSTS.includes(host) ? { host: host as HostTarget } : {}),
          });
          return {
            command: command.name,
            agent: command.agent,
            tier: d.tier,
            model: d.model,
            host_model: d.host_model,
            binding: d.binding,
          };
        });
        const catalog = models?.models?.length
          ? `Catálogo: ${models.models.map((m) => `${m.id} (${m.tier}${m.authorized ? '' : ', no autorizado'})`).join(', ')}`
          : 'Sin catálogo en foker/config/models.yaml: cada comando hereda el modelo de la sesión y el brief indica el nivel.';
        const human = `${catalog}\n${rows.map((r) => `${r.command.padEnd(14)} ${r.tier.padEnd(9)} ${r.model ?? `(${r.binding})`}`).join('\n')}\n`;
        return ok({ catalog: models?.models ?? [], commands: rows }, human);
      }
      if (action === 'status') {
        const data = await devStatus(root);
        const human = `${data.runs} ejecuciones en ${DEV_PATHS.runs}\n${data.recent.map((r) => `${r.run_id} ${r.command.padEnd(12)} ${r.mode.padEnd(8)} ${r.status.padEnd(20)} ${r.tier} ${r.model ?? ''}`).join('\n')}\n`;
        return ok(data, human);
      }
      // finish
      const runId = rest[0];
      if (!runId) throw new FokerError('FKR-INP-001', 'Uso: foker dev finish <run_id> --result success|failed|partial');
      const result = String(ctx.flags['result'] ?? '');
      if (!['success', 'failed', 'partial'].includes(result))
        throw new FokerError('FKR-INP-001', '--result debe ser success, failed o partial');
      const input = num(ctx.flags['input-tokens'], 'input-tokens');
      const output = num(ctx.flags['output-tokens'], 'output-tokens');
      const amount = num(ctx.flags['amount'], 'amount');
      const currency = String(ctx.flags['currency'] ?? '');
      if (currency && !/^[A-Z]{3}$/.test(currency))
        throw new FokerError('FKR-INP-001', '--currency debe ser ISO 4217 (USD, EUR…)');
      const record = await finish(root, runId, {
        result: result as 'success' | 'failed' | 'partial',
        ...(ctx.flags['note'] ? { note: String(ctx.flags['note']) } : {}),
        ...(input !== undefined ? { inputTokens: input } : {}),
        ...(output !== undefined ? { outputTokens: output } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(currency ? { currency } : {}),
      });
      return ok(
        record,
        `${record.run_id}: ${record.status}${record.result_note ? ` — ${record.result_note}` : ''}\n`,
        record.status === 'unverified' ? 1 : 0,
      );
    }

    const mode = String(ctx.flags['mode'] ?? '');
    if (mode && !['analyze', 'assist', 'execute'].includes(mode))
      throw new FokerError('FKR-INP-001', '--mode debe ser analyze, assist o execute');
    const host = String(ctx.flags['host'] ?? '');
    if (host && !HOSTS.includes(host)) throw new FokerError('FKR-INP-001', `--host debe ser ${HOSTS.join('|')}`);
    const budget = num(ctx.flags['budget'], 'budget');
    if (budget !== undefined && (!Number.isInteger(budget) || budget < 1000 || budget > 200000))
      throw new FokerError('FKR-INP-001', '--budget debe ser un entero entre 1000 y 200000');
    const str = (name: string) => (ctx.flags[name] ? String(ctx.flags[name]) : undefined);
    const brief = await dispatch(root, action, {
      args: rest,
      targets: String(ctx.flags['target'] ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      ...(mode ? { mode: mode as DevMode } : {}),
      ...(host ? { host: host as HostTarget } : {}),
      ...(ctx.flags['staged'] ? { staged: true } : {}),
      ...(str('base') ? { base: str('base') as string } : {}),
      ...(str('to') ? { to: str('to') as string } : {}),
      ...(str('log') ? { log: str('log') as string } : {}),
      ...(str('url') ? { url: str('url') as string } : {}),
      ...(str('retry') ? { retry: str('retry') as string } : {}),
      ...(ctx.flags['fresh'] ? { fresh: true } : {}),
      ...(budget !== undefined ? { budget } : {}),
      ...(ctx.trustBaseDir ? { trustBaseDir: ctx.trustBaseDir } : {}),
      ...(ctx.flags['config'] ? { configPath: String(ctx.flags['config']) } : {}),
      interactive: !ctx.nonInteractive && Boolean(ctx.confirm),
      ...(ctx.confirm ? { confirm: ctx.confirm } : {}),
    });
    const exitCode = brief.status === 'needs_authorization' || brief.status === 'blocked' ? 6 : 0;
    return ok(brief, renderBrief(brief), exitCode);
  },
};
