# FTIE-6 · Verificación adversarial y garantías

**Estado:** cerrado e integrado. Commit `a61fdfa` (árbol `9a7f3aa9…`, igual al candidato validado; tarea
`tsk_01M9M4BHEBTVBFGJDP4JT100SF` COMPLETED), integrado en `main` con el merge `fd1f7d7` (PR 7). Cierre bajo
`legacy`, sin attestation (sin nota en `refs/notes/foker-attest`; `commit verify` da `unattested`), aceptado así
por la persona propietaria: ni se fabrica ni se regulariza (ADR-050, decisión 4). FTIE-6A (FSDE-P1-10, P1-11
y P3-06) y la verificación de §7 forman parte del commit. Base `e4a0839`. CLI del cierre:
`~/.cache/foker-wt/ftie6-closer-e4a0839` (addon `foker-core.linux-x64-gnu.node`, sha256 `39786c3c9601bfa3…`).
Las decisiones sobre A1, la desviación A y A5 están en [ADR-050](../adr/ADR-050-ftie7-linealizacion-y-raiz-de-confianza.md);
A1 se resuelve en [ftie-7.md](ftie-7.md) (FTIE-7.1).

Objetivo: intentar refutar las garantías de FTIE-1 a FTIE-5 con experimentos reproducibles. Una prueba que
pasa demuestra la garantía **solo** dentro del modelo y las precondiciones evaluadas.

## 1. Reglas del experimento

- Solo repositorios temporales, `HOME`/`XDG_CONFIG_HOME` temporales y claves `ssh-keygen` sintéticas.
- Este repositorio sigue en `legacy`. No se toca `foker.config.yaml`, el trust personal ni `~/.ssh`.
- `enforced` solo existe dentro de los fixtures, con un génesis y un trust firmados por un admin sintético.
- Sin privilegios: sin `sudo`, módulos del kernel, `dm-flakey` ni dispositivos (§7).

## 2. Contexto recuperado

| Fase | Fuente | Tokens estimados | Herramienta |
|---|---|---|---|
| Bootstrap | `README.md` (estado y próxima acción), `handoff.md` | ~600 | `sed` por rango |
| Checkpoint | `ftie-5.md` §1, §7, §12–14; `ftie.md` §3 y §7; ADR-048 decisiones 4–8 | ~3500 | `grep -n` de encabezados y rangos |
| Específico | `verify-commit.ts`, `replay.ts` (`consume`), `tasks/index.ts` (`human`, `commit`, `verifyLedger`), `fsm.ts`, `journal.ts`, `storage.ts` | ~9000 | `rg -n` y lecturas por rango |
| Context pack | `foker context --task … --budget 1500` | 1419 | Context Engine |

Desviaciones y límites:

- El contexto específico supera el objetivo de 3000 tokens. El verificador y el consumo de nonces
  había que leerlos enteros para fijar los puntos de linealización.
- El pack de 1500 tokens excluyó `integrity/verify-commit.ts`, donde está el defecto principal, e incluyó
  `core/errors.ts`. Es una limitación de recall del ranking (FSDE-P1-07), no del presupuesto.
- La petición nombraba ADR-044, que trata de Developer Commands. Las decisiones relevantes están en ADR-048.

## 3. Matriz de garantías (estado actual)

Clasificación: **D** demostrada dentro del modelo evaluado · **P** parcialmente demostrada · **R** refutada ·
**N** no evaluada · **C** dependiente de configuración · **F** fuera del modelo de amenazas.

| Garantía | Componente | Amenaza | Precondiciones | Prueba | Resultado | Clase | Limitaciones |
|---|---|---|---|---|---|---|---|
| Lo aprobado es lo validado (R1) | Approval Integrity Gate | A1, A2 | Protocolo vigente | R1 | bloqueado (`content_changed`) | D | Verificador local manipulable por A5 |
| Evidencia con árbol y manifiesto (R2) | Sealed Evidence | A1, A8 | — | R2 | 8 SHA-256 y árbol | D | Integridad, no autoría |
| Sin aprobación por `--ci`/pty/API | Authorization Engine | A2, A5 | `enforced` | R3/E, R3c/E, R4/E | bloqueado (`signature_required`) | C | En `legacy` se reproduce (R3c, R4) |
| Trust de comandos solo con firma | Trust v2 | A5 | `enforced` | R7/E | bloqueado | C | En `legacy` se reproduce (R7) |
| El commit de Foker integra solo el árbol validado | Commit Integrity Gate | A1 | Commit por `task commit` | R5/C | bloqueado | D | — |
| Commit fuera de Foker detectado | `verify-commit --require` | A5, A7 | Sin attestation | R5 | `failed` | D | Solo sin attestation |
| Attestation forjada no se verifica | `verify-commit` | A5, A7 | Escritura en `refs/notes/foker-attest` | V1, V4 | antes `verified`; ahora `indeterminate` (sin evidencia) o `failed` (incoherente o policy) | D (FTIE-6A) | La autenticidad de la attestation sigue sin ser demostrable (§6) |
| Attestation copiada a otro commit | `verify-commit` | A5 | — | V2 | `failed` | D | — |
| Firma de clave revocada nunca `verified` | `verify-commit` | A9 | Clave revocada en el registro | V3 | antes `verified`; ahora `indeterminate` | D (FTIE-6A) | Las firmas legítimas de claves rotadas tampoco se verifican (§6) |
| La revocación detiene la aplicación | Authorization Engine | A9 | Revocación concurrente | A1 | se aplica | R (declarado) | Límite de FTIE-3 y FTIE-5 §7; ventana mayor de la declarada (§5) |
| Incorporación autorizada por separado | `task.commit` | A2, A5 | `enforced`, commit obligatorio | R5/E, R5/EA | sin firma | F (desviación A) | Ver §5 |
| Validación inmune a cambios transitorios | Validation Transaction | A5 | `snapshot` | S1, S1/S | in_place: pasa; snapshot: bloquea | C | in_place declarado |
| Cambios previos a `begin` evaluados (R1/B, R8) | Baseline Gate | A1 | — | R1/B, R8 | evaluados | D | — |
| Telemetría fuera de la equivalencia (R9) | Sealed Evidence | A1 | — | R9 | `matches=true` | D | — |
| I1–I3, I9 (journal, una sola transición, recover idempotente) | Journal, Lock Manager | A1, fallos | `SIGKILL` del proceso | PBT 1000 secuencias (§7.1); 730 kills, 72 escenarios + 180 temporizados (§7.4) | 0 contraejemplos, 0 violaciones | D | Sin corte de energía ni errores de E/S; secuencias de 14 operaciones |
| I4 (COMPLETED con commit obligatorio ⇔ commit verificable) | Commit Integrity Gate | fallos | `SIGKILL` | PBT §7.1, §7.4 | 0 violaciones | D | Mismo límite |
| Bytes y modos commiteados = validados | Captura y `commit-tree` | A1 | Symlink, binario, bit x, filtro clean | `ftie6-git.test.ts` | iguales | D | §7.2 |
| Hooks de commit nunca ejecutados | `git-io` (`core.hooksPath=/dev/null`) | A1 | Incluye `reference-transaction` y `core.hooksPath` externo | `ftie6-git.test.ts` | no se ejecutan; rechazo sin `--ack-hooks` | D | Reconocer = aceptar que no corren |
| Mutaciones del desafío firmado rechazadas | Authorization Engine + `consume` | A5, A9 | Clave legítima disponible para refirmar | 500 mutaciones (§7.1) | 0 aceptadas, todas tipadas tras P3-06 | D | Una hoja por mutación |
| I6 (nonce de un solo uso) | `consume` | A5 | Mismo `commonDir` | 2/4/8/16 procesos × 10 (§7.5); PBT replay 2000 | un consumo siempre | D | Un solo host; FS local |
| Exclusión mutua y espera acotada del lock | Lock Manager | concurrencia | 2–16 procesos | §7.5 | 0 solapes; espera máx. 792 ms (16) | D | Sin FIFO: cola de espera creciente; cota `waitMs` 10 s |
| Una sola transición con competidores (approve/commit) | Journal + lock de tarea | concurrencia | 2–16 procesos × 10 | §7.5 | un ganador, resto `FKR-TSK-002` | D | Misma tarea; tareas distintas en un worktree no son concurrentes (Baseline Gate) |
| Orden durable de Foker (D1 sync antes de publicar, D2 fsync de directorio) | `replaceFileDurable`, `writeDurable`, `appendDurable` | Corte | ext4, tmpfs | trazado en proceso (§7.3) | cumple | P | Orden de llamadas, no corte real; `appendDurable` depende de un fsync posterior |
| I10 (durabilidad ante corte de energía) | Foker + sistema de archivos + Git | Corte | — | — | — | N | NOT_TESTED; procedimiento en §7.3; Git depende de `core.fsync` (C) |
| Verificador fuera del alcance de A5 | CI con firmantes protegidos | A5 | Rama protegida | — | — | N | ADR-048, decisión 9: etapa posterior |

## 4. Reproducciones

`node scripts/ftie-repro.ts [--json out]`: 27 casos, unos 15 s. Resultado en
[evidence/ftie-6-repro.md](evidence/ftie-6-repro.md) (JSON junto a él).

| Caso | Estado en `e4a0839` |
|---|---|
| R1, R2, R5, R5/C, R1/B, R6, R8, R9 | Corregidos en el protocolo vigente |
| R3, R3b | Corregidos (R3b es el control: sin `--ci` exige TTY) |
| R3c, R4, R7 | Se reproducen en `legacy`; bloqueados en `enforced` (R3c/E, R4/E, R7/E) |
| R5/E, R5/EA | Se reproducen por diseño: el commit no exige firma propia (§5) |
| V1, V4 | **Se reproducen**: FSDE-P1-10 |
| V2 | No se reproduce (control: el verificador sí liga commit, árbol, padre y trailers) |
| V3 | **Se reproduce**: FSDE-P1-11 |
| A1 | Se reproduce: límite declarado, con una ventana más amplia (§5) |
| S1 / S1/S | in_place vulnerable (declarado); snapshot bloquea. Control sin ataque: `REJECTED` |

## 5. Linealización y autorización (A1)

Recursos y locks:

| Operación | Lock | Lee | Escribe | Punto de linealización |
|---|---|---|---|---|
| `task approve/reject/unblock` (L2) | `.foker/tasks/ID.lock` | registro, leído con `resolveAuthz` **antes** del lock | marcador `consumed/D.json` (`O_EXCL`) y ledger | decisión: lectura del registro; consumo: `O_EXCL`; efecto: append del ledger |
| Revocación (`applyRegistryChange`) | `authz/registry.lock` | registro bajo el lock | marcador de su desafío y `registry.json` (rename durable) | rename de `registry.json` |
| `task submit` | `.foker/validate.lock` (worktree), luego el de la tarea | — | evidencia y ledger | append del ledger |
| `task commit` | el de la tarea | registro (perfil) | objeto, nota y `update-ref` (CAS) | `update-ref` con CAS |

- **Orden de adquisición.**
  - Submit: worktree, luego tarea. Approve y commit: solo tarea. Revocación: solo registro.
  - Ninguna operación toma el registro y una tarea a la vez. No hay ciclo, así que no hay deadlock.
- **Espera.**
  - `acquireLock` reintenta con backoff aleatorio (5–50 ms) hasta `waitMs` (10 s por defecto) y después
    falla con `FKR-VAL-003`.
  - No hay orden FIFO: bajo contención sostenida un proceso puede agotar su espera mientras otros
    ganan. Es inanición acotada: falla cerrado, no se cuelga. Medido en §7.5: espera máxima 792 ms con 16
    procesos y p50 0,1 ms (quien libera suele readquirir); ningún proceso agotó `waitMs`.
- **Garantía efectiva frente a una revocación concurrente.**
  - Approve y revocación no comparten lock, así que no hay exclusión mutua.
  - Una revocación cuyo rename ocurra después de la lectura del registro y antes del evento del ledger no
    impide la transición (caso A1).
  - La ventana es [lectura del registro, evento del ledger]. Incluye la espera del lock de la tarea (hasta
    10 s) y la recaptura del candidato. FTIE-5 §7 la llamaba «un instante»: corregido allí.
  - Lo que sí se garantiza: el desafío se consume una sola vez, y toda transición posterior al rename
    observa la revocación.
  - Consecuencias en `enforced`: solo en ese perfil hay L2, así que A1 solo afecta a `enforced`. Una
    aprobación firmada por una clave revocada en la ventana se aplica y queda en el ledger y en la
    attestation. El verificador de FTIE-6A no la da por `verified` si la identidad ya no es confiable al
    verificar (`indeterminate`), pero la transición local no se deshace. En `legacy` no hay registro que
    revocar. Decidido en ADR-050 (opción B) y resuelto en FTIE-7.1: ver [ftie-7.md](ftie-7.md). Esta sección
    describe el protocolo de `e4a0839`.
- **Opciones, sin implementar porque cambian el protocolo de sincronización:**
  - Releer el registro bajo el lock de la tarea, justo antes del marcador. Reduce la ventana a
    [lectura, evento], sin la espera.
  - Tomar `registry.lock` en modo compartido durante consume + evento, con el orden registro → tarea.
    Elimina la ventana, pero exige locks compartidos o serializar las aprobaciones con las revocaciones.
  - Las dos van a la propuesta de FTIE-7.
- **Commit (R5/E, R5/EA).** La firma L2 autoriza el contenido (árbol, manifiesto, evidencia, padre). La
  incorporación la ejecuta cualquier proceso: su `actor` es declarativo y la política no exige firma para
  `task.commit`.
  - El contenido no puede cambiar: el gate recaptura y hace CAS.
  - Pueden elegirse el momento y el mensaje del commit, o no hacerlo.
  - Es la desviación A de FTIE-4. No se modifica (fuera del alcance autorizado).

## 6. FTIE-6A · Contrato del verificador independiente

### Antes (`e4a0839`)

- `status`: `verified` | `failed` | `unattested`. `failed` solo si algún check es `fail`; `unavailable`
  contaba como éxito.
- La autorización solo se comprobaba si `level === 'L2'`. El nivel lo declara la attestation, que no está
  firmada.
- La revocación se comparaba con `authorization.at`, que tampoco está firmado.
- CLI: salida 1 solo con `failed`. `--require` solo exigía que hubiera attestation.

### Ahora (candidato FTIE-6A)

- `status`:
  - `verified`: todos los checks obligatorios pasan.
  - `failed`: hay un incumplimiento demostrado.
  - `indeterminate`: nada falla, pero alguna garantía obligatoria no es demostrable.
  - `unattested`: sin attestation y sin `--require`.
  - Nunca `verified` con un check `unavailable`.
- `CheckStatus` añade `not_required`: la policy no exige esa garantía, que es distinto de `unavailable`
  (exigida y no demostrable).
- **Evidencia (obligatoria).**
  - Ausente (no existe el archivo o el sello): `unavailable`.
  - Presente e ilegible o incoherente: `fail`.
- **Requisito de autorización con policy confiable.**
  - Se calcula con `foker.config.yaml` del padre ∪ el del commit (el commit no puede retirar protecciones)
    y el diff padre → commit.
  - Exigen autorización: rutas protegidas, `approval_required.paths`, lockfiles y `package.json` con
    cambios en sus claves de dependencias.
  - Un borrado deja el requisito `undetermined`: el scope de la tarea no es verificable.
  - `level` ya no decide qué se exige.
- **Autorización según el caso.**

  | Caso | Resultado |
  |---|---|
  | No exigida y ausente | `not_required` |
  | Exigida y ausente (`level: none`) | `fail` |
  | Exigida y declarativa (L0/L1) | `unavailable` |
  | L2 sin desafío o sin registro | `unavailable` |
  | L2 con vínculo roto (operación, repo, identidad, tarea, intento, árbol, manifiesto) | `fail` |
  | L2 de identidad desconocida o firma inválida | `fail` |
  | L2 con firma válida de identidad no confiable hoy (revocada, suspendida, caducada) | `unavailable` |

- `authorization` separa tres ejes:
  - `signature`: validez matemática;
  - `identity`: confianza actual;
  - `historical`: `covered_by_current_trust` o `not_demonstrable`.
- `assurance`: `signed` solo con una firma válida, ligada y de una identidad confiable hoy. Si no,
  `declarative`. La opción `minAssurance: 'signed'` (CLI `--signed`) la exige.
- **CLI.**
  - `failed`: salida 1.
  - `indeterminate` o `unattested`: salida 0 en modo informativo y 1 con `--require`.
  - El JSON añade `assurance` y `authorization`.

### Impacto en consumidores

- El repositorio no tiene workflows de CI ni integraciones MCP que llamen a `commit verify`.
- `scripts/bench-ftie4.ts` exigía `verified` también sin evidencia local, que era el contrato defectuoso.
  Ahora exige `indeterminate` en los dos casos: aprobación L0 declarativa en `docs/**` y evidencia ausente.
- `TaskStore` no usa `verifyCommit`: `locatePublished` comprueba por su cuenta.
- Cambian dos aserciones existentes, por diseño, con comentario en el test:
  - `ftie4.test.ts`, aprobación L0 en `docs/**`: ahora `indeterminate`;
  - `authz.test.ts`, revocada después: ahora `indeterminate`, con ejes `valid`/`untrusted`/`not_demonstrable`.
- Quien interpretaba `status !== 'failed'` como éxito debe pasar a `status === 'verified'` o usar `--require`.
- En CI sin `.foker/` todo commit sale `indeterminate`, porque la evidencia no viaja. Con `--require` la
  salida es 1. Es correcto: hoy la garantía no es demostrable en CI.

### Limitaciones residuales y propuestas separadas

- **Autenticidad de la attestation: no demostrable con la arquitectura actual.**
  - La nota y la evidencia no están firmadas, así que A5 puede forjar ambas en local y obtener
    `verified` + `declarative` en una ruta que la policy no exige.
  - `--signed` distingue ese caso. En rutas exigidas, la firma L2 sí liga árbol y manifiesto.
  - Propuesta (FTIE-7): attestation firmada por una identidad de CI y un artefacto de evidencia en CI.
- **Validez histórica.**
  - Sin ancla temporal confiable, las firmas legítimas de identidades después revocadas o caducadas quedan
    `indeterminate`. Es la consecuencia conservadora: la rotación de claves invalida la verificabilidad
    positiva del historial.
  - Propuesta separada: ancla temporal externa (log de transparencia, o commit alcanzable desde una ref
    protegida registrada antes de la revocación) o sellado de tiempo por CI.
- **Requisito.** La policy del verificador es un superconjunto conservador de `gates.ts`: puede marcar
  como exigido algo que la tarea no exigía (falso `indeterminate` o `failed`), pero no al revés.
- **Verificador local.** A5 puede modificar el verificador local y el registro local. Solo un
  verificador externo con su propio registro lo evita (ADR-048, decisión 9).

### Regresiones

`packages/engine/test/ftie6-verifier.test.ts` (15 casos):

- controles positivos: verified declarativo, verified L2 `signed` y `package.json` sin cambio de dependencias;
- evidencia ausente frente a inválida;
- V1, V3 (y su variante en ruta no exigida) y V4;
- autorización exigida ausente;
- policy del padre ∪ commit;
- borrado `undetermined`;
- L0 en legacy;
- revocada después;
- identidad desconocida;
- registro no disponible;
- códigos de salida y JSON del CLI.

Antes y después en [evidence/ftie-6-repro.md](evidence/ftie-6-repro.md) →
[evidence/ftie-6-repro-after.md](evidence/ftie-6-repro-after.md): V1, V3 y V4 pasan de «sí» a «no». Los
controles V2 y R5/C y el resto de los 27 casos no cambian.

## 7. Verificación generativa, fallos, concurrencia, durabilidad y Git (FTIE-6 §7)

Todo en repositorios, trust y desafíos sintéticos en temporales. Sin privilegios. Los scripts cargan `dist/`
comprobado (contrato P2-08); los tests usan `src/`.

### 7.1 Pruebas generativas (PBT)

Generador propio con semilla (mulberry32) y reducción greedy por eliminación de operaciones
(`scripts/lib/ftie6-pbt.ts`). No hay `fast-check` y ADR-048, decisión 7, impide dependencias nuevas.

| Familia | Secuencias | Operaciones | Invariantes comprobadas tras cada operación | Contraejemplos |
|---|---|---|---|---|
| ledger (`TaskStore`, legacy) | 1000 × 14 (semilla 6006) | 14 000: begin, edit, submit, approve, reject, cancel, commit, recover, cambio de config, operación duplicada, tarea inexistente | I1/I2 (`verifyLedger`), sin journal pendiente, terminal inmutable, approve/commit solo sobre contenido, config y HEAD validados, COMPLETED con commit ⇔ commit verificable (I4), recover idempotente y sin cambiar refs, rechazos sin archivos | 0 |
| replay (`consume`) | 2000 × 20 | consumo concurrente (1–4), fallo de la transición, invalidación, desafío no emitido | I6: como mucho un consumo; nunca tras gastar o invalidar; transición aplicada como mucho una vez; marcador persistente | 0 |
| mutaciones del desafío firmado | 500 (semilla 6006) | una hoja mutada; 50 % refirmado con la clave legítima | ninguna aceptada en verificación + consumo; control positivo único; segundo uso `replay` | 0 aceptadas |

- Evidencia: [evidence/ftie-6-pbt.json](evidence/ftie-6-pbt.json) (409 s la familia ledger).
- Rechazos por capa en las mutaciones: `subject_mismatch` 299, `challenge_not_issued` 45,
  `signature_invalid` 40, `identity_unknown` 28, `worktree_mismatch` 21, `ttl_invalid` 18,
  `challenge_invalid` 16, `operation_mismatch` 14, `profile_mismatch` 11, `repo_mismatch` 8.
- **Hallazgo FSDE-P3-06** (corregido): las 14 mutaciones de `operation` fuera del catálogo daban
  `TypeError` en `taskSubject`. Fallaba cerrado, pero sin error tipado. Ahora `operation_mismatch`.
- En la suite: `ftie6-pbt.test.ts` (8 + 40 secuencias) y `ftie6-authz-pbt.test.ts` (120 mutaciones).
  `FTIE6_PBT_SEED`, `FTIE6_PBT_RUNS` y `FTIE6_AUTHZ_CASES` amplían la exploración.
- Límites: el PBT de ledger usa el perfil legacy y aprobación L0; L2 queda en las mutaciones. Las
  secuencias son de 14 operaciones; no demuestran ausencia de fallos en secuencias más largas.

### 7.2 Integridad Git

`ftie6-git.test.ts` cubre lo que FTIE-4 no cubría. FTIE-4 ya cubre staging parcial, hooks en `.git/hooks`,
merge en curso, HEAD desacoplado, rama sin commits, submódulo sucio y HEAD movido.

| Caso | Resultado |
|---|---|
| Symlink (también a fuera del repo), binario y bit de ejecución | El commit guarda bytes y modos validados (`120000`, `100755`); `verified` |
| Filtro `clean` configurado que reescribe el contenido | Se commitean los bytes validados: la captura usa `hash-object --no-filters` |
| `core.hooksPath` externo con `pre-commit` | Detectado (`hooks_present`); la tarea sigue `VALIDATED` |
| `reference-transaction` reconocido con `--ack-hooks` | **No se ejecuta**: Foker fuerza `core.hooksPath=/dev/null` en todas sus llamadas. Queda registrado en la attestation |
| Cambio de rama al mismo commit tras validar | El commit va a la rama actual; la attestation registra `refs/heads/otra` |
| Dos worktrees commitean a la vez (10 rondas) | Cada rama avanza uno por ronda; las 20 notas sobreviven en `refs/notes/foker-attest` compartida |

- Alcance de `core.hooksPath=/dev/null`: toda llamada por `gitRaw`/`gitOptional` (`integrity/git-io.ts`):
  captura del candidato, snapshot, `commit-tree`, notas, `update-ref`, `read-tree` del índice y verificador.
  El repositorio de snapshot también se crea sin plantillas y con la misma configuración. No afecta a Git
  fuera de Foker ni a hooks de servidor (`pre-receive`) o CI.
- Justificación: `git add`, filtros, fsmonitor y hooks ejecutan programas configurables por el repositorio
  durante la captura y el commit. Ejecutarlos entre validación y commit rompería R1/R5 (lo commiteado podría
  diferir de lo validado) y daría ejecución de código a quien controle `.git/config`.
- Controles que dejan de ejecutarse: `pre-commit`, `prepare-commit-msg`, `commit-msg`, `post-commit`,
  `reference-transaction` y `post-index-change` (este último no está en `COMMIT_HOOKS`: no se detecta ni se
  exige reconocerlo; observación P3, sin cambio).
- Garantías equivalentes: los checks del perfil de validación corren en `submit` sobre el árbol que luego se
  commitea; la presencia de hooks de commit bloquea salvo `--ack-hooks`, que queda en la attestation. No hay
  equivalente automático de un hook concreto (commitlint, DCO, firma de mensajes).
- Repositorios con hooks obligatorios: deben expresarlos como checks de Foker o ejecutarlos antes y reconocer;
  los controles de servidor y CI siguen aplicando.
- Observación: «reconocer» un hook significa aceptar que **no** se ejecuta. Quien dependa de
  `reference-transaction` para auditoría externa no lo obtiene con `task commit`. Comportamiento documentado
  en `commit.ts`; se mantiene.
- Cambio de rama: el CAS protege el padre, no el nombre de la rama. Es coherente con R5 (se integra el árbol
  validado sobre el padre validado), pero la rama de destino la decide el estado del worktree al commitear.

### 7.3 Durabilidad

- Infraestructura disponible: ext4 (`~/.cache`) y tmpfs (`/tmp`). Sin `strace`, Btrfs, XFS ni `dm-flakey`.
- `scripts/ftie6-durability.ts` intercepta en proceso `open`, `sync`, `rename`, `link` y `unlink` y ejecuta
  begin → submit → approve → commit (5 repeticiones por sistema de archivos).

| Sistema | begin | submit | approve | commit (ms, mediana) | fsync (mediana) | fsync por flujo | D1 | D2 |
|---|---|---|---|---|---|---|---|---|
| ext4 | 15 | 219 | 97 | 126 | 0,25 ms | 71 | cumple | cumple |
| tmpfs | 11 | 196 | 80 | 122 | 0,01 ms | 71 | cumple | cumple |

- D1: todo `rename`/`link` de `.foker/**` y `<git>/foker/**` publica un temporal ya sincronizado.
- D2: toda entrada creada, renombrada, enlazada o borrada va seguida de `fsync` del directorio.
  `appendDurable` crea el ledger sin `fsync` de directorio propio; D2 se cumple porque la misma transacción
  sincroniza después ese directorio (`replaceFileDurable` del registro). Dependencia de orden, no garantía local
  de la primitiva.
- Análisis de `appendDurable` (único llamador: `writeTaskTransaction`, `journal.ts`):
  1. intent: `writeDurable` del journal con `fsync` del archivo y del directorio `.foker/tasks`;
  2. `appendDurable` del ledger (`fsync` del archivo; si lo crea, la entrada de directorio aún no es durable);
  3. `atomicJson` del registro, en el mismo directorio: `fsync` del temporal, rename y `fsync` del directorio;
  4. ancla, borrado del journal y `fsync` del directorio; solo entonces la operación devuelve éxito.
  - Ventana: entre 2 y el `fsync` de directorio de 3. Solo existe al crear el ledger (en `begin`); después el
    archivo ya existe y `fsync` del archivo basta.
  - Terminación del proceso: sin pérdida; la caché de páginas sobrevive (§7.4).
  - Caída del sistema operativo o corte de energía en la ventana: se puede perder la entrada del ledger, pero
    el journal es durable. Con el ledger vacío, `recoverTaskJournal` hace rollback (`prev_hash` nulo,
    `count` 1): el `begin` no ocurrió. Ningún estado confirmado al llamador está en la ventana.
  - Caso límite no probado: si el rename del registro llegara a disco y la entrada del ledger no (orden de
    metadatos no garantizado entre dos entradas antes del mismo `fsync` de directorio), el rollback deja un
    registro huérfano sin ledger ni ancla. No es pérdida de estado confirmado; `verifyLedger` lo detecta.
    Observación P3 para FTIE-7 (punto 5), sin cambio de protocolo.
  - Conclusión: no contradice las garantías declaradas. El razonamiento sobre corte real sigue NOT_TESTED.
- Medido mientras corría la campaña de fallos: los tiempos absolutos tienen ruido.
- Evidencia: [evidence/ftie-6-durability.json](evidence/ftie-6-durability.json).
- **NOT_TESTED**: pérdida real de energía, caché de escritura volátil, Btrfs, XFS, NFS/SMB y
  `dm-flakey`. Git (objetos, refs, notas) depende de `core.fsync`, que no está configurado aquí: clase C.
- Procedimiento propuesto (necesita autorización, no ejecutado):
  1. VM `qemu-system-x86_64` desechable con disco `-drive cache=unsafe` sobre una imagen qcow2 temporal.
  2. Dentro, un bucle de operaciones Foker con un registro de la última operación confirmada por la API.
  3. Matar el proceso QEMU (`kill -9`) en un instante aleatorio con semilla, sin apagar la VM.
  4. Arrancar, ejecutar `foker recover` y comprobar I1–I4, I9 y que toda operación confirmada antes del corte
     sigue presente.
  5. Repetir con `dm-flakey` (`drop_writes`) en Linux con privilegios y con Btrfs y XFS.

### 7.4 Inyección de fallos

`scripts/ftie6-faults.ts --runs 10 --minor 3 --timed 20 --seed 6006`: SIGKILL real en un proceso hijo,
`recover` dos veces, invariantes y reintento.

| Medida | Valor |
|---|---|
| Ejecuciones | 730 (445 s) |
| Escenarios nombrados alcanzados (operación × punto) | 72 |
| Kills temporizados con semilla (posiciones sin punto nombrado) | 180, todos interrumpidos |
| Ejecuciones por punto crítico alcanzado (`task.*`, `commit.*`, `authz.*`) | 10 |
| Ejecuciones por punto `durable.*` y `lock.*` | 3 |
| Violaciones | 0 |

- Operaciones: submit (con aprobación y sin ella), approve (sin commit y con commit obligatorio), commit
  (desde VALIDATED y desde APPROVED), reject, cancel y `consume`.
- Puntos alcanzados: los 8 de journal, durable y lock en cada operación de tarea; los 3 de commit en los dos
  commits; los 2 de `authz` en `consume`. Los 45 pares no alcanzados (p. ej. `commit.*` en approve) son puntos
  que la operación no atraviesa: se cuentan aparte, no como superados.
- Invariantes: ledger íntegro, sin journal pendiente, recover idempotente y sin cambiar refs, `git fsck`
  limpio, estado ∈ {origen, destino}, último evento = estado, HEAD avanzado ⇔ COMPLETED por commit con
  `evidence` verificable, un solo commit, sin COMPLETED duplicado, reintento converge; en `consume`, marcador
  resuelto o informado, sin reconsumo ni doble aplicación.
- Reglas documentadas que el arnés respeta (no son violaciones):
  - un submit cortado tras `RUNNING → VALIDATING` queda en VALIDATING; `recover` no lo toca y el siguiente
    submit lo recupera bajo lock (FTIE-2);
  - un `consume` sin tarea (`trust.*`) cortado queda gastado e indeterminado y se informa como
    `human_required` en cada recover (FTIE-5 §7, [P]).
- Evidencia: [evidence/ftie-6-faults.json](evidence/ftie-6-faults.json).
- Desglose reproducible de las 730 ejecuciones (de `ftie-6-faults.json`):
  - 72 escenarios únicos alcanzados = 9 operaciones × puntos atravesados, sobre 13 puntos únicos.
  - 496 ejecuciones nombradas: 40 escenarios críticos × 10 = 400; 32 escenarios `durable.*`/`lock.*` × 3 = 96.
  - 45 pares no alcanzados (una ejecución cada uno, sin repetición).
  - 9 ejecuciones de referencia sin fallo (miden la duración) y 180 kills temporizados (20 por operación).
- Objetivo de 100 escenarios: **parcial**. Hay 72 escenarios nombrados únicos. Los 180 kills temporizados
  son posiciones distintas con semilla, pero no se sabe qué instrucción interrumpen y algunos pueden caer
  antes de cargar el motor. Las repeticiones no se cuentan como escenarios.
- Límites: `faultPoint` mata en la primera aparición del punto; los kills temporizados cubren el resto sin
  saber qué instrucción interrumpen. No se inyectan errores de E/S (ENOSPC, EIO) ni cortes de energía.

### 7.5 Concurrencia

`scripts/ftie6-concurrency.ts --reps 10 --lock-iters 40`: procesos Node independientes con barrera de inicio
común. 16 núcleos. Latencia por proceso desde la barrera (ms).

| N | approve misma tarea p50/p95/p99 | commit misma tarea p50/p95/p99 | consume mismo nonce p99 | espera de lock p50/p95/p99/máx | lock (adq./s) |
|---|---|---|---|---|---|
| 2 | 225 / 263 / 263 | 256 / 290 / 290 | 4,8 | 0,1 / 0,8 / 64 / 64 | 667 |
| 4 | 268 / 307 / 331 | 294 / 330 / 337 | 4,7 | 0,1 / 1,4 / 143 / 166 | 658 |
| 8 | 345 / 443 / 469 | 378 / 473 / 513 | 4,6 | 0,1 / 32 / 180 / 255 | 660 |
| 16 | 555 / 717 / 779 | 576 / 740 / 787 | 11,9 | 0,1 / 80 / 329 / 792 | 650 |

- Invariantes, 0 violaciones: approve y commit tienen exactamente un ganador por repetición (los demás
  `FKR-TSK-002`), un COMPLETED, un commit, ledger íntegro y `commit verify` en `verified`; `consume`, un
  consumo (los demás `replay`); lock, 0 solapes y ningún proceso agota `waitMs`.
- Inanición: no se observa (máximo 792 ms frente a la cota de 10 s), pero la cola crece con N porque el
  backoff es aleatorio y sin FIFO: quien libera suele readquirir (p50 0,1 ms). Garantía: espera acotada por
  `waitMs`, no equidad.
- Throughput del lock estable (~650 adquisiciones/s con 1 ms de sección crítica): no colapsa con N.
- Tareas distintas en un mismo worktree no se prueban como concurrentes: el Baseline Integrity Gate rechaza
  cambios ajenos al alcance (diseño). Worktrees concurrentes: §7.2.
- Evidencia: [evidence/ftie-6-concurrency.json](evidence/ftie-6-concurrency.json).

### 7.6 Benchmark

`bench-ftie5.ts --n 15` en el CLI aprobado (`e4a0839`) y en el candidato, misma máquina, en secuencia
(mediana / p95, ms):

| Medida | e4a0839 | Candidato |
|---|---|---|
| Escritura durable | 0,12 / 1,93 | 0,17 / 2,15 |
| Lock sin contención | 0,22 / 0,73 | 0,22 / 0,83 |
| Lock, 8 adquirentes (total) | 20,4 / 28,5 | 24,9 / 32,6 |
| Ciclo de ledger FTIE-5 | 13,7 / 33,7 | 13,3 / 32,5 |
| `consume` | 0,30 / 0,90 | 0,35 / 0,89 |
| `task commit` | 115,6 / 121,1 | 120,9 / 123,9 |
| Recuperación tras `update-ref` | 13,1 / 14,3 | 15,1 / 15,4 |
| `recover` del repositorio | 11,1 / 11,3 | 11,6 / 12,8 |

- El candidato no modifica esas rutas: las diferencias son ruido de medida.
- Cambio real: `commit verify` (FTIE-6A) lee la policy del padre y del commit y el diff. `bench-ftie4.ts`
  (n=5): +7 ms con 0 cambios previos (29 → 36) y +38 ms con 450 (29 → 67).
- Límite MCP de 9000 tokens: sin cambios (no se toca MCP).

## 8. Plan propuesto para FTIE-7

Decisiones tomadas en [ADR-050](../adr/ADR-050-ftie7-linealizacion-y-raiz-de-confianza.md): punto 1 → opción B
(FTIE-7.1, hecho en el candidato de [ftie-7.md](ftie-7.md)); punto 2 → modelo híbrido (FTIE-7.2); punto 3 →
raíz de confianza externa (FTIE-7.4); punto 4 → aplazado. Plan original:

Cada punto necesita autorización propia. Los marcados con † cambian protocolo o política protegida.

1. † A1: releer el registro bajo el lock de la tarea, o lock compartido con `registry.lock`, para que una
   revocación confirmada antes del consumo siempre gane (§5).
2. † Desviación A: autorización firmada propia para `task.commit` en `enforced` (R5/E, R5/EA).
3. Verificador externo (CI) con registro protegido y sello temporal confiable (RFC 3161 o log de
   transparencia) para recuperar la validez histórica de firmas de claves rotadas (P1-11 residual; ADR-048,
   decisión 9).
4. Prueba de corte de energía en VM desechable y `dm-flakey`, Btrfs y XFS (procedimiento §7.3; necesita
   autorización de privilegios).
5. Endurecimiento sin cambio de protocolo: `appendDurable` con `fsync` de directorio al crear; inyección de
   errores de E/S (ENOSPC, EIO); `faultPoint` desactivado fuera de pruebas (P3 O2).
6. Equidad del lock (cola tipo ticket) si la cola de espera de §7.5 resulta relevante en uso real.
7. FSDE-P1-07: el pack de contexto omitió `verify-commit.ts` (registrado; Project Map y Context Engine sin
   cambios en FTIE-6).
