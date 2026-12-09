# Git Commit Sanitizer

Elimina las menciones internas de agentes (`@claude`, `@codex`, `@devin`, `@opencode`,
`@antigravity`, `@foker`) de los mensajes de commit antes de que Git los registre. Decisión:
[ADR-045](adr/ADR-045-git-commit-sanitizer.md).

## Instalación

`foker init` instala los hooks si la raíz es un repositorio Git. En un repositorio ya inicializado:

```bash
foker git-sanitizer install
foker git-sanitizer status
```

| Acción | Efecto |
|---|---|
| `install` | Instala o actualiza el bloque de Foker en `prepare-commit-msg` y `commit-msg` |
| `uninstall` | Quita solo el bloque de Foker; los hooks ajenos quedan como estaban |
| `status` | Configuración, estado de cada hook, gestor detectado y ejecutable que usará el hook |
| `test [mensaje]` | Muestra el antes y el después sin crear commits; sin mensaje comprueba los ejemplos |
| `test --path <archivo>` | Igual, leyendo el mensaje de un archivo |
| `test --limit N` | Informa qué commits recientes tienen menciones (no reescribe el historial) |
| `config` | Muestra la configuración efectiva; con flags la modifica en `foker.config.yaml` |

`--dry-run` muestra lo que haría `install`, `uninstall` o `config` sin escribir.

## Cómo funciona

1. `prepare-commit-msg` limpia el mensaje antes de abrir el editor. Cubre `git commit -m`, `-F` y
   los commits de agentes.
2. `commit-msg` limpia otra vez lo que el editor, el IDE o el agente haya escrito. Si aún quedaran
   menciones, rechaza el commit.
3. Si algo falla (Foker ausente, configuración inválida, mensaje no UTF-8), el mensaje queda intacto,
   el commit sigue y el hook explica el motivo por stderr.

El hook busca la CLI en este orden: `FOKER_BIN`, `node_modules/.bin/foker` del repositorio y `foker`
en el `PATH`. `FOKER_SANITIZER_SKIP=1 git commit …` omite la limpieza una vez.

### Hooks existentes

- **Hook propio en shell**: Foker inserta un bloque delimitado tras el shebang. Tu hook sigue
  ejecutándose y recibe el mensaje ya limpio.
- **husky** (`core.hooksPath=.husky/_`): el bloque va en `.husky/<hook>`, junto a tus comandos.
- **lefthook, pre-commit, simple-git-hooks**: se compone igual, pero regeneran sus scripts. Ejecuta
  `foker git-sanitizer install` después de reinstalarlos.
- **Hook en otro lenguaje, binario o enlace simbólico**: no se toca. Añade a mano
  `foker git-sanitizer hook commit-msg "$1"`.

## Configuración

```yaml
commit_sanitizer:
  enabled: true
  agents: [claude, codex, devin, opencode, antigravity, foker]
  cleanup:
    remove_agent_mentions: true
    remove_empty_lines: true
    normalize_whitespace: true
    preserve_commit_body: true
    preserve_conventional_commits: true
```

`agents` sustituye a la lista por defecto. `preserve_commit_body` y `preserve_conventional_commits`
son garantías fijas: solo admiten `true`.

```bash
foker git-sanitizer config --add-agent mybot
foker git-sanitizer config --remove-agent foker
foker git-sanitizer config --rule remove_empty_lines=false
foker git-sanitizer config --disable
```

## Qué se elimina y qué no

| Se elimina | Se conserva |
|---|---|
| `@claude`, `@Codex` (sin distinguir mayúsculas) | `dev@claude.ai` (correo) |
| `@claude @codex` en una línea propia | `https://example.com/@codex` (URL) |
| `(@claude, @codex)` | `` `@devin` `` (código) |
| `cc: @opencode` | `@foker/core` (paquete con ámbito) |
| `Reviewed-by: @codex` (trailer vacío tras limpiar) | `@codex.dev`, `@claude-code`, `@claude's` |
| | `Co-Authored-By: Claude <noreply@anthropic.com>` |
| | `feat(scope)!:`, `Closes #42`, trailers con contenido |
| | Todo lo que hay bajo `# --- >8 ---` (`git commit -v`) |

## Ejemplos

Antes:

```
feat(auth): add JWT authentication

@claude @codex
Implemented authentication middleware and token validation.
```

Después:

```
feat(auth): add JWT authentication

Implemented authentication middleware and token validation.
```

Antes:

```
feat(api): implement user endpoints

@claude
@codex

Added CRUD endpoints for user management.
Closes #42
```

Después:

```
feat(api): implement user endpoints

Added CRUD endpoints for user management.
Closes #42
```

Antes:

```
fix(database): resolve connection timeout

Implemented connection pooling.
@devin
```

Después:

```
fix(database): resolve connection timeout

Implemented connection pooling.
```

## Límites

- No reescribe commits anteriores ni cambia autor, fecha, staging o archivos.
- Los commits que omiten hooks (`git commit --no-verify`) no se limpian.
- Una mención en medio de una frase se quita junto con su espacio: `Thanks to @claude for review`
  queda como `Thanks to for review`. Revisa el mensaje con `test` si te importa la redacción.
