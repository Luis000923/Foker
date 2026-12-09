# FSDE · Handoff de contexto (L1)

Niveles de contexto para reanudar sin releer la historia:

- **L0** (≤500 tokens): las secciones «Estado» y «Siguiente etapa» de este archivo.
- **L1** (≤1500 tokens): este archivo completo.
- **L2** (1000–3000 tokens): el documento de la etapa en curso, solo las secciones que pida la tarea.
- **L3** (bajo demanda): código, evidencia y benchmarks, con `foker context --task ID` y lecturas por rango.

Cada decisión tiene una sola fuente: las decisiones están en `docs/adr/`, los defectos en
[problemas.md](problemas.md) y el diseño por etapa en `ftie-N.md`. Este archivo solo enlaza.

## Estado (rama `Luis/foker-self-development-engine-78c82f`)

| Etapa | Estado | Fuente |
|---|---|---|
| FTIE-0 a FTIE-4 | Cerradas (FTIE-4 en `4e38b94`) | [ftie.md](ftie.md), `ftie-1..4.md` |
| P2-08, P2-09, P2-11 | Cerrados (`a5220c7`, `e1fba02`, `89cda2f`); P2-08 y P2-11 por excepción manual | [problemas.md](problemas.md) |
| FTIE-5 | Pendiente de cierre: tarea `tsk_01M9E4VSAH73YA5C36138HYC10` | [ftie-5.md](ftie-5.md) |
| FSDE-P0-02 | **Abierto**: R3c, R4 y R7 siguen en `legacy` | [problemas.md](problemas.md) |
| 6.1B y 6.1C | Suspendidos | [README](README.md) |

## Siguiente etapa

1. **FTIE-6** (suite adversarial y benchmarks). Su plan está en [ftie-5.md §13](ftie-5.md). Empieza solo
   con autorización humana.
2. **FTIE-7**: dogfooding con el protocolo 2. Requiere que la persona active `enforced` y registre una
   clave propia.
3. Continuación FSDE: 6.1C (regresión TS/JS), 6.1B, 6.1D y 6.1E.

## Riesgos y restricciones vigentes

- Este repositorio sigue en `legacy`. Activar `enforced`, editar `foker.config.yaml`, ejecutar `foker
  trust` y firmar son pasos humanos.
- Usar el CLI aprobado más reciente para el submit y el verify de cada cierre: hoy
  `~/.cache/foker-wt/ftie5-closer-p211` (`89cda2f`).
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
Proyecto Foker, iniciativa FSDE, worktree foker-self-development-engine-78c82f.
Lee AGENTS.md y docs/fsde/handoff.md (L0: Estado y Siguiente etapa; L1:
completo); abre ftie-5.md solo por secciones. FTIE-0..5 terminadas; FSDE-P0-02 sigue abierto y el
repo está en legacy. Próxima etapa: FTIE-6 según ftie-5.md §13, solo con
autorización humana explícita. Antes de modificar archivos, abre la tarea con
`foker task begin --scope`. Usa `foker context` con presupuesto. Registra
defectos no bloqueantes en problemas.md y detente ante los críticos con
evidencia. No actives enforced, no ejecutes trust, approve, reject ni unblock,
no toques foker.config.yaml, el detector de secretos ni ~/.ssh, no fusiones con
main ni reescribas historia. Pide autorización antes de cada commit.
```
