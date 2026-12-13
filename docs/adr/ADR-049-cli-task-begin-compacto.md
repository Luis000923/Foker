# ADR-049 · `task begin` compacto también en la CLI

- **Estado**: Aceptada (2026-12-12). La persona eligió aplicar a la CLI la proyección de ADR-030.
- **Modifica**: ADR-030 (frase «La CLI conserva sus respuestas completas», solo para `task begin`).

## Contexto

ADR-030 recortó `baseline.dirty_files` en `foker_task_begin` (MCP) y dejó la CLI completa. Los
agentes también llaman `foker task begin --json` por la CLI (AGENTS.md lo indica). En un proyecto
`npm init` con `node_modules` sin ignorar, la salida medía ~98 KB (3.149 rutas), unos 25 000 tokens
que el agente lee enteros sin usarlos.

## Decisión

`task begin` en la CLI (JSON y salida humana) aplica la misma proyección que MCP, con una sola
implementación en el motor (`projectBaseline`): rutas ordenadas, sin segmentos `node_modules`, las
primeras 20, más `dirty_files_total` y `dirty_files_truncated`, presentes siempre.

El registro de la tarea, el snapshot y sus hashes no cambian. Los gates siguen leyendo la lista
completa persistida (`dirtyAtBegin`). El resto de comandos de la CLI conserva sus respuestas
completas; la lista entera se consulta con `foker task status ID --json`.

## Consecuencias

En el repro, la salida baja de ~98 KB a ~1,4 KB. Un consumidor que leyera `dirty_files` completo en la
salida de `begin` debe usar `task status`. El esquema de salida de la CLI deja `data` libre, así que no
cambia ningún contrato validado.
