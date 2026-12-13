# FTIE-7 · Linealización L2, autorización híbrida y raíz de confianza

**Estado:** FTIE-7.0 (decisiones) registrada en
[ADR-050](../adr/ADR-050-ftie7-linealizacion-y-raiz-de-confianza.md). FTIE-7.1 (A1, opción B): **integrada en `main`
(2026-12-13)** por autorización de la persona propietaria, mediante PR con CI verde en Linux, macOS y Windows.
Cierre bajo `legacy`, sin attestation, igual que FTIE-6 (ADR-050, decisión 4): la tarea original quedó en el
worktree de trabajo y no se recreó. El ADR se renumeró de 049 a 050 porque ADR-049 ya lo ocupa `task begin`.
Tarea original `tsk_01M9M9292R3HNHBWHXMYZQ3MES` (`begin --commit`), rama
`Luis/ftie7-authz-linearization`, base `fd1f7d7` (merge del PR 7 en `main`, árbol `9a7f3aa9…`). CLI aprobado
para el cierre: `~/.cache/foker-wt/ftie7-closer-fd1f7d7` (worktree desacoplado en `fd1f7d7`, `pnpm install
--frozen-lockfile && pnpm build && pnpm build:native`; addon `foker-core.linux-x64-gnu.node`, sha256
`39786c3c9601bfa3…`, idéntico al de `e4a0839`).

FTIE-7.2 (autorización híbrida del commit), 7.3 (dogfooding aislado), 7.4 (verificación en CI con raíz externa)
y 7.5 (`enforced` en el repositorio real) no se han iniciado. FSDE-P0-02 sigue abierto.

## 1. FTIE-6 en `main`

- Commit original `a61fdfa` (padre `e4a0839`); merge de integración `fd1f7d7` (PR 7, sin cambios de árbol:
  `fd1f7d7^{tree}` = `a61fdfa^{tree}` = `9a7f3aa9…`).
- Cierre bajo `legacy`, sin attestation: aceptado tal cual (ADR-050, decisión 4). Los cierres de FTIE-0 a
  FTIE-6 no se regularizan.
- Los nuevos cierres de FTIE-7 usan `task begin --commit` y `task commit`: esta tarea ya se abrió así.

## 2. FTIE-7.1 · Protocolo de linealización

### 2.1 Puntos de linealización

| Punto | Dónde | Bajo |
|---|---|---|
| **LR** · lectura de confianza | `refreshAuthz` relee `registry.json`; si la cadena (longitud y cabeza) es la del estado ya verificado, lo reutiliza; si cambió, `resolveAuthz` la verifica entera | `registry.lock` |
| **LW** · revocación (y todo cambio del registro) | `replaceDurable(registry.json)` en `applyRegistryChange`: rename atómico y `fsync` del directorio. Confirmada cuando la llamada vuelve | `registry.lock` |
| **C** · consumo | `consume()`: marcador `consumed/D.json` creado con `O_EXCL` (estado `consuming`) | `registry.lock` → lock de tarea |
| **N** · persistencia del nonce | el marcador pasa a `applied` (o `aborted` en la recuperación) con escritura durable; nunca se borra | `registry.lock` → lock de tarea |
| **E** · evento del ledger | append durable del evento con `authorization` dentro de la transacción con journal (FTIE-5) | `registry.lock` → lock de tarea |

Operaciones y locks tras FTIE-7.1:

| Operación | Locks (en orden) | Antes (`fd1f7d7`) |
|---|---|---|
| `task approve/reject/unblock/scope_expand` firmados (L2, `enforced`) | `registry.lock` → `.foker/tasks/ID.lock` | solo el de la tarea; registro leído antes del lock |
| `trust.grant` firmado (`grantTrust`) | `registry.lock` | ninguno (solo el `O_EXCL` del marcador) |
| `applyRegistryChange` (génesis, alta, actualización, revocación, nivel) | `registry.lock` | igual |
| acción humana sin firma (`legacy`, L1) | lock de la tarea | igual: no toma `registry.lock` |
| `task submit` | `.foker/validate.lock` → lock de la tarea | igual |
| `task commit` | lock de la tarea | igual (sin consumo L2: desviación A, FTIE-7.2) |
| `recover` / `settleAuthorization` | lock de la tarea | igual: decide por el ledger, no por el registro |
| `auth verify`, `checkAuthorization`, `commit verify` | ninguno | igual: solo lectura, no consumen |

### 2.2 Argumento

Las secciones de `registry.lock` son mutuamente excluyentes, así que están totalmente ordenadas. Para un
approve L2 (sección `[LR, verificación, C, E, N]`) y una revocación (sección `[LR', LW]`):

- **Revocación antes:** LW precede a la LR del approve, que observa la cadena nueva, vuelve a verificarla y
  rechaza con `identity_revoked` **antes de C**. El nonce no se gasta y no hay evento.
- **Approve antes:** C, E y N ocurren antes de LW. La transición quedó confirmada antes de que la revocación
  existiera; la revocación no la deshace.

No hay un tercer caso: la ventana [lectura del registro, evento] de FTIE-6 §5 queda dentro de la sección,
incluida la espera del lock de la tarea.

### 2.3 Orden, reentrada y esperas

- **Orden global:** `registry.lock` → lock de tarea. `withLock(path, body, { order })` guarda en un
  `AsyncLocalStorage` los locks tomados y, **antes de esperar**, rechaza con `FKR-INT-001` la adquisición
  inversa (pedir `registry` con una tarea tomada) y la reentrada del mismo lock. Sin esto, una reentrada
  esperaría `waitMs` contra sí misma.
- El detector actúa dentro del proceso. Entre procesos no hace falta: todas las rutas que toman los dos locks
  (solo `TaskStore.human` firmado) siguen el mismo orden (revisión de la tabla de §2.1), así que no hay ciclo.
- **Esperas acotadas:** cada lock espera como mucho `waitMs` (10 s) y falla con `FKR-VAL-003` («Registro de
  autorización ocupado» para `registry.lock`); el peor caso de un approve es 10 s + 10 s antes de la sección.
  Un timeout no consume la autorización: se puede reintentar.
- **Sin red dentro de los locks.** La sección incluye `ssh-keygen -Y verify` (proceso local) y la
  recaptura del candidato (`git`, local), como ya hacía FTIE-4 bajo el lock de la tarea.
- **Sección mínima:** la primera resolución (verificación SSHSIG de toda la cadena) se hace fuera del lock;
  dentro, `refreshAuthz` solo relee el archivo y compara la cabeza salvo que la cadena haya cambiado.

### 2.4 Interrupciones y recuperación

| Interrupción (SIGKILL) | Estado | Recuperación |
|---|---|---|
| Antes de C | nada persistido; `registry.lock` (y quizá el de la tarea) huérfanos | el siguiente que pida el lock lo recupera (mismo host, pid muerto: reglas de FTIE-5); la autorización sigue usable |
| Entre C y E | marcador `consuming`, sin evento | `recover` lo cierra como `aborted` (el nonce sigue gastado; hay que firmar un desafío nuevo) |
| Tras E | evento en el ledger; marcador `consuming` o `applied` | `recover` lo cierra como `applied`; journal según FTIE-5 |
| Durante LW | `registry.json` anterior o nuevo (rename atómico) | sin acción; el marcador del desafío de registro sigue el mismo ciclo |

La recuperación no toma `registry.lock`: `settleAuthorization` decide solo con el ledger de la tarea (bajo
su lock), y esa decisión no depende de la confianza vigente.

### 2.5 Compatibilidad

- Sin cambios de formato persistente (registro, marcadores, ledger, journal, locks) ni del protocolo
  criptográfico. Sin dependencias nuevas (`node:async_hooks`).
- `legacy` y L1: mismo comportamiento; no crean `.git/foker/authz` ni toman `registry.lock` (probado).
- Un proceso del baseline y uno del candidato sobre el mismo repositorio no comparten el protocolo: el del
  baseline no toma `registry.lock`. Hay que actualizar todos los procesos del repositorio a la vez.

### 2.6 Límites

- **Escritor no cooperativo.** Una escritura directa de `registry.json` sin el lock (fila A1 de la
  reproducción, que se conserva) no se puede impedir: los locks son cooperativos. Es el ámbito de A5.
- **Serialización global.** Las aprobaciones L2 de tareas distintas, en cualquier worktree del repositorio,
  se serializan entre sí. Coste en §6.

## 3. Archivos

- `packages/engine/src/tasks/storage.ts`: `withLock` con `order` (`registry` | `task`), detector de orden y
  reentrada, `heldLocks()`.
- `packages/engine/src/authz/registry.ts`: `withRegistryLock`.
- `packages/engine/src/authz/authority.ts`: `refreshAuthz`.
- `packages/engine/src/tasks/index.ts`: `human` toma `registry.lock` con firma en `enforced` y delega en
  `applyHuman`; locks de tarea con `order: 'task'`.
- `packages/engine/src/authz/trust.ts`: `grantTrust` bajo `registry.lock`.
- `packages/engine/src/authz/admin.ts`: `applyRegistryChange` usa `withRegistryLock`.
- Pruebas: `packages/engine/test/ftie7-linearization.test.ts`. Reproducción: `scripts/ftie-repro.ts` (filas
  A1/B y A1/B-c). Benchmark: `scripts/ftie7-linearization.ts`.

## 4. Pruebas deterministas (`ftie7-linearization.test.ts`, 16)

El intercalado se dispara desde el reloj o el `now` inyectados **solo** cuando el contexto ya tiene
`registry.lock` (`heldLocks()`), y las operaciones concurrentes se lanzan fuera del contexto de locks con
`AsyncLocalStorage.snapshot()`. Las barreras multiproceso esperan estados observables (el lock o el temporal
de un intento de lock), no plazos fijos.

| Caso | Resultado |
|---|---|
| Revocación confirmada antes del consumo | `identity_revoked`; AWAITING_APPROVAL; ningún marcador |
| Consumo confirmado antes de la revocación | transición hecha; marcador `applied`; la revocación posterior no la deshace |
| Revocación concurrente con `registry.lock` (approve lanzado dentro de su sección, tras leer el registro viejo) | el approve espera, relee (`refreshAuthz`) y se rechaza con `identity_revoked` |
| A1 invertido: revocación lanzada dentro de la sección del approve | espera al lock; se confirma después del evento del ledger |
| Espera del lock de tarea (lock de la tarea retenido) | el approve retiene `registry.lock`; la revocación posterior espera; orden `approve → revoke` |
| Orden global: approve con un lock de tarea tomado | `FKR-INT-001` «Orden de locks invertido» en < 2 s (sin esperar 10 s); nada consumido |
| Reentrada: `registry.lock` dentro de `registry.lock`, y revocación dentro | `FKR-INT-001` «Reentrada»; registro intacto; `heldLocks()` vacío después |
| Consumo concurrente del mismo nonce (4) | 1 transición; 1 marcador `applied`; el resto, replay |
| Timeout (`registry.lock` ajeno retenido) | `FKR-VAL-003` tras 9–15 s; nada consumido; liberado el lock, la misma autorización funciona |
| `refreshAuthz` | cadena igual → mismo objeto de estado; tras una revocación → estado nuevo (`seq + 1`) |
| Legacy (approve sin firma) | transición sin crear `.git/foker/authz` ni tomar `registry.lock` |
| SIGKILL en `authz.after-marker`, `task.after-append` y `authz.after-apply` | `registry.lock` queda huérfano; `recover` converge (estado coherente con el ledger); el nonce sigue gastado; la revocación posterior recupera el lock y se aplica |

Regresiones: authz (FTIE-3), FTIE-4, FTIE-5 (journal, locks y recuperación) y FTIE-6 (verificador, PBT,
mutaciones de autorización y Git) pasan sin cambios. Suite completa: 438/438 (52 archivos); antes, 424/424.

**Integración en `main` (2026-12-13).** La revisión independiente encontró y se corrigió antes de integrar:
`applyHuman` volvía a leer `options.authorization` tras esperar `registry.lock` (ahora recibe la decisión
tomada en `human`); un callback ejecutado tras liberar heredaba el lock (la entrada se marca no viva al
liberar); la reentrada solo se detectaba con `order` (ahora siempre) y comparaba la ruta como texto (ahora
`lockKey`: directorio canónico con `realpath`, sin mayúsculas en Windows). En los scripts, la barrera de
`ftie-repro.ts` podía esperar para siempre y el benchmark no fallaba con violaciones de linealización del
candidato. Dos pruebas nuevas (16 en total). Suite completa en `main` con FTIE-7.1: 501/501.

## 5. Reproducción A1 invertida (`ftie-repro.ts`)

Se conserva la evidencia histórica (`ftie-6-repro.*`, sin tocar) y la fila A1 tal cual. Filas nuevas, misma
versión del script sobre el baseline (`fd1f7d7`) y el candidato, tres corridas de cada uno:

| Fila | Baseline | Candidato |
|---|---|---|
| A1 (escritura directa de `registry.json`, fuera del protocolo) | sí | sí: escritor no cooperativo (§2.6, A5) |
| **A1/B** (revocación por `applyRegistryChange` mientras el approve espera el lock de la tarea) | **sí** 3/3: revocación confirmada primero y approve aplicado después (`revoke → approve`) | **no** 3/3: la revocación espera en `registry.lock`; orden `approve → revoke` |
| A1/B-c (control: revocación antes del approve) | no (`identity_revoked`) | no (`identity_revoked`) |

El resto de filas da el mismo resultado en las dos variantes. Evidencia: `evidence/ftie-7-repro.{md,json}` y
`evidence/ftie-7-repro-baseline.{md,json}`.

## 6. Concurrencia y benchmark (`ftie7-linearization.ts`)

Máquina local (16 CPU, Node 22.23.2, `/tmp` en tmpfs), 5 repeticiones por tamaño y 15 muestras sin
competencia; un proceso por competidor, con barrera de inicio común. Mismos fixtures para las dos variantes.
Evidencia: `evidence/ftie-7-linearization.json`. Latencia por operación en ms, desde la barrera.

**Invariantes: 0 violaciones.** `same`: exactamente un ganador en todas las repeticiones; `distinct`: todos
aceptados.

**Linealización bajo carrera** (K approves sobre tareas distintas y una revocación a la vez): approves aceptados
con evento posterior al fin de la revocación:

| K | Baseline | Candidato |
|---|---|---|
| 2 | 10/10 | 0 (0 aceptados, 10 `identity_revoked`) |
| 4 | 20/20 | 0 (0/20) |
| 8 | 40/40 | 0 (0/40) |
| 16 | 80/80 | 0 (0/80) |

En el candidato la revocación llega siempre antes a `registry.lock` (los approves hacen antes la primera
resolución fuera del lock), así que en esta carrera todos se rechazan. El orden contrario (approve primero) lo
cubren las pruebas deterministas y A1/B.

**Latencia y throughput:**

| Escenario | K | Baseline p50 / p95 / max | Candidato p50 / p95 / max | Throughput (ops/s) base → cand |
|---|---|---|---|---|
| sin competencia | 1 | 220 / 232 / 232 | 226 / 244 / 244 | — |
| misma tarea | 2 | 228 / 285 / 285 | 235 / 264 / 264 | 7,9 → 7,8 |
| misma tarea | 4 | 263 / 308 / 312 | 282 / 339 / 350 | 13,2 → 12,1 |
| misma tarea | 8 | 367 / 459 / 461 | 414 / 773 / 866 | 17,7 → 13,9 |
| misma tarea | 16 | 647 / 837 / 937 | 620 / 790 / 895 | 18,7 → 19,7 |
| tareas distintas | 2 | 227 / 238 / 238 | 242 / 380 / 380 | 8,7 → 5,4 |
| tareas distintas | 4 | 267 / 274 / 284 | 394 / 658 / 658 | 14,6 → 6,1 |
| tareas distintas | 8 | 393 / 413 / 424 | 758 / 1326 / 1355 | 19,5 → 6,0 |
| tareas distintas | 16 | 729 / 793 / 818 | 1462 / 2495 / 2658 | 20,8 → 6,2 |

- **Sin competencia:** +6 ms de p50 (+3 %). `refreshAuthz` evita repetir dentro del lock la verificación
  SSHSIG de la cadena (una primera versión que la repetía costaba +20–30 ms).
- **Misma tarea:** sin cambio material; ya se serializaba en el lock de la tarea.
- **Tareas distintas:** es el coste de la opción B. El candidato se serializa en `registry.lock` y el
  throughput queda plano en ~6 ops/s, frente a 8,7–20,8 del baseline (paralelo por tarea). Tiempo de
  posesión estimado de `registry.lock`: 162–184 ms (makespan/K). Espera máxima medida: 2,7 s con K = 16, lejos
  de `waitMs` (10 s); ningún timeout. Cota práctica: unas 60 aprobaciones L2 simultáneas en el mismo
  repositorio antes de que la última agote `waitMs` (sin FIFO).
- El coste solo afecta a operaciones firmadas en `enforced` (aprobaciones humanas, poco frecuentes); `legacy`,
  submit y commit no cambian.

**Límites estadísticos:** muestras pequeñas (n = 15 sin competencia; 10–80 por celda con competencia), una sola
máquina, tmpfs y sin aislar la carga del sistema. El tiempo de posesión es una estimación (no se instrumenta el
lock). La latencia se mide tras la importación del motor y la barrera (sin el arranque de Node). Los p99 con n ≤ 20 equivalen al
máximo. Las cifras son indicativas, no concluyentes.

## 7. Riesgos residuales y recomendación para FTIE-7.2

- **Escritor no cooperativo** (fila A1): fuera del modelo de locks; se cubre con A5 (registro protegido
  fuera del workspace, FTIE-7.4).
- **Serialización global** de las L2: aceptable con el volumen de aprobaciones humanas actual. Si llegara a
  importar: lock lector/escritor (las revocaciones como escritor) en el Lock Manager.
- **Sin FIFO:** inanición acotada por `waitMs` (FTIE-5).
- **Despliegue mixto:** un proceso del baseline no respeta `registry.lock`. Hay que actualizar todos los
  procesos del repositorio a la vez (se documenta; no se detecta).
- **FSDE-P0-02** sigue abierto.

**FTIE-7.2** (desviación A, modelo híbrido): `task.commit` en `enforced` debe consumir una autorización L2
dentro de la misma sección `registry.lock` → lock de tarea que deja FTIE-7.1, para heredar la linealización
con la revocación.
- Reutilizar la aprobación solo si su desafío autoriza la ejecución del commit: un parámetro `commit` con la
  rama y el padre esperado.
- Exigir un desafío `task.commit` propio en las rutas protegidas sin aprobación suficiente.
- Invalidar ante un cambio del candidato (ya lo hace el gate de integridad) y ligar al `repo_id`.
- Requiere un cambio de policy protegida: es decisión humana.
