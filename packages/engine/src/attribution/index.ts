import { execFile } from 'node:child_process';
import { access, chmod, constants, lstat, readdir, readFile, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { FokerError, normalizePath } from '@foker/core';
import type { AttributionConfig, FokerProject } from '@foker/schemas';
import { writeFileAtomic } from '../requirements/index.js';
import type { EcosystemRecord } from './ecosystem.js';
import {
  contentHash,
  findSection,
  fokerMarkdown,
  hasUnmanagedReference,
  insertSection,
  nodeMetadata,
  parseJsonObject,
  readmeSection,
  removeJsonMember,
  removeSection,
  replaceSection,
  sectionText,
  setJsonMember,
  stableJson,
} from './render.js';
import {
  ATTRIBUTION_PROJECT_FILE,
  type AttributionSettings,
  compactAttribution,
  FOKER_FILE_FALLBACK,
  FOKER_IDENTITY,
  resolveAttribution,
} from './settings.js';

export * from './ecosystem.js';
export * from './render.js';
export * from './settings.js';

const exec = promisify(execFile);
const MAX_README_BYTES = 1024 * 1024;
const MAX_TEMPLATE_BYTES = 64 * 1024;
const MAX_PACKAGE_BYTES = 5 * 1024 * 1024;

export type AttributionElement = 'project' | 'readme' | 'foker-file' | 'metadata';
export type AttributionOperation = 'install' | 'update' | 'remove' | 'status';
/**
 * installed: coincide con la configuración · outdated: lo generó Foker y la configuración cambió ·
 * modified: lo generó Foker y alguien lo editó · external: existe contenido de Foker que Foker no
 * administra · missing / disabled / conflict / invalid / not-applicable.
 */
export type AttributionState =
  | 'installed'
  | 'outdated'
  | 'modified'
  | 'missing'
  | 'disabled'
  | 'external'
  | 'conflict'
  | 'invalid'
  | 'not-applicable';
export type AttributionAction = 'create' | 'modify' | 'delete' | 'unchanged' | 'skip';

export interface AttributionItem {
  element: AttributionElement;
  /** Ruta relativa a la raíz; vacía si no hay archivo (p. ej. sin README). */
  path: string;
  state: AttributionState;
  action: AttributionAction;
  reason?: string;
  /** Hay cambios manuales o contenido ajeno: requiere `--force` o confirmación. */
  needsConfirmation?: boolean;
  /** Ecosistema del adaptador de metadatos (`node`). */
  ecosystem?: string;
  /** Contenido final (create/modify). */
  content?: string;
  /** Entrada de `managed` tras aplicar (`hash: null` la borra). */
  managed?: { key: string; hash: string | null };
  /** Error al aplicar (permisos, escritura). */
  error?: string;
}

export interface AttributionPlan {
  root: string;
  operation: AttributionOperation;
  settings: AttributionSettings;
  project: FokerProject | undefined;
  globalPath: string;
  /** La atribución está desactivada: install/update no hacen nada. */
  disabled: boolean;
  /** `.foker/project.json` queda fuera de Git por .gitignore (`undefined` si no es un repo Git). */
  ignoredByGit: boolean | undefined;
  /** FOKER.md se reubicó en docs/FOKER.md por choque con foker.md. */
  fokerFileFallback: boolean;
  items: AttributionItem[];
}

export interface AttributionOptions {
  operation: AttributionOperation;
  /** Autoriza sobrescribir o quitar contenido con cambios manuales o ajeno. */
  force?: boolean;
  /** Crea README.md si no existe (solo install). */
  createReadme?: boolean;
  env?: NodeJS.ProcessEnv;
  /** Directorio base de configuración (por defecto XDG_CONFIG_HOME / APPDATA). */
  configDir?: string;
}

/** Adaptador de metadatos de un ecosistema. Hoy solo Node.js; otros (pyproject, Cargo) se añaden aquí. */
export interface MetadataAdapter {
  readonly ecosystem: string;
  readonly file: string;
  /** Valor actual de la clave de Foker, o `undefined`. Lanza si el archivo no es válido. */
  read(text: string): { present: boolean; value: unknown };
  desired(settings: AttributionSettings): unknown;
  set(text: string, value: unknown): string;
  remove(text: string): string;
}

export const nodeMetadataAdapter: MetadataAdapter = {
  ecosystem: 'node',
  file: 'package.json',
  read(text) {
    const object = parseJsonObject(text);
    if (!object) throw new Error('package.json no es un objeto JSON');
    return { present: Object.hasOwn(object, 'foker'), value: object['foker'] };
  },
  desired: nodeMetadata,
  set: (text, value) => setJsonMember(text, 'foker', value),
  remove: (text) => removeJsonMember(text, 'foker'),
};

export const METADATA_ADAPTERS: readonly MetadataAdapter[] = [nodeMetadataAdapter];

type Inspected = { kind: 'missing' } | { kind: 'invalid'; reason: string } | { kind: 'file'; text: string };

async function inspect(root: string, path: string, maxBytes: number): Promise<Inspected> {
  const info = await lstat(join(root, path)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  });
  if (!info) return { kind: 'missing' };
  if (info.isSymbolicLink()) return { kind: 'invalid', reason: 'es un enlace simbólico' };
  if (!info.isFile()) return { kind: 'invalid', reason: 'no es un archivo regular' };
  if (info.size > maxBytes) return { kind: 'invalid', reason: `supera ${maxBytes} bytes` };
  try {
    return { kind: 'file', text: await readFile(join(root, path), 'utf8') };
  } catch (error) {
    return { kind: 'invalid', reason: describeError(error) };
  }
}

function describeError(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'EACCES' || code === 'EPERM') return 'permiso denegado';
  if (code === 'EROFS') return 'sistema de archivos de solo lectura';
  return error instanceof Error ? error.message : String(error);
}

/** Nombre de otro archivo que solo difiere en mayúsculas (p. ej. foker.md frente a FOKER.md). */
async function caseCollision(root: string, path: string): Promise<string | undefined> {
  const base = basename(path);
  const names = await readdir(join(root, dirname(path))).catch(() => [] as string[]);
  return names.find((name) => name !== base && name.toLowerCase() === base.toLowerCase());
}

async function findReadme(root: string): Promise<{ path?: string; markdown: boolean }> {
  const names = await readdir(root).catch(() => [] as string[]);
  const markdown = names
    .filter((n) => /^readme\.(?:md|markdown)$/i.test(n))
    .sort((a, b) => (a === 'README.md' ? -1 : b === 'README.md' ? 1 : a.localeCompare(b)));
  if (markdown[0]) return { path: markdown[0], markdown: true };
  const other = names.find((n) => /^readme(?:\.[A-Za-z0-9]+)?$/i.test(n));
  return other ? { path: other, markdown: false } : { markdown: true };
}

async function projectName(root: string): Promise<string> {
  const pkg = await inspect(root, 'package.json', MAX_PACKAGE_BYTES);
  if (pkg.kind === 'file') {
    try {
      const name = parseJsonObject(pkg.text)?.['name'];
      if (typeof name === 'string' && name.trim()) return name.trim();
    } catch {
      // package.json inválido: se usa el nombre del directorio.
    }
  }
  return basename(root);
}

async function ignoredByGit(root: string): Promise<boolean | undefined> {
  try {
    await exec('git', ['check-ignore', '-q', '--', ATTRIBUTION_PROJECT_FILE], { cwd: root, timeout: 5000 });
    return true;
  } catch (error) {
    return (error as { code?: unknown }).code === 1 ? false : undefined;
  }
}

interface Decision {
  state: AttributionState;
  /** write: generar el contenido deseado · erase: quitar lo administrado · none. */
  act: 'write' | 'erase' | 'none';
  reason?: string;
  needsConfirmation?: boolean;
}

/** Máquina de estados común a README, FOKER.md y metadatos. */
function decide(input: {
  present: boolean;
  equal: boolean;
  currentHash?: string;
  managedHash?: string;
  /** Contenido presente sin huella y distinto: ajeno (FOKER.md, metadatos) o editado (sección del README). */
  unknownIs: 'external' | 'modified';
  want: boolean;
  operation: AttributionOperation;
  force: boolean;
  /** FOKER.md editado a mano es una personalización válida: se conserva. */
  keepModified?: boolean;
}): Decision {
  const { present, equal, managedHash, currentHash, want, operation, force } = input;
  const state: AttributionState = !present
    ? want || operation === 'remove'
      ? 'missing'
      : 'disabled'
    : equal
      ? 'installed'
      : managedHash && currentHash === managedHash
        ? 'outdated'
        : managedHash
          ? 'modified'
          : input.unknownIs;
  if (operation === 'status') return { state, act: 'none' };
  if (want) {
    switch (state) {
      case 'missing':
        return operation === 'install'
          ? { state, act: 'write' }
          : { state, act: 'none', reason: 'no instalado: usa foker attribution install' };
      case 'outdated':
        return { state, act: 'write' };
      case 'modified':
      case 'external':
        if (force) return { state, act: 'write' };
        if (state === 'modified' && input.keepModified)
          return { state, act: 'none', reason: 'personalizado: se conserva' };
        return {
          state,
          act: 'none',
          reason:
            state === 'modified'
              ? 'tiene cambios manuales: usa --force para regenerarlo'
              : 'existe y no lo generó Foker: usa --force para reemplazarlo',
          needsConfirmation: true,
        };
      default:
        return { state, act: 'none' };
    }
  }
  if (state === 'installed' || state === 'outdated') return { state, act: 'erase' };
  if (state === 'modified')
    return force
      ? { state, act: 'erase' }
      : {
          state,
          act: 'none',
          reason: 'tiene cambios manuales: confirma o usa --force para quitarlo',
          needsConfirmation: true,
        };
  return { state, act: 'none' };
}

const actionOf = (decision: Decision, write: AttributionAction): AttributionAction =>
  decision.act === 'write'
    ? write
    : decision.act === 'erase'
      ? 'modify'
      : decision.needsConfirmation
        ? 'skip'
        : 'unchanged';

async function planReadme(
  root: string,
  plan: AttributionPlan,
  options: AttributionOptions,
  want: boolean,
): Promise<AttributionItem> {
  const { settings, operation } = plan;
  const force = Boolean(options.force);
  const section = readmeSection(settings);
  const found = await findReadme(root);
  if (!found.path) {
    const create = want && operation === 'install' && (options.createReadme || settings.readme.create);
    if (create) {
      const content = insertSection(`# ${await projectName(root)}\n`, section, 'after-title');
      return {
        element: 'readme',
        path: 'README.md',
        state: 'missing',
        action: 'create',
        content,
        managed: { key: 'README.md', hash: contentHash(section.join('\n')) },
      };
    }
    return {
      element: 'readme',
      path: '',
      state: want ? 'missing' : 'disabled',
      action: 'unchanged',
      ...(want ? { reason: 'no hay README: usa --create-readme o readme.create' } : {}),
    };
  }
  const path = found.path;
  if (!found.markdown)
    return {
      element: 'readme',
      path,
      state: 'not-applicable',
      action: 'unchanged',
      reason: 'el README no es Markdown',
    };
  const file = await inspect(root, path, MAX_README_BYTES);
  if (file.kind !== 'file')
    return {
      element: 'readme',
      path,
      state: 'invalid',
      action: 'skip',
      reason: file.kind === 'invalid' ? file.reason : 'no se puede leer',
    };
  const match = findSection(file.text);
  if (match.kind === 'broken')
    return {
      element: 'readme',
      path,
      state: 'conflict',
      action: 'skip',
      reason: 'marcadores FOKER_ATTRIBUTION incompletos o duplicados: corrígelos a mano',
    };
  if (match.kind === 'none' && hasUnmanagedReference(file.text))
    return {
      element: 'readme',
      path,
      state: 'external',
      action: 'unchanged',
      reason: 'ya enlaza a Foker fuera de la sección administrada',
    };
  const current = match.kind === 'found' ? sectionText(file.text, match) : undefined;
  const desired = section.join('\n');
  const managedHash = plan.project?.managed?.[path];
  const decision = decide({
    present: current !== undefined,
    equal: current === desired,
    ...(current !== undefined ? { currentHash: contentHash(current) } : {}),
    ...(managedHash ? { managedHash } : {}),
    unknownIs: 'modified',
    want,
    operation,
    force,
  });
  const item: AttributionItem = {
    element: 'readme',
    path,
    state: decision.state,
    action: actionOf(decision, 'modify'),
    ...(decision.reason ? { reason: decision.reason } : {}),
    ...(decision.needsConfirmation ? { needsConfirmation: true } : {}),
  };
  if (decision.state === 'installed' && want && operation !== 'status')
    item.managed = { key: path, hash: contentHash(desired) };
  if (decision.act === 'write') {
    item.content =
      match.kind === 'found'
        ? replaceSection(file.text, section)
        : insertSection(file.text, section, settings.readme.position);
    item.managed = { key: path, hash: contentHash(desired) };
  } else if (decision.act === 'erase') {
    item.content = removeSection(file.text);
    item.managed = { key: path, hash: null };
  }
  return item;
}

async function planFokerFile(
  root: string,
  plan: AttributionPlan,
  options: AttributionOptions,
  want: boolean,
): Promise<AttributionItem> {
  const { settings, operation } = plan;
  // La comparación usa el nombre configurado: en macOS y Windows normalizePath devuelve el nombre con las
  // mayúsculas que ya tiene el disco (p. ej. foker.md) y ocultaría el choque.
  const configured = settings.fokerFile.path;
  let path = normalizePath(root, configured);
  if (!settings.fokerFile.explicitPath && (await caseCollision(root, configured))) {
    path = normalizePath(root, FOKER_FILE_FALLBACK);
    plan.fokerFileFallback = true;
  }
  const collision = await caseCollision(root, plan.fokerFileFallback ? path : configured);
  if (collision)
    return {
      element: 'foker-file',
      path,
      state: 'conflict',
      action: 'skip',
      reason: `choca con ${collision} en sistemas sin distinción de mayúsculas (macOS, Windows): cambia markdownFile.path`,
    };
  let template: string | undefined;
  if (settings.fokerFile.template) {
    const source = await inspect(root, normalizePath(root, settings.fokerFile.template), MAX_TEMPLATE_BYTES);
    if (source.kind !== 'file')
      return {
        element: 'foker-file',
        path,
        state: 'invalid',
        action: 'skip',
        reason: `plantilla ${settings.fokerFile.template}: ${source.kind === 'invalid' ? source.reason : 'no existe'}`,
      };
    template = source.text;
  }
  const desired = fokerMarkdown(settings, template);
  const file = await inspect(root, path, MAX_README_BYTES);
  if (file.kind === 'invalid')
    return { element: 'foker-file', path, state: 'invalid', action: 'skip', reason: file.reason };
  const current = file.kind === 'file' ? file.text : undefined;
  const managedHash = plan.project?.managed?.[path];
  const decision = decide({
    present: current !== undefined,
    equal: current === desired,
    ...(current !== undefined ? { currentHash: contentHash(current) } : {}),
    ...(managedHash ? { managedHash } : {}),
    unknownIs: 'external',
    want,
    operation,
    force: Boolean(options.force),
    keepModified: true,
  });
  const item: AttributionItem = {
    element: 'foker-file',
    path,
    state: decision.state,
    action: decision.act === 'erase' ? 'delete' : actionOf(decision, current === undefined ? 'create' : 'modify'),
    ...(decision.reason ? { reason: decision.reason } : {}),
    ...(decision.needsConfirmation ? { needsConfirmation: true } : {}),
  };
  if (decision.state === 'installed' && want && operation !== 'status')
    item.managed = { key: path, hash: contentHash(desired) };
  if (decision.act === 'write') {
    item.content = desired;
    item.managed = { key: path, hash: contentHash(desired) };
  } else if (decision.act === 'erase') item.managed = { key: path, hash: null };
  return item;
}

async function planMetadata(
  root: string,
  plan: AttributionPlan,
  options: AttributionOptions,
  want: boolean,
  adapter: MetadataAdapter,
): Promise<AttributionItem> {
  const { settings, operation } = plan;
  const base = { element: 'metadata' as const, path: adapter.file, ecosystem: adapter.ecosystem };
  const file = await inspect(root, adapter.file, MAX_PACKAGE_BYTES);
  if (file.kind === 'missing')
    return { ...base, state: 'not-applicable', action: 'unchanged', reason: `sin ${adapter.file}` };
  if (file.kind === 'invalid') return { ...base, state: 'invalid', action: 'skip', reason: file.reason };
  let current: { present: boolean; value: unknown };
  try {
    current = adapter.read(file.text);
  } catch (error) {
    return { ...base, state: 'invalid', action: 'skip', reason: `JSON inválido: ${(error as Error).message}` };
  }
  const desired = adapter.desired(settings);
  const key = `${adapter.file}#foker`;
  const managedHash = plan.project?.managed?.[key];
  const decision = decide({
    present: current.present,
    equal: current.present && stableJson(current.value) === stableJson(desired),
    ...(current.present ? { currentHash: contentHash(stableJson(current.value)) } : {}),
    ...(managedHash ? { managedHash } : {}),
    unknownIs: 'external',
    want,
    operation,
    force: Boolean(options.force),
  });
  const item: AttributionItem = {
    ...base,
    state: decision.state,
    action: actionOf(decision, 'modify'),
    ...(decision.reason ? { reason: decision.reason } : {}),
    ...(decision.needsConfirmation ? { needsConfirmation: true } : {}),
  };
  if (decision.state === 'installed' && want && operation !== 'status')
    item.managed = { key, hash: contentHash(stableJson(desired)) };
  try {
    if (decision.act === 'write') {
      item.content = adapter.set(file.text, desired);
      item.managed = { key, hash: contentHash(stableJson(desired)) };
    } else if (decision.act === 'erase') {
      item.content = adapter.remove(file.text);
      item.managed = { key, hash: null };
    }
  } catch (error) {
    return { ...base, state: 'invalid', action: 'skip', reason: (error as Error).message };
  }
  return item;
}

/** `.foker/project.json` resultante tras aplicar los elementos indicados. */
export function projectDocument(plan: AttributionPlan, applied: AttributionItem[]): FokerProject {
  const doc = structuredClone(
    plan.project ?? {
      schemaVersion: 1,
      framework: FOKER_IDENTITY.framework,
      frameworkRepository: FOKER_IDENTITY.repository,
    },
  ) as FokerProject;
  if (!doc.attribution) doc.attribution = compactAttribution(plan.settings);
  if (plan.operation === 'remove') doc.attribution = { ...doc.attribution, enabled: false };
  if (plan.fokerFileFallback) {
    // Se registra la ruta elegida: sin ella, borrar foker.md cambiaría el destino.
    const attribution = doc.attribution as AttributionConfig;
    const key = attribution.fokerFile !== undefined ? 'fokerFile' : 'markdownFile';
    const value = attribution[key];
    attribution[key] =
      typeof value === 'object'
        ? { ...value, path: FOKER_FILE_FALLBACK }
        : { enabled: value ?? true, path: FOKER_FILE_FALLBACK };
  }
  const managed: Record<string, string> = {};
  for (const [key, hash] of Object.entries(doc.managed ?? {})) if (hash) managed[key] = hash;
  for (const item of applied) {
    if (!item.managed) continue;
    if (item.managed.hash) managed[item.managed.key] = item.managed.hash;
    else delete managed[item.managed.key];
  }
  const keys = Object.keys(managed).sort();
  if (keys.length) doc.managed = Object.fromEntries(keys.map((k) => [k, managed[k] as string]));
  else delete doc.managed;
  return doc;
}

const serialize = (doc: FokerProject) => `${JSON.stringify(doc, null, 2)}\n`;

/**
 * Analiza el proyecto y calcula qué haría la operación, sin escribir nada. Es la base de install,
 * update, remove, status, preview y verify.
 */
export async function planAttribution(root: string, options: AttributionOptions): Promise<AttributionPlan> {
  const { settings, project, globalPath } = await resolveAttribution(root, {
    ...(options.env ? { env: options.env } : {}),
    ...(options.configDir ? { configDir: options.configDir } : {}),
  });
  const { operation } = options;
  const disabled = !settings.enabled && (operation === 'install' || operation === 'update');
  const plan: AttributionPlan = {
    root,
    operation,
    settings,
    project,
    globalPath,
    disabled,
    ignoredByGit: await ignoredByGit(root),
    fokerFileFallback: false,
    items: [],
  };
  // Con la atribución desactivada install/update se comportan como status: no tocan nada.
  const effective: AttributionOptions = disabled ? { ...options, operation: 'status' } : options;
  const planned = { ...plan, operation: effective.operation };
  const want = (enabled: boolean) => operation !== 'remove' && settings.enabled && enabled;
  plan.items.push(await planReadme(root, planned, effective, want(settings.readme.enabled)));
  plan.items.push(await planFokerFile(root, planned, effective, want(settings.fokerFile.enabled)));
  plan.fokerFileFallback = planned.fokerFileFallback;
  for (const adapter of METADATA_ADAPTERS)
    plan.items.push(await planMetadata(root, planned, effective, want(settings.metadata.enabled), adapter));

  const raw = await inspect(root, ATTRIBUTION_PROJECT_FILE, 256 * 1024);
  const existing = raw.kind === 'file' ? raw.text : undefined;
  const writes = effective.operation === 'install' || (effective.operation !== 'status' && project !== undefined);
  if (writes) {
    const content = serialize(
      projectDocument(
        plan,
        plan.items.filter((i) => i.action !== 'skip'),
      ),
    );
    plan.items.push({
      element: 'project',
      path: ATTRIBUTION_PROJECT_FILE,
      state: project ? 'installed' : 'missing',
      action: existing === undefined ? 'create' : existing === content ? 'unchanged' : 'modify',
      content,
    });
  } else
    plan.items.push({
      element: 'project',
      path: ATTRIBUTION_PROJECT_FILE,
      state: project ? 'installed' : 'missing',
      action: 'unchanged',
    });
  return plan;
}

/** Escribe un archivo administrado: nunca a través de enlaces y respetando archivos de solo lectura y su modo. */
async function writeManaged(root: string, path: string, content: string): Promise<void> {
  const target = join(root, normalizePath(root, path));
  const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (info) {
    if (info.isSymbolicLink() || !info.isFile()) throw new FokerError('FKR-INP-001', `${path}: destino inseguro`);
    await access(target, constants.W_OK);
  }
  await writeFileAtomic(root, path, content);
  if (info && (info.mode & 0o777) !== 0o644) await chmod(target, info.mode & 0o7777);
}

async function deleteManaged(root: string, path: string): Promise<void> {
  const target = join(root, normalizePath(root, path));
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile()) throw new FokerError('FKR-INP-001', `${path}: destino inseguro`);
  await access(dirname(target), constants.W_OK);
  await unlink(target);
}

/**
 * Aplica un plan. Cada elemento es independiente: un fallo (permisos, disco) se anota en
 * `item.error` y no deja archivos a medias (escritura atómica). `.foker/project.json` se escribe al
 * final y solo registra las huellas de lo que se aplicó de verdad.
 */
export async function applyAttribution(plan: AttributionPlan): Promise<AttributionPlan> {
  const applied: AttributionItem[] = [];
  for (const item of plan.items) {
    if (item.element === 'project') continue;
    try {
      if (item.action === 'delete') await deleteManaged(plan.root, item.path);
      else if ((item.action === 'create' || item.action === 'modify') && item.content !== undefined)
        await writeManaged(plan.root, item.path, item.content);
      else continue;
      applied.push(item);
    } catch (error) {
      item.error = describeError(error);
    }
  }
  const project = plan.items.find((i) => i.element === 'project');
  if (project?.content !== undefined) {
    const content = serialize(
      projectDocument(plan, [...applied, ...plan.items.filter((i) => i.action === 'unchanged' && i.managed)]),
    );
    project.content = content;
    const raw = await inspect(plan.root, ATTRIBUTION_PROJECT_FILE, 256 * 1024);
    if (raw.kind === 'file' && raw.text === content) project.action = 'unchanged';
    else
      try {
        await writeManaged(plan.root, ATTRIBUTION_PROJECT_FILE, content);
      } catch (error) {
        project.error = describeError(error);
      }
  }
  return plan;
}

const STATE_TEXT: Record<AttributionState, string> = {
  installed: 'instalado',
  outdated: 'desactualizado',
  modified: 'con cambios manuales',
  missing: 'no instalado',
  disabled: 'desactivado',
  external: 'referencia existente no administrada',
  conflict: 'conflicto',
  invalid: 'inválido',
  'not-applicable': 'no aplica',
};

export interface VerifyCheck {
  id: string;
  ok: boolean;
  message: string;
  hint?: string;
}

/** Comprueba un plan de `status`: archivo de proyecto, elementos habilitados, telemetría y Git. */
export function verifyAttribution(plan: AttributionPlan): { ok: boolean; checks: VerifyCheck[] } {
  const checks: VerifyCheck[] = [];
  checks.push(
    plan.project
      ? { id: 'project', ok: true, message: `${ATTRIBUTION_PROJECT_FILE} válido` }
      : {
          id: 'project',
          ok: false,
          message: `falta ${ATTRIBUTION_PROJECT_FILE}`,
          hint: 'foker attribution install',
        },
  );
  if (!plan.settings.enabled) checks.push({ id: 'enabled', ok: true, message: 'atribución desactivada' });
  else
    for (const item of plan.items) {
      if (item.element === 'project') continue;
      const ok =
        ['installed', 'external', 'not-applicable', 'disabled'].includes(item.state) ||
        (item.state === 'modified' && item.element === 'foker-file');
      const label = { readme: 'README', 'foker-file': 'FOKER.md', metadata: 'metadatos', project: 'proyecto' }[
        item.element
      ];
      checks.push({
        id: item.element,
        ok: ok || item.state === 'modified',
        message: `${label}${item.path ? ` (${item.path})` : ''}: ${STATE_TEXT[item.state]}${item.reason ? ` · ${item.reason}` : ''}`,
        ...(ok
          ? {}
          : {
              hint:
                item.state === 'outdated'
                  ? 'foker attribution update'
                  : item.state === 'modified'
                    ? 'foker attribution update --force'
                    : 'foker attribution install',
            }),
      });
    }
  checks.push({ id: 'telemetry', ok: true, message: 'telemetría externa desactivada; no se transmite nada' });
  if (plan.ignoredByGit)
    checks.push({
      id: 'git',
      ok: true,
      message: `${ATTRIBUTION_PROJECT_FILE} está ignorado por Git y no se versionará`,
      hint: 'En .gitignore cambia `.foker/` por `.foker/*` y añade `!.foker/project.json`',
    });
  return { ok: checks.every((c) => c.ok), checks };
}

/** Registro local para un futuro Ecosystem Registry (no se envía a ningún sitio). */
export function ecosystemRecord(plan: AttributionPlan, frameworkVersion?: string): EcosystemRecord {
  const has = (element: AttributionElement) =>
    plan.items.some((i) => i.element === element && ['installed', 'modified', 'external'].includes(i.state));
  return {
    schemaVersion: 1,
    framework: 'Foker',
    frameworkRepository: FOKER_IDENTITY.repository,
    ...(frameworkVersion ? { frameworkVersion } : {}),
    ecosystems: plan.items.filter((i) => i.ecosystem && i.state !== 'not-applicable').map((i) => i.ecosystem as string),
    attribution: { readme: has('readme'), fokerFile: has('foker-file'), metadata: has('metadata') },
  };
}
