# Foker Attribution

Foker Attribution identifica los proyectos construidos con Foker y ayuda a que otras personas
descubran el framework. Añade, según la configuración:

- un badge **Built with Foker** en el README, dentro de una sección administrada;
- un archivo `FOKER.md` con la atribución;
- metadatos `foker` en `package.json` (proyectos Node.js);
- `.foker/project.json`, que identifica el proyecto como administrado por Foker y guarda la
  configuración.

No depende de servicios externos ni transmite datos. Decisión de arquitectura:
[ADR-046](adr/ADR-046-foker-attribution.md).

## Instalación

```bash
foker attribution preview
foker attribution install
foker attribution status
```

- `foker init --template …` y `foker autofoker` la aplican solos al crear el proyecto.
- En un repositorio que ya existía, `foker init` pregunta. Sin terminal interactiva no cambia nada:
  usa `foker attribution install`.
- En Claude Code y OpenCode: `/foker attribution install`.

| Acción | Qué hace |
| --- | --- |
| `install` | Instala los elementos habilitados. Repetirla no cambia nada. `--create-readme` crea README.md si falta. |
| `status` (por defecto) | Estado de cada elemento, origen de la configuración y telemetría. |
| `update` | Regenera lo que Foker generó y quedó desactualizado. No crea elementos nuevos. |
| `preview [install\|update\|remove]` | Lista los archivos que se crearían, modificarían o eliminarían. No escribe. |
| `verify` | Comprueba archivos y metadatos. Sale con 1 si algo falta, está desactualizado o es inválido. |
| `remove` | Quita solo lo que administra Foker y desactiva la atribución en el proyecto. |
| `config` | Muestra la configuración efectiva o la cambia con `--set`, `--enable`, `--disable` y `--global`. |

Ejemplo de salida:

```text
Foker Attribution
[OK] Proyecto detectado: demo (node, README.md)
[OK] Badge en README (README.md): instalado
[OK] FOKER.md (FOKER.md): generado
[OK] Metadatos del proyecto (package.json): instalado
[OK] Configuración (.foker/project.json): creado
Atribución instalada.
```

## Cómo funciona

### README

La sección va entre dos marcadores:

```md
# Mi proyecto
<!-- FOKER_ATTRIBUTION_START -->
[![Built with Foker](https://img.shields.io/badge/Built%20with%20Foker-8A2BE2?style=for-the-badge)](https://github.com/Luis000923/Foker)
<!-- FOKER_ATTRIBUTION_END -->

Descripción…
```

- Foker solo modifica lo que hay entre los marcadores.
- Se inserta tras el título H1, al principio o al final (`readme.position`).
- No añade líneas fuera de los marcadores: al quitarla, el README queda byte a byte como estaba
  (fines de línea CRLF y BOM incluidos).
- Los marcadores dentro de bloques de código no cuentan.
- Marcadores incompletos o duplicados son un conflicto que se corrige a mano.
- Si el README ya enlaza a Foker fuera de la sección, no se añade un segundo badge.
- Sin README no se crea uno salvo que lo pidas: `--create-readme` o `readme.create: true`.
- El badge lo sirve shields.io al navegador de quien lee el README. Foker no hace ninguna petición.

### FOKER.md

Contiene el texto oficial y puedes editarlo:

- Si lo editas, Foker conserva tu versión.
- Un `FOKER.md` que Foker no generó no se sobrescribe sin `--force` o confirmación.
- Si el proyecto tiene `foker.md` (la especificación de Foker), FOKER.md se escribe en
  `docs/FOKER.md`. En macOS y Windows los dos nombres serían el mismo archivo.

### package.json

Foker añade este miembro al final del objeto:

```json
"foker": {
  "framework": true,
  "name": "Foker",
  "repository": "https://github.com/Luis000923/Foker",
  "attribution": "Built with Foker"
}
```

- Se respetan la sangría y el fin de línea del archivo.
- Dependencias, scripts y versiones no cambian.
- Unos metadatos `foker` que ya existían se conservan (`--force` los reemplaza).
- Sin `package.json` el elemento «no aplica»: Foker no crea archivos de otros ecosistemas.

### Cambios manuales

`.foker/project.json` guarda en `managed` la huella de lo último que escribió Foker. Con ella:

- **desactualizado**: lo generó Foker y cambió la configuración. `update` lo regenera.
- **con cambios manuales**: alguien lo editó. `update` e `install` no lo pisan sin `--force`.
  `remove` pide confirmación; sin terminal interactiva sale con código 6.

## `.foker/project.json`

```json
{
  "schemaVersion": 1,
  "framework": "Foker",
  "frameworkRepository": "https://github.com/Luis000923/Foker",
  "attribution": {
    "enabled": true,
    "badge": true,
    "markdownFile": true,
    "metadata": true
  },
  "managed": {
    "FOKER.md": "sha256:…",
    "README.md": "sha256:…",
    "package.json#foker": "sha256:…"
  }
}
```

- Es la fuente principal de la configuración y se versiona.
- `foker init` escribe en `.gitignore` las reglas `.foker/*` y `!.foker/project.json`: el resto de
  `.foker/` sigue siendo estado local.
- En proyectos antiguos con la regla `.foker/`, `status` y `verify` avisan de que `project.json` no se
  versionará y muestran la corrección.
- No contiene datos personales, credenciales ni rutas absolutas.
- Claves desconocidas de primer nivel se conservan al reescribirlo (extensiones futuras).
- Esquema: `foker-project/v1` en `@foker/schemas`.

## Personalización

Cada elemento acepta `true`/`false` o un objeto.

| Clave | Por defecto | Valores |
| --- | --- | --- |
| `enabled` | `true` | Desactiva toda la atribución. |
| `repository` | `https://github.com/Luis000923/Foker` | Enlace `https://` del badge y de FOKER.md. |
| `badge.enabled` | `true` | `false`: el README lleva un enlace de texto en lugar del badge. |
| `badge.label` | `Built with Foker` | Texto del badge (p. ej. `Powered by Foker`). |
| `badge.color` | `8A2BE2` | Hexadecimal sin `#` o color de shields.io. |
| `badge.style` | `for-the-badge` | `flat`, `flat-square`, `plastic`, `for-the-badge`, `social`. |
| `readme.enabled` | `true` | `false`: no se toca el README. |
| `readme.position` | `after-title` | `after-title`, `top`, `bottom`. |
| `readme.create` | `false` | Crea README.md si no existe. |
| `markdownFile.enabled` | `true` | `false`: sin FOKER.md (`fokerFile` es sinónimo). |
| `markdownFile.path` | `FOKER.md` | Ruta relativa `.md` dentro del proyecto. |
| `markdownFile.template` | — | Plantilla `.md` del proyecto con `{{label}}`, `{{repository}}` y `{{badge}}`. |
| `metadata.enabled` | `true` | `false`: sin metadatos en package.json. |
| `telemetry.enabled` | `false` | Reservado: esta versión no transmite datos y solo admite `false`. |

```bash
foker attribution config --set badge.label="Powered by Foker" --set badge.style=flat
foker attribution config --set markdownFile.template=docs/foker-template.md
foker attribution update
```

### Configuración global

- Ruta: `$XDG_CONFIG_HOME/foker/attribution.json`, o `%APPDATA%\foker\attribution.json` en Windows.
- Tiene la misma forma que el bloque `attribution`.
- Edítala con `foker attribution config --global --set …`.
- La local tiene prioridad. `install` copia la configuración efectiva en `project.json`, para que
  todo el equipo genere lo mismo aunque cada persona tenga otra configuración global.

## Desactivar y eliminar

```bash
foker attribution config --disable
foker attribution config --global --disable
foker attribution remove
foker attribution install --enable
```

- `config --disable` desactiva la atribución en este proyecto. Con `--global` la desactiva en los
  proyectos nuevos.
- `remove` quita la sección del README, FOKER.md y los metadatos, y deja `enabled: false`.
- `install --enable` vuelve a instalarla.

Con la atribución desactivada, `init` y Autofoker no escriben nada. `foker init --skip-attribution` y
`foker autofoker --skip-attribution` la omiten una vez.

## Integración con Autofoker

- `foker autofoker` aplica la atribución al crear el plan (`--plan`, modo guiado y `--full`).
- Si el directorio ya tenía README o package.json sin `.foker/project.json`, pregunta en terminal
  interactiva. Sin ella no la aplica.
- El resultado aparece en `data.attribution` de la salida JSON.

## Extender el sistema

- **Otros ecosistemas.** Implementa `MetadataAdapter` (`read`, `desired`, `set`, `remove`) en
  `packages/engine/src/attribution/index.ts` y añádelo a `METADATA_ADAPTERS`. Ejemplos:
  `pyproject.toml` con `[tool.foker]`, `Cargo.toml` con `[package.metadata.foker]`.
- **Nuevas claves de `project.json`.** Añádelas al esquema `foker-project`. Las de primer nivel se
  conservan aunque una versión anterior no las conozca.
- **Ecosystem Registry.** `ecosystemRecord(plan)` construye en local el registro que una integración
  futura podría publicar mediante `EcosystemRegistry`. No hay ninguna implementación de red. Publicar
  exigirá consentimiento explícito y un ADR propio.
