# CLI de Foker

Generado desde el registro de comandos. Regenerar con `UPDATE_SNAPSHOTS=1 ./node_modules/.bin/vitest run packages/cli/src/docs.test.ts`.

## Flags globales

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --dry-run | boolean | false | Previsualiza archivos sin escribir |
| --cwd | string | "" | Directorio de trabajo |
| --config | string | "" | Ruta de configuración |
| --json | boolean | false | Salida JSON |
| --quiet | boolean | false | Suprime salida humana |
| --debug | boolean | false | Trazas y tiempos en stderr |
| --no-color | boolean | false | Sin color (también NO_COLOR) |
| --ci | boolean | false | No interactivo, sin color, JSON en errores (también CI=true) |
| --non-interactive | boolean | false | Nunca pregunta |
| --version | boolean | false | Muestra versión |
| --help | boolean | false | Muestra ayuda |
| --verbose / -v | boolean | false | Logs detallados en stderr |

## Exit codes

| Código | Significado |
|---|---|
| 0 | Éxito |
| 1 | Resultado negativo esperado |
| 2 | Argumentos inválidos |
| 3 | Configuración inválida |
| 4 | Mapa o parseo irrecuperable |
| 5 | Violación de política |
| 6 | Requiere intervención humana |
| 7 | Timeout |
| 10 | Error interno |

## foker init

Inicializa Foker en un repositorio (o crea uno desde plantilla) y ejecuta sync

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --template | string | "" | Plantilla (nextjs-turbo) |
| --from-spec | string | "" | Lee nombre, descripción y plantilla del frontmatter de foker.md |
| --targets | string | "" | Anfitriones separados por comas (claude-code, opencode, antigravity, codex); por defecto los detectados o todos |
| --force | boolean | false | Sobrescribe archivos de la plantilla o config/reglas; conserva archivos ajenos |
| --answers | string | "" | Respuestas del asistente de requisitos (JSON o YAML); evita preguntas |
| --skip-spec | boolean | false | No ejecuta el asistente de requisitos (REQUIREMENTS.md) |

## foker spec

Asistente de requisitos: genera REQUIREMENTS.md y Design Tokens desde una entrevista o --answers

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --answers | string | "" | Respuestas del asistente de requisitos (JSON o YAML); evita preguntas |
| --force | boolean | false | Sobrescribe REQUIREMENTS.md y tokens existentes (con copia en .foker/backups/) |

## foker map

Construye/refresca el Project Map

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --full | boolean | false | Reconstruye completamente |
| --stats | boolean | false | Incluye estadísticas |
| --export | string | "" | Exporta JSON canónico a un archivo |
| --check | boolean | false | Sale con 1 si el mapa estaba desactualizado; no guarda |
| --dry-run | boolean | false | Previsualiza exportación sin escribir (requiere --export) |

## foker context

Construye un Context Pack

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --anchor | string[] | [] | Ruta o símbolo (repetible) |
| --spec | string[] | [] | Sección de REQUIREMENTS.md a inyectar (repetible o por comas): summary, routes, data, design… |
| --intent | string | "" | intent |
| --budget | string | "" | budget |
| --skill | string | "" | skill |
| --task | string | "" | task |
| --format | string | "" | format |
| --explain | boolean | false | Explica selección |

## foker mcp

Arranca MCP stdio

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --root | string | "" | Raíz |
| --expose-check | string[] | [] | Publica solo exec/log para estos checks (repetible) |
| --commands-hash | string | "" | Hash revisado; obligatorio con --expose-check |

## foker trust

Confía en el workspace

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --yes | boolean | false | Solo sin registro de autorización, con --ci y CI=true: confianza de automatización (L0) |
| --authorization | string | "" | Desafío trust.grant firmado (registro de autorización activo) |
| --signature | string | "" | Firma SSHSIG del desafío |

## foker validate

Ejecuta checks

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --profile | string | "" | Perfil (default) |
| --checks | string | "" | Lista de checks |
| --packages | string | "" | Lista de paquetes |
| --changed | boolean | false | Solo cambios |

## foker task begin

Tareas: begin

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task submit

Tareas: submit

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task status

Tareas: status

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task list

Tareas: list

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task approve

Tareas: approve

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task reject

Tareas: reject

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task unblock

Tareas: unblock

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task cancel

Tareas: cancel

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task verify

Tareas: verify

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker task commit

Tareas: commit

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --scope | string[] | [] | Ámbito (repetible) |
| --profile | string | "" | Perfil |
| --skill | string | "" | Skill |
| --reason | string | "" | Razón |
| --summary | string | "" | Resumen del intento |
| --isolation | string | "" | submit: in_place o snapshot (por defecto validation.isolation.mode o in_place) |
| --authorization | string | "" | approve/reject/unblock: desafío foker.authz/1 firmado (foker auth challenge) |
| --signature | string | "" | approve/reject/unblock: firma SSHSIG del desafío (.sig) |
| --commit | boolean | false | begin: la tarea termina con un commit verificado (VALIDATED/APPROVED → task commit) |
| --message | string | "" | commit: mensaje del commit (se añaden los trailers Foker-Task/Attempt/Evidence) |
| --ack-hooks | boolean | false | commit: reconoce que los hooks de commit presentes no se ejecutan (queda en la attestation) |

## foker commit verify

Verifica la attestation Foker de un commit (refs/notes/foker-attest)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --require | boolean | false | Un commit sin attestation es un fallo (CI, ramas con commits verificados) |

## foker recover

Recupera transacciones interrumpidas (journal de tareas, commits publicados, consumos de autorización) sin conceder permisos

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker skill list

Skills: list

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --strict | boolean | false | Validación estricta |

## foker skill show

Skills: show

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --strict | boolean | false | Validación estricta |

## foker skill validate

Skills: validate

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --strict | boolean | false | Validación estricta |

## foker skill new

Skills: new

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --strict | boolean | false | Validación estricta |

## foker skill install

Instala las skills que exige architecture en foker.md (copia, sin enlaces simbólicos)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --yes | boolean | false | No pregunta (modo no interactivo) |
| --from-spec | string | "" | Ruta del foker.md (por defecto foker.md) |

## foker check-security

Alias de validate --profile security (controles estáticos automatizables; no certifica ASVS)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker check-deps

Audita dependencias de terceros (FKR-DEP-001..012): lockfiles, rangos, integridad, scripts, licencias, typosquatting y CVEs opt-in

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --offline | boolean | false | Sin red: solo reglas deterministas (por defecto salvo política hybrid) |
| --online | boolean | false | Activa OSV y metadatos del registro (FKR-DEP-009..011) |
| --strict | boolean | false | Falla desde severidad medium y ante errores de red (fail-closed) |
| --diff-base | string | "" | Audita solo el delta frente a un ref de git |
| --sbom | string | "" | Exporta un SBOM CycloneDX 1.5 JSON a esta ruta |

## foker sync

Genera o actualiza la configuración de los agentes anfitriones

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --target | string | "" | Anfitriones separados por comas (claude-code, opencode, antigravity, codex) |
| --check | boolean | false | Sale con 1 si los archivos difieren de lo que generaría; no escribe |
| --force | boolean | false | Sobrescribe contenido gestionado editado a mano |

## foker policy check

Evalúa una acción contra la política (lo usan los hooks generados por sync)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --hook | string | "" | Formato del anfitrión que llama (claude-code); lee el JSON del hook por stdin |
| --event | string | "" | Evento del hook (stop) |
| --path | string | "" | Ruta a evaluar |
| --command | string | "" | Comando de shell a evaluar |

## foker doctor

Diagnóstico: Node, addon, git, configuración, trust, sync, reglas, otros MCP y sandbox

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --fix | boolean | false | Aplica solo correcciones seguras (crear .foker/, añadirlo a .gitignore) |

## foker exec

Ejecuta un check autorizado y resume su salida (log completo en .foker/logs)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --mode | string | "" | compact (defecto), adaptive, standard o full |
| --budget | string | "" | Presupuesto del resumen en tokens estimados |
| --tee | boolean | false | Muestra la salida cruda (redactada) en vivo por stderr |

## foker log

Recupera un log de foker exec (rango, subcadena o stream)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --lines | string | "" | Rango de líneas DESDE:HASTA (1-based) |
| --grep | string | "" | Subcadena literal a buscar |
| --stream | string | "" | stdout o stderr |
| --limit | string | "" | Máximo de líneas (defecto 200) |

## foker snapshot

Captura el árbol candidato y su manifiesto SHA-256 (FTIE-1)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --baseline | string | "" | Commit del baseline operativo (por defecto HEAD) |
| --store | boolean | false | Guarda el manifiesto en .foker/objects/ |
| --against | string | "" | Compara con un manifiesto guardado (sha256:…); sale con 1 si difiere |

## foker auth status

Modo de autorización, perfil, registro, anclas y desafíos pendientes

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker auth doctor

Diagnóstico de OpenSSH, registro, anclas, permisos y garantías reales

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker auth identities

Identidades registradas (sin secretos)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker auth challenge

Emite un desafío foker.authz/1 para una operación protegida

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --identity | string | "" | Identidad registrada que firmará (authorizer) |
| --task | string | "" | Tarea (operaciones task.*) |
| --scope | string[] | [] | task.scope_expand: nuevo alcance (repetible) |
| --reason | string | "" | Motivo que queda firmado en el desafío |
| --ttl | string | "" | Vigencia en segundos (30-3600, por defecto 900) |
| --out | string | "" | Ruta del desafío (por defecto .foker/authz/<digest>.challenge.json) |
| --profile | string | "" | registry.genesis y security.level: standard o high |
| --identities | string | "" | registry.genesis: JSON con las identidades iniciales |
| --identity-file | string | "" | registry.add y registry.update: JSON de la identidad |
| --revoke | string | "" | registry.revoke: id de la identidad a revocar |
| --signature | string | "" | Firma SSHSIG (por defecto <desafío>.sig) |
| --key | string | "" | auth sign: ruta de la clave (ssh-keygen la abre; Foker no la lee) |
| --use-agent | boolean | false | auth sign: permite usar ssh-agent (más débil: una clave cargada firma sin passphrase) |

## foker auth sign

Firma un desafío con ssh-keygen -Y sign en el terminal de la persona

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --identity | string | "" | Identidad registrada que firmará (authorizer) |
| --task | string | "" | Tarea (operaciones task.*) |
| --scope | string[] | [] | task.scope_expand: nuevo alcance (repetible) |
| --reason | string | "" | Motivo que queda firmado en el desafío |
| --ttl | string | "" | Vigencia en segundos (30-3600, por defecto 900) |
| --out | string | "" | Ruta del desafío (por defecto .foker/authz/<digest>.challenge.json) |
| --profile | string | "" | registry.genesis y security.level: standard o high |
| --identities | string | "" | registry.genesis: JSON con las identidades iniciales |
| --identity-file | string | "" | registry.add y registry.update: JSON de la identidad |
| --revoke | string | "" | registry.revoke: id de la identidad a revocar |
| --signature | string | "" | Firma SSHSIG (por defecto <desafío>.sig) |
| --key | string | "" | auth sign: ruta de la clave (ssh-keygen la abre; Foker no la lee) |
| --use-agent | boolean | false | auth sign: permite usar ssh-agent (más débil: una clave cargada firma sin passphrase) |

## foker auth verify

Verifica un desafío firmado contra el estado actual sin consumirlo

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --identity | string | "" | Identidad registrada que firmará (authorizer) |
| --task | string | "" | Tarea (operaciones task.*) |
| --scope | string[] | [] | task.scope_expand: nuevo alcance (repetible) |
| --reason | string | "" | Motivo que queda firmado en el desafío |
| --ttl | string | "" | Vigencia en segundos (30-3600, por defecto 900) |
| --out | string | "" | Ruta del desafío (por defecto .foker/authz/<digest>.challenge.json) |
| --profile | string | "" | registry.genesis y security.level: standard o high |
| --identities | string | "" | registry.genesis: JSON con las identidades iniciales |
| --identity-file | string | "" | registry.add y registry.update: JSON de la identidad |
| --revoke | string | "" | registry.revoke: id de la identidad a revocar |
| --signature | string | "" | Firma SSHSIG (por defecto <desafío>.sig) |
| --key | string | "" | auth sign: ruta de la clave (ssh-keygen la abre; Foker no la lee) |
| --use-agent | boolean | false | auth sign: permite usar ssh-agent (más débil: una clave cargada firma sin passphrase) |

## foker auth apply

Aplica un cambio de registro firmado (génesis, alta, actualización, revocación, perfil)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --identity | string | "" | Identidad registrada que firmará (authorizer) |
| --task | string | "" | Tarea (operaciones task.*) |
| --scope | string[] | [] | task.scope_expand: nuevo alcance (repetible) |
| --reason | string | "" | Motivo que queda firmado en el desafío |
| --ttl | string | "" | Vigencia en segundos (30-3600, por defecto 900) |
| --out | string | "" | Ruta del desafío (por defecto .foker/authz/<digest>.challenge.json) |
| --profile | string | "" | registry.genesis y security.level: standard o high |
| --identities | string | "" | registry.genesis: JSON con las identidades iniciales |
| --identity-file | string | "" | registry.add y registry.update: JSON de la identidad |
| --revoke | string | "" | registry.revoke: id de la identidad a revocar |
| --signature | string | "" | Firma SSHSIG (por defecto <desafío>.sig) |
| --key | string | "" | auth sign: ruta de la clave (ssh-keygen la abre; Foker no la lee) |
| --use-agent | boolean | false | auth sign: permite usar ssh-agent (más débil: una clave cargada firma sin passphrase) |

## foker auth invalidate

Invalida un desafío pendiente (no podrá consumirse aunque se firme)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --reason | string | "" | Motivo |

## foker agent detect

Identifica marcadores del cliente sin ejecutar programas del proyecto

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --client-bin | string | "" | Binario absoluto del usuario para consultar --version (opcional) |

## foker agent status

Muestra checks, trust y registro MCP del cliente (no prueba conectividad)

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker agent preview

Previsualiza un registro MCP de proyecto sin aplicar cambios

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --expose-check | string[] | [] | Check revisado que se publica por MCP (repetible) |

## foker agent install

Crea o actualiza solo el registro MCP gestionado; nunca concede permisos

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --expose-check | string[] | [] | Check revisado que se publica por MCP (repetible) |

## foker agent uninstall

Retira solo el registro MCP intacto generado por Foker

| Flag | Tipo | Default | Descripción |
|---|---|---|---|


## foker agent route

Clasifica un descriptor JSON de ejecución; nunca ejecuta ni interpreta shell

| Flag | Tipo | Default | Descripción |
|---|---|---|---|
| --request | string | "" | Descriptor de equivalencia y permisos efectivos |

## Datos de context

`foker context "<tarea>"` imprime Markdown por defecto. `--json` o `--format json` entrega el sobre CLI con `data` conforme a `context-pack.schema.json` (snake_case). Las anclas de archivo entran en L3; `--explain` incluye razones y descartados. Lee reglas, skill y cambios de git; abre el motor en solo lectura y no guarda el mapa. `--budget` admite 1000–200000 tokens. `--task` queda pendiente de FKR-045. Un presupuesto insuficiente para contexto obligatorio produce FKR-CTX-001 y exit 1. `--spec <id>` (repetible o por comas) añade a las reglas solo esas secciones de REQUIREMENTS.md, marcadas como datos de producto.

## Datos de map

`data` incluye `contentHash`, `files`, `symbols`, `added`, `changed`, `removed`, `rebuilt`, `unchanged`, `diagnostics` y, al guardar, `saved: {path, bytes}`. `--stats` añade `stats: {files, symbols, staleFiles, durationMs}`. `--dry-run --export` añade `plannedFiles` y no escribe. Las rutas de exportación se normalizan respecto a `--cwd`. `--check` compara el hash previo con el refrescado y no guarda.

## Datos de task y validate

`task begin` recibe una descripción y `--scope` repetible. status devuelve un TaskRecord (sin id, lista); list devuelve la lista. submit devuelve `{task_id, state, attempt, gates, evidence, next_action}`: REJECTED describe el intento aunque la FSM haya preparado RUNNING para reintentar. REJECTED/FAILED salen con 1; AWAITING_APPROVAL/BLOCKED con 6; COMPLETED con 0. verify reejecuta y compara la última evidencia sin modificar la tarea. approve/reject/unblock exigen TTY y confirmación, excepto con --ci explícito y CI=true; --yes solo no permite aprobación no interactiva. unblock admite --scope para fijar el nuevo alcance. validate usa el perfil default por defecto; --checks y --packages son listas separadas por comas. --changed calcula paquetes afectados; escribe logs en .foker/runs/adhoc/ sin tocar tareas. Ambos requieren trust para ejecutar checks.

Salida humana de `validate` y `check-security`: en éxito, una línea (`validate: pass (3/3 checks, 1.5s)`); en fallo, una línea por check que falla y, debajo, hasta 20 hallazgos `archivo:línea:col regla mensaje` (`tsc`, Biome y ESLint se reconocen también sin `parser` declarado). Sin hallazgos con ubicación se muestran las últimas 15 líneas útiles de la salida, sin ANSI, adornos, marcos de pila de dependencias ni repeticiones. `--json` conserva el resultado completo. `check-deps` sale con 0 (PASS/WARN), 1 (hallazgos bloqueantes) o 2 (uso inválido); reglas y waivers en [docs/security.md](security.md#seguridad-de-dependencias-de-terceros-fkr-dep).

## Servidor MCP

`foker mcp --root <ruta>` atiende stdio con protocolos 2026-07-28 y 2025-11-25. stdout se reserva al protocolo incluso con --json; logs JSON Lines en stderr. Herramientas, recursos, límites y configuración de anfitriones: [docs/mcp.md](mcp.md).

## Asistente de requisitos

`foker init` (salvo `--skip-spec`) y `foker spec` entrevistan en 4 bloques con defaults (Enter acepta) y escriben de forma atómica REQUIREMENTS.md, foker/requirements.answers.json, foker/design-tokens.json y tokens.css. Sin TTY nunca preguntan: usan `--answers <json|yaml>` o lo omiten con un aviso (exit 0). Un archivo existente distinto exige confirmación o `--force` (copia en .foker/backups/). Ctrl+C no escribe nada. Formato y secciones: [docs/requirements.md](requirements.md).
