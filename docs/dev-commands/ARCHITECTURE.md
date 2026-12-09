# Developer Commands · Arquitectura

- **Decisión**: [ADR-044](../adr/ADR-044-developer-commands.md) · **Paquete**: `packages/devcmd` (`@foker/devcmd`)
- **Guía de uso**: [README.md](README.md)

Developer Commands da asistencia especializada bajo demanda sin iniciar Autofoker. El desarrollador
elige qué hacer; Foker decide cómo ejecutarlo con el mínimo de agente, modelo, contexto y permisos.

## 1. Auditoría previa (2026-12-08)

| Componente | Ubicación | Uso en Developer Commands |
|---|---|---|
| CLI y registro de comandos | `packages/cli/src/registry.ts` | `map`, `validate`, `check-security` y `check-deps` ya existen con otro contrato: los comandos nuevos van bajo `foker dev` |
| Opciones globales de la CLI | `packages/cli/src/main.ts` | Las flags se fusionan entre comandos: `--target` ya es `string` en `sync`, por eso `dev` lo acepta separado por comas |
| Agent Registry (roles) | `roles/*.md`, `@foker/integrations` `loadRoles` | Agente responsable, permiso nativo y suelo de nivel (`tier`) |
| Skills Registry | `skills/`, `@foker/engine` `listSkills` | Skills por comando, cargadas por nombre bajo demanda |
| Model Router | `@foker/autofoker` `route`, `foker/config/models.yaml` | Nivel y modelo por tipo, riesgo, suelo del rol, escalado y presupuesto |
| Project Map + AST | `crates/foker-map`, `Engine.refresh/exportMapJson/impact/search` | Estructura, impacto, trazas y rutas; el refresco es incremental |
| Context Engine | `Engine.buildContext` | Pack mínimo con presupuesto de tokens para comandos con estrategia `pack` |
| Tareas y gates | `TaskStore`, `submitTask` | Modo `execute`: tarea con alcance; solo `COMPLETED` con evidencia cuenta |
| Seguridad | `scanText`/`redactSecrets`, `checkSecurity`, `checkDependenciesInRepo` | Hechos de `secrets`, `security`, `deps`; redacción de logs |
| MCP | `packages/mcp` | Herramientas autorizadas en el brief según permisos |
| Adaptadores | `packages/integrations/src/adapters` | `/foker` para Claude Code y OpenCode; skill `dev-commands` para todos |

## 2. Flujo del Dispatcher

```mermaid
flowchart LR
  U["/foker cmd … o foker dev cmd …"] --> R[Command Registry]
  R --> A["Agente (rol o por objetivo)"]
  A --> P["Permisos: modo ∩ declarados; barrera → persona en TTY"]
  P --> M["Model Router (nivel, modelo, presupuesto)"]
  M --> C["Contexto: none | map | pack | impact | diff | search (caché por hash del mapa)"]
  C --> F["Hechos deterministas (colectores)"]
  F --> T{"execute con write?"}
  T -- sí --> K["Tarea Foker con alcance"]
  T -- no --> B
  K --> B["Brief + registro .foker/dev/runs"]
  B --> H["Anfitrión: subagente hace el trabajo"]
  H --> X["foker dev finish run_id"]
```

Foker no llama a ningún LLM (ADR-001). Lo determinista lo calcula Foker; el juicio lo aporta el
subagente del anfitrión con un brief que solo contiene lo necesario.

## 3. Definición de un comando (`dev-command/v1`)

Cada comando declara: nombre, descripción, categoría, uso, agente (y `agent_by_target`), tipo de
tarea para el router, skills, modos, permisos, si necesita objetivo o alcance, estrategia de
contexto, colectores, colaboradores con condición, pasos, formato de salida, criterios de
finalización y ejemplos. Los comandos de proyecto viven en `foker/commands/<name>.yaml`.

## 4. Catálogo incluido

| Comando | Categoría | Agente | Tipo | Modos | Permisos | Hechos |
|---|---|---|---|---|---|---|
| `analyze` | analysis | foker-analyst | feature | analyze | read, analyze | structure, deps |
| `explain` | analysis | foker-analyst | docs | analyze | read, analyze | impact |
| `map` | analysis | foker-analyst | docs | analyze | read, analyze | structure, routes |
| `trace` | analysis | foker-analyst | docs | analyze | read, analyze | trace |
| `impact` | analysis | foker-analyst | docs | analyze | read, analyze | impact, tests |
| `implement` | development | foker-implementer (por objetivo) | feature | analyze, assist, execute | read, analyze, write, exec | impact, tests, conventions |
| `refactor` | development | foker-implementer | refactor | analyze, assist, execute | read, analyze, write, exec | structure, impact, tests |
| `optimize` | development | foker-implementer (por objetivo) | refactor | analyze, assist, execute | read, analyze, write, exec | structure |
| `generate` | development | foker-implementer (por objetivo) | component | analyze, assist, execute | read, analyze, write, exec | conventions, tests |
| `migrate` | development | foker-architect | architecture | analyze, assist, execute | read, analyze, write, exec | deps, impact, tests |
| `debug` | debugging | foker-debugger | fix | analyze, assist, execute | read, analyze, write, exec | logs, impact, tests |
| `fix` | debugging | foker-debugger | fix | analyze, assist, execute | read, analyze, write, exec | impact, tests |
| `logs` | debugging | foker-analyst | fix | analyze | read, analyze | logs |
| `root-cause` | debugging | foker-debugger | architecture | analyze | read, analyze | logs, history, impact |
| `security` | security | foker-security | security | analyze, assist | read, analyze | secrets, security, deps, routes |
| `pentest` | security | foker-security | security | analyze, execute | read, analyze, network, external | routes, security |
| `deps` | security | foker-lifecycle | security | analyze, assist | read, analyze | deps |
| `hardening` | security | foker-security | security | analyze, assist, execute | read, analyze, write, exec | security, secrets |
| `secrets` | security | foker-security | security | analyze | read, analyze | secrets |
| `test` | testing | foker-qa | test | analyze, assist, execute | read, analyze, write, exec | tests, impact |
| `coverage` | testing | foker-qa | test | analyze | read, analyze | coverage, tests, structure |
| `review` | testing | foker-reviewer | feature | analyze | read, analyze | diff, impact, secrets |
| `regression` | testing | foker-qa | test | analyze, execute | read, analyze, exec | diff, impact, tests |
| `validate` | testing | foker-qa | test | execute | read, analyze, exec | validate, deps |
| `docs` | docs | foker-docs-writer | docs | analyze, assist, execute | read, analyze, write, exec | structure |
| `readme` | docs | foker-docs-writer | docs | analyze, assist, execute | read, analyze, write, exec | structure, routes, tests |
| `api-docs` | docs | foker-docs-writer | docs | analyze, assist, execute | read, analyze, write, exec | routes |
| `changelog` | docs | foker-docs-writer | docs | analyze, assist | read, analyze | history |
| `ui` | design | foker-frontend | component | analyze, assist, execute | read, analyze, write, exec | design, conventions |
| `ux` | design | foker-ux-designer | design | analyze | read, analyze | routes, design |
| `design-system` | design | foker-ux-designer | design | analyze, assist, execute | read, analyze, write, exec | design |
| `responsive` | design | foker-frontend | component | analyze, assist, execute | read, analyze, write, exec | design |
| `commit` | git | foker-lifecycle | docs | analyze, assist | read, analyze | diff, conventions, secrets |
| `pr` | git | foker-lifecycle | docs | analyze, assist | read, analyze | diff, history, tests, secrets |
| `branch` | git | foker-lifecycle | docs | analyze, assist | read, analyze | conventions |
| `diff` | git | foker-analyst | docs | analyze | read, analyze | diff, impact |
| `cherry-pick` | git | foker-lifecycle | refactor | analyze, execute | read, analyze, exec, destructive | history |

## 5. Modos y permisos

| Modo | Permisos efectivos | Efecto |
|---|---|---|
| `analyze` | `read`, `analyze` | Solo inspecciona y recomienda |
| `assist` | `read`, `analyze` | Propone el cambio y espera aprobación; no edita |
| `execute` | los declarados | Edita dentro de una tarea Foker con alcance (`--target`), ejecuta checks |

`network`, `destructive` y `external` piden confirmación a una persona en TTY; sin TTY el estado
es `needs_authorization` y la CLI sale con 6. Un comando de proyecto no puede pedir `write` o
`exec` si su rol es de solo lectura, ni sombrear un comando incluido. `foker/commands/**` y
`foker/config/**` son rutas protegidas.

## 6. Colaboración multiagente

Un comando usa un agente. Los colaboradores se añaden solo si su condición se cumple: `execute`
(p. ej. QA en `implement`), `risk` (el router detectó auth, pagos, datos o seguridad) o
`findings` (un colector encontró problemas no informativos).

## 7. Contexto y caché

- `pack`: Context Engine con anclas en los objetivos y presupuesto del comando.
- `map`/`impact`/`search`: Project Map incremental; no se reanalizan archivos sin cambios.
- Caché `.foker/dev/cache/<hash>.json`: clave = comando, objetivo, alcance, flags, hash del mapa y
  HEAD. Solo cachea el pack y los colectores que dependen del mapa. `--fresh` la ignora.
- Los colectores que leen archivos o git (secretos, dependencias, diff, logs) se recalculan siempre.

## 8. Registro y costes

`.foker/dev/runs/<run_id>.json` guarda comando, modo, agente, nivel, modelo, proveedor, binding,
escalados, `retry_of`, tarea, duración, resultado, tokens y coste. El coste es `provider` si lo
informa el anfitrión (`--amount`) o `catalog-estimate` si se calcula con los precios del catálogo; nunca
se mezclan. `--retry <run_id>` escala un nivel. El presupuesto se comparte con Autofoker.

## 9. Compatibilidad

| Anfitrión | Invocación | Estado |
|---|---|---|
| Claude Code | `/foker <cmd>` (`.claude/commands/foker.md`), subagentes con `model` | Pendiente de verificación real (FKR-070) |
| OpenCode | `/foker <cmd>` (`.opencode/commands/foker.md`) | Pendiente de verificación real (FKR-070) |
| Codex | Skill `dev-commands` + `npx foker dev …` | Sin comandos de proyecto verificados |
| Antigravity, Devin | CLI `foker dev …` | Sin adaptador de comandos |
