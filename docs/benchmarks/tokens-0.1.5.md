# Benchmark de tokens y latencia

- Fecha: 2026-12-14
- baseline: `80979ea`
- candidato: `bd1fdcc+cambios`
- Fixtures: árbol de `bfca7de` (repo Foker) y `examples/aurora-analytics` + `REQUIREMENTS.md`
- Repeticiones: 7 (p50/p95 por percentil de rango); Node v22.23.2, linux
- Tokens: estimador `bytes-lf/3.2@1` = ceil(bytes UTF-8 tras CRLF→LF × 5/16), determinista

## Tokens por superficie

| Superficie | baseline | candidato | Δ |
|---|---:|---:|---:|
| Project Map (recurso `foker://map/outline`) | 1714 | 1714 | 0.0 % |
| MCP `tools/list` (cada turno) | 8790 | 8790 | 0.0 % |
| Context Pack CLI · Exploración inicial (sin anclas) | 5685 | 5685 | 0.0 % |
| Context Pack CLI · Edición focalizada de 1 archivo | 5594 | 5594 | 0.0 % |
| Context Pack CLI · Cambio cross-módulo (mcp + engine) | 5904 | 5904 | 0.0 % |
| Context Pack CLI · aurora-analytics: ruta webhook con HMAC | 1333 | 1333 | 0.0 % |
| MCP `foker_context` · exploracion (contenido) | 5685 | 5685 | 0.0 % |
| MCP `foker_context` · exploracion (JSON-RPC completo) | 11593 | 11593 | 0.0 % |
| MCP `foker_context` · exploracion repetido con `task_id` | 641 | 641 | 0.0 % |
| MCP `foker_context` · focal (contenido) | 5594 | 5594 | 0.0 % |
| MCP `foker_context` · focal (JSON-RPC completo) | 11476 | 11476 | 0.0 % |
| MCP `foker_context` · focal repetido con `task_id` | 896 | 896 | 0.0 % |
| MCP `foker_context` · cross (contenido) | 5904 | 5904 | 0.0 % |
| MCP `foker_context` · cross (JSON-RPC completo) | 12152 | 12152 | 0.0 % |
| MCP `foker_context` · cross repetido con `task_id` | 950 | 950 | 0.0 % |
| `foker sync`: AGENTS.md + CLAUDE.md (siempre cargados) | 382 | 382 | 0.0 % |
| `foker sync`: total generado | 46863 | 46863 | 0.0 % |
| `foker validate` en éxito | 11 | 11 | 0.0 % |
| `foker validate` en fallo (salida humana) | 51 | 51 | 0.0 % |
| `foker validate` en fallo: tokens hasta tener archivo:línea | 51 | 51 | 0.0 % |

## Latencia (ms)

| Medida | baseline | candidato | Δ |
|---|---:|---:|---:|
| cli_context_exploracion_p50 | 249 | 215 | -13.6 % |
| cli_context_focal_p50 | 250 | 226 | -9.4 % |
| cli_context_cross_p50 | 244 | 220 | -9.6 % |
| cli_context_aurora_p50 | 209 | 187 | -10.7 % |
| mcp_context_warm_p50 | 32 | 37 | 16.5 % |
| mcp_context_warm_p95 | 33 | 40 | 21.4 % |
| mcp_context_cold_p50 | 377 | 359 | -4.8 % |
| cli_version_p50 | 111 | 93 | -15.9 % |
| cli_version_p95 | 114 | 97 | -14.7 % |
| cli_map_cold_p50 | 228 | 203 | -11.1 % |
| cli_map_warm_p50 | 231 | 207 | -10.1 % |
| cli_map_warm_p95 | 262 | 215 | -18.0 % |

## Retención (Zero-Degradation Check)

Cada escenario exige que el contexto contenga lo necesario para completar la tarea sin lecturas extra.

| Escenario | baseline | candidato |
|---|---|---|
| exploracion | completo | completo |
| focal | completo | completo |
| cross | completo | completo |
| aurora | completo | completo |
| validacion | completo | completo |

Determinismo (candidato, dos ejecuciones byte a byte): exploracion idéntico, focal idéntico, cross idéntico, aurora idéntico.

## Reproducir

```sh
pnpm build:native && pnpm build
pnpm bench:tokens -- --baseline-ref 80979ea --runs 7
```
