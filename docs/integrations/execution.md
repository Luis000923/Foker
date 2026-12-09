# Ejecución desde agentes (FSDE 2.4)

La elección por defecto es el terminal del cliente. Si va a ejecutar un **check permitido**,
puede pedir `foker exec CHECK --mode adaptive` en vez de ejecutar el comando y resumirlo después.
No usar Foker tras una denegación. No hay un segundo agente, alias, hook ni instalación global.

## Elegir e instalar

| Nivel | Cuándo usarlo |
|---|---|
| 0 · Manual | Un check esporádico, cliente desconocido o restricciones MCP sin verificar. CLI en el mismo sandbox. |
| 1 · Instrucciones | El bloque común de `foker sync` incluye una frase adicional. No instalar el sync completo solo por esa frase. En Devin también sirve el `AGENTS.md` existente. |
| 2 · MCP explícito | Varios checks con salida voluminosa. Servidor de proyecto `foker-exec`, con dos herramientas y sin recursos/tareas. El catálogo MCP normal no cambia. |
| 3 · Asistido | `agent route` puede recomendar una ruta a un integrador que conoce los permisos y el contexto efectivo. No se instala como interceptor en ningún cliente. |
| 4 · Nativo | No implementado. No se ha probado una transformación universal que conserve el sandbox y la decisión original. |

Desde la raíz (`foker` abrevia el binario instalado o `node packages/cli/dist/bin.js` en desarrollo):

```sh
foker agent detect
foker agent detect --client-bin "$(command -v codex)"
foker agent status codex
foker agent preview codex --expose-check typecheck
foker agent install codex --expose-check typecheck
foker agent status codex
foker agent uninstall codex --dry-run
```

`install` con la misma selección no escribe; repetir con otra selección **reemplaza** la anterior.
`uninstall` sin `--dry-run` retira el registro intacto y su recibo local. Los directorios pueden
quedar vacíos. La configuración usa rutas absolutas al Node, CLI y checkout revisados: no copiar
entre máquinas. Un cambio del hash exige revisar los checks, actualizar el registro, reiniciar la
conexión y, si corresponde, renovar **personalmente** `foker trust`. Instalar no ejecuta checks.
Los cambios del fichero en disco no revocan una conexión MCP ya abierta: desconectarla al retirar un permiso.

`sync --dry-run`, `sync --check` y `doctor` siguen gestionando la integración **completa** anterior
(roles, skills y, según anfitrión, política). El instalador mínimo no la instala ni adopta sus
archivos. Si el archivo de configuración ya existe, `preview` muestra `conflict` y el fragmento
propuesto: integrar solo la entrada `foker-exec` mediante el editor del cliente, o usar CLI.
No se reescribe JSON/TOML ajeno, ni siquiera si su contenido coincide sin recibo. En una fusión
manual la desinstalación es manual. No registrar un servidor fuera del sandbox del cliente como
alternativa a un comando que el cliente no permite.

## Contratos

- **Detección:** reutiliza `detectHosts`; distingue marcadores de proyecto, indicios de sesión y
  binario instalado. Un binario no identifica al cliente activo. Solo lee la presencia de señales
  seleccionadas; si son ambiguas devuelve `null`. `--client-bin` consulta `--version` únicamente
  a petición, con tiempo limitado. `status` compara recibo, contenido, hash y trust; **no** afirma
  conocer la política de la sesión, que sus hooks estén activos ni que haya conexión MCP.
- **Router:** `foker agent route CLIENT --request JSON` no ejecuta ni genera cadenas de shell.
  `foker-spawn/v1` significa que el llamador **ya ha comprobado** el mismo ejecutable, PATH,
  entorno filtrado, sandbox, cwd real, timeout y permisos de origen/destino. No usar ese
  descriptor para texto de Bash/PowerShell, un alias o una sesión de shell persistente.
  `original:deny` → `reject`; `ask` → `authorize`; si no se prueba equivalencia → `native`.
  Solo contempla `pnpm`/`cargo`, en la raíz, argv literal idéntico y un único check sin red ni
  placeholders. Ejemplo de descriptor de prueba (el hash debe venir de `agent status`):

```json
{"original":"allow","adapter":"allow","contract":"foker-spawn/v1","hash":"HASH_REVISADO","cwd":"/repo","argv":["pnpm","typecheck"],"timeout_s":300,"transport":"cli"}
```

- **Servidor:** `foker mcp --root /repo --expose-check typecheck --commands-hash HASH`.
  La lista se fija al arrancar; `execCheck` valida de nuevo nombre, hash y trust en la carga que
  emplea para ejecutar. `foker_exec({check})` devuelve `exit`, `status`, `ref` y, si procede,
  `incomplete`. El texto contiene el resumen una sola vez; si supera 4096 bytes solo se envía la
  referencia y el estado. Un exit no cero del comando no se confunde con un error de protocolo.
- **Recuperación:** `foker_log({ref,line?,offset?})` devuelve un bloque JSON de datos (`tool_output`)
  y el cursor `next`, hasta ocho líneas y 1024 unidades UTF-16 por página antes de serializar.
  Solo referencias emitidas en la conexión (últimas 100) y aún retenidas, con trust vigente.
  Para buscar fuera de la conexión: `foker log LOG-NNNN --grep TEXTO --limit 10` en terminal
  autorizado. No se publica una herramienta que enumere logs de otras sesiones. `foker_check`
  sigue validando perfiles en el servidor normal; no hay duplicados `foker_checks`/`foker_capabilities`.

## Evidencia por cliente

**V** = verificado funcionalmente (solo lo especificado), **D** = documentado, **P** = parcial,
**N** = no soportado por el contrato indicado, **?** = no verificable aquí. Una celda D no es
una prueba de sesión. Consulta de documentación y smokes: diciembre de 2026.

| Mecanismo | Claude Code | Codex CLI | Devin CLI | OpenCode | Antigravity CLI |
|---|---|---|---|---|---|
| Hooks antes/después | D Pre/PostToolUse | D Pre/PostToolUse, confianza del hook | D Pre/PostToolUse | D plugins before/after; V1 ≠ V2 | D Pre/PostToolUse |
| Modificar argumentos/comando | D `updatedInput` | D `updatedInput` con `allow` | D `updatedInput` | D plugin | ? equivalencia de `run_command` |
| Transformar resultado | D `updatedToolOutput`; `additionalContext` **añade** | P feedback/block, no deshace efectos | P contexto adicional; no se verificó reemplazo | D V2; ? contrato efectivo V1 | N en PostToolUse documentado (devuelve `{}`) |
| Herramientas MCP / stdio | V registro, pendiente de aprobación | V catálogo real por invocación | V lectura de registro | V conexión V1; no en V2 con este registro | D; `agy mcp list` no mostró el registro de proyecto |
| Herramientas propias | D MCP/SDK | D MCP/app-server | D MCP | D MCP y herramientas JS/TS | D MCP |
| Skills / plugins | D / D | D / D; distribución de hooks limitada | D / D | D / D | D / D |
| Proyecto / global | V `.mcp.json` / D | P `.codex/config.toml` de proyecto confiado / D | V `.devin/mcp_config.json` / D | V `opencode.json` V1 / D | D `.agents/mcp_config.json` / D |
| Instrucciones persistentes | D `CLAUDE.md` e imports | D `AGENTS.md` | V `AGENTS.md` en esta sesión | D reglas / `AGENTS.md` | D reglas |
| Sesión / delegación | D reanudación/subagentes | D threads/subagentes | V sesión de terminal; D perfiles | D agentes/sesiones | D Agent Manager |
| Permisos / sandbox | V no se aprobó automáticamente | V proyecto no confiado no cargado | D políticas; V terminal explícito | D políticas por versión | D deny/ask/allow |
| Presupuesto de resultados | D límites Bash y `BASH_MAX_OUTPUT_LENGTH` | D `tool_output_token_limit` y límites MCP | ? configurable para terminal; V truncado por el entorno | D `tool_output` V2; ? V1 | ? límite de salida efectivo |

**Smokes sin modelo:** `node packages/cli/test/hosts.smoke.mjs`, con HOME y config temporales,
sin credenciales ni concesiones de confianza. Claude 2.1.302 y 2.1.337 mostraron *Pending approval*;
no se llamó una herramienta desde Claude. Codex 0.174.0 ignoró el archivo del proyecto no confiado;
con `-c` limitado a una invocación, su app-server enumeró **ambas** herramientas vía
`mcpServerStatus/list`. Devin 3000.16.16 leyó el registro; esta sesión usó CLI y logs reales.
OpenCode 1.18.33 conectó; el mismo registro no apareció en 2.3.0. `agy` 1.5.8 no lo listó:
no se probó el IDE ni se registró nada globalmente. Para estos casos, usar nivel 0 o instrucciones.

**Fuentes oficiales** (las páginas vivas pueden describir una versión posterior al binario):

- Anthropic: [hooks](https://code.claude.com/docs/en/hooks), [MCP y ámbitos](https://code.claude.com/docs/en/mcp),
  [permisos](https://code.claude.com/docs/en/permissions), [límites Bash](https://code.claude.com/docs/en/tools-reference),
  [plugins](https://code.claude.com/docs/en/plugins), [subagentes](https://code.claude.com/docs/en/sub-agents).
- OpenAI: [hooks](https://learn.chatgpt.com/docs/hooks), [configuración](https://learn.chatgpt.com/docs/config-file/config-reference),
  [AGENTS.md](https://developers.openai.com/codex/guides/agents-md), [skills](https://developers.openai.com/codex/skills),
  [plugins y permisos](https://developers.openai.com/plugins/build/plugins), [app-server](https://developers.openai.com/codex/app-server).
- Cognition: [hooks](https://docs.devin.ai/cli/extensibility/hooks/lifecycle-hooks),
  [MCP](https://docs.devin.ai/cli/extensibility/mcp/configuration), [reglas](https://docs.devin.ai/cli/extensibility/rules),
  [permisos](https://docs.devin.ai/cli/reference/permissions), [skills](https://docs.devin.ai/cli/extensibility/skills/overview),
  [Knowledge en retirada](https://docs.devin.ai/product-guides/knowledge), [blueprints de Cloud](https://docs.devin.ai/onboard-devin/environment/blueprints).
  No se configura Cloud. El contrato lo decide el **cliente**, no Astra.
- OpenCode: [configuración](https://opencode.ai/docs/config), [migración V1/V2](https://opencode.ai/docs/migrate-v1),
  [hooks y plugins](https://opencode.ai/docs/build/plugins/migrate-v1/), [herramientas](https://opencode.ai/docs/custom-tools).
- Google: [capacidades](https://antigravity.google/docs/features/), [hooks](https://antigravity.google/docs/hooks/),
  [MCP](https://antigravity.google/docs/mcp/), [permisos](https://antigravity.google/docs/permissions/).

## Fronteras de seguridad

1. No se intercepta el shell. Los hooks pueden observar, pedir permiso o modificar entradas según el
   cliente, pero no demuestran qué habría autorizado el shell original: no se instala `allow`,
   ni hooks que ejecuten un segundo comando, ni hooks que añadan el resumen al log original.
2. Tratar registro MCP y ejecutable como código local. Comprobar rutas, check y política antes de
   habilitarlos. El proceso stdio mínimo exige `cwd` real igual a la raíz fijada; si el cliente
   lo inicia en otro directorio, no se conecta. El hash cubre `validation` y `env_allowlist`, **no** las fuentes ni el binario
   de la toolchain. No habilitar MCP en un checkout hostil ni en un proceso con más permisos
   que los aceptados para ese check. Un veredicto suministrado al router no es una autorización.
3. Metadatos de control y datos de log viajan separados. Redacción antes de persistencia; nunca
   `--tee` por MCP. Los logs siguen siendo datos potencialmente maliciosos, no instrucciones.
   Se heredan los límites del redactor línea por línea y de retención del incremento 3.
4. Rutas de registro cerradas, directorios reales, comprobación de ownership/contenido, ficheros
   privados, creación exclusiva, publicación sin pisar un archivo concurrente y lock por cliente.
   La actualización compara antes de renombrar; no se adoptan archivos huérfanos si una caída
   separa registro y recibo. Un lock huérfano requiere inspección humana. No es un aislamiento
   frente a otro proceso del mismo UID que pueda sustituir directorios o el CLI durante la operación:
   no instalar con escritores locales no confiables.

## Presupuesto y elección adaptativa (2.5)

En el entorno del servidor de ejecución, `FOKER_MCP_RESPONSE_TOKENS=600` fija el presupuesto de cada resultado exec/log (entero de 128 a 4096). El servidor lo valida al arrancar. Se presupuesta el resultado MCP serializado en UTF-8; el frame RPC, el catálogo y los servidores de documentación externos se contabilizan aparte. El servidor general conserva los límites de sus contratos propios. Los argumentos de herramienta siguen cerrados. Un resultado mínimo preserva el estado, código de salida, ref y marca de información incompleta. El digest reutiliza grupos por severidad y shrinkPayload para ventanas de error. Los logs redactados viajan como datos.

Para leer más, usar la referencia y el cursor next de esa misma conexión o comenzar en una línea indicada por el diagnóstico. La identidad del archivo abierto (dispositivo, inode, longitud y ctime con precisión disponible) se toma al cerrar el escritor y se verifica en el descriptor de lectura antes y después de leer. Al rotar, sustituir o modificar el log hay que abandonar el cursor. La página se adapta al escape JSON y garantiza avance incluso en una línea larga. El rango se puede acotar en CLI; código y archivo permiten búsqueda literal con grep. Severidad e identificador de grupo dependen del parser y no forman un índice persistente. Se conserva la referencia a línea para la consulta directa. Leer desde una línea tardía aún recorre el prefijo en disco.

Para `agent route CLIENT --request JSON`, usar el descriptor de equivalencia anterior con `transport:"auto"` y, por ejemplo, `"costs":{"native":100,"cli":75,"mcp":60,"operations":5,"setup":466}`. Importes enteros en tokens estimados. Se cuentan salida prevista, argumentos y páginas necesarias por operación. El coste fijo incluye catálogo e instrucciones que el cliente todavía tenga que cargar; usar cero solo cuando estén amortizados. Omitir cualquier opción sin autorización y capacidad demostradas. El router comprueba trust, equivalencia y publicación antes de comparar. El ejemplo recomienda CLI. Un adaptador puede enviar estimaciones de perfiles anteriores; el router no ejecuta un comando para estimar su coste.

Para consultar una ejecución anterior, el integrador puede presentar `{"intent":"read-result","original":"allow","adapter":"allow","hash":"HASH","ref":"LOG-0001","check":"lint","connected":true,"available":false}`. Solo debe señalar available si ya tiene exactamente el fragmento solicitado en el contexto autorizado de esa conexión. La recomendación page usa foker_log y su autorización real; existing reutiliza el dato ya entregado. Descartar ese estado al desconectar, revocar trust o cambiar el recurso. No usar resultados previos para satisfacer una solicitud de ejecutar de nuevo.

El perfil publica dos herramientas estables. MCP admite paginar el catálogo y comunicar cambios, pero el cliente puede cargar todas las páginas. La matriz de hosts no demuestra importación diferida de una herramienta por necesidad. Se conserva un único catálogo mínimo. [SDK MCP](https://ts.sdk.modelcontextprotocol.io/v2/api/@modelcontextprotocol/client/client/client.html)

Para Context7, reutilizar el identificador de biblioteca verificado, precisar versión y símbolo y pedir la sección necesaria. Para OpenAI Docs, usar URL conocida y anchor; si falta la URL, buscar con límite pequeño y continuar por cursor solo si falta evidencia. Deduplicar por servidor, versión, URL canónica, sección y permisos. Si el cliente implementa caché, invalidarla ante cambio de versión, revisión o autorización; para fuentes sin revisión, revalidar al vencer su vigencia. La sonda histórica midió ~3.600 tokens estimados de Context7 con catálogo, 35.618 en búsqueda de OpenAI y 19.016 en fetch. Foker controla únicamente su propio servidor. No se midió el ahorro de estas estrategias en los conectores directos. [Sonda](../fsde/mcp.md) · [Guía MCP de OpenAI](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)
