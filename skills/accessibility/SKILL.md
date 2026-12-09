---
name: accessibility
description: "Asegura WCAG AA: contraste, semántica, teclado, foco visible y textos alternativos."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "design"
---

# accessibility

## Objetivo
Interfaz accesible.

## Entradas
Componentes y tokens.

## Salidas
Correcciones de accesibilidad y pruebas.

## Procedimiento
1. Usa elementos semánticos y un único `<h1>` por página.
2. Comprueba navegación completa con teclado y foco visible.
3. Da nombre accesible a controles e imágenes.
4. Verifica contraste con los pares de tokens.

## Validación
Tests de accesibilidad o comprobaciones de rol/nombre en verde.

## Errores comunes
- `div` clicables sin rol.
- Quitar el outline sin alternativa.
