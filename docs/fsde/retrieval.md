# FSDE 2.6 · P1-07

## 6A · Auditoría y protocolo previo

Base 2de357c, tarea `tsk_01M9CHNDRF740263HAPGR0YAB2`. El checkout de la rama estaba limpio. El histórico versionado usa 200 commits desde 6efda28, no los 40 por defecto del script. Selecciona 71 asuntos no merge con 1–6 rutas de código modificadas. Sobre cada padre, 53 rutas nuevas quedan fuera del oro. Ocho consultas carecen de oro existente. Se promedian 63 recalls globales y 52 TS/JS, dando el mismo peso a cada tarea. Rust aparece en 17 tareas. Hay 107 rutas TS/JS y 38 Rust existentes, contando repeticiones entre tareas. Las 42 coincidencias son archivos. Una entrada L0 cuenta igual que una implementación completa. Se omite JSX del filtro histórico, aunque el parser lo admite.

El descubrimiento solo admite TS/JS. Con esos candidatos el máximo histórico aun con ranking perfecto es 0,7751 (media de gold_ts/(gold_ts+gold_rust) en las 63 tareas). El CLI produjo FKR-CTX-102 al anclar crates/foker-map/src/discover.rs. Para TypeScript, la consulta literal ask con 1000 tokens omitió bin.ts y su firma aunque project-map.json sí contiene bin.ts#ask. Tanto BM25 como las menciones naturales usan exportaciones. Es una pérdida posterior a la extracción. Estas pruebas distinguen dos mecanismos, pero no estiman qué fracción de las omisiones TS corresponde al segundo.

Un archivo cambiado aproxima implementación e incluye cambios incidentales. Un importador o test útil sin diff cuenta como falso positivo. Hay asuntos de release, estilo, WIP y títulos sin símbolo. No hay jueces independientes, niveles de relevancia, oro de fragmentos, llamadas extra ni latencias históricas. La muestra de un solo monorepo no estratifica lenguajes ni complejidad. Estas observaciones no demuestran fallos de Tree-sitter, imports, referencias, dependencias indirectas o frescura. Se conserva v1 byte a byte.

### 6A bis · Causas en las 63 tareas de v1

`scripts/bench-selfdev-causes.ts` repite la selección de tareas de v1 y clasifica las 103 omisiones
del pack por defecto. Resultado en [v3](../benchmarks/retrieval-v3.md):

- 38 son Rust no indexado.
- 34 quedan fuera del top-20 incluso con 16k.
- 28 se cortan en el ranking.
- 3 se recuperan subiendo el presupuesto.

35 no comparten ningún término con el asunto, lo que es un límite del oráculo. 24 son tests, y en 21
de ellos el pack ya contenía el archivo probado: falta la relación código → test. El presupuesto no
es la causa (8k → 16k: +0,020). Frontera sin Rust ni historial: 0,748 TS/JS y 0,766 global.
Descartados por la evidencia: imports mal resueltos y fallos de extracción (las aristas test →
archivo existen y están resueltas en todos los casos inspeccionados).

## Protocolo v2

Casos, unidades, grados, splits y presupuestos en bench/retrieval-v2/cases.json. Se fijaron antes de modificar producción. La calibración usa una porción de CLI. Evaluación sobre integrations y el monorepo congelado; consultas y archivos objetivo distintos de calibración. Mismo proyecto de origen, muestra intencional pequeña, sin inferencia poblacional. El oro manual exige localizar una declaración o una línea de uso concreta; grado 2 para definición, 1 para consumidor. Las métricas de archivo, nombre de símbolo y evidencia textual se calculan por separado. Un archivo puede acertar sin aportar la firma. La identificación de evidencia en un pack exige el marcador en el bloque de su archivo. Los marcadores identifican líneas, no cuerpos completos. Los 500 tokens quedan fuera del contrato público de Context Pack; se registra rechazo para ese brazo y se evalúan las vías alternativas al mismo presupuesto.

Hipótesis de intervención: para una petición que solo contiene un nombre y tiene una única declaración elegible, una firma localizable evitará perder declaraciones privadas y transportar módulos incidentales. Ante ambigüedad o requisitos explícitos, conservar la recuperación general. Comparar v1 antes/después a parámetros idénticos, sin integrar si cae su recall. En v2 exigir mejora de evidencia por token en calibración, luego abrir evaluación sin retocar parámetros.

## 6B–6E · Decisiones y checkpoints

- **6B.** La firma y el rango de ask existen en el mapa. Se reutiliza la gramática TS/JS. Rust requiere otra fuente de candidatos. El brazo A muestra qué se puede hacer mediante búsqueda nativa local. Añadir Rust al esquema del mapa como si tuviera imports y símbolos confirmados falsearía el contrato. La indexación incremental existente conserva hashes y caché de parseo.
- **6C.** El motor general ya tokeniza identificadores, expande vocabulario ES/EN, combina BM25 con menciones, scope y cambios locales, usa PageRank personalizado y ajusta el peso de los tests. Los campos BM25 se construyen desde rutas, firmas y docs exportados. Privados y consumidores pueden quedar sin señal directa. Evaluamos índices invertidos y TF-IDF como alternativas al barrido; el arnés C pondera términos por frecuencia documental y normaliza camelCase/snake_case. El índice de postings persistente queda pendiente de un perfil con muchas consultas calientes.
- **6D.** Una petición literal y única puede resolverse con la firma AST, incluida una privada. Se respeta la elegibilidad del ranking, se descartan identificadores ambiguos y se conserva el PPR del archivo en la traza. Una skill, un scope, anclas, requisitos, una intención explícita o cambios indexados mantienen el comportamiento general. El grafo existente distingue imports, exports, uses_symbol, consumidores y tipos. Los tests asociados se infieren por clase de archivo y dependencia. La asociación funcional con configuraciones o contratos CLI/MCP sin arista comprobada sigue siendo heurística. E ensaya fusión recíproca con constante 60 de hasta 128 pares por lista, 8 archivos semilla como máximo y un salto de consumidores. Recorre la lista de aristas una vez; no recurre ni materializa caminos. E necesita el corpus de líneas en memoria. No se incorporó al producto a partir de seis consultas.
- **6E.** Localizar una declaración única reserva el coste de las secciones obligatorias más una firma y su referencia. Si la entrada no cabe se usa el asignador general. El resto del motor ya reserva anclas y degrada archivo completo, focos, firmas y contornos bajo presupuesto. La vista exacta usa la envoltura de datos L1, id cualificado, rango base cero semiabierto con columnas en bytes y hash BLAKE3 del archivo en el mapa. El recibo diferencial usa el texto renderizado, que incluye esa versión. Dos archivos distintos o dos versiones no se deduplican solo por tener la misma firma. En calibración, cada presupuesto válido pasa de 0/1 con 199 tokens a 1/1 con 130.
- **Intención y transporte.** Con un archivo y rango ya conocidos, leer ese rango tras comprobar la versión; con una ruta Rust o configuración fuera del mapa, usar la búsqueda nativa autorizada. Con un identificador TS/JS único, la consulta de símbolos o la vista nueva basta para localizarlo. Para comprender un módulo o arquitectura, usar mapa y firmas; para dependencias, consumidores y tests, anclar el módulo e inspeccionar las aristas. Implementación, corrección y refactor requieren ampliar al foco o cuerpo exacto. Seguridad requiere leer los contratos y los controles exactos. No se infiere una auditoría a partir de una sola palabra. Para contexto ya entregado se reutiliza el recibo observable de la tarea. El mecanismo CLI/MCP de 2.5 sigue decidiendo el transporte de checks/logs con sus costes y permisos; las elecciones nativa/mapa anteriores son una política de uso del anfitrión. La selección firma/pack sí se ejecuta dentro del motor compartido por CLI y MCP.
- **Optimización.** En la vía literal, cobertura = una definición única, dependencias necesarias para localizarla = cero. Se elige la representación suficiente de menor coste ensayada que además conserva versión y rango. Para tareas generales se mantiene la selección greedy existente. Fusión, slicing interprocedimental, MMR, historial como señal y nuevas relaciones de configuración requerirían evaluación independiente antes de fijar pesos. La traza general aún recorre el grafo durante el ranking incluso para una consulta literal. La mejora medida afecta a selección y entrega.

- **6D bis · Tests asociados (v3).** Protocolo y criterios en `bench/retrieval-v3/protocol.json`,
  declarados antes del cambio. La selección cita en L0, con `TEST_OF`, hasta 3 tests con arista
  confirmada hacia los 8 primeros archivos incluidos con señal. Se calibró en la mitad `cal`
  (paridad del hash) y se evaluó una vez en `eval`: TS/JS 0,482 → 0,518, global 0,390 → 0,412, con
  +0,5 % de tokens. Desviación declarada: el agregado de 63 tareas de la primera variante se vio
  antes de separar los splits; los parámetros finales se eligieron solo con `cal`. Toda la ganancia
  viene de referencias L0; el recall L1+ no cambia.

## 6F · Medición, seguridad y reproducción

A usa rg con una disyunción literal de las palabras de la consulta y orden de ruta. B/F ejecutan el CLI histórico/final en el mismo árbol limpio. C usa coincidencias por línea ponderadas por frecuencia documental. D recupera la primera línea de las declaraciones AST nombradas por la consulta. E fusiona C/D y bonifica consumidores. Las líneas en A/C/D/E se cobran con ruta, número y texto; B/F cobran el pack renderizado con envolturas. Los grados se usan solo al evaluar. K=3 por archivos únicos. Recall de definición exige evidencia textual de la declaración. Recall de fragmento incluye consumidores. Tokens marcados es una cota inferior que solo cuenta el marcador verificable. Repetición cuenta líneas no vacías idénticas del mismo archivo; no detecta redundancia semántica. Se excluyen transporte, planificación del agente, tool catalog y facturación. Los prototipos de líneas solo operan sobre el archivo Git congelado. No son herramientas de lectura para checkouts arbitrarios.

Reproducir con Linux, Git, rg, Python con tarfile data filter y los dos CLI compilados. Desde la raíz final, BASE_CLI debe apuntar al dist compilado en un checkout independiente de 2de357c con su propio addon.

```sh
python3 scripts/bench-retrieval.py --cli "$BASE_CLI" --arms B --out /tmp/B.json
python3 scripts/bench-retrieval.py --arms F --splits cal --out /tmp/cal.json
python3 scripts/bench-retrieval.py --arms ACDE --out /tmp/ACDE.json
python3 scripts/bench-retrieval.py --arms F --out /tmp/F.json
pnpm bench:selfdev --ref 6efda28 --commits 200 --json /tmp/v1.json
cargo test -p foker-context --offline
node scripts/bench-selfdev-causes.ts --json /tmp/causes.json
node scripts/fsde-isolation.mjs
```

La regresión de Rust cubre el test asociado por arista (y que falla sin el mecanismo), firma privada, ambigüedad, prioridad del ancla, recibo repetido e invalidación tras cambiar el cuerpo. La recuperación nueva no abre rutas a partir de texto de consulta, no añade una caché ni ejecuta contenido indexado. Solo utiliza candidatos elegibles del mapa y el escape de render existente. P0-01 pasó con checkout vinculado, repositorio anidado, submódulo y symlink del fixture. El hash identifica una instantánea. Persisten los límites del refresco general por tamaño/mtime, de las carreras entre indexación y lectura y de la confianza en el índice local; comprobar bytes al consumir la referencia en un archivo mutable. La evidencia no cubre índices manipulados deliberadamente, todos los grafos adversarios ni todas las plataformas.

Resultados y curvas en [el informe comparativo](../benchmarks/retrieval-v2.md). Dogfooding con el perfil default y LOG-0034 para typecheck, recuperado mediante log. Localizar commit y árbol con `git log -1 --format='%H %T' --fixed-strings --grep=tsk_01M9CHNDRF740263HAPGR0YAB2`. Recibo local posterior al commit en `.foker/runs/fsde-2.6-recovery.md`. P1-07 sigue abierto: v1 sube a 0,355 global y 0,463 TS/JS, aún lejos de 0,80/0,85. Las causas restantes, de mayor a menor, son Rust sin indexar (38), concentradores en PPR y el límite del oráculo (35 sin término común). Se conservan P2-06, P2-07, P3-02 y P3-03. La próxima decisión es validar el prototipo de líneas sobre proyectos independientes con juicios de utilidad por tarea. Este incremento termina en la evaluación local.
