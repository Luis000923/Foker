# ADR-045 · Git Commit Sanitizer

- **Estado**: Aceptada (encargo de la persona, 2026-12-08)
- **Relacionada**: ADR-001 (Foker no ejecuta el LLM), ADR-044 (Developer Commands).
- **Guía**: [docs/git-sanitizer.md](../git-sanitizer.md)

## Contexto

Los agentes (Claude Code, Codex, Devin, OpenCode, Antigravity) a veces dejan menciones internas
(`@claude`, `@codex`…) en los mensajes de commit. La persona quiere que Git registre solo un mensaje
limpio, sin depender del proveedor ni del formato que use cada agente.

Auditoría previa: Foker no tenía hooks de Git. La configuración vive en `foker.config.yaml`
(esquema `foker-config/v1`), la CLI agrupa subacciones bajo un comando (`foker dev`, `foker skill`) y
`foker init` ya instala lo necesario en el repositorio.

## Decisión

1. Motor de limpieza puro en `@foker/policy` (`sanitizeCommitMessage`, `findAgentMentions`). Lo
   reexporta `@foker/engine`. No lee ni escribe disco.
2. Detección estricta de `@nombre` sobre una lista configurable (`commit_sanitizer.agents`). No se
   tocan correos, URLs, `<…>`, código entre comillas invertidas, paquetes con ámbito, dominios,
   identificadores más largos, posesivos ni citas. El prefijo Conventional Commits del título y todo lo
   que hay bajo la línea de tijeras de `git commit -v` quedan intactos. Las líneas sin menciones no
   cambian.
3. Dos hooks: `prepare-commit-msg` limpia antes del editor (cubre `git commit -m`); `commit-msg`
   limpia otra vez tras el editor, el IDE o el agente y rechaza el commit (salida 1) solo si quedan
   menciones. Un fallo propio (config inválida, foker ausente, codificación no UTF-8) nunca bloquea ni
   corrompe: el mensaje queda intacto y se informa por stderr.
4. Instalador en `@foker/engine` (`installHooks`, `uninstallHooks`, `hooksStatus`):
   - usa `git rev-parse --git-path hooks` (respeta `core.hooksPath` y worktrees);
   - con husky instala en `.husky/<hook>`, nunca en `.husky/_`;
   - compone con hooks ajenos en shell insertando un bloque delimitado tras el shebang;
   - no toca hooks en otros lenguajes, binarios ni enlaces simbólicos;
   - la desinstalación deja los hooks ajenos byte a byte como estaban.
5. El script del hook es POSIX `sh` (Linux, macOS, Git Bash, WSL) y busca la CLI en `FOKER_BIN`,
   `node_modules/.bin/foker` o el `PATH`. `FOKER_SANITIZER_SKIP=1` omite la limpieza una vez.
6. CLI `foker git-sanitizer install|uninstall|status|test|config|hook`. En los anfitriones se invoca
   como `/foker git-sanitizer …` a través de la CLI. `foker init` instala los hooks si la raíz es un
   repositorio Git (`--skip-git-hooks` lo evita).

## Consecuencias

- El historial existente no se reescribe: `test --limit N` solo informa.
- Autor, fecha, staging y archivos del commit no cambian: solo se reescribe el archivo de mensaje que
  Git pasa al hook, de forma atómica.
- Los gestores que regeneran hooks (lefthook, pre-commit, simple-git-hooks) pueden quitar el bloque;
  `status` lo detecta y `install` lo restaura.
- Commits sin hooks (`--no-verify`, herramientas que no ejecutan hooks) no se limpian.
