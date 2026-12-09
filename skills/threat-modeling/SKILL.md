---
name: threat-modeling
description: "Modela amenazas (STRIDE) sobre activos, actores y flujos; prioriza controles."
license: MIT
metadata:
  foker-skill-version: "1.0.0"
  foker-contract: "foker.skill.yaml"
  foker-category: "security"
---

# threat-modeling

## Objetivo
Conocer superficies de ataque y controles.

## Entradas
Arquitectura, roles, datos e integraciones.

## Salidas
`docs/security/threat-model.md`.

## Procedimiento
1. Lista activos, actores y fronteras de confianza.
2. Aplica STRIDE por flujo de datos.
3. Asigna a cada amenaza un control y su verificación (ASVS, CWE).
4. Prioriza por impacto y probabilidad.

## Validación
Cada amenaza alta tiene control y prueba.

## Errores comunes
- Amenazas genéricas sin flujo concreto.
