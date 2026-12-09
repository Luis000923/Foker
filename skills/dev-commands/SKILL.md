---
name: dev-commands
description: "Usa foker dev para ejecutar comandos especializados (analyze, debug, security, review…) con el agente, modelo y contexto mínimos."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "workflow"
---

# dev-commands

## Objetivo
Ejecutar un comando de desarrollo con el brief de Foker.

## Entradas
Nombre del comando, objetivo, rutas y modo (analyze, assist, execute).

## Salidas
Informe con el formato del comando y run_id cerrado.

## Procedimiento
1. Lista comandos con `npx foker dev commands` y ayuda con `npx foker dev help <comando>`.
2. Ejecuta `npx foker dev <comando> [objetivo] [rutas] --json`.
3. Sigue el brief: agente, skills, hechos, pasos, formato y criterios de finalización.
4. Si el estado es needs_authorization o blocked, para y avisa a la persona.
5. Cierra con `npx foker dev finish <run_id> --result success|failed|partial`.

## Validación
El informe cumple los criterios done del brief.

## Errores comunes
- Ampliar el modo o el alcance sin pedirlo.
- Marcar como hecho un execute sin COMPLETED.
