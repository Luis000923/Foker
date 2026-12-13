# FTIE-6.1 · Integridad de attestations bajo publicación concurrente

> Incremento correctivo de FPC-002 (P0). Tarea `tsk_01M9N9W11W1BKHCKSP5G1MQ5HJ`, abierta con
> `task begin --commit` desde el baseline `fd1f7d7` con el CLI aprobado `~/.cache/foker-wt/fpc1a-closer-fd1f7d7`.
> Es independiente de la tarea FPC-1A (`tsk_01M9N44JYA22A7FNVPBFNYBQP2`). No se amplió el alcance de FPC-1A,
> no se tocó el ledger a mano y no se cambió `max_active`. El diagnóstico original está en
> [docs/fpc/fpc-1a.md §2](../fpc/fpc-1a.md); sus reproducciones (`docs/fpc/evidence/fpc002-*`) no se modificaron.

## 1. Defecto

- **Causa raíz.** `createVerifiedCommit` publicaba con `git notes --ref=refs/notes/foker-attest add -f`. Git lee el
  árbol de notas, añade la nota y mueve la ref sin comprobar su valor anterior. Con dos procesos concurrentes
  (dos tareas, dos worktrees o dos procesos en el mismo worktree), el segundo `update` borra la nota del primero.
  Los dos terminan con código 0.
- **Invariante afectada.** I4: todo commit de una tarea con `commit_required` queda con una attestation
  recuperable que lo vincula a tarea, intento, árbol, padre y evidencia. La tarea perdedora llegaba a `COMPLETED`
  y `verifyCommit` devolvía `failed`.
- **Antigüedad.** Latente desde FTIE-4 (`4e38b94`, 2026-12-09). El test que lo destapó (`dos worktrees commitean
  a la vez`, `ftie6-git.test.ts`) llegó con `a61fdfa`.
- **Reproducciones originales.** `git notes add -f` directo: 191/200 rondas con pérdida (mismo worktree), 184/200
  (worktrees distintos), 0/200 en secuencial. Con el motor y una barrera sobre `git notes add`: 6/20 rondas con
  una tarea `COMPLETED` sin nota.

## 2. Decisión arquitectónica

| Criterio | A. Lock global de notas | B. CAS sobre el OID anterior (**elegida**) | C. Transacción de refs (rama + notas) |
|---|---|---|---|
| Atomicidad real | La del lock (depende de detectar locks muertos) | `update-ref <ref> <nuevo> <viejo>`: atómica en Git | Atómica (`update-ref --stdin` con `start/prepare/commit`) |
| Actualizaciones perdidas | Ninguna mientras todos tomen el lock | Ninguna: un CAS fallido reconstruye sobre la ref nueva | Ninguna |
| Entre worktrees | Requiere un lock en el directorio Git común | Nativo: la ref vive en el directorio común | Nativo |
| Interrupción | Lock huérfano: hace falta detectarlo (hoy usa `/proc`) | Nada que liberar; queda como mucho una ref temporal inocua | Igual que B |
| Contención | Serializa todo, también fuera de la carrera | Solo reintenta quien pierde | Igual que B, pero también reintenta por la rama |
| Portabilidad | Hereda las limitaciones del lock manager (FPC-003/004) | Solo Git; sin shell, sin `/proc` | Solo Git (≥ 2.27 para `prepare`) |
| Complejidad | Media: nuevo lock y orden con `registry` y `task` | Baja: un módulo de unos 150 líneas | Alta: cambia el protocolo de commit (orden nota→rama) |
| Versiones de Git | Todas | Todas las soportadas (`update-ref` con valor anterior es antiguo) | Recientes |
| Garantías existentes | Toca el orden de locks de FTIE-7.1 | No toca locks ni el protocolo | Rompe la recuperación de FTIE-5 (nota antes que rama) |

Se descarta C porque amplía el protocolo de commit. Si se quisiera más adelante, se propondría aparte, como pide
el PM. A no aporta nada que B no dé y añade otro lock al orden que está fijando FTIE-7.1.

## 3. Implementación

- `packages/engine/src/integrity/notes.ts` (nuevo): `publishNote`, `publishedNote` y `NOTES_REF`. Cada intento hace lo siguiente:
  1. Lee el OID actual, o su ausencia.
  2. Lo copia a una ref temporal propia, `refs/notes/foker-tmp/<uuid>`.
  3. Lee en esa vista la nota del commit:
     - si es idéntica, devuelve `already_present` sin mover la ref;
     - si es distinta, lanza `attestation_conflict` y nunca sobrescribe;
     - si no existe, ejecuta `git notes --ref=<temporal> add`. Git conserva las notas previas, el fanout y el formato SHA-1 o SHA-256, y el código no asume longitudes de OID.
  4. Ejecuta `update-ref refs/notes/foker-attest <nuevo> <anterior>`. Si la ref no existía, el valor anterior va vacío, y eso cubre la creación inicial concurrente.

  Solo se reintenta ante un conflicto CAS identificado: la ref se movió, o hay un lock de ref presente. El máximo son 16 intentos, con una espera aleatoria de 1 a 64 ms que no es un timeout. Al agotarse lanza `notes_contention`. Corrupción, permisos, E/S o un objeto que no es un commit se propagan sin reintento. La ref temporal se borra en `finally`.
  Mensajes de Git con `LC_ALL=C`.
- `integrity/commit.ts`:
  - La publicación pasa por `publishNote`. Ante un conflicto se escribe `conflict-<ts>.json` junto a la copia local y se falla antes de mover la rama.
  - `ledgerBinding` reúne en una sola derivación los campos que vienen del ledger; se usa para crear la attestation y para validar una copia.
  - **Antes de `COMPLETED`**, tras `update-ref`, `confirmAttestation` relee la nota y exige igualdad byte a byte con la attestation canónica, que fija commit, árbol, padre, tarea, intento, evidencia, aprobación y hooks. Si falta, la republica con el mismo CAS y vuelve a leerla. Si difiere o no se restablece, falla cerrado (`attestation_conflict` o `attestation_missing`). La mera existencia de una nota no basta.
  - `CommitResult.publication` expone intentos, conflictos y duración (métricas de contención).
  - `republishAttestation`: ver §5.
- `tasks/index.ts`: `recoverCommit(id, { republishAttestation: true })`. La republicación es opcional y explícita; sin ella el comportamiento de FTIE-5 no cambia.

No se modificaron el protocolo criptográfico, las políticas, `registry.lock`, `storage.ts`, `git-io.ts` ni `verify-commit.ts`.

## 4. Límites transaccionales

Git y el ledger no forman una transacción atómica, y FTIE-6.1 no lo afirma. El orden es nota (CAS) → copia local → `update-ref` de la rama
(CAS) → comprobación de la nota → evento `COMPLETED` (journal de FTIE-5). Ventanas:

| Corte | Estado | Resolución |
|---|---|---|
| Antes del CAS de notas | Sin nota ni rama; queda una ref temporal | Reintento normal; la ref temporal no se lee nunca como attestation |
| Tras la nota, antes de la rama | Nota huérfana (`recover` la reporta) | Reintento: commit nuevo único y verificado (FTIE-5) |
| Tras la rama, antes de la comprobación o de `COMPLETED` | Rama atestada, tarea `VALIDATED` | `recoverCommit` completa sin crear otro commit (FTIE-5) |
| Nota borrada después del CAS (otro actor sin CAS o versión antigua) | Rama sin nota | Antes de `COMPLETED`: republicación en el mismo proceso. Después de un corte: `recoverCommit` falla cerrado; con `republishAttestation` se restablece |

Queda una ventana residual entre la comprobación y el evento del ledger. Un actor externo que borre la nota en ese
intervalo deja una tarea `COMPLETED` cuya nota falta. `verifyCommit` lo detecta (`failed` o `indeterminate`), y
FTIE-6.1 no lo previene porque exige una transacción que Git no ofrece. Con escritores que usen este CAS, esa
pérdida ya no se produce.

## 5. Recuperación

`republishAttestation` solo actúa sobre un commit de la tarea que ya está en la rama sin attestation válida. Antes de publicar exige:

- una copia local `.foker/runs/<tarea>/<intento>/commit/attestation.json` en forma canónica, con esquema y digest correctos;
- que cada campo coincida con lo que fija el ledger (evidencia sellada y verificada con `sealedFromLedger`, aprobación, tarea, intento);
- que también coincida con el objeto commit: árbol, padre único, rama actual, formato, `repo_id`, firma y trailer `Foker-Evidence`;
- que el candidato sea el autorizado (árbol y padre sellados);
- hooks coherentes.

Republica con el mismo CAS. Ante una nota contradictoria no la toca: deja evidencia y falla. Es idempotente: con la tarea ya en `COMPLETED` no hace nada, no duplica eventos y no consume autorizaciones. Nunca fabrica attestations para commits hechos directamente con Git. No se ejecuta sola: `recover` sigue reportando sin reparar, y no se reparó ningún repositorio real.

## 6. Pruebas

`packages/engine/test/ftie6-1-notes.test.ts`: 19 pruebas. Las carreras usan barreras deterministas: el hook `beforeCas` retiene a todos tras construir su árbol y antes del CAS. Cobertura del §9 del encargo:

| # | Caso | Prueba |
|---|---|---|
| 1, 7, 17 | Secuencial, conserva previas, sin refs temporales | `secuencial…` |
| 2 | Primera creación concurrente | `primera creación concurrente…` |
| 3, 10 | Simultáneas, conflicto CAS y reconstrucción | `publicaciones simultáneas…` (5 a la vez sobre una nota previa) |
| 4 | Worktrees distintos | `publicaciones desde worktrees distintos…` |
| 5 | Tareas distintas | Barrera sobre `git notes` con el motor real (`fpc002-barrier.mjs barrier 4`) y el test original de `ftie6-git.test.ts` |
| 6 | Mismo worktree | Pruebas 2, 3 y campaña (la mitad de los procesos en cada worktree) |
| 8 | Nota idéntica | `nota idéntica: idempotente…` |
| 9 | Nota distinta | `nota distinta…` y `dos publicadores con notas distintas…` |
| 11 | Reintentos agotados | `reintentos agotados…` (`maxAttempts: 1`) |
| 12 | Interrupción antes de publicar | `interrupción antes de publicar (antes del CAS)…` (`notes.before-cas`) |
| 13 | Interrupción después de publicar | `interrupción después de publicar la nota…` (`notes.after-cas`) |
| 14 | Interrupción antes de COMPLETED | `nota perdida tras publicar la rama…` (`commit.after-update-ref` + nota borrada) |
| 15 | Recuperación dos veces | `republicación explícita: … idempotente` |
| 16 | Evidencia local incompleta o inválida | `copia local ausente…`, `copia local alterada…` (digest, vínculo, forma no canónica) |
| 17 | Limpieza | `tempRefs` vacío tras cada prueba; script del hijo borrado en `afterAll` |
| 18 | Legacy sin attestation | `commits legacy…` |
| — | Errores no-CAS sin reintento | `errores que no son conflictos CAS…` |

Cada prueba hace una verificación global al final desde el repositorio principal, además de lo que observa cada proceso. La aserción original de `dos worktrees commitean a la vez` no se cambió y pasa 5/5.

## 7. Campaña experimental

`node docs/fsde/evidence/ftie-6-1-campaign.mjs 10` genera [ftie-6-1-campaign.json](evidence/ftie-6-1-campaign.json). Condiciones:

- Linux x64, git 2.56.1, Node v22.23.2.
- 10 rondas por tamaño, cada una en un repositorio nuevo con una nota previa y un worktree.
- Barrera de archivos portable.
- Modo `before` (`git notes add -f` directo) frente a `after` (`publishNote`).

| Modo | Proc. | Éxitos | Conflictos CAS = reintentos | Rechazos | Notas esperadas | Conservadas | Pérdidas (rondas) | p50/p95 ms | Total ms |
|---|---|---|---|---|---|---|---|---|---|
| before | 2 | 20/20 | — | 0 | 30 | 25 | 5 (5/10) | 5/8 | 643 |
| before | 4 | 40/40 | — | 0 | 50 | 26 | 24 (10/10) | 8/10 | 765 |
| before | 8 | 80/80 | — | 0 | 90 | 28 | 62 (10/10) | 12/17 | 1114 |
| before | 16 | 160/160 | — | 0 | 170 | 31 | 139 (10/10) | 19/30 | 1740 |
| after | 2 | 20/20 | 10 | 0 | 30 | 30 | 0 | 68/76 | 1289 |
| after | 4 | 40/40 | 60 | 0 | 50 | 50 | 0 | 97/144 | 2002 |
| after | 8 | 80/80 | 246 | 0 | 90 | 90 | 0 | 164/254 | 3459 |
| after | 16 | 160/160 | 732 | 0 | 170 | 170 | 0 | 329/468 | 6306 |

- En todos los tamaños: 0 refs temporales abandonadas, 0 fallos de `git fsck` y 0 agotamientos de reintentos.
- `before` reproduce FPC-002: todos los procesos «terminan bien» y se pierden notas, incluida a veces la previa.
- `after` cumple los objetivos: 0 pérdidas legítimas, 0 sobrescrituras silenciosas y 0 corrupciones observadas.
- El coste es latencia bajo contención extrema, con una media de 4,6 reintentos por operación con 16 procesos simultáneos.
- Reproducción del motor (`fpc002-barrier.mjs barrier 20`, [ftie-6-1-fpc002-barrier.json](evidence/ftie-6-1-fpc002-barrier.json)): antes 6/20 rondas con `COMPLETED` sin nota; después 0/20, con 20/20 tareas completadas y verificadas.
- Son resultados experimentales en una máquina, no una demostración universal.

## 8. Multiplataforma

- **Diseño.**
  - Solo procesos `git` con argumentos, sin shell, sin `/proc` y sin locks de Foker.
  - Las refs temporales usan un UUID; la detección de lock cubre el backend files y reftable.
  - La espera usa `timers/promises`.
- **Linux.** Probado: E2 local.
- **macOS y Windows.** NOT_TESTED: sin ejecución nativa en este incremento.
- **Windows: timeout de 120 s y `EBUSY` de FPC-002.** Revisión acotada del código, sin ejecución:
  - `EBUSY rmdir` aparece en el `afterEach` después del timeout. En Windows no se puede borrar un directorio que sea el cwd de un proceso vivo. Si el test agota su tiempo con hijos `git` o `node` aún en marcha, el `rmSync` falla. Es una hipótesis: el `EBUSY` sería consecuencia y no causa.
  - `gitRaw` mata solo `git.exe` al vencer su timer (`child.kill`), no sus descendientes. En POSIX el resultado es parecido.
  - La causa del bloqueo inicial sigue sin identificarse. Con el código anterior, un `git notes add` concurrente en Windows falla con `Unable to create '…lock'` en lugar de bloquearse, así que el CAS no tiene por qué resolver el timeout.
  - No se aumentó ningún timeout.
  - Pendiente: ejecución nativa en `windows-2025` con registro de procesos vivos al vencer el test.
- **SHA-256.** Soportado por diseño (sin longitudes fijas, el formato lo decide Git) y no probado en este incremento.

## 9. Compatibilidad con FTIE-7.1

- FTIE-6.1 no toma locks nuevos: no hay `notes.lock` ni adquisición inversa posible frente al orden `registry` → `task` de FTIE-7.1.
- `publishNote` corre dentro del lock de la tarea, igual que antes.
- `recoverCommit` con republicación corre en `mutate`, también con el lock de la tarea y sin `registry.lock`. Eso es compatible con `recoverJournal({ order: 'task' })`.
- Archivos compartidos: `tasks/index.ts`, donde FTIE-6.1 solo cambia `recoverCommit`, y `commit.ts`, que FTIE-7.1 no toca.
- Recomendación: rebasar FTIE-7.1 sobre FTIE-6.1. El conflicto textual esperado es pequeño o nulo.

## 10. FPC-011

Las correcciones de filemode (`ftie6-git.test.ts`, tarea FPC-1A) siguen intactas y separadas. FTIE-6.1 no las cambia ni depende de ellas.

## 11. Contexto y casos FSDE

- El incremento FPC-1A gastó entre 45 000 y 55 000 tokens estimados en herramientas, por encima del presupuesto L2 de 3000 por paquete. Se registra la desviación.
- En FTIE-6.1 se trabajó con lecturas por rango y salidas filtradas, sin imprimir logs de campaña.
- Omisiones del context pack que se conservan como casos de evaluación futura de FSDE, sin cambiar todavía el algoritmo de recuperación:
  - `tasks/index.ts` (`commit`, `recoverCommit`);
  - `tasks/storage.ts` (`faultPoint`, locks);
  - `integrity/git-io.ts` (`gitRaw`: timeout y clasificación de errores);
  - `integrity/verify-commit.ts` (estados de verificación).

## 12. Riesgos residuales

- Ventana entre la comprobación y `COMPLETED` frente a escritores externos sin CAS (§4). La detecta `verifyCommit`.
- Un proceso muerto deja una ref `refs/notes/foker-tmp/<uuid>`. Es inocua, aunque ocupa espacio; no hay limpieza automática.
- La identificación de un conflicto por lock depende de observar el `.lock` o el movimiento de la ref. Si no se observa, falla cerrado sin publicar, nunca de forma silenciosa.
- macOS, Windows y SHA-256 en estado NOT_TESTED.
- Los directorios temporales `ftie5-child-*` que deja `ftie5.test.ts` son un problema previo y quedan fuera de este alcance.

## 13. Integración en main (2026-12-12)

Autorizada por el propietario para desbloquear el CI rojo de `main` (FPC-015). Revisión independiente con
`codex exec -s read-only`; cambios aplicados sobre el incremento original:

- `republishAttestation` exige la misma forma exacta que `verifyCommit` (`attestationShapeOk`, compartida desde
  `commit.ts`): una copia local con campos extra ya no puede republicarse ni completar la tarea.
- El reconocimiento de hooks de la copia local debe coincidir con los hooks presentes al recuperar; si cambiaron,
  falla cerrado (intervención humana). La copia sigue siendo la única fuente de ese reconocimiento [L].
- `noteIn` decodifica UTF-8 en modo estricto: una nota con bytes inválidos nunca iguala el texto esperado
  (antes `U+FFFD` podía hacer pasar dos notas distintas por `already_present`).
- La ref temporal se borra con hasta 3 reintentos; si persiste, sigue siendo inocua (§12).
- FPC-010 (parcial): `renameReplacing` reintenta en Windows `EPERM`/`EACCES`/`EBUSY` al sustituir un archivo que
  otro proceso tiene abierto; lo usan `replaceFileDurable` y `replaceDurable` (marcadores de autorización). Corrige
  `dos procesos consumen el mismo nonce` en `windows-2025`. En POSIX no cambia nada.
