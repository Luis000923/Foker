---
name: regression-testing
description: "Fija con pruebas los defectos corregidos y los comportamientos de riesgo."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "testing"
---

# regression-testing

## Objetivo
Que un defecto no vuelva.

## Entradas
Hallazgo o fallo corregido.

## Salidas
Test de regresión.

## Procedimiento
1. Reproduce el defecto con un test que falle antes de la corrección.
2. Comprueba que pasa con la corrección.
3. Nómbralo con el id del hallazgo (Fxx).

## Validación
El test falla sin la corrección y pasa con ella.

## Errores comunes
- Tests que no fallan antes del arreglo.
