# Benchmark FTIE-1 · Candidate Snapshot y Manifest Engine

Reproducir:

```bash
pnpm build && node scripts/bench-ftie.ts --runs 7 --json /tmp/bench-ftie.json
```

Entorno: Linux 7.3.6, 16 CPU, Node v22.23.2, Git 2.56.1, SSD local. 7 ejecuciones por fixture tras
un calentamiento. Medido el 2026-12-09 sobre el worktree de FTIE-1, con cambios sin commit.

## Resultados

Qué mide cada columna:

- **Mediana ms**: captura completa, es decir, listado, hashing, árbol y segunda pasada de verificación.
- **Sin 2.ª pasada ms**: `verify: false`. Solo es una referencia; la captura por defecto siempre verifica.
- **CPU git ms**: CPU de los procesos `git` hijos, leída de `cutime`/`cstime` en `/proc/self/stat`.
- **`git add -A` sin caché**: referencia independiente. Es `read-tree HEAD`, `add -A` y `write-tree`
  en un índice temporal, sin la caché de estado del índice de la persona.

| Fixture | Archivos | MiB | Mediana ms | p90 ms | Sin 2.ª pasada ms | list / hash / tree / verify ms | CPU propia ms | CPU git ms | Hash MiB/s | `verifyManifest` ms | `compareManifests` ms | Manifiesto KiB | `git add -A` sin caché ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| foker (este repo) | 518 | 53.6 | 251 | 259 | 194 | 17 / 109 / 13 / 62 | 316 | 56 | 492 | 6.37 | 2.05 | 163.4 | 200 |
| 100 archivos × 2 KiB | 101 | 0.2 | 79 | 83 | 67 | 14 / 8 / 9 / 12 | 50 | 44 | 24 | 0.75 | 0.29 | 30.5 | 11 |
| 1000 archivos × 2 KiB | 1001 | 1.9 | 164 | 190 | 128 | 17 / 41 / 13 / 33 | 192 | 63 | 47 | 6.47 | 3.81 | 297.5 | 27 |
| 10000 archivos × 2 KiB | 10001 | 19.4 | 848 | 864 | 549 | 39 / 359 / 33 / 284 | 1311 | 114 | 54 | 66.29 | 32.55 | 2976 | 132 |
| 1 archivo de 64 MiB | 12 | 64 | 221 | 224 | 157 | 17 / 90 / 9 / 63 | 200 | 51 | 711 | 0.11 | 0.04 | 4.2 | 136 |

- RSS máximo del proceso del benchmark: 341 MiB, dominado por el fixture de 64 MiB, porque los
  archivos se leen enteros.
- Salida de `foker snapshot`: 62 tokens en formato humano y 202 en JSON (estimación `bytes-lf/3.2`).

## Lectura

- **Referencia de FTIE-0.** FTIE-0 midió 5 ms para el árbol y 38 ms para el SHA-256 de todos los
  archivos. No son comparables con FTIE-1:
  - los 5 ms eran `git add -A` sobre una **copia del índice**, que reutiliza la caché de estado
    (timestamps) y solo rehashea lo modificado. Sin esa caché, el mismo árbol cuesta 200 ms;
  - los 38 ms eran SHA-256 en Python, sin oid Git ni segunda pasada.
  - FTIE-1 no confía en timestamps: rehashea todo, calcula SHA-256 y oid, y vuelve a leer en la
    segunda pasada.
- **Este repo: 251 ms** por captura completa. El 93 % de los bytes es `bench/.exec-big.log` (52 MB,
  FSDE-P3-04). Sin la segunda pasada serían 194 ms.
- **Escalado.** Es lineal en archivos y bytes. Con 10.000 archivos pequeños el coste por archivo
  (unos 36 µs de hashing más 28 µs de verificación) domina sobre los bytes. Con archivos grandes el
  hashing alcanza unos 700 MiB/s.
- **Verificación sin recaptura.** `verifyManifest` cuesta 6 ms en este repo y 66 ms con 10.000
  entradas; `compareManifests`, la mitad. Una recaptura completa cuesta lo mismo que una captura.
- **Almacenamiento.** Unos 300 bytes por entrada (163 KiB en este repo, 3 MiB con 10.000 archivos), sin
  comprimir. Los blobs nuevos van a `.git/objects`; con 1 % de cambios son pocos.
- **Objetivo de FTIE-0.** El objetivo de ≤ 150 ms por operación no se cumple en este repo mientras se
  rehashee todo. No se añade caché: una caché por `(dev, ino, size, mtime, ctime)` reintroduciría la
  confianza en timestamps. FTIE-6 decidirá con la medición del modo snapshot.

## Tras FSDE-P3-04

Tras retirar `bench/.exec-big.log`, la captura del repo baja a **160 ms** de mediana (176 ms p90). Se
procesan 519 archivos y 3,4 MiB. Sin la segunda pasada serían 130 ms. Medido con
`node scripts/bench-ftie.ts --runs 7 --skip-large`, misma máquina. El objetivo de 150 ms sigue sin
cumplirse, pero queda cerca.

