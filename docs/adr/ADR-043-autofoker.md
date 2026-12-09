# ADR-043 · Autofoker: orquestación multiagente determinista sobre el ledger de tareas

- **Estado**: Aceptada (encargo de la persona, 2026-12-08)
- **Modifica**: ADR-011 (añade 10 roles y el campo `tier`), ADR-012 (bindings de modelo por anfitrión),
  ADR-042 (las respuestas de requisitos pasan a ser parte de `autofoker-project/v1`).
- **Arquitectura**: [docs/autofoker/ARCHITECTURE.md](../autofoker/ARCHITECTURE.md)

## Contexto

La persona pide que Foker lleve una idea hasta un MVP coordinando agentes especializados, con
asignación de modelos por coste y calidad, supervisión continua de calidad y seguridad, y un modo
autónomo. ADR-001 establece que Foker no ejecuta el bucle LLM; ADR-011 que «terminado» lo decide el
validador determinista.

## Decisión

1. Nuevo paquete `@foker/autofoker` (depende de `@foker/engine` y `@foker/integrations`) con Planner,
   Model Router, Workflow Engine, Design, Lifecycle y bench de contexto. Sin bucle LLM propio: lo
   conduce el rol `foker-orchestrator` del anfitrión mediante `foker autofoker …`.
2. El estado del proyecto vive en `.foker/autofoker/state.json` (`autofoker-state/v1`). Un elemento
   del backlog solo pasa a `done` cuando su tarea Foker está `COMPLETED`; se guarda el hash de su evidencia.
3. Los agentes son roles (`roles/*.md`) con `tier` y `skills` en el frontmatter. Las skills nuevas
   siguen ADR-010 y se cargan por nombre según la tarea, nunca todas.
4. El Model Router razona por niveles. El catálogo concreto, precios, autorizaciones y bindings por
   anfitrión están en `foker/config/models.yaml` (`autofoker-models/v1`), editado por la persona y
   protegido frente a agentes (`foker/config/**` se añade a `protected_paths`). El código no contiene
   nombres de modelos.
5. `foker sync` escribe el modelo de cada subagente solo en anfitriones que lo soportan (Claude Code,
   Codex, OpenCode) y solo si hay binding para el nivel del rol; si no, el subagente hereda.
6. `--full` no relaja gates: las aprobaciones humanas de Foker, el presupuesto y las acciones
   críticas siguen exigiendo a la persona.

## Alternativas

1. *Runner propio que llame a APIs de modelos*: control total del modelo por tarea, pero exige claves,
   duplica a los anfitriones y contradice ADR-001. Descartada para esta entrega.
2. *Paquetes separados por agente (`packages/agents/*`)*: los agentes no tienen código propio; serían
   carpetas vacías. Se usan roles y skills, que ya tienen formato, validación y exportación.
3. *Extender REQUIREMENTS.md en lugar de PROJECT.md*: REQUIREMENTS.md conserva su contrato byte a byte
   (ADR-042); PROJECT.md lo reutiliza como subconjunto y añade identidad, objetivos, requisitos no
   funcionales, riesgos y futuro.

## Consecuencias

- (+) «Hecho» sigue significando verificado; la orquestación es auditable y reanudable.
- (+) Cambiar de proveedor o de modelos es editar `models.yaml` y `foker sync`.
- (−) La calidad del desarrollo depende del anfitrión y de que el orquestador siga el procedimiento
  (R-02); se mitiga con el estado determinista y con `next`/`claim` como única vía de trabajo.
- (−) El comportamiento real de `model:` en cada anfitrión queda pendiente de verificación (FKR-070).
