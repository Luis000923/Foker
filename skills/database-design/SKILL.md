---
name: database-design
description: "Diseña esquemas, relaciones, migraciones reversibles e índices con integridad."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "development"
---

# database-design

## Objetivo
Datos íntegros y consultas eficientes.

## Entradas
Modelo de datos preliminar.

## Salidas
Tipos, esquemas y migraciones con tests.

## Procedimiento
1. Define claves, relaciones y restricciones NOT NULL/UNIQUE.
2. Escribe migraciones reversibles.
3. Añade índices solo para consultas conocidas.
4. Prueba la validación de cada entidad.

## Validación
Tests del modelo en verde.

## Errores comunes
- Borrados irreversibles sin aprobación.
- Índices especulativos.
