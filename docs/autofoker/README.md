# Autofoker · Guía de uso

Autofoker lleva una idea a un MVP con un equipo de agentes especializados. Foker no ejecuta el LLM
(ADR-001): el anfitrión (Claude Code, Codex, OpenCode…) conduce a los subagentes y Foker aporta el
estado, el reparto sin conflictos, el Model Router y los gates que deciden cuándo algo está hecho.
Diseño completo: [ARCHITECTURE.md](ARCHITECTURE.md) · Decisión: [ADR-043](../adr/ADR-043-autofoker.md).

## Inicio rápido

```bash
foker sync                       # exporta los 10 roles y las skills al anfitrión
foker autofoker                  # entrevista guiada (TTY) → documentos, plan y prototipo
git add -A && git commit -m plan  # commitea el plan antes de reclamar
foker autofoker next             # tareas listas sin solape de archivos
foker autofoker claim P01        # elige modelo, crea la tarea Foker y devuelve el brief
foker autofoker reconcile        # sincroniza con el ledger: COMPLETED con evidencia → hecho
```

`claim` exige que no haya cambios sin commitear fuera del alcance de la tarea. El Baseline Integrity
Gate (FTIE-4) valida contra el alcance todo lo que difiere del commit inicial de la tarea, así que el
plan sin commitear o el trabajo de otra tarea terminada sin commitear la dejarían `BLOCKED`. Commitea
el plan y cada tarea completada antes del siguiente `claim`.

Sin TTY, la entrevista no se ejecuta: el orquestador escribe las respuestas
(`autofoker-project/v1`) y llama a `foker autofoker --plan --answers respuestas.yaml`. Sin respuestas,
el comando sale con código 6 y `needs_answers: true`.

## Modos

| Modo | Qué hace |
|---|---|
| (sin flag) | Descubre y planifica la primera vez; después reanuda |
| `--plan` | Solo genera `foker/project/{PROJECT,PLAN,BACKLOG,ARCHITECTURE}.md` y el prototipo |
| `--design` | Regenera el prototipo y muestra el gate de diseño |
| `--full` | Autónomo: el diseño se aprueba con el gate determinista; las acciones críticas siguen parando |
| `--resume` | Reconcilia con el ledger y muestra el siguiente trabajo |
| `--audit` | Secretos, seguridad y dependencias → tareas `Fxx` asignadas a Security, Lifecycle o QA |
| `--fix` | Reconcilia y prioriza las correcciones pendientes |
| `--status` | Fase, progreso, listas, retenidas, bloqueadas |
| `--cost` | Tokens y costes registrados por agente, tarea y modelo |

## Archivos

| Ruta | Contenido |
|---|---|
| `foker/project/PROJECT.md` | Requisitos en 16 secciones; los briefs citan solo las que necesita cada tarea |
| `foker/project/PLAN.md`, `BACKLOG.md` | Oleadas, ruta crítica y tareas con agente, alcance y pruebas |
| `foker/design/` | `DESIGN.md`, `tokens.css` y una página HTML estática por ruta (sin JS) |
| `foker/config/models.yaml` | Catálogo de modelos de la persona; ruta protegida: los agentes no la editan |
| `.foker/autofoker/` | Estado, eventos, decisiones del router, consumo y auditorías (no versionar) |
| `.foker/project.json`, `FOKER.md` | [Foker Attribution](../attribution.md): se aplica al crear el plan si está activada; en un directorio con README o package.json previos pregunta (sin TTY, no la aplica). `--skip-attribution` la omite |

## Modelos

El catálogo empieza vacío: sin modelos, cada subagente usa el modelo de la sesión y el brief indica el
nivel recomendado (`economy`, `standard`, `advanced`, `frontier`). Con catálogo, el router elige por
tipo de tarea, riesgo, suelo del rol y escalados; nunca usa modelos no autorizados ni de proveedores
desactivados, aplica fallback ante `model-error` y bloquea por presupuesto en lugar de degradar.
`foker sync` escribe el modelo por rol en Claude Code, Codex y OpenCode solo si el catálogo lo define.
Antigravity y Devin no admiten modelo por subagente: el binding es `manual`.

## Límites

- La ejecución real en cada anfitrión sigue pendiente de verificación (FKR-070). No hay adaptador Devin.
- Los costes solo son reales si el anfitrión o el proveedor los informan (`usage --amount`); si no, se
  marcan como estimación del catálogo o desconocidos.
- El benchmark (`bench`) mide bytes de contexto y estima tokens con `bytes*5/16`; no es un recuento del
  tokenizador del proveedor.
