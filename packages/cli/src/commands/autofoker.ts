import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  agentFloors,
  applyPlan,
  approveDesign,
  audit,
  benchContext,
  buildBrief,
  claimItem,
  classifyTask,
  computePhase,
  cooldownModel,
  costReport,
  designGate,
  type HostTarget,
  loadModels,
  loadProject,
  type Mode,
  nextItems,
  PATHS,
  planProject,
  prototypeFiles,
  readInside,
  reconcile,
  recordUsage,
  route,
  runStatus,
  StateStore,
  spentSoFar,
} from '@foker/autofoker';
import { ATTRIBUTION_PROJECT_FILE, FokerError } from '@foker/engine';
import { type Command, type Context, flag, type Message } from '../types.js';
import { lifecycleAttribution } from './attribution.js';
import { interview, readAnswersFile, specTarget, writeSpec } from './spec.js';

const MODES = ['full', 'plan', 'design', 'resume', 'audit', 'fix', 'status', 'cost'] as const;
const ACTIONS = [
  'next',
  'claim',
  'brief',
  'reconcile',
  'approve-design',
  'model-error',
  'usage',
  'bench',
  'route',
] as const;
const HOSTS: HostTarget[] = ['claude-code', 'codex', 'opencode', 'antigravity', 'devin'];

const text = (ctx: Context, name: string) => String(ctx.flags[name] ?? '');
const int = (ctx: Context, name: string) => {
  const raw = text(ctx, name);
  if (!raw) return 0;
  if (!/^\d+$/.test(raw)) throw new FokerError('FKR-INP-001', `--${name} debe ser un entero`);
  return Number(raw);
};

function host(ctx: Context): HostTarget | undefined {
  const value = text(ctx, 'host');
  if (!value) return undefined;
  if (!HOSTS.includes(value as HostTarget)) throw new FokerError('FKR-INP-001', `--host debe ser ${HOSTS.join('|')}`);
  return value as HostTarget;
}

async function projectName(root: string): Promise<string> {
  const pkg = await readFile(join(root, 'package.json'), 'utf8')
    .then((t) => JSON.parse(t) as { name?: unknown })
    .catch(() => ({}) as { name?: unknown });
  const raw = typeof pkg.name === 'string' ? pkg.name : basename(root) || 'app';
  return (
    raw
      .replace(/^@[^/]+\//, '')
      .replace(/[^\p{L}\p{N} ._-]/gu, '-')
      .slice(0, 80) || 'app'
  );
}

/** Descubrimiento TTY: identidad y alcance de Autofoker + los 4 bloques del asistente de requisitos. */
async function discover(ctx: Context, root: string, reduced: boolean): Promise<unknown> {
  const ask = ctx.prompt as (m: string) => Promise<string>;
  const list = (v: string) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  ctx.display('Autofoker · descubrimiento. Enter acepta el valor entre corchetes.\n\n[Identidad]\n');
  const name =
    (await ask(`Nombre de la aplicación [${await projectName(root)}]: `)).trim() || (await projectName(root));
  const kind = (await ask('Tipo (web|mobile|desktop|saas|api|other) [web]: ')).trim() || 'web';
  const problem = (await ask('Problema que resuelve: ')).trim();
  const goals = reduced ? [] : list(await ask('Objetivos (separados por comas): '));
  const requirements = await interview(ask, ctx.display);
  const acceptance = reduced ? [] : list(await ask('\n[Alcance] Criterios de aceptación extra (comas): '));
  const future = reduced ? [] : list(await ask('Funcionalidades para después del MVP (comas): '));
  return {
    schema_version: 1,
    name,
    app_kind: kind,
    ...(problem ? { problem } : {}),
    ...(goals.length ? { goals } : {}),
    requirements,
    ...(acceptance.length ? { acceptance } : {}),
    ...(future.length ? { future } : {}),
  };
}

/** Respuestas: --answers, respuestas guardadas, `foker spec` previo o entrevista TTY. */
async function answersFor(
  ctx: Context,
  root: string,
  reduced: boolean,
): Promise<{ answers?: unknown; source: string }> {
  const file = text(ctx, 'answers');
  if (file) return { answers: await readAnswersFile(ctx.cwd, file), source: file };
  const saved = await readInside(root, PATHS.answers);
  if (saved !== undefined) return { answers: JSON.parse(saved), source: PATHS.answers };
  const spec = await readInside(root, 'foker/requirements.answers.json');
  if (spec !== undefined)
    return {
      answers: { schema_version: 1, name: await projectName(root), requirements: JSON.parse(spec) },
      source: 'foker/requirements.answers.json',
    };
  if (ctx.nonInteractive || !ctx.prompt) return { source: 'none' };
  return { answers: await discover(ctx, root, reduced), source: 'entrevista' };
}

async function plan(ctx: Context, root: string, mode: Mode) {
  const { answers, source } = await answersFor(ctx, root, mode === 'full');
  if (answers === undefined)
    return {
      data: { needs_answers: true, schema: 'autofoker-project/v1', path: PATHS.answers },
      warnings: [
        {
          code: 'FKR-INP-001',
          message: 'Autofoker necesita respuestas de descubrimiento y no hay TTY.',
          hint: 'El orquestador pregunta a la persona y ejecuta: foker autofoker --plan --answers respuestas.json',
        },
      ],
      exitCode: 6,
      human: 'Faltan respuestas de descubrimiento: usa --answers <archivo> o ejecuta en un TTY.\n',
    };
  const name = await projectName(root);
  const target = specTarget(root, name, false);
  const planned = await planProject(root, answers, { mode, target });
  const force = Boolean(ctx.flags['force']);
  const conflicts = planned.files.filter((f) => f.conflict);
  if (conflicts.length && !force) {
    const ok =
      !ctx.nonInteractive &&
      ctx.confirm &&
      (await ctx.confirm(`${conflicts.map((f) => f.path).join(', ')} cambiarían. ¿Sobrescribir? [s/N] `));
    if (!ok)
      throw new FokerError(
        'FKR-INP-001',
        `Existen con otro contenido: ${conflicts.map((f) => f.path).join(', ')}. Usa --force (copia en .foker/backups/).`,
      );
  }
  if (ctx.flags['dry-run'])
    return {
      data: { dryRun: true, files: planned.files.map((f) => f.path), items: planned.items },
      warnings: [],
      exitCode: 0,
      human: `Se escribirían ${planned.files.length} archivos y ${planned.items.length} tareas.\n`,
    };
  // Proyecto previo (README o package.json ajenos y sin .foker/project.json): la atribución no se asume.
  const existing =
    !existsSync(join(root, ATTRIBUTION_PROJECT_FILE)) &&
    ['README.md', 'readme.md', 'package.json'].some((f) => existsSync(join(root, f)));
  // Copia de seguridad de lo que cambia (mismo mecanismo que foker spec) y escritura atómica.
  await writeSpec(root, planned.files);
  const result = await applyPlan(root, planned, { mode });
  const warnings: Message[] = [];
  // Foker Attribution (ADR-046): Autofoker crea el proyecto, así que aplica la atribución configurada.
  const attribution = ctx.flags['skip-attribution']
    ? undefined
    : await lifecycleAttribution(ctx, root, { dryRun: false, existing });
  warnings.push(...(attribution?.warnings ?? []));
  if (!existsSync(join(root, PATHS.models)) || !(await loadModels(root))?.models?.length)
    warnings.push({
      code: 'FKR-INP-001',
      message: `Catálogo de modelos vacío: cada subagente heredará el modelo de la sesión. Edita ${PATHS.models}.`,
    });
  return {
    data: {
      mode,
      source,
      files: planned.files.map((f) => f.path),
      items: result.items.length,
      replanned: result.replanned,
      ...(attribution ? { attribution: attribution.data } : {}),
    },
    warnings,
    exitCode: 0,
    human: `Plan ${result.replanned ? 'actualizado' : 'creado'} (${mode}) desde ${source}: ${result.items.length} tareas.\nRevisa ${PATHS.project}, ${PATHS.plan} y ${PATHS.backlog}.\n${attribution?.human ?? ''}Siguiente: foker autofoker next\n`,
  };
}

function formatNext(next: ReturnType<typeof nextItems>): string {
  const lines = [`Fase: ${next.phase}`];
  if (next.ready.length)
    lines.push('Listas:', ...next.ready.map((i) => `  ${i.id} [${i.agent} · ${i.tier}] ${i.title}`));
  if (next.held.length)
    lines.push(`Retenidas por solape: ${next.held.map((h) => `${h.id}↔${h.conflicts_with}`).join(', ')}`);
  if (next.awaiting_approval.length)
    lines.push(`Aprobación pendiente: ${next.awaiting_approval.join(', ')} (approve-design)`);
  if (next.blocked.length) lines.push(`Bloqueadas: ${next.blocked.map((b) => `${b.id} (${b.reason})`).join('; ')}`);
  if (next.claimed.length) lines.push(`En curso: ${next.claimed.join(', ')}`);
  return `${lines.join('\n')}\n`;
}

async function action(ctx: Context, root: string, name: string, id: string | undefined) {
  const need = () => {
    if (!id) throw new FokerError('FKR-INP-001', `foker autofoker ${name} <id>`);
    return id;
  };
  const target = specTarget(root, await projectName(root), false);
  const ok = (data: unknown, human: string, exitCode = 0) => ({ data, warnings: [], exitCode, human });
  switch (name) {
    case 'next': {
      const state = await new StateStore(root).load();
      const next = nextItems(state, int(ctx, 'limit') || 4);
      return ok({ ...next, ready: next.ready.map(({ finding: _f, ...i }) => i) }, formatNext(next));
    }
    case 'claim': {
      const brief = await claimItem(root, need(), {
        ...(host(ctx) ? { host: host(ctx) as HostTarget } : {}),
        actor: `cli:${userInfo().username}`,
      });
      return ok(
        brief,
        `${brief.id} → ${brief.agent} (${brief.decision.tier}${brief.decision.model ? ` · ${brief.decision.model}` : ''}) task ${brief.task_id ?? '—'}${brief.decision.blocked ? ` BLOQUEADA: ${brief.decision.blocked}` : ''}\n`,
        brief.decision.blocked ? 6 : 0,
      );
    }
    case 'brief': {
      const state = await new StateStore(root).load();
      const item = state.items.find((i) => i.id === need());
      if (!item) throw new FokerError('FKR-INP-001', `Elemento inexistente: ${id}`);
      const floors = await agentFloors();
      const decision = route({
        config: await loadModels(root),
        features: classifyTask(item, floors[item.agent] ?? 'economy'),
        agent: item.agent,
        ...(host(ctx) ? { host: host(ctx) as HostTarget } : {}),
        cooldowns: state.cooldowns,
        spent: await spentSoFar(root),
      });
      const brief = await buildBrief(root, item, decision);
      return ok(brief, `${JSON.stringify(brief, null, 2)}\n`);
    }
    case 'route': {
      // Decisiones del router para todo el backlog sin reclamar nada (inspección y benchmark de costes).
      const state = await new StateStore(root).load();
      const models = await loadModels(root);
      const floors = await agentFloors();
      const spent = await spentSoFar(root);
      const rows = state.items.map((item) => ({
        id: item.id,
        agent: item.agent,
        kind: item.kind,
        ...route({
          config: models,
          features: classifyTask(item, floors[item.agent] ?? 'economy'),
          agent: item.agent,
          ...(host(ctx) ? { host: host(ctx) as HostTarget } : {}),
          cooldowns: state.cooldowns,
          spent,
        }),
      }));
      return ok(
        rows,
        `${rows.map((r) => `${r.id.padEnd(4)} ${r.agent.padEnd(22)} ${r.required_tier.padEnd(9)} ${r.model ?? `(${r.binding})`}${r.blocked ? ` BLOQUEADA:${r.blocked}` : ''}`).join('\n')}\n`,
      );
    }
    case 'reconcile': {
      const result = await reconcile(root);
      return ok(
        result,
        `Fase: ${result.phase}\n${result.changes.map((c) => `  ${c.id}: ${c.from} → ${c.to} (${c.task_state})`).join('\n') || '  sin cambios'}\n`,
      );
    }
    case 'approve-design': {
      const state = await new StateStore(root).load();
      let human = false;
      if (state.mode !== 'full' || !ctx.flags['gate']) {
        if (ctx.nonInteractive || !ctx.confirm)
          return ok(
            null,
            'La aprobación del diseño requiere TTY y confirmación de una persona (o --gate en modo --full).\n',
            6,
          );
        const project = await loadProject(root, target);
        const gate = await designGate(root, project);
        ctx.display(`${gate.checks.map((c) => `  ${c.pass ? '✓' : '✗'} ${c.name}: ${c.detail}`).join('\n')}\n`);
        if (!gate.pass) return ok({ approved: false, gate }, 'El gate de diseño falla: corrige el prototipo.\n', 1);
        human = await ctx.confirm('¿Apruebas el prototipo de foker/project/design/prototype/? [s/N] ');
        if (!human) return ok({ approved: false, gate }, 'Diseño no aprobado.\n', 6);
      }
      const result = await approveDesign(root, { target, actor: `cli:${userInfo().username}`, human });
      return ok(
        result,
        result.approved ? 'Diseño aprobado (D02).\n' : 'El gate de diseño falla.\n',
        result.approved ? 0 : 1,
      );
    }
    case 'model-error': {
      const result = await cooldownModel(root, need(), text(ctx, 'reason') || 'error');
      return ok(result, `${result.model} en enfriamiento hasta ${result.until}; el router usará el fallback.\n`);
    }
    case 'usage': {
      const record = await recordUsage(
        root,
        {
          agent: text(ctx, 'agent'),
          input_tokens: int(ctx, 'input-tokens'),
          output_tokens: int(ctx, 'output-tokens'),
          ...(text(ctx, 'item') ? { item: text(ctx, 'item') } : {}),
          ...(text(ctx, 'task') ? { task_id: text(ctx, 'task') } : {}),
          ...(text(ctx, 'model') ? { model: text(ctx, 'model') } : {}),
          ...(text(ctx, 'host') ? { host: text(ctx, 'host') } : {}),
          ...(text(ctx, 'amount') ? { cost: Number(text(ctx, 'amount')) } : {}),
          ...(text(ctx, 'currency') ? { currency: text(ctx, 'currency') } : {}),
        },
        await loadModels(root),
      );
      return ok(
        record,
        `Consumo registrado: ${record.input_tokens}+${record.output_tokens} tokens (${record.cost_source}).\n`,
      );
    }
    case 'bench': {
      const report = await benchContext(root);
      return ok(
        report,
        `Contexto por tarea (estimador ${report.estimator}): Autofoker ${report.totals.autofoker_tokens_est} vs referencia ${report.totals.reference_tokens_est} tokens est. (reducción ${(report.totals.reduction * 100).toFixed(1)} %, ${report.items} tareas).\n${report.missing_skills.length ? `Skills inexistentes: ${report.missing_skills.join(', ')}\n` : ''}`,
      );
    }
    default:
      throw new FokerError('FKR-INP-001', `Acción desconocida: ${name} (válidas: ${ACTIONS.join(', ')})`);
  }
}

export const autofokerCommand: Command = {
  name: 'autofoker',
  description:
    'Autofoker: de la idea al MVP con agentes especializados. Sin acción: descubre y planifica o reanuda. Acciones: next, claim <id>, brief <id>, route, reconcile, approve-design, model-error <modelo>, usage, bench',
  maxArgs: 2,
  flags: [
    flag('full', 'boolean', 'Modo autónomo: descubrimiento reducido; solo para ante acciones críticas'),
    flag('plan', 'boolean', 'Genera requisitos, arquitectura, plan y backlog sin desarrollar'),
    flag('design', 'boolean', 'Crea o regenera el prototipo navegable y muestra el gate de diseño'),
    flag('resume', 'boolean', 'Reconcilia con el ledger y muestra el siguiente trabajo'),
    flag('audit', 'boolean', 'Auditoría determinista (secretos, seguridad, dependencias) → tareas de corrección'),
    flag('fix', 'boolean', 'Reconcilia y prioriza las tareas de corrección pendientes'),
    flag('status', 'boolean', 'Estado de la ejecución'),
    flag('cost', 'boolean', 'Consumo y costes registrados por agente, tarea y modelo'),
    flag('answers', 'string', 'Respuestas de descubrimiento (autofoker-project/v1, JSON o YAML)'),
    flag('force', 'boolean', 'Sobrescribe documentos existentes (copia en .foker/backups/)'),
    flag('skip-attribution', 'boolean', 'No aplica Foker Attribution al crear el proyecto'),
    flag('host', 'string', 'Anfitrión: claude-code|codex|opencode|antigravity|devin'),
    flag('limit', 'string', 'Máximo de tareas listas en next (default 4)'),
    flag('gate', 'boolean', 'approve-design: aprueba solo con el gate determinista (modo --full)'),
    flag('checks', 'boolean', '--audit: ejecuta también el perfil default (requiere trust)'),
    flag('reason', 'string', 'model-error: motivo'),
    flag('agent', 'string', 'usage: rol que consumió'),
    flag('item', 'string', 'usage: elemento del backlog'),
    flag('task', 'string', 'usage: task_id de Foker'),
    flag('model', 'string', 'usage: modelo del catálogo'),
    flag('input-tokens', 'string', 'usage: tokens de entrada informados por el anfitrión'),
    flag('output-tokens', 'string', 'usage: tokens de salida informados por el anfitrión'),
    flag('amount', 'string', 'usage: coste informado por el proveedor'),
    flag('currency', 'string', 'usage: moneda ISO del coste'),
  ],
  async run(ctx) {
    const root = resolve(ctx.cwd);
    const [verb, id] = ctx.args;
    const chosen = MODES.filter((m) => m !== 'cost' && ctx.flags[m] === true);
    if (verb !== undefined) {
      if (!(ACTIONS as readonly string[]).includes(verb))
        throw new FokerError('FKR-INP-001', `Acción desconocida: ${verb} (válidas: ${ACTIONS.join(', ')})`);
      return action(ctx, root, verb, id);
    }
    const store = new StateStore(root);
    if (ctx.flags['status']) {
      const status = await runStatus(root);
      return {
        data: status,
        warnings: [],
        exitCode: 0,
        human: `Modo ${status.mode} · fase ${status.phase} · ${status.progress} hechas\n${status.ready.map((r) => `  listo ${r.id} [${r.agent} · ${r.tier}] ${r.title}`).join('\n')}\n`,
      };
    }
    if (ctx.flags['cost'] === true) {
      const report = await costReport(root, await loadModels(root));
      return {
        data: report,
        warnings: [],
        exitCode: 0,
        human: `${report.total.calls} registros · ${report.total.input_tokens}+${report.total.output_tokens} tokens · coste proveedor ${report.provider_cost} · estimado ${report.estimated_cost}\n`,
      };
    }
    if (ctx.flags['audit']) {
      if (!(await store.exists())) throw new FokerError('FKR-INP-001', 'No hay ejecución: usa foker autofoker --plan');
      const report = await audit(root, {
        checks: Boolean(ctx.flags['checks']),
        ...(ctx.trustBaseDir ? { trustBaseDir: ctx.trustBaseDir } : {}),
      });
      return {
        data: report,
        warnings: report.skipped.map((s) => ({ code: 'FKR-INP-001', message: `Control omitido: ${s}` })),
        exitCode: report.blocking ? 1 : 0,
        human: `Auditoría: ${report.findings.length} hallazgos (${report.blocking} critical/high). Nuevas: ${report.created.join(', ') || '—'}. Resueltas: ${report.resolved.join(', ') || '—'}. Reabiertas: ${report.reopened.join(', ') || '—'}.\n`,
      };
    }
    if (ctx.flags['design']) {
      const target = specTarget(root, await projectName(root), false);
      const project = await loadProject(root, target);
      const files = prototypeFiles(project);
      const conflicts: string[] = [];
      for (const f of files) {
        const current = await readInside(root, f.path);
        if (current !== undefined && current !== f.content) conflicts.push(f.path);
      }
      const write = conflicts.length === 0 || Boolean(ctx.flags['force']);
      if (write && !ctx.flags['dry-run'])
        await writeSpec(
          root,
          files.map((f) => ({ ...f, conflict: conflicts.includes(f.path) })),
        );
      const gate = await designGate(root, project);
      return {
        data: { written: write, conflicts, gate },
        warnings: write
          ? []
          : [
              {
                code: 'FKR-INP-001',
                message: 'El prototipo tiene cambios del diseñador; usa --force para regenerarlo.',
              },
            ],
        exitCode: gate.pass ? 0 : 1,
        human: `${gate.checks.map((c) => `${c.pass ? '✓' : '✗'} ${c.name}: ${c.detail}`).join('\n')}\n`,
      };
    }
    const mode: Mode = ctx.flags['full'] ? 'full' : ctx.flags['plan'] ? 'plan' : 'guided';
    const exists = await store.exists();
    if (ctx.flags['plan'] || !exists || (ctx.flags['answers'] && !ctx.flags['resume'])) {
      const planned = await plan(ctx, root, mode);
      if (planned.exitCode !== 0 || mode === 'plan') return planned;
    } else if (chosen.includes('full')) {
      await store.update((state) => {
        state.mode = 'full';
      });
    }
    const reconciled = await reconcile(root);
    const state = await store.load();
    const fixOnly = Boolean(ctx.flags['fix']);
    const next = nextItems(
      fixOnly
        ? {
            ...state,
            items: state.items.map((i) =>
              i.origin === 'audit' || i.status !== 'pending' ? i : { ...i, status: 'cancelled' as const },
            ),
          }
        : state,
      int(ctx, 'limit') || 4,
    );
    return {
      data: { mode: state.mode, phase: computePhase(state.items), reconciled: reconciled.changes, next },
      warnings: [],
      exitCode: 0,
      human: formatNext(next),
    };
  },
};
