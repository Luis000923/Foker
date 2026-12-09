# FTIE-1 · Candidate Snapshot y Manifest Engine

Primera etapa de [FTIE](ftie.md) ([ADR-048](../adr/ADR-048-ftie-integridad-transaccional.md)).
Implementa la identidad verificable del contenido candidato:

- El código vive en `packages/engine/src/integrity/`.
- El contrato es `candidate-manifest/v1`, en `packages/schemas/schemas/candidate-manifest.schema.json`.
- El comando es `foker snapshot`.

**No** implementa evidencia sellada, autorización, firmas, commits ni atestaciones (FTIE-2 a FTIE-7).
Ningún defecto de FSDE-P0-02 queda corregido: estas son las primitivas que lo harán posible.

## Qué identifica

`captureCandidate(root, options)` devuelve tres cosas:

- **El árbol candidato** (`candidate_tree`): el oid Git del árbol que se pretende commitear.
- **El manifiesto** (`foker.manifest/1`):
  - una entrada por ruta (presente o borrada respecto del baseline), con tipo, estado, modo, tamaño,
    SHA-256 de los bytes y oid Git;
  - una cabecera que vincula `repo_id`, `worktree_id`, HEAD (commit y ref), baseline, árbol, digest
    del alcance, contadores y los digests de entradas y avisos.
  - `manifest_digest` = SHA-256 del JSON canónico de la cabecera.
- **Las entradas externas** (`foker.inputs/1`): lo que puede influir en los checks sin formar parte
  del árbol. Tienen su propio digest para que un cambio externo no se confunda con un cambio de
  contenido.

Formato:

- JSON canónico: claves por bytes UTF-8, sin espacios, solo enteros seguros, strings bien formados
  (`canonical.ts`).
- Rutas: bytes UTF-8 tal como los da Git con `-z`, sin normalización Unicode. Una ruta no UTF-8 hace
  fallar la captura.
- Orden: por bytes. Entradas y avisos se serializan como líneas canónicas terminadas en `\n`.
- Hash: SHA-256 de `node:crypto`, sin dependencias nuevas. El oid se calcula con el formato de objetos
  del repo (`sha1` o `sha256`).

## Cómo se construye el árbol

1. Se listan los archivos con `ls-files -z -s` (rastreados) y `ls-files -z --others --exclude-standard`
   (no rastreados no ignorados).
2. Cada archivo se lee con `O_NOFOLLOW`. Antes, se comprueba con `lstat` sin seguir enlaces que ningún
   componente padre de la ruta sea un symlink. Si cambian el tamaño o el ctime durante la lectura, se
   relee.
3. Foker calcula el SHA-256 y el oid Git de los bytes crudos.
4. Los blobs que faltan se escriben con `git hash-object -w --no-filters`. El oid devuelto debe ser el
   calculado; si no coincide, es un cambio concurrente.
5. El árbol se escribe en un índice temporal **nuevo**: `update-index -z --index-info` y `write-tree`
   con `GIT_INDEX_FILE` en el directorio Git del worktree.
6. Segunda pasada de verificación:
   - relee el contenido (no los timestamps) de cada entrada;
   - comprueba que las rutas ausentes siguen ausentes;
   - comprueba que HEAD, la ref, el índice real y el listado no han cambiado.
7. Si algo difiere, la captura se repite (2 reintentos por defecto). Si sigue difiriendo, falla con
   `FKR-MAP-001`.

### Por qué no `git add -A`

`git add` ejecuta filtros clean configurables (código externo) y reutiliza la caché de estado del
índice, que se basa en timestamps. FTIE-1 hashea siempre los bytes. Además, todos los comandos Git de
la captura usan:

- `core.fsmonitor=false`, porque el fsmonitor ejecutaría un proceso configurable;
- `core.untrackedCache=false`;
- `GIT_OPTIONAL_LOCKS=0`, para que ningún comando reescriba el índice real.

### El staging de la persona

- No se lee para obtener contenido ni se escribe. Las pruebas comprueban que el hash y el mtime del
  índice real no cambian y que el staging parcial sigue intacto.
- Si el contenido staged difiere del working tree, manda el working tree.

### Filtros, atributos y fin de línea

El árbol candidato contiene exactamente los bytes validados. Si `git add` hubiera guardado otros
bytes, la diferencia queda registrada como aviso; nunca pasa desapercibida.

| Aviso | Condición |
|---|---|
| `eol_normalization` | `text` (set, auto o implícito por `eol` o `core.autocrlf`), contenido con CRLF y no binario según la heurística de Git (NUL en los primeros 8000 bytes) |
| `filter_attribute` | `filter` declarado, aunque el driver no esté configurado |
| `working_tree_encoding` | `working-tree-encoding` declarado |
| `filemode_ignored` | `core.filemode=false` y el bit de ejecución del disco difiere del modo usado |

La política sobre estos avisos (bloquear o exigir confirmación) es de FTIE-2 y FTIE-4. Los repos que
dependen de filtros clean (LFS) quedan **fuera de las garantías**: su árbol candidato contendría los
bytes del working tree, no los punteros LFS.

### Cobertura por tipo

| Caso | Tratamiento |
|---|---|
| Rastreado, no rastreado no ignorado | Entrada `file`, con el modo derivado del bit `S_IXUSR` |
| Staged y no staged | Manda el working tree |
| Añadido | `status: added`, `base: null` |
| Eliminado | `status: deleted`, sin hash, con `base` |
| Renombrado | Borrado más alta. Si el oid es idéntico, `renamed_from` (determinista) |
| Binario | Bytes crudos |
| Permisos | `mode` 100644 o 100755 frente a `base.mode` |
| Symlink | `120000`. Se hashea el destino como texto y nunca se sigue |
| Directorio sustituido por symlink | Las rutas bajo él cuentan como borradas (`beyond_symlink` si estaban listadas) y nunca se lee a través de él |
| Submódulo | `160000` con el commit del HEAD del submódulo. `submodule_dirty` y `submodule_uninitialized` se registran como avisos; el contenido del submódulo no está cubierto |
| Repositorio anidado no registrado | `nested_repository`, excluido |
| FIFO, socket o dispositivo | `special_file`, excluido |
| Protegidos, configuración y lockfiles | Entradas normales; la clasificación de los protegidos está en la sección siguiente |

### Secretos

- Las rutas que cumplen `secret_globs` y **no** están rastreadas se excluyen del candidato
  (`secret_untracked_excluded`). No llegarían a un commit hecho por el commit gate.
- Las rastreadas quedan redactadas: sin SHA-256, sin oid, sin oid del baseline y con `redacted: true`.
  El hash de un secreto de baja entropía es atacable por fuerza bruta.
- Su contenido sigue vinculado de forma indirecta por `candidate_tree`. Un cambio en una ruta redactada
  cambia el árbol y por tanto el digest.
- En este repo hay 3 rutas redactadas: `.npmrc`, `packages/policy/src/secrets/index.ts` (por
  `**/secrets/**`) y `.env.example`.

## Baseline operativo, baseline confiable y R8

`classifyProtected(root, manifest, {globs, trusted, dirtyAtBegin, authorized})` separa cuatro
conceptos que el baseline de una tarea mezcla:

| Concepto | Qué es | Representación |
|---|---|---|
| Baseline operativo | HEAD y archivos sucios en `begin`; mide el delta de la tarea | `header.baseline`, `status` |
| Baseline confiable | Commit que la persona designa: rama protegida, commit autorizado y, desde FTIE-4, commit con atestación verificada. **Por defecto ninguno** | parámetro `trusted` |
| Pendiente de autorización | Contenido protegido distinto del confiable | `pending_before_begin` (sucio en `begin`), `pending_task`, `deleted_pending` |
| Previamente autorizado | SHA-256 de una autorización aportada por quien llama (en FTIE-3, la aprobación firmada) | `authorized` |

Una entrada redactada nunca se clasifica como confiable.

R8 **no está corregido**: policy todavía calcula el delta contra la instantánea de `begin`. La
corrección exige que el policy gate use esta clasificación con un baseline confiable. Se integra en
FTIE-2, en el gate, y en FTIE-4, en la aprobación, y debe demostrarse invirtiendo R8 en
`scripts/ftie-repro.ts`.

## Entradas fuera del árbol

| Entrada | Tratamiento en FTIE-1 |
|---|---|
| Versión de Node, versión de Git, plataforma | Capturadas |
| Configuración de Git que cambia el contenido o el listado (`core.autocrlf`, `eol`, `filemode`, `symlinks`, `ignorecase`, `precomposeunicode`) y drivers `filter.*` | Valores capturados; los drivers, por digest |
| Fuentes de exclusión (`info/exclude`, `core.excludesfile`) | Solo digest, porque son archivos personales |
| Variables de `env_allowlist` | Nombre y digest del valor, nunca el valor |
| Archivos ignorados | Solo el número de entradas (`--directory`) |
| Archivos ignorados declarados (`declaredInputs`, p. ej. `dist/**`) | SHA-256 y tamaño, excluidos los secretos |
| Dependencias instaladas (`node_modules`), salidas de compilación (`target/`, `dist/`, addon nativo) | Fuera de las garantías salvo que se declaren. El modo snapshot aislado (FTIE-2) las reconstruye |
| Herramientas de compilación (pnpm, rustc, cargo) | No se ejecutan durante la captura. Sus versiones las registra FTIE-2 al ejecutar los checks |
| Configuración efectiva de checks y policy | Fuera del snapshot. Las vincula FTIE-2 (`config_digest`, `policy_digest`) |
| Configuración global de Git fuera de la lista | Fuera de las garantías |

`validation.inputs`, para declarar archivos ignorados en `foker.config.yaml`, se añade en FTIE-2 junto
con su uso en la evidencia. En FTIE-1, `declaredInputs` es un parámetro de la API.

## Concurrencia, interrupciones y TOCTOU

| Situación | Comportamiento | Prueba |
|---|---|---|
| Archivo modificado durante el hashing | Reintento; error tras agotar los reintentos | `integrity.test.ts` |
| Archivo borrado o reaparecido durante la captura | Reintento; las ausencias también se verifican | ídem |
| Symlink sustituido entre pasadas | Detectado por tipo y contenido | ídem |
| Índice real cambiado (`git add` concurrente) | Detectado por el hash del índice y el listado | ídem |
| HEAD o rama cambiados | Detectado | ídem |
| Índice temporal abandonado por una interrupción | Se elimina en la siguiente captura si el PID ya no existe en el host; los de procesos vivos se conservan | ídem |

**Límites:**

- La segunda pasada solo demuestra que el contenido era el mismo al principio y al final de la
  captura. Un proceso que cambia un archivo y lo restaura entre las dos pasadas no se detecta.
- La captura no protege el contenido **después** de terminar. Eso es TOCTOU frente a la validación
  (FTIE-2) y la aprobación (FTIE-4).
- Contra un proceso malicioso del mismo usuario (A3 a A5) la captura local no es una frontera: ese
  proceso también puede modificar el código de Foker. La comprobación de componentes padre y la
  lectura con `O_NOFOLLOW` tienen una ventana de carrera entre `lstat` y `open`.
- Los timestamps nunca sustituyen al hash: solo deciden si se relee un archivo durante la primera
  lectura.
- Los archivos se leen enteros en memoria: el pico de RSS crece con el archivo más grande (64 MiB
  medidos). El hashing en streaming queda para FTIE-6.

## Contratos y compatibilidad

- Esquema nuevo: `candidate-manifest/v1`, con `$defs` `header`, `entry`, `issue`, `inputs` y
  `protectedClass`. Se registra en `@foker/schemas` y sus tipos (`CandidateManifest`,
  `ManifestEntry`, `CandidateInputs`, `ProtectedClassification`) los genera el generador oficial.
- No cambian `task.schema.json`, los estados ni la evidencia v1. Ninguna evidencia legacy gana
  garantías.
- Consumidores revisados:
  - el CLI (`task`, `validate`) y MCP no leen el manifiesto;
  - `scripts/bench-selfdev*` y `scripts/fsde-*` no leen la evidencia de tareas.
  - El único cambio visible es el comando nuevo `foker snapshot`, documentado en `docs/cli.md`.
- `foker snapshot [--baseline REV] [--store] [--against sha256:…]`:
  - solo lee el worktree y el índice;
  - `--store` guarda el manifiesto en `.foker/objects/sha256/` (`wx`, nunca sobrescribe);
  - `--against` lo compara con uno guardado y sale con 1 si difiere.
  - Salida: 2 o 3 líneas, unos 62 tokens. En JSON, unos 202 tokens.

Un manifiesto guardado en `.foker/` es manipulable por quien pueda escribir ahí. `loadManifest` exige
que el contenido corresponda al digest pedido, así que la garantía depende de conservar ese digest
fuera de `.foker/`: en un recibo, una aprobación firmada o un trailer.

## Integración prevista con FTIE-2

- `submitTask` llamará a `captureCandidate` dentro del lock del worktree antes de los checks, y otra
  vez después.
  - Si `manifest_digest` o `candidate_tree` difieren, la evidencia sale `INVALIDATED`.
  - Con el modo snapshot, los checks se ejecutan en un worktree efímero creado a partir de
    `candidate_tree`.
- La evidencia v2 guardará `candidate_tree`, `manifest_digest`, `inputs.digest`, `issues_digest` y el
  manifiesto vía `storeManifest`. La telemetría irá aparte.
- `task verify` usará `compareManifests` para informar de qué rutas cambiaron, sin depender de
  `map_hash` (R6). Con eso queda resuelto P2-07.
- El policy gate usará `classifyProtected` con el baseline confiable configurado (R8). Los avisos
  `eol_normalization`, `filter_attribute` y `working_tree_encoding` bloquearán las operaciones
  protegidas hasta que la persona los resuelva.

## Pruebas

En `packages/engine/test/integrity.test.ts` (31 casos, repositorios temporales):

- **Primitivas:**
  - determinismo y coincidencia con `git add -A`;
  - cambio de un byte en Markdown, `AGENTS.md`, TOML, `Cargo.lock`, `pnpm-lock.yaml`, Rust y TS;
  - alta, borrado, renombrado y permisos;
  - symlinks, binarios, EOL y filtros, sin ejecutar filtros ni fsmonitor;
  - staging parcial, submódulos, worktrees, secretos y entradas ignoradas;
  - concurrencia (5 casos), sustitución de symlink, índices huérfanos;
  - manipulación del manifiesto y del almacén.
- **Regresión de primitivas (R1/R6, R2, R5, R8):** demuestran que la primitiva detecta o representa
  la condición. **No** demuestran que el defecto completo esté corregido, porque `approve`, `verify`,
  el commit y policy todavía no las usan. `scripts/ftie-repro.ts` sigue reproduciendo R1 a R9.

## Rendimiento

Resultados en [docs/benchmarks/ftie-1.md](../benchmarks/ftie-1.md).
