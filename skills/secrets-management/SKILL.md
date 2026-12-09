---
name: secrets-management
description: "Gestiona secretos: variables de entorno validadas, `.env.example` sin valores y rotación tras una fuga."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "security"
---

# secrets-management

## Objetivo
Ningún secreto en el repositorio.

## Entradas
Hallazgo de secretos o integración.

## Salidas
Código que lee secretos del entorno.

## Procedimiento
1. Lee secretos solo de variables de entorno validadas al arrancar.
2. Documenta la variable en `.env.example` sin valor.
3. Si hubo fuga, indica a la persona que rote el secreto.
4. Ejecuta el escáner de secretos.

## Validación
El escáner no detecta secretos.

## Errores comunes
- Copiar el secreto en un informe.
- Borrar historial git sin aprobación.
