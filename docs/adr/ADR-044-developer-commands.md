# ADR-044 · Developer Commands: comandos de asistencia bajo demanda

- **Estado**: Aceptada (encargo de la persona, 2026-12-08)
- **Relacionada**: ADR-001 (Foker no ejecuta el LLM), ADR-011 (roles), ADR-043 (Model Router).
- **Arquitectura**: [docs/dev-commands/ARCHITECTURE.md](../dev-commands/ARCHITECTURE.md)

## Contexto

La persona pide comandos especializados para el trabajo diario (`/analyze`, `/debug`, `/security`…)
sin iniciar el flujo completo de Autofoker. `map`, `validate`, `check-security` y `check-deps` ya son
comandos de primer nivel de la CLI con otro contrato.

## Decisión

1. Los comandos viven bajo un único espacio de nombres: `foker dev <comando>` en la CLI y `/foker
   <comando>` en los anfitriones con comandos de proyecto (Claude Code, OpenCode). No se añade ningún
   nombre de primer nivel y no se tocan los comandos existentes.
2. Nuevo paquete `@foker/devcmd`: Command Registry (catálogo incluido + comandos de proyecto en
   `foker/commands/*.yaml`, `dev-command/v1`) y Dispatcher. Reutiliza el Model Router y el catálogo
   de modelos de `@foker/autofoker` sin crear ni leer estado de Autofoker.
3. El Dispatcher resuelve agente, nivel y modelo, permisos, contexto y skills, ejecuta los
   colectores deterministas del comando (mapa, impacto, secretos, dependencias, git…) y devuelve un
   brief. El LLM del anfitrión hace el trabajo de juicio; Foker no simula esa parte.
4. Tres modos: `analyze` (solo lectura), `assist` (propone, no edita) y `execute` (edita dentro de
   una tarea Foker con alcance; solo `COMPLETED` con evidencia cuenta como terminado).
5. Permisos mínimos por comando: `read`, `analyze`, `write`, `exec`, `network`, `destructive`,
   `external`. El modo los recorta. `network`, `destructive` y `external` exigen confirmación humana
   en TTY; sin TTY el comando sale con 6. Un comando de proyecto no puede pedir permisos que su rol
   no tiene, y `foker/commands/**` es ruta protegida: un agente no amplía sus propios permisos.
6. Cada ejecución queda en `.foker/dev/runs/` (modelo, proveedor, nivel, binding, coste estimado o
   real diferenciado, duración, resultado, reintentos). El contexto se cachea por hash del Project Map.

## Consecuencias

- Los comandos funcionan sin `foker autofoker` y en cualquier anfitrión que pueda ejecutar la CLI.
- `pentest` en modo `execute` solo admite orígenes listados en `foker/config/authorized-targets.yaml`
  y Foker nunca lanza tráfico por su cuenta.
- Codex y Antigravity no tienen comandos de proyecto verificados: usan la skill `dev-commands`.
