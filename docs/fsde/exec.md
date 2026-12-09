# Incremento 3 · `foker exec` (Output Optimizer) — diseño técnico

**Estado:** diseño, sin implementar. Problema de origen: [perfil.md](perfil.md) (los resultados de
comandos son la mayor partida de tokens variables) y FSDE-P1-04 en [problemas.md](problemas.md).

## Objetivo

Que un agente ejecute builds, tests y linters y reciba un resumen acotado y fiel, con la salida
completa guardada en local y recuperable por referencia (`LOG-0042`). Sin LLM, sin red, sin ocultar
un fallo y sin cambiar el exit code.

## Qué existe y se reutiliza

| Pieza | Dónde | Qué aporta | Qué le falta |
|---|---|---|---|
| `shrinkPayload(text, {format:'log'})` | `packages/engine/src/compressor/shrink.ts:167` | Quita ANSI y `\r`, conserva líneas de señal ±contexto, la cola y `… N líneas omitidas (M superadas)`; nunca devuelve más que el original | Deduplica solo líneas **consecutivas**; `SIGNAL` incluye `not `/`no ` (falsos positivos); no agrupa por código de error; sin presupuesto en tokens; cola fija |
| `runCheck` | `packages/policy/src/exec.ts:152` | argv sin shell, entorno filtrado por allowlist, `redact`, timeout y aborto que matan el grupo, `.cmd` seguro en Windows | Acumula hasta 1 MiB y devuelve las últimas 50 líneas: sin streaming ni log completo |
| Checks y confianza | `validation.checks` + `foker trust` ([config-trust-exec.md](../config-trust-exec.md)) | Lista de comandos autorizados por una persona, invalidada por hash si cambia | — |
| Parsers de hallazgos | `packages/engine/src/findings/index.ts` (`tsc`, `eslint`, `vitest`, `generic`) | Hallazgos estructurados (archivo, línea, código) | No hay parser de `cargo`/`rustc` |
| Estimador | `bytes-lf/3.2@1` | Tokens estimados, etiquetados como estimación | — |
| Locks y escritura atómica | `packages/engine/src/tasks/storage.ts` (`withLock`, `atomicJson`) | Asignación segura de ids | — |

No se crea un framework paralelo: `exec` es un comando del CLI sobre `runCheck` y `shrinkPayload`.

## Interfaz

```sh
foker exec <check>            # nombre de validation.checks, p. ej. test-ts
foker exec <check> --budget 600 --json
foker log LOG-0042            # cabecera + resumen guardado
foker log LOG-0042 --lines 120:180 | --grep 'TS2345' | --stream stderr
```

- **Solo comandos autorizados.** `exec` acepta un nombre de `validation.checks` y exige la misma
  confianza que `task verify` (`FKR-VAL-00x` si falta). No hay `foker exec -- <argv libre>` en esta
  versión: añadirlo exigiría una lista `exec.allow` en `foker.config.yaml` (ruta protegida, entra en el
  hash de confianza). Variables como `${affected_packages}` se expanden igual que en los checks.
- **Exit code.** El proceso de `foker exec` sale con el código del hijo; con señal, `128 + n`.
  Timeout: el código de `runCheck` más `FKR-VAL-00x` en `errors`. `--json` añade `exit_code`.
- **Streaming.** Por defecto el resumen se imprime al terminar y una línea de progreso por stderr
  cada 10 s (`… 42 s, 1 830 líneas`). Con `--tee`, la salida cruda pasa al terminal en vivo (uso
  humano) y además se guarda.

## Flujo

1. Resolver el check, comprobar confianza y política (igual que `verify`).
2. Lanzar con una variante de `runCheck` que acepte `onChunk(stream, bytes)`. Esa función pasa a
   ser la base, y `runCheck` la usa sin cambiar su contrato (cola de 50 líneas, tope de 1 MiB).
3. Escribir cada fragmento, ya redactado, en `.foker/logs/LOG-NNNN.log`. Cada línea lleva un prefijo
   de stream (`o│`/`e│`) para conservar el entrelazado observado. Redactar trozo a trozo puede partir
   un secreto entre dos fragmentos: el redactor mantiene un solapamiento igual a la longitud del
   secreto más largo.
4. Al terminar, generar el resumen con el presupuesto (ver «Resumen») y escribir
   `.foker/logs/LOG-NNNN.json`: argv, cwd, check, inicio y duración, exit code o señal, bytes y
   líneas por stream, hashes BLAKE3 del log, presupuesto, caracteres y tokens estimados antes y
   después, y versión del resumidor.
5. Imprimir el resumen. La cabecera siempre está:
   `exit=1 · 3 errores, 2 tests fallidos · LOG-0042 (18 211 líneas, 612 KB) · 540/600 tok est.`

Ids: contador monotónico bajo `withLock(.foker/logs/seq.lock)`, con cuatro dígitos o más. Retención:
los últimos 200 logs o 200 MB, lo que llegue antes. Los logs referenciados por una tarea abierta
se conservan. `.foker/` ya está fuera del mapa y del VCS.

## Resumen (ampliar `shrinkPayload`, modo `log`)

Prioridad descendente. Se corta al agotar el presupuesto y nunca se corta la cabecera:

1. **Cabecera** con el exit code y los recuentos.
2. **Fallos estructurados** de los parsers: `tsc` (código TS y archivo:línea), `vitest` (nombre del
   test, `expected/received` y primer marco), `eslint`, y un parser nuevo de `cargo`/`rustc`
   (`error[E0308]`, `--> archivo:línea`, `test … FAILED`, `panicked at`). Se agrupan por código y
   mensaje normalizado: `TS2345 ×14 (packages/a.ts:10, b.ts:22, … +11 en LOG-0042)`.
3. **Avisos críticos**: `deprecated` con fecha, `audit` alto o crítico, `unsafe`, `ELIFECYCLE`,
   OOM y `killed`. La lista es cerrada y versionada; no se usa un regex abierto.
4. **Líneas de señal no parseadas**, con ±1 de contexto, como ya hace `shrinkLog`.
5. **Cola** de 10 a 20 líneas, que suele llevar el resumen del runner.

Mejoras de `shrinkLog`, compatibles con su contrato:

- Deduplicación no consecutiva por línea normalizada (números, hashes, rutas temporales y tiempos
  sustituidos), con `(×N)`.
- `SIGNAL` sin `not `/`no ` sueltos; esa señal ya la dan las palabras de error y fallo.
- Recorte por presupuesto en tokens, además de por líneas.

**Garantías (tests de propiedad):**

- Si el exit code no es 0, el resumen contiene al menos un fallo o una línea de señal, o dice
  explícitamente que no se encontró ninguno y apunta a la cola del log.
- Ningún recuento se pierde: cada grupo recortado dice cuántos faltan y dónde (`LOG-0042`, rango
  de líneas).
- El resumen nunca es más largo que la salida original. Si la salida ya cabe en el presupuesto, se
  devuelve tal cual (redactada).

## Trazabilidad y métricas

- Cada ejecución deja `LOG-NNNN.json`. Si `exec` corre dentro de una tarea (`--task ID`), se añade
  una entrada al ledger con el id del log; `task submit` puede citarlo.
- Métricas **medidas** por ejecución: bytes y líneas crudas y resumidas, y duración. Las métricas
  **estimadas** son tokens con `bytes-lf/3.2@1`. El ahorro solo se informa como «tokens estimados
  omitidos en esta salida», nunca como ahorro por tarea sin el A/B del incremento 7.

## Validación antes de integrar

- Corpus determinista en `bench/exec-corpus/`: salidas reales de `pnpm typecheck`, `vitest`,
  `cargo test` y `clippy`, con y sin fallos. Se obtienen en el propio repo con commits rotos a
  propósito en un worktree temporal y se guardan ya redactadas.
- Métricas del corpus: **recall de señal** (cada error o test fallido anotado a mano aparece en el
  resumen o en un recuento con referencia; el objetivo es 100 %), ratio de compresión y tokens
  estimados. Se versionan los criterios antes de medir.
- Tests unitarios: exit code y señales, redacción entre fragmentos, ids concurrentes, retención y
  presupuesto mínimo (solo cabecera).
- Sin sesiones de modelos comerciales en este incremento. El efecto por tarea completada se mide en
  el incremento 7, con presupuesto aprobado.

## Fuera de alcance aquí

- Hooks y wrappers de Claude Code y Codex que redirijan `Bash` a `foker exec` (incremento 4). No se
  desactivan confirmaciones ni sandbox: el wrapper solo puede sugerir o envolver comandos ya
  permitidos.
- Herramienta MCP `foker_log` y presupuesto de respuestas MCP (incremento 5). Aunque el contrato de
  `output_tail` del MCP (`packages/mcp/src/index.ts:139`) no cambia, mejora automáticamente con el
  resumidor.

## Riesgos

- **Un parser que descarta un formato desconocido.** Mitigación: lo no parseado cae al modo de
  señal más cola, y la garantía de exit code no nulo cubre el resto.
- **Disco.** Mitigación: retención por número y tamaño, más `foker log --prune`.
- **Secretos en logs persistidos.** Mitigación: redacción antes de escribir, logs dentro de
  `.foker/` (ruta protegida y fuera del VCS) y permisos `0600`.
- **Coste de implementación** estimado en M: variante de `runCheck` con streaming, almacén de logs,
  parser de cargo, mejoras de `shrinkLog`, comandos `exec` y `log`, corpus y tests.
