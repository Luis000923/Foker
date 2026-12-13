# Cambios

Formato: una sección por versión publicada en npm (`@foker/cli` y el resto de paquetes `@foker/*`).

## 0.1.5 (sin publicar)

Salta 0.1.4: reúne todo lo integrado en `main` desde 0.1.3.

### Plataformas

- Addon nativo publicado para las cinco plataformas soportadas: Linux x64 y arm64 (glibc), macOS x64 y
  arm64, y Windows x64. En 0.1.3 solo existía el de Linux x64, y en macOS y Windows la CLI no cargaba.
- Windows: `foker doctor` y `foker agent detect` encuentran los clientes instalados con npm (shims `.cmd`)
  y no ejecutan binarios del propio proyecto.
- Windows: los destinos de los enlaces simbólicos se registran con `/`, como hace Git. Antes, preparar
  cambios con `git add` y después ejecutar `task commit` fallaba con `partial_staging`.
- Windows: los reemplazos atómicos de archivos reintentan ante bloqueos transitorios (`EPERM`, `EBUSY`).

### CLI

- `foker` encuentra la raíz del proyecto desde cualquier subdirectorio, y la ayuda indica el siguiente paso.
- `foker init` añade `node_modules/` al `.gitignore` de los proyectos npm nuevos.
- `task begin --json` resume los archivos sin rastrear del baseline igual que el servidor MCP. La lista
  completa sigue en `task status ID`.
- Arranque más rápido gracias a la caché de compilación de V8.

### Integridad y autorización

- Las notas de attestation se publican con compare-and-swap: dos worktrees que commitean a la vez ya no
  pierden la nota del otro.
- `task commit` recuperado tras una interrupción solo completa la tarea si `commit verify` acepta el commit.
- FTIE-7.1: en modo `enforced`, la revocación de una identidad y el consumo de una aprobación firmada
  quedan linealizados. Una revocación confirmada antes impide la aprobación; una posterior no la deshace.
- Los registros de tarea corruptos se informan en lugar de abortar, y un `EPIPE` de `ssh-keygen` ya no
  tumba el proceso.

### Publicación

- `scripts/smoke-install.mjs --registry VERSIÓN` y el workflow «Smoke del registro» instalan la versión
  publicada desde npm en las cinco plataformas y recorren la CLI completa.
