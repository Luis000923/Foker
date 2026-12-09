---
name: git-workflow
description: "Prepara commits, ramas y pull requests siguiendo las convenciones del repositorio."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "lifecycle"
---

# git-workflow

## Objetivo
Historial limpio y revisable.

## Entradas
Diff, historial reciente, convención detectada.

## Salidas
Mensaje de commit, nombre de rama o descripción de PR.

## Procedimiento
1. Lee la convención del historial (por ejemplo Conventional Commits).
2. Agrupa solo cambios relacionados.
3. Redacta en imperativo y explica el porqué.
4. Las operaciones destructivas o de publicación las confirma la persona.

## Validación
El mensaje describe solo el diff incluido.

## Errores comunes
- Mezclar cambios no relacionados.
- Ejecutar git push, reset o cherry-pick sin confirmación.
