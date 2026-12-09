# Recuperación FSDE 6.1 · Recuperación estructural multilenguaje

Tarea `tsk_01M9D70MWKNHNVGMKQN5QZ0HKP`, base `f4f0ad8` (incremento 6). Oráculo v1 congelado (`6efda28`,
200 commits, 71 casos, 63 puntuables); [`selfdev.json`](selfdev.json) y
[selfdev-causes.md](selfdev-causes.md) no se modifican. Tokens **estimados** (`bytes-lf/3.2@1`).
Diseño de la indexación: [rust-index.md](../fsde/rust-index.md).

## Limitación de independencia (heredada)

La partición `cal`/`eval` (paridad del hash del commit, [`protocol.json`](../../bench/retrieval-v3/protocol.json))
no es un conjunto final virgen: en el incremento 6 se observó el agregado de las 63 tareas antes de
separar las mitades, y `eval` se abrió una vez para medir el cambio de tests asociados. 6.1A no ajusta
ningún parámetro sobre estos datos: el único umbral nuevo (256 rutas calificadas por archivo) es un
límite de recursos fijado antes de medir. Las mitades se reportan para detectar efectos opuestos, no
como evaluación independiente.

## 6.1A · Indexación de Rust (A = incremento 6, B = A + Rust)

Oficial (`pnpm bench:selfdev --ref 6efda28 --commits 200`, presupuesto por defecto 8.000):

| Métrica | A | B |
|---|---:|---:|
| Recall global | 0,3548 | 0,4817 |
| Recall TS/JS | 0,4631 | 0,4728 |
| Recall Rust (17 casos con oro Rust) | 0,000 | 0,446 |
| Tokens del pack (media) | 5.511 | 6.086 (+10,4 %) |

Curvas (`scripts/bench-selfdev-causes.ts`, 63 tareas; informe generado: [selfdev-causes-v61a.md](selfdev-causes-v61a.md)):

| Presupuesto | Recall A → B | TS/JS A → B | L1+ A → B | Precisión archivos A → B | Tokens A → B |
|---:|---|---|---|---|---|
| 1.000 | 0,268 → 0,324 | 0,367 → **0,305** | 0,241 → 0,312 | 0,073 → 0,078 | 835 → 844 |
| 2.000 | 0,320 → 0,439 | 0,421 → 0,430 | 0,278 → 0,405 | 0,070 → 0,074 | 1.604 → 1.635 |
| 4.000 | 0,347 → 0,441 | 0,463 → **0,430** | 0,298 → 0,409 | 0,045 → 0,055 | 2.674 → 3.142 |
| 8.000 | 0,355 → 0,482 | 0,463 → 0,473 | 0,301 → 0,428 | 0,036 → 0,054 | 5.607 → 6.179 |
| 16.000 | 0,387 → 0,498 | 0,511 → **0,492** | 0,309 → 0,436 | 0,036 → 0,044 | 8.956 → 9.666 |

Por mitades (8.000): `cal` (29) global 0,288 → 0,495, TS 0,399 → 0,441; `eval` (34) global
0,412 → 0,471, **TS 0,518 → 0,500**, L1+ 0,346 → 0,426.

- Rust deja de ser invisible: L1+ (firmas o más) sube 0,301 → 0,428 y la precisión de archivos mejora en
  todos los presupuestos. La ganancia no viene de referencias L0.
- **Regresión TS/JS abierta:** a 1k, 4k y 16k, y en `eval` a 8k, los archivos Rust desplazan archivos
  TS/JS del pack. Es un efecto de ranking y selección (candidatos de dos lenguajes compiten por el
  mismo presupuesto), no de indexación: se trata en 6.1C antes de cerrar P1-07.
- Omisiones con el presupuesto por defecto: 97 → 82. Ya no hay `lenguaje_no_indexado`; las 23 omisiones
  Rust restantes son `corte_ranking` 13, `sin_señal` 9 y `presupuesto` 1.

**Frontera recalculada** (oro sin término común con la consulta = inalcanzable sin historial):
global 114/145 = 0,786 (antes 0,766), TS/JS 0,748 (igual), Rust 34/38 = 0,895.

### Rendimiento (repo en `f4f0ad8`, construcción en frío, mediana de 5, mismo CLI)

| | Solo TS/JS (`exclude: **/*.rs`) | TS/JS + Rust |
|---|---:|---:|
| Archivos / símbolos / aristas | 170 / 1.383 / 1.453 | 210 / 1.971 / 1.825 |
| `stats.duration_ms` | 32 | 39 |
| Tiempo de pared de `foker map` | 0,217 s | 0,237 s |
| RSS máximo | 142 MB | 151 MB |
| `project-map.json` | 812 KB | 1.082 KB (+33 %) |
| Imports sin resolver | 41 | 41 (0 de Rust) |

## Reproducir

```sh
CARGO_TARGET_DIR=$HOME/.cache/foker-wt/target-fsde pnpm build:native && pnpm build
pnpm bench:selfdev --ref 6efda28 --commits 200 --json /tmp/v1.json
node scripts/bench-selfdev-causes.ts --json /tmp/causes.json --out docs/benchmarks/selfdev-causes-v61a.md
cargo test -p foker-map --test rust_index
```
