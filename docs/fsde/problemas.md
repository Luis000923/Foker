# FSDE · Registro priorizado de problemas (Fase 1)

P0 contaminación o pérdida de contexto crítico · P1 consumo excesivo o recuperación incorrecta ·
P2 redundancia, latencia o sobrecarga · P3 experimental. Coste: S (< 1 día), M (1–3 días), L (> 3 días).
Las evidencias enlazan a los documentos de la auditoría; no se repiten aquí.

| ID | Problema | Evidencia | Causa raíz | Impacto | Componente | Solución propuesta | Coste | Validación |
|---|---|---|---|---|---|---|---|---|
| FSDE-P0-01 ✔ `35b653e` | El mapa indexa otros checkouts anidados | 175 archivos ajenos, 4/7 del pack ([aislamiento](aislamiento.md)) | `filter_entry` poda solo dirs llamados `.git`, no dirs que contienen `.git` | Contexto de otra rama presentado como del proyecto | `foker-map/discover.rs` | Podar descendientes con entrada `.git` (regla de Git); `.gitignore` queda como defensa adicional | S | `scripts/fsde-isolation.mjs`: `initial` = `[alias.ts, base.ts]` sin `.gitignore`; test Rust nuevo |
| FSDE-P1-01 | El mapa no indexa Rust | Recall 0,00 en 17 tareas con oro Rust ([selfdev](../benchmarks/selfdev.md)) | Solo gramáticas TS/JS (`discover.rs#L32`, `parse.rs#L305`) | Foker no sirve para su propio núcleo | `foker-map` | Gramática `tree-sitter-rust`: símbolos, `use`/`mod` como aristas | L | `pnpm bench:selfdev`: recall Rust ≥ recall TS; `cargo test -p foker-map` |
| FSDE-P1-02 | Las pruebas relacionadas no entran al pack | 43 de 104 fallos de recall TS son tests | El ranking no tiene arista test → sujeto | El agente busca tests a mano | `foker-context` | Arista heurística por import desde `*.test.ts`/`tests/*.rs` y nombre | M | recall en oro de tests ([selfdev](../benchmarks/selfdev.md)) |
| FSDE-P1-03 ✔ incr. 2 | `foker context` falla si existe un archivo `foker` en la raíz | `FKR-POL-001 … Not a directory (os error 20)`; rompió la rama B del benchmark Codex | `optionalFile`/normalización tratan solo `ENOENT` como ausencia ([context.ts#L13](../../packages/engine/src/context.ts#L13)) | Contexto inutilizable con un shim o binario `foker` | `engine/context.ts`, ruta nativa | Tratar `ENOTDIR` como ausente | S | Test con archivo `foker` en un temporal |
| FSDE-P1-04 ◐ incr. 3 | Las salidas de comandos dominan la entrada variable | Bash 1,8 MB (~568 k tokens est.) vs `Read` 131 KB; se releen en cada turno ([perfil](perfil.md)) | Ninguna salida de Bash pasa por el compresor existente | Historial crece y se relee en caché | `engine/compressor/shrink.ts` | Exponer `shrinkPayload` como `foker shrink` (stdin, original guardado en `.foker/`) y usarlo en el protocolo de tests | M | Benchmark A/B: bytes de comandos y total por tarea completada |
| FSDE-P1-05 ✔ incr. 2 | `task submit` no funciona en el repo de Foker | `FKR-VAL-001` sin perfil `default` ([aislamiento](aislamiento.md)) | El repo no tiene `foker.config.yaml` | Sin gates ni ledger cerrado al autodesarrollarse | dogfooding | `foker init` del propio repo con perfiles que llamen a `pnpm vitest`/`cargo test` acotados | S | `task submit` → `COMPLETED` en una tarea real |
| FSDE-P1-06 | La recuperación de sesión depende de documentos narrativos | Checkpoint en `docs/fsde/bootstrap.md`; esta sesión leyó 36 KB para reanudar | No hay `checkpoint`/`resume` de producto | Reanudar cuesta ~11 k tokens est. en vez de ~1,4 k | engine/tasks | Resumen compacto por `task_id` derivado del ledger (`foker task status --brief`) | M | Caso `reanudar` del benchmark y bytes leídos al reanudar |
| FSDE-P2-01 | ADR duplicados | 24 de 25 idénticos, 43 492 B | `spec/` es la especificación reconstruida el 2026-10-03 desde la bóveda (`spec/RECONSTRUCCION.md`); `spec/adr/` es su instantánea (ADR-001..025) y `docs/adr/` la serie viva (`docs/adr/README.md`: «Copia de `spec/adr/`»). Solo ADR-024 divergió, por un seguimiento añadido en `docs/adr/` | Búsquedas devuelven doble | docs | **Conservar** `spec/adr/` como instantánea histórica; no moverla. Indicar a los agentes que la fuente vigente es `docs/adr/` (hecho en `AGENTS.md`) y, si la persona lo aprueba, una nota de «congelado» en `spec/RECONSTRUCCION.md` | S | `rg` en `docs/adr/` como única fuente; inventario sin cambios |
| FSDE-P2-02 | Catálogo MCP de Foker grande | 28 726 B (8 977 tokens est.) por conexión | 10 herramientas con esquemas | Coste fijo si el cliente lo inyecta | `mcp`, `schemas` | Medir uso real por herramienta antes de recortar; ADR-040 ya lo comprimió desde 25 k | S | `bench:tokens` `tools_list` |
| FSDE-P2-03 | Coste fijo del anfitrión | 1.ª petición 64–129 k tokens en escritorio vs ~20–28 k headless | Conectores y listas de herramientas del cliente | Fuera de Foker | anfitrión | Documentar perfil de sesión mínima por proyecto; no es código de Foker | S | `fsde-transcripts.py`: `first_request_context` |
| FSDE-P2-04 | Búsqueda de OpenAI Docs costosa e irrelevante | 35 618 tokens est. sin señales, 3 sesiones ([mcp](mcp.md)) | Resultado de búsqueda sin recorte | Contexto desperdiciado | cliente | Preferir Context7 o `fetch_openai_doc` con URL | S | Sonda `fsde-mcp.ts` |
| FSDE-P2-05 | Dos esfuerzos FSDE paralelos sin integrar | Checkout principal con `docs/fsde/` sin commit; este worktree con ADR-047 | Sesiones distintas sin checkpoint común | Trabajo duplicado | proceso | Integrar ambos en una rama; un único índice `docs/fsde/README.md` | S | `git status` limpio en `main` tras merge |
| FSDE-P3-01 | Compresión con modelo (LLMLingua, etc.) | No evaluada | — | Desconocido | — | Solo si P1-04 y P1-01 no bastan (ley 10) | L | A/B con recall y tareas completadas |

Fuera de alcance de Foker y sin medir: razonamiento interno de Claude Code, coste facturado de
suscripciones y contenido efectivo tras compactación.

## Resueltos en la Fase 2

- **P0-01** (`35b653e`): el descubridor poda todo descendiente con entrada `.git` (directorio, archivo
  o enlace) y emite `FKR-MAP-103`. Tests en `crates/foker-map/tests/nested_checkouts.rs`; la sonda
  `scripts/fsde-isolation.mjs` da `[alias.ts, base.ts]` sin `.gitignore`. `bench:selfdev` sin cambios
  (los árboles del benchmark salen de `git archive` y no contienen checkouts anidados).
- **P1-03** (incremento 2): causa raíz en `normalize_path` (Rust), que solo trataba `NotFound` como
  ausencia; `NotADirectory` es el mismo caso (nada puede existir bajo un archivo regular) y se trata
  igual después de la comprobación de enlaces del prefijo, que sigue rechazando un enlace fuera de la
  raíz. También en `optionalFile` (contexto) y `directories` (skills). Tests en `path.rs` y
  `packages/engine/test/context-inputs.test.ts`.
- **P1-05** (incremento 2, parcial): dos causas. (1) El repo no tenía `foker.config.yaml`: se añade
  con perfiles `quick`, `default` y `security` que llaman a `pnpm typecheck|lint`, `vitest run` y
  `cargo test`. (2) `task begin` aceptaba cualquier perfil y el error salía en `submit`, con la tarea
  ya creada: ahora `assertProfileExists` falla en `begin` (CLI y MCP), sin crear tarea, y lista los
  perfiles definidos. No hay perfil implícito. Validado el 2026-12-08: la persona ejecutó `foker trust` y la
  tarea `tsk_01M9CCE2SFBTQFWQYRKEHKXAMR` (perfil `quick`, alcance `docs/fsde/**`) llegó a `COMPLETED` con `task submit`.
- **P1-04** (incremento 3, parcial): `foker exec` resume los checks autorizados con 0 de 497
  diagnósticos perdidos y −91 % de tokens estimados en el corpus ([exec](exec.md)). Queda abierto
  hasta que los clientes lo usen (incremento 4) y se mida por tarea (incremento 7).

## Pendientes registrados en la Fase 2

- Seguimiento 2.6 de P1-07: [auditoría y causas](retrieval.md) · [v3](../benchmarks/retrieval-v3.md). Causas medidas en las 103 omisiones de v1: Rust sin indexar 38, sin término común con la consulta 35, tests sin relación código → test 24 (21 con su archivo ya en el pack), presupuesto 3. Con tests asociados en L0, v1 pasa de 0,325 a 0,355 (TS/JS 0,411 → 0,463); L1+ sin cambio. Frontera sin Rust ni historial: 0,748 TS/JS. Sigue abierto: indexar Rust y reducir el sesgo de concentradores.
- Seguimiento 6.1A de P1-07: [indexación Rust](rust-index.md) · [resultados](../benchmarks/retrieval-v61.md). v1: global 0,355 → 0,482, TS/JS 0,463 → 0,473, Rust 0 → 0,446, L1+ 0,301 → 0,428, tokens +10,4 %. Regresión TS/JS a 1k/4k/16k y en `eval` a 8k (0,518 → 0,500) por competencia entre lenguajes: pendiente en 6.1C. Frontera global 0,786. P1-07 sigue abierto. P3-03 sin cambios.
- **FSDE-P1-07 · Recall bajo del pack** (abierto, sin tocar en el incremento 3): `bench:selfdev` da
  recall global 0,32 y TS 0,41 (Rust 0,00, sin indexar). Falta separar cuatro causas posibles:
  limitaciones del benchmark (asunto del commit como consulta, oro = todos los archivos tocados),
  ranking, indexación incompleta (Rust y docs) o presupuesto de recuperación insuficiente. Primer
  paso: medir el recall con presupuestos de 2k, 4k y 8k y por tipo de archivo del oro antes de
  cambiar el algoritmo.
  - Caso de regresión de recuperación (FTIE-6, 2026-12-11): `foker context --task
    tsk_01M9M4BHEBTVBFGJDP4JT100SF --budget 1500` excluyó `packages/engine/src/integrity/verify-commit.ts`,
    donde estaba FSDE-P1-10, e incluyó `packages/core/src/errors.ts`. Añadirlo al benchmark sin tocar
    ahora el mapa ni el ranking.
- **FSDE-P0-02 · Integridad incompleta de la evidencia de validación** (antes FSDE-P1-08; abierto, 6.1A;
  independiente de P2-07). **P0 provisional** por decisión de la persona responsable (2026-12-09), por una
  vía de bypass confirmada en el código. Es la siguiente prioridad, antes de 6.1B y 6.1C:
  - La evidencia del submit (`.foker/runs/ID/N/evidence.json`) guarda la lista de rutas cambiadas y
    `map_hash`. No guarda hashes de los archivos fuera del mapa (Markdown, JSON, TOML, lockfiles,
    `AGENTS.md`).
  - `TaskStore.human()` (`packages/engine/src/tasks/index.ts`) pasa de `AWAITING_APPROVAL` a
    `COMPLETED` sin volver a leer el árbol ni compararlo con la evidencia.
  - Por tanto, un cambio posterior al submit puede aprobarse sin detección, en cualquier archivo, también
    en fuentes del mapa. `task verify` lo detectaría solo si alguien lo ejecuta, y su `matches` mezcla
    contenido con telemetría (P2-07).
  - El actor humano es `cli:${username}` (`packages/cli/src/commands/tasks.ts`): cualquier proceso del
    usuario, incluido un agente, puede ejecutar `task approve`.
  - El commit tampoco se vincula a la evidencia.
  - Detectado en 6.1A (tarea `tsk_01M9D70MWKNHNVGMKQN5QZ0HKP`, intento 1). Hubo ediciones posteriores al
    submit en 3 archivos sin hash, restauradas después; no se pudo demostrar su igualdad byte a byte. La
    persona rechazó ese intento.
  - Solución futura, sin implementar:
    - Digest del árbol candidato, `git write-tree` con índice temporal.
    - Manifiesto completo ruta → SHA-256 o blake3, con estado (añadido, modificado o eliminado), dentro
      de una evidencia inmutable por intento y encadenada en el ledger.
    - Aprobación que firma el digest: `task approve ID --digest …`, rechazada si el árbol actual no
      coincide.
    - Invalidación automática de la aprobación si cambia el contenido.
    - Vista de evidencia estable separada de la telemetría (duraciones, colas, marcas de tiempo; enlaza
      con P2-07).
    - Comprobación previa al commit: árbol del commit = digest aprobado.
    - Opcional: un actor humano verificable (TTY o firma), no un nombre de usuario.
  - FTIE-0 (2026-12-09, tarea `tsk_01M9D9WRNX76PR7FWFZXEEHTVJ`):
    - Los defectos se reproducen en fixtures temporales con `node scripts/ftie-repro.ts`, escenarios R1
      a R9.
    - Hallazgos nuevos:
      - `--ci` con `CI=true` aprueba sin TTY (R3).
      - Un pseudo-terminal (`script -qec`) satisface la confirmación (R3c).
      - `TrustStore.approve` es invocable por API (R7).
      - Los archivos protegidos sucios antes de `begin` escapan a policy y entran en el commit (R8).
      - `unblock --scope` amplía el alcance con la misma autorización débil.
    - Diseño y solución propuesta en [ftie.md](ftie.md) y
      [ADR-048](../adr/ADR-048-ftie-integridad-transaccional.md). Se resuelve en FTIE-1 a FTIE-5, junto
      con P2-07 (FTIE-2) y P1-09.
  - FTIE-1 (2026-12-09, tarea `tsk_01M9DAKMP0EVZH05CE7FRD18RH`):
    - Hay primitivas de identidad del candidato: árbol de bytes crudos, manifiesto SHA-256
      `candidate-manifest/v1` y `foker snapshot`.
    - Hay clasificación de rutas protegidas frente a un baseline confiable, en [ftie-1.md](ftie-1.md).
    - **Sigue abierto:** `approve`, `verify`, el commit y policy todavía no usan esas primitivas, y
      `scripts/ftie-repro.ts` sigue reproduciendo R1 a R9. R8 no se declara corregido hasta integrarlo
      en el policy gate y demostrarlo.
  - FTIE-2 (2026-12-09, tarea `tsk_01M9DBR32HF36F7GWPMV3HFRHR`), en [ftie-2.md](ftie-2.md):
    - Hay transacción de validación con captura previa y posterior, falla cerrada sin identidad del
      contenido y modo `snapshot`, que materializa los bytes del árbol fuera del repositorio.
    - Hay evidencia v2 sellada (estable más telemetría, una revisión por ejecución) y `task verify` v2.
    - R8 queda integrado en policy contra el commit de `begin`, con una policy que no puede bajar de la
      del baseline.
    - `ftie-repro.ts` deja de reproducir R2, R6, R8 y R9.
    - **Sigue abierto:** se reproducen R1, R3, R3c, R4, R5 y R7. `approve`, `unblock`, `trust` y el
      commit siguen sin usar la evidencia sellada (FTIE-3 y FTIE-4).
  - FTIE-3 ([ftie-3.md](ftie-3.md)), cerrado en `acb0afa`:
    - Authorization Registry, desafío firmado con SSHSIG y trust v2.
    - En modo `enforced` dejan de reproducirse R3, R3c, R4 y R7 (filas `/E` de `ftie-repro.ts`).
    - R3 queda corregido también en `legacy`: se eliminó `--ci` de approve, reject y unblock.
    - **Sigue abierto:** R1 y R5 (FTIE-4).
    - Este repositorio sigue en `legacy` hasta que la persona active el registro (ftie-3.md §16). Mientras
      tanto, R3c, R4 y R7 se reproducen aquí.
  - FTIE-4 ([ftie-4.md](ftie-4.md)), cerrado en `4e38b94`:
    - Approval Integrity Gate: R1 deja de reproducirse en legacy y en enforced. Un contenido, HEAD o
      configuración distintos invalidan la espera y la tarea vuelve a `RUNNING`.
    - Commit Integrity Engine, attestation y `foker commit verify`. R5 deja de reproducirse: un commit
      fuera de Foker no tiene attestation y `--require` lo rechaza. La ruta `task commit` solo integra
      el árbol validado (R5/C).
    - Baseline Integrity Gate: los cambios previos a `begin` entran en scope, policy y secret-scan (R1/B,
      la regresión de los 45 cambios del primer cierre de FTIE-3).
    - **Sigue abierto** hasta el cierre de FTIE-4 y la activación de `enforced` en este repositorio: R3c,
      R4 y R7 se reproducen en `legacy`.
  - FTIE-5 ([ftie-5.md](ftie-5.md)): cierra las interrupciones a mitad de transición.
    - Una aprobación o un commit cortados ya no dejan una tarea `COMPLETED` sin commit atestado, ni un
      ledger inconsistente.
    - **Sigue abierto:** no cambia R3c, R4 ni R7. Requiere la activación humana de `enforced` y FTIE-6/7.
- **FSDE-P1-09 · Locks y escrituras del ledger de tareas sin recuperación ni durabilidad** (resuelto en
  software en FTIE-5, cerrado en `b57a81b`; la durabilidad ante cortes de energía sigue como hipótesis;
  FTIE-0, por inspección):
  - `withLock` (`packages/engine/src/tasks/storage.ts`) no detecta locks huérfanos. Un proceso que muere
    dentro del cuerpo deja el ledger «ocupado» de forma indefinida. Falla cerrado, pero afecta a la
    disponibilidad.
  - `atomicJson` hace `rename` sin `fsync`. Tras un corte de energía el registro puede quedar vacío o
    revertido. Es una hipótesis que depende del sistema de archivos.
  - Corrección prevista en FTIE-5.
  - FTIE-2 (parcial, sin cerrar):
    - el lock de validación (`.foker/validate.lock`) guarda pid y host y recupera huérfanos;
    - la evidencia v2 y los registros de verify se escriben con `wx` y `fsync`;
    - `VALIDATING` interrumpido vuelve a `RUNNING`.
    - `withLock` del ledger y `atomicJson` no cambian.
  - **FTIE-5 (resuelto en software; durabilidad física como hipótesis).** Detalle en [ftie-5.md](ftie-5.md):
    - Lock Manager con `boot_id`, `start_time`, `link()` atómico y reclamación sin carrera. Nunca rompe
      locks vivos, de otro host o de propietario desconocido.
    - Escrituras durables: `fsync` de archivo y directorio, 0600.
    - Journal de intención por tarea con roll-forward y rollback, y detección de torn records.
    - `foker recover` para tareas, commits publicados y consumos de autorización.
    - Probado con `SIGKILL` en 13 puntos.
    - Sin probar con cortes de energía reales: queda para FTIE-6.
- **FSDE-P1-10 · `verify-commit` da `verified` con attestation declarativa o sin evidencia** (FTIE-6;
  corregido en el candidato de FTIE-6 con autorización del 2026-12-11, pendiente de commit):
  - Causa: `packages/engine/src/integrity/verify-commit.ts` solo devuelve `failed` si algún check es
    `fail`. Evidencia y autorización `unavailable` cuentan como éxito. La attestation (nota Git) no está
    firmada: su digest lo recalcula quien la escribe.
  - Reproducción: `node scripts/ftie-repro.ts`, casos V1 y V4 ([evidencia](evidence/ftie-6-repro.md)).
    Un proceso del usuario sin clave crea un commit fuera de Foker con trailers y una attestation
    `level: none` forjada: `verify-commit --require` → `verified`. En un clon sin `.foker/` (CI) un
    commit legítimo y uno forjado son indistinguibles.
  - Garantía afectada: ADR-048, decisión 8 (las notas no bastan por sí mismas) y la fila A7 de la matriz
    de ftie.md §3. Precondición: escribir en `refs/notes/foker-attest` (A5, o A7 si las notas se empujan).
  - Corrección: contrato `verified`/`failed`/`indeterminate`. La autorización exigida la decide la policy
    del padre ∪ la del commit con el diff, no `level`. Detalle en [ftie-6.md §6](ftie-6.md).
  - Límite: en CI sin evidencia el resultado es `indeterminate`. La autenticidad de la attestation no es
    demostrable sin firma (ver ftie-6.md §6).
- **FSDE-P1-11 · Revocación evaluada con `authorization.at`, que no está firmado** (FTIE-6; corregido en
  el candidato de FTIE-6, pendiente de commit):
  - Causa: `verify-commit.ts` acepta una firma válida de una identidad revocada si
    `revocation.at > authorization.at`. Ese campo lo escribe quien crea la attestation.
  - Reproducción: caso V3. Quien conserva la clave revocada (A9) firma un desafío propio para un árbol
    forjado y fecha `at` antes de la revocación → `verified`, con «identidad revocada después».
  - El `issued_at` firmado tampoco sirve como ancla: lo controla quien firma. Sin una referencia
    temporal confiable, una firma de una clave revocada no puede fecharse.
  - Corrección: la firma de una identidad no confiable hoy queda `unavailable` (resultado `indeterminate`).
    `authorization.at` ya no se usa. Las firmas legítimas de claves rotadas también dejan de verificarse
    (ver ftie-6.md §6).
- **FSDE-P3-06 · Operación fuera del catálogo en un desafío de tarea da `TypeError`** (FTIE-6; corregido
  en el candidato, pendiente de commit):
  - Hallado con el PBT de mutaciones (`ftie6-authz-pbt.test.ts`): 14 de 500 mutaciones de `operation`.
  - `taskSubject` indexaba `OPERATION_SPECS[operation]` sin comprobar la clave. Fallaba cerrado (rechazo),
    pero con un error no tipado.
  - Corrección: `Object.hasOwn` y `AuthorizationError('operation_mismatch')`. Sin cambio de protocolo.
- **FSDE-P2-06 · `static-security` en rojo en el propio repo** (anterior al incremento 3): las
  reglas se detectan a sí mismas (`packages/policy/src/security/rules.ts:119,123,137`) y
  `packages/policy/src/dependencies/sbom.ts:14` (FKR-SEC-010). El perfil `security` del repo falla
  hasta decidir allowlist o corrección.
- **FSDE-P3-02 · Coste fijo de `foker exec` en salidas pequeñas**: ~50 tokens de cabecera y
  envoltorio; peor que la salida cruda por debajo de ~60 tokens. Opción: modo mínimo sin envoltorio
  en éxitos triviales. Incremento 4: `--mode adaptive` opcional, 499 → 404 tokens estimados en
  siete fixtures pequeños frente a 301 originales ([medición](../benchmarks/integration.md)).
  Mitigado, no cerrado: se conserva la referencia y no cambia el contrato por defecto.
- **FSDE-P2-10 · Catálogo MCP saturado** (FTIE-4, registrado):
  - Tras FTIE-3, `tools/list` medía 8995 tokens frente al límite de 9000
    (`packages/schemas/test/wire.test.ts`).
  - Los estados de FTIE-4 lo llevaban a 9056.
  - Mitigado sin subir el límite ni quitar información de autorización: las salidas publicadas
    pierden las cotas de validación (`minLength`, `maximum`, `format`…), que el servidor sigue
    comprobando. Queda en 8790.
  - Alternativas y objetivo experimental de ≤7200 tokens en [ftie-4.md §12](ftie-4.md), para un
    incremento propio.
- **FSDE-P2-09 · Fallo intermitente de `packages/mcp/test/execution.test.ts`** (FTIE-3, P2, corregido en
  tarea independiente `tsk_01M9E12TDWMH7K1D9R6QXP2K0C`, pendiente de commit):
  - Síntoma: «stdio de ejecución…» falla con `MCP cerrado en tools/call` tras unos 31 s.
  - Visto en el intento 1 de la revalidación de FTIE-3 (`tsk_01M9DW3S1K2S7A72J49QN92Y4E`, REJECTED). El
    intento 2, sobre el mismo árbol, pasó.
  - Evidencia conservada en `.foker/runs/ftie-3/reval/` (`submit2.json`, `a1-r1-telemetry.json`).
  - Pasa 3/3 aislado y 234/234 con ejecución directa.
  - **Causa (confirmada):** `readLog` (`packages/engine/src/exec/store.ts`) crea `readline` y hace
    `await verifyRevision()` antes del `for await`.
    - El iterador asíncrono se crea al empezar a iterar, así que las líneas emitidas durante ese `await`
      se pierden.
    - Si se pierden todas, la iteración se cuelga: el cliente del test mata el servidor a los 30 s y se
      ve `MCP cerrado`.
    - Si se pierden algunas, el cursor sale de la línea: `FKR-INP-001 Offset fuera de línea`, capturado
      en [evidence/p2-09-dump.txt](evidence/p2-09-dump.txt).
    - Reproducido 3 veces en 18 ejecuciones vía `foker exec test-ts` (antes 1 de 3 submits), y de forma
      determinista con un retraso de 1 ms.
    - No se reproduce con carga de CPU (latencia máxima de 35 ms) ni con 80 ejecuciones aisladas o
      concurrentes. La diferencia con la ejecución directa es solo de timing.
  - **Alcance:** solo lectura de logs (`foker log`, salida de `foker exec`, `foker_log`). No interviene
    en gates, evidencia, autorización ni estado de tareas.
    - Riesgo: un log mostrado puede omitir líneas en silencio. Un agente podría razonar sobre un log
      incompleto, pero la decisión de validación no depende de él.
    - P2 de fiabilidad. No detiene FTIE-4.
  - **Corrección propuesta**, en una tarea independiente después de FTIE-4: obtener
    `reader[Symbol.asyncIterator]()` antes del primer `await`, más un test determinista que retrase la
    comprobación de revisión.
    - Sin cambiar timeouts, sin reintentos y sin desactivar el test.
  - **Corrección aplicada:**
    - `readLog` comprueba la revisión antes de crear el stream y obtiene el iterador de `readline` sin
      ningún `await` intermedio.
    - Un fallo de revisión cierra el descriptor. La comprobación posterior a la lectura se conserva.
    - Pruebas en `packages/engine/test/readlog.test.ts`, que retrasan `FileHandle.stat` sin tocar
      producción:
      - lectura completa;
      - paginación de 9 en 9 sin huecos ni duplicados;
      - 16 lecturas concurrentes;
      - log modificado antes y después de leer, sin fuga de descriptores (`/proc/self/fd`);
      - 50 000 líneas con `limit`.
    - Sin la corrección fallan 4 de 5 por bloqueo (`.foker/runs/p2-09/repro-sin-fix.txt`). Con ella,
      las suites de exec y MCP pasan 3/3.
    - Los timeouts de los tests existentes no cambian. El límite de 5 s es interno al test nuevo, para
      que falle en vez de colgarse.
- **FSDE-P2-08 · En sitio, `typecheck` depende de artefactos ignorados** (FTIE-2, corregido en tarea
  independiente `tsk_01M9E28PFR4KHNFZW6AS4NKQ4P`, commit `a5220c7`):
  - En un clon limpio de HEAD, `pnpm typecheck` da 14 errores hasta ejecutar `pnpm build`:
    `scripts/fsde-probe.mjs` importa `packages/cli/dist/main.js`.
  - Una validación en sitio usa el `dist/` del working tree, que puede estar desfasado respecto del
    candidato: es una entrada no identificada.
  - El modo `snapshot` lo regenera en `prepare`.
  - Opciones:
    - que el script use tipos de `src/`, o se excluya de `typecheck`;
    - o declarar `build` como prerrequisito del perfil.
  - Sin corregir: requiere decidir el alcance del perfil.
  - FTIE-3: reproducido en un worktree limpio. Los 14 errores salen de 4 scripts con import estático
    de `../packages/*/dist/`.
    - Propuesta mínima, sin tocar el build, en [ftie-3.md §18](ftie-3.md).
  - **Corrección aplicada:**
    - Los 4 scripts toman los tipos de `packages/*/src` (`typeof import(...)`).
    - En ejecución cargan `dist/` con `scripts/lib/built.mjs`, que exige que exista y no sea anterior a
      ningún `src/`.
    - No cambian `tsconfig.json`, el build ni las comprobaciones de TypeScript. No hay `any`,
      `ts-ignore` ni exclusiones.
    - Contrato en [development.md](../development.md) («Contrato de compilación y validación»).
  - **Escenarios:**
    - checkout limpio sin `dist/`: de 14 errores a 0, y el script falla pidiendo `pnpm build`;
    - `dist/` actualizado: la sonda funciona;
    - `dist/` desactualizado: error explícito;
    - API cambiada en `src` sin recompilar: el typecheck la detecta, cuando antes validaba contra
      `dist/*.d.ts`;
    - validación Foker `in_place`;
    - E6, snapshot con `dist/` roto: parcial. Typecheck y lint pasaron; test-ts falló. La preparación
      reproducible del addon nativo sigue pendiente. No pasó el perfil completo.
  - **Límite:** mtime es una heurística de frescura, no una prueba criptográfica de procedencia.
    Mejora posterior, no parte de FTIE-5: un Build Provenance Manifest con las primitivas de FTIE,
    hashes de fuentes, configuración, lockfiles, versiones de herramientas, dependencias y hashes
    de artefactos, para invalidación determinista.
  - Cierre por excepción manual, no por validación automática satisfactoria: `task verify`
    conserva `matches=false`. El commit registra ambos digests completos.
- **FSDE-P2-11 · Clasificación de diagnósticos** (`tsk_01M9E3GXAJ2M04APXX2VJFF8J3`).
  El parser genérico del Check Runner trataba `/error/i` como hallazgo, incluso en un nombre de
  prueba exitosa que Vitest solo imprime si supera su umbral de duración. [Auditoría y reproducción](p2-11.md).
  - Resuelto en `89cda2f` por excepción manual (`task verify` con el CLI antiguo dio `matches=false`).
  - Límites para una sesión posterior (backlog; sin tarea abierta):
    - formatos desconocidos sin prefijo de severidad no producen hallazgo;
    - puede haber falsos negativos fuera del corpus de 19 fixtures;
    - el Check Runner materializa como máximo 200 hallazgos (vista runner 296 VP / 0 FP / 201 FN);
    - los omitidos solo se identifican por digest, sin recuperación verificable;
    - otros clasificadores, por evaluar.
- **FSDE-P3-05 · `generic-password-assignment` marca expresiones de código** (FTIE-1, pendiente de
  autorización):
  - La regla de `packages/policy/src/secrets/index.ts` marca `secret = <identificador o llamada>` si el
    texto tiene entropía alta. No exige un literal.
  - En FTIE-1 obligó a renombrar una variable.
  - La cabecera PEM fragmentada de aquel test se sustituyó en FTIE-2 por contenido ficticio.
  - Corrección propuesta: clasificación contextual. Solo literales de cadena, o valores sin sintaxis de
    expresión (`(`, `.`, `?`, `=>`). Sin excepciones globales, con fixtures propios del detector.
  - El archivo está bajo `**/secrets/**` y cambiar la detección es un cambio de policy: necesita
    autorización explícita.
  - FTIE-3: medido con un corpus de 34 muestras (`scripts/eval-p3-05.ts`). La regla actual da 7 falsos
    positivos sobre 18 negativos; la propuesta da 0, con el mismo recall (12 de 13).
    - Diff propuesto en [ftie-3.md §17](ftie-3.md). Sin aplicar: sigue pendiente de autorización.
    - Falso negativo anterior (`DB_PASSWORD=` en `.env`, `\b` tras `_`), para corregir por separado.
  - FTIE-4: corpus ampliado con un conjunto independiente de 22 muestras ([ftie-4.md §13](ftie-4.md)).
    - La propuesta contextual mantiene 0 FP en los dos conjuntos y no pierde positivos.
    - El falso negativo de `DB_PASSWORD` es el prefijo snake_case.
      - La variante con prefijo sube el recall total de 0,815 a 0,926.
      - Reintroduce 3 FP de marcadores de posición: necesita filtro antes de proponerla.
    - Policy sin cambios.
- **FSDE-P3-03 · Falso hallazgo en el parser genérico de `task verify`** (anterior): `parseFindings`
  (`packages/engine/src/findings/index.ts`, rama `generic`) registra cualquier línea que contenga
  «error»; en un `test-ts` en verde anotó `✓ packages/mcp/test/errors.test.ts`. El resumidor de
  `foker exec` no tiene este fallo (reconoce formatos anclados).
- **FSDE-P3-04 · Artefacto de 52 MB versionado** (resuelto 2026-12-09, tarea `tsk_01M9DBN99ER0J5SMF1B98VNHPH`):
  - `bench/.exec-big.log` (52.669.577 bytes) se versionó en `1d1bdb0` (incremento 3). Ningún archivo lo
    referencia: `scripts/bench-exec.ts` usa `foker-bench-exec-big.log` en el directorio temporal.
  - Es el 93 % de los bytes que hashea cada captura FTIE (unos 100 de los 251 ms) y engorda cada clon.
  - Retirarlo del árbol requiere decisión humana. La historia no se reescribe.
  - Resolución, autorizada por la persona:
    - se retiró del árbol versionado sin reescribir la historia;
    - `.gitignore` ignora `/bench/*.log`, así que el corpus de `bench/exec-corpus/` sigue versionado;
    - `bench-exec.ts` ya generaba su log de 50 MiB en tmpdir, y ahora lo borra al terminar.
  - Captura FTIE sobre el repo (7 ejecuciones, mediana):
    - antes: 257 ms, 53,6 MiB y 520 archivos;
    - después: 160 ms, 3,4 MiB y 519 archivos.
    - Fase de hash: de 114 ms a 55 ms. Segunda pasada: de 62 ms a 28 ms. `git add -A` sin caché: de 199 ms a 36 ms.

- **FSDE-P2-07 · Comparación de evidencia variable.** En 2.4, task verify reprodujo COMPLETED, gates y mapa sobre el árbol limpio, con matches=false. En tasks/gates.ts, verifyTask descarta duration_ms de cada check pero conserva output_tail y findings con horas, tiempos y orden de workers. Impacta la portabilidad y la atribución de diferencias. Propuesta futura: capturar árbol y hashes de contenido por ruta en el submit, separar telemetría y bytes originales de una vista semántica versionada (exit, estado y hallazgos normalizados); comparar esa vista sin sustituir ni sobrescribir la evidencia original. P1-07, P2-06 y P3-03 continúan abiertos. P3-02 queda delimitado por las mediciones de 2.5.
  - **FTIE-2** (2026-12-09): resuelto para la evidencia sellada.
    - `task verify` separa integridad del candidato, integridad de la evidencia, equivalencia de
      resultados, entorno y configuración, y telemetría.
    - Las diferencias de duración, salida u hora no dan `matches=false`.
    - Los cambios de contenido, policy o configuración sí.
    - Escribe `verify-<n>.json` sin tocar la evidencia del submit.
    - Las evidencias v1 se comparan en modo `legacy` normalizado, sin garantías de contenido.
    - `ftie-repro.ts` deja de reproducir R9. Detalle en [ftie-2.md](ftie-2.md) §7. P3-03 sigue abierto.
