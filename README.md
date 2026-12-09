# Foker

<p align="center">
  <img src="assets/foker-logo.png" width="520" alt="Foker — infraestructura determinista para agentes de IA">
</p>

Foker es infraestructura determinista para que agentes de IA (Claude Code, OpenCode, Google
Antigravity, Codex u otro cliente MCP) desarrollen software en monorepos TypeScript con menos
contexto y más seguridad.

Web del proyecto: [foker.pdsx.org](https://foker.pdsx.org/).

> **EN:** Foker is deterministic infrastructure for AI coding agents: AST project maps, minimal
> context packs, an MCP server, Skills and automatic validation gates (security, secrets and
> third-party dependencies) for TypeScript monorepos. Website: <https://foker.pdsx.org/>.

> **Estado**: beta `0.1.3`, publicada en npm como [`@foker/cli`](https://www.npmjs.com/package/@foker/cli)
> (el comando se llama `foker`). Las cifras de ahorro de tokens aún no están medidas con un
> benchmark; no las des por ciertas.

## Empieza aquí

Instala Foker **desde la carpeta del proyecto que quieres gestionar**, no desde tu directorio
personal. No necesita claves de API de IA. Si aún no tienes un proyecto, créalo primero con
`npm init -y`. Después inicialízalo, revisa los comandos que autorizarás y crea el mapa:

```sh
npm install -D @foker/cli
npx foker init --targets codex
npx foker trust
npx foker map
npx foker sync --target codex
npx foker doctor
```

Abre luego el proyecto en tu agente anfitrión. Para realizar una tarea, el flujo es siempre:

1. Crear una tarea con un alcance pequeño y explícito.
2. Pedir a Foker el contexto mínimo de esa tarea.
3. Modificar solo los archivos incluidos en el alcance.
4. Enviar la tarea para que Foker ejecute los checks y registre evidencia.

```sh
npx foker task begin "Corregir el cálculo" --scope 'src/**' --profile default --json
npx foker context --task <task_id> --anchor src/calculo.ts
# Realiza los cambios dentro del alcance indicado.
npx foker task submit <task_id> --summary "Cálculo corregido"
```

Una tarea solo está terminada cuando `submit` devuelve `COMPLETED` o cuando Foker solicita la
aprobación humana correspondiente. Consulta [Primeros pasos](docs/getting-started.md) para el
flujo completo y [Agentes](docs/agents.md) para las instrucciones que debe seguir el agente.

## Plataformas soportadas

Foker funciona en **macOS** (Intel y Apple Silicon), **Linux** (x64 y ARM64, glibc) y **Windows**
(x64). El núcleo nativo llega como un paquete por plataforma (`@foker/core-<plataforma>`) instalado
como `optionalDependencies`: cada sistema descarga solo el suyo y nada se descarga en tiempo de
ejecución. Alpine (musl), FreeBSD y Windows ARM64 no tienen binario publicado en la beta (Windows ARM64 se compila y se prueba en CI, pero aún no se publica); ahí `@foker/core`
lanza `FKR-INT-003` y se puede compilar desde el código fuente (`pnpm build:native`, requiere Rust).

## Instalación

Requisitos: Node.js 22.14 o superior y Git. No hace falta ninguna clave de API: Foker no llama a LLMs;
el agente anfitrión (Claude Code, OpenCode, Antigravity o Codex) usa su propia sesión.

Instálalo como dependencia de desarrollo **desde la raíz del proyecto**, porque los archivos que
genera `foker sync` invocan `npx --no-install foker`. La guía usa npm para evitar que una
configuración global de otro gestor (como Yarn) interfiera; si el proyecto ya usa pnpm, sustituye
`npm install -D` por `pnpm add -D` y `npx foker` por `pnpm exec foker`:

```sh
npm install -D @foker/cli
npx foker --version             # 0.1.3
npx foker doctor                # comprueba Node, addon nativo, git e integraciones
```

El paquete se llama `@foker/cli`, no `foker`: npm rechazó ese nombre por parecerse a `faker` y `bower`.
Instalar la CLI trae solo el addon nativo de tu plataforma. Si `doctor` indica que falta, consulta
[Plataformas soportadas](#plataformas-soportadas).

## Uso rápido

En un repositorio existente (dentro de él, con la CLI instalada):

```sh
npx foker init --targets claude-code    # config, reglas y archivos del anfitrión; --dry-run para revisar
npx foker trust                         # muestra los comandos y pide confirmación (terminal interactiva)
npx foker map                           # construye el Project Map
npx foker doctor                        # diagnóstico final
```

`--targets` acepta `claude-code`, `opencode`, `antigravity` y `codex`, separados por comas; sin él usa los
detectados. Tras `init`, abre el proyecto en el agente: este llama a Foker por MCP (`foker mcp`) y por los
archivos generados. Si cambias la configuración, ejecuta `npx foker sync`.

`init` abre después un asistente corto (4 bloques, Enter acepta los defaults) que genera
`REQUIREMENTS.md` con rutas, modelo de datos, Design Tokens con contraste WCAG AA y un backlog listo
para `foker task begin`. En CI o sin TTY no pregunta: pasa `--answers respuestas.json` o lo omite con un
aviso; `--skip-spec` lo desactiva. Para un repo ya inicializado: `npx foker spec`. Detalle:
[asistente de requisitos](docs/requirements.md).

Para un proyecto nuevo con la plantilla `nextjs-turbo`:

```sh
pnpm exec foker init mi-proyecto --template nextjs-turbo --targets claude-code
cd mi-proyecto && pnpm install
```

Flujo de una tarea desde la CLI (el agente usa las mismas operaciones por MCP):

```sh
npx foker task begin "Corregir el cálculo" --scope 'src/**' --json    # devuelve el task_id
npx foker context --task <task_id> --anchor src/calculo.ts            # contexto mínimo para el agente
# ...el agente edita dentro del alcance...
npx foker task submit <task_id> --summary "Cálculo corregido"         # ejecuta los checks
npx foker check-security                                              # reglas defensivas estáticas
```

Una tarea solo termina cuando pasan los checks; las aprobaciones humanas (`foker task approve`) exigen
terminal interactiva. Guía completa: [Primeros pasos](docs/getting-started.md).

## Qué aporta

1. **Conocimiento estructural**: un Project Map (qué existe, dónde y qué depende de qué), calculado
   con tree-sitter y PageRank, sin gastar tokens.
2. **Contexto mínimo suficiente**: un Context Engine que decide de forma reproducible qué ve el agente.
3. **Verdad determinista**: gates y checks deciden si una tarea está terminada; el LLM nunca lo decide.
4. **Gobierno**: Skills, roles y políticas versionados en el repo y exportados al formato nativo de
   cada agente.
5. **Seguridad por defecto**: `foker check-security` aplica 15 reglas estáticas inspiradas en OWASP
   ASVS Nivel 2 y la plantilla incluye CSP, HSTS y Design Tokens. No equivale a cumplir ASVS.

Foker no ejecuta un bucle LLM propio: el agente anfitrión usa Foker a través de su servidor MCP y de
los archivos que genera `foker sync`.

## Guía rápida

De cero a una tarea verificada en cinco pasos (desde la carpeta del proyecto):

```sh
npm install -D @foker/cli          # 1. instala la CLI (el comando es `foker`)
npx foker init --targets claude-code   # 2. config, reglas y archivos del agente (+ asistente de requisitos)
npx foker trust                    # 3. revisa y autoriza los comandos que Foker podrá ejecutar (una persona, en terminal)
npx foker map && npx foker doctor  # 4. mapa del proyecto y diagnóstico
# 5. abre el proyecto en tu agente (Claude Code, Codex, OpenCode, Antigravity) y pídele la tarea.
```

Qué decide cada parte: **tú** apruebas `trust`, el diseño y las acciones críticas; **el agente**
escribe el código dentro del alcance de cada tarea; **Foker** decide con checks deterministas si una
tarea está terminada. Si algo falla, `npx foker doctor` indica qué falta.

## Construir una web con mínima intervención humana (Autofoker)

Autofoker lleva una idea a un MVP con un equipo de agentes especializados (producto, arquitectura,
diseño, frontend, backend, seguridad, QA…). Foker no ejecuta ningún LLM: el agente anfitrión conduce a
los subagentes y Foker aporta el estado, el reparto de tareas sin conflictos, el router de modelos y
los gates que dicen cuándo algo está hecho.

**La entrada normal es `/autofoker`** dentro del agente anfitrión: es la skill `autofoker` que exporta
`foker sync` (en Claude Code se invoca como `/autofoker`; en Codex y OpenCode se carga por nombre).
Hace las mismas operaciones que `foker autofoker …` en la terminal; usa la CLI para comprobar el estado,
automatizar o trabajar sin agente.

```sh
npx foker init mi-web --template nextjs-turbo --targets claude-code   # proyecto nuevo con plantilla web
cd mi-web && pnpm install
npx foker trust                          # tú: autorizas los comandos (única parada obligatoria al inicio)
```

Abre `mi-web` en el agente y escribe:

```text
/autofoker --full
```

El orquestador hace una entrevista corta y genera requisitos, arquitectura, plan, backlog y prototipo.
Después reparte el trabajo entre los agentes especializados: cada tarea se reclama, se implementa dentro de
su alcance, se valida con `foker task submit` y se reconcilia con el ledger. Para seguir el avance o
reanudar tras una pausa: `/autofoker --status` y `/autofoker --resume`.

Equivalente en terminal, paso a paso (útil en CI o sin agente):

```sh
npx foker autofoker --full               # descubrimiento, plan y prototipo
git add -A && git commit -m plan         # commitea el plan: `claim` lo exige
npx foker autofoker next                 # tareas listas, sin solape de archivos
npx foker autofoker claim P01            # elige modelo, crea la tarea Foker y entrega el brief
npx foker autofoker reconcile            # COMPLETED con evidencia → hecho; libera las siguientes
```

Un commit por tarea terminada antes del siguiente `claim`. Con `--full` el diseño se aprueba con el gate
determinista en lugar de pedírtelo; **siguen parando** las acciones críticas: aprobaciones
`foker task approve`, red, comandos destructivos o servicios externos.

### Paso a paso con `/autofoker --full`

Es el modo para que el agente construya el proyecto solo, con las mínimas paradas.

**Antes de empezar (una vez, lo haces tú):**

1. Proyecto con Foker listo: `npx foker init mi-web --template nextjs-turbo --targets claude-code`.
2. `npx foker trust` en una terminal interactiva. Los agentes no pueden hacerlo por ti.
3. `npx foker sync`, para que el agente reciba la skill `/autofoker`, los 10 roles y las reglas.
4. (Opcional) declara tus modelos en `foker/config/models.yaml`. Si lo dejas vacío, cada subagente usa el
   modelo de tu sesión y el brief solo recomienda un nivel (`economy`, `standard`, `advanced`, `frontier`).
5. Un commit limpio del estado inicial: `git add -A && git commit -m "init"`.

**Lanzarlo.** Abre el proyecto en el agente y escribe tu idea junto al modo:

```text
/autofoker --full Una web de reservas para una clínica dental: agenda, recordatorios por email y panel admin
```

**Qué hace el agente, en orden:**

| # | Fase | Qué ocurre | Quién decide |
|---|---|---|---|
| 1 | Descubrimiento | Una sola ronda de preguntas, solo lo imprescindible; el resto usa defaults documentados en `PLAN.md` | agente |
| 2 | Plan | Genera `foker/project/PROJECT.md`, `ARCHITECTURE.md`, `PLAN.md` y `BACKLOG.md` | Foker |
| 3 | Diseño | Crea un prototipo navegable en `foker/design/`; `approve-design --gate` lo aprueba si pasa el gate determinista | gate |
| 4 | Desarrollo | Bucle `next` → `claim` → subagente implementa → `submit` → `reconcile`, por oleadas sin solape de archivos | agentes + checks |
| 5 | Endurecimiento | `--audit` revisa secretos, seguridad y dependencias y crea tareas de corrección `Fxx` | Foker |
| 6 | Entrega | Termina cuando `--status` dice `done` y toda tarea tiene `evidence_hash` | Foker |

**Qué no se relaja con `--full`.** Cambia quién contesta las preguntas no críticas, no los gates. El agente
**para y te pide intervenir** ante:

- dependencias nuevas, lockfiles, rutas de aprobación obligatoria y borrados fuera de alcance
  (`AWAITING_APPROVAL`: apruebas con `npx foker task approve <id>` en terminal);
- gasto, servicios de pago, publicar en producción u operaciones destructivas o irreversibles;
- credenciales o sistemas externos no autorizados (nunca pegues secretos en el chat);
- cambios fuera del alcance de la tarea (`BLOCKED`: lo desbloqueas tú con `foker task unblock`);
- superar el presupuesto del Model Router.

**Seguir y reanudar.** En cualquier momento, `/autofoker --status` (fase, hechas/total, bloqueos),
`/autofoker --cost` (tokens y costes por agente, tarea y modelo) y `/autofoker --resume` (reconcilia con el
ledger y sigue). Si se corta la sesión, reábrela y usa `--resume`: el estado vive en `.foker/autofoker/`
(no lo edites a mano ni lo versiones).

**Buenas prácticas.**

- Commitea el plan y cada tarea terminada antes del siguiente `claim`: la validación compara contra el
  commit inicial de la tarea y el trabajo sin commitear la dejaría `BLOCKED`.
- Revisa el prototipo de `foker/design/` aunque el gate lo apruebe: es barato corregirlo antes del desarrollo.
- Al final ejecuta `/autofoker --audit` y `npx foker check-security`; una tarea no cuenta como hecha hasta que
  Foker devuelve `COMPLETED` con evidencia, aunque el agente diga que terminó.
- Sin terminal interactiva (CI), pasa las respuestas con `foker autofoker --plan --answers respuestas.yaml`.

| Comando | Para qué |
|---|---|
| `/autofoker` · `foker autofoker` | Descubre y planifica la primera vez; después reanuda |
| `/autofoker --plan` | Solo requisitos, arquitectura, plan y backlog (sin desarrollar) |
| `/autofoker --design` | Regenera el prototipo navegable y muestra el gate de diseño |
| `/autofoker --full` | Modo autónomo con el mínimo de paradas |
| `/autofoker --status` / `--cost` | Progreso; consumo y costes por agente, tarea y modelo |
| `/autofoker --audit` / `--fix` | Auditoría (secretos, seguridad, dependencias) y priorizar correcciones |
| `/autofoker --resume` | Reconcilia con el ledger y muestra el siguiente trabajo |

Sin terminal interactiva la entrevista no se ejecuta: pasa `--answers respuestas.yaml`
(`autofoker-project/v1`). Los agentes **no** editan `foker.config.yaml`, `foker/config/**` ni aprueban,
rechazan o desbloquean tareas: eso es siempre una persona. Límites reales y detalle:
[guía de Autofoker](docs/autofoker/README.md). La ejecución completa en cada anfitrión sigue pendiente
de verificación (FKR-070).

## Comandos

### Preparar el proyecto

| Comando | Función |
|---|---|
| `foker init` | Inicializa Foker en un repo o crea uno desde la plantilla `nextjs-turbo` |
| `foker spec` | Asistente de requisitos: `REQUIREMENTS.md`, respuestas y Design Tokens |
| `foker trust` | Muestra los comandos de `foker.config.yaml` y los autoriza (solo una persona) |
| `foker sync` | Genera la configuración de cada agente anfitrión; ejecútalo si cambias la configuración |
| `foker doctor` | Diagnóstico del entorno (Node, addon, git, trust, sync, reglas) |
| `foker map` | Construye o refresca el Project Map (`--stats`, `--check`) |

### Trabajar una tarea

| Comando | Función |
|---|---|
| `foker context "<objetivo>"` | Context Pack mínimo (`--anchor ruta`, `--budget N`, `--task ID`) |
| `foker task begin "<objetivo>" --scope 'src/**'` | Crea una tarea con alcance explícito |
| `foker task submit <id>` | Ejecuta los checks y registra la evidencia (`COMPLETED` o petición de aprobación) |
| `foker task status <id> --json` | Estado de una tarea; también `list`, `verify`, `approve`, `reject` |
| `foker validate` / `foker exec <check>` | Ejecuta un perfil de checks o un check autorizado (`foker log` recupera su salida) |
| `foker recover` | Recupera transacciones interrumpidas sin conceder permisos |

### Seguridad y calidad

| Comando | Función |
|---|---|
| `foker check-security` | Reglas defensivas estáticas (OWASP ASVS Nivel 2; no certifica ASVS) |
| `foker check-deps` | Dependencias de terceros: lockfiles, integridad, scripts, licencias, typosquatting |

### Con el agente

| Comando | Función |
|---|---|
| `/autofoker` · `foker autofoker …` | De la idea al MVP con agentes especializados (ver arriba) |
| `foker dev <comando>` | Asistencia bajo demanda: `analyze`, `explain`, `debug`, `security`, `review --staged`, `test`, `docs`… (`foker dev commands` lista los 40). En Claude Code y OpenCode: `/foker <comando>`; `/autofoker` es aparte |
| `foker skill <sub>` | Lista, valida, crea e instala Skills (`foker skill install --yes`) |
| `foker mcp` | Servidor MCP stdio que usa el agente anfitrión |
| `foker git-sanitizer` | Quita menciones internas de agentes de los mensajes de commit mediante hooks |
| `foker attribution` | Badge «Built with Foker», `FOKER.md` y metadatos (`install`, `remove`, `status`) |

Detalle completo: [referencia CLI](docs/cli.md) y [Developer Commands](docs/dev-commands/README.md).

## Documentación

- [Primeros pasos](docs/getting-started.md)
- [Arquitectura](docs/architecture.md)
- [Configuración](docs/configuration.md) y [trust/checks](docs/config-trust-exec.md)
- [CLI](docs/cli.md)
- [Project Map](docs/project-map.md) y [Context Engine](docs/context-engine.md)
- [Agentes](docs/agents.md), [tareas](docs/tasks.md) y [skills](docs/skills.md)
- [MCP](docs/mcp.md)
- [Developer Commands](docs/dev-commands/README.md), [Autofoker](docs/autofoker/README.md), [Git Commit Sanitizer](docs/git-sanitizer.md) y [Foker Attribution](docs/attribution.md)
- [Integraciones](docs/integrations/README.md)
- [Plantilla nextjs-turbo](docs/templates.md) y [asistente de requisitos](docs/requirements.md)
- [Seguridad](docs/security.md), [hallazgos y secretos](docs/findings-secrets.md) y [divulgación](SECURITY.md)
- [Decisiones de arquitectura (ADR)](docs/adr/README.md)
- [Contribuir](CONTRIBUTING.md) y [desarrollo](docs/development.md)

## Créditos

Ver [COLLABORATORS.md](COLLABORATORS.md) y [NOTICE](NOTICE).
