# ADR-044 · FTIE: integridad transaccional y autorización humana verificable

- **Estado**: Propuesta (FTIE-0, 2026-12-09). Pendiente de autorización humana antes de implementar.
- **Relacionada**: ADR-043 (FSDE). Defectos FSDE-P0-02 y P2-07. Diseño completo en
  [docs/fsde/ftie.md](../fsde/ftie.md).

## Contexto

El ciclo de tareas `begin → submit → approve` registra rutas, `map_hash` y gates. No registra qué
contenido se validó ni quién autorizó la operación. FTIE-0 reprodujo en repositorios temporales
(`scripts/ftie-repro.ts`) estos defectos:

- `approve` completa contenido distinto del validado (R1).
- La evidencia no identifica el contenido (R2).
- Cualquier proceso del usuario aprueba: con `--ci` y `CI=true` (R3), con un pseudo-terminal (R3c),
  por la API (R4) o registrando trust (R7).
- El commit no se vincula a la evidencia (R5).
- `verify` no ve cambios en archivos fuera del mapa (R6) y lo invalida la telemetría (R9, P2-07).
- Los archivos protegidos sucios antes de `begin` escapan a policy (R8).

## Decisión

1. **Identidad del candidato**: árbol Git de un índice temporal (sin tocar el índice de la persona)
   más un manifiesto completo versionado (`foker.manifest/1`), con SHA-256 por entrada y JSON canónico.
   SHA-256 para identidades de seguridad, BLAKE3 solo para el mapa.
2. **Transacción de validación** con captura antes y después y dos modos declarados en la evidencia:
   `in_place`, que no cierra el TOCTOU frente a procesos maliciosos, y `snapshot` (worktree efímero
   del árbol).
3. **Evidencia v2 sellada** por intento y revisión, separada en una parte estable con digest y una
   parte de telemetría. `verify` compara solo la parte estable y nunca sobrescribe. Eventos
   encadenados por hash.
4. **Autorización por niveles L0 a L3.** L2 usa firmas SSHSIG (`ssh-keygen -Y`, namespace
   `foker-approval@v1`) sobre un desafío que vincula:
   - operación, tarea, intento y revisión;
   - repositorio y worktree;
   - árbol, manifiesto, evidencia, policy y configuración;
   - principal, nonce de un solo uso y expiración.

   L2b exige claves FIDO2 (`sk-ssh-ed25519`) con presencia verificada en la firma.
5. **Gates de aprobación y de commit.**
   - Recapturan el contenido y validan el desafío antes de cada transición.
   - El commit se crea con `commit-tree` del árbol aprobado y `update-ref` con compare-and-swap.
   - El commit lleva trailers y una atestación en `refs/notes/foker`.
   - `foker verify-commit` permite la verificación externa en CI.
6. **Protocolo de tareas 2**, opcional por configuración protegida, con estados `VALIDATED` y
   `APPROVED`. En él, `COMPLETED` significa commit verificado. Las tareas y evidencias legacy no
   cambian ni ganan garantías retroactivas.
7. Sin dependencias nuevas: `node:crypto`, más `git` y `ssh-keygen` del sistema.

## Consecuencias

- Frente a errores y agentes cooperativos (A1, A2) la garantía es completa en local.
- Frente a un proceso malicioso del mismo usuario (A3 a A5), la verificación local es manipulable. La
  garantía depende de una credencial con presencia física (L2b) y de un verificador externo (CI con
  firmantes en rama protegida) o L3. Así se declara en la matriz de garantías, sin afirmar más.
- Coste medido en FTIE-0: 5 ms el árbol y 38 ms el manifiesto completo de este repositorio. El coste
  del modo `snapshot` queda por medir (FTIE-6).
- `--ci` deja de autorizar `approve`, `unblock` y `trust` en el protocolo 2.
- Los consumidores del enum de estados deben aceptar `VALIDATED` y `APPROVED`.

## Alternativas descartadas

- Mantener el Project Map como identidad: no cubre todos los tipos de archivo (R6).
- Solo hooks Git locales: el mismo usuario los desactiva.
- in-toto, DSSE o SLSA completos: más superficie de la necesaria. Se mantiene compatibilidad de forma
  (`subject.digest.sha256`) para exportar después.
- Ed25519 de `node:crypto` con clave en disco: no aporta presencia humana.
- GPG: mayor complejidad operativa sin ventaja sobre SSHSIG.
- WebAuthn directo: requiere un origen y una UI. Queda como opción de L3.
