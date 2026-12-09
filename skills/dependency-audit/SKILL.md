---
name: dependency-audit
description: "Audita dependencias: vulnerabilidades, licencias, typosquatting y actualizaciones con changelog."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "security"
---

# dependency-audit

## Objetivo
Dependencias seguras y justificadas.

## Entradas
Manifiestos y lockfile.

## Salidas
Informe y propuestas de cambio.

## Procedimiento
1. Ejecuta `foker check-deps` y `foker autofoker --audit`.
2. Para cada actualización revisa changelog, cambios incompatibles y CVEs.
3. Propón una actualización por tarea; nunca en bloque.
4. Las dependencias nuevas requieren aprobación humana.

## Validación
`foker check-deps` sin hallazgos bloqueantes.

## Errores comunes
- Actualizar todo a la última versión sin pruebas.
