# FSDE · Índice y checkpoint

**Estado:** Fase 2 en curso: incrementos 1 (P0-01) y 2 (P1-03, P1-05 parcial) hechos; incremento 3 en diseño ([exec.md](exec.md)). Decisión marco: [ADR-043](../adr/ADR-043-foker-self-development-engine.md).
Lee solo este archivo para reanudar; abre los demás cuando la tarea lo pida.

| Documento | Contiene | Abrir cuando |
|---|---|---|
| [problemas.md](problemas.md) | Registro P0–P3 con causa, solución, coste y validación | Elegir el siguiente incremento |
| [exec.md](exec.md) | Diseño técnico de `foker exec` (Output Optimizer) | Implementar el incremento 3 |
| [fase2.md](fase2.md) | Orden de incrementos de la Fase 2 y criterios de aceptación | Empezar la Fase 2 |
| [benchmark.md](benchmark.md) | A/B con sesiones reales de Claude Code (42) y Codex (8), métricas y límites | Medir un cambio por tarea completada |
| [perfil.md](perfil.md) | Dónde se consumen los tokens: estático + medido en transcripciones | Decidir qué optimizar |
| [inventario.md](inventario.md) | Estado de cada componente con referencias a código | Antes de proponer algo nuevo |
| [aislamiento.md](aislamiento.md) | Causa raíz de la contaminación entre worktrees | Tocar el descubrimiento del mapa |
| [mcp.md](mcp.md) | Context7 y OpenAI Developer Docs verificados (3 sesiones) | Usar documentación externa |
| [bootstrap.md](bootstrap.md) | Fase 0: cifras 318 → 145 y protocolo de arranque | Auditar el origen |
| [../benchmarks/selfdev.md](../benchmarks/selfdev.md) | Recall del pack en 71 tareas del historial | Cambiar mapa o ranking |

## Restricciones vigentes

- No editar el checkout principal `~/Documentos/Foker` si tiene cambios sin commit de otra sesión; trabajar en worktrees.
- Tokens: distinguir **medido** (usage del cliente) de **estimado** (`bytes-lf/3.2@1`) y **no disponible**.
- No integrar cambios de mapa o contexto que bajen el recall de `pnpm bench:selfdev`.
- No cambiar criterios del benchmark después de ver resultados: se versionan antes de la siguiente corrida.
- Sin bases vectoriales ni modelos de compresión hasta agotar P1-04 y P1-01.

## Procedencia (consolidación de la Fase 1)

Los archivos FSDE nacieron sin commit en el checkout principal (sesión Codex, 2026-12-08 17:14–17:17,
base `44890f8`). Se copiaron a esta rama sin tocar el original y se compararon con `cmp`/`diff`:
`bootstrap.md`, `fsde-isolation.mjs`, `fsde-mcp.ts`, `fsde-probe.mjs`, `fsde-bootstrap.test.ts` y
`.gitignore` son idénticos; `aislamiento.md`, `inventario.md`, `mcp.md` y `perfil.md` solo añaden líneas;
`fsde-sessions.py` reorganiza la invocación de Codex en `invoke_codex` sin quitar opciones; `AGENTS.md`
reescribe 3 líneas (índice, Rust, `bench:selfdev`). Sin conflictos. La copia del checkout principal
sigue sin commit y puede descartarse cuando esta rama llegue a `main`; no se borró.

## Reproducir

```sh
pnpm build:native && pnpm build
pnpm bench:selfdev
node scripts/fsde-isolation.mjs
node scripts/fsde-mcp.ts context7
python3 scripts/fsde-transcripts.py --match Foker
python3 scripts/fsde-sessions.py --client claude --repeat 3 --out /tmp/ab.jsonl
python3 scripts/fsde-sessions.py --summary /tmp/ab.jsonl
```

## Próxima acción

1. Persona: `node packages/cli/dist/bin.js trust` en este worktree y cerrar una tarea real con
   `task submit` para validar P1-05 (ver [problemas.md](problemas.md#resueltos-en-la-fase-2)).
2. Revisar el diseño de [exec.md](exec.md) y, aprobado, implementarlo como incremento propio.
3. Pendiente de la persona: integrar la rama en `main` (no se fusiona automáticamente) y, si lo
   aprueba, marcar `spec/adr/` como instantánea congelada en `spec/RECONSTRUCCION.md`.
