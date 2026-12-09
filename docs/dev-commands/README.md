# Developer Commands · Guía de uso

Comandos especializados para el trabajo diario. No inician Autofoker ni crean su estado.
Arquitectura: [ARCHITECTURE.md](ARCHITECTURE.md) · Decisión: [ADR-044](../adr/ADR-044-developer-commands.md).

## Uso

```bash
foker dev commands                       # catálogo (filtra con --category)
foker dev help explain                   # ficha de un comando
foker dev explain src/auth/service.ts    # brief para el agente
foker dev debug "La autenticación falla al renovar el token" --log logs/app.log
foker dev implement "Agregar paginación al listado de usuarios" --target "src/users/**" --mode execute
foker dev review --staged
foker dev finish <run_id> --result success --input-tokens 1200 --output-tokens 400
```

En Claude Code y OpenCode, `foker sync` instala `/foker`: `/foker analyze`, `/foker security`,
`/foker review --staged`… En Codex, la skill `dev-commands` explica el mismo flujo.
`/foker attribution …` y `/foker git-sanitizer …` ejecutan esas herramientas nativas (`foker attribution`,
`foker git-sanitizer`) en lugar de `foker dev`.

## Opciones

| Flag | Uso |
|---|---|
| `--mode analyze\|assist\|execute` | Nivel de intervención (por defecto el del comando) |
| `--target a,b` | Rutas, globs o símbolos (`archivo#símbolo`); en `execute` son el alcance editable |
| `--staged`, `--base <ref>` | Diff de review, diff, commit, pr, regression, changelog |
| `--to <destino>` | Destino de `trace` |
| `--log <archivo>` | Log para logs, debug y root-cause (se redactan secretos) |
| `--url <origen>` | Solo `pentest --mode execute`, y solo si está en `foker/config/authorized-targets.yaml` |
| `--retry <run_id>` | Repite con un nivel de modelo más |
| `--fresh` | Ignora la caché de contexto |
| `--host <anfitrión>` | Traduce el modelo al id nativo del anfitrión |

## Estados

| Estado | Significado | Salida |
|---|---|---|
| `dispatched` | Brief listo | 0 |
| `needs_authorization` | Falta confirmación humana en TTY (red, destructivo, externo) | 6 |
| `blocked` | El Model Router no tiene modelo elegible o se agotó el presupuesto | 6 |
| `success`/`failed`/`partial` | Cerrado con `finish` | 0 |
| `unverified` | `finish success` en execute sin tarea `COMPLETED` | 1 |

## Comandos de proyecto

Crea `foker/commands/<name>.yaml` con el esquema `dev-command/v1`. El archivo es una ruta protegida:
lo edita la persona, no los agentes. No puede reutilizar un nombre incluido ni pedir permisos que su
rol no tiene.

```yaml
schema_version: 1
name: release-notes
description: Notas de versión para el equipo de soporte
category: custom
agent: foker-docs-writer
kind: docs
skills: [technical-writing]
modes: [analyze, assist]
permissions: [read, analyze]
context: { strategy: none }
collectors: [history]
output: [Novedades, Cambios visibles, Acciones para soporte]
done: [Cada punto cita su commit]
```
