# Benchmark FTIE-2 · Validation Transaction y Snapshot Validation Environment

Reproducir (sin modelos, sin red; usa el store local de pnpm en modo `--offline`):

```bash
pnpm build && node scripts/bench-ftie2.ts --runs 3 --json docs/benchmarks/ftie-2.json
```

Entorno: Linux 7.3.6, 16 CPU, Node v22.23.2, pnpm 11.25.0, Git 2.56.1. `os.tmpdir()` es tmpfs (RAM).
`~/.cache` es ext4 sobre SSD. Medido el 2026-12-09 con el código del worktree de FTIE-2, sin commit. El
contenido validado es un clon desechable de `d585300`, fuera del repositorio. Datos crudos en
[ftie-2.json](ftie-2.json).

## Método

- Perfil `bench`: `typecheck` (`tsc`), `lint` (`biome check .`) y `secrets` (builtin).
  - `prepare` del snapshot: `install` (`pnpm install --offline --frozen-lockfile`) y `build`
    (`pnpm -s build`).
- Cada ejecución hace `task begin`, cambia un archivo, ejecuta `task submit` y después `task verify`.
  - `verify` vuelve a ejecutar la transacción completa: en snapshot, sobre el árbol sellado.
- Modos:
  - **A · in_place**: checks en el working tree del clon. Las dependencias y `dist/` se preparan fuera
    de la transacción. Columna «Prep. externa»: el coste existe, pero la evidencia no lo identifica.
  - **B · snapshot en disco**: snapshot en ext4 e `install` con `--package-import-method=copy`.
  - **C · snapshot en RAM**: igual que B, con el snapshot en tmpfs (`os.tmpdir()`, el valor por defecto).
    No añade cachés.
  - **D · no adoptada**: igual que B, pero importando con hardlinks al store de pnpm. Solo se mide para
    cuantificar. Un check podría escribir en archivos compartidos con el store y alterar validaciones
    posteriores.
- Frío y caliente:
  - **Frío**: primera ejecución en el clon recién creado. La caché de páginas del SO no se vacía, porque
    hacerlo requiere root.
  - **Caliente**: las siguientes ejecuciones.
  - En los modos snapshot, cada ejecución materializa e instala desde cero: no hay estado que reutilizar
    entre ejecuciones.
- CPU y RSS máxima: `getrusage(RUSAGE_CHILDREN)` de un envoltorio Python alrededor de cada ejecución
  (submit más verify, con todos los procesos hijos).
- Temporal: `du -sb` del snapshot después de los checks, con `node_modules` y `dist/`.
- Tokens: estimados como caracteres de la salida JSON de `submit` y de `verify` / 4.

## Resultados

Tiempos en ms; captura, materialización, prepare, gates y verificación salen de la telemetría sellada.

| Modo | Fase | Estado | Prep. externa | Captura pre | Materializar | Prepare | Gates | Verif. snapshot | Captura post | Total submit | Verify | CPU s | RSS máx MiB | Temp MiB | Tokens submit/verify | matches |
|---|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|---|
| A | frío | COMPLETED | 1942 | 195 | 0 | 0 | 1243 | 0 | 180 | 1815 | 1830 | 9.79 | 309 | 0 | 203/508 | true |
| A | caliente | COMPLETED | 0 | 184 | 0 | 0 | 1220 | 0 | 171 | 1761 | 1742 | 9.7 | 307 | 0 | 203/508 | true |
| A | caliente | COMPLETED | 0 | 203 | 0 | 0 | 1227 | 0 | 190 | 1812 | 1855 | 9.96 | 305 | 0 | 203/508 | true |
| B | frío | COMPLETED | 0 | 183 | 130 | 2420 | 1209 | 35 | 168 | 4616 | 4102 | 23.86 | 534 | 333 | 203/544 | true |
| B | caliente | COMPLETED | 0 | 179 | 139 | 2057 | 1218 | 31 | 210 | 4279 | 4026 | 23.56 | 534 | 333 | 203/536 | true |
| B | caliente | COMPLETED | 0 | 187 | 144 | 2077 | 1226 | 31 | 175 | 4304 | 4056 | 23.76 | 534 | 333 | 203/544 | true |
| C | frío | COMPLETED | 0 | 189 | 134 | 1843 | 1250 | 27 | 176 | 4059 | 4058 | 23.63 | 505 | 333 | 203/525 | true |
| C | caliente | COMPLETED | 0 | 187 | 130 | 1934 | 1179 | 29 | 189 | 4042 | 4068 | 23.46 | 505 | 333 | 203/536 | true |
| C | caliente | COMPLETED | 0 | 182 | 159 | 1939 | 1228 | 29 | 184 | 4179 | 3933 | 23.71 | 506 | 333 | 203/535 | true |
| D | frío | COMPLETED | 0 | 188 | 137 | 1851 | 1259 | 30 | 176 | 4080 | 3903 | 23.14 | 534 | 327 | 203/535 | true |
| D | caliente | COMPLETED | 0 | 189 | 143 | 1856 | 1269 | 24 | 179 | 4128 | 4045 | 23.63 | 533 | 327 | 203/536 | true |
| D | caliente | COMPLETED | 0 | 185 | 139 | 1866 | 1196 | 34 | 177 | 4026 | 4004 | 23.13 | 531 | 327 | 203/536 | true |

## Lectura

- Captura previa y posterior: ~185 ms cada una, igual en los tres modos. Es el coste de FTIE-1 sobre
  este árbol (519 archivos, 3,4 MiB).
- Snapshot:
  - Materializar cuesta ~135 ms y verificar el snapshot después de los checks, ~30 ms.
  - El coste dominante es `prepare`: 1,8–2,4 s para instalar 366 MiB de dependencias desde el store y
    compilar.
- Submit en caliente:
  - A: 1,8 s. C: 4,0–4,2 s, unas 2,3× más.
  - Es más de 2× el submit en sitio. Según ftie.md §5.3, el modo snapshot queda opcional y la evidencia
    declara el modo (`mode`).
  - La proporción depende del perfil: el sobrecoste es fijo (~2,3 s sin compilación nativa) y se diluye
    con checks largos (`test-ts`, `test-rust`).
- CPU 9,8 s frente a 23,5 s. RSS máxima: 307 frente a 505–534 MiB. Temporal: 333 MiB por snapshot,
  borrados al terminar.
- C frente a B: tmpfs ahorra ~0,3 s de `prepare`. Es la única optimización medida que no cambia las
  garantías. En máquinas con poca RAM, B es la alternativa.
- D no mejora a C y comparte archivos con el store. Se descarta.
- Tokens de salida:
  - `submit`: 203 en todos los modos, porque el contrato no cambia.
  - `verify`: 508 en sitio y 525–544 en snapshot, por la referencia a la re-ejecución y a las
    diferencias de telemetría.
- Hallazgo: en sitio, `typecheck` depende de artefactos ignorados.
  - En un clon limpio de HEAD, `pnpm typecheck` falla con 14 errores hasta ejecutar `pnpm build`:
    `scripts/fsde-probe.mjs` importa `packages/cli/dist/main.js`.
  - El modo A valida contra `dist/` del working tree, que puede estar desactualizado.
  - El modo snapshot lo genera en `prepare` desde el árbol candidato.
  - Registrado como FSDE-P2-08.
