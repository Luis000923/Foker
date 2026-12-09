---
name: api-design
description: "Diseña contratos de API consistentes: recursos, verbos, validación, errores y autorización."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "development"
---

# api-design

## Objetivo
API predecible y segura.

## Entradas
Entidades y rutas.

## Salidas
Contrato de endpoints.

## Procedimiento
1. Nombra recursos en plural y usa verbos HTTP correctos.
2. Define esquema de entrada y salida por endpoint.
3. Define errores con código y mensaje estable, sin filtrar internos.
4. Indica la regla de autorización de cada endpoint.

## Validación
Cada endpoint tiene validación y autorización declaradas.

## Errores comunes
- Devolver trazas de error al cliente.
