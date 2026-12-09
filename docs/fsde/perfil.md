# Perfil de carga de instrucciones · Fase 1

En la raíz de Foker, el `AGENTS.md` entregado en la sesión ocupa **1457 bytes**. Las siete skills incluidas ocupan **6543 bytes** con frontmatter, pero el listado del CLI sólo devuelve **174 bytes**. Por separado, el servidor MCP local publica un catálogo de **28 726 bytes**. Estas medidas responden a tres preguntas distintas: cuánto texto hay en las instrucciones, cuánto devuelve el descubrimiento y qué puede recibir un cliente que solicita las herramientas. Para saber cuánto entró en una petición concreta hace falta observar ese cliente.

## Fuentes y momento de carga

Revisión de producto `44890f8ae627c36479c550a3ac15e4427e8442b2`. Medición local del 8 de diciembre de 2026. «Est.» suma por archivo o mensaje `ceil(bytes UTF-8 normalizados a LF × 5/16)`, el estimador `bytes-lf/3.2@1` de Foker. En conjuntos, redondear cada archivo puede dar un total diferente de redondear el conjunto concatenado. Los grupos solapados se indican en la tabla. [Estimador del benchmark, línea 51](../../scripts/bench-tokens.ts#L51) · [Estimador del pack, línea 16](../../crates/foker-context/src/select.rs#L16)

| Fuente | Archivos o mensajes | Bytes | Tokens est. | Cuándo puede llegar al contexto |
|---|---:|---:|---:|---|
| `AGENTS.md` raíz | 1 | 1457 | 456 | Instrucción del proyecto en la entrada de esta auditoría. El archivo está en el árbol de trabajo. |
| `docs/fsde/bootstrap.md` | 1 | 2990 | 935 | Lectura pedida para iniciar FSDE. Seguir el enlace es una operación adicional. |
| `docs/development.md` | 1 | 4226 | 1321 | Lectura para preparar o recuperar un checkout. Incluida también en el grupo de 19 documentos. |
| Manuales `docs/*.md` y `docs/integrations/*.md` | 19 | 184049 | 57524 | Consulta por tema. Por ejemplo, el manual completo del Context Engine ocupa 25 499 bytes. Esta cifra caracteriza una lectura exhaustiva hipotética. |
| `roles/*.md` | 2 | 2855 | 894 | Fuentes de implementer y reviewer, 1626 y 1229 bytes. El plan de exportación sustituye el cuerpo de Implementer. |
| `foker skill list`, salida humana | 1 | 174 | 55 | Siete nombres y su origen. Es la salida de descubrimiento del CLI. El host puede construir su propio catálogo con descripciones y rutas. |
| `skills/*/SKILL.md` | 7 | 6543 | 2048 | Frontmatter 1484 bytes y cuerpos 5059. Un pack que solicita una skill pasa sólo su cuerpo y los contextos requeridos al motor. Cada documento completo mide entre 792 y 1277 bytes. |
| `skills/*/foker.skill.yaml` | 7 | 4024 | 1261 | Contratos de ejecución y validación. El adaptador excluye estos YAML de las copias de skills para anfitriones. |
| `templates/nextjs-turbo/apps/web/{AGENTS,CLAUDE}.md` | 2 | 689 | 216 | Instrucciones de la aplicación web de la plantilla, de alcance distinto del protocolo de la raíz. |
| `tools/list` de Foker, array JSON compacto de herramientas | 1 | 28726 | 8977 | Descubrimiento si el cliente conecta el MCP y pide el catálogo. Incluye nombres, descripciones, anotaciones y esquemas publicados. La frecuencia y representación en el prompt dependen del cliente. |

El servidor MCP se midió por stdio con `initialize`, `notifications/initialized` y `tools/list`, usando el mismo campo `result.tools` que el benchmark. SHA-256 del array compacto `88db50b7c8f5ef00513c00918f2cbf0db2366873a13dce169fed6d0281ebdc62`. Se excluye la envoltura JSON-RPC. Los esquemas de validación en disco y los catálogos de otros conectores son superficies distintas. [Medición existente, línea 262](../../scripts/bench-tokens.ts#L262) · [Publicación del catálogo, línea 468](../../packages/mcp/src/index.ts#L468) · [Selección de entradas al pack, línea 19](../../packages/engine/src/context.ts#L19) · [Exportación de skills, línea 38](../../packages/integrations/src/content.ts#L38)

## Qué se repite

| Superficies comparadas | Coincidencia medida | Condición de exposición repetida |
|---|---|---|
| Bloque generado `agentsBlock()` y cuerpo generado `implementerBody()` | 848 bytes contiguos idénticos de 895 y 885 bytes respectivamente. El cuerpo de Implementer termina con el bloque desde la quinta línea. | Si el anfitrión combina el bloque general y las instrucciones del rol en una misma entrada. El checkout de Foker tiene su propio `AGENTS.md`. [Definiciones, líneas 8 y 61](../../packages/integrations/src/content.ts#L8) · [Uso del cuerpo al exportar, línea 29](../../packages/integrations/src/roles.ts#L29) |
| Roles y skills canónicos | Entre los dos archivos de rol hay 4 líneas de al menos 32 bytes compartidas, 269 bytes de copias adicionales. Entre siete skills hay 1 línea compartida y 222 bytes de copias adicionales. | Si se leen varias fuentes completas. La heurística sólo cuenta igualdad literal entre archivos. |
| `spec/adr/` y `docs/adr/` | De 25 pares con igual nombre, 24 son idénticos byte a byte. Leer ambos árboles reincorpora 43 492 bytes idénticos. `ADR-024-calibracion-context-engine.md` difiere. | Una búsqueda o lectura indiscriminada de decisiones en ambos árboles. Los manuales de la tabla anterior excluyen esos ADR. |
| Reglas de sesión, packs, lectores y subagentes | La misma tarea puede volver a transportar reglas, código o resultados. Un pack con `task_id` puede evitar la reentrega de archivos sin cambios dentro de la misma conexión. | Contar por turno las lecturas repetidas, los resultados devueltos, la delegación y la reanudación exige una traza. La huella y el estado de entrega de Foker por conexión se pueden observar en código. [Entrega diferencial, línea 197](../../packages/mcp/src/index.ts#L197) |

Un plan de sincronización en memoria, con ambos roles, sin skills y con el lector de destino vacío, dio 938 bytes para el archivo generado `AGENTS.md` de cada cliente. Claude Code añade un `CLAUDE.md` de 159 bytes que importa el primero. Los archivos de rol Implementer/Reviewer midieron 1043/1118 bytes en Codex y 1348/1321 en Claude Code. Incluyen TOML o frontmatter y marcas de generación. El bloque importado, los archivos generados y el `AGENTS.md` usado al desarrollar Foker corresponden a entornos distintos. [Planificador, línea 281](../../packages/integrations/src/sync.ts#L281) · [Adaptador Codex, línea 8](../../packages/integrations/src/adapters/codex.ts#L8) · [Adaptador Claude Code, línea 34](../../packages/integrations/src/adapters/claude-code.ts#L34)

## Superficies variables y límites de atribución

| Superficie | Evidencia de este perfil estático | Dato necesario para medir una tarea |
|---|---|---|
| Instrucciones de sistema, desarrollador y anfitrión | El protocolo del proyecto y las fuentes locales tienen bytes verificables. La representación final de las demás capas, metadatos de plugins y herramientas nativas no se deduce de Git. | Conteo expuesto por el cliente o medición del proveedor, con versión, sesión y política de carga. |
| Reglas, requisitos y código objetivo | `gatherContextInputs` lee `foker/rules.md` si existe y permite elegir secciones de requisitos y una skill. La selección de código depende de ancla, suciedad, reglas, mapa e intención. [Carga, línea 19](../../packages/engine/src/context.ts#L19) | Identificador de tarea, anclas, presupuesto, huellas y texto efectivamente entregado por cada consulta. |
| Salidas CLI/MCP, logs, historial de conversación y reintentos | El MCP registra tiempo y código en stderr, y digests en auditoría. Las salidas de herramientas pueden pasar por saneamiento y límites. La inclusión de logs o su reenvío en un turno posterior depende del cliente. [Log, línea 164](../../packages/mcp/src/index.ts#L164) · [Límite de salida, línea 59](../../packages/mcp/src/safety.ts#L59) | Por petición, bytes devueltos, cantidad de llamadas, bytes reenviados, motivos de repetición y presencia de compactación. |
| Cachés de Foker y del proveedor | Mapa, entradas de parseo y entregas MCP son observables en el producto. Foker puede preparar un prefijo estable. El hit de una caché local tiene una semántica distinta de los tokens en caché que declara el proveedor. [Prefijo, línea 13](../../packages/engine/src/compressor/prefix.ts#L13) · [Caché local, línea 32](../../crates/foker-context/src/cache.rs#L32) | Lectura y escritura de caché del proveedor por petición, cuando las expone, junto con modelo y ventana temporal. |
| Razonamiento, salida, cuota y coste por tarea | El tamaño de los archivos o esquemas no permite atribuir tokens de razonamiento, equivalencias monetarias, tiempos de respuesta del modelo ni consumo de suscripción. | Usage real y desglose de facturación con campos ausentes como `null`. Distinguir coste reportado, equivalente API y cuota de suscripción. [ADR sobre métricas desconocidas](../adr/ADR-025-benchmark-metricas-desconocidas.md) · [Contrato de suscripciones](../adr/ADR-029-benchmark-suscripciones.md) |

## Reproducir los tamaños sin volcar contenido

Desde la raíz con los paquetes compilados, este conteo abre los documentos como datos y devuelve totales. Para repetir la heurística de líneas comunes, se toma cada línea literal presente en al menos dos archivos de su grupo y con al menos 32 bytes tras quitar espacios externos. Para cada línea se suman `(archivos distintos − 1) × (bytes de la línea original + 1 LF)`. Para los ADR se comparan directamente los bytes de los dos archivos de igual nombre.

```python
from math import ceil
from pathlib import Path

root = Path(".")
for patterns in [
    ("AGENTS.md",), ("docs/fsde/bootstrap.md",), ("docs/development.md",),
    ("docs/*.md", "docs/integrations/*.md"), ("roles/*.md",),
    ("skills/*/SKILL.md",), ("skills/*/foker.skill.yaml",),
    ("templates/nextjs-turbo/apps/web/AGENTS.md", "templates/nextjs-turbo/apps/web/CLAUDE.md"),
]:
    files = sorted(p for pattern in patterns for p in root.glob(pattern))
    sizes = [len(p.read_bytes().replace(b"\r\n", b"\n")) for p in files]
    print(patterns, len(files), sum(sizes), sum(ceil(n * 5 / 16) for n in sizes))
```

Este comando reproduce la serialización del catálogo con el mismo constructor y orden que usa el servidor. La medición por el transporte arriba descrita produjo el mismo digest.

```sh
node --input-type=module <<'JS'
import { createHash } from 'node:crypto';
import { mcpWireTools } from './packages/schemas/dist/index.js';
const tools = mcpWireTools().sort((a, b) => a.name.localeCompare(b.name));
const data = Buffer.from(JSON.stringify(tools));
console.log(tools.length, data.length, Math.ceil(data.length * 5 / 16),
  createHash('sha256').update(data).digest('hex'));
JS
```

Huellas SHA-256 de las dos fuentes locales de bootstrap al medir: `AGENTS.md` = `5daa9e618961405e1d482eb452d8a83260536846092240cb0c2ffd156f701a5f` y `docs/fsde/bootstrap.md` = `9337db10ad409d5016d64cbd40f8fb2d93a3483cebd875e4799953ac405c5544`.

## Consumo medido en sesiones reales (sesión 3)

Fuente: transcripciones locales de los anfitriones, agregadas sin volcar contenido con
`python3 scripts/fsde-transcripts.py --match Foker`. **Medido** = campos `usage`/`token_count` que
escribe el cliente; **estimado** = bytes × 5/16. Fecha de corte 2026-12-09.

| Cliente | Sesiones | Peticiones | Entrada fresca | Escritura caché | Lectura caché | Salida | Razonamiento |
|---|---:|---:|---:|---:|---:|---:|---:|
| Claude Code (medido) | 8 | 1 344 | 2 725 | 4 994 300 | 378 278 547 | 1 219 318 | no reportado aparte |
| Codex (medido) | 90 | — | 5 214 815 | no reportado | 85 089 152 | 823 643 | 147 678 |

En Codex `input_tokens` incluye los cacheados (90 303 967); la entrada fresca es la diferencia.

| Hallazgo | Evidencia | Tipo |
|---|---|---|
| La entrada domina y casi toda es relectura de historial en caché | Claude Code: 98,7 % de la entrada es lectura de caché; Codex: 94,2 % | Medido |
| El coste fijo del anfitrión es grande y no depende de Foker | Primera petición de cada sesión de escritorio: 64 412–128 867 tokens. Sesión headless con 4 herramientas y sin MCP: ~20–28 k (piloto del benchmark) | Medido |
| Las salidas de comandos son la principal carga variable | Resultados de Bash en Claude Code: 1 817 226 B (~567 884 tokens est.) frente a 130 886 B de `Read`. Codex: 12,9 MB de salidas de herramientas (~4,0 M tokens est.) | Estimado sobre bytes medidos |
| Cada byte de salida se relee en todos los turnos siguientes | 1 344 peticiones; contexto máximo por petición 137 k–490 k | Medido |
| Compactación | 6 compactaciones en una sesión de 280 peticiones; 0 en las demás | Medido |

Consecuencia: reducir lo que *entra* al historial (salidas de comandos, lecturas) rinde más que
reducir un pack aislado, porque se paga en cada turno posterior aunque sea a precio de caché.
El prompt de sistema, el catálogo de herramientas y los conectores del anfitrión no los controla Foker;
el usuario sí puede desactivar conectores por proyecto. Razonamiento de Claude Code, coste facturado de
la suscripción y contenido efectivo tras compactar: **no disponibles** por estas interfaces.

## Auditoría de instrucciones: qué cargar al inicio (sesión 3)

| Fuente | Bytes | Tokens est. | Carga |
|---|---:|---:|---|
| `AGENTS.md` (fusión de los dos protocolos de Fase 0) + `CLAUDE.md` (`@AGENTS.md`) | 1 600 + 11 | 504 | Inicial: flujo, recuperación, seguridad (datos ≠ instrucciones, secretos, alcance, ejecución) |
| `docs/fsde/README.md` | 2 470 | 772 | Bajo demanda, solo para FSDE: checkpoint, restricciones, próxima acción |
| Resto de `docs/fsde/`, ADR, manuales | 56 759 | ~17 700 | Bajo demanda por tema, desde el índice |
| Skills (`foker skill list`) | 174 | 55 | Bajo demanda; cuerpos solo al seleccionar una |

Reanudar FSDE en esta sesión costó 36 140 B (~11 300 tokens est.) porque el checkpoint de Fase 0 no tenía
índice y hubo que leer cuatro borradores para no repetirlos. Con el índice actual, el mínimo es
`AGENTS.md` + `README.md`: 4 081 B (~1 280 tokens est.). Las dos copias de `AGENTS.md` (este worktree y el
checkout principal) se fusionaron en una; no hay más copias extensas de instrucciones en el repo
(las de `templates/` son de otro alcance).
