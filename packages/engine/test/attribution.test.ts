import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ATTRIBUTION_END,
  ATTRIBUTION_START,
  applyAttribution,
  badgeUrl,
  DEFAULT_ATTRIBUTION,
  ecosystemRecord,
  findSection,
  globalAttributionPath,
  insertSection,
  planAttribution,
  readmeSection,
  removeJsonMember,
  removeSection,
  setJsonMember,
  verifyAttribution,
} from '../src/attribution/index.js';

const SECTION = readmeSection(DEFAULT_ATTRIBUTION);
const PKG =
  '{\n  "name": "demo",\n  "version": "1.2.3",\n  "scripts": {\n    "test": "vitest"\n  },\n  "dependencies": {\n    "zod": "4.0.0"\n  }\n}\n';

let root: string;
let configDir: string;
const opts = (operation: 'install' | 'update' | 'remove' | 'status', extra: object = {}) => ({
  operation,
  configDir,
  ...extra,
});
const read = (path: string) => readFile(join(root, path), 'utf8');
const write = async (path: string, content: string) => {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), content);
};
async function run(operation: 'install' | 'update' | 'remove', extra: object = {}) {
  return applyAttribution(await planAttribution(root, opts(operation, extra)));
}
/** Instantánea de todos los archivos (rutas y bytes) para comprobar que nada cambia. */
async function snapshot(dir = root): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true }))
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      out[path.slice(dir.length)] = await readFile(path, 'utf8');
    }
  return out;
}
const item = (plan: Awaited<ReturnType<typeof planAttribution>>, element: string) =>
  plan.items.find((i) => i.element === element);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'foker-attr-'));
  configDir = await mkdtemp(join(tmpdir(), 'foker-attr-cfg-'));
});
afterEach(async () => {
  await chmod(root, 0o755).catch(() => {});
  await rm(root, { recursive: true, force: true });
  await rm(configDir, { recursive: true, force: true });
});

describe('README: sección administrada', () => {
  const cases: [string, string, 'after-title' | 'top' | 'bottom'][] = [
    ['título ATX y párrafo', '# Demo\n\nTexto.\n', 'after-title'],
    ['título sin línea en blanco', '# Demo\nTexto.\n', 'after-title'],
    ['título setext', 'Demo\n====\n\nTexto.\n', 'after-title'],
    ['<h1> HTML de varias líneas', '<h1 align="center">\n  Demo\n</h1>\n\nTexto.\n', 'after-title'],
    ['front matter', '---\ntitle: x\n---\n# Demo\n', 'after-title'],
    ['sin título', 'Solo texto.\n', 'after-title'],
    ['CRLF', '# Demo\r\n\r\nTexto.\r\n', 'after-title'],
    ['sin salto final, al final', '# Demo\n\nTexto.', 'bottom'],
    ['al principio', '# Demo\n', 'top'],
    ['con BOM', '﻿# Demo\n', 'after-title'],
    ['vacío', '', 'bottom'],
  ];
  for (const [name, text, position] of cases)
    it(`${name}: insertar y quitar devuelve el archivo byte a byte`, () => {
      const inserted = insertSection(text, SECTION, position);
      expect(findSection(inserted).kind).toBe('found');
      expect(inserted.split(ATTRIBUTION_START).length).toBe(2);
      expect(removeSection(inserted)).toBe(text);
    });

  it('inserta tras el título, conserva CRLF y no toca marcadores dentro de bloques de código', () => {
    expect(insertSection('# Demo\n\nTexto.\n', SECTION, 'after-title')).toBe(
      `# Demo\n${SECTION.join('\n')}\n\nTexto.\n`,
    );
    expect(insertSection('# Demo\r\n', SECTION, 'after-title')).toBe(`# Demo\r\n${SECTION.join('\r\n')}\r\n`);
    const documented = `# Docs\n\n\`\`\`md\n${ATTRIBUTION_START}\n${ATTRIBUTION_END}\n\`\`\`\n`;
    expect(findSection(documented).kind).toBe('none');
    expect(findSection(`${ATTRIBUTION_START}\n${ATTRIBUTION_START}\n${ATTRIBUTION_END}\n`).kind).toBe('broken');
    expect(findSection(`${ATTRIBUTION_END}\n${ATTRIBUTION_START}\n`).kind).toBe('broken');
  });

  it('badge de shields.io configurable (texto, color, estilo) y escapado', () => {
    expect(badgeUrl(DEFAULT_ATTRIBUTION.badge)).toBe(
      'https://img.shields.io/badge/Built%20with%20Foker-8A2BE2?style=for-the-badge',
    );
    expect(badgeUrl({ enabled: true, label: 'Made-with_Foker', color: 'blue', style: 'flat' })).toBe(
      'https://img.shields.io/badge/Made--with__Foker-blue?style=flat',
    );
  });
});

describe('package.json: edición textual', () => {
  const value = { framework: true, name: 'Foker' };
  const shapes: [string, string][] = [
    ['2 espacios', PKG],
    ['tabuladores', '{\n\t"name": "demo",\n\t"private": true\n}\n'],
    ['4 espacios y CRLF', '{\r\n    "name": "demo"\r\n}\r\n'],
    ['una línea', '{"name":"demo","version":"1.0.0"}'],
    ['objeto vacío', '{}\n'],
    ['claves con escapes', '{\n  "a\\"}": "x{[",\n  "b": [1, {"c": "]"}]\n}\n'],
  ];
  for (const [name, text] of shapes)
    it(`${name}: añadir y quitar "foker" no altera nada más`, () => {
      const added = setJsonMember(text, 'foker', value);
      const parsed = JSON.parse(added);
      expect(parsed.foker).toEqual(value);
      expect({ ...parsed, foker: undefined }).toEqual({ ...JSON.parse(text), foker: undefined });
      if (name !== 'objeto vacío') expect(removeJsonMember(added, 'foker')).toBe(text);
    });

  it('respeta la sangría y el fin de línea del archivo', () => {
    expect(setJsonMember('{\n\t"name": "x"\n}\n', 'foker', { a: 1 })).toBe(
      '{\n\t"name": "x",\n\t"foker": {\n\t\t"a": 1\n\t}\n}\n',
    );
    expect(setJsonMember('{\r\n  "name": "x"\r\n}\r\n', 'foker', { a: 1 })).toContain(
      '"foker": {\r\n    "a": 1\r\n  }',
    );
  });
});

describe('install, update, remove', () => {
  it('1-2. instalación inicial y repetida: idempotente y sin tocar dependencias, scripts ni versiones', async () => {
    await write('README.md', '# Demo\n\nTexto.\n');
    await write('package.json', PKG);
    const plan = await run('install');
    expect(plan.items.map((i) => [i.element, i.action, i.error])).toEqual([
      ['readme', 'modify', undefined],
      ['foker-file', 'create', undefined],
      ['metadata', 'modify', undefined],
      ['project', 'create', undefined],
    ]);
    const pkg = JSON.parse(await read('package.json'));
    expect(pkg.foker).toEqual({
      framework: true,
      name: 'Foker',
      repository: 'https://github.com/Luis000923/Foker',
      attribution: 'Built with Foker',
    });
    expect({ ...pkg, foker: undefined }).toEqual({ ...JSON.parse(PKG), foker: undefined });
    expect(await read('FOKER.md')).toContain('This project was developed using [Foker Framework]');
    const project = JSON.parse(await read('.foker/project.json'));
    expect(project).toMatchObject({
      schemaVersion: 1,
      framework: 'Foker',
      frameworkRepository: 'https://github.com/Luis000923/Foker',
      attribution: { enabled: true, badge: true, markdownFile: true, metadata: true },
    });
    expect(Object.keys(project.managed)).toEqual(['FOKER.md', 'README.md', 'package.json#foker']);

    const before = await snapshot();
    const again = await run('install');
    expect(again.items.every((i) => i.action === 'unchanged')).toBe(true);
    expect(await snapshot()).toEqual(before);
    expect((await read('README.md')).split(ATTRIBUTION_START).length).toBe(2);
    expect(verifyAttribution(await planAttribution(root, opts('status'))).ok).toBe(true);
  });

  it('4. README inexistente: solo se crea si la operación lo pide', async () => {
    let plan = await run('install');
    expect(item(plan, 'readme')).toMatchObject({ state: 'missing', action: 'unchanged', path: '' });
    expect(verifyAttribution(await planAttribution(root, opts('status'))).ok).toBe(false);
    plan = await run('install', { createReadme: true });
    expect(item(plan, 'readme')?.action).toBe('create');
    expect(await read('README.md')).toBe(`# ${basename(root)}\n${SECTION.join('\n')}\n`);
    expect(item(plan, 'metadata')?.state).toBe('not-applicable');
  });

  it('3/5. README con marcadores: actualiza solo la sección; marcadores rotos = conflicto', async () => {
    await write('README.md', `# Demo\n\nIntro.\n\n${SECTION.join('\n')}\n\nFin.\n`);
    await run('install');
    // Cambia la configuración: la sección generada por Foker se actualiza, el resto queda igual.
    const project = JSON.parse(await read('.foker/project.json'));
    project.attribution.badge = { label: 'Powered by Foker', color: 'blue', style: 'flat' };
    await write('.foker/project.json', JSON.stringify(project));
    expect(item(await planAttribution(root, opts('status')), 'readme')?.state).toBe('outdated');
    await run('update');
    const readme = await read('README.md');
    expect(readme).toBe(
      `# Demo\n\nIntro.\n\n${readmeSection({ ...DEFAULT_ATTRIBUTION, badge: { enabled: true, label: 'Powered by Foker', color: 'blue', style: 'flat' } }).join('\n')}\n\nFin.\n`,
    );
    await write('README.md', `# Demo\n${ATTRIBUTION_START}\n`);
    const plan = await run('install');
    expect(item(plan, 'readme')).toMatchObject({ state: 'conflict', action: 'skip' });
    expect(await read('README.md')).toBe(`# Demo\n${ATTRIBUTION_START}\n`);
  });

  it('6. README con modificaciones manuales: no se pisa sin --force; remove pide confirmación', async () => {
    await write('README.md', '# Demo\n');
    await run('install');
    const edited = (await read('README.md')).replace('for-the-badge', 'flat');
    await write('README.md', edited);
    let plan = await run('install');
    expect(item(plan, 'readme')).toMatchObject({ state: 'modified', action: 'skip', needsConfirmation: true });
    expect(await read('README.md')).toBe(edited);
    plan = await run('remove');
    expect(item(plan, 'readme')).toMatchObject({ action: 'skip', needsConfirmation: true });
    expect(await read('README.md')).toBe(edited);
    await run('remove', { force: true });
    expect(await read('README.md')).toBe('# Demo\n');
  });

  it('README que ya enlaza a Foker: no se duplica', async () => {
    await write('README.md', '# Demo\n\n[![Powered by Foker](x)](https://github.com/Luis000923/Foker)\n');
    const plan = await run('install', { force: true });
    expect(item(plan, 'readme')).toMatchObject({ state: 'external', action: 'unchanged' });
  });

  it('8. metadatos existentes en package.json: se conservan salvo --force', async () => {
    const pkg = '{\n  "name": "demo",\n  "foker": { "custom": 1 }\n}\n';
    await write('package.json', pkg);
    let plan = await run('install');
    expect(item(plan, 'metadata')).toMatchObject({ state: 'external', action: 'skip' });
    expect(await read('package.json')).toBe(pkg);
    plan = await run('remove');
    expect(await read('package.json')).toBe(pkg);
    // remove desactiva la atribución; una instalación nueva con --force reemplaza los metadatos ajenos.
    await rm(join(root, '.foker'), { recursive: true });
    plan = await run('install', { force: true });
    expect(JSON.parse(await read('package.json')).foker.framework).toBe(true);
  });

  it('9. FOKER.md existente: no se sobrescribe sin autorización; personalizado se conserva', async () => {
    await write('README.md', '# Demo\n');
    await write('FOKER.md', 'Mío\n');
    let plan = await run('install');
    expect(item(plan, 'foker-file')).toMatchObject({ state: 'external', action: 'skip', needsConfirmation: true });
    expect(await read('FOKER.md')).toBe('Mío\n');
    await run('remove');
    expect(await read('FOKER.md')).toBe('Mío\n');
    await rm(join(root, 'FOKER.md'));
    await rm(join(root, '.foker'), { recursive: true });
    await run('install');
    await write('FOKER.md', `${await read('FOKER.md')}\nNotas del equipo.\n`);
    plan = await run('update');
    expect(item(plan, 'foker-file')).toMatchObject({ state: 'modified', action: 'unchanged' });
    expect(verifyAttribution(await planAttribution(root, opts('status'))).ok).toBe(true);
  });

  it('10. eliminación: deja README y package.json byte a byte y desactiva la atribución', async () => {
    const readme = '# Demo\r\n\r\nTexto sin salto final';
    await write('README.md', readme);
    await write('package.json', PKG);
    await run('install');
    const plan = await run('remove');
    expect(plan.items.filter((i) => i.error)).toEqual([]);
    expect(await read('README.md')).toBe(readme);
    expect(await read('package.json')).toBe(PKG);
    await expect(read('FOKER.md')).rejects.toThrow();
    const project = JSON.parse(await read('.foker/project.json'));
    expect(project.attribution.enabled).toBe(false);
    expect(project.managed).toBeUndefined();
    // Desactivada: install/update no hacen nada (la CLI exige --enable o confirmación).
    const after = await planAttribution(root, opts('install'));
    expect(after.disabled).toBe(true);
    expect(after.items.every((i) => i.action === 'unchanged')).toBe(true);
  });

  it('11-12. configuración global y local: la local gana; install congela la efectiva en el proyecto', async () => {
    await mkdir(join(configDir, 'foker'), { recursive: true });
    await writeFile(
      join(configDir, 'foker', 'attribution.json'),
      JSON.stringify({ badge: { label: 'Powered by Foker', color: 'blue' }, metadata: false }),
    );
    await write('README.md', '# Demo\n');
    await write('package.json', PKG);
    const plan = await run('install');
    expect(plan.settings.sources.global).toBe(join(configDir, 'foker', 'attribution.json'));
    expect(await read('README.md')).toContain('Powered%20by%20Foker-blue');
    expect(await read('package.json')).toBe(PKG);
    expect(JSON.parse(await read('.foker/project.json')).attribution).toEqual({
      enabled: true,
      badge: { enabled: true, label: 'Powered by Foker', color: 'blue', style: 'for-the-badge' },
      markdownFile: true,
      metadata: false,
    });
    // Local por encima de global.
    const project = JSON.parse(await read('.foker/project.json'));
    project.attribution.badge = false;
    project.attribution.metadata = true;
    await write('.foker/project.json', JSON.stringify(project));
    await run('install');
    expect(await read('README.md')).toContain('[Powered by Foker](https://github.com/Luis000923/Foker)');
    expect(JSON.parse(await read('package.json')).foker).toBeDefined();
    expect(globalAttributionPath({ XDG_CONFIG_HOME: '/x' }, undefined)).toBe(
      process.platform === 'win32' ? globalAttributionPath({}, undefined) : '/x/foker/attribution.json',
    );
  });

  it('13. atribución desactivada globalmente: ninguna operación automática escribe nada', async () => {
    await mkdir(join(configDir, 'foker'), { recursive: true });
    await writeFile(join(configDir, 'foker', 'attribution.json'), '{"enabled": false}');
    await write('README.md', '# Demo\n');
    const before = await snapshot();
    const plan = await run('install');
    expect(plan.disabled).toBe(true);
    expect(await snapshot()).toEqual(before);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    '14. permisos insuficientes: el elemento falla con diagnóstico y el resto se aplica',
    async () => {
      await write('README.md', '# Demo\n');
      await write('package.json', PKG);
      await chmod(join(root, 'README.md'), 0o444);
      const plan = await run('install');
      expect(item(plan, 'readme')?.error).toBe('permiso denegado');
      expect(await read('README.md')).toBe('# Demo\n');
      expect(JSON.parse(await read('package.json')).foker).toBeDefined();
      // project.json solo registra lo aplicado de verdad.
      expect(Object.keys(JSON.parse(await read('.foker/project.json')).managed)).toEqual([
        'FOKER.md',
        'package.json#foker',
      ]);
      // Directorio de solo lectura: no se crea nada a medias.
      await rm(join(root, 'FOKER.md'));
      await chmod(root, 0o555);
      const blocked = await run('install');
      expect(item(blocked, 'foker-file')?.error).toBe('permiso denegado');
      expect((await readdir(root)).filter((n) => n.endsWith('.tmp'))).toEqual([]);
      expect((await stat(join(root, 'README.md'))).mode & 0o777).toBe(0o444);
    },
  );

  it.skipIf(process.platform === 'win32')('15. rutas inválidas y enlaces: se rechazan', async () => {
    await write(
      '.foker/project.json',
      JSON.stringify({ schemaVersion: 1, framework: 'Foker', attribution: { markdownFile: { path: '../fuera.md' } } }),
    );
    await expect(planAttribution(root, opts('install'))).rejects.toThrow(/FKR-CFG-001|markdownFile/);
    await write(
      '.foker/project.json',
      JSON.stringify({ schemaVersion: 1, framework: 'Foker', attribution: { markdownFile: { path: '/etc/x.md' } } }),
    );
    await expect(planAttribution(root, opts('install'))).rejects.toThrow();
    await rm(join(root, '.foker'), { recursive: true });
    const outside = await mkdtemp(join(tmpdir(), 'foker-attr-out-'));
    await writeFile(join(outside, 'README.md'), '# Fuera\n');
    await symlink(join(outside, 'README.md'), join(root, 'README.md'));
    const plan = await run('install');
    expect(item(plan, 'readme')).toMatchObject({ state: 'invalid', action: 'skip' });
    expect(await readFile(join(outside, 'README.md'), 'utf8')).toBe('# Fuera\n');
    await rm(outside, { recursive: true, force: true });
  });

  it('16. JSON inválido: package.json se informa; project.json y la config global abortan', async () => {
    await write('package.json', '{ "name": ');
    let plan = await run('install');
    expect(item(plan, 'metadata')).toMatchObject({ state: 'invalid', action: 'skip' });
    expect(await read('package.json')).toBe('{ "name": ');
    await write('.foker/project.json', '{ nope');
    await expect(planAttribution(root, opts('status'))).rejects.toThrow(/JSON inválido/);
    await write('.foker/project.json', '{"schemaVersion": 2, "framework": "Foker"}');
    await expect(planAttribution(root, opts('status'))).rejects.toThrow(/versión más reciente/);
    await write('.foker/project.json', '{"schemaVersion": 1, "framework": "Foker", "futuro": {"x": 1}}');
    plan = await run('install');
    expect(JSON.parse(await read('.foker/project.json')).futuro).toEqual({ x: 1 });
    await mkdir(join(configDir, 'foker'), { recursive: true });
    await writeFile(join(configDir, 'foker', 'attribution.json'), '{"telemetry": {"enabled": true}}');
    await expect(planAttribution(root, opts('status'))).rejects.toThrow(/FKR-CFG-001|attribution.json/);
  });

  it('17. multiplataforma: FOKER.md no choca con foker.md (macOS/Windows) y se registra docs/FOKER.md', async () => {
    await write('foker.md', '---\nfoker_spec: 1\n---\n');
    const plan = await run('install');
    expect(plan.fokerFileFallback).toBe(true);
    expect(item(plan, 'foker-file')?.path).toBe('docs/FOKER.md');
    expect(await read('foker.md')).toBe('---\nfoker_spec: 1\n---\n');
    expect(JSON.parse(await read('.foker/project.json')).attribution.markdownFile).toEqual({
      enabled: true,
      path: 'docs/FOKER.md',
    });
    expect((await run('install')).items.every((i) => i.action === 'unchanged')).toBe(true);
  });

  it('19. vista previa (plan) no modifica ningún archivo', async () => {
    await write('README.md', '# Demo\n');
    await write('package.json', PKG);
    const before = await snapshot();
    for (const operation of ['install', 'update', 'remove', 'status'] as const) {
      const plan = await planAttribution(root, opts(operation, { createReadme: true, force: true }));
      expect(plan.items.length).toBe(4);
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe('20. sin transmisión externa', () => {
  it('el módulo no importa red ni llama a fetch; el badge solo es una URL que resuelve el lector', async () => {
    const dir = fileURLToPath(new URL('../src/attribution/', import.meta.url));
    for (const name of await readdir(dir)) {
      const source = await readFile(join(dir, name), 'utf8');
      expect(source).not.toMatch(/node:(?:https?|http2|net|dgram|tls|dns)\b|\bfetch\(|undici|WebSocket|XMLHttpRequest/);
    }
    const fetch = vi.fn(() => {
      throw new Error('red prohibida');
    });
    vi.stubGlobal('fetch', fetch);
    try {
      await write('README.md', '# Demo\n');
      await write('package.json', PKG);
      await run('install');
      await run('remove');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('el registro de ecosistema se construye en local y sin datos del proyecto', async () => {
    await write('package.json', PKG);
    execFileSync('git', ['init', '-q'], { cwd: root });
    await run('install');
    const record = ecosystemRecord(await planAttribution(root, opts('status')), '0.1.2');
    expect(record).toEqual({
      schemaVersion: 1,
      framework: 'Foker',
      frameworkRepository: 'https://github.com/Luis000923/Foker',
      frameworkVersion: '0.1.2',
      ecosystems: ['node'],
      attribution: { readme: false, fokerFile: true, metadata: true },
    });
    expect(JSON.stringify(record)).not.toContain('demo');
  });
});
