# FPC-0 · Auditoría de compatibilidad multiplataforma

- **Baseline auditado:** `fd1f7d7` (merge del PR #7, FTIE-6). Último CI verde en los 4 SO: `e4a0839`.
- **Fecha:** 2026-12-11. Solo lectura: sin cambios de código, configuración, ledger ni Git.
- **Estado posterior:** este documento es la foto del baseline. Lo que cambió después (FPC-002
  diagnosticado, FPC-011 corregido) está en [README.md](README.md) y [fpc-1a.md](fpc-1a.md).

## Niveles de evidencia y convenciones

| Nivel | Significado |
|---|---|
| E0 | Sin evidencia |
| E1 | Análisis estático del código |
| E2 | Documentación o compatibilidad declarada (incluye metadatos del registro npm) |
| E3 | Prueba ejecutada en plataforma nativa |
| E4 | Prueba nativa reproducible y automatizada en CI |

Cada afirmación lleva una marca: **[O]** observado (código, logs de CI, registro npm); **[I]** inferencia;
**[H]** hipótesis sin prueba. Ninguna plataforma distinta de Linux x64 se probó en local: todo lo de
macOS y Windows sale de logs de GitHub Actions ya existentes (E4) o de lectura de código (E1).

## Estado del repositorio en el baseline

| Elemento | Valor |
|---|---|
| Node / pnpm / Rust / TypeScript | 22.23.2 local (`engines >=22.14.0`, CI 22.14.0) / 11.25.0 / 1.98.0 / 7.0.2 |
| Paquetes | cli, core, engine, policy, schemas, mcp, integrations, autofoker, devcmd |
| Crates | foker-map, foker-context, foker-napi (napi-rs 3.10.6); `unsafe_code = deny` |
| Dependencias nativas | tree-sitter (C), blake3, fd-lock, oxc_resolver; sin `libc` directo |
| CI | `ci.yml`: lint en Linux + tests en ubuntu-24.04, ubuntu-24.04-arm, macos-15, windows-2025 |
| Release | `release.yml`: 6 targets (build + smoke `versionInfo()`); `release-beta.yml`: 5 (sin win-arm64) |
| npm | `@foker/core@0.1.3` (tag `beta`); `latest` = 0.1.0-beta.0 |
| Repositorio | Público (runners estándar sin coste) |

## Plataformas declaradas frente a reales [O]

| Fuente | Dice |
|---|---|
| ADR-014 | 6 targets (incluye win-arm64); musl en V0.2 |
| README §Plataformas soportadas | macOS x64/arm64, Linux glibc x64/arm64, Windows x64 |
| `packages/core/package.json` (`napi.targets`) | 5 targets (sin `aarch64-pc-windows-msvc`) |
| `packages/core/src/index.ts:25` (`SUPPORTED_PLATFORMS`) | 5 plataformas |
| npm 0.1.3 (`npm view @foker/core@0.1.3 optionalDependencies`) | Solo `@foker/core-linux-x64-gnu` |

## Matriz de compatibilidad (baseline)

Columnas: L64 Linux x64 glibc · LA Linux arm64 · Mu musl · MA macOS arm64 · MI macOS Intel ·
W64 Windows x64 nativo · WA Windows arm64 · WSL WSL2.

| Componente | L64 | LA | Mu | MA | MI | W64 | WA | WSL |
|---|---|---|---|---|---|---|---|---|
| Instalación npm | PASS E3 | FAIL E2 | NOT_IMPL | FAIL E2 | FAIL E2 | FAIL E2 | FAIL E2 | PASS E1 [I] |
| CLI, motor TS, motor Rust | PASS E4 | PASS E4 | NOT_IMPL | PASS E4 | NOT_TESTED | PASS E4 | NOT_TESTED | UNKNOWN |
| Carga del addon | PASS E4 | PASS E4 | NOT_IMPL | PASS E4 | PASS E4 (smoke) | PASS E4 | PASS E4 (smoke) | UNKNOWN |
| Project Map, Tree-sitter, Context | PASS E4 | PASS E4 | NOT_IMPL | PASS E4 | NOT_TESTED | PASS E4 | NOT_TESTED | UNKNOWN |
| MCP (stdio) | PASS E4 | PASS E4 | — | PASS E4 | NOT_TESTED | PARTIAL E1 (FPC-004) | NOT_TESTED | UNKNOWN |
| Git, snapshots | PASS E4 | PASS E4 | — | PASS E4 | NOT_TESTED | PARTIAL E4 (FPC-011) | NOT_TESTED | UNKNOWN |
| Journal, ledger, locks | PASS E4 | PASS E4 | — | PARTIAL E1 | NOT_TESTED | PARTIAL E1 (FPC-001) | NOT_TESTED | UNKNOWN |
| FTIE: commit concurrente | FAIL E4 | PASS E4 | — | FAIL E4 | NOT_TESTED | FAIL E4 | NOT_TESTED | UNKNOWN |
| Verificación de commits | PASS E4 | PASS E4 | — | PASS E4 | NOT_TESTED | PASS E4 | NOT_TESTED | UNKNOWN |
| Pipeline de distribución | PASS E4 | PASS E4 | NOT_IMPL | PASS E4 | PASS E4 | PASS E4 | PARTIAL | — |
| Actualización | NOT_TESTED en todas | | | | | | | |

"PASS E4" significa que la suite pasó en `e4a0839` en ese runner; no certifica la plataforma completa.

## Capacidades FTIE por sistema de archivos (baseline)

| Capacidad | ext4/XFS/Btrfs | tmpfs | APFS | NTFS | WSL2 ext4 | WSL2 `/mnt/c` | Docker bind (Desktop) | NFS/SMB |
|---|---|---|---|---|---|---|---|---|
| Rename atómico | SUPPORTED E4 | SUPPORTED | SUPPORTED E4 | DEGRADED E4 [H: EPERM con archivo abierto] | NOT_TESTED | UNKNOWN | UNKNOWN | UNSUPPORTED (ftie-5 §5) |
| `fsync` de archivo | SUPPORTED E1 | No persiste | UNKNOWN (F_FULLFSYNC) | SUPPORTED E1 | NOT_TESTED | UNKNOWN | UNKNOWN | UNSUPPORTED |
| `fsync` de directorio | SUPPORTED E1 | — | SUPPORTED E1 | DEGRADED en silencio (FPC-001) | NOT_TESTED | UNKNOWN | UNKNOWN | UNSUPPORTED |
| Lock por `link()` exclusivo | SUPPORTED E4 | SUPPORTED | SUPPORTED E4 | SUPPORTED E4 | NOT_TESTED | UNKNOWN | UNKNOWN | UNSUPPORTED |
| PID reutilizado / reinicio | SUPPORTED E4 | idem | DEGRADED (falla cerrado) | DEGRADED (falla cerrado) | NOT_TESTED | — | — | — |
| `O_NOFOLLOW` | SUPPORTED | SUPPORTED | SUPPORTED | DEGRADED en silencio | NOT_TESTED | UNKNOWN | — | — |
| Privacidad 0600 | SUPPORTED | SUPPORTED | SUPPORTED | DEGRADED (herencia de ACL) | NOT_TESTED | UNSUPPORTED | UNKNOWN | — |
| Corte de energía | NOT_TESTED [H] | UNSUPPORTED | NOT_TESTED | NOT_TESTED | NOT_TESTED | NOT_TESTED | NOT_TESTED | UNSUPPORTED |

## Dependencias específicas de Linux [O]

| Sitio | Dependencia | Clasificación |
|---|---|---|
| `engine/src/tasks/storage.ts:96-135` | `/proc/sys/kernel/random/boot_id`, `/proc/<pid>/stat` | Adaptador; hoy falla cerrado (degrada la liveness) |
| `engine/src/git.ts:47`, `integrity/environment.ts:105,136`, `integrity/git-io.ts:12` | `/dev/null` en `GIT_CONFIG_GLOBAL` y `core.hooksPath` | Mantener: Git for Windows lo traduce a `NUL` (tests verdes en windows-2025, E4) |
| `policy/src/exec.ts:253` | `process.kill(-pid)` | Ya tiene rama Windows (`taskkill /T /F`) |
| `engine/src/git-hooks.ts:279` | `sh -c 'command -v foker'` | Ya tiene rama Windows (`where`) |
| Modos `0o600`/`0o700` (trust, registry, replay, agent-files, mcp/safety) | Permisos POSIX | Degradan en Windows (FPC-012) |

No hay `bash`, `grep`, `sed` ni similares en el código de ejecución.

## Hallazgos

Esfuerzo en días-persona (d). Confianza A alta, M media.

### P0

- **FPC-001** · Windows · degradación silenciosa de durabilidad y anti-symlink en FTIE. [O]
  `fs.constants.O_NOFOLLOW` y `O_DIRECTORY` no existen en Windows: `x | undefined === x`, y
  `open(dir, O_RDONLY)` falla, se captura y `fsyncDir` vuelve sin hacer nada.
  Sitios: `engine/src/tasks/storage.ts:41-80`, `acquireLock`, `readLockOwner`,
  `engine/src/integrity/evidence.ts:121-131`. Confianza A (mecanismo), M (impacto: NTFS lleva journal de
  metadatos). Diseño de la solución en [fpc-1a.md](fpc-1a.md) §4. FTIE: sí.
- **FPC-002** · L64, MA, W64 · el test `dos worktrees commitean a la vez` falla en `main`
  (`ftie6-git.test.ts:169`). En el baseline la causa no estaba establecida. Diagnóstico en
  [fpc-1a.md](fpc-1a.md) §2.

### P1

- **FPC-003** · macOS, Windows, linux-arm64 · `@foker/core@0.1.3` solo declara la `optionalDependency`
  linux-x64-gnu (`scripts/pack-local.mjs:97`); el README dice lo contrario. Solución: job que ensamble las
  6 plataformas desde los artefactos de `release.yml`. 2 d. Estaba en los pendientes de 0.1.4.
- **FPC-004** · Windows nativo · configuración MCP con `command: "npx"`
  (`integrations/src/adapters/claude-code.ts:48`, `codex.ts:9`, `antigravity.ts:22`, `opencode.ts:34`).
  Hay issues públicos de `spawn npx ENOENT` en Windows; depende de la versión del cliente (M). `.mcp.json`
  está versionado: `cmd /c` rompería Linux y macOS. 1-2 d. Requiere decisión.
- **FPC-006** · Windows arm64 · compila y pasa smoke, pero no está en `napi.targets`,
  `SUPPORTED_PLATFORMS` ni `release-beta.yml`. 0,5 d.
- **FPC-007** · Alpine/musl · sin target; `hostPlatform()` lanza error. Viable [I], sin probar. 2-3 d.

### P2

- **FPC-005** · Windows · `doctor checkHost` usa `execFile` sobre shims `.cmd`
  (`cli/src/commands/doctor.ts:36-44`): falso «no disponible». 0,5 d.
- **FPC-008** · Windows · la allowlist de entorno compara con mayúsculas exactas
  (`policy/src/exec.ts:184`): una variable `Path` se pierde. `policy.ts:26-38` no incluye `PATHEXT`,
  `SystemDrive`, `ComSpec`, `APPDATA`, `LOCALAPPDATA`, `WINDIR`. Confianza M. Política protegida: cambiarla
  invalida aprobaciones (ADR-022). 1 d.
- **FPC-009** · macOS/Windows · sin `start_time` ni `boot_id`: un PID reutilizado deja el lock «vivo»
  (documentado como [L] en ftie-5 §4). 2 d.
- **FPC-010** · Windows · `rename` sobre archivo abierto sin reintentos en `replaceFileDurable` y
  `reclaim`; el store del mapa en Rust sí reintenta. 1 d. FTIE: sí.
- **FPC-011** · Windows · `ftie6-git.test.ts:73-87` espera `100755` tras `chmod` con
  `core.filemode=false`; el producto conserva `100644` correctamente (`snapshot.ts:333-336`). 0,5 d.
- **FPC-012** · Windows · privacidad de `trust.json`, registro y `.foker/authz` depende de la herencia de
  ACL; no se comprueba. 1-2 d.
- **FPC-013** · macOS · semántica de `fsync` (`F_FULLFSYNC`) UNKNOWN. 0,5 d.
- **FPC-015** · proceso · FTIE-6 se integró con CI en rojo. Análisis en [fpc-1a.md](fpc-1a.md) §5.
- **FPC-016** · Windows (desarrollo) · `pnpm build:native` da ETIMEDOUT; el camino real es
  `scripts/build-addon-cargo.mjs`. 0,5 d.

### P3

- **FPC-017** `/dev/null` en la configuración de Git: mantener y documentar.
- **FPC-018** `doctor` sin SO, arquitectura, libc, FS ni capacidades.
- **FPC-019** skills sin capa de plataforma (propuesta: frontmatter `platform:` opcional, sin árboles duplicados).
- **FPC-020** `ssh-keygen` en Windows depende de OpenSSH Client (manejado desde `998e96c`).
- **FPC-021** `.foker/map` es local (en `.gitignore`) y se regenera por máquina.

## Targets precompilados

| Target | Viabilidad | Evidencia |
|---|---|---|
| x86_64-unknown-linux-gnu | Sí (suelo glibc 2.17 con `--use-napi-cross`) | E4 |
| aarch64-unknown-linux-gnu | Sí | E4 |
| x86_64 / aarch64-unknown-linux-musl | Probable [I] | E0 |
| x86_64-pc-windows-msvc | Sí (`cargo` directo) | E4 |
| aarch64-pc-windows-msvc | Sí | E4 (smoke) |
| x86_64-apple-darwin | Sí | E4 (smoke) |
| aarch64-apple-darwin | Sí | E4 |

## Arquitectura

Se comparan A (parches puntuales), B (`packages/platform` con adaptadores por SO) y C (híbrida). Hay unos
15 sitios con rama de plataforma en 10 archivos, casi todos con APIs portables. **Recomendación: C**, un
módulo `platform` pequeño dentro de los paquetes existentes (capacidades, entorno sin distinguir
mayúsculas en win32, resolución de ejecutables compartida, identidad de proceso) y funciones nativas solo
donde Node no llega. Decisión registrada en [README.md](README.md).

## Distribución, CI y costes

- npm con un paquete por plataforma y `optionalDependencies` (patrón de SWC, Biome, esbuild). Binarios
  independientes: aplazado.
- CI propuesto: PR (lo actual, con checks obligatorios), nightly (macos-15-intel, windows-11-arm, Node
  24/26, musl, FTIE repetido, instalación limpia), release (6 targets + e2e + publicación OIDC).
- Costes: 0 $ con el repositorio público. Si fuera privado, unos 36-110 $/mes en PR (100 runs) y unos
  38 $/mes en nightly, con tarifas de terceros no confirmadas en la página oficial [H].

## Roadmap propuesto en FPC-0

| Incremento | Objetivo | Prioridad |
|---|---|---|
| FPC-1 | CI verde en 4 SO (FPC-011, FPC-015); FPC-002 como tarea FTIE | MUST |
| FPC-2 | Capacidades FTIE explícitas, Windows sin degradación silenciosa (FPC-001, 010, 013, 009) | MUST |
| FPC-3 | Distribución nativa de 6 targets (FPC-003, 006) | MUST |
| FPC-4 | Procesos, entorno y shims; MCP en Windows (FPC-008, 004, 005) | MUST/SHOULD |
| FPC-5 | `doctor` de plataforma (FPC-018, 012) | SHOULD |
| FPC-6 | Nightly ampliado, musl, e2e de actualización | SHOULD |
| FPC-7 | Benchmarks multiplataforma, skills por plataforma, certificación | DEFER |

Camino crítico estimado: 12-16 días-persona. Rutas y FS (FPC-1 original) ya estaban resueltos en
`crates/foker-map/src/path.rs` (E4).

## Dependencias con FTIE y FSDE

FPC-001, 009, 010 y 012 tocan garantías: requieren autorización y encajan en FTIE-7. FPC-002 resultó ser
un defecto del motor FTIE ([fpc-1a.md](fpc-1a.md)). No hay cambios de mapa, contexto ni ranking: no aplica
`bench:selfdev`.

## Limitaciones

- Sin ejecución local en macOS ni Windows; Windows Server, Fedora, Alpine y WSL2 no observados.
- FPC-004 y FPC-008 con confianza media; tarifas de CI de terceros.
- No se revisaron licencias transitivas ni tamaño de distribución.
- No se usó el Project Map (CLI sin compilar en el worktree de la auditoría).

## Fuentes externas (consulta 2026-12-11)

- GitHub: [cambios de precios de Actions 2026](https://resources.github.com/actions/2026-pricing-changes-for-github-actions/),
  [runner pricing](https://docs.github.com/en/enterprise-cloud@latest/billing/reference/actions-runner-pricing),
  [tracker de terceros](https://dev.to/kalemi/github-actions-pricing-changes-in-2026-4g0j) (no oficial).
- Claude Code y `cmd /c` en Windows: [issue 9594](https://claudeissues.com/issue/9594-windows-mcp-servers-using-npx-require-cmd-c-wrapper),
  [issue 52630](https://claudeissues.com/issue/52630-docs-mcp-docs-still-describe-cmd-c-as-a-windows-config-requirement) (comunidad).
- libuv: [documentación de fs](https://docs.libuv.org/en/v1.x/fs.html) (no menciona `F_FULLFSYNC`),
  [espejo de `fs.c`](https://fuchsia.googlesource.com/third_party/cmake/+/4a9e2a15720fb1ddf1fadff07aec9c33b764c1ae/Utilities/cmlibuv/src/unix/fs.c) (no es la rama principal).
- Apple: [durabilidad de `rename` en APFS](https://developer.apple.com/forums/thread/849633) (foro).
