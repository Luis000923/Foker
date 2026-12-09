---
name: project-planning
description: "Ordena el trabajo en fases, oleadas paralelas y ruta crítica a partir del backlog."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "management"
---

# project-planning

## Objetivo
Plan ejecutable con dependencias correctas.

## Entradas
BACKLOG.md y PLAN.md.

## Salidas
Orden de ejecución y riesgos.

## Procedimiento
1. Revisa que cada tarea tenga dependencias reales y no implícitas.
2. Agrupa en oleadas: tareas sin dependencias entre sí.
3. Identifica la ruta crítica y sus riesgos.
4. Replanifica con `foker autofoker --plan --force` si cambian los requisitos.

## Validación
topoOrder sin ciclos; la ruta crítica coincide con PLAN.md.

## Errores comunes
- Dependencias circulares.
- Paralelizar tareas con alcances solapados.
