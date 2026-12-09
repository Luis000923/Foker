# Causas de omisión en el oráculo v1 (6efda28, 63 tareas puntuables)

Generado por `scripts/bench-selfdev-causes.ts`; no editar a mano. Tokens estimados (`bytes-lf/3.2@1`).

Recall con el presupuesto por defecto: global 0.355, TS/JS 0.463, solo L1+ 0.301; tokens usados 5607. Oro existente: 145 archivos (107 TS/JS); omitidos: 97.

| Causa | Omisiones | Sin señal en la consulta |
|---|---:|---:|
| lenguaje_no_indexado | 38 | 7 |
| corte_ranking | 20 | 8 |
| presupuesto | 5 | 1 |
| sin_señal | 34 | 18 |

Clase de los omitidos: no_indexado 38, source 37, test 18, generated 3, config 1. Tests omitidos cuyo archivo probado ya estaba en el pack: 15.

| Presupuesto | Recall | Recall TS/JS | Recall L1+ | Precisión de archivos (oro/pack) | Tokens usados |
|---:|---:|---:|---:|---:|---:|
| 1000 | 0.268 | 0.367 | 0.241 | 0.073 | 835 |
| 2000 | 0.320 | 0.421 | 0.278 | 0.070 | 1604 |
| 4000 | 0.347 | 0.463 | 0.298 | 0.045 | 2674 |
| 8000 | 0.355 | 0.463 | 0.301 | 0.036 | 5607 |
| 16000 | 0.387 | 0.511 | 0.309 | 0.036 | 8956 |
