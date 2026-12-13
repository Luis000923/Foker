import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Marcador de un proyecto Foker: lo crea `foker init` y lo leen todos los comandos. */
export const PROJECT_MARKER = 'foker.config.yaml';

/**
 * Raíz del proyecto Foker que contiene `start`: el directorio más cercano, subiendo desde `start`, que tiene
 * `foker.config.yaml`. Gana el más cercano, así cada worktree y cada subproyecto anidado conserva su propio
 * estado. Sin marcador en ningún ancestro devuelve `start` sin cambios (comportamiento previo).
 */
export function findProjectRoot(start: string): string {
  const origin = resolve(start);
  let dir = origin;
  for (;;) {
    const marker = join(dir, PROJECT_MARKER);
    if (existsSync(marker) && statSync(marker).isFile()) return dir;
    const parent = dirname(dir);
    if (parent === dir) return origin;
    dir = parent;
  }
}
