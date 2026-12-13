# FSDE · Índice y checkpoint

**Estado:** FTIE-7.1 integrada en `main` (2026-12-13): [linealización L2](ftie-7.md); decisiones de FTIE-7 en [ADR-050](../adr/ADR-050-ftie7-linealizacion-y-raiz-de-confianza.md). FTIE-6: [verificación adversarial](ftie-6.md) (`a61fdfa`, merge `fd1f7d7`). Reanudar: [handoff.md](handoff.md). FTIE-5: [coordinador transaccional, locks y recuperación](ftie-5.md) · [benchmark](../benchmarks/ftie-5.md) (`b57a81b`). FTIE-4: [integridad de aprobación y commit](ftie-4.md) · [benchmark](../benchmarks/ftie-4.md) (`4e38b94`). FTIE-3: [autorización criptográfica e identidades](ftie-3.md) · [benchmark](../benchmarks/ftie-3.md). FTIE-2: [transacción de validación y evidencia sellada](ftie-2.md) · [benchmark](../benchmarks/ftie-2.md). FTIE-1: [snapshot y manifiesto](ftie-1.md). Diseño: [ftie.md](ftie.md). Fase 2, incremento 6.1A: [indexación Rust](rust-index.md) · [resultados](../benchmarks/retrieval-v61.md). Incremento 6: [auditoría y checkpoint](retrieval.md) · [resultados](../benchmarks/retrieval-v2.md). Incremento 5: [presupuesto MCP y transporte](../benchmarks/response-budget.md). Incremento 4: integración explícita de agentes. [Matriz y uso](../integrations/execution.md) · [mediciones](../benchmarks/integration.md). Incrementos 1–3: P0-01, P1-03, P1-05 y `foker exec` en [exec.md](exec.md). Decisión marco: [ADR-047](../adr/ADR-047-foker-self-development-engine.md).
Lee solo este archivo para reanudar; abre los demás cuando la tarea lo pida.

| Documento | Contiene | Abrir cuando |
|---|---|---|
| [handoff.md](handoff.md) | Estado L1, siguiente etapa, riesgos y prompt de reinicio | Empezar una sesión nueva |
| [ftie-7.md](ftie-7.md) | FTIE-7.1: protocolo de linealización L2 (registry.lock → tarea), pruebas, A1 invertido y benchmark | Tocar autorización L2, revocación o locks |
| [ftie-6.md](ftie-6.md) | FTIE-6: matriz de garantías, reproducciones, PBT, fault injection, concurrencia, durabilidad y defectos | Evaluar o tocar garantías FTIE |
| [ftie-5.md](ftie-5.md) | FTIE-5: journal, Lock Manager, `fsync`, `foker recover`, commits y autorizaciones interrumpidos | Tocar ledger, locks, recuperación o commit |
| [ftie-3.md](ftie-3.md) | FTIE-3: identidades, niveles L0–L3, desafío, SSHSIG, replay, registro, trust v2, P3-05, P2-08 y propuesta de activación | Tocar aprobación, trust o autorización |
| [ftie-2.md](ftie-2.md) | FTIE-2: transacción, snapshot, evidencia v2, verify, TOCTOU y límites | Tocar validación, evidencia o verify |
| [problemas.md](problemas.md) | Registro P0–P3 con causa, solución, coste y validación | Elegir el siguiente incremento |
| [exec.md](exec.md) | `foker exec`: diseño, resultados, dogfooding y vías del incremento 4 | Usar o ampliar el optimizador |
| [../benchmarks/exec.md](../benchmarks/exec.md) | Benchmark determinista del optimizador (19 salidas reales) | Cambiar el resumidor |
| [fase2.md](fase2.md) | Orden de incrementos de la Fase 2 y criterios de aceptación | Empezar la Fase 2 |
| [benchmark.md](benchmark.md) | A/B con sesiones reales de Claude Code (42) y Codex (8), métricas y límites | Medir un cambio por tarea completada |
| [perfil.md](perfil.md) | Dónde se consumen los tokens: estático + medido en transcripciones | Decidir qué optimizar |
| [inventario.md](inventario.md) | Estado de cada componente con referencias a código | Antes de proponer algo nuevo |
| [aislamiento.md](aislamiento.md) | Causa raíz de la contaminación entre worktrees | Tocar el descubrimiento del mapa |
| [mcp.md](mcp.md) | Context7 y OpenAI Developer Docs verificados (3 sesiones) | Usar documentación externa |
| [bootstrap.md](bootstrap.md) | Fase 0: cifras 318 → 145 y protocolo de arranque | Auditar el origen |
| [../benchmarks/selfdev.md](../benchmarks/selfdev.md) | Recall del pack en 71 tareas del historial | Cambiar mapa o ranking |

## Restricciones vigentes

- No editar el checkout principal `~/Documentos/Foker` si tiene cambios sin commit de otra sesión; trabajar en worktrees.
- Tokens: distinguir **medido** (usage del cliente) de **estimado** (`bytes-lf/3.2@1`) y **no disponible**.
- No integrar cambios de mapa o contexto que bajen el recall de `pnpm bench:selfdev`.
- No cambiar criterios del benchmark después de ver resultados: se versionan antes de la siguiente corrida.
- Sin bases vectoriales ni modelos de compresión hasta agotar P1-04 y P1-01.

## Procedencia (consolidación de la Fase 1)

Los archivos FSDE nacieron sin commit en el checkout principal (sesión Codex, 2026-12-08 17:14–17:17,
base `44890f8`). Se copiaron a esta rama sin tocar el original y se compararon con `cmp`/`diff`:
`bootstrap.md`, `fsde-isolation.mjs`, `fsde-mcp.ts`, `fsde-probe.mjs`, `fsde-bootstrap.test.ts` y
`.gitignore` son idénticos; `aislamiento.md`, `inventario.md`, `mcp.md` y `perfil.md` solo añaden líneas;
`fsde-sessions.py` reorganiza la invocación de Codex en `invoke_codex` sin quitar opciones; `AGENTS.md`
reescribe 3 líneas (índice, Rust, `bench:selfdev`). Sin conflictos. La copia del checkout principal
sigue sin commit y puede descartarse cuando esta rama llegue a `main`; no se borró.

## Reproducir

```sh
pnpm build:native && pnpm build
pnpm bench:selfdev
node scripts/fsde-isolation.mjs
node scripts/fsde-mcp.ts context7
python3 scripts/fsde-transcripts.py --match Foker
python3 scripts/fsde-sessions.py --client claude --repeat 3 --out /tmp/ab.jsonl
python3 scripts/fsde-sessions.py --summary /tmp/ab.jsonl
```

## Próxima acción

- Checkpoint FTIE-6 (candidato completo, pendiente de autorización de commit): FTIE-6A corrige P1-10 y
  P1-11 (y P3-06); §7 de [ftie-6.md](ftie-6.md) con PBT, fallos, concurrencia, durabilidad, Git y benchmark;
  plan de FTIE-7 en §8. Tarea `tsk_01M9M4BHEBTVBFGJDP4JT100SF`, base `e4a0839` (`origin/main`
  tras los PR 4, 5 y 6). CLI aprobado para el cierre: `~/.cache/foker-wt/ftie6-closer-e4a0839`
  (worktree desacoplado en `e4a0839`, compilado con addon). Plan y resultados en [ftie-6.md](ftie-6.md).
  - No empieza FTIE-7 ni 6.1B/6.1C. FSDE-P0-02 sigue abierto.
- FTIE-5 cerrado en `b57a81b` (tarea `tsk_01M9E4VSAH73YA5C36138HYC10`, `Foker-Verify: matches=true`),
  integrado en `main` con el PR 4. Correcciones posteriores: `998e96c` (replay determinista en consumo
  concurrente y entorno OpenSSH en Windows) y `8cf988d` (salida de cada proceso en el test concurrente).
  P1-09 resuelto en software.
- P2-08 (`a5220c7`), P2-09 (`e1fba02`) y P2-11 (`89cda2f`) cerrados. P2-08 y P2-11 por excepción manual.
- FTIE-4 cerrado en `4e38b94`.
- Checkpoint FTIE-4 (pendiente de cierre): tarea `tsk_01M9DYWVE7FWSZJGWKW91P9SD4`, base `acb0afa`
  (FTIE-3). Para localizar el commit: `git log -1 --format='%H %T' --fixed-strings
  --grep=tsk_01M9DYWVE7FWSZJGWKW91P9SD4`.
  - Hecho:
    - Baseline Integrity Gate, Approval Integrity Gate, estados `VALIDATED` y `APPROVED` (opt-in).
    - `foker task commit` con attestation en `refs/notes/foker-attest` y `foker commit verify`.
  - Pruebas: `packages/engine/test/ftie4.test.ts` y el caso FTIE-4 de `authz.test.ts`.
  - Repro: [evidence/ftie-4-repro.md](evidence/ftie-4-repro.md).
  - P2-09 investigado (causa en `readLog`). P2-10 (catálogo MCP) mitigado. P3-05 ampliado sin cambiar la
    policy.
  - Siguiente:
    - tareas independientes para P2-08 y P2-09;
    - activación humana de `enforced` ([ftie-4.md §15](ftie-4.md)).
    - FTIE-5, 6.1B y 6.1C no empiezan sin autorización.
- Checkpoint FTIE-3: commit `acb0afa` (base `04c4f40`, FTIE-2).
  - Hecho: `packages/engine/src/authz/`, `authz.schema.json`, `foker auth …`, firma obligatoria en
    modo `enforced` para approve, reject, unblock y trust.
  - Pruebas: `packages/engine/test/authz.test.ts` y `packages/cli/test/auth.test.ts`.
  - Repro: [evidence/ftie-3-repro.md](evidence/ftie-3-repro.md).
  - FSDE-P0-02 seguía abierto: R1 y R5 se resuelven en FTIE-4.
  - Este repo sigue en `legacy`. La activación (registro, ancla y `validation.isolation: snapshot`) es
    un paso humano: [ftie-3.md §16](ftie-3.md).
  - P3-05 medido, con diff propuesto sin aplicar. P2-08 con propuesta. Ninguno de los dos está aplicado.
  - Cerrado con revalidación (`tsk_01M9DW3S1K2S7A72J49QN92Y4E`, intento 2) y commit autorizado.
- Checkpoint FTIE-2: tarea `tsk_01M9DBR32HF36F7GWPMV3HFRHR`, base `d585300` (P3-04; FTIE-1 en `adbec20`), perfil default. Localizar commit con `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9DBR32HF36F7GWPMV3HFRHR`.
  - Hecho:
    - Validation Transaction Engine y Snapshot Validation Environment;
    - evidencia v2 sellada (`evidence-v2.schema.json`) y `task verify` v2 con modo legacy (P2-07);
    - R8 integrado en policy; pruebas TOCTOU en `packages/engine/test/transaction.test.ts`.
    - Todo en [ftie-2.md](ftie-2.md); benchmark en [../benchmarks/ftie-2.md](../benchmarks/ftie-2.md) (`node scripts/bench-ftie2.ts`).
  - `ftie-repro.ts`: R2, R6, R8 y R9 ya no se reproducen; R1, R3, R3c, R4, R5 y R7 sí. FSDE-P0-02 sigue abierto.
  - P1-09 parcial; nuevos P2-08 y P3-05 (este con autorización pendiente para tocar el escáner).
  - Siguiente: FTIE-3 (autorización humana verificable), solo con autorización humana, siguiendo el diseño de integración de ftie-2.md §14.
  - El modo snapshot por defecto en este repo requiere que la persona edite `foker.config.yaml` (ftie-2.md §13).
  - 6.1B y 6.1C siguen suspendidos. Cierre con ftie.md §8.
- Checkpoint FTIE-1: tarea `tsk_01M9DAKMP0EVZH05CE7FRD18RH`, base `a4666a2` (FTIE-0, árbol `bc93d15`), perfil default. Localizar commit con `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9DAKMP0EVZH05CE7FRD18RH`. Hecho: Candidate Snapshot y Manifest Engine (`packages/engine/src/integrity/`, `candidate-manifest/v1`, `foker snapshot`) y clasificación de protegidos para R8 ([ftie-1.md](ftie-1.md), [benchmark](../benchmarks/ftie-1.md)). [ADR-048](../adr/ADR-048-ftie-integridad-transaccional.md) aceptado con las decisiones 1 a 9. FSDE-P0-02 sigue abierto. Siguiente: FTIE-2 (transacción de validación, evidencia v2 y P2-07), solo con autorización humana. 6.1B y 6.1C siguen suspendidos. Cierre con el procedimiento manual de ftie.md §8.
- Checkpoint FTIE-0: tarea `tsk_01M9D9WRNX76PR7FWFZXEEHTVJ`, base `7645f51`, perfil default. Localizar commit con `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9D9WRNX76PR7FWFZXEEHTVJ`. Hecho: auditoría y reproducción de FSDE-P0-02 (`node scripts/ftie-repro.ts`), modelo de amenazas y diseño de FTIE-1 a FTIE-7 en [ftie.md](ftie.md) y [ADR-048](../adr/ADR-048-ftie-integridad-transaccional.md), con estado Propuesta. Siguiente: autorización humana de la arquitectura y del modelo de amenazas (decisiones en ftie.md §9). Sin ella no empieza FTIE-1. 6.1B y 6.1C siguen suspendidos. Cada etapa FTIE se cierra con el procedimiento manual de ftie.md §8.
- Checkpoint 6.1A: tarea `tsk_01M9D70MWKNHNVGMKQN5QZ0HKP`, base `f4f0ad8`, perfil default. Localizar commit con `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9D70MWKNHNVGMKQN5QZ0HKP`. Hecho: indexación Rust ([diseño](rust-index.md), [resultados](../benchmarks/retrieval-v61.md)), esquema del mapa v2. 6.1B y 6.1C quedan suspendidos. Siguiente prioridad: incremento correctivo de integridad transaccional y autorización humana (FSDE-P0-02 en [problemas.md](problemas.md)). Después se retoma 6.1C, que debe corregir la regresión TS/JS por competencia entre lenguajes, y luego 6.1B, 6.1D y 6.1E. No empezar el incremento 7.
- Checkpoint 2.6: tarea `tsk_01M9CHNDRF740263HAPGR0YAB2`, base `2de357c`, perfil default. Localizar commit con `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9CHNDRF740263HAPGR0YAB2`. Evidencia en `.foker/runs/tsk_01M9CHNDRF740263HAPGR0YAB2/1/evidence.json`. Véanse [el protocolo](retrieval.md), [las curvas v2](../benchmarks/retrieval-v2.md) y [las causas y tests asociados v3](../benchmarks/retrieval-v3.md). v1: 0,325 → 0,355 (TS/JS 0,411 → 0,463). P1-07 sigue abierto; siguiente paso con más impacto medido: indexar Rust (38 omisiones).
- Checkpoint anterior 2.5: tarea `tsk_01M9CGG7XH8HWB5Q0YDF908FGB`, perfil `default`, base `00b613e`. Recuperar resultado con `task status ID --json`, evidencia en `.foker/runs/ID/1/evidence.json`. Para obtener commit y árbol desde un clon, usar `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9CGG7XH8HWB5Q0YDF908FGB`. El recibo local posterior al commit está en `.foker/runs/fsde-2.5-recovery.md`. Código y pruebas bajo mcp, engine/exec, integrations y cli. Reproducir con `pnpm build && node scripts/bench-integration.ts`. [Resultados](../benchmarks/response-budget.md) · [contrato](../integrations/execution.md) · [defectos](problemas.md).
- Seguimiento experimental: contrastar previsiones de coste con uso medido por tarea en clientes autorizados. Pendientes P1-07, P2-06, P2-07, P3-03 y el coste fijo de las salidas pequeñas. La integración de la rama en main queda a criterio de la persona responsable.

Control del cierre anterior: la evidencia `tsk_01M9CCHD4VEMZQ8JMGWVD0Z5Z0/1` no enumera
`bench/exec-corpus/.gitattributes`; enumerar `exec.md` tampoco prueba sus últimos bytes.
En `1d1bdb0` se volvió a comprobar `git diff --check HEAD^ HEAD`, atributo `-whitespace`
de los 19 logs y byte LF final tanto en `docs/fsde/exec.md` como en `docs/benchmarks/exec.md`.
El benchmark de integración vuelve a leer los 19 logs sin regenerarlos.
