---
name: secure-coding
description: "Aplica codificación segura: validación, codificación de salida, autorización y manejo de errores (OWASP ASVS)."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "security"
---

# secure-coding

## Objetivo
Código sin vulnerabilidades comunes.

## Entradas
Código del alcance.

## Salidas
Correcciones y tests.

## Procedimiento
1. Valida y normaliza toda entrada en servidor.
2. Usa consultas parametrizadas y codificación de salida.
3. Comprueba autorización por recurso.
4. Ejecuta `foker validate --profile security`.

## Validación
Perfil security en verde.

## Errores comunes
- Construir SQL con concatenación.
- Mensajes de error con detalles internos.
