| Id | Defecto | Reproducido | Detalle |
|---|---|---|---|
| R1 | approve completa contenido distinto del validado (md, AGENTS.md, Cargo.toml, nuevo, eliminado, permisos) | no | submit=AWAITING_APPROVAL approve=content_changed → RUNNING árbol validado=79108a4 aprobado=ae20bc2 |
| R2 | la evidencia no contiene hashes de contenido por archivo ni árbol candidato | no | v2 sellada: árbol 79108a4 = validado 79108a4: true; 8 SHA-256 en el manifiesto |
| R3 | un proceso sin TTY aprueba con `--ci` y `CI=true` (actor cli:<usuario>) | no | stdin sin TTY → state=error |
| R3b | (control) sin --ci el CLI rechaza la acción humana sin TTY | no | exit=6 (6 = requiere TTY) |
| R3c | la confirmación TTY se satisface desde un proceso con un pseudo-terminal (script -qec) | sí | script(1) exit=0 → COMPLETED |
| R4 | la API TaskStore.approve acepta cualquier actor con prefijo cli: desde cualquier proceso | sí | actor=cli:alguien-que-no-existe → COMPLETED |
| R5 | el commit no se vincula a la evidencia: se commitea contenido no validado sin detección | no | submit=COMPLETED validado=00d72f9 commit=b2a6a8d verify --require=failed |
| R5/C | foker task commit integra contenido distinto del validado | no | submit=VALIDATED commit tras cambio=content_changed; resubmit=VALIDATED commit=cd29666 árbol=validado:true verify=verified |
| R1/B | cambios previos a begin (45 + AGENTS.md) quedan fuera de scope/policy por abrir la tarea tarde | no | submit=REJECTED cambios evaluados=47 |
| R6 | task verify no detecta contenido nuevo en una ruta ya cambiada que el mapa no indexa | no | sin cambio → true; AGENTS.md → false; Cargo.toml → false; a.ts → false |
| R9 | P2-07: la salida variable de un check invalida verify aunque el contenido sea idéntico | no | contenido sin cambios, check que imprime un reloj → matches=true |
| R8 | un archivo protegido sucio antes de begin no pasa por policy y entra en el commit de la tarea | no | submit=AWAITING_APPROVAL commit incluye AGENTS.md=true |
| R7 | TrustStore.approve (trust de comandos) es invocable por API desde cualquier proceso del usuario | sí | cada fixture registra su trust así en un XDG_CONFIG_HOME temporal; sin TTY ni confirmación |
| R3/E | (enforced) `--ci` + `CI=true` sin TTY | no | exit=6 → AWAITING_APPROVAL |
| R3c/E | (enforced) pseudo-terminal con script(1) responde «s» | no | → AWAITING_APPROVAL |
| R4/E | (enforced) TaskStore.approve por API con actor inventado | no | signature_required → AWAITING_APPROVAL |
| R7/E | (enforced) TrustStore.approve por API concede trust de comandos | no | isTrustedAuthorized=false |
| R5/E | (enforced, commit obligatorio) commit de contenido no protegido sin autorización humana | sí | submit=VALIDATED commit=aceptado → COMPLETED; verify=verified (por diseño: desviación A) |
| R5/EA | (enforced) tras una aprobación L2, cualquier proceso ejecuta la incorporación (commit) sin firma propia | sí | submit=AWAITING_APPROVAL approve(L2)=aceptado→APPROVED commit por cli:agente=aceptado |
| V4 | en un clon sin .foker (CI) el verificador da «verified» con evidencia y autorización no disponibles | no | commit legítimo en clon: indeterminate [evidence=unavailable,authorization=not_required] |
| V1 | attestation declarativa forjada por un proceso del usuario (sin clave) pasa verify-commit --require | no | commit fuera de Foker: indeterminate [evidence=unavailable,authorization=not_required] |
| V2 | (control) attestation legítima copiada a otro commit | no | failed [commit=fail,tree=fail,parent=fail,trailers=fail,authorization=not_required] |
| V3 | firma nueva de una clave revocada se acepta fechando `authorization.at` (no firmado) antes de la revocación | no | indeterminate [evidence=unavailable,authorization=not_required] authorization=not_required «Firma matemáticamente válida; identidad no confiable hoy (identity_revoked, revocada 2026-12-12T05:08:12Z): validez histórica no demostrable (no exigida)» |
| A1 | revocación persistida durante approve no impide aplicar la transición (verificación = instante) | sí | revocación escrita durante approve=true; approve=aceptado → APPROVED (límite declarado ftie-5 §7) |
| A1/B | (FTIE-7.1) revocación por protocolo confirmada durante la espera del lock de tarea no impide la transición | sí | revocación bloqueada por registry.lock=false; approve=aceptado → APPROVED; revoke=aceptado; orden de confirmación=revoke→approve |
| A1/B-c | (control) approve con una identidad revocada antes del consumo se acepta | no | approve=identity_revoked → AWAITING_APPROVAL |
| S1 | (in_place) un cambio transitorio restaurado durante la validación hace pasar un candidato que falla | sí | in_place+ataque=COMPLETED; control sin ataque=REJECTED (declarado, ftie.md §7) |
| S1/S | (snapshot) el mismo cambio transitorio afecta a la validación aislada | no | snapshot+ataque=REJECTED |
