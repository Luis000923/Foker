# Integración con agentes de IA

Foker no ejecuta ningún LLM ni necesita claves de API (ADR-001). El agente anfitrión (Claude Code, Codex,
OpenCode o Google Antigravity) usa su propia sesión y llama a Foker de dos formas:

- **MCP**: `foker mcp` es un servidor stdio con las herramientas de mapa, contexto, tareas y checks
  ([mcp.md](mcp.md)).
- **Archivos generados**: `foker sync` escribe las reglas, skills, roles y la configuración MCP en el
  formato nativo de cada anfitrión ([integrations/README.md](integrations/README.md)).

## Qué aporta Foker al agente

1. **Conocimiento estructural**: el [Project Map](project-map.md) registra qué existe, dónde y qué depende
   de qué. Se calcula con tree-sitter y PageRank, sin gastar tokens.
2. **Contexto mínimo suficiente**: el [Context Engine](context-engine.md) decide de forma reproducible qué
   ve el agente.
3. **Verdad determinista**: los gates y checks deciden si una tarea está terminada; el LLM nunca lo decide
   ([tasks.md](tasks.md)).
4. **Gobierno**: Skills, roles y políticas versionados en el repo y exportados a cada anfitrión
   ([skills.md](skills.md), [agents.md](agents.md)).
5. **Seguridad por defecto**: `foker check-security` aplica 15 reglas estáticas inspiradas en OWASP ASVS
   Nivel 2. No equivale a cumplir ASVS ([security.md](security.md)).

## Persistencia del contexto

El estado de cada tarea vive en el ledger de `.foker/`, no en la memoria del agente. Para reanudar o
delegar basta el `task_id`:

```sh
npx foker task status <task_id> --json
npx foker context --task <task_id>
```

## Quién decide qué

| Parte | Decide |
|---|---|
| La persona | `foker trust`, el diseño, las aprobaciones (`foker task approve`) y las acciones críticas |
| El agente | Qué código escribir, dentro del alcance de cada tarea |
| Foker | Con checks deterministas, si una tarea está terminada |

## Anfitriones

| Anfitrión | `--targets` | Verificación del flujo completo |
|---|---|---|
| Claude Code | `claude-code` | Pendiente (FKR-070) |
| Codex CLI | `codex` | Pendiente (FKR-070) |
| OpenCode | `opencode` | Pendiente (FKR-070) |
| Google Antigravity | `antigravity` | Pendiente (FKR-070) |

La matriz por anfitrión está en [integrations/README.md](integrations/README.md). Para construir un
proyecto completo con varios agentes, ver [Autofoker](autofoker/README.md).
