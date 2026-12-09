---
name: ui-design
description: "Diseña pantallas y layouts del prototipo con jerarquía clara usando solo Design Tokens."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "design"
---

# ui-design

## Objetivo
Pantallas claras y coherentes.

## Entradas
Rutas, tokens y DESIGN.md.

## Salidas
Páginas de `foker/project/design/prototype/`.

## Procedimiento
1. Define la jerarquía de cada pantalla: un `<h1>`, acciones principales visibles.
2. Usa solo variables de `tokens.css`.
3. Mantén componentes repetidos idénticos entre páginas.
4. Ejecuta `foker autofoker approve-design --gate`.

## Validación
El gate de diseño pasa.

## Errores comunes
- Colores literales.
- Scripts o recursos externos en el prototipo.
