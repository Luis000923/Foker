# ADR-050 · FTIE-7: linealización L2, autorización híbrida del commit y raíz de confianza externa

- **Estado**: Aceptada (2026-12-11). La persona propietaria decidió A1, la desviación A, A5, las
  atestaciones y el aplazamiento de las pruebas privilegiadas tras aceptar el cierre de FTIE-6. Implementación
  por etapas: FTIE-7.1 (A1) en [ftie-7.md](../fsde/ftie-7.md); FTIE-7.2 y siguientes, pendientes de
  autorización propia.
- **Relacionada**: ADR-048 (decisiones 8 y 9). Riesgos A1, A5 y desviación A de
  [ftie-6.md](../fsde/ftie-6.md) §5 y §8. FSDE-P0-02 sigue abierto.

## Contexto

FTIE-6 (`a61fdfa`, integrado en `main` con el merge `fd1f7d7`) dejó tres riesgos altos:

- **A1.** Una revocación confirmada mientras un approve L2 espera el lock de la tarea no impide la
  transición: el registro se leía antes del lock.
- **Desviación A.** En `enforced`, `task.commit` no exige una autorización firmada propia.
- **A5.** El verificador, el registro y la policy que juzgan un commit están al alcance de quien controla el
  workspace del candidato.

## Decisión

1. **A1: opción B.** Toda lectura del registro que decide un consumo L2, la verificación, el consumo del
   nonce y el evento del ledger ocurren bajo `registry.lock`, y toda escritura del registro también.
   - Orden global obligatorio cuando se necesitan ambos locks: `registry.lock` → lock de tarea.
   - Se rechaza la adquisición inversa y la reentrada. Esperas acotadas (`waitMs`); sin operaciones de red
     dentro de los locks; sin cambios de formato ni de protocolo criptográfico.
2. **Desviación A: modelo híbrido** (dirección arquitectónica; se implementa en FTIE-7.2, sin modificar
   todavía la policy protegida):
   - una aprobación L2 se reutiliza para el commit solo si autoriza explícitamente esa ejecución;
   - el desafío vincula la referencia de destino (rama y padre esperado);
   - una firma específica de `task.commit` se exige para operaciones protegidas sin autorización suficiente;
   - cualquier cambio relevante del candidato invalida la autorización;
   - el vínculo con `repo_id` impide reutilizarla entre repositorios.
3. **A5: raíz de confianza independiente del candidato.** El diseño (FTIE-7.4) debe incluir:
   - un verificador fijado por digest, no compilado desde el candidato;
   - un registro externo protegido (digest fijado fuera del workspace);
   - una policy confiable, tomada de la rama protegida y no del candidato;
   - transporte de notas (`refs/notes/foker-attest`, `fetch` explícito) y de evidencias, con validación
     por digest frente a la attestation;
   - separación entre el material confiable y la ejecución del candidato.
   No se configuran todavía secretos, variables protegidas ni workflows de producción.
4. **Atestaciones.** Los cierres de FTIE-0 a FTIE-6 se aceptan bajo sus condiciones originales (`legacy`,
   igualdad exacta del árbol validado, sin attestation). No se fabrican ni regularizan atestaciones. Los
   nuevos cierres de FTIE-7 usan `task begin --commit` y `task commit` cuando sea compatible con el baseline y
   las reglas vigentes.
5. **Pruebas privilegiadas** (corte de energía, `dm-flakey`, módulos de kernel, VMs privilegiadas):
   aplazadas.

## Consecuencias

- Las aprobaciones L2 y las concesiones de trust firmadas se serializan con las revocaciones y entre sí en
  todo el repositorio (`registry.lock` vive en el directorio común de Git). El coste medido está en
  [ftie-7.md](../fsde/ftie-7.md) §6.
- `legacy` y L1 no toman `registry.lock`: sin cambio de comportamiento ni de rendimiento.
- Una escritura de `registry.json` fuera del protocolo (sin el lock) sigue sin poder impedirse: los locks
  son cooperativos. Es el ámbito de A5.
- FSDE-P0-02 sigue abierto: exige `enforced` en el repositorio real con identidad humana firmada, R3c/R4/R7
  bloqueados, un cierre `task.commit` verificado con `--require --signed` en CI y A1 resuelto.

## Alternativas descartadas

- **A1, opción A** (releer el registro bajo el lock de la tarea): reduce la ventana, pero no la elimina,
  porque la revocación no comparte lock con el consumo.
- **Locks compartidos** (lectores/escritor sobre `registry.lock`): permiten approves en paralelo, pero el
  Lock Manager solo tiene exclusión mutua; añadirlos cambia más protocolo del necesario.
- **PKI externa o sellado temporal** para A5: no por defecto (dependencias pesadas); se reevalúa con la
  validez histórica de firmas de claves rotadas.
