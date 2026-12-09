# FSDE · Propuesta técnica para la Fase 2

Orden por impacto medido y coste; cada incremento reutiliza un componente existente (ADR-047) y se
valida con el benchmark que lo justifica. IDs en [problemas](problemas.md).

| # | Incremento | Problema | Componente reutilizado | Criterio de aceptación |
|---|---|---|---|---|
| 1 | Podar checkouts anidados en el descubrimiento | P0-01 | `discover.rs` `filter_entry` | Sonda de aislamiento sin `.gitignore`: solo `alias.ts`, `base.ts`; test Rust; `bench:selfdev` sin cambio de recall |
| 2 | `ENOTDIR` como ausencia en `foker/rules.md` | P1-03 | `engine/context.ts` | Test con archivo `foker` en la raíz |
| 3 | Dogfooding: `foker.config.yaml` del repo con perfiles acotados | P1-05 | `foker init`, perfiles de checks | `task submit` → `COMPLETED` en una tarea real del repo |
| 4 | `foker shrink`: filtro determinista de salidas | P1-04 | `shrinkPayload` | Original guardado y recuperable; nunca oculta fallos (test); A/B: menos bytes de comandos sin perder tareas completadas |
| 5 | Resumen de reanudación por `task_id` | P1-06 | ledger de tareas | Caso `reanudar` completado con menos tokens que la lectura de docs |
| 6 | Indexar Rust | P1-01 | `foker-map` parse/resolve | recall Rust ≥ recall TS en `bench:selfdev` |
| 7 | Aristas test → sujeto | P1-02 | `foker-context` ranking | recall de tests sube sin bajar el global |

1–3 son pequeños y desbloquean el uso real de Foker sobre sí mismo; 4–5 atacan el consumo medido
dominante; 6–7 son los de mayor coste y mayor efecto en recall. Retirar `spec/adr/` (P2-01) espera
decisión de la persona. No se instalan bases vectoriales ni modelos de compresión.
