import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readInside } from '@foker/autofoker';
import { FokerError, normalizePath } from '@foker/engine';
import type { Role } from '@foker/integrations';
import { type DevCommand, type DevPermission, validate } from '@foker/schemas';
import { parse } from 'yaml';
import { BUILTIN_COMMANDS } from './catalog.js';

/** Comandos de proyecto (ADR-044 §2). Ruta protegida por la política por defecto. */
export const COMMANDS_DIR = 'foker/commands';
const MAX_COMMAND_BYTES = 64 * 1024;
const MAX_CUSTOM = 50;

/** Permisos que nunca se conceden sin confirmación humana en TTY. */
export const GATED: readonly DevPermission[] = ['network', 'destructive', 'external'];

/** Permisos que el rol permite según su modo nativo (ADR-011). */
export const ROLE_PERMISSIONS: Readonly<Record<Role['native'], readonly DevPermission[]>> = {
  read: ['read', 'analyze'],
  edit: ['read', 'analyze', 'write', 'exec'],
};

export interface LoadedCommand {
  command: DevCommand;
  /** `builtin` o la ruta del YAML del proyecto. */
  source: string;
}

/** Errores de coherencia de un comando con los roles y skills disponibles. Vacío si es válido. */
export function checkCommand(command: DevCommand, roles: readonly Role[], skills?: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  const byName = new Map(roles.map((r) => [r.name, r]));
  const agents = [
    command.agent,
    ...Object.values(command.agent_by_target ?? {}),
    ...(command.collaborators ?? []).map((c) => c.agent),
  ];
  for (const agent of agents) if (!byName.has(agent)) errors.push(`rol inexistente: ${agent}`);
  const role = byName.get(command.agent);
  if (role) {
    const allowed = ROLE_PERMISSIONS[role.native];
    for (const p of command.permissions)
      if (!GATED.includes(p) && !allowed.includes(p))
        errors.push(`el rol ${role.name} (${role.native}) no admite el permiso ${p}`);
  }
  if (command.default_mode && !command.modes.includes(command.default_mode))
    errors.push(`default_mode ${command.default_mode} no está en modes`);
  const edits = command.permissions.includes('write');
  if (command.modes.includes('execute') && command.permissions.every((p) => p === 'read' || p === 'analyze'))
    errors.push('el modo execute necesita algún permiso más allá de read y analyze');
  if (edits && !command.modes.includes('execute')) errors.push('write sin modo execute no tiene efecto');
  if (skills) for (const s of command.skills ?? []) if (!skills.has(s)) errors.push(`skill inexistente: ${s}`);
  return errors;
}

/**
 * Catálogo efectivo: incluidos + `foker/commands/*.yaml`. Un comando de proyecto inválido, que
 * sombree a uno incluido o que pida permisos fuera de su rol se descarta con aviso; nunca amplía nada.
 */
export async function loadCommands(
  root: string,
  roles: readonly Role[],
): Promise<{ commands: LoadedCommand[]; warnings: string[] }> {
  const commands: LoadedCommand[] = BUILTIN_COMMANDS.map((command) => ({ command, source: 'builtin' }));
  const warnings: string[] = [];
  const dir = join(root, normalizePath(root, COMMANDS_DIR));
  const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [] as string[];
    throw error;
  });
  for (const file of names
    .filter((n) => /\.ya?ml$/.test(n))
    .sort()
    .slice(0, MAX_CUSTOM)) {
    const path = `${COMMANDS_DIR}/${file}`;
    try {
      const text = await readInside(root, path, MAX_COMMAND_BYTES);
      if (text === undefined) continue;
      const data = parse(text, { maxAliasCount: 0, customTags: [] }) as unknown;
      const result = validate('dev-command', data);
      if (!result.ok)
        throw new Error(
          result.issues
            .slice(0, 3)
            .map((i) => `${i.path || '/'} ${i.message}`)
            .join('; '),
        );
      const command = data as DevCommand;
      if (`${command.name}.yaml` !== file && `${command.name}.yml` !== file)
        throw new Error(`el nombre ${command.name} no coincide con el archivo`);
      if (commands.some((c) => c.command.name === command.name))
        throw new Error(`ya existe el comando ${command.name}; un comando de proyecto no sombrea a otro`);
      const errors = checkCommand(command, roles);
      if (errors.length) throw new Error(errors.join('; '));
      commands.push({ command, source: path });
    } catch (error) {
      warnings.push(`${path} ignorado: ${(error as Error).message}`);
    }
  }
  return { commands, warnings };
}

export function findCommand(commands: readonly LoadedCommand[], name: string): LoadedCommand {
  const found = commands.find((c) => c.command.name === name.replace(/^\//, ''));
  if (!found) {
    const close = commands
      .map((c) => c.command.name)
      .filter((n) => n.startsWith(name.slice(0, 2)))
      .slice(0, 3);
    throw new FokerError(
      'FKR-INP-001',
      `Comando desconocido: ${name}.${close.length ? ` ¿Quisiste decir ${close.join(', ')}?` : ''} Usa foker dev commands.`,
    );
  }
  return found;
}
