# ADR-048 · FTIE: integridad transaccional y autorización humana verificable

- **Estado**: Aceptada (2026-12-09). La persona autorizó la arquitectura y el modelo de amenazas, con
  las decisiones 1 a 9 de «Decisiones autorizadas». Se implementa por etapas: FTIE-1 hecha
  ([ftie-1.md](../fsde/ftie-1.md)); FTIE-2 hecha ([ftie-2.md](../fsde/ftie-2.md)); FTIE-3 a FTIE-7
  pendientes.
- **Relacionada**: ADR-047 (FSDE). Defectos FSDE-P0-02 y P2-07. Diseño completo en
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

## Decisiones autorizadas (2026-12-09)

1. Se acepta el modelo de amenazas documentado, con sus limitaciones y fronteras de confianza.
2. SSHSIG es el mecanismo criptográfico inicial de autorización. Una firma SSHSIG **no demuestra
   intervención humana** si la clave privada es accesible al agente: clave sin passphrase, o cargada
   en `ssh-agent` sin confirmación.
3. FIDO2 es opcional en proyectos individuales y configurable como requisito en perfiles de alta
   seguridad. Una firma FIDO2 demuestra presencia (y PIN con UV) en el momento de firmar; **no
   garantiza que la persona comprendiera** el contenido autorizado.
4. Se incorporan los estados `VALIDATED` y `APPROVED`, con compatibilidad y migración explícitas
   (protocolo de tareas 2; las tareas legacy no cambian).
5. La validación sobre snapshot aislado es el modo por defecto para las operaciones protegidas.
   `in_place` queda como modo declarado, con garantías menores.
6. `--ci` y `CI=true` no sustituyen una autorización humana.
7. La automatización en CI usa una identidad y una política propias, distinguibles en la evidencia de
   una autorización humana.
8. Las notas Git (`refs/notes/foker`) transportan atestaciones. No se consideran inmutables ni
   suficientes por sí mismas: la validez la decide la verificación de firma, árbol y cadena.
9. La verificación independiente en CI y las políticas de ramas protegidas llegan en etapas
   posteriores.

### Ajuste de FTIE-1 a la decisión 1 del diseño (identidad del candidato)

- El árbol no se obtiene con `git add -A` sobre una copia del índice, sino con un índice temporal
  **nuevo**, rellenado con `update-index --index-info` a partir de los bytes crudos hasheados por
  Foker.
- Motivo: `git add` ejecutaría filtros clean configurables y reutilizaría la caché de estado del
  índice (timestamps).
- Las diferencias con lo que guardaría `git add` (EOL, `filter`, `working-tree-encoding`) se detectan
  y se registran como avisos del manifiesto. Detalle en [ftie-1.md](../fsde/ftie-1.md).

### Ajustes de FTIE-2 (Validation Transaction y Sealed Evidence)

- **Mecanismo del snapshot.** No se usa `git worktree add` dentro de `.foker/`.
  - El árbol se materializa con `cat-file --batch` en un temporal fuera del repositorio, con un
    repositorio propio que toma los objetos por `alternates`.
  - Motivos: el checkout ejecutaría filtros y atributos; el worktree quedaría registrado en el
    repositorio de la persona; y dentro del proyecto la resolución de módulos podría subir al working
    tree.
  - Es aislamiento de contenido, no de procesos.
- **Decisión 5 (snapshot por defecto en operaciones protegidas).** FTIE-2 implementa el modo y lo
  declara en la evidencia. Sin `validation.isolation`, el modo por defecto sigue siendo `in_place`.
  - Las operaciones protegidas, aprobación y commit, llegan con FTIE-4.
  - Activar el snapshot en este repositorio requiere editar `foker.config.yaml` (configuración
    protegida, persona y `foker trust`). La propuesta está en ftie-2.md §13.
  - Medido: 2,3× el submit en sitio con un perfil corto. Según ftie.md §5.3 eso lo deja opcional
    mientras no se decida otra cosa.
  - **FTIE-3 (requisito de seguridad pendiente).** El valor por defecto sigue siendo `in_place`, en
    contra de esta decisión.
    - En los perfiles `standard` y `high` del registro, aprobar exige evidencia `snapshot`
      (`isolation_required`).
    - No hay degradación silenciosa, y sin aislamiento disponible la aprobación se rechaza.
    - `in_place` sigue permitido en las operaciones declaradas con menos garantías.
    - Activarlo en este repositorio sigue siendo un cambio humano de `foker.config.yaml`. El diff y el
      procedimiento están en ftie-3.md §16.
- **`VALIDATED`** se aplaza al protocolo de tareas 2 (FTIE-4/5): sin gates de aprobación y commit no
  tiene consumidor.
  - FTIE-4 lo introduce junto con `APPROVED`, solo para tareas con `commit_required` (`task begin
    --commit`). Las demás conservan el protocolo anterior. Detalle en ftie-4.md §5.
- **FTIE-4 · decisiones de integración.**
  - **Cambios previos a `begin`:** se validan contra el commit de `begin`, en lugar de excluirse.
  - **Aprobación y commit:** recapturan el árbol. Si difiere, invalidan y la tarea vuelve a `RUNNING`.
  - **Commit:**
    - se hace con `commit-tree` y `update-ref` como compare-and-swap;
    - rechaza staging parcial, operaciones Git en curso, HEAD desacoplado y hooks no reconocidos;
    - la attestation va en `refs/notes/foker-attest`.
  - **Verificador:** `foker commit verify`, independiente de TaskStore.
  - **Desviaciones respecto a ftie.md §5.7–5.8:** en ftie-4.md §16.
  - FTIE-2 añade solo `VALIDATING → RUNNING` (evidencia invalidada o validación interrumpida).
- **Policy efectiva:** la del candidato unida a la del commit de `begin`. El candidato no puede relajar
  la obligación de aprobar ni de proteger una ruta.
- **FTIE-5 · decisiones de integración.** Detalle en [ftie-5.md](../fsde/ftie-5.md).
  - **Coordinador:** un journal de intención por tarea (`ID.txn.json`). El `append` del evento al ledger
    es el punto de commit. Se descartan el WAL global y una base de datos nueva.
  - **Locks:**
    - el propietario incluye `boot_id` y `start_time`;
    - un lock solo se recupera con prueba positiva en el mismo host;
    - nunca se rompe por antigüedad, por otro host ni con un propietario desconocido.
  - **Recuperación:** `foker recover` nunca crea, mueve ni borra commits, ni concede permisos.
    - Completa como `committed_recovered` un commit atestado ya publicado.
    - Un commit de la tarea sin attestation falla cerrado.
    - Los marcadores `consuming` se cierran según el ledger y nunca se borran.
  - **Desviación de ftie.md §5.10:** no hay lock por worktree, y romper un lock no se registra como
    evento del ledger. El lock de una tarea no forma parte de su ledger.
