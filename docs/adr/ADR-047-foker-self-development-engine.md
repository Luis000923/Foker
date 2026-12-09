# ADR-047 · Foker Self-Development Engine (FSDE): Foker se desarrolla con Foker

- **Estado**: Propuesta (Fase 0, 2026-12-08)
- **Relacionada**: ADR-007 (Context Pack), ADR-018/025 (benchmark), ADR-030/031 (respuestas compactas), ADR-040 (compresor).

## Contexto

Los agentes que desarrollan Foker (Claude Code, Codex) reconstruyen el conocimiento del repo en cada
sesión. La línea base de [`docs/benchmarks/selfdev.md`](../benchmarks/selfdev.md) sobre `6efda28`
(tokens estimados `bytes-lf/3.2@1`, no medidos por un anfitrión) muestra:

| Causa candidata | Evidencia | Estado |
|---|---|---|
| Sin instrucciones versionadas | Ni `AGENTS.md`, ni `CLAUDE.md`, ni `.mcp.json`, ni `foker.config.yaml` en el repo | Verificada |
| El mapa no ve Rust | 143 archivos indexados, todos TS; recall del pack en 17 tareas con oro Rust: **0,00** | Verificada |
| Pruebas relacionadas ausentes | 43 de 104 archivos de oro TS no recuperados son tests | Verificada |
| Lectura de archivos completos | Leer completos los archivos del pack cuesta 30.167 tokens de media frente a 5.480 del pack | Verificada (contrafactual) |
| Documentación redundante | `spec/adr/` duplica 24 ADRs de `docs/adr/` (14.046 tokens); `spec/FOKER-SPEC.md` ≈ 38.600 tokens en un archivo | Verificada |
| Esquemas MCP extensos | `tools/list` ya bajó de 25.039 a 8.351 tokens (ADR-040, `tokens.md`) | Mitigada antes |
| Logs y tests sin filtrar, compactación, historial | No observables desde el repo sin telemetría del anfitrión | Sin verificar |

Recall medio del pack: 0,32 (TS 0,41) en 71 tareas derivadas del historial. Es el dato que más limita:
un pack barato que no contiene el código a cambiar obliga al agente a explorar igual.

## Decisión

1. **Sin framework paralelo.** Cada pieza conceptual de FSDE se implementa extendiendo un componente
   existente: Gateway = servidor MCP + `foker context`; Compiler = pipeline de `foker-context`; Budget
   Manager = `budget_tokens`; Persistent Memory y Handoff = ledger de tareas por `task_id`; Output
   Optimizer = salidas compactas de `validate`/`submit`. Una pieza nueva exige un ADR propio.
2. **Métrica principal reproducible.** `pnpm bench:selfdev` deriva tareas del historial (consulta =
   asunto del commit, oro = archivos de código cambiados, árbol = commit padre) y mide recall, tokens del
   pack y el contrafactual de lectura completa. Es determinista (dos ejecuciones dan JSON idéntico) y no
   usa LLM. Un incremento de FSDE que baje el recall medio no se integra. Los tokens reales de un
   anfitrión solo se publican si se miden con su telemetría, separados de las estimaciones.
3. **Bootstrap y rollback.** Foker es un acelerador, no una dependencia para desarrollarse: todo el
   trabajo debe poder hacerse con git, `rg` y `pnpm verify`. Para usar Foker sobre su repo, la CLI que
   sirve contexto es una build fijada de una referencia integrada (`main`), no el árbol que se está
   editando; si esa build falla, se vuelve a la anterior o a las herramientas básicas. Nada del flujo de
   build, test o release invoca a Foker.
4. **Protocolo de Fase 0.** `AGENTS.md` (con `CLAUDE.md` → `@AGENTS.md`) fija el protocolo mínimo
   compartido por todos los anfitriones; se mantiene corto porque se carga en cada sesión.

## Orden de incrementos (por impacto medido)

1. Indexar Rust en `foker-map` (tree-sitter-rust): recall Rust 0 → objetivo ≥ recall TS.
2. Recuperar pruebas relacionadas de los archivos del pack (aristas test → sujeto).
3. `foker init`/`sync` sobre el propio repo con la CLI fijada del punto 3 (dogfooding real por MCP).
4. Checkpoint y reanudación sobre el ledger (`foker task` + resumen compacto), sin guardar conversaciones.
5. Retirar `spec/adr/` duplicado o generarlo, con decisión de la persona.

## Consecuencias

- El objetivo 40–60 % de contexto innecesario se evalúa contra el contrafactual de lectura completa y
  solo junto con recall; reducir tokens bajando recall no cuenta como mejora.
- Las técnicas de compresión con modelo (LLMLingua y similares) quedan fuera mientras las deterministas
  no se agoten (ley 10 de FSDE).
