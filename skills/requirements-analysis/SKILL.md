---
name: requirements-analysis
description: "Convierte necesidades en requisitos claros, historias de usuario y criterios de aceptación verificables, detectando ambigüedades."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "management"
---

# requirements-analysis

## Objetivo
Requisitos sin ambigüedad y verificables.

## Entradas
Secciones identity, problem, audience, functional y mvp de PROJECT.md.

## Salidas
PROJECT.md actualizado e historias en `foker/project/stories/`.

## Procedimiento
1. Lista cada requisito como «actor + acción + resultado».
2. Marca ambigüedades: términos vagos, cantidades sin número, roles sin permisos.
3. Resuelve con defaults razonables y anótalos como supuestos.
4. Escribe una historia por funcionalidad del MVP con 2–4 criterios binarios.
5. Mueve lo no esencial a «Funcionalidades futuras».

## Validación
Cada criterio se puede comprobar con un test o un comando.

## Errores comunes
- Criterios subjetivos («rápido», «bonito»).
- Duplicar información entre secciones.
