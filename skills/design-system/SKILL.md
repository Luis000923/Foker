---
name: design-system
description: "Define y aplica Design Tokens y componentes base coherentes entre prototipo e implementación."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "design"
---

# design-system

## Objetivo
Un único sistema visual.

## Entradas
`foker/design-tokens.json` y `tokens.css`.

## Salidas
Tokens y componentes documentados.

## Procedimiento
1. Parte de los tokens generados; no inventes escalas paralelas.
2. Documenta cada componente con los tokens que usa.
3. En código, importa `tokens.css` y usa sus variables.

## Validación
Ningún color o fuente literal en componentes.

## Errores comunes
- Duplicar tokens en otro archivo.
