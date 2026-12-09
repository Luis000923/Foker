---
name: performance-optimization
description: "Optimiza rendimiento a partir de una medición del cuello de botella, nunca por especulación."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "development"
---

# performance-optimization

## Objetivo
Mejora medible del rendimiento.

## Entradas
Objetivo (frontend, backend, base de datos), comando de medición.

## Salidas
Medición antes y después, cambio mínimo.

## Procedimiento
1. Elige una métrica y un comando reproducible.
2. Mide la línea base.
3. Localiza el cuello de botella (perfil, EXPLAIN, bundle analyzer).
4. Aplica un cambio y vuelve a medir.
5. Revierte si no mejora.

## Validación
La métrica mejora y las pruebas siguen en verde.

## Errores comunes
- Optimizar sin medir.
- Cambiar varias cosas a la vez.
