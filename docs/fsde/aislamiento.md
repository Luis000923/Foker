# FSDE · Aislamiento del Project Map por checkout

El mapa persistente pertenece al directorio desde el que se abre el motor. Su descubridor recorre las fuentes bajo ese directorio y puede incluir otros checkouts situados dentro de él. En el bootstrap, cuatro de las siete rutas seleccionadas por una consulta procedían de otro worktree. La regla `/.claude/worktrees/` corrigió ese caso concreto. La cuenta histórica fue **318 − 175 + 2 = 145** archivos, tras retirar las 175 fuentes ajenas y añadir dos archivos indexables. [Checkpoint del bootstrap](bootstrap.md)

## Reproducción

Desde la raíz con el CLI y el addon compilados, ejecutar `node scripts/fsde-isolation.mjs`. Se necesita Git con soporte de `--path-format=absolute` y un sistema de archivos con enlaces simbólicos. La sonda crea un repositorio principal, un worktree enlazado mediante `git worktree add`, otro repo anidado y un submódulo con origen local. Ejecuta cada invocación de Foker en un proceso nuevo y elimina el directorio temporal al finalizar. La salida JSON contiene las rutas y los estados comprobados. Ejecución observada en Linux con Git 2.56.1, Node 22.23.2 y Foker 0.1.2. [Sonda](../../scripts/fsde-isolation.mjs)

| Condición | Observación |
|---|---|
| Mapa principal sin exclusiones de checkouts | Cinco entradas. Junto a `base.ts` y su alias entraron `checkout/base.ts`, `anidado/hijo.ts` y `modulo/sub.ts`. |
| Archivo ignorado y enlaces simbólicos | Se omitió `omitido.ts`. Entró `alias.ts`, enlace a un archivo regular interno. Se omitieron los enlaces a archivo externo y roto con diagnóstico `FKR-MAP-103`. El enlace al directorio exterior tampoco aportó fuentes. |
| Mapa del worktree enlazado | Su propio `.foker/project-map.json` contenía únicamente `base.ts`. Guardarlo conservó el hash del mapa principal. |
| Añadir las tres rutas a `.gitignore` tras guardar | `map --check` salió con 1 y el mapa guardado conservó cinco entradas. `map` lo dejó en dos y el siguiente `--check` salió con 0. |
| Cambiar a una rama, añadir `rama.ts` y modificar `base.ts` | `--check` salió con 1. Tras refrescar, aparecieron tres entradas y cambió el hash individual de `base.ts`. |
| Pasar de esa rama a HEAD desligado en el mismo commit | `--check` salió con 0. El nombre de rama puede cambiar aunque el contenido indexado siga vigente. |
| Hacer checkout del commit inicial del ensayo de ramas | `--check` salió con 1. Al refrescar, desapareció `rama.ts`, se recuperó el hash de contenido del mapa de dos entradas y ambos checkouts pasaron su propio `--check`. |

## Causa en la implementación

El CLI abre el motor con `ctx.cwd` y `map --check` compara el hash previo con el obtenido al refrescar en modo lectura. El descubridor respeta los `.gitignore` del árbol y poda los directorios llamados `.git`, `.foker` o `node_modules`. Saltarse el directorio administrativo `.git` de un repo hijo deja sus fuentes como candidatas. Lo mismo ocurre cuando `.git` es un archivo que apunta a los metadatos de un worktree o submódulo. El descubridor comprueba por separado el destino de enlaces de archivo seleccionados. [CLI map, líneas 22–56](../../packages/cli/src/commands/map.ts) · [Descubrimiento, líneas 16, 177–192 y 252–265](../../crates/foker-map/src/discover.rs)

Las rutas del mapa, del lock y de la caché de parseo cuelgan de `.foker/` en cada raíz. Para detectar cambios el motor coteja rutas, tamaños y tiempos de modificación. El parseo puede reutilizar una entrada por tamaño y mtime o por hash de contenido. `map --full` vacía la caché de parseo antes de reconstruir. La sonda ejercita cambios ordinarios de Git, archivos y reglas de exclusión. La concurrencia, los cambios con metadatos idénticos y la reubicación física de un checkout quedan sin medir. [Persistencia, líneas 24–30](../../crates/foker-map/src/store.rs) · [Refresco y detección, líneas 194–222 y 295–324](../../crates/foker-map/src/engine.rs) · [Reutilización, líneas 195–217](../../crates/foker-map/src/build.rs)

## Identidad e invalidación propuestas

Obtener los tres componentes en cada raíz de trabajo con `git rev-parse --path-format=absolute --git-dir --git-common-dir --show-toplevel`. Git resuelve el directorio administrativo específico del checkout, el directorio administrativo compartido del repositorio y la raíz de trabajo, en ese orden. En el ensayo, los dos worktrees compartieron `principal/.git`, y solo el enlazado obtuvo `principal/.git/worktrees/checkout` como directorio específico. El submódulo obtuvo `principal/.git/modules/modulo` como directorio específico y común. Las rutas de la salida se muestran relativas al temporal para facilitar la comparación. [git-rev-parse](https://git-scm.com/docs/git-rev-parse#Documentation/git-rev-parse.txt---path-formatabsoluterelative) · [git-worktree, DETAILS](https://git-scm.com/docs/git-worktree#_details)

- **Repositorio y checkout.** Usar la ruta canónica de `--git-common-dir` para agrupar worktrees locales del mismo repositorio. Identificar cada checkout por su `--git-dir` y `--show-toplevel`. Si el usuario abre un subdirectorio, conservar además la raíz solicitada como límite de alcance. Una ruta absoluta identifica esta instalación local y puede cambiar tras un traslado.
- **Descubrimiento.** En la raíz solicitada permitir el checkout activo. En un descendiente con metadatos Git válidos y raíz distinta, podar el árbol por defecto. Tratar la incorporación de submódulos como opción expresa. Los proyectos sin Git pueden conservar el alcance por raíz canónica. Mantener las comprobaciones de rutas, secretos y enlaces antes de consumir fuentes.
- **Vigencia.** Registrar el commit observado, la configuración de selección y las versiones del extractor y esquema junto a la identidad. Revalidar el conjunto de fuentes y sus contenidos al cambiar de revisión, exclusiones o archivos locales, incluidos los no versionados. Una rama puede moverse y HEAD puede quedar desligado. El nombre de rama por sí solo no identifica el estado del disco.
- **Estado derivado.** Al cambiar la identidad del checkout o la raíz solicitada, regenerar mapa y selección de contexto en ese ámbito. Una caché de parseo compartida en el futuro requeriría claves por contenido y versión del extractor. Mantener locales por checkout las rutas, aristas y referencias de tareas. Esta sonda mide mapas guardados por el CLI. Las sesiones MCP largas, las tareas, la memoria y los clientes externos requieren comprobaciones propias.

Checkpoint de auditoría en `44890f8ae627c36479c550a3ac15e4427e8442b2`, tarea local `tsk_01M9BYWDT08Z3JT42EG175R9E8`. La corrección general de descubrimiento queda pendiente de una decisión de implementación sobre repositorios anidados y submódulos.

La sonda y la comprobación de sintaxis pasaron. El registro local de la tarea sigue en `RUNNING`: `task submit` devolvió `FKR-VAL-001` porque el checkout carece del perfil de validación `default`. El cierre del registro requiere un perfil configurado.

## Conclusión de causa raíz (sesión 3, 2026-12-08)

**La regla de `.gitignore` corrige el caso, no la causa.** `discover()` construye el `WalkBuilder` con un
`filter_entry` que solo poda directorios *llamados* `.git`, `.foker` o `node_modules`
([discover.rs, líneas 16 y 186–190](../../crates/foker-map/src/discover.rs#L186)). Un directorio que
*contiene* una entrada `.git` (directorio en un repo anidado, archivo en un worktree enlazado o submódulo)
se recorre como si fuera parte del checkout. Además `git_exclude(false)` ignora `.git/info/exclude`.

**Mecanismo nativo verificado.** En el mismo escenario (worktree enlazado, repo anidado y carpeta normal),
`git ls-files -co --exclude-standard` devuelve `anidado/` y `checkout/` como entradas opacas sin descender
y sí lista `sub/s.ts`. Git ya define la frontera: un descendiente con `.git` propio es otro repositorio.
Basta replicar esa regla en `filter_entry` (podar si `<dir>/.git` existe, sin seguir enlaces); no hace
falta un índice global ni una identidad nueva para el descubrimiento.

**318 → 145.** 318 − 175 ajenos = 143 del checkout; el incremento añadió 2 archivos indexables. Las cifras
no se contradicen: 175 es lo que sobraba, no lo que quedó. Este worktree, sin esos 2 archivos, mapea 143.

**Índices persistentes.** El mapa vive en `<raíz>/.foker/` y no guarda identidad de checkout. Tras un
cambio de rama o checkout, `map --check` detecta la divergencia por contenido (sonda: `checkoutBase` = 1)
y el refresco la corrige; no se reutiliza un índice de otro árbol porque cada raíz tiene su `.foker/`.
El riesgo restante es el descubrimiento, no la caché. La identidad `git rev-parse --git-dir
--git-common-dir --show-toplevel` sigue siendo útil para la memoria y las tareas compartidas (Fase 4).

Sonda repetida con resultado idéntico: `node scripts/fsde-isolation.mjs` (Git 2.56.1, Node 22.23.2).
