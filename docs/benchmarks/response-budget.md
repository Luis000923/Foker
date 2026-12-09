# FSDE 2.5 · Presupuesto y transporte

Reproducir desde este worktree con `pnpm build` y `node scripts/bench-integration.ts`. El cliente stdio local usa el corpus congelado, un TrustStore temporal y ningún modelo. Las bases de 2.4 siguen siendo 28.824 tokens estimados nativos, 2.568 en Exec Compact, 4.366 para 19 checks explícitos y 29.449 para dos equivalencias (+625). Catálogo anterior 465. Se conservan el orden por nombre, la comparación línea por línea, las terminaciones y los 497 diagnósticos.

| Operaciones acumuladas | Nativo | CLI adaptativo | MCP frío | MCP reutilizado | Extra por una primera página de cada log |
|---:|---:|---:|---:|---:|---:|
| 1 | 1.153 | 204 | 714 | 248 | 226 |
| 2 | 1.173 | 264 | 806 | 340 | 309 |
| 5 | 2.082 | 671 | 1.331 | 865 | 783 |
| 10 | 11.913 | 1.599 | 2.466 | 2.000 | 1.619 |
| 19 | 28.824 | 3.051 | 4.278 | 3.812 | 3.773 |

Estimador congelado `bytes-lf/3.2@1`. Nativo carga solo la salida. CLI incluye texto del comando y resumen adaptativo a presupuesto 600. MCP incluye nombre y argumentos (377 en total) y resultados serializados (3.435, con 2.660 de texto); en frío también carga catálogo (427) e instrucción (39). Cobrar solo el texto daría una cota menor. Presentación, caché y uso facturado de cada cliente siguen sin medirse. Compact de 2.4 y la columna CLI tienen contabilidades diferentes.

**Equilibrio.** Para un coste fijo F y ahorro variable por operación S positivo se amortiza a partir de techo(F/S); si S es nulo o negativo, repetir no amortiza. Para la mezcla real se acumula el ahorro por fixture. El primer fixture explícito ya amortiza MCP frente a nativo. Frente al CLI, MCP cuesta más en los cinco prefijos incluso con conexión caliente. En las dos equivalencias, usar MCP cuesta 29.402 (+578), con +112 incluso sin el fijo de 466. La política elige nativo y CLI respectivamente y obtiene 28.823, esencialmente empate con nativo. El benchmark proporciona costes conocidos del corpus al router, como ocurriría con un perfil previo. La diferencia de un token no justifica predecir ahorro en tareas nuevas. Los operadores sin estimaciones conservan la ruta nativa en modo automático.

**P3-02.** Siete salidas caben íntegras en el digest pequeño. Original 301, Compact 499, CLI adaptativo 404 antes de la llamada. En cinco salidas de menos de 64 tokens, las respuestas MCP serializadas cuestan entre 65 y 113. Se conserva estado, exit y referencia también en clientes de solo texto. Forzar una referencia para todas las salidas haría pagar otra llamada para ver incluso una línea útil.

## Perfil stdio

Bytes UTF-8 de frames JSON-RPC, incluido LF. La negociación de capacidades viaja dentro de initialize. No se atribuyen tokens de modelo al handshake. La contabilidad excluye stderr, pipes del sistema y envoltorios privados del cliente.

| Operación | Veces | Cliente → servidor | Servidor → cliente |
|---|---:|---:|---:|
| initialize | 1 | 155 | 179 |
| initialized | 1 | 55 | 0 |
| tools/list, incluida consulta repetida | 2 | 119 | 2.799 |
| foker_exec | 19 | 2.282 | 11.647 |
| foker_log, incluidas continuación y denegación | 21 | 2.305 | 12.523 |

El catálogo serializado ocupa 1.364 bytes. Entrada/salida/descripción de exec consumen 143/205/51 bytes y las de log 253/256/46. Se conservaron esquemas y avisos de efectos. En los 19 resultados exec los objetos de control ocupan 829 bytes, incluidos 190 de valores ref serializados. Una continuación real añadió 128/464 bytes y 158 tokens estimados de llamada y respuesta. Una referencia desconocida costó 109/309 bytes. Tras reconectar se repitieron handshake y catálogo (59/1.399 bytes para listar), y la referencia anterior fue rechazada. Si el cliente reinyecta el catálogo en las 19 llamadas, el coste explícito sube a 11.964.

En una corrida Linux/Node 22, initialize tardó 154 ms; mediana/máximo de exec 20/128 ms; pared 869 ms, CPU servidor 757 ms y RSS máxima 164.080 KiB. Estas tres últimas cifras incluyen el cliente de prueba en la pared y las sondas en la sesión, la CPU y RSS corresponden solo al servidor original. El proceso de reconexión se mide aparte. Integridad de exit 19/19, clasificación 19/19, 0 sustituciones falsas y 497 diagnósticos recuperables en los logs conservados. Consultar la matriz 2.4 para los niveles de prueba por cliente.
