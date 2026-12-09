// FSDE-P2-08: carga de artefactos compilados desde scripts, sin depender de `dist/` para el typecheck.
//
// Contrato:
// - Los tipos de los scripts salen de `packages/*/src` (el candidato), nunca de `dist/*.d.ts`.
// - En ejecución, los scripts usan `dist/` (Node no ejecuta el TS de los paquetes). Antes de cargarlo se
//   exige que exista y que ningún archivo de `src/` de ningún paquete compilado sea posterior a su
//   `dist/`. Si no, falla con un error explícito: no se ejecuta código desactualizado en silencio.
// - Limitación: la frescura se decide por mtime. Detecta ediciones y checkouts posteriores a la
//   compilación, pero no un `dist/` copiado con fechas falsificadas. Las validaciones de Foker en modo
//   `snapshot` reconstruyen `dist/` en `prepare` y no dependen de esta comprobación.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');

/** @param {string} dir @returns {{ path: string, mtime: number }} */
function newest(dir) {
  let best = { path: dir, mtime: 0 };
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const candidate = entry.isDirectory() ? newest(path) : { path, mtime: statSync(path).mtimeMs };
    if (candidate.mtime > best.mtime) best = candidate;
  }
  return best;
}

/** Paquetes con `src/` y `dist/index.js`: su `dist/` no puede ser anterior a su `src/`. */
function assertFresh() {
  const packages = join(repo, 'packages');
  for (const name of readdirSync(packages)) {
    const src = join(packages, name, 'src');
    const built = join(packages, name, 'dist', 'index.js');
    if (!existsSync(src) || !existsSync(built)) continue;
    const latest = newest(src);
    if (latest.mtime > statSync(built).mtimeMs)
      throw new Error(
        `dist/ desactualizado: ${relative(repo, latest.path)} es posterior a ${relative(repo, built)}. Ejecuta \`pnpm build\`.`,
      );
  }
}

/**
 * Ruta de un artefacto compilado, comprobado (existe y no está desactualizado).
 * @param {string} pkg nombre del directorio en `packages/`
 * @param {string} [entry] ruta dentro de `dist/`
 * @returns {string}
 */
export function builtPath(pkg, entry = 'index.js') {
  const file = join(repo, 'packages', pkg, 'dist', entry);
  if (!existsSync(file)) throw new Error(`Falta ${relative(repo, file)}: ejecuta \`pnpm build\` antes de este script.`);
  assertFresh();
  return file;
}

/**
 * Importa un módulo compilado comprobado. El tipo lo fija quien llama con `typeof import()` del
 * código fuente del candidato.
 * @template T
 * @param {string} pkg
 * @param {string} [entry]
 * @returns {Promise<T>}
 */
export async function loadBuilt(pkg, entry = 'index.js') {
  return /** @type {T} */ (await import(pathToFileURL(builtPath(pkg, entry)).href));
}
