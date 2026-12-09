# Benchmark FTIE-4 · Approval & Commit Integrity Engine

Reproducir: `pnpm build && node scripts/bench-ftie4.ts --n 5 --json docs/benchmarks/ftie-4.json`.
Datos: [ftie-4.json](ftie-4.json).

- Máquina de desarrollo con Node v22.23.2.
- n = 5 por escenario, sobre repositorios temporales con un perfil que solo ejecuta `secret-scan`.
- Trust en un `XDG_CONFIG_HOME` temporal y aprobación legacy (`cli:bench`).
- Solo se mide procesamiento, sin tiempo humano. No se ejecutan modelos.
- Cada escenario tiene 0, 45 o 450 cambios previos a `begin` (Baseline Integrity Gate) y un cambio en
  `docs/**` que requiere aprobación.

| Medida | 0 previos (ms) | 45 previos (ms) | 450 previos (ms) |
|---|---|---|---|
| `submit` (gates + evidencia sellada) | 233 | 488 | 2926 |
| `approve` con Approval Integrity Gate (recaptura) | 94 | 97 | 164 |
| `task commit` (integridad + commit-tree + nota + CAS + índice) | 135 | 132 | 195 |
| `commit verify --require` con evidencia local | 28 | 29 | 29 |
| `commit verify --require` sin evidencia local (clon o CI) | 27 | 25 | 28 |

Valores en mediana. Los máximos están en el JSON y no superan la mediana en más de un 11 %.

Lectura:

- **Approval Integrity Gate.** Cuesta lo que una recaptura del candidato: unos 95 ms en este fixture.
  Crece con el tamaño del working tree, no con el de la tarea.
- **Commit.** Incluye otra recaptura (integridad antes del commit) más cuatro procesos Git
  (`commit-tree`, `notes add`, `update-ref`, `read-tree`/`update-index`).
- **Verificador.** Es independiente del tamaño del cambio: lee la nota y unos pocos objetos.
- **Baseline Integrity Gate.** Crece linealmente con los cambios previos: cada uno pasa ahora por
  scope, policy y secret-scan, con lectura de su versión confiable (`git show`).
  - Es el coste de cerrar la exclusión del primer cierre de FTIE-3.
  - Si hiciera falta optimizarlo, la vía es leer los blobs confiables en lote (`cat-file --batch`) en
    lugar de un `git show` por ruta. No se ha hecho en FTIE-4.
