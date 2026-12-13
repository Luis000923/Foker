# FST · Auditoría y estabilización del CLI (hacia 1.0.0)

Checkpoint de trabajo. Permite a otro agente continuar sin repetir la investigación.

| Campo | Valor |
|---|---|
| Rama / worktree | `Luis/foker-cli-audit-fac1ac` · `.claude/worktrees/foker-cli-audit-fac1ac` |
| Base | `fd1f7d7` (main, PR #7) |
| Estado | FST-001…004, 006, 007 y 008 hechos y verificados; FST-005, 009 y 010 parciales; nada integrado ni publicado |
| Identificadores | `FST-NNN` (incrementos) y `B-NN` (bugs). No colisionan con FSDE, FTIE ni FPC |
| Trabajo ajeno sin tocar | FTIE-6.1/7.x y FPC-002 (`foker-cross-platform-audit-0cedc0`, `foker-resume-development-539131`): editan `engine/src/tasks/index.ts` (otros hunks) e `integrity/` |

## Próxima acción

1. Revisión humana de los 5 commits y PR desde esta rama.
2. Mirar el CI de la PR: los tests nuevos de proceso real (`packages/cli/test/cli-process.test.ts`) corren
   en ubuntu x64/arm, macOS 15 y Windows 2025. Es la primera evidencia fuera de Linux.
3. Pendientes en la tabla de riesgos.

## Arquitectura observada (FST-001)

- Monorepo pnpm 11 (`packageManager`), Node ≥ 22.14, ESM puro, TypeScript 7 (`tsc`), Rust 1.98 para el addon
  `foker-napi` (napi-rs). 9 paquetes `@foker/*`: `schemas` → `core` (+ addon por plataforma) → `policy`,
  `integrations` → `engine` → `mcp`, `autofoker`, `devcmd` → `cli`. Regla de dependencias: `pnpm check:deps`.
- CLI: `packages/cli/src/bin.ts` (stdin, Ctrl+C) → `main.ts` (`parseArgs`, sobre `foker.cli/v1`, exit codes del
  catálogo `packages/schemas/data/error-codes.json`) → `registry.ts` (49 comandos en 24 módulos).
- Estado por proyecto en `.foker/` (mapa, tareas con journal y locks, logs, trust fuera del repo).
- Distribución: `scripts/pack-local.mjs` (tarballs + overrides); publicación manual (ningún workflow publica).
- CI: `.github/workflows/ci.yml`, lint + test en 4 sistemas; `release*.yml` compila addons.

## Línea base (FST-001)

Arch Linux 7.3.6, 16 CPU, Node 22.23.2, pnpm 11.25.0, npm 10.9.8.

| Prueba | Resultado |
|---|---|
| `pnpm build` / `pnpm build:native` | correcto / correcto (50 s en frío) |
| `pnpm test:ts` | 51 archivos, 424 tests, en verde |
| `cargo test --workspace` | en verde (33 tests en 10 binarios de test) |
| Humo de 45 invocaciones del CLI (todos los comandos) | sin cuelgues; JSON válido en todos los `--json` |

## Bugs y hallazgos

| ID | Sev. | Problema (causa raíz) | Solución | Estado | Prueba |
|---|---|---|---|---|---|
| B-01 | P1 | Sin detección de raíz: `foker map` o `task` en un subdirectorio usaban ese directorio: otro `.foker/`, mapa parcial y tareas invisibles. En `/tmp` indexaba todo `/tmp` (`main.ts`, `cwd = process.cwd()`) | `root.ts::findProjectRoot`: sube hasta `foker.config.yaml`. `--cwd` explícito se respeta. `init`, `spec`, `autofoker` y `mcp` no suben | Corregido | `cli-process.test.ts` (falla sin el arreglo) y `smoke-install.mjs` |
| B-02 | P2 | Hook `policy check --hook claude-code` tomaba como raíz el `cwd` del anfitrión. Con la sesión en un subdirectorio denegaba cualquier archivo fuera de él («fuera del proyecto») | Aplica `findProjectRoot` al `cwd` del hook | Corregido | `cli-process.test.ts` (falla sin el arreglo) |
| B-03 | P2 | Un registro `.foker/tasks/<id>.json` truncado lanzaba `SyntaxError` crudo (FKR-INT-001, exit 10, sin archivo). Tumbaba `task list`/`status` y también `recover`, que re-lanza lo que no es `FokerError` | `TaskStore.read` lo clasifica como `FKR-TSK-006` (nuevo, exit 6) con la ruta. `recover` lo informa en `human_required` y no toca el archivo | Corregido | `engine/test/task-corruption.test.ts` (falla sin el arreglo) |
| B-04 | P3 | EACCES/EPERM/EROFS/ENOSPC salían como «Error interno» sin pista | Hint accionable en `main.ts` (código sin cambios) | Corregido | `cli-process.test.ts` (POSIX, no root) |
| B-05 | P2 | `sshsig.run` escribía en stdin de `ssh-keygen` sin manejador. Si el hijo salía sin leer, el EPIPE era una excepción no capturada que mataba el proceso. Aparecía como error intermitente en `authz.test.ts` | Manejador de `error` en stdin: EPIPE se ignora porque manda el código de salida; los demás errores van a stderr | Corregido | `engine/test/sshsig-epipe.test.ts` (3/3 fallos sin arreglo) |
| U-01 | P3 | `foker` sin argumentos volcaba 357 líneas (21,9 KB) | Pantalla agrupada de 45 líneas con «Empieza aquí» | Corregido | `cli-process.test.ts` |
| U-02 | P3 | `foker task` (grupo sin subcomando) era un error de uso | Ayuda del grupo, exit 0 (como `gh pr`) | Corregido | `cli-process.test.ts` |
| U-03 | P3 | Los `hint` de errores y avisos no se imprimían en modo humano. Sin sugerencias para comandos mal escritos | `ayuda: …` en stderr; «¿Quisiste decir…?» (distancia de edición); `hint` en el JSON (ya admitido por `common.schema.json`) | Corregido | `cli-process.test.ts` |
| U-04 | P3 | `task *` en modo humano imprimía el JSON indentado (12 k tokens con 5 tareas) | Tabla y «siguiente:» por estado; `--json` intacto | Corregido | `cli-process.test.ts` |
| U-05 | P3 | `init` listaba unos 150 archivos | Resumen por directorio y pasos numerados; lista completa con `--verbose` o `--json` | Corregido | manual + smoke |
| U-06 | P3 | `ctx.color` se calculaba pero nunca se usaba | Color discreto solo en stderr con TTY; respeta `NO_COLOR`, `--no-color`, `--ci` y `TERM=dumb` | Corregido | `cli-process.test.ts` + PTY manual |
| U-07 | P3 | Descripciones «Tareas: begin», «Skills: list» | Descripciones reales (docs/cli.md regenerada) | Corregido | `docs.test.ts` |
| H-01 | - | Hipótesis: `policy check --command "rm -rf /"` permitido | Por diseño: la política protege rutas de Foker y una lista de git (T14), no es un sandbox de shell | Descartado | - |
| H-02 | - | Hipótesis: nombres de cliente incoherentes en `agent preview` | Falso: exige `--expose-check`; `claude`/`claude-code` se aceptan | Descartado | - |

Verificado sin fallos: 10 `task begin` concurrentes respetan `max_active=5`; 6 `map` concurrentes dan el
mismo resultado; SIGINT en `map --full` sale con 130 y el siguiente `map` se recupera; Ctrl+C en la entrevista
de `spec` sale con 130 sin escribir; una configuración corrupta da FKR-CFG-001 (exit 3); `init` repetido pide
`--force` (exit 2).

## Métricas antes/después

Mismo equipo, mismo proyecto (30 archivos, 5 tareas). `hyperfine -N -w 5 -r 50`, intercalado. «Antes» es
`fd1f7d7` compilado en `~/.cache/foker-wt/fst-baseline-fd1f7d7`. Tokens con `estimateTokens` de `@foker/core`,
el estimador del presupuesto del Context Pack (aproximado, no el tokenizador del anfitrión).

| Métrica | Antes | Después | Variación | Evidencia |
|---|---|---|---|---|
| Arranque `--version` (mediana / p95) | 125,6 / 176,6 ms | 92,7 / 100,0 ms | −26 % | hyperfine, `module.enableCompileCache` |
| `map` incremental (mediana) | 208,0 ms | 184,6 ms | −11 % | hyperfine |
| `context … --anchor` (mediana) | 214,7 ms | 191,1 ms | −11 % | hyperfine |
| `task list --json` (mediana) | 186,9 ms | 178,4 ms | −5 % (ruido) | hyperfine |
| RSS máx. `map` | 101,2 MiB | 104,4 MiB | +3 % | hyperfine `memory_peak_resident` |
| Tokens `foker` sin argumentos | 6.839 | 569 | −92 % | `tokens.sh` |
| Tokens salida de `init` | 1.805 | 175 | −91 % | `tokens.sh` |
| Tokens `task list` (humano, 5 tareas) | 12.023 | 120 | −99 % | `tokens.sh` |
| Tokens `task status` (humano) | 2.294 | 54 | −98 % | `tokens.sh` |
| Tokens error con errata (`foker tsak`) | 12 | 35 | +192 % (añade la sugerencia) | `tokens.sh` |
| Salidas `--json` | n/d | idénticas | 0 | contrato `foker.cli/v1` sin cambios |
| Tarball `@foker/cli` | 114.283 B | 121.645 B | +6 % | `pack-local` (incluye `.map`) |
| Lote completo (10 tarballs) | 3.509.118 B | 3.517.064 B | +0,2 % | `pack-local` |
| Instalación limpia (npm) | n/d | 20 paquetes, 35 MB, 5 s | n/d | `smoke-install.mjs` |
| Tests TS | 424 | 436 | +12 | `pnpm test:ts` |

Descartado por falta de beneficio demostrable: cargar comandos de forma perezosa. `@foker/engine` cuesta
unos 69 ms de importación y lo necesitan todos los comandos útiles. Solo ganarían `--version` y `--help`, con
un refactor de 24 módulos.

## Matriz de compatibilidad

| Entorno | Estado | Evidencia |
|---|---|---|
| Arch Linux x64, Node 22.23 | Verificado | suite completa, humo, smoke-install, PTY |
| Ubuntu 24.04 x64 / arm64 | Pendiente de verificación (CI configurada) | `ci.yml` test + smoke-install (x64) |
| macOS 15 | Pendiente de verificación (CI configurada) | `ci.yml` test |
| Windows 11 / Server 2025 | Pendiente de verificación (CI configurada) | `ci.yml` test; smoke-install no se ejecuta allí |
| Windows 10, Debian, WSL2 | Pendiente de verificación | sin runner ni equipo |
| bash 5.3 / zsh 5.9 | Verificado | humo (bash) y sesión (zsh) |
| fish, PowerShell, CMD | Pendiente de verificación | no instalados |
| Sin TTY / pseudo-TTY | Verificado | stdin `/dev/null`; `script` para trust, color y Ctrl+C |
| Node 22.14 (mínimo declarado) | Pendiente de verificación (CI usa 22.14.0) | local 22.23 |
| npm 10.9 | Verificado | smoke-install |
| pnpm 11.25 | Verificado (desarrollo) | instalación como dependencia no probada |
| Bun 1.4.2 | Parcialmente verificado | `--version` y `map --json` con el paquete instalado |
| Yarn | Pendiente de verificación | no instalado |
| Rutas con espacios, `ñ` | Verificado | proyectos `proj con espacio`, `ext proj ñ` |
| Claude Code (hooks, `.mcp.json`) | Parcialmente verificado | hook `policy check`, `agent status`, MCP `initialize` + `tools/list` |
| Codex / OpenCode | Parcialmente verificado | `init`/`sync` generan su configuración; sin sesión real |
| Gemini CLI | Fuera del soporte oficial | no aparece en `--targets` ni en `agent` |

## Riesgos pendientes

1. Sin evidencia fuera de Linux en esta rama hasta que corra el CI de la PR (macOS, Windows y arm64).
2. `task list --json` con 5 tareas son unos 9.700 tokens: el registro completo por tarea. Para agentes
   conviene un modo resumido (`--fields` o similar). Es un cambio de contrato: lo decide el PM.
3. Una sola tarea corrupta hace fallar `task list` entero (ahora con FKR-TSK-006 y ruta). Listar las sanas con
   un aviso sería más tolerante y cambia la semántica de `list`: lo decide el PM.
4. Las rutas relativas que da el usuario (`--answers`, `--export`) se resuelven desde la raíz detectada, no
   desde el subdirectorio. Antes, desde un subdirectorio, nada funcionaba. Está documentado en `--cwd`.
5. `smoke-install` solo en ubuntu x64: en Windows, `execFileSync(..., { shell: true })` con rutas con
   espacios necesita citado propio.
6. El tarball publica los source maps (`.map`), que duplican el tamaño del JS. Lo decide quien publica.

## Evaluación para 1.0.0

**Veredicto: CONDITIONAL.**

- Se cumple, con evidencia: compila desde un checkout limpio. El paquete real se instala con npm fuera del
  monorepo y ejecuta los flujos principales: `init`, `map`, `doctor`, `task` desde un subdirectorio, `context`
  y MCP. Errores accionables con hint y códigos estables. Sin bloqueos en modo no interactivo. Los 5 bugs
  corregidos tienen prueba de regresión que falla sin el arreglo. Las optimizaciones están medidas. El JSON
  no cambia. Suite: 436/436.
- Lo condiciona: la compatibilidad declarada (macOS, Windows, arm64) no tiene ejecución observada en esta
  rama, y quedan las dos decisiones de producto de los riesgos 2 y 3.

## Reproducir

```sh
pnpm install --frozen-lockfile && pnpm build:native && pnpm build
pnpm test:ts                          # 436 tests
node scripts/smoke-install.mjs        # paquete real instalado fuera del monorepo
```

Las herramientas de medición de esta sesión (humo de 45 comandos, `hyperfine`, `tokens.sh`) estaban en el
scratchpad de la sesión. Los comandos y parámetros están en la tabla de métricas.
