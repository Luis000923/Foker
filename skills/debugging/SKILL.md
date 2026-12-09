---
name: debugging
description: "Diagnostica fallos de checks o pruebas desde la evidencia hasta la causa raíz."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "testing"
---

# debugging

## Objetivo
Encontrar la causa, no el síntoma.

## Entradas
Evidencia de Foker y salida de checks.

## Salidas
Corrección mínima y test.

## Procedimiento
1. Lee los hallazgos `archivo:línea` de la evidencia.
2. Reproduce el fallo de forma aislada.
3. Formula una hipótesis y compruébala.
4. Corrige la causa y añade un test.

## Validación
El check que fallaba pasa.

## Errores comunes
- Silenciar el error o desactivar el test.
