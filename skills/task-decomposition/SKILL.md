---
name: task-decomposition
description: "Divide una funcionalidad en tareas pequeñas con alcance, agente, pruebas y dependencias."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "management"
---

# task-decomposition

## Objetivo
Tareas que caben en una tarea Foker con alcance acotado.

## Entradas
Requisito o funcionalidad.

## Salidas
Elementos de backlog.

## Procedimiento
1. Separa datos, API, interfaz y pruebas.
2. Da a cada tarea un alcance de pocos globs sin solapes innecesarios.
3. Asigna el agente por responsabilidad, no por comodidad.
4. Define pruebas binarias por tarea.

## Validación
Cada tarea tiene alcance, agente, dependencias y prueba.

## Errores comunes
- Tareas «hacer todo el módulo».
- Alcances `**/*`.
