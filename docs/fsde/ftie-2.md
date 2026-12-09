# FTIE-2 · Validation Transaction y Sealed Evidence Engine

Tarea `tsk_01M9DBR32HF36F7GWPMV3HFRHR`, base `d585300` (FTIE-1 en `adbec20`, P3-04 en `d585300`).
Diseño de partida: [ftie.md](ftie.md) §5.3–5.4 y [ADR-048](../adr/ADR-048-ftie-integridad-transaccional.md).
Esta página documenta lo implementado, dónde se aparta del diseño, qué garantiza cada modo y qué sigue
abierto. **FSDE-P0-02 sigue abierto**: FTIE-2 no toca `approve`, `unblock`, `trust` ni el commit.

Código:

- `packages/engine/src/tasks/transaction.ts`: transacción, `submitTask` y `verifyTask`.
- `packages/engine/src/integrity/environment.ts`: Snapshot Validation Environment.
- `packages/engine/src/integrity/evidence.ts`: evidencia sellada y persistencia.
- `packages/schemas/schemas/evidence-v2.schema.json`: contrato versionado.

Pruebas: `packages/engine/test/transaction.test.ts` (26 casos). Benchmark:
[../benchmarks/ftie-2.md](../benchmarks/ftie-2.md).

## 1. Validation Transaction Engine

`task submit` ejecuta, dentro del lock de validación del worktree (`.foker/validate.lock`):

1. **Recuperación.** Si la tarea quedó en `VALIDATING` y nadie tiene el lock, una validación anterior se
   interrumpió. Pasa a `RUNNING` con el evento `validation_interrupted` y nunca se completa.
2. **Captura previa** con FTIE-1 (`captureCandidate`): árbol de bytes crudos, manifiesto SHA-256 y
   entradas declaradas. El manifiesto se guarda direccionado por contenido en `.foker/objects`.
   - Si la captura falla (repositorio inconsistente, archivo ilegible, límite superado), la validación
     **falla cerrada**: `BLOCKED` con `FKR-VAL-006` y `integrity.status: identity_unavailable`. No se
     ejecuta ningún check sin identidad del contenido.
3. **Entorno de evaluación.** En modo `snapshot`, materializa el árbol (§2), copia el baseline de la
   tarea y ejecuta `prepare`. En `in_place`, el working tree.
4. **Policy efectiva** (§6) y **R8**: clasifica las rutas protegidas y de aprobación frente al commit de
   `begin`.
5. **Gates y checks** sobre el entorno de evaluación.
6. **Comprobación posterior:**
   - verifica que el snapshot sigue teniendo los bytes del árbol (`verifySnapshot`);
   - vuelve a capturar el working tree.
   - Cualquier diferencia da `INVALIDATED`, con los motivos y las rutas.
7. **Sellado.** La evidencia v2 se guarda en una revisión nueva (§4). La v1 la referencia en
   `sealed{schema, ref, evidence_digest, result}` y el ledger encadena el hash de la v1.
8. **Transición.**
   - `INVALIDATED` devuelve la tarea a `RUNNING` (`evidence_invalidated`) sin consumir el intento.
     `next_action` es `fix_and_resubmit`.
   - Nunca se completa una validación incompleta, interrumpida o invalidada.

La evidencia vincula:

- **tarea y ejecución:** `task_id`, `attempt`, `revision` y `purpose` (`submit` o `verify`);
- **repositorio:** `repo_id`, `worktree_id` y `head`;
- **baseline:** `baseline{git_head, snapshot_hash}`;
- **candidato:** `candidate{tree, manifest_digest, inputs_digest, issues_digest, issues}` y
  `post{tree, manifest_digest}`;
- **configuración:** `policy{digest, floor_digest}`, `config{digest, commands_hash, source_sha256}`,
  `profile`, `skill` y `scope_digest`;
- **checks autorizados:** un `command_digest` por check (argv, cwd, parser, timeout, red y nombres de
  entorno; sin valores);
- **resultados:** gates y checks normalizados, y `result`;
- **entorno:** `environment` (nombres de variables y SHA-256 de sus valores, Node, Git, plataforma);
- **verificador:** `verifier{name, version, build_digest}`, con el SHA-256 de los módulos de tareas e
  integridad en ejecución.

## 2. Snapshot Validation Environment

### Mecanismo y justificación

- El árbol candidato se materializa en `os.tmpdir()/foker-snap-*` (modo 0700, **fuera** del repositorio):
  - con `ls-tree -r -z` y `cat-file --batch`: los bytes exactos de los objetos;
  - sin `checkout`, así que no se ejecutan filtros `smudge`/`clean`, `textconv`, hooks ni conversiones de
    EOL o `working-tree-encoding`. El test lo comprueba con un filtro trampa que no se dispara;
  - cada archivo se crea con `O_EXCL|O_NOFOLLOW`. Las rutas con `..`, `.git`, absolutas, barras inversas
    o NUL se rechazan;
  - los symlinks se crean como enlaces con el destino del blob. **Nunca se siguen** al materializar;
  - los gitlinks quedan como directorios vacíos.
- El snapshot lleva un repositorio Git propio:
  - creado con `init --template=`;
  - los objetos del original llegan por `objects/info/alternates`;
  - HEAD apunta al baseline y el índice es el árbol candidato;
  - configuración local con `core.hooksPath=/dev/null`, sin fsmonitor y `autocrlf=false`.
  - Los gates que consultan Git (diff contra el baseline, ignorados) dan lo mismo que en el working
    tree. Cada `git` dentro del snapshot corre con `GIT_CONFIG_GLOBAL=/dev/null` y
    `GIT_CONFIG_NOSYSTEM=1`.
- Tras materializar, `verifySnapshot` compara cada archivo con su oid. Una discrepancia aborta con
  `FKR-MAP-001`. Se repite después de los checks.
- Qué no se copia:
  - archivos ignorados ni sin seguimiento que no estén en el árbol (`.env`, credenciales,
    configuración personal, `node_modules`, `dist/`);
  - rutas no seguidas que casan con `secret_globs`: ya quedan fuera del árbol en FTIE-1.
- Qué no se toca: el índice de la persona y el working tree. Hay un test que compara hash y `mtime` de
  `.git/index` y el staging parcial antes y después.
  - Además, `git status` deja de refrescar el índice: `GIT_OPTIONAL_LOCKS=0` en todas las lecturas.
- Limpieza:
  - el directorio se borra en un `finally`;
  - antes se comprueba el marcador `.git/foker-snapshot.json` (id, pid y host) y el prefijo;
  - los huérfanos de procesos muertos se borran en la siguiente materialización.

**Desviación del diseño.** ftie.md §5.3 proponía `git worktree add --detach` en `.foker/tmp/`. Se descartó
por tres motivos:

- el checkout ejecutaría filtros y atributos;
- el worktree se registraría en el repositorio de la persona, y dejaría estado si el proceso muere;
- dentro de la raíz del proyecto, la resolución de módulos (`node_modules`, `pnpm-workspace.yaml`)
  podría subir al working tree real.

### Aislamiento de contenido frente a aislamiento de procesos

El snapshot da **aislamiento de contenido**: los checks leen exactamente los bytes del árbol candidato,
cambie lo que cambie el working tree. **No** da aislamiento de procesos:

- Los checks corren con el mismo usuario y el mismo entorno filtrado.
- Pueden leer y escribir fuera del snapshot: `$HOME`, el repositorio original, el store de pnpm, otros
  snapshots.
- Pueden seguir un symlink del árbol que apunte fuera.
- Pueden usar la red si el comando lo hace.

Un directorio temporal no es un sandbox. El aislamiento de procesos (usuario distinto, contenedor,
espacios de nombres, sistema de archivos de solo lectura) queda fuera de FTIE-2 y es requisito para el
nivel de garantía frente a un agente comprometido (§5).

## 3. Dependencias y entorno de ejecución

| Entrada | `in_place` | `snapshot` |
|---|---|---|
| `node_modules` | Las que haya en el working tree, **no identificadas** | `prepare` las instala desde el lockfile del árbol (`--offline --frozen-lockfile`). Los paquetes vienen del store de pnpm, direccionado por contenido y verificado contra la integridad del lockfile |
| Dependencias Rust | `~/.cargo/registry` y `target/` existentes | Igual: registro direccionado por versión y checksum de `Cargo.lock`. El `target/` solo se comparte si `pass_env` incluye `CARGO_TARGET_DIR` (huellas por mtime: **no** identificado) |
| Cachés de compilación (`*.tsbuildinfo`, `dist/`, `target/`) | Las del working tree, que pueden estar desfasadas (FSDE-P2-08) | Se generan en `prepare` desde el árbol. No hay cachés compartidas salvo `CARGO_TARGET_DIR` declarado |
| Binarios locales y toolchains (`node`, `pnpm`, `git`, `cargo`, `tsc`) | `PATH` del usuario | Igual. Versión de Node, Git y plataforma en `environment`. pnpm y cargo, sin identificar |
| Variables de entorno | `env_allowlist` | `env_allowlist` más `validation.isolation.pass_env`. La evidencia guarda nombre y SHA-256 del valor, nunca el valor |
| Archivos generados | Los presentes | Los genera `prepare`. Lo que crea fuera del árbol no entra en el delta de la tarea, aunque tenga nombre protegido. La telemetría lo registra (`snapshot/derived-outputs`) |
| Configuración ignorada declarada | Se lee si existe | No existe en el snapshot. Si un check la necesita, falla: **no** se copia en silencio |
| Servicios externos (red, registros, bases de datos) | Sin control | Sin control. `install` es `--offline`, pero un check puede usar la red |

Garantías por modo:

- **`in_place`.**
  - Cubre el contenido presente al principio y al final, con el lock. No cubre un cambio temporal
    restaurado antes del final (§5).
  - Dependencias, artefactos y configuración ignorada son entradas no identificadas.
  - Útil frente a errores y agentes cooperativos (A1, A2).
- **`snapshot`.**
  - El código y la configuración evaluados son exactamente el árbol sellado.
  - Las dependencias JavaScript se derivan del lockfile de ese árbol y de un store verificado.
  - Siguen sin identificar: toolchains, `CARGO_TARGET_DIR` compartido y servicios externos.
  - **No es reproducible de forma hermética** y no se presenta así.
- **Optimizaciones:** se midieron en el benchmark.
  - Se adopta solo el snapshot en tmpfs, que no cambia garantías.
  - Los hardlinks al store se descartan: no mejoran y un check podría alterar archivos compartidos.
  - Copiar `node_modules` o `dist/` del working tree está prohibido: es una entrada mutable no
    identificada.

## 4. Sealed Evidence v2

- **Contrato:** `evidence-v2.schema.json` (`foker.evidence/2`, `foker.telemetry/1`, `foker.seal/1`,
  `foker.verify/1`). Los tipos están generados en `@foker/schemas`.
- **Ubicación:** `.foker/runs/<task>/<attempt>/r<n>/`.
  - `r<n>` se reserva con `mkdir` exclusivo: cada ejecución (submit o verify) tiene su revisión y nunca
    se reutiliza.
  - Se escriben en orden `evidence.json` (parte estable), `telemetry.json` (variable) y `seal.json`
    (`evidence_digest`, `telemetry_digest`, `result`).
  - Cada archivo se escribe con `wx`, `O_NOFOLLOW`, modo 0600 y `fsync` del archivo y del directorio.
  - Una revisión sin `seal.json` es incompleta: `incompleteRevisions` la lista y `loadSealed` la
    rechaza.
- **Parte estable:**
  - todo lo de §1;
  - gates con hallazgos normalizados `{rule, code, file, line, severity}`, sin mensajes;
  - checks `{gate, check, command_digest, status, exit_code, findings_digest}`;
  - `integrity{status, reasons}`.
  - `evidence_digest` es el SHA-256 de su JSON canónico (claves ordenadas). La misma transacción sobre
    el mismo contenido da el mismo cuerpo, salvo `revision` (test).
- **Telemetría:** horas, duraciones por fase y por check, `output_tail`, mensajes de hallazgos,
  directorio del snapshot y tamaños.
  - Va enlazada por `evidence_digest` y sellada por `telemetry_digest`. No entra en la equivalencia.
- **No se pierde información de seguridad por estabilidad:**
  - los motivos de invalidación, los `issues` del manifiesto, las rutas protegidas con su clase y el
    estado de cada prepare están en la parte estable;
  - lo que sale de ella es solo lo que varía entre ejecuciones idénticas.
- **Historial:**
  - cada intento conserva su `evidence(.n).json` v1, enlazado en el ledger;
  - cada submit y cada verify tienen su revisión v2;
  - nada se sobrescribe.
- **Mutabilidad:** los archivos de `.foker/` **no son inmutables** frente a un proceso con permisos
  sobre ellos.
  - El sello y la cadena del ledger detectan una edición inconsistente: el test altera evidencia y
    telemetría.
  - No detectan una reescritura coherente de evidencia, sello, v1 y ledger. Eso exige un ancla fuera
    del alcance del agente: firma con presencia (FTIE-3) o verificador externo (FTIE-4).

## 5. Fixtures TOCTOU y fronteras de confianza

| Caso | `in_place` | `snapshot` | Prueba |
|---|---|---|---|
| Modificación durante un check (persiste) | `INVALIDATED` por la captura posterior | Los checks no la ven; `INVALIDATED` por la captura posterior | `un cambio en el working tree durante la validación…` |
| Modificación y restauración antes del final | **No se detecta**: el check vio otro contenido y pre = post. Da `COMPLETED` con un candidato que no pasa | El check ve el árbol sellado: `REJECTED` | `TOCTOU: sustitución temporal durante un check` (handshake determinista por archivos) |
| Sustitución temporal de la configuración | **No se detecta** si se restaura antes del final: mismo mecanismo que el caso anterior | Configuración leída del snapshot (`config.source_sha256`) | Sin fixture propio; deducido del caso anterior. La policy no puede bajar del baseline (§6, test) |
| Cambio de un archivo protegido | Durante: `INVALIDATED`. Antes de `begin`: R8 (§6) | Igual | `AGENTS.md` durante la validación; tests R8 |
| Cambio de dependencias | `node_modules` modificado: **no se detecta** (no identificado). `Cargo.toml` o lockfile: detectado como contenido | `node_modules` se reinstala del lockfile del árbol. Cambio de `Cargo.toml` en el snapshot: `snapshot_modified` | `detecta la modificación del snapshot por un proceso concurrente` |
| Modificación concurrente del snapshot | — | Archivos del árbol modificados, borrados o cambiados de tipo: `INVALIDATED`. Archivos nuevos: se cuentan, no invalidan. `node_modules`: no verificado | Ídem y unidad de `verifySnapshot` |
| Validación interrumpida | `VALIDATING` → `RUNNING` (`validation_interrupted`); revisión incompleta detectable | Igual | `una validación interrumpida…` |
| Dos validaciones a la vez | La segunda falla con lock activo; un lock de un pid muerto se recupera | Igual | Ídem |

Comparar hashes antes y después **no basta**: el caso de restauración lo demuestra. Lo que lo cierra es
evaluar una copia materializada y verificada del árbol, no el working tree.

**Componentes que deben quedar fuera del alcance de un agente comprometido** (A3–A5 de ftie.md §3). Con
el mismo usuario **ninguno lo está hoy**. Para que la garantía valga frente a A3–A5 hacen falta:

1. **El código del verificador** (Foker y sus dependencias). Hoy `verifier.build_digest` lo identifica,
   pero el agente puede reescribirlo.
2. **El entorno de evaluación.** El snapshot y su `node_modules` deberían ser de solo lectura para los
   checks, o pertenecer a otro usuario o contenedor.
3. **El store de dependencias**, para que `prepare` no pueda recibir paquetes alterados.
4. **La configuración protegida y el trust store** (`foker trust`), hoy escribibles por API (R7).
5. **La evidencia sellada y el ledger,** o al menos un ancla de ambos: firma con presencia humana
   (FTIE-3) o verificador en CI con firmantes en rama protegida (FTIE-4).
6. **La credencial de autorización**, con presencia física (FIDO2).

FTIE-2 deja la información necesaria (digests de contenido, configuración, comandos, entorno y
verificador) para que esos componentes, cuando existan, verifiquen sin confiar en el working tree.

## 6. Policy Engine y R8

Cuatro conceptos distintos:

- **Baseline operativo:** `baseline.json` de la tarea (hashes del working tree en `begin`, incluidos los
  archivos sucios). Sirve para el delta de la tarea.
- **Baseline confiable:** el commit `baseline.git_head`. Hasta FTIE-4 (atestaciones), es el único
  contenido con una revisión implícita.
  - Es una aproximación: un commit local tampoco está aprobado criptográficamente.
- **Cambios pendientes:** rutas protegidas o de aprobación cuyo contenido difiere del baseline confiable.
  Se clasifican con `classifyProtected`:
  - `pending_before_begin`: sucio antes de `begin`;
  - `pending_task` y `deleted_pending`;
  - `authorized`: queda **reservado** a FTIE-3/4; FTIE-2 no lo produce.
  - La clasificación queda en `protected[]` de la evidencia.
- **Policy efectiva:** la del contenido evaluado, **unida** a la del baseline confiable (`floor`).
  - El candidato puede endurecerla, no relajarla.
  - Retirar una ruta de `approval_required` en el propio candidato no elimina la obligación de
    aprobarla. Test: `el candidato no puede retirar una ruta de aprobación…`.
  - `policy.floor_digest` queda sellado.

R8:

- Un archivo protegido sucio antes de `begin` ya no queda autorizado por estar en el baseline operativo.
  - Si es ruta protegida: `BLOCKED` (`policy/protected-path`).
  - Si es ruta de aprobación (`AGENTS.md`): `AWAITING_APPROVAL` (`policy/approval-required`).
  - Antes salía `COMPLETED`. `ftie-repro.ts` deja de reproducir R8.
- **Sigue abierto:**
  - la aprobación que se pide es la débil de hoy (R3, R3c, R4);
  - nada impide al agente commitear antes de pedirla (R5);
  - la resolución completa necesita FTIE-3 (autorización verificable) y FTIE-4 (gates de aprobación y
    commit).

## 7. `task verify` (P2-07)

- Escribe `verify-<n>.json` (`foker.verify/1`) en la revisión sellada, con `wx`. Nunca toca la evidencia
  del submit (test byte a byte).
- Componentes:
  - **Integridad del candidato:** el working tree actual frente al manifiesto sellado, con las rutas
    cambiadas.
  - **Integridad de la evidencia:** sello, digests, coincidencia con la referencia v1 y hash del ledger.
  - **Equivalencia de resultados:** vuelve a ejecutar la transacción y compara gates y checks estables.
    - En snapshot, sobre el **árbol sellado**: aunque el working tree haya cambiado, mide la
      reproducibilidad de lo validado.
    - En sitio, solo si el candidato coincide. Si no, no se vuelve a ejecutar.
  - **Entorno y configuración:** diferencias de policy, configuración, comandos, perfil, skill, alcance,
    entorno y verificador.
    - Las de policy, configuración, comandos, perfil, skill y alcance hacen `matches=false`.
    - Las de versión de Node o del verificador se informan, pero no deciden.
  - **Telemetría:** diferencias de duración y de salida. Se informan y **nunca** hacen `matches=false`.
- `matches` = evidencia íntegra **y** candidato igual (o snapshot) **y** resultados iguales **y** sin
  diferencias de configuración.
- Cambios detectados en los tests: Markdown, TOML, JSON, lockfile, TS, Rust, permisos, symlinks,
  archivos nuevos y borrados, configuración de checks, evidencia y telemetría alteradas. Un verify
  repetido da el mismo resultado con registros distintos.
- **Legacy.** Una evidencia v1 sin `sealed` se marca `integrity: 'legacy'`.
  - Se vuelve a ejecutar en sitio y se comparan resultados normalizados (sin duraciones, colas ni
    mensajes): P2-07 deja de dar falsos negativos.
  - `candidate.equal` y `environment.equal` quedan en `null`. La coincidencia **no** dice nada del
    contenido.
  - No se migra ni se reinterpreta ninguna evidencia antigua.
- CLI:
  - código de salida 0 solo si `matches` y el resultado sellado lo permiten;
  - el JSON añade `record`, `submitted` (la v1 del submit) y `rerun_v1`;
  - el campo `evidence` anterior se sustituye por `submitted`.

## 8. Máquina de estados

- Se añade una transición: `VALIDATING → RUNNING`, con dos motivos:
  - `evidence_invalidated`: la captura posterior o el snapshot cambiaron;
  - `validation_interrupted`: recuperación.
- `finishValidation` exige coherencia entre el resultado v1 y el sellado: `RUNNING` ⇔ `INVALIDATED`.
- **`VALIDATED` se aplaza.** ADR-048 lo define dentro del protocolo de tareas 2, junto con `APPROVED`,
  y `COMPLETED` pasa a significar «commit verificado».
  - Sin el gate de aprobación ni el de commit (FTIE-4) no tendría consumidor.
  - Introducirlo ahora obligaría a migrar a los consumidores del enum dos veces.
- Compatibilidad:
  - MCP (`foker_task_submit`) y CLI siguen viendo los mismos estados;
  - `INVALIDATED` se expone como `RUNNING` con `next_action: fix_and_resubmit`.
- **No se implementa la autorización criptográfica de `APPROVED`.**

## 9. Persistencia (coordinado con FSDE-P1-09)

Hecho en FTIE-2:

- escrituras durables de la evidencia v2 y de los registros de verify (`fsync` de archivo y directorio,
  `wx`);
- revisiones exclusivas;
- detección de revisiones incompletas;
- lock de validación con pid y host, y recuperación de huérfanos;
- recuperación de `VALIDATING` interrumpido;
- limpieza de snapshots propios y huérfanos.
- La evidencia obsoleta se detecta: `verify` compara contra el manifiesto sellado y la cadena del
  ledger.

**Sigue abierto en P1-09 (FTIE-5):**

- `withLock` del ledger (`tasks/storage.ts`) sigue sin detectar huérfanos;
- `atomicJson` sigue sin `fsync`;
- la v1 y `events.jsonl` siguen escribiéndose como antes.

No se afirma que esos defectos estén resueltos, ni que la falta de `fsync` sea una vulnerabilidad
reproducida.

## 10. Escáner de secretos (falsos positivos de FTIE-1)

- **PEM del test de FTIE-1.** La cabecera se construía por fragmentos para esquivar la detección. Se
  sustituye por contenido ficticio sin forma de secreto. El test solo necesita que la **ruta** case con
  `secret_globs`.
  - No se normaliza la fragmentación como estrategia.
- **Asignación `secret = …` en código.** La regla `generic-password-assignment`
  (`packages/policy/src/secrets/index.ts`) marca expresiones de código cuyo lado derecho es un
  identificador o una llamada, no un literal.
  - FTIE-1 lo esquivó con un nombre de variable más descriptivo (`isSecretPath`), que se mantiene por
    claridad.
  - La corrección correcta es clasificación contextual: exigir un literal de cadena o un valor sin
    sintaxis de expresión.
  - **No se ha tocado el escáner.** El archivo está bajo `**/secrets/**` y cambiar la detección es un
    cambio de policy.
  - Queda registrado como **FSDE-P3-05**, con petición de autorización.

## 11. Estado de la reproducción FTIE-0

Salida de `node scripts/ftie-repro.ts` tras FTIE-2:

| Id | Antes | Ahora | Motivo |
|---|---|---|---|
| R1 | sí | **sí** | `approve` no recaptura (FTIE-4) |
| R2 | sí | no | La v1 enlaza la v2 sellada: árbol validado y 8 SHA-256 en el manifiesto. El criterio del script sigue `sealed.ref` |
| R3 / R3c | sí | **sí** | Autorización humana débil (FTIE-3) |
| R4 | sí | **sí** | Ídem |
| R5 | sí | **sí** | Commit no vinculado (FTIE-4) |
| R6 | sí | no | `verify` compara el manifiesto completo |
| R7 | sí | **sí** | `TrustStore.approve` por API (FTIE-3) |
| R8 | sí | no | Policy contra el baseline confiable (§6); la aprobación sigue siendo débil |
| R9 | sí | no | P2-07: telemetría separada |

**FSDE-P0-02 sigue abierto**: R1, R3, R3c, R4, R5 y R7 se reproducen.

## 12. Limitaciones

- `in_place` sigue siendo el modo por defecto sin `validation.isolation`.
  - ADR-048 (decisión 5) pide snapshot por defecto en operaciones protegidas.
  - Las operaciones protegidas (aprobación y commit) llegan en FTIE-4. Activarlo en este repositorio
    exige editar `foker.config.yaml`, que es protegido: lo hace la persona y requiere `foker trust`
    (§13).
- El snapshot cuesta unas 2,3× un submit en sitio con el perfil del benchmark. El sobrecoste fijo es de
  ~2,3 s sin compilación nativa. Sin `CARGO_TARGET_DIR` compartido, `build:native` es una compilación
  en frío.
- La verificación del snapshot no cubre `node_modules`, `dist/` ni archivos nuevos (solo los cuenta).
- `verifier.build_digest` cubre los módulos de tareas e integridad, no todo Foker ni sus dependencias.
- La evidencia v2 y el ledger son archivos locales modificables por el usuario: no son inmutables.
- El parser genérico de hallazgos sigue anotando líneas con «error» (P3-03). La evidencia estable no
  guarda el mensaje, pero el hallazgo falso sigue existiendo y cuenta en `findings_digest`.

## 13. Configuración propuesta (requiere a la persona)

Para validar este repositorio en snapshot por defecto, la persona añadiría a `foker.config.yaml` lo
siguiente y ejecutaría `foker trust`:

```yaml
validation:
  isolation:
    mode: snapshot
    prepare: [install, build-native, build]
    pass_env: [CARGO_TARGET_DIR]
  checks:
    install: { run: ["pnpm", "install", "--offline", "--frozen-lockfile"], timeout_s: 600 }
    build-native: { run: ["pnpm", "build:native"], timeout_s: 900 }
    build: { run: ["pnpm", "build"], timeout_s: 600 }
```

`CARGO_TARGET_DIR` compartido es una entrada no identificada. Se declara en `pass_env` y su hash queda
en `environment`. Sin él, la garantía es mayor, pero cada validación compila Rust desde cero.

## 14. Diseño de integración con FTIE-3

FTIE-3 (Human Authorization Engine) firmará un **desafío** que referencia exclusivamente datos sellados
por FTIE-2:

- `subject = { task_id, attempt, evidence_digest, candidate.tree, candidate.manifest_digest,
  policy.digest, config.commands_hash, baseline.git_head, protected[] }`.
- Antes de presentar el desafío:
  - `loadSealed` sobre la revisión del último submit (sello íntegro, sin revisiones incompletas
    posteriores);
  - nueva captura del working tree igual a `candidate.manifest_digest`;
  - `integrity.status = sealed` y resultado `AWAITING_APPROVAL`.
- La firma SSHSIG o FIDO2 se hace sobre el JSON canónico del `subject` con un namespace propio
  (`foker-approve-v1`).
- Lo que firma la persona es lo que se evaluó:
  - un cambio de contenido, policy o configuración entre submit y firma cambia algún digest;
  - en ese caso la aprobación no aplica.
- La aprobación se guarda como una revisión más (`purpose: approve`) y como evento encadenado. Nunca
  modifica la evidencia del submit.
- Las rutas `pending_before_begin` de `protected[]` aparecen en la vista del desafío: la persona aprueba
  explícitamente el contenido protegido previo. Después, la clase `authorized` se deriva de esa firma.
- `--ci`, `CI=true`, un pseudo-terminal o una llamada a `TaskStore` **no** producen una firma válida. La
  verificación la hace FTIE-4 (gate de aprobación) antes de cualquier transición.
- Una firma SSHSIG con la clave accesible al agente **no demuestra intervención humana**. FIDO2 demuestra
  presencia, no comprensión.

## 15. Cómo reproducir

```bash
pnpm build
./node_modules/.bin/vitest run packages/engine/test/transaction.test.ts packages/engine/test/integrity.test.ts
node scripts/ftie-repro.ts
node scripts/bench-ftie2.ts --runs 3 --json docs/benchmarks/ftie-2.json
```
