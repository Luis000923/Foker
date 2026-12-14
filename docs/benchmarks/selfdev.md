# Línea base FSDE sobre `bd1fdcc`

Generado por `scripts/bench-selfdev.ts`; no editar a mano. Tokens estimados con `bytes-lf/3.2@1`,
no medidos por el tokenizador de un anfitrión. Lectura e hipótesis: [ADR-047](../adr/ADR-047-foker-self-development-engine.md).

## Inventario del árbol

757 archivos, 1.492.623 tokens estimados. Duplicados exactos: 33 archivos, 14.198 tokens.

| Categoría | Archivos | Tokens |
|---|---:|---:|
| ts src | 156 | 415.599 |
| docs | 109 | 313.195 |
| otros | 141 | 191.758 |
| tests | 70 | 155.004 |
| rust src | 35 | 128.735 |
| adr (docs) | 51 | 77.932 |
| spec | 14 | 62.959 |
| esquemas JSON | 22 | 58.059 |
| lockfiles | 2 | 43.446 |
| skills/roles | 89 | 24.746 |
| adr (spec) | 25 | 15.234 |
| generado | 2 | 14.802 |
| templates/examples | 40 | 5352 |
| binarios | 1 | 0 |

Instrucciones de agente versionadas: `AGENTS.md` sí, `CLAUDE.md` sí, `.mcp.json` no, `foker.config.yaml` sí, `.codex/config.toml` no.

## Oráculo del historial (94 tareas, ≤ 6 archivos de código por commit)

| Métrica | Valor |
|---|---:|
| recall medio del pack | 0.48 |
| recall medio, oro TypeScript/JS | 0.49 |
| recall medio, oro Rust (16 tareas) | 0.37 |
| tokens medios del pack | 6375 |
| tokens medios de leer completos los archivos del oro | 7258 |
| tokens medios de leer completos los archivos del pack | 57.211 |

| Commit | Consulta | Oro (ts/rs/nuevo) | Recall | Pack | Oro completo |
|---|---|---|---:|---:|---:|
| `7826edc` | release: preparar 0.1.5 y smoke desde el registro de npm | 2/0/0 | 0.00 | 3748 | 11.967 |
| `ce3d492` | fix(integrity): destinos de symlink con `/` en Windows, como Git | 5/0/1 | 0.60 | 7585 | 17.546 |
| `896914a` | fix(ftie): la compuerta verifyCommit cubre también el reintento de task commit | 1/0/0 | 1.00 | 7578 | 10.207 |
| `7193e5c` | fix(ftie): recoverCommit no completa si verifyCommit rechaza el commit | 2/0/0 | 0.50 | 7589 | 16.575 |
| `4ad65ac` | fix(authz): EPIPE de ssh-keygen igual que en #8 para integrar sin conflicto | 1/0/0 | 1.00 | 7586 | 4169 |
| `9a0775e` | fix(windows): doctor y agent detect con shims .cmd de npm (FPC-005) | 4/0/2 | 0.25 | 4111 | 9230 |
| `3ec3de6` | fix(engine): ruta POSIX en el mensaje de FKR-TSK-006 | 1/0/0 | 0.00 | 7574 | 10.019 |
| `6b6700c` | fix(cli): task begin proyecta baseline.dirty_files como MCP (ADR-049) | 4/0/1 | 0.25 | 7566 | 24.726 |
| `7144482` | docs(fst): checkpoint de auditoría del CLI, métricas y matriz | 1/0/0 | 1.00 | 5892 | 2460 |
| `63ca5e1` | perf(cli): caché de compilación de V8 en el arranque | 1/0/0 | 0.00 | 7594 | 616 |
| `e2ab864` | fix(init): ignorar node_modules en proyectos npm nuevos | 1/0/1 | 0.00 | 7584 | 5563 |
| `c195254` | test(dist): instalación limpia del CLI empaquetado en CI | 0/0/1 | — | 2130 | 0 |
| `e5c6bda` | feat(scripts): pack-local --scope para publicar el lote bajo otro scope (GitHub Packages) | 1/0/0 | 1.00 | 3271 | 1918 |
| `4817168` | fix(scripts): pack-local incluye autofoker y devcmd, de los que depende @foker/cli | 1/0/0 | 1.00 | 7282 | 1878 |
| `8cf988d` | test(ftie5): el fallo del consumo concurrente muestra la salida de cada proceso | 1/0/0 | 1.00 | 7539 | 6340 |
| `998e96c` | fix(authz): replay determinista en consumo concurrente y entorno completo de OpenSSH en Windows | 3/0/0 | 0.67 | 7584 | 16.598 |
| `7129b37` | test(authz): diagnóstico de OpenSSH cuando falta soporte -Y verify | 1/0/0 | 1.00 | 7583 | 9617 |
| `63c16e6` | test(integrity): identidad Git explícita en el fixture de submódulos (CI) | 1/0/0 | 1.00 | 6817 | 6634 |
| `80979ea` | chore(release): versión 0.1.3 | 1/0/0 | 0.00 | 2464 | 10.426 |
| `89cda2f` | fix(findings): clasificación de diagnósticos sin comodín /error/i (FSDE-P2-11) | 3/0/1 | 0.00 | 7576 | 10.520 |
| `a5220c7` | fix(build): desacoplar el typecheck de dist/ (FSDE-P2-08) | 4/0/1 | 0.00 | 6880 | 13.522 |
| `e1fba02` | fix(exec): readLog no pierde líneas durante la comprobación de revisión (FSDE-P2-09) | 1/0/1 | 1.00 | 7593 | 3317 |
| `d585300` | chore(bench): retirar bench/.exec-big.log del árbol (FSDE-P3-04) | 1/0/0 | 1.00 | 7593 | 4220 |
| `a4666a2` | docs(fsde): auditoría, reproducción y diseño de FTIE (FTIE-0, FSDE-P0-02) | 0/0/1 | — | 7543 | 0 |
| `f4f0ad8` | feat(context): causas de P1-07 y tests asociados en L0 (FSDE incremento 6) | 0/3/1 | 0.33 | 7596 | 10.470 |
| `2734b71` | fix(attribution): detectar choque FOKER.md/foker.md en macOS y Windows | 2/0/0 | 1.00 | 7592 | 15.425 |
| `35b653e` | fix(map): no indexar checkouts Git anidados (FSDE-P0-01) | 1/1/1 | 0.50 | 7500 | 5115 |
| `845cd2f` | docs(fsde): fases 0 y 1 del Foker Self-Development Engine | 0/0/5 | — | 7589 | 0 |
| `496a2af` | test(mcp): esperar al servidor antes de borrar el temporal (EBUSY en Windows) | 1/0/0 | 1.00 | 7548 | 1807 |
| `f8b2a43` | fix(map): aristas de imports relativos en Windows | 0/1/1 | 0.00 | 7588 | 4272 |
| `2712d20` | feat(engine): gate dependency-security en tareas y check integrado | 2/0/2 | 0.50 | 7585 | 7882 |
| `5e923d9` | test(policy): sin optional chain inseguro | 1/0/0 | 1.00 | 7593 | 5975 |
| `7d08f23` | style(schemas): ordenar exports | 1/0/0 | 1.00 | 4066 | 304 |
| `fae03a8` | fix(path): un glob de --scope ya no falla en Windows (os error 123) | 1/1/0 | 0.00 | 7582 | 4115 |
| `7da73fc` | ci: ejecuta los tests en CI y compila/prueba Windows ARM64 sin publicarlo | 3/0/1 | 0.67 | 2930 | 4095 |
| `bfca7de` | fix(gate): el baseline ignora .next, .turbo, coverage, dist y next-env.d.ts; versión 0.1.2 | 2/0/0 | 0.00 | 2973 | 12.310 |
| `59849ef` | chore: versión 0.1.1 | 1/0/0 | 0.00 | 7593 | 10.544 |
| `caa51b6` | fix: gate ignora cachés de build, alcance con árbol nuevo, hook por token y errores MCP con campo | 4/0/0 | 0.00 | 7588 | 12.572 |
| `dcafb8b` | fix(release): el CLI se publica como @foker/cli | 3/0/0 | 0.00 | 7402 | 4505 |
| `215d2ce` | fix(release): paquetes nativos sin napi create-npm-dirs y pnpm 11.25.0 | 1/0/0 | 1.00 | 2819 | 2447 |
| `fe25306` | fix(ci): Node antes de pnpm y addon de Windows con cargo directo | 0/0/1 | — | 5168 | 0 |
| `75ffe51` | fix(release): incluye LICENSE en los tarballs de native-pack | 1/0/0 | 1.00 | 5134 | 2405 |
| `4bf79a9` | feat(release): soporte multiplataforma para la beta (macOS, Linux, Windows x64) | 2/0/0 | 1.00 | 3486 | 2443 |
| `129fee5` | chore(release): prepara 0.1.0-beta.0 y metadatos de publicación | 1/0/0 | 0.00 | 4665 | 10.426 |
| `495ab81` | feat(policy): integra perfil security estático | 4/0/0 | 0.50 | 7542 | 25.936 |
| `0285149` | feat(engine): shrinkToolCatalog derivado de caveman (FKR-108, ADR-040) | 1/0/1 | 1.00 | 7555 | 79 |
| `6827ace` | fix(plantilla): incluir los AGENTS.md y CLAUDE.md que genera Next.js 16 (FKR-107) | 1/0/0 | 0.00 | 2711 | 3218 |
| `e6929d6` | feat(engine): paquetes nombrados en el alcance derivado de task_begin (FKR-106, ADR-038) | 3/2/0 | 0.20 | 7560 | 20.566 |
| `6fe7821` | fix(engine): código de FKR-105 que faltaba en el commit anterior | 1/0/1 | 0.00 | 7595 | 6955 |
| `f9f5579` | fix(plantilla): CSP con unsafe-eval solo en desarrollo e ignorar tsbuildinfo (FKR-104) | 3/0/2 | 0.00 | 7586 | 3521 |
| `32f5bf5` | fix(scripts): pack-local conserva workspace:* en los manifiestos de las plantillas (FKR-103) | 2/0/0 | 1.00 | 2768 | 3668 |
| `8e90c30` | fix(cli): la plantilla conserva .gitignore al empaquetar y acepta un directorio con solo .git (FKR-102) | 4/0/1 | 0.00 | 7535 | 7871 |
| `4cad6a7` | feat(scripts): instalación local de Foker desde tarballs (FKR-100) | 2/0/1 | 1.00 | 3109 | 2219 |
| `da40d8d` | chore(bench): Fixture B en ~/.local/share/foker-bench/fixture-b (FKR-101) | 2/0/0 | 1.00 | 4616 | 3219 |
| `edea1ac` | wip(scripts): empaquetado local sin npm, incompleto y sin revisar (FKR-100) | 1/0/2 | 0.00 | 2978 | 1406 |
| `90d152b` | fix(cli): doctor sondea agy para Antigravity (FKR-099) | 2/0/0 | 1.00 | 7583 | 5630 |
| `99ed031` | feat(engine): alcance derivado con L1 de señal directa (D5, ADR-036, FKR-097) | 2/2/0 | 0.25 | 7593 | 12.684 |
| `f2e7c09` | fix(bench): aislar el home de la evaluación y endurecer la verificación de Fixture B (revisión Codex 3, FKR-014) | 2/0/0 | 0.50 | 4230 | 5961 |
| `e866db9` | feat(bench): verificador v2 y arnés de Fixture B por tarea (revisión Codex, FKR-014/015) | 1/0/3 | 0.00 | 4902 | 296 |
| `e873e7e` | feat(context): evaluador offline de Fixture B por configuración (FKR-014) | 0/0/3 | — | 7564 | 0 |
| `e46db7d` | refactor(context): extrae delivered_in_file de focal_eval a un módulo de ejemplos | 0/1/1 | 1.00 | 7588 | 2356 |
| `b5f1303` | feat(bench): generador determinista de ctx-gold de Fixture B (FKR-014) | 0/0/2 | — | 3444 | 0 |
| `18e1db0` | refactor(bench): exporta isOwnSource y diffEntries del minado de Fixture B | 1/0/0 | 1.00 | 6589 | 2062 |
| `e4de698` | feat(bench): minado determinista de candidatos de Fixture B según ADR-035 (FKR-014) | 0/0/2 | — | 7568 | 0 |
| `fc901d8` | fix(context): cota de tamaño con stat actual y cabecera explain exacta en goldFull (revisión Codex 2, ADR-034) | 2/2/0 | 0.50 | 5473 | 28.498 |
| `061845e` | fix(context): L2 completo sin barrels, tolerante a lecturas fallidas y con cota de tamaño (revisiones ADR-034) | 2/3/0 | 0.40 | 7562 | 31.249 |
| `c743ca0` | fix(context): focal_eval indenta también las líneas vacías del L2 compartido | 0/1/0 | 1.00 | 7596 | 2381 |
| `fafb0a4` | fix(context): cabecera OPEN completa con decoradores y focal_eval acotado por archivo (revisión Codex 2) | 0/2/0 | 1.00 | 7592 | 9024 |
| `5c55bec` | fix(context): vista focal solo sustituye a la degradación y corrige hallazgos de revisión (ADR-033) | 0/6/0 | 0.33 | 7590 | 32.000 |
| `01d63a6` | feat(context): evaluador focal_eval sobre ctx-gold de símbolos foker-self (ADR-033) | 0/0/1 | — | 7498 | 0 |
| `fdb7800` | feat(bench): ctx-gold de símbolos derivado del historial del repositorio (FKR-095) | 0/0/2 | — | 7593 | 0 |
| `e2d7192` | test(bench): rechazo por política con foker/** y raíz acotada al archivo | 1/0/0 | 0.00 | 7571 | 2127 |
| `68685f9` | fix(bench,engine): flow reproduce rechazos de begin y la raíz no deriva ** (revisión Codex) | 4/0/0 | 0.25 | 6651 | 8828 |
| `971f656` | fix(schemas): ContextPack admite params.inflection_folding (revisión Codex, ADR-032) | 2/0/0 | 0.50 | 7591 | 16.779 |
| `8a5873e` | test(engine): tipa reasons como tupla no vacía en derive-scope.test | 1/0/0 | 1.00 | 6455 | 676 |
| `338401d` | feat(bench): mide y clasifica el overhead fijo del anfitrión por llamada (FKR-092) | 1/0/2 | 0.00 | 7594 | 270 |
| `e0d67a3` | feat(context): plegado flexivo es/en en BM25 como parámetro interno, desactivado (ADR-032) | 0/4/0 | 0.25 | 7585 | 12.660 |
| `b7a7c45` | fix(engine): el alcance derivado antepone archivos con señal directa a hubs del grafo (ADR-032) | 2/0/0 | 0.50 | 7567 | 1663 |
| `4931135` | fix(context): TASK_SCOPE reparte una masa fija entre los archivos del alcance (ADR-032) | 0/2/0 | 0.00 | 7562 | 4059 |
| `4e4c8bb` | feat(bench): ctx-gold mide el flujo de foker_task_begin y diagnóstico de recall | 2/0/1 | 1.00 | 4103 | 5501 |
| `928280a` | refactor(engine): mueve deriveScopePaths de mcp a engine | 5/0/0 | 1.00 | 7589 | 8910 |
| `a9ad503` | fix(skills): restaura el encabezado Procedimiento que exige workflow_ref en foker-workflow | 0/0/1 | — | 2426 | 0 |
| `a8d8fae` | feat(context): compactación sin pérdida del render del pack (ADR-031 fase 1c) | 1/2/3 | 0.67 | 7595 | 16.346 |
| `e6e01ab` | feat(mcp): respuestas compactas de task_begin y checks (ADR-030) | 4/0/1 | 0.25 | 7566 | 23.271 |
| `e830636` | fix(benchmarks): checks ejecutables en contenedor (tmpfs exec y deps de pnpm 11) | 3/0/0 | 0.00 | 2115 | 8769 |
| `92fef5f` | fix(benchmarks): pnpm ejecutable en la imagen y tools MCP permitidas en el brazo Foker | 2/0/0 | 0.00 | 5491 | 6286 |
| `782c140` | fix: raíz MCP de Claude Code y salida truncada del arnés (smoke FKR-011) | 3/0/0 | 0.33 | 7572 | 3435 |
| `35beccc` | feat(benchmarks): ctx-gold con 60 casos y split calibración/validación (FKR-037) | 3/0/1 | 1.00 | 7535 | 8624 |
| `28d6055` | chore(benchmarks): fija claude-sonnet-5-5 y precios para el smoke (FKR-011) | 2/0/0 | 0.00 | 2998 | 5629 |
| `574abe9` | test(cli): ajustar tests a foker context --task y formato | 2/0/0 | 0.00 | 7576 | 3410 |
| `3154ed0` | docs: documentación del MVP y configuration.md generado (REQ-DOC-001) | 2/0/3 | 0.00 | 7585 | 2875 |
| `42e779a` | feat(cli): foker init en repositorios existentes (FKR-067) | 4/0/2 | 0.25 | 7573 | 4916 |
| `770c847` | feat(cli): foker doctor (FKR-069) | 2/0/2 | 0.50 | 7589 | 1306 |
| `7021427` | ci: nightly con matriz completa y rendimiento; política de seguridad (FKR-081, FKR-082) | 0/3/2 | 0.00 | 7594 | 9972 |
