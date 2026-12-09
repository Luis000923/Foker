# Línea base FSDE sobre `6efda28`

Generado por `scripts/bench-selfdev.ts`; no editar a mano. Tokens estimados con `bytes-lf/3.2@1`,
no medidos por el tokenizador de un anfitrión. Lectura e hipótesis: [ADR-047](../adr/ADR-047-foker-self-development-engine.md).

## Inventario del árbol

401 archivos, 663.493 tokens estimados. Duplicados exactos: 30 archivos, 14.046 tokens.

| Categoría | Archivos | Tokens |
|---|---:|---:|
| ts src | 93 | 164.479 |
| rust src | 34 | 112.157 |
| adr (docs) | 43 | 66.061 |
| docs | 27 | 66.049 |
| spec | 14 | 62.959 |
| otros | 67 | 53.602 |
| lockfiles | 2 | 43.106 |
| esquemas JSON | 14 | 36.940 |
| tests | 23 | 32.602 |
| adr (spec) | 25 | 15.234 |
| generado | 2 | 14.802 |
| templates/examples | 40 | 5345 |
| skills/roles | 16 | 4203 |
| binarios | 1 | 0 |

Instrucciones de agente versionadas: `AGENTS.md` no, `CLAUDE.md` no, `.mcp.json` no, `foker.config.yaml` no, `.codex/config.toml` no.

## Oráculo del historial (71 tareas, ≤ 6 archivos de código por commit)

| Métrica | Valor |
|---|---:|
| recall medio del pack | 0.32 |
| recall medio, oro TypeScript/JS | 0.41 |
| recall medio, oro Rust (17 tareas) | 0.00 |
| tokens medios del pack | 5480 |
| tokens medios de leer completos los archivos del oro | 6725 |
| tokens medios de leer completos los archivos del pack | 30.167 |

| Commit | Consulta | Oro (ts/rs/nuevo) | Recall | Pack | Oro completo |
|---|---|---|---:|---:|---:|
| `496a2af` | test(mcp): esperar al servidor antes de borrar el temporal (EBUSY en Windows) | 1/0/0 | 1.00 | 7567 | 1807 |
| `f8b2a43` | fix(map): aristas de imports relativos en Windows | 0/1/1 | 0.00 | 7580 | 4272 |
| `2712d20` | feat(engine): gate dependency-security en tareas y check integrado | 2/0/2 | 0.50 | 7590 | 7882 |
| `5e923d9` | test(policy): sin optional chain inseguro | 1/0/0 | 1.00 | 7594 | 5975 |
| `7d08f23` | style(schemas): ordenar exports | 1/0/0 | 1.00 | 3450 | 304 |
| `fae03a8` | fix(path): un glob de --scope ya no falla en Windows (os error 123) | 1/1/0 | 0.00 | 7565 | 4115 |
| `7da73fc` | ci: ejecuta los tests en CI y compila/prueba Windows ARM64 sin publicarlo | 3/0/1 | 0.67 | 2803 | 4095 |
| `bfca7de` | fix(gate): el baseline ignora .next, .turbo, coverage, dist y next-env.d.ts; versión 0.1.2 | 2/0/0 | 0.00 | 2927 | 12.310 |
| `59849ef` | chore: versión 0.1.1 | 1/0/0 | 0.00 | 3387 | 10.544 |
| `caa51b6` | fix: gate ignora cachés de build, alcance con árbol nuevo, hook por token y errores MCP con campo | 4/0/0 | 0.25 | 5711 | 12.572 |
| `dcafb8b` | fix(release): el CLI se publica como @foker/cli | 3/0/0 | 0.00 | 7391 | 4505 |
| `215d2ce` | fix(release): paquetes nativos sin napi create-npm-dirs y pnpm 11.25.0 | 1/0/0 | 1.00 | 2799 | 2447 |
| `fe25306` | fix(ci): Node antes de pnpm y addon de Windows con cargo directo | 0/0/1 | — | 5092 | 0 |
| `75ffe51` | fix(release): incluye LICENSE en los tarballs de native-pack | 1/0/0 | 1.00 | 5058 | 2405 |
| `4bf79a9` | feat(release): soporte multiplataforma para la beta (macOS, Linux, Windows x64) | 2/0/0 | 1.00 | 2314 | 2443 |
| `129fee5` | chore(release): prepara 0.1.0-beta.0 y metadatos de publicación | 1/0/0 | 0.00 | 3516 | 10.426 |
| `495ab81` | feat(policy): integra perfil security estático | 4/0/0 | 0.50 | 7549 | 25.936 |
| `0285149` | feat(engine): shrinkToolCatalog derivado de caveman (FKR-108, ADR-040) | 1/0/1 | 1.00 | 7533 | 79 |
| `6827ace` | fix(plantilla): incluir los AGENTS.md y CLAUDE.md que genera Next.js 16 (FKR-107) | 1/0/0 | 0.00 | 2647 | 3218 |
| `e6929d6` | feat(engine): paquetes nombrados en el alcance derivado de task_begin (FKR-106, ADR-038) | 3/2/0 | 0.20 | 7300 | 20.566 |
| `6fe7821` | fix(engine): código de FKR-105 que faltaba en el commit anterior | 1/0/1 | 0.00 | 5771 | 6955 |
| `f9f5579` | fix(plantilla): CSP con unsafe-eval solo en desarrollo e ignorar tsbuildinfo (FKR-104) | 3/0/2 | 0.00 | 6683 | 3521 |
| `32f5bf5` | fix(scripts): pack-local conserva workspace:* en los manifiestos de las plantillas (FKR-103) | 2/0/0 | 1.00 | 2686 | 3668 |
| `8e90c30` | fix(cli): la plantilla conserva .gitignore al empaquetar y acepta un directorio con solo .git (FKR-102) | 4/0/1 | 0.00 | 7533 | 7871 |
| `4cad6a7` | feat(scripts): instalación local de Foker desde tarballs (FKR-100) | 2/0/1 | 1.00 | 3197 | 2219 |
| `da40d8d` | chore(bench): Fixture B en ~/.local/share/foker-bench/fixture-b (FKR-101) | 2/0/0 | 1.00 | 4578 | 3219 |
| `edea1ac` | wip(scripts): empaquetado local sin npm, incompleto y sin revisar (FKR-100) | 1/0/2 | 0.00 | 2964 | 1406 |
| `90d152b` | fix(cli): doctor sondea agy para Antigravity (FKR-099) | 2/0/0 | 1.00 | 7584 | 5630 |
| `99ed031` | feat(engine): alcance derivado con L1 de señal directa (D5, ADR-036, FKR-097) | 2/2/0 | 0.25 | 7357 | 12.684 |
| `f2e7c09` | fix(bench): aislar el home de la evaluación y endurecer la verificación de Fixture B (revisión Codex 3, FKR-014) | 2/0/0 | 0.50 | 4381 | 5961 |
| `e866db9` | feat(bench): verificador v2 y arnés de Fixture B por tarea (revisión Codex, FKR-014/015) | 1/0/3 | 0.00 | 4932 | 296 |
| `e873e7e` | feat(context): evaluador offline de Fixture B por configuración (FKR-014) | 0/0/3 | — | 6345 | 0 |
| `e46db7d` | refactor(context): extrae delivered_in_file de focal_eval a un módulo de ejemplos | 0/1/1 | 0.00 | 6652 | 2356 |
| `b5f1303` | feat(bench): generador determinista de ctx-gold de Fixture B (FKR-014) | 0/0/2 | — | 3820 | 0 |
| `18e1db0` | refactor(bench): exporta isOwnSource y diffEntries del minado de Fixture B | 1/0/0 | 0.00 | 6516 | 2062 |
| `e4de698` | feat(bench): minado determinista de candidatos de Fixture B según ADR-035 (FKR-014) | 0/0/2 | — | 7473 | 0 |
| `fc901d8` | fix(context): cota de tamaño con stat actual y cabecera explain exacta en goldFull (revisión Codex 2, ADR-034) | 2/2/0 | 0.25 | 5439 | 28.498 |
| `061845e` | fix(context): L2 completo sin barrels, tolerante a lecturas fallidas y con cota de tamaño (revisiones ADR-034) | 2/3/0 | 0.20 | 7262 | 31.249 |
| `c743ca0` | fix(context): focal_eval indenta también las líneas vacías del L2 compartido | 0/1/0 | 0.00 | 5689 | 2381 |
| `fafb0a4` | fix(context): cabecera OPEN completa con decoradores y focal_eval acotado por archivo (revisión Codex 2) | 0/2/0 | 0.00 | 6589 | 9024 |
| `5c55bec` | fix(context): vista focal solo sustituye a la degradación y corrige hallazgos de revisión (ADR-033) | 0/6/0 | 0.00 | 6527 | 32.000 |
| `01d63a6` | feat(context): evaluador focal_eval sobre ctx-gold de símbolos foker-self (ADR-033) | 0/0/1 | — | 5431 | 0 |
| `fdb7800` | feat(bench): ctx-gold de símbolos derivado del historial del repositorio (FKR-095) | 0/0/2 | — | 5775 | 0 |
| `e2d7192` | test(bench): rechazo por política con foker/** y raíz acotada al archivo | 1/0/0 | 0.00 | 7387 | 2127 |
| `68685f9` | fix(bench,engine): flow reproduce rechazos de begin y la raíz no deriva ** (revisión Codex) | 4/0/0 | 0.25 | 7002 | 8828 |
| `971f656` | fix(schemas): ContextPack admite params.inflection_folding (revisión Codex, ADR-032) | 2/0/0 | 0.00 | 6204 | 16.779 |
| `8a5873e` | test(engine): tipa reasons como tupla no vacía en derive-scope.test | 1/0/0 | 1.00 | 6204 | 676 |
| `338401d` | feat(bench): mide y clasifica el overhead fijo del anfitrión por llamada (FKR-092) | 1/0/2 | 0.00 | 7196 | 270 |
| `e0d67a3` | feat(context): plegado flexivo es/en en BM25 como parámetro interno, desactivado (ADR-032) | 0/4/0 | 0.00 | 4953 | 12.660 |
| `b7a7c45` | fix(engine): el alcance derivado antepone archivos con señal directa a hubs del grafo (ADR-032) | 2/0/0 | 0.50 | 5444 | 1663 |
| `4931135` | fix(context): TASK_SCOPE reparte una masa fija entre los archivos del alcance (ADR-032) | 0/2/0 | 0.00 | 6696 | 4059 |
| `4e4c8bb` | feat(bench): ctx-gold mide el flujo de foker_task_begin y diagnóstico de recall | 2/0/1 | 1.00 | 6627 | 5501 |
| `928280a` | refactor(engine): mueve deriveScopePaths de mcp a engine | 5/0/0 | 0.80 | 7180 | 8910 |
| `a9ad503` | fix(skills): restaura el encabezado Procedimiento que exige workflow_ref en foker-workflow | 0/0/1 | — | 2379 | 0 |
| `a8d8fae` | feat(context): compactación sin pérdida del render del pack (ADR-031 fase 1c) | 1/2/3 | 0.00 | 4967 | 16.346 |
| `e6e01ab` | feat(mcp): respuestas compactas de task_begin y checks (ADR-030) | 4/0/1 | 0.25 | 7540 | 23.271 |
| `e830636` | fix(benchmarks): checks ejecutables en contenedor (tmpfs exec y deps de pnpm 11) | 3/0/0 | 0.00 | 2104 | 8769 |
| `92fef5f` | fix(benchmarks): pnpm ejecutable en la imagen y tools MCP permitidas en el brazo Foker | 2/0/0 | 0.00 | 7586 | 6286 |
| `782c140` | fix: raíz MCP de Claude Code y salida truncada del arnés (smoke FKR-011) | 3/0/0 | 0.33 | 7583 | 3435 |
| `35beccc` | feat(benchmarks): ctx-gold con 60 casos y split calibración/validación (FKR-037) | 3/0/1 | 1.00 | 6488 | 8624 |
| `28d6055` | chore(benchmarks): fija claude-sonnet-5-5 y precios para el smoke (FKR-011) | 2/0/0 | 0.00 | 4476 | 5629 |
| `574abe9` | test(cli): ajustar tests a foker context --task y formato | 2/0/0 | 0.00 | 6521 | 3410 |
| `3154ed0` | docs: documentación del MVP y configuration.md generado (REQ-DOC-001) | 2/0/3 | 0.00 | 6848 | 2875 |
| `42e779a` | feat(cli): foker init en repositorios existentes (FKR-067) | 4/0/2 | 0.00 | 7596 | 4916 |
| `770c847` | feat(cli): foker doctor (FKR-069) | 2/0/2 | 0.00 | 7588 | 1306 |
| `7021427` | ci: nightly con matriz completa y rendimiento; política de seguridad (FKR-081, FKR-082) | 0/3/2 | 0.00 | 5667 | 9972 |
| `ca00266` | feat(map): motor con refresco incremental y comprobación de frescura (FKR-027) | 0/2/3 | 0.00 | 2099 | 8389 |
| `594335b` | feat(map): persistencia atómica, lock y recuperación de mapas corruptos (FKR-026) | 0/3/2 | 0.00 | 2166 | 12.003 |
| `c89a716` | fix(map): normalizar rutas verbatim de Windows en la resolución | 0/1/0 | 0.00 | 2097 | 3733 |
| `7a6bb9b` | ci: release dry-run del addon en 6 targets con smoke test nativo (FKR-006) | 0/0/1 | — | 1391 | 0 |
| `8541130` | feat(repo): verificar el grafo de dependencias entre módulos (FKR-003) | 1/0/2 | 1.00 | 515 | 162 |
