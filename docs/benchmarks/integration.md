# FSDE 2.4 · Coste de la integración

`pnpm build && node scripts/bench-integration.ts` (Node 22.23.2, Linux). No usa modelos ni cambia
el trust del operador: registra un reproductor solo en un workspace y TrustStore temporales.
El cliente abre el servidor stdio compilado, negocia el catálogo y hace 19 ejecuciones con las
salidas y terminaciones del [corpus congelado](exec.md), más una consulta de log por fixture para
validar el transporte. No vuelve a ejecutar las herramientas originales. Criterios en el script:
igualdad de líneas del log completo, exit real y un solo cuerpo en cada resultado. El tiempo varía.

| Coste o resultado | Medición |
|---|---:|
| Salida original | 92.202 bytes / 28.824 tokens estimados |
| Texto visible MCP | 2.710 |
| Respuestas MCP serializadas | 3.485 (775 sobre el texto) |
| Argumentos + nombre de las 19 llamadas | 377 |
| `tools/list` del perfil mínimo | 1.488 bytes / 465 tokens estimados |
| Frase inicial opcional | 122 bytes / 39 (bloque `AGENTS.md` completo de sync: 319) |
| Checks explícitos, catálogo y frase una vez | **4.366**; ahorro **24.458 (84,85 %)** |
| Catálogo contabilizado 19 veces | 12.736; ahorro 55,81 % |
| Recuperar además la primera página de los 19 logs | +3.773; total 8.139 con catálogo una vez |
| Solo enrutamiento de equivalencias demostrables | **29.449**; sobrecoste **625 (2,17 %)** |
| Clasificación en fixtures | 19/19; 2/19 equivalentes (10,5 %); 0 sustituciones incorrectas |
| Integridad | 19/19 exits; 497 diagnósticos recuperables, 0 cuerpos de salida duplicados |
| RPC `foker_exec`, incluyendo arranque del hijo | mediana 25,9 ms; máx. 146,0 ms |
| Sesión de prueba | 993 ms de pared; servidor 868 ms CPU y RSS máxima 161.624 KiB |

`bytes-lf/3.2@1` estima **representaciones**, no el uso facturado. El cálculo conservador parte
del raw sin coste de llamada nativa; carga al lado MCP el resultado, solicitud de herramienta y
catálogo, no los ids JSON-RPC que no ve el modelo. CPU/RSS son del proceso servidor (incluyen SDK,
validación y auditoría; no son CPU del modelo ni delta atribuible solo al adaptador). El coste de
las lecturas de comprobación se separa del camino normal. El perfil normal no paga el catálogo
nuevo. No se ha medido qué partes de `structuredContent` presenta o cachea cada cliente.

**Por qué hay dos resultados netos:** en el caso explícito, cada fixture es un check registrado
en el workspace de reproducción. En el caso de routing se usan los checks reales del repo: solo
dos fuentes (`pnpm lint`, `pnpm typecheck`) coinciden bajo el contrato de spawn simulado. Una fuente
sin argv conocido o con flags distintos no se sustituye. No instalar MCP para optimizar únicamente
esos dos comandos cortos; el fallback es más económico.

**P3-02, modo optativo:** en los siete casos pequeños aptos para conservar el original completo,
raw 301, compact 499, adaptive 404. Ahorra 95 frente a compact, pero aún cuesta 103 más que raw:
la referencia, el estado y el límite entre datos e instrucciones no son gratis. No cambia el
modo predeterminado. No se midieron tokens totales por tarea, caché ni consumo interno de Astra.
