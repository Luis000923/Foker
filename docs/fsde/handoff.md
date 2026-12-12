# FSDE · Handoff de contexto (L1)

Niveles de contexto para reanudar sin releer la historia:

- **L0** (≤500 tokens): las secciones «Estado» y «Siguiente etapa» de este archivo.
- **L1** (≤1500 tokens): este archivo completo.
- **L2** (1000–3000 tokens): el documento de la etapa en curso, solo las secciones que pida la tarea.
- **L3** (bajo demanda): código, evidencia y benchmarks, con `foker context --task ID` y lecturas por rango.

Cada decisión tiene una sola fuente: las decisiones están en `docs/adr/`, los defectos en
[problemas.md](problemas.md) y el diseño por etapa en `ftie-N.md`. Este archivo solo enlaza.

## Estado (rama `Luis/foker-resume-development-539131`, base `e4a0839`)

| Etapa | Estado | Fuente |
|---|---|---|
| FTIE-0 a FTIE-5 | Cerradas (FTIE-4 en `4e38b94`, FTIE-5 en `b57a81b`); PR 4, 5 y 6 en `main` | [ftie.md](ftie.md), `ftie-1..5.md` |
| P2-08, P2-09, P2-11 | Cerrados (`a5220c7`, `e1fba02`, `89cda2f`); P2-08 y P2-11 por excepción manual | [problemas.md](problemas.md) |
| Tras FTIE-5 | `998e96c` (replay determinista, OpenSSH en Windows) y `8cf988d` (test concurrente) | `git log` |
| FTIE-6 | **Candidato completo, sin commit** (espera autorización): tarea `tsk_01M9M4BHEBTVBFGJDP4JT100SF` | [ftie-6.md](ftie-6.md) |
| FSDE-P0-02 | **Abierto**: R3c, R4 y R7 siguen en `legacy` | [problemas.md](problemas.md) |
| 6.1B y 6.1C | Suspendidos | [README](README.md) |

## Siguiente etapa

1. **FTIE-6** (suite adversarial y benchmarks), autorizada el 2026-12-11. Candidato completo sin commit:
   la persona decide el commit. Matriz, resultados y defectos en [ftie-6.md](ftie-6.md); plan de FTIE-7 en
   su §8 (no iniciado).
2. **FTIE-7**: dogfooding con el protocolo 2. Requiere que la persona active `enforced` y registre una
   clave propia.
3. Continuación FSDE: 6.1C (regresión TS/JS), 6.1B, 6.1D y 6.1E.

## Riesgos y restricciones vigentes

- Este repositorio sigue en `legacy`. Activar `enforced`, editar `foker.config.yaml`, ejecutar `foker
  trust` y firmar son pasos humanos.
- Usar el CLI aprobado más reciente para el submit y el verify de cada cierre: hoy
  `~/.cache/foker-wt/ftie6-closer-e4a0839` (`e4a0839`, con addon).
- Sin `fsync` probado ante cortes de energía: es una hipótesis (ftie-5.md §5).
- No modificar el detector de secretos (P3-05 pendiente de autorización), ni la evidencia histórica,
  ni el presupuesto MCP.
- Cierre de cada etapa:
  - congelar el árbol y hacer el submit;
  - sellar la evidencia, ejecutar verify y escribir el recibo;
  - pedir autorización y commitear con los trailers;
  - comprobar `HEAD^{tree}`.

## Prompt de reinicio

```text
Proyecto Foker, iniciativa FSDE, worktree foker-resume-development-539131.
Lee AGENTS.md y docs/fsde/handoff.md (L0: Estado y Siguiente etapa; L1:
completo); abre ftie-6.md solo por secciones. FTIE-0..5 terminadas; FTIE-6 candidato sin commit
(tarea tsk_01M9M4BHEBTVBFGJDP4JT100SF); FSDE-P0-02 sigue abierto y el repo está
en legacy. Reanuda con `foker task status ID --json` y `foker context --task ID`. Usa `foker context` con presupuesto. Registra
defectos no bloqueantes en problemas.md y detente ante los críticos con
evidencia. No actives enforced, no ejecutes trust, approve, reject ni unblock,
no toques foker.config.yaml, el detector de secretos ni ~/.ssh, no fusiones con
main ni reescribas historia. Pide autorización antes de cada commit.
```
