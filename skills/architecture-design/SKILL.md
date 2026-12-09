---
name: architecture-design
description: "Valida y documenta la arquitectura: stack, módulos, límites y decisiones con alternativas."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "development"
---

# architecture-design

## Objetivo
Arquitectura justificada y mantenible.

## Entradas
Secciones stack, data, integrations, nfr y security.

## Salidas
ARCHITECTURE.md y ADRs.

## Procedimiento
1. Contrasta cada requisito no funcional con una decisión.
2. Prefiere lo que el repositorio ya usa.
3. Escribe cada decisión con contexto, alternativas y consecuencias.
4. Señala riesgos y cómo se mitigan.

## Validación
Cada decisión tiene motivo y alternativa.

## Errores comunes
- Elegir tecnología por moda.
- Añadir dependencias sin justificar.
