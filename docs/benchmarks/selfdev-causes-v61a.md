# Causas de omisión en el oráculo v1 (6efda28, 63 tareas puntuables)

Generado por `scripts/bench-selfdev-causes.ts` (6.1A, indexación Rust); no editar a mano. Tokens estimados (`bytes-lf/3.2@1`).

Recall con el presupuesto por defecto: global 0.482, TS/JS 0.473, solo L1+ 0.428; tokens usados 6179. Oro existente: 145 archivos (107 TS/JS); omitidos: 82.

| Causa | Omisiones | Sin señal en la consulta |
|---|---:|---:|
| corte_ranking | 34 | 8 |
| presupuesto | 2 | 1 |
| sin_señal | 46 | 22 |

Clase de los omitidos: source 52, test 26, generated 3, config 1. Tests omitidos cuyo archivo probado ya estaba en el pack: 22.

| Presupuesto | Recall | Recall TS/JS | Recall L1+ | Precisión de archivos (oro/pack) | Tokens usados |
|---:|---:|---:|---:|---:|---:|
| 1000 | 0.324 | 0.305 | 0.312 | 0.078 | 844 |
| 2000 | 0.439 | 0.430 | 0.405 | 0.074 | 1635 |
| 4000 | 0.441 | 0.430 | 0.409 | 0.055 | 3142 |
| 8000 | 0.482 | 0.473 | 0.428 | 0.054 | 6179 |
| 16000 | 0.498 | 0.492 | 0.436 | 0.044 | 9666 |
