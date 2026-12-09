---
name: code-review
description: "Revisa un diff contra requisitos, reglas del proyecto y riesgos; produce comentarios accionables sin aprobar cambios."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "management"
---

# code-review

## Objetivo
Detectar defectos antes de los gates.

## Entradas
`task_id` y diff.

## Salidas
Comentarios por archivo y línea.

## Procedimiento
1. Lee la tarea con `foker_task_get` y su alcance.
2. Revisa corrección, manejo de errores, seguridad y pruebas.
3. Cita archivo:línea y propone la corrección.
4. No apruebes: los gates de Foker deciden.

## Validación
Cada comentario es verificable.

## Errores comunes
- Opiniones de estilo sin impacto.
- Aprobar tus propios cambios.
