---
name: backend-development
description: "Implementa lógica de negocio y endpoints con validación en servidor, autorización y manejo de errores."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "development"
---

# backend-development

## Objetivo
Backend correcto y seguro.

## Entradas
Brief y contrato de API.

## Salidas
Handlers, servicios y tests.

## Procedimiento
1. Valida la entrada con esquema antes de usarla.
2. Comprueba la autorización del recurso, no solo la sesión.
3. Maneja errores sin filtrar detalles internos.
4. Escribe tests de caso feliz, error y acceso denegado.

## Validación
Typecheck, lint y tests en verde.

## Errores comunes
- Confiar en datos del cliente.
- Registrar secretos o datos personales.
