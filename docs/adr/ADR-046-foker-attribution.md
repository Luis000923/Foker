# ADR-046 · Foker Attribution

- **Estado**: Aceptada (encargo de la persona, 2026-12-08)
- **Relacionada**: ADR-042 (escritura atómica de documentos), ADR-043 (Autofoker), ADR-044 (Developer
  Commands), ADR-045 (Git Commit Sanitizer).
- **Guía**: [docs/attribution.md](../attribution.md)

## Contexto

La persona quiere que los proyectos creados con Foker se identifiquen como tales: un badge
«Built with Foker» en el README, un archivo `FOKER.md`, metadatos en `package.json` y un archivo de
proyecto. La atribución debe ser configurable, idempotente y reversible. No debe depender de
servicios externos ni transmitir datos.

Auditoría previa:

- Configuración de proyecto en `foker.config.yaml`. Confianza global en
  `$XDG_CONFIG_HOME/foker/trust.json` (`%APPDATA%` en Windows).
- `foker init` crea proyectos (también desde la plantilla `nextjs-turbo`). `foker autofoker` planifica
  proyectos nuevos.
- `foker dev` no crea proyectos.
- Escritura atómica en `writeFileAtomic` (engine). Esquemas JSON con tipos generados en
  `@foker/schemas`.
- `.foker/` es estado local y `init`/`doctor` lo ignoraban entero.

## Decisión

### 1. Núcleo en `@foker/engine` (`src/attribution/`)

- `settings.ts`: identidad oficial, valores por defecto y resolución por capas (defecto < global <
  local). También lectura validada de la configuración global y de `.foker/project.json`.
- `render.ts`: funciones puras:
  - badge de shields.io;
  - sección del README entre `<!-- FOKER_ATTRIBUTION_START -->` y `<!-- FOKER_ATTRIBUTION_END -->`;
  - contenido de FOKER.md;
  - edición textual de un miembro de primer nivel de un JSON.
- `index.ts`: análisis y aplicación:
  - `planAttribution` calcula qué haría install, update, remove o status sin escribir. Es la base de
    preview, status y verify.
  - `applyAttribution` aplica un plan.
  - `verifyAttribution` comprueba el resultado.
- `ecosystem.ts`: solo el contrato del futuro Ecosystem Registry (§6).

La CLI no duplica lógica: `foker attribution` y la integración del ciclo de vida usan estas funciones.

### 2. `.foker/project.json` (esquema `foker-project/v1`) es la fuente principal

- Contiene `schemaVersion`, `framework`, `frameworkRepository`, `attribution` y `managed`.
- `managed` guarda la huella sha256 de lo último que escribió Foker en cada elemento. Así se distingue
  «la configuración cambió» (`outdated`, se regenera) de «alguien lo editó» (`modified`, no se toca
  sin `--force` o confirmación).
- Las claves desconocidas de primer nivel se conservan: es la vía de extensión. Un cambio
  incompatible sube `schemaVersion`; una versión de Foker más antigua rechaza la nueva con un mensaje
  claro.
- `install` congela en el proyecto la configuración efectiva. Así, colaboradores con configuraciones
  globales distintas generan el mismo contenido. La configuración global
  (`<config>/foker/attribution.json`, mismo esquema que `attribution`) funciona como valores por
  defecto para proyectos nuevos.

### 3. Conflictos con la arquitectura actual y su resolución

- **`.foker/` ignorado por Git.** `project.json` debe versionarse.
  - `init`, `doctor --fix` y la plantilla escriben ahora `.foker/*` y `!.foker/project.json`. El estado
    local sigue ignorado.
  - En repositorios antiguos con `.foker/`, Foker no reescribe el `.gitignore`. `status`, `install` y
    `verify` avisan con la corrección exacta.
- **`FOKER.md` frente a `foker.md`.**
  - `foker.md` es la especificación del proyecto (FOKER-SPEC §15.1) y la plantilla la incluye.
  - En macOS y Windows (sistemas de archivos sin distinción de mayúsculas) ambos nombres son el mismo
    archivo. Escribir `FOKER.md` destruiría la especificación.
  - Si existe un archivo cuyo nombre solo difiere en mayúsculas, se usa `docs/FOKER.md` y se registra
    en `project.json`. Una ruta configurada a mano que choque es un conflicto (no se escribe).
- **Nombres de configuración.** El encargo usa `markdownFile` en `project.json` y `fokerFile` en el
  ejemplo de configuración. Ambos se aceptan como sinónimos, pero no los dos a la vez. Foker escribe
  `markdownFile`.
- **Telemetría.** Esta versión no la implementa: el esquema solo admite `telemetry.enabled: false`. No
  se ofrece una opción que no haga nada.
- **`/foker`** enrutaba todo a `foker dev`. Ahora `attribution` y `git-sanitizer` se ejecutan como
  herramientas nativas (`foker attribution …`).

### 4. Seguridad de archivos

- Solo se escribe dentro de la raíz:
  - `normalizePath`;
  - nunca a través de enlaces simbólicos;
  - rutas configuradas validadas por esquema (sin `..` ni absolutas).
- La escritura es atómica. Se conserva el modo del archivo. Un archivo de solo lectura no se modifica.
- Cada elemento falla por separado con diagnóstico. `project.json` solo registra lo que se aplicó de
  verdad.
- El README se edita línea a línea:
  - se conservan BOM y el fin de línea de cada línea;
  - los marcadores dentro de bloques de código no cuentan;
  - la inserción no añade líneas fuera de los marcadores, así que quitarla devuelve el archivo byte a
    byte. Un comentario HTML puede interrumpir un párrafo en CommonMark.
- La sección se coloca tras el bloque del título H1 (ATX, setext o `<h1>`), al principio o al final.
- `package.json` se edita como texto: se añade o quita el miembro `foker` respetando sangría y fin de
  línea. El resultado se compara con el objeto esperado antes de escribir. Dependencias, scripts y
  versiones quedan intactos por construcción.
- Ya existentes y no administrados (no se tocan):
  - un README que ya enlaza a Foker no recibe un segundo badge;
  - un `FOKER.md` ajeno no se sobrescribe sin `--force` o confirmación;
  - metadatos `foker` ajenos se conservan.
- El único comando externo es `git check-ignore -q -- .foker/project.json` (argumentos fijos, con
  timeout).

### 5. Ciclo de vida

- `foker init --template` (proyecto creado por Foker): aplica la atribución configurada.
- `foker init` en un repositorio existente: pregunta en TTY y sin TTY no cambia nada. No se asume que
  cualquier proyecto abierto se creó con Foker.
- `foker autofoker` (incluido `--full` y `--plan`): aplica la atribución al crear el plan. Si el
  directorio ya tenía README o package.json sin `project.json`, pregunta en TTY; sin TTY no la aplica.
- Con la atribución desactivada (local o global) nada automático escribe.
- `remove` deja `attribution.enabled: false` para que el ciclo de vida no la reinstale. Un `install`
  explícito la reactiva con `--enable` o confirmación.
- `foker dev` no crea proyectos, así que no aplica atribución. `/foker attribution …` es la
  incorporación manual desde los agentes.

### 6. Ecosystem Registry (futuro)

- Solo hay interfaces: `EcosystemRecord`, `EcosystemRegistry.publish` y `ecosystemRecord(plan)`.
- El registro se construye en local, sin nombres, rutas ni datos personales.
- No se incluye ni registra ninguna implementación de red.
- Una integración futura exigirá consentimiento explícito, su propio ADR y su propia opción de
  configuración. `telemetry` sigue fijada a `false`.

## Consecuencias

- Los proyectos nuevos de Foker se identifican sin intervención. Los existentes solo con
  consentimiento.
- El badge lo sirve shields.io al navegador de quien lee el README. Foker no hace ninguna petición.
- Nuevos adaptadores de metadatos implementan `MetadataAdapter` (`read`, `desired`, `set`, `remove`) y
  se añaden a `METADATA_ADAPTERS`. Ejemplos: `pyproject.toml` (`[tool.foker]`) y `Cargo.toml`
  (`[package.metadata.foker]`).
- `docs/cli.md` y los tipos de `@foker/schemas` se regeneran.
