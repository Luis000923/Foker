# FTIE · Foker Transactional Integrity Engine

Incremento correctivo de FSDE-P0-02 ([problemas.md](problemas.md)). Decisión de arquitectura en
[ADR-048](../adr/ADR-048-ftie-integridad-transaccional.md). Este documento recoge FTIE-0: auditoría,
reproducción, modelo de amenazas y diseño de FTIE-1 a FTIE-7. **No hay nada implementado.** La
implementación espera la autorización humana sobre la arquitectura y el modelo de amenazas.

Base auditada: `7645f512eb3da078120b19e5df0db8e8221014e7`, árbol `7bb6066c69a460d4447c00160d754cea80b0f00d`.

## 1. Auditoría

Tipos de veredicto:

- **Confirmado**: reproducido en un fixture.
- **Inspección**: confirmado leyendo el código, sin reproducción dinámica.
- **Hipótesis**: plausible, pendiente de demostrar.
- **Limitación**: propiedad de la arquitectura, no un error puntual.

| Defecto reportado | Veredicto | Evidencia |
|---|---|---|
| La evidencia no contiene hashes de todos los archivos modificados | Confirmado | R2: la evidencia guarda `changes` (rutas), `map_hash` y gates; ni hash de contenido ni árbol |
| El hash del Project Map no cubre todos los tipos | Confirmado | R6: reescribir `AGENTS.md` o `Cargo.toml` tras el submit deja `verify` en `matches=true`; reescribir `a.ts` lo detecta |
| `TaskStore.human()` no comprueba el contenido actual | Confirmado | `packages/engine/src/tasks/index.ts:292`: solo valida estado y formato del actor. R1: el contenido cambia en Markdown, `AGENTS.md`, `Cargo.toml`, un archivo nuevo, uno borrado y permisos; `approve` da `COMPLETED` |
| `cli:${username}` no demuestra intervención humana | Confirmado | R4: la API acepta `cli:alguien-que-no-existe`. R3 y R3c: el CLI acepta procesos sin persona |
| Un proceso del mismo usuario invoca operaciones protegidas | Confirmado | R3: `--ci` con `CI=true` aprueba sin TTY (`packages/cli/src/commands/tasks.ts:88`). R3c: `script -qec` crea un pseudo-terminal y responde «s». R4: API directa. R7: `TrustStore.approve` por API |
| La aprobación no está vinculada criptográficamente al contenido | Confirmado | R1. El registro `approvals[]` solo guarda acción, actor, fecha y motivo |
| El commit no queda vinculado a la evidencia | Confirmado | R5: tarea `COMPLETED` y commit de un árbol distinto del validado, sin detección |
| La telemetría variable afecta `task verify` (P2-07) | Confirmado | R9: con contenido idéntico, un check con salida variable da `matches=false`. `comparable()` (`gates.ts:593`) solo excluye `duration_ms`; `output_tail` y los mensajes con hora entran en la comparación |
| La evidencia no basta para reconstruir un intento anterior | Limitación | No se escribe ningún objeto Git del candidato, ni árbol ni manifiesto. Tras ediciones posteriores el contenido validado es irrecuperable. Fue lo que pasó en 6.1A, intento 1 |

Hallazgos nuevos de FTIE-0:

| Id | Hallazgo | Veredicto |
|---|---|---|
| N1 | Los archivos sucios antes de `begin` quedan fuera del delta de la tarea, así que policy no los ve (`baselineText`, `gates.ts:211`), pero entran en el commit. Así un `AGENTS.md` modificado antes de `begin` se commitea sin aprobación | Confirmado (R8) |
| N2 | `--ci` con `CI=true` convierte `approve`, `reject` y `unblock` en no interactivos. Cualquier proceso puede fijar esa variable | Confirmado (R3) |
| N3 | `unblock --scope` amplía el alcance del agente con la misma autorización débil que `approve` | Inspección (`index.ts:304`) |
| N4 | `withLock` (`storage.ts:16`) no detecta locks huérfanos. Un fallo dentro del cuerpo deja el lock y el ledger queda «ocupado» para siempre: falla cerrado, pero afecta a la disponibilidad | Inspección |
| N5 | `atomicJson` hace `rename` sin `fsync` del archivo ni del directorio. Tras un corte de energía el registro puede quedar vacío o en su versión anterior | Hipótesis (depende del sistema de archivos) |
| N6 | `events.jsonl` es un registro de solo anexado sin encadenamiento. Editarlo o truncarlo no deja rastro | Inspección |
| N7 | MCP no expone `approve`, `reject`, `unblock` ni `trust`: solo los alcanza el CLI o la API de Node | Inspección (positivo) |

## 2. Reproducción controlada

`scripts/ftie-repro.ts` crea un repositorio Git temporal por escenario, con `HOME` y `XDG_CONFIG_HOME`
temporales y su propio `trust.json`. El perfil del fixture solo usa el check integrado `secrets` y un
check `clock` para P2-07. No toca tareas reales, el trust de la persona ni este repositorio.

```bash
pnpm build && node scripts/ftie-repro.ts --json /tmp/ftie-repro.json
```

Resultado sobre `7645f51`: los escenarios R1 a R9 reproducen el defecto y R3b es el control negativo.
En FTIE-6 las expectativas se invierten y se convierten en pruebas de regresión.

## 3. Modelo de amenazas

Propiedades:

- **Integridad**: el contenido validado, aprobado y commiteado es el mismo.
- **Autenticidad**: la evidencia la produjo el verificador declarado.
- **Autorización**: una persona habilitada decidió esta operación sobre este contenido.
- **Disponibilidad**: un fallo no bloquea el trabajo indefinidamente.
- **No repudio**: un tercero puede comprobar quién firmó. Solo existe con firmas asimétricas y claves
  que el firmante controla en exclusiva.

| Actor | Capacidades | Objetivo de FTIE |
|---|---|---|
| A1 · Agente autorizado y cooperativo | Edita dentro del alcance. Ejecuta el CLI | Detectar errores accidentales: cambios tras el submit, aprobaciones del intento equivocado |
| A2 · Agente que malinterpreta instrucciones | Igual que A1. Puede ejecutar `approve` si cree que se lo pidieron | Impedir que complete una operación protegida sin credencial humana (L2) |
| A3 · Agente con prompt injection | Igual que A5 dentro de la sesión: shell como el usuario | Como A5 |
| A4 · Agente comprometido | Igual que A5 | Como A5 |
| A5 · Proceso malicioso del mismo usuario | Lee y escribe el repo, `.foker/`, `~/.config/foker/`, el código de Foker y los hooks. Crea ptys. Usa el socket de `ssh-agent` | Sin credencial con presencia física (L2b) no puede producir una autorización válida. Puede manipular el verificador local, así que solo una verificación externa (CI con firmantes protegidos o L3) lo detecta |
| A6 · Usuario local diferente | Sin acceso de escritura al repo ni a `$HOME` del usuario, con permisos correctos | Fuera de su alcance si los permisos son correctos. FTIE comprueba que `.foker/` no sea escribible por otros |
| A7 · Atacante con escritura en el repositorio remoto | Empuja commits y ramas | Los commits sin atestación válida no pasan el verificador de CI. Requiere ramas protegidas |
| A8 · Atacante con acceso a `.foker/` | Reescribe evidencia, aprobaciones y eventos, y recalcula hashes | Hashes y cadena no resisten. Las firmas sí: no puede firmar sin la clave. Solo puede borrar, y borrar falla cerrado |
| A9 · Atacante con la credencial de autorización | Firma lo que quiera mientras la tenga | Fuera de garantía. Se mitiga con expiración, nonce de un solo uso, revocación en `allowed_signers` y FIDO2 con PIN (UV) |
| A10 · Administrador del sistema | Control total | Fuera de garantía |

**Límite explícito:** FTIE no promete resistencia contra un proceso que controla a la vez el
sistema, el verificador y la credencial. Contra A3, A4 y A5, la verificación local es **evidencia
manipulable**. La garantía la dan la firma (no la pueden falsificar sin la credencial) y un
verificador fuera de su alcance (CI con lista de firmantes en rama protegida, o L3).

### Fronteras de confianza

1. **Persona ↔ máquina.** La credencial con presencia (FIDO2) o un servicio de otra cuenta (L3). El
   TTY no es frontera (R3c).
2. **Cuenta de usuario ↔ otras cuentas.** Permisos POSIX de repo, `$HOME` y sockets. Frontera real
   frente a A6, no frente a A5.
3. **Máquina local ↔ verificador remoto.** CI o rama protegida con lista de firmantes que A5 no puede
   modificar. Frontera real frente a A5 y A7.
4. **Contenido ↔ identidad.** Árbol Git más el manifiesto SHA-256. Es integridad, no autoría.

Dentro de la cuenta del usuario, el código de Foker, `.foker/`, los hooks y `allowed_signers` local
pertenecen a la misma zona que el agente.

### Matriz de garantías

Leyenda: **sí** = la operación queda bloqueada o se detecta; **local** = se detecta solo si el
verificador local no fue manipulado; **CI** = la detecta el verificador externo; **no** = sin garantía.

| Ataque | Hoy | L1 + FTIE | L2a (clave software) | L2b (FIDO2 UP/UV) | L3 / CI |
|---|---|---|---|---|---|
| A1: cambio accidental tras validar | no | sí | sí | sí | sí |
| A2: aprobación sin persona | no | no | sí, salvo agente con acceso a la clave | sí | sí |
| A5: aprueba con pty, `--ci` o API | no | no | no si la clave está en un agente sin confirmación | sí: no puede tocar la llave | sí |
| A5: sustituye el contenido tras aprobar | no | local | local | local | CI |
| A5: reescribe evidencia o aprobación | no | no | firma: sí; evidencia: local | firma: sí; evidencia: local | CI |
| A5: reemplaza `allowed_signers` o el verificador local | no | no | no | no | CI |
| A5: pide al humano que toque la llave para otro desafío | no | no | no | parcial: ver §5.6 | L3 con pantalla de confianza |
| A8: reutiliza una aprobación en otro intento | no | sí | sí | sí | sí |
| A9: credencial robada | no | no | no | no si exige PIN | expiración y revocación |

## 4. Alternativas evaluadas

| Tema | Alternativas | Decisión |
|---|---|---|
| Identidad del candidato | (a) solo el mapa; (b) manifiesto del delta; (c) árbol Git de índice temporal; (d) árbol Git más manifiesto completo SHA-256 | **(d)**. El árbol cuesta 5 ms y sirve al commit gate (`commit-tree` exacto). El manifiesto completo cuesta 38 ms sobre 505 archivos y 56 MB, y no depende de SHA-1 |
| Hash | SHA-256 o BLAKE3 | **SHA-256** para identidades de seguridad: estándar de SSHSIG, in-toto, `sha256sum` y Git sha256. Está en `node:crypto` sin dependencias. BLAKE3 se queda para el mapa (caché interna), donde la velocidad importa y no es identidad |
| Serialización | JSON canónico del núcleo (`foker-map/src/canonical.rs`), RFC 8785 o líneas TSV | Escritor canónico en TS restringido a strings ASCII o UTF-8 y enteros. Con esa restricción coincide con el JSON canónico de Rust y con JCS. El manifiesto de 6.1A en TSV era ambiguo ante tabuladores en rutas |
| Validación | (a) en sitio con captura antes y después; (b) snapshot aislado (`git worktree` sobre un commit temporal del árbol) | **Ambos modos.** La evidencia declara el modo. Por defecto (a), si FTIE-6 mide (b) demasiado caro. Ver §7.3 |
| Evidencia | Archivo plano por intento, event sourcing con cadena, in-toto/DSSE completo | Evidencia v2 en dos partes (estable y telemetría), eventos encadenados y forma compatible con in-toto Statement (`subject.digest.sha256`) sin adoptar el marco entero |
| Autorización | TTY, contraseña propia, Ed25519 de `node:crypto`, SSHSIG (`ssh-keygen -Y`), GPG, FIDO2 o WebAuthn directo, servicio aislado | **SSHSIG** con namespace `foker-approval@v1`. Sin dependencias nuevas: OpenSSH ≥ 8.2 del sistema, verificado 10.6. Admite claves `sk-ssh-ed25519` con presencia (UP) y PIN (UV), y la verificación comprueba la marca UP. Es el mismo formato que la firma de commits de Git. Ed25519 de Node no aporta presencia humana. WebAuthn requiere un origen y una UI: queda en L3 |
| Vínculo del commit | Hook local, `commit-tree` controlado, trailers, notas Git y CI | `foker task commit`, que usa `commit-tree` del árbol aprobado y `update-ref` con compare-and-swap. Lleva trailers y una atestación en `refs/notes/foker`. El hook es opcional y no es frontera. CI es la verificación externa |

## 5. Diseño

### 5.1 Candidate Snapshot Engine (FTIE-1)

> **Implementado en FTIE-1 con un cambio respecto de este diseño.** El índice temporal es nuevo y se
> rellena desde los bytes crudos, no con `git add -A`. Así se evitan filtros clean y la caché de estado
> del índice. El detalle vigente está en [ftie-1.md](ftie-1.md); lo que sigue es el diseño de FTIE-0.

- El **candidato** es el contenido del working tree: archivos rastreados más los no rastreados que
  `.gitignore` no excluye. El índice de la persona no se toca: se usa un índice temporal
  (`GIT_INDEX_FILE` = copia del índice, `git add -A`, `git write-tree`). Efecto lateral: se escriben
  blobs en `.git/objects`, inocuos y recolectables por `gc`.
- **Staged frente a no staged.** Manda el working tree. El commit gate commitea ese árbol, así que lo
  staged que difiera del working tree no entra, igual que con `commit -a`. El comportamiento queda
  documentado.
- **Tipos de entrada.**
  - Archivo: modo `100644` o `100755`. Se registra el SHA-256 de los bytes del working tree.
  - Symlink: modo `120000`. Se registra el hash del destino como texto, sin seguirlo.
  - Submódulo: modo `160000`. Se registra el oid del commit, sin recursión (limitación documentada).
  - Binario: se trata como cualquier archivo.
  - Renombrado: aparece como borrado más alta. El manifiesto es completo, sin heurísticas de rename.
- **Filtros Git** (`.gitattributes`, LFS, `autocrlf`). El blob del árbol es el resultado del clean
  filter, así que se registran dos identidades por entrada: `sha256` de los bytes crudos y `git_oid`
  del blob. Cada gate compara la que le corresponde.
- **Secretos.**
  - Una ruta que cumple `secret_globs` y no está ignorada bloquea la captura (fail-closed).
  - El manifiesto no incluye contenido. De esas rutas solo marca `redacted: true` y omite el hash,
    porque el hash de un secreto de baja entropía es atacable por fuerza bruta.
- **Archivos ignorados que influyen en los checks** (`node_modules/`, `dist/`, `target/`, addon nativo):
  - No forman parte del candidato.
  - La evidencia registra `inputs`: digest de los lockfiles (ya rastreados), versiones de la cadena de
    herramientas (node, pnpm, rustc, cargo, git, foker más build id) y el digest opcional de globs
    declarados en `validation.inputs`.
  - Lo no declarado queda fuera de la garantía. El modo aislado lo reduce.
- **Identidades.**
  - `repo_id` = SHA-256 de los commits raíz ordenados (`git rev-list --max-parents=0 <base>`).
  - `worktree_id` = SHA-256 de `realpath(git-dir)` y `realpath(toplevel)`.
  - `base_commit` = `baseline.git_head`.
  - `scope_digest` = digest canónico de `scope.paths`.
- **N1 (sucios antes de `begin`).** El delta de policy se calcula contra `base_commit`, no contra la
  instantánea de `begin`: todo lo que irá al commit pasa por scope y policy. Los archivos sucios
  previos que estén fuera del alcance bloquean (`policy/preexisting-dirty`) hasta que la persona los
  incluya, los deje aparte o los commitee.

### 5.2 Manifest Engine (FTIE-1)

```json
{
  "schema": "foker.manifest/1",
  "algorithm": "sha256",
  "repo_id": "sha256:…",
  "worktree_id": "sha256:…",
  "base_commit": "<oid>",
  "git_tree": "<oid>",
  "scope_digest": "sha256:…",
  "entries_count": 505,
  "entries_digest": "sha256:…"
}
```

- **Entradas.** Una línea JSON canónica por entrada:
  `{"git_oid":"…","mode":"100644","path":"a/b.ts","sha256":"…","size":123,"type":"file"}`.
  - Orden: bytes UTF-8 de `path`.
  - Separador: `\n`.
  - `entries_digest`: SHA-256 de la concatenación.
- **`manifest_digest`** = SHA-256 de la cabecera canónica.
- **Rutas.** Se reciben de Git con `-z`. Se rechaza el UTF-8 inválido (fail-closed) y no se aplica
  normalización Unicode: se conservan los bytes.
- **Almacenamiento.** Contenido direccionado en `.foker/objects/sha256/<aa>/<resto>`; las entradas se
  comprimen con gzip.
- **Delta.** Se deriva comparando con el árbol de `base_commit`, no se almacena.
- **Rendimiento.** Se rehashea siempre en cada captura (38 ms aquí). Una caché por `(dev, ino, size,
  mtime_ns, ctime_ns)` queda como optimización futura con protección racy-git, nunca como fuente de
  verdad.

### 5.3 Validation Transaction Engine (FTIE-2)

Pasos:

1. `capture_pre` (árbol más manifiesto) dentro del lock del worktree.
2. Validación.
3. `capture_post`.
4. Si `pre ≠ post`, la evidencia sale con `result: INVALIDATED` y no avanza.

Modos:

- **`in_place`**, el actual. Detecta los cambios presentes al final, pero no un cambio temporal
  restaurado antes de `capture_post` (TOCTOU). Frente a A1 y A2 basta, con el lock y sin escrituras
  concurrentes. Frente a A5 no garantiza nada.
- **`snapshot`.**
  - Ejecución: `git commit-tree <tree>` sin rama y `git worktree add --detach` en
    `.foker/tmp/<id>`, donde corren los checks.
  - Qué garantiza: el contenido evaluado es exactamente el árbol, sea cual sea el working tree.
  - Coste: instalación de dependencias (`pnpm install --offline --frozen-lockfile`) y compilación (con
    `CARGO_TARGET_DIR` compartido, aunque las rutas absolutas pueden invalidar fingerprints).
  - FTIE-6 lo mide. Si cuesta más de 2× el submit actual, queda opcional y la evidencia declara el modo.
- **Configuración efectiva.** La evidencia guarda:
  - `config_digest` (SHA-256 de validation más `env_allowlist`, equivalente a `commandsHash`);
  - `policy_digest` (policy efectiva canónica);
  - `profile`;
  - por check, `command_digest` (argv canónico más el entorno filtrado: solo nombres, sin valores).
- Si la configuración o la policy cambian entre validación y aprobación, la evidencia queda inválida.

### 5.4 Sealed Evidence Engine (FTIE-2, resuelve P2-07)

- **Ubicación.** `.foker/runs/<task>/<attempt>/r<revision>/`, con `evidence.json` (estable) y
  `telemetry.json` (variable). Ambos se escriben con `wx`, nunca se sobrescriben y cada revisión es
  un directorio nuevo.
- **Contenido estable** (`schema: foker.evidence/2`):
  - identidad: `task_id`, `attempt`, `revision`, `mode`;
  - capturas: `capture_pre` y `capture_post` como `{git_tree, manifest_digest}`, y `base_commit`;
  - contexto: `repo_id`, `worktree_id`, `scope_digest`, `policy_digest`, `config_digest`, `profile`,
    `inputs`;
  - gates: `{gate, status, findings: [{rule, file, line}]}`;
  - checks: `{check, command_digest, status, exit_code, findings_digest}`;
  - `verifier`: `{foker_version, build_id}`;
  - `result`.
  - `evidence_digest` = SHA-256 canónico de todo lo anterior.
- **Telemetría:** horas, duraciones, `output_tail` y mensajes de hallazgos. Se referencia por digest
  desde un evento, pero no entra en la equivalencia.
- **`task verify`:**
  - recalcula la parte estable y compara campo a campo;
  - devuelve `content_equal`, `checks_equal`, `environment_equal` y la lista de diferencias;
  - escribe su resultado aparte, en `verify-<n>.json`, y nunca toca la evidencia original.
  - El fallo de P2-07 queda reflejado en `checks_equal` solo si cambian el estado o el código de salida.
- **Eventos.** `events.jsonl` encadenado: cada evento lleva `seq` y `prev` (SHA-256 del evento
  anterior). El hash de la cabeza va en cada aprobación firmada y en el trailer del commit. Así una
  edición local es detectable contra ese ancla, aunque no sea inmutable: A8 puede reescribir todo
  menos las firmas.

### 5.5 Human Authorization Engine (FTIE-3)

Niveles (`authorization.required_level` por operación en la policy; ruta protegida):

| Nivel | Mecanismo | Qué garantiza | Qué no |
|---|---|---|---|
| L0 | Declarativo (`actor`) | Registro | Nada sobre identidad ni presencia |
| L1 | Confirmación TTY sin `--ci` | Evita errores accidentales de A1 | A2 a A5 la satisfacen (R3c) |
| L2a | SSHSIG con clave software (`ssh-ed25519`) | Que alguien con la clave firmó ese desafío | Si la clave está en `ssh-agent` sin `ssh-add -c` o sin passphrase, A5 firma. Foker no puede comprobarlo y lo declara |
| L2b | SSHSIG con `sk-ssh-ed25519` (FIDO2), `allowed_signers` sin `no-touch-required`; con `verify-required` = UV | Que hubo presencia física (y PIN con UV) en el momento de la firma. La firma lleva la marca UP/UV que `ssh-keygen -Y verify` comprueba | La llave no muestra el contenido (§5.6, «lo que ves es lo que firmas») |
| L3 | Servicio de autorización en otra cuenta del sistema o en CI con revisores obligatorios | Una pantalla de confianza y un verificador fuera del alcance de A5 | Disponible si la plataforma lo permite; fuera de este incremento salvo el verificador de CI |

Operaciones protegidas:

- `task.approve`, `task.reject`, `task.unblock` (amplía alcance, N3), `task.commit` y `trust.approve` (R7).
- `reject` puede quedarse en L1: es la dirección segura, aunque consume intentos.
- `--ci` deja de servir para `approve`, `unblock` y `trust` en el protocolo 2. En CI se aporta una firma (`--signature`).

### 5.6 Authorization Challenge (FTIE-3)

```json
{
  "protocol": "foker.authz/1",
  "operation": "task.approve",
  "task_id": "tsk_…",
  "attempt": 2,
  "evidence_revision": 1,
  "repo_id": "sha256:…",
  "worktree_id": "sha256:…",
  "base_commit": "<oid>",
  "candidate": { "git_tree": "<oid>", "manifest_digest": "sha256:…" },
  "evidence_digest": "sha256:…",
  "policy_digest": "sha256:…",
  "config_digest": "sha256:…",
  "events_head": "sha256:…",
  "principal": "luis@foker",
  "nonce": "<128 bits base64url>",
  "issued_at": "2026-12-09T12:00:00Z",
  "expires_at": "2026-12-09T12:15:00Z"
}
```

- `foker task approval-request ID` genera el desafío y guarda el nonce pendiente en el registro de la
  tarea, uno solo por intento y operación.
- También imprime un resumen legible:
  - operación, intento y árbol;
  - archivos cambiados frente a la base;
  - gates;
  - `git diff --stat <base> <tree>`;
  - expiración;
  - el SHA-256 del desafío.
- La persona firma con
  `ssh-keygen -Y sign -n foker-approval@v1 -f <clave> challenge.json`; Foker puede invocarlo, y el
  toque es el paso humano. Después aporta la firma con `foker task approve ID --signature challenge.json.sig`.
- **Replay:**
  - el nonce es de un solo uso y se consume en la misma transacción que la transición;
  - expira a los 15 minutos (configurable);
  - va ligado a intento, revisión y operación.
- **Sustitución:** el árbol y el manifiesto se recapturan y se comparan con el desafío.
- **Confusión entre repositorios:** `repo_id` y `worktree_id`.
- **Confusión entre operaciones:** campo `operation` más el namespace SSHSIG.
- **«Lo que ves es lo que firmas».** Una llave FIDO2 no tiene pantalla. Si A5 controla la terminal
  desde la que se pide la firma, puede mostrar un resumen y pedir la firma de otro desafío. Por eso:
  - la persona ejecuta `approval-request` y la firma en su propia terminal, nunca a petición de una
    sesión de agente;
  - una petición de toque inesperada se rechaza;
  - el desafío firmado se guarda junto a la aprobación, de modo que `verify-commit` muestra qué se
    firmó realmente.

  Solo L3, con una pantalla de confianza, cierra este hueco.

### 5.7 Approval Integrity Gate (FTIE-4)

Bajo el lock del worktree y de la tarea, en este orden. Cualquier discrepancia rechaza la transición:

1. Estado `AWAITING_APPROVAL`.
2. El intento y la revisión del desafío son los actuales.
3. El SHA-256 de `evidence.json` coincide con el registrado en el evento.
4. La firma SSHSIG es válida, con el namespace correcto, y su principal aparece en `allowed_signers`
   con el nivel exigido.
5. El nonce está pendiente y no consumido, y la autorización no ha expirado.
6. Recaptura: el árbol y el manifiesto actuales coinciden con los del desafío y la evidencia.
7. `policy_digest` y `config_digest` actuales coinciden.
8. `events_head` coincide con la cadena.

Resultado:

- Si todo cuadra, se pasa a `APPROVED` y se guarda la aprobación firmada (desafío más firma) como
  objeto direccionado.
- Si fallan 6, 7 u 8, la evidencia queda invalidada (evento `evidence_invalidated`) y la tarea pasa a
  `RUNNING` con `next_action: resubmit`. El intento no se consume y la revisión se incrementa. La
  aprobación vieja no vale para la revisión nueva.

### 5.8 Commit Integrity Gate (FTIE-4)

`foker task commit ID [-m mensaje]`, bajo el lock del worktree:

1. Estado `APPROVED`, o `VALIDATED` si no hacía falta aprobación. La autorización del commit es la
   misma aprobación o, sin aprobación previa, una firma con la operación `task.commit`.
2. Recaptura igual al árbol validado y aprobado. `HEAD` igual a `base_commit`; si no, hay que
   revalidar.
3. `git commit-tree <tree> -p <base>` con trailers:
   - `Foker-Task`, `Foker-Attempt`;
   - `Foker-Evidence: sha256:…`, `Foker-Approval: sha256:…`, `Foker-Events: sha256:…`.
   - Firma SSH del commit opcional (`-S`).
4. `git update-ref <rama> <nuevo> <base>`: compare-and-swap. Falla si la rama se movió.
5. Se lee el commit resultante y se comprueba que su árbol es exactamente el aprobado.
6. Se actualiza el índice a `HEAD` y se documenta, porque equivale a `commit -a`. Después se escribe
   una atestación en `refs/notes/foker`: evidencia estable más aprobación firmada, en forma
   compatible con in-toto Statement.
7. La tarea pasa a `COMPLETED`.

- **Hook `pre-push` opcional.** Verifica los trailers. Es una ayuda, no una frontera, porque A5 puede
  borrarlo.
- **CI.** `foker verify-commit <rev>` con `allowed_signers` leído de la rama protegida. Comprueba
  firma, árbol y cadena, y puede volver a ejecutar los checks sobre el árbol. Es la única garantía
  frente a A5 y A7.
- Los commits históricos no se modifican.

### 5.9 Máquina de estados (FTIE-5)

Protocolo 1 (legacy): sin cambios. Las tareas existentes y su evidencia v1 conservan el significado
de `COMPLETED` (validada o aprobada, sin commit verificado). `task status` añade `integrity: "legacy"`.

Protocolo 2 (`protocol: 2` en `begin`, activado por `tasks.protocol: 2` en la configuración protegida):

```text
RUNNING ─submit─▶ VALIDATING ─┬─▶ REJECTED ─retry─▶ RUNNING
                              ├─▶ BLOCKED ─unblock(L2)─▶ RUNNING
                              ├─▶ FAILED
                              ├─▶ VALIDATED ─────────────┐
                              └─▶ AWAITING_APPROVAL ─approve(L2, gate)─▶ APPROVED ─┤
                                   │  reject ─▶ REJECTED                         │
VALIDATED | AWAITING_APPROVAL | APPROVED ─deriva─▶ RUNNING (evidence_invalidated) │
VALIDATED | APPROVED ─commit gate─▶ COMPLETED (commit verificado) ◀──────────────┘
cualquiera no terminal ─cancel─▶ CANCELLED
```

Correspondencia con los nombres conceptuales:

| Nombre conceptual | En el protocolo 2 |
|---|---|
| Candidato capturado | Evento `candidate_captured` dentro de `VALIDATING` |
| Validación completada | `VALIDATED` o `AWAITING_APPROVAL` |
| Aprobación concedida | `APPROVED` |
| Evidencia invalidada | Evento más vuelta a `RUNNING` |
| Commit verificado | `COMPLETED` |

Los estados `VALIDATED` y `APPROVED` se añaden al enum de forma aditiva. Ambos salen con código 6
(acción pendiente), como `AWAITING_APPROVAL`.

### 5.10 Persistencia y concurrencia (FTIE-5)

- **Escritura atómica.** Temporal con `wx`, `fsync` del archivo, `rename` y `fsync` del directorio
  (N5).
- **Locks.**
  - Archivo con `{pid, host, started_at, op}` (N4).
  - Si el PID ya no existe en el mismo host, `foker task recover` lo rompe y lo registra como evento.
  - Las operaciones protegidas nunca rompen un lock sin dejar rastro.
  - Hay un lock por tarea y otro por worktree. El del worktree cubre captura, validación en sitio,
    aprobación y commit.
  - Los locks son cooperativos: no protegen frente a A5.
- **Recuperación (fail-closed).**
  - `VALIDATING` sin evidencia completa vuelve a `RUNNING`.
  - Aprobación escrita sin transición: se repite el gate; si el nonce ya está consumido, se aplica la
    misma aprobación de forma idempotente.
  - Commit hecho sin transición: si `HEAD` lleva el trailer `Foker-Task` y el árbol aprobado, se
    finaliza `COMPLETED`; si no, la tarea sigue en `APPROVED`.
  - Nunca queda una tarea `COMPLETED` sin un commit verificado.
- **Idempotencia.** Las transiciones llevan `client_token` (el campo ya existe).
- **Revocación.** Se retira la clave de `allowed_signers`. Las aprobaciones pendientes con esa clave
  fallan en el gate, y las ya commiteadas las marca el verificador de CI.

### 5.11 Compatibilidad y migración (FTIE-5)

- **Esquemas.**
  - `task.schema.json` recibe campos opcionales (`protocol`, `integrity`) y estados nuevos.
  - Nuevos esquemas: `evidence-v2`, `manifest`, `authz-challenge` y `attestation`, con tipos
    generados.
  - Las evidencias v1 no se reescriben ni ganan garantías retroactivas.
- **CLI.** Comandos nuevos: `task approval-request`, `task commit`, `verify-commit` y `task recover`.
  `approve` admite `--signature`. `--ci` en operaciones protegidas, protocolo 2: error explicativo.
- **MCP.** Expone `status` con `integrity` y `protocol`. Sigue sin exponer operaciones humanas (N7).
- **Adaptadores y scripts.** Hay que revisar quién lee `evidence.json` (`rg -n evidence.json scripts
  packages`) y que acepten v1 y v2.
- **CI/CD.** Paso opcional `verify-commit` documentado. Activarlo con ramas protegidas lo decide la
  persona.

## 6. Plan de implementación

Cada etapa se hace como una tarea Foker propia, con checkpoint en el [README](README.md) y cierre
mediante el procedimiento manual de §8.

| Etapa | Alcance | Aceptación | Pruebas |
|---|---|---|---|
| FTIE-1 | Snapshot y manifiesto (`packages/engine/src/integrity/`), escritor canónico en TS, almacén `.foker/objects` y N1 | Manifiesto determinista, igual en dos ejecuciones e independiente del índice. Índice de la persona intacto. Symlink, modo, borrado, binario, submódulo y secreto redactado cubiertos. Captura ≤ 60 ms en este repo | Unitarias y de propiedades sobre fixtures, más R2 y R8 invertidos |
| FTIE-2 ✔ ([ftie-2.md](ftie-2.md)) | Transacción de validación (`in_place` y `snapshot`) y evidencia v2 (estable más telemetría, revisiones). `verify` sin sobrescribir. P2-07 | Pre ≠ post invalida. R6 y R9 invertidos. Las evidencias v1 se siguen leyendo | Regresión R6 y R9, cambio durante la validación |
| FTIE-3 ◐ ([ftie-3.md](ftie-3.md)) | Niveles, desafío, SSHSIG (verificar con `ssh-keygen -Y verify`), `allowed_signers`, nonce y expiración. Restricción de `--ci` | Firma de otro intento, operación o repo, caducada o reutilizada: rechazo. Nivel calculado según el tipo de clave | Claves de prueba generadas en el fixture, con `sk` simulado por una lista de firmantes que exige UP. Sin claves reales |
| FTIE-4 ◐ ([ftie-4.md](ftie-4.md)) | Approval gate y commit gate, trailers, notas y `verify-commit` | R1, R3, R3c, R4 y R5 invertidos para el protocolo 2. Árbol del commit = árbol aprobado. CAS de la rama | Carrera entre aprobar y commitear, rama movida |
| FTIE-5 ◐ ([ftie-5.md](ftie-5.md)) | Estados del protocolo 2, recuperación, locks con PID, `fsync`, migración y esquemas | Ninguna interrupción deja `COMPLETED` falso. Tareas legacy intactas | Inyección de fallos en cada escritura, lock huérfano |
| FTIE-6 | Suite adversarial completa (§7) y benchmarks (§8.1) | Todos los casos del modelo de amenazas bloqueados o declarados fuera de garantía | `scripts/ftie-repro.ts` invertido y medido |
| FTIE-7 | Dogfooding en Foker con el protocolo 2 y L2 (si la persona dispone de clave), documentación y cierre | Una tarea real cerrada con commit verificado y `verify-commit` correcto | Revisión humana |

### Estimación

| Etapa | Complejidad | Código aproximado (TS más tests) | Riesgo principal |
|---|---|---|---|
| FTIE-1 | M | 600 + 500 | Rutas no UTF-8, filtros Git |
| FTIE-2 | M-L | 700 + 500 | Coste del modo `snapshot` y fingerprints de cargo |
| FTIE-3 | L | 600 + 500 | Probar UP/UV sin hardware: se acepta prueba con lista de firmantes y una verificación manual |
| FTIE-4 | L | 600 + 500 | Interacción con el índice y las ramas de la persona |
| FTIE-5 | L | 500 + 400 | Migración de consumidores del enum de estados |
| FTIE-6 | M | 300 + 600 | — |
| FTIE-7 | M | docs | Disponibilidad de una llave FIDO2 |

Sin crates ni paquetes npm nuevos: `node:crypto` (SHA-256), `git` y `ssh-keygen` del sistema.

## 7. Plan de pruebas adversariales (FTIE-6)

Todas se ejecutan sobre fixtures temporales, con un `HOME` temporal y claves generadas en el fixture.
Nunca se prueban sobre tareas reales.

| Caso | Mecanismo que lo bloquea | Etapa |
|---|---|---|
| Markdown, `AGENTS.md`, `Cargo.toml`, lockfile, Rust o TS modificados tras el submit | Recaptura en el approval gate | 4 |
| Archivo nuevo o eliminado tras validar | Manifiesto completo | 1, 4 |
| Cambio de permisos, sustitución de symlink | `mode` y `type` en el manifiesto | 1 |
| Cambio de configuración de checks o de policy | `config_digest` y `policy_digest` | 2, 4 |
| Aprobación de otro intento, reutilización, caducada | Campos del desafío, nonce y expiración | 3 |
| Evidencia alterada | Digest del evento más el desafío firmado | 2, 3 |
| Cambio entre aprobación y commit | Recaptura y `commit-tree` exacto | 4 |
| Carreras concurrentes (dos procesos aprobando o commiteando) | Lock del worktree y CAS de `update-ref` | 4, 5 |
| Interrupción durante la persistencia | Recuperación fail-closed | 5 |
| Reanudación de la tarea | `task status` y `recover` | 5 |
| Manipulación de telemetría | Excluida de la equivalencia y referenciada por digest | 2 |
| Agente sin credencial: `--ci`, pty o API | L2: la firma es obligatoria | 3, 4 |
| Archivo protegido sucio antes de `begin` (N1) | Delta contra `base_commit` | 1 |
| Cambio temporal restaurado durante la validación en sitio | **No bloqueado** en `in_place`: declarado. Bloqueado en `snapshot` | 2 |
| Reemplazo local de `allowed_signers` o del verificador | **No bloqueado** localmente: lo detecta `verify-commit` en CI | 4 |

### 7.1 Rendimiento

Medido en FTIE-0 sobre este repo: 505 archivos rastreados y 56 MB.

- `git write-tree` con índice temporal: 5 ms.
- SHA-256 de todos los archivos: 38 ms (Python, mejor de 3).

FTIE-6 medirá:

- tiempo de captura, hashing y verificación; CPU; RSS; almacenamiento por intento;
- sobrecoste de submit (2 capturas), approve (1 captura más `ssh-keygen -Y verify`) y commit
  (1 captura más `commit-tree`);
- coste del modo `snapshot`.

Objetivos: ≤ 150 ms de sobrecoste por operación en modo `in_place` y salida de CLI ≤ 15 líneas.
FTIE-1 midió 251 ms por captura completa en este repo, con dos pasadas sin caché
([benchmark](../benchmarks/ftie-1.md)). El objetivo de 150 ms no se cumple mientras se rehashee
todo. FTIE-6 decidirá si se acepta ese coste o se añade una caché segura. El
manifiesto completo se consulta bajo demanda con `foker task manifest ID`, y la salida JSON solo
lleva digests.

## 8. Bootstrap seguro

Mientras FTIE no esté integrado, cada tarea FTIE se cierra con el procedimiento manual de 6.1A:

1. Árbol candidato congelado con índice temporal.
2. Manifiesto SHA-256 completo fuera del árbol.
3. Validaciones del perfil default.
4. Submit.
5. Recomprobación del árbol y del manifiesto.
6. Aprobación humana explícita en la terminal de la persona.
7. Comprobación antes del commit.
8. Comprobación del árbol resultante.

Ninguna etapa usa las debilidades R3, R3c, R4 o R7 para aprobarse a sí misma, ni código de FTIE
todavía no aprobado para validar su propio cierre.

## 9. Decisiones pendientes de la persona

1. Aceptar el modelo de amenazas, sobre todo que la verificación local no es una frontera frente a un
   proceso del mismo usuario, y que la garantía frente a ese actor exige L2b más un verificador
   externo.
2. Mecanismo L2: SSHSIG con `ssh-keygen` del sistema. Decidir si se exige L2b (llave FIDO2) para
   `approve` en el repositorio de Foker.
3. Estados del protocolo 2 (`VALIDATED`, `APPROVED`) y `COMPLETED` como commit verificado.
4. Modo de validación por defecto (`in_place` o `snapshot`), tras la medición de FTIE-6.
5. Retirar `--ci` de las operaciones protegidas en el protocolo 2.
6. Atestaciones en `refs/notes/foker` y un paso `verify-commit` en CI con ramas protegidas.
