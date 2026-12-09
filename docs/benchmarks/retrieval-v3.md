# Recuperación FSDE 2.6 · v3: causas en el oráculo v1 y tests asociados

Protocolo fijado antes del cambio en [`bench/retrieval-v3/protocol.json`](../../bench/retrieval-v3/protocol.json).
Mismas 71 tareas del oráculo v1 (`6efda28`, 200 commits; 63 puntuables), sin tocar
[`selfdev.json`](selfdev.json). Tokens **estimados** (`bytes-lf/3.2@1`). Informe generado del estado
final: [selfdev-causes.md](selfdev-causes.md).

## 6A · Causas de las 103 omisiones (antes del cambio, presupuesto por defecto 8.000)

| Causa | Omisiones | Sin término común consulta–archivo |
|---|---:|---:|
| Rust no indexado (`lenguaje_no_indexado`) | 38 | 7 |
| Fuera del top-20 incluso con 16k (`sin_señal`) | 34 | 18 |
| En `excluded` con 16k (`corte_ranking`) | 28 | 10 |
| Recuperable subiendo el presupuesto (`presupuesto`) | 3 | 0 |

- Por clase: 37 fuentes, 24 **tests**, 3 generados, 1 config, 38 Rust. En 21 de los 24 tests omitidos,
  el pack ya contenía un archivo que el test importa o usa: la causa es la ausencia de la relación
  código → test en la selección, no el ranking léxico.
- 35 omisiones no comparten ningún término con el asunto del commit. Desde ese asunto, ninguna
  estrategia léxica o estructural sin historial puede llegar a ellas: es un límite del oráculo, no
  del motor. De las 16 omisiones `sin_señal` con término común, las inspeccionadas pierden frente a
  concentradores (`packages/core/src/index.ts`, barrels) con PageRank alto.
- Pasar de 8k a 16k suma 0,020 de recall con 1,6× tokens; de 4k a 8k, 0,016 con 2,1×. El presupuesto
  no es la causa.

**Frontera bajo este oráculo:** sin indexar Rust y sin señal de historial, el máximo alcanzable con
ranking perfecto es 80/107 = 0,748 de los archivos TS/JS y 111/145 = 0,766 del total. Los objetivos
0,85 TS y 0,80 global no son alcanzables en v1 con recuperación léxica y estructural sin historial.

## 6D · Intervención: tests asociados en L0

Tras la selección general, los tests con arista confirmada (`imports`, `imports_type`,
`uses_symbol`) hacia uno de los 8 primeros archivos incluidos con señal (no solo `CORE`) se citan en
L0 con razón `TEST_OF:<archivo>`, como máximo 3 y solo si caben. No desplazan nada ya elegido.
Calibración en la mitad `cal` (29 tareas, regla de paridad del hash): 3 fuentes → 0,358 TS; 8 → 0,399;
64 → 0,399; 8 fuentes con 5 tests no mejora y baja la precisión. Se fijan 8 y 3.

| Split | Variante | Recall | Recall TS/JS | Recall L1+ | Tokens (8k) | Precisión archivos (8k) |
|---|---|---:|---:|---:|---:|---:|
| cal (29) | antes | 0,248 | 0,328 | 0,248 | 5 349 | — |
| cal (29) | después | 0,288 | 0,399 | 0,248 | 5 383 | — |
| **eval (34)** | antes | 0,390 | 0,482 | 0,346 | 5 771 | 0,035 (16k) |
| **eval (34)** | después | **0,412** | **0,518** | 0,346 | 5 799 (+0,5 %) | 0,034 (16k) |

Las 63 tareas: recall 0,325 → 0,355; TS/JS 0,411 → 0,463; L1+ 0,301 → 0,301. Con el `bench:selfdev`
oficial (71 casos): 0,324603 → 0,354762, TS/JS 0,411218 → 0,463141, tokens medios 5 480 → 5 511.
**Toda la ganancia procede de referencias L0** (ruta y contorno). El oráculo v1 las cuenta igual que
un archivo completo. El agente necesita una lectura más para ver el cuerpo del test.

Curva final (63 tareas): 1k 0,268 / 0,367 TS · 2k 0,320 / 0,421 · 4k 0,347 / 0,463 · 8k 0,355 / 0,463 ·
16k 0,387 / 0,511. Antes: 1k 0,241 / 0,310 · 2k 0,286 / 0,364 · 4k 0,309 / 0,392 · 8k 0,325 / 0,411 ·
16k 0,344 / 0,435.

Las 6 consultas de evaluación v2 (brazo F) no cambian en Recall@3, MRR, nDCG, recall de definiciones
ni de fragmentos. La precisión de archivos baja de 0,595 a 0,581 y se usan 19 tokens más a 1k.

Coste: una pasada por la lista de aristas y como máximo 3 renders L0 por pack. No hay recorridos
recursivos y el orden es estable, así que el render es determinista byte a byte (test de regresión).

## No implementado y por qué

- **Rust en el mapa (38 omisiones, la mayor causa).** Requiere gramática, resolución de `use`/`mod`
  y ampliar el contrato del esquema del mapa: un cambio de esquema fuera de un incremento acotado.
  Techo medido: hasta +38 archivos, de los que 7 no tienen término común con la consulta.
- **Sesgo de concentradores en PPR (16 omisiones con señal).** Sin calibración separada no se
  justifica tocar pesos: el corte relativo actual protege la precisión del motor general.
- **Fusión léxica E del arnés v2.** Mejor recall en 6 consultas, pero necesita el corpus de líneas en
  memoria y no se evaluó en el oráculo de 63 tareas.

Reproducir (CLI y addon compilados):

```sh
node scripts/bench-selfdev-causes.ts --json /tmp/causes.json --out docs/benchmarks/selfdev-causes.md
pnpm bench:selfdev --ref 6efda28 --commits 200 --json /tmp/v1.json
cargo test -p foker-context --offline
```
