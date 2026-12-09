# FSDE Fase 1 · Consultas MCP a documentación

El 8 de diciembre de 2026 se abrieron dos sesiones completas con cada servidor registrado. En ambas, Context7 devolvió fragmentos con el nombre del campo de uso de caché y el requisito de prefijo exacto. La búsqueda general de OpenAI Developer Docs devolvió 109 507 bytes de texto sin esas dos señales. Recuperar la guía por su URL conocida devolvió ambas. Los dos pasos de OpenAI son consultas independientes. La búsqueda no escogió la URL de la segunda. [Guía consultada](https://developers.openai.com/api/docs/guides/prompt-caching)

## Operaciones observadas

Entorno del checkout `44890f8`, Node 22.23.2 y SDK MCP local 1.32.0. La sonda usó el transporte stdio configurado para Context7 4.9.8 y HTTPS para OpenAI Developer Docs 1.0.0. Las dos columnas de latencia corresponden a las sesiones completas en orden cronológico. Los tamaños corresponden a la segunda sesión.

| Servidor y operación | Latencia 1 / 2 (ms) | JSON de resultado (B) | Texto devuelto (B) | Tokens estimados del JSON | Señales |
|---|---:|---:|---:|---:|---|
| Context7 · initialize | 7222 / 1061 | — | — | — | Inicio de npx y negociación |
| Context7 · tools/list | 5 / 5 | 5965 | — | 1865 | 2 herramientas |
| Context7 · resolve-library-id | 2359 / 1867 | 1893 | 1819 | 592 | ID público de la documentación |
| Context7 · query-docs | 781 / 1222 | 4369 | 4273 | 1366 | Campo, prefijo y guía |
| OpenAI · initialize | 872 / 879 | — | — | — | Negociación HTTP |
| OpenAI · tools/list | 563 / 922 | 3079 | — | 963 | 5 herramientas |
| OpenAI · search_openai_docs | 455 / 614 | 113976 | 109507 | 35618 | Ninguna de las tres señales |
| OpenAI · fetch_openai_doc | 133 / 913 | 60851 | 58993 | 19016 | Campo, prefijo y guía |

El catálogo de Context7 expuso `resolve-library-id` y `query-docs`. El de OpenAI expuso `search_openai_docs`, `list_openai_docs`, `fetch_openai_doc`, `list_api_endpoints` y `get_openapi_spec`. Las respuestas de catálogo incluyen los esquemas que el SDK recibió. La primera consulta de fragmentos de Context7 devolvió 4353 bytes de JSON y 4255 de texto. Los demás tamaños coincidieron.

## Interpretación y reproducción

La pregunta idéntica fue «OpenAI API prompt caching: which usage field reports cached_tokens and what prefix must match?». En Context7 se resolvió «OpenAI API» a `/websites/developers_openai_api`. En OpenAI se pidió un límite de tres resultados y después se consultó la URL fija. Las señales son la presencia literal de `cached_tokens`, la proximidad de «exact» o «identical» a «prefix», y la ruta de la guía. Miden coincidencias en texto. La exactitud de una respuesta final del agente requeriría una evaluación aparte.

El tamaño JSON cuenta bytes UTF-8 en `JSON.stringify(result)` tras decodificar el mensaje con el SDK. El texto une los bloques de texto con un salto de línea. El estimador aplica `ceil(bytes / 3.2)`. La latencia mide cada operación con reloj monotónico. El SDK devuelve vacío al completar `connect`, por lo que la tabla sólo registra su tiempo. Los encabezados, el tráfico de transporte, los tokens de modelo, el coste facturado y el contexto que un cliente decide inyectar quedan sin medir. Dos sesiones permiten observar variación, sin estimar percentiles. El coste de descubrimiento depende de si un cliente lista, conserva o inyecta el catálogo.

Desde la raíz con las dependencias de desarrollo y acceso de red:

```sh
node scripts/fsde-mcp.ts context7
node scripts/fsde-mcp.ts openaiDeveloperDocs
pnpm exec biome check scripts/fsde-mcp.ts
pnpm typecheck
```

La sonda usa el comando registrado `npx -y @upstash/context7-mcp` y el endpoint `https://developers.openai.com/mcp`. Npx puede descargar el paquete a su caché. El código limita los reintentos de descarga y registra operaciones, tiempos, indicadores y códigos de error. La utilidad de búsqueda y el catálogo pueden cambiar en ejecuciones posteriores. [Sonda](../../scripts/fsde-mcp.ts)

Antes de las sesiones completas, el intento en sandbox devolvió `-32000` de MCP al iniciar Context7 (346 ms) y `EAI_AGAIN` al iniciar OpenAI (22 ms). Con red autorizada, la primera conexión de OpenAI agotó el tiempo de conexión en 10 518 ms. Otra comprobación HTTPS respondió desde una dirección publicada por DNS. Ambos reintentos normales del SDK completaron la búsqueda y la recuperación. Estas pruebas de disponibilidad se excluyen de las columnas de sesiones completas.

**Continuidad.** Tarea local `tsk_01M9BYW3K4XBSGBHMA14F8T79G`. Los archivos del incremento son este registro y la sonda. Las dos consultas pasaron con la versión tipada de la sonda, al igual que Biome y la comprobación de tipos. Para atribuir consumo al cliente, el siguiente experimento necesita registrar el contexto efectivo y el uso del modelo en una tarea completa.

## Sesión 3 (2026-12-09 02:50 UTC)

Misma sonda y pregunta. Context7: initialize 1376 ms, resolve 2479 ms (1102 B), query-docs 919 ms
(4369 B, 1366 tokens est.) con las tres señales. OpenAI: initialize 1705 ms, búsqueda 1534 ms (113 976 B,
35 618 tokens est., sin señales), fetch por URL 207 ms (60 851 B, 19 016 tokens est., con señales).
Resultado estable en tres sesiones: **Context7 responde con ~3,6 k tokens est. por pregunta resuelta
(catálogo incluido); la búsqueda de OpenAI Docs cuesta ~10× más y no encuentra la guía**. Para
documentación de OpenAI conviene `fetch_openai_doc` con URL conocida o Context7. Este cliente
(Claude Code) no tiene esos servidores registrados: la verificación es por SDK, no por el agente.
