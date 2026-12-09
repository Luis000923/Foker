---
name: code-refactoring
description: "Refactoriza sin cambiar comportamiento, apoyándose en tests existentes."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "development"
---

# code-refactoring

## Objetivo
Código más simple con el mismo comportamiento.

## Entradas
Código y tests.

## Salidas
Cambios estructurales.

## Procedimiento
1. Asegura tests que cubran el comportamiento antes de tocar.
2. Haz pasos pequeños; ejecuta `foker_check` tras cada uno.
3. No mezcles refactor con funcionalidad nueva.

## Validación
Los mismos tests pasan antes y después.

## Errores comunes
- Cambiar API pública sin necesidad.
