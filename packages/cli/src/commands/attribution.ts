import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import {
  ATTRIBUTION_PROJECT_FILE,
  type AttributionItem,
  type AttributionOperation,
  type AttributionOptions,
  type AttributionPlan,
  type AttributionSettings,
  applyAttribution,
  FOKER_IDENTITY,
  FokerError,
  globalAttributionPath,
  planAttribution,
  readGlobalAttribution,
  resolveAttribution,
  validateProjectFile,
  verifyAttribution,
  writeFileAtomic,
} from '@foker/engine';
import { type AttributionConfig, formatIssues, validate } from '@foker/schemas';
import { type Command, type Context, flag, type Message, type Result } from '../types.js';

const ACTIONS = ['install', 'remove', 'status', 'update', 'config', 'preview', 'verify'] as const;

const LABEL: Record<AttributionItem['element'], string> = {
  readme: 'Badge en README',
  'foker-file': 'FOKER.md',
  metadata: 'Metadatos del proyecto',
  project: 'Configuración',
};

const STATE: Record<AttributionItem['state'], string> = {
  installed: 'instalado',
  outdated: 'desactualizado',
  modified: 'con cambios manuales',
  missing: 'no instalado',
  disabled: 'desactivado',
  external: 'referencia existente (no administrada por Foker)',
  conflict: 'conflicto',
  invalid: 'inválido',
  'not-applicable': 'no aplica',
};

/** Claves editables con `config --set clave=valor`. */
const KEYS: Record<string, 'boolean' | 'string'> = {
  enabled: 'boolean',
  repository: 'string',
  'badge.enabled': 'boolean',
  'badge.label': 'string',
  'badge.color': 'string',
  'badge.style': 'string',
  'readme.enabled': 'boolean',
  'readme.position': 'string',
  'readme.create': 'boolean',
  'markdownFile.enabled': 'boolean',
  'markdownFile.path': 'string',
  'markdownFile.template': 'string',
  'metadata.enabled': 'boolean',
};

const options = (ctx: Context, operation: AttributionOperation, extra: Partial<AttributionOptions> = {}) => ({
  operation,
  env: ctx.env,
  ...(ctx.trustBaseDir ? { configDir: ctx.trustBaseDir } : {}),
  ...extra,
});

/** Datos JSON de un plan: sin contenidos de archivo. */
function planData(plan: AttributionPlan) {
  return {
    operation: plan.operation,
    enabled: plan.settings.enabled,
    disabled: plan.disabled,
    project_file: plan.project ? ATTRIBUTION_PROJECT_FILE : null,
    ignored_by_git: plan.ignoredByGit ?? null,
    foker_file_fallback: plan.fokerFileFallback,
    items: plan.items.map(({ content: _content, managed: _managed, ...item }) => item),
  };
}

function verb(item: AttributionItem, operation: AttributionOperation): string {
  if (item.action === 'delete') return 'eliminado';
  if (item.element === 'project') return item.action === 'create' ? 'creado' : 'actualizado';
  if (operation === 'remove' || item.managed?.hash === null) return 'retirado';
  if (item.action === 'create') return item.element === 'readme' ? 'README.md creado con la atribución' : 'generado';
  return item.state === 'missing' ? 'instalado' : 'actualizado';
}

function itemLine(item: AttributionItem, operation: AttributionOperation): string {
  const where = item.path ? ` (${item.path})` : '';
  if (item.error) return `[!!] ${LABEL[item.element]}${where}: ${item.error}`;
  if (item.action === 'skip') return `[!!] ${LABEL[item.element]}${where}: ${item.reason ?? STATE[item.state]}`;
  if (item.action !== 'unchanged') return `[OK] ${LABEL[item.element]}${where}: ${verb(item, operation)}`;
  const quiet = ['disabled', 'not-applicable', 'missing'].includes(item.state);
  return `${quiet ? '[--]' : '[OK]'} ${LABEL[item.element]}${where}: ${STATE[item.state]}${item.reason ? ` · ${item.reason}` : ''}`;
}

function warningsOf(plan: AttributionPlan): Message[] {
  const warnings: Message[] = [];
  for (const item of plan.items) {
    if (item.error)
      warnings.push({ code: 'FKR-INP-001', message: `${item.path || LABEL[item.element]}: ${item.error}` });
    else if (item.action === 'skip')
      warnings.push({
        code: 'FKR-INP-001',
        message: `${item.path || LABEL[item.element]}: ${item.reason ?? STATE[item.state]}`,
        ...(item.needsConfirmation ? { hint: `foker attribution ${plan.operation} --force` } : {}),
      });
  }
  if (plan.ignoredByGit)
    warnings.push({
      code: 'FKR-INP-001',
      message: `${ATTRIBUTION_PROJECT_FILE} está ignorado por Git y no se versionará`,
      hint: 'En .gitignore cambia `.foker/` por `.foker/*` y añade `!.foker/project.json`',
    });
  return warnings;
}

function detected(plan: AttributionPlan): string {
  const parts = [
    ...plan.items.filter((i) => i.ecosystem && i.state !== 'not-applicable').map((i) => i.ecosystem as string),
    ...plan.items.filter((i) => i.element === 'readme' && i.path).map((i) => i.path),
  ];
  return `[OK] Proyecto detectado: ${basename(plan.root)}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

function previewText(plan: AttributionPlan): string {
  const group = (actions: AttributionItem['action'][]) =>
    plan.items.filter((i) => actions.includes(i.action) && i.path).map((i) => `  - ${i.path}`);
  const lines = [`Foker Attribution · vista previa (${plan.operation})`];
  if (plan.disabled) lines.push('La atribución está desactivada: no se aplicaría ningún cambio.');
  const sections: [string, string[]][] = [
    ['Archivos a crear:', group(['create'])],
    ['Archivos a modificar:', group(['modify'])],
    ['Archivos a eliminar:', group(['delete'])],
  ];
  for (const [title, entries] of sections) if (entries.length) lines.push(title, ...entries);
  if (!sections.some(([, entries]) => entries.length)) lines.push('Sin cambios: todo está al día.');
  const skipped = plan.items.filter((i) => i.action === 'skip');
  if (skipped.length)
    lines.push(
      'Se omitirían:',
      ...skipped.map((i) => `  - ${i.path || LABEL[i.element]}: ${i.reason ?? STATE[i.state]}`),
    );
  lines.push('No se ha modificado ningún archivo.');
  return `${lines.join('\n')}\n`;
}

function sourceText(settings: AttributionSettings): string {
  const sources = [
    ...(settings.sources.local ? [`local ${settings.sources.local}`] : []),
    ...(settings.sources.global ? [`global ${settings.sources.global}`] : []),
  ];
  return sources.length ? ` (${sources.join(' · ')})` : ' (valores por defecto)';
}

function statusText(plan: AttributionPlan): string {
  const item = (element: AttributionItem['element']) => plan.items.find((i) => i.element === element);
  const describe = (i: AttributionItem | undefined) =>
    i ? `${STATE[i.state]}${i.path ? ` (${i.path})` : ''}${i.reason ? ` · ${i.reason}` : ''}` : '—';
  const metadata = plan.items.filter((i) => i.element === 'metadata');
  const lines = [
    'Foker Attribution · estado',
    `Activada: ${plan.settings.enabled ? 'sí' : 'no'}${sourceText(plan.settings)}`,
    `Badge en README: ${describe(item('readme'))}`,
    `FOKER.md: ${describe(item('foker-file'))}`,
    ...metadata.map((i) => `Metadatos del proyecto: ${i.state === 'installed' ? `válidos (${i.path})` : describe(i)}`),
    `Configuración: ${plan.project ? `${ATTRIBUTION_PROJECT_FILE} válido` : `sin ${ATTRIBUTION_PROJECT_FILE}`}`,
    'Telemetría externa: desactivada',
  ];
  if (plan.ignoredByGit) lines.push(`Git: ${ATTRIBUTION_PROJECT_FILE} está ignorado y no se versionará`);
  return `${lines.join('\n')}\n`;
}

/** Pide confirmación (solo TTY) para lo que tiene cambios manuales o es ajeno; si acepta, replanifica con force. */
async function confirmPending(ctx: Context, root: string, plan: AttributionPlan, extra: Partial<AttributionOptions>) {
  const pending = plan.items.filter((i) => i.needsConfirmation);
  if (!pending.length || ctx.nonInteractive || !ctx.confirm) return plan;
  const question = `${pending.map((i) => `  ${i.path || LABEL[i.element]}: ${i.reason}`).join('\n')}\n¿${plan.operation === 'remove' ? 'Quitar' : 'Sobrescribir'} también estos elementos? [s/N] `;
  if (!(await ctx.confirm(question))) return plan;
  return planAttribution(root, options(ctx, plan.operation, { ...extra, force: true }));
}

async function runOperation(ctx: Context, root: string, operation: 'install' | 'update' | 'remove'): Promise<Result> {
  const force = Boolean(ctx.flags['force']);
  const extra: Partial<AttributionOptions> = {
    force,
    ...(operation === 'install' && ctx.flags['create-readme'] ? { createReadme: true } : {}),
  };
  let plan = await planAttribution(root, options(ctx, operation, extra));
  // Una instalación explícita puede reactivar la atribución (p. ej. tras remove): con --enable o confirmando.
  if (plan.disabled && operation === 'install' && !ctx.flags['dry-run']) {
    const enable =
      Boolean(ctx.flags['enable']) ||
      (!ctx.nonInteractive &&
        ctx.confirm !== undefined &&
        (await ctx.confirm(
          `La atribución está desactivada${sourceText(plan.settings)}. ¿Activarla en este proyecto e instalarla? [s/N] `,
        )));
    if (enable) {
      await writeLocalConfig(root, ['enabled=true']);
      plan = await planAttribution(root, options(ctx, operation, extra));
    }
  }
  if (plan.disabled)
    return {
      data: planData(plan),
      warnings: [
        {
          code: 'FKR-INP-001',
          message: `La atribución está desactivada${sourceText(plan.settings)}`,
          hint: operation === 'install' ? 'foker attribution install --enable' : 'foker attribution config --enable',
        },
      ],
      exitCode: 1,
      human: 'Foker Attribution\nLa atribución está desactivada: no se ha modificado nada.\n',
    };
  if (operation === 'update' && !plan.project)
    throw new FokerError('FKR-INP-001', 'No hay atribución instalada: usa foker attribution install');
  if (ctx.flags['dry-run'])
    return { data: planData(plan), warnings: warningsOf(plan), exitCode: 0, human: previewText(plan) };
  plan = await confirmPending(ctx, root, plan, extra);
  await applyAttribution(plan);
  const errors = plan.items.some((i) => i.error);
  const pending = plan.items.some((i) => i.needsConfirmation && i.action === 'skip');
  const broken = operation !== 'remove' && plan.items.some((i) => ['invalid', 'conflict'].includes(i.state));
  const done = { install: 'Atribución instalada', update: 'Atribución actualizada', remove: 'Atribución eliminada' }[
    operation
  ];
  const lines = [
    'Foker Attribution',
    ...(operation === 'install' ? [detected(plan)] : []),
    ...plan.items.map((i) => itemLine(i, operation)),
    errors ? `${done} con errores.` : pending || broken ? `${done} con avisos.` : `${done}.`,
  ];
  return {
    data: planData(plan),
    warnings: warningsOf(plan),
    exitCode: errors || broken ? 1 : pending && operation === 'remove' ? 6 : 0,
    human: `${lines.join('\n')}\n`,
  };
}

/** Lee `.foker/project.json` como objeto crudo (conserva claves desconocidas). */
async function rawProject(root: string): Promise<Record<string, unknown> | undefined> {
  const path = join(root, ATTRIBUTION_PROJECT_FILE);
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse((await readFile(path, 'utf8')).replace(/^﻿/, '')) as Record<string, unknown>;
  } catch (error) {
    throw new FokerError('FKR-CFG-001', `${ATTRIBUTION_PROJECT_FILE}: JSON inválido: ${(error as Error).message}`);
  }
}

/** Edita el bloque `attribution` de `.foker/project.json` (lo crea si no existe) conservando el resto. */
async function writeLocalConfig(root: string, assignments: string[], dryRun = false) {
  const doc = (await rawProject(root)) ?? {
    schemaVersion: 1,
    framework: FOKER_IDENTITY.framework,
    frameworkRepository: FOKER_IDENTITY.repository,
  };
  const attribution = (
    doc['attribution'] && typeof doc['attribution'] === 'object' ? doc['attribution'] : {}
  ) as Record<string, unknown>;
  for (const assignment of assignments) applySetting(attribution, assignment);
  doc['attribution'] = attribution;
  validateProjectFile(doc);
  if (!dryRun) await writeFileAtomic(root, ATTRIBUTION_PROJECT_FILE, `${JSON.stringify(doc, null, 2)}\n`);
  return attribution;
}

/** Aplica `clave=valor` sobre un bloque de atribución (los atajos booleanos se expanden). */
function applySetting(attribution: Record<string, unknown>, assignment: string) {
  const eq = assignment.indexOf('=');
  if (eq < 1) throw new FokerError('FKR-INP-001', `--set espera clave=valor: ${assignment}`);
  let key = assignment.slice(0, eq).trim();
  const raw = assignment.slice(eq + 1).trim();
  key = key.replace(/^fokerFile\./, 'markdownFile.');
  const type = KEYS[key];
  if (!type)
    throw new FokerError('FKR-INP-001', `Clave desconocida: ${key} (válidas: ${Object.keys(KEYS).join(', ')})`);
  if (type === 'boolean' && raw !== 'true' && raw !== 'false')
    throw new FokerError('FKR-INP-001', `${key} debe ser true o false`);
  const value = type === 'boolean' ? raw === 'true' : raw;
  const [section, field] = key.split('.') as [string, string | undefined];
  if (!field) {
    attribution[section] = value;
    return;
  }
  // markdownFile y fokerFile son sinónimos: se edita el que ya exista.
  const target = section === 'markdownFile' && 'fokerFile' in attribution ? 'fokerFile' : section;
  const current = attribution[target];
  const object =
    current && typeof current === 'object'
      ? (current as Record<string, unknown>)
      : typeof current === 'boolean'
        ? { enabled: current }
        : {};
  object[field] = value;
  attribution[target] = object;
}

async function editConfig(ctx: Context, root: string): Promise<Result> {
  const sets = (ctx.flags['set'] as string[] | undefined) ?? [];
  const toggles = [ctx.flags['enable'] ? 'enabled=true' : '', ctx.flags['disable'] ? 'enabled=false' : ''].filter(
    Boolean,
  );
  if (toggles.length > 1) throw new FokerError('FKR-INP-001', '--enable y --disable son incompatibles');
  const isGlobal = Boolean(ctx.flags['global']);
  if (!sets.length && !toggles.length) {
    const resolved = await resolveAttribution(root, options(ctx, 'status'));
    const { sources, ...settings } = resolved.settings;
    return {
      data: { settings, sources, global_path: resolved.globalPath, local_path: ATTRIBUTION_PROJECT_FILE },
      warnings: [],
      exitCode: 0,
      human: `Foker Attribution · configuración${sourceText(resolved.settings)}\n${JSON.stringify(settings, null, 2)}\nGlobal: ${resolved.globalPath}\nLocal: ${ATTRIBUTION_PROJECT_FILE} (tiene prioridad)\n`,
    };
  }
  const assignments = [...toggles, ...sets];
  const dryRun = Boolean(ctx.flags['dry-run']);
  if (isGlobal) {
    const path = globalAttributionPath(ctx.env, ctx.trustBaseDir);
    const current = ((await readGlobalAttribution(path)) ?? {}) as Record<string, unknown>;
    for (const assignment of assignments) applySetting(current, assignment);
    const result = validate<AttributionConfig>('foker-project#/$defs/attribution', current);
    if (!result.ok) throw new FokerError('FKR-CFG-001', `${path}: ${formatIssues(result.issues)}`);
    if (!dryRun) await writeFileAtomic(dirname(path), 'attribution.json', `${JSON.stringify(current, null, 2)}\n`);
    return {
      data: { scope: 'global', path, attribution: current, written: !dryRun },
      warnings: [],
      exitCode: 0,
      human: `${dryRun ? 'Se escribiría' : 'Configuración global guardada en'} ${path}.\nSolo afecta a proyectos sin esa clave en ${ATTRIBUTION_PROJECT_FILE}.\n`,
    };
  }
  const attribution = await writeLocalConfig(root, assignments, dryRun);
  return {
    data: { scope: 'local', path: ATTRIBUTION_PROJECT_FILE, attribution, written: !dryRun },
    warnings: [],
    exitCode: 0,
    human: `${dryRun ? 'Se escribiría' : 'Configuración guardada en'} ${ATTRIBUTION_PROJECT_FILE}.\nAplica los cambios con: foker attribution update\n`,
  };
}

export const attributionCommand: Command = {
  name: 'attribution',
  description:
    'Foker Attribution: badge «Built with Foker» en el README, FOKER.md y metadatos del proyecto. Acciones: install, remove, status (por defecto), update, config, preview [install|update|remove], verify',
  maxArgs: 2,
  flags: [
    flag('force', 'boolean', 'Sobrescribe o quita contenido con cambios manuales o que no generó Foker'),
    flag('create-readme', 'boolean', 'install: crea README.md si no existe'),
    flag('global', 'boolean', 'config: edita la configuración global del usuario'),
    flag(
      'set',
      'string[]',
      'config: clave=valor (repetible). Claves: enabled, repository, badge.{enabled,label,color,style}, readme.{enabled,position,create}, markdownFile.{enabled,path,template}, metadata.enabled',
    ),
    flag('enable', 'boolean', 'config: activa la atribución; install: la reactiva si estaba desactivada'),
    flag('disable', 'boolean', 'config: desactiva la atribución'),
  ],
  async run(ctx) {
    const root = resolve(ctx.cwd);
    const [action = 'status', target] = ctx.args;
    if (!(ACTIONS as readonly string[]).includes(action))
      throw new FokerError('FKR-INP-001', `Acción desconocida: ${action} (válidas: ${ACTIONS.join(', ')})`);
    if (target !== undefined && action !== 'preview')
      throw new FokerError('FKR-INP-001', `foker attribution ${action} no admite argumentos`);
    switch (action) {
      case 'install':
      case 'update':
      case 'remove':
        return runOperation(ctx, root, action);
      case 'preview': {
        const operation = (target ?? 'install') as AttributionOperation;
        if (!['install', 'update', 'remove'].includes(operation))
          throw new FokerError('FKR-INP-001', 'preview admite install, update o remove');
        const plan = await planAttribution(
          root,
          options(ctx, operation, {
            force: Boolean(ctx.flags['force']),
            ...(ctx.flags['create-readme'] ? { createReadme: true } : {}),
          }),
        );
        return { data: planData(plan), warnings: warningsOf(plan), exitCode: 0, human: previewText(plan) };
      }
      case 'verify': {
        let plan: AttributionPlan;
        try {
          plan = await planAttribution(root, options(ctx, 'status'));
        } catch (error) {
          if (!(error instanceof FokerError)) throw error;
          return {
            data: { ok: false, checks: [{ id: 'config', ok: false, message: error.message }] },
            warnings: [],
            exitCode: 1,
            human: `Foker Attribution · verificación\n[!!] ${error.message}\nVerificación fallida.\n`,
          };
        }
        const result = verifyAttribution(plan);
        return {
          data: result,
          warnings: [],
          exitCode: result.ok ? 0 : 1,
          human: `Foker Attribution · verificación\n${result.checks.map((c) => `${c.ok ? '[OK]' : '[!!]'} ${c.message}${c.hint ? ` → ${c.hint}` : ''}`).join('\n')}\n${result.ok ? 'Verificación correcta.' : 'Verificación fallida.'}\n`,
        };
      }
      case 'config':
        return editConfig(ctx, root);
      default: {
        const plan = await planAttribution(root, options(ctx, 'status'));
        return { data: planData(plan), warnings: [], exitCode: 0, human: statusText(plan) };
      }
    }
  },
};

/**
 * Atribución en el ciclo de vida (init desde plantilla, Autofoker). Nunca falla el comando que la
 * llama: los problemas se devuelven como avisos. En un proyecto que ya existía pregunta (TTY) o no
 * hace nada: no se asume que cualquier proyecto abierto se creó con Foker.
 */
export async function lifecycleAttribution(
  ctx: Context,
  root: string,
  opts: { dryRun: boolean; existing: boolean },
): Promise<{ data: Record<string, unknown>; warnings: Message[]; human: string }> {
  try {
    const resolved = await resolveAttribution(root, options(ctx, 'status'));
    if (!resolved.settings.enabled) return { data: { skipped: 'disabled' }, warnings: [], human: '' };
    if (opts.existing && !resolved.project) {
      const accepted =
        !ctx.nonInteractive &&
        ctx.confirm !== undefined &&
        (await ctx.confirm(
          '¿Añadir la atribución «Built with Foker» (badge en el README, FOKER.md y metadatos)? [s/N] ',
        ));
      if (!accepted)
        return {
          data: { skipped: 'existing-project' },
          warnings: [],
          human: 'Foker Attribution: proyecto existente, sin cambios (foker attribution install para añadirla).\n',
        };
    }
    const plan = await planAttribution(root, options(ctx, 'install'));
    if (!opts.dryRun) await applyAttribution(plan);
    const changed = plan.items.filter((i) => ['create', 'modify', 'delete'].includes(i.action) && !i.error);
    return {
      data: planData(plan),
      warnings: warningsOf(plan).map((w) => ({ ...w, message: `Foker Attribution: ${w.message}` })),
      human: changed.length
        ? `Foker Attribution: ${changed.map((i) => i.path).join(', ')}${opts.dryRun ? ' (vista previa)' : ''}\n`
        : '',
    };
  } catch (error) {
    return {
      data: { error: error instanceof Error ? error.message : String(error) },
      warnings: [
        {
          code: 'FKR-INP-001',
          message: `Foker Attribution sin aplicar: ${error instanceof Error ? error.message : String(error)}`,
          hint: 'foker attribution status',
        },
      ],
      human: '',
    };
  }
}
