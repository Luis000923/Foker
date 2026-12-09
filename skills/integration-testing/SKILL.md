---
name: integration-testing
description: "Escribe pruebas de integración entre módulos reales (API, datos, auth) con fixtures deterministas."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "testing"
---

# integration-testing

## Objetivo
Detectar fallos entre módulos.

## Entradas
Criterios AC-* y contrato de API.

## Salidas
Tests de integración.

## Procedimiento
1. Elige flujos que cruzan módulos.
2. Usa datos de prueba deterministas y aislados.
3. Comprueba éxito, error y acceso denegado.

## Validación
Tests en verde y deterministas.

## Errores comunes
- Depender de red externa.
