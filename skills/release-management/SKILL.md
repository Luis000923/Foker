---
name: release-management
description: "Prepara la entrega del MVP: instrucciones de ejecución, notas de versión y comprobaciones finales."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "management"
---

# release-management

## Objetivo
MVP ejecutable por otra persona.

## Entradas
Estado de Autofoker y auditoría final.

## Salidas
`docs/RUNBOOK.md` y `CHANGELOG.md`.

## Procedimiento
1. Documenta instalar, configurar variables (sin valores), ejecutar y probar.
2. Resume cambios por funcionalidad.
3. Ejecuta `foker autofoker --audit` y anota el resultado.
4. No publiques en producción: requiere a la persona.

## Validación
Una persona nueva arranca el MVP siguiendo el RUNBOOK.

## Errores comunes
- Incluir secretos o URLs internas.
- Publicar sin autorización.
