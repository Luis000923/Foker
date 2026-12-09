---
name: e2e-testing
description: "Escribe pruebas E2E de los flujos críticos del usuario con selectores accesibles."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "testing"
---

# e2e-testing

## Objetivo
Verificar flujos completos.

## Entradas
Rutas y criterios de aceptación.

## Salidas
Specs E2E.

## Procedimiento
1. Cubre los flujos del MVP de principio a fin.
2. Selecciona por rol y nombre accesible.
3. Evita esperas fijas; espera estados.

## Validación
Specs en verde.

## Errores comunes
- Selectores frágiles por clase CSS.
