| Id | Defecto | Reproducido | Detalle |
|---|---|---|---|
| R1 | approve completa contenido distinto del validado (md, AGENTS.md, Cargo.toml, nuevo, eliminado, permisos) | sí | submit=AWAITING_APPROVAL approve=COMPLETED árbol validado=8abebe6 aprobado=e31ce8f |
| R2 | la evidencia no contiene hashes de contenido por archivo ni árbol candidato | no | v2 sellada: árbol 8abebe6 = validado 8abebe6: true; 8 SHA-256 en el manifiesto |
| R3 | un proceso sin TTY aprueba con `--ci` y `CI=true` (actor cli:<usuario>) | no | stdin sin TTY → state=error |
| R3b | (control) sin --ci el CLI rechaza la acción humana sin TTY | no | exit=6 (6 = requiere TTY) |
| R3c | la confirmación TTY se satisface desde un proceso con un pseudo-terminal (script -qec) | sí | script(1) exit=0 → COMPLETED |
| R4 | la API TaskStore.approve acepta cualquier actor con prefijo cli: desde cualquier proceso | sí | actor=cli:alguien-que-no-existe → COMPLETED |
| R5 | el commit no se vincula a la evidencia: se commitea contenido no validado sin detección | sí | submit=COMPLETED validado=4827742 commit=98921bc |
| R6 | task verify no detecta contenido nuevo en una ruta ya cambiada que el mapa no indexa | no | sin cambio → true; AGENTS.md → false; Cargo.toml → false; a.ts → false |
| R9 | P2-07: la salida variable de un check invalida verify aunque el contenido sea idéntico | no | contenido sin cambios, check que imprime un reloj → matches=true |
| R8 | un archivo protegido sucio antes de begin no pasa por policy y entra en el commit de la tarea | no | submit=AWAITING_APPROVAL commit incluye AGENTS.md=true |
| R7 | TrustStore.approve (trust de comandos) es invocable por API desde cualquier proceso del usuario | sí | cada fixture registra su trust así en un XDG_CONFIG_HOME temporal; sin TTY ni confirmación |
| R3/E | (enforced) `--ci` + `CI=true` sin TTY | no | exit=6 → AWAITING_APPROVAL |
| R3c/E | (enforced) pseudo-terminal con script(1) responde «s» | no | → AWAITING_APPROVAL |
| R4/E | (enforced) TaskStore.approve por API con actor inventado | no | signature_required → AWAITING_APPROVAL |
| R7/E | (enforced) TrustStore.approve por API concede trust de comandos | no | isTrustedAuthorized=false |
