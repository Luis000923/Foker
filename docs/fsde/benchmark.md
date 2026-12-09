# FSDE · Benchmark A/B de sesiones reales (Fase 1)

**A** = herramientas nativas del agente; **B** = primero el CLI de Foker (`context --budget 1000`,
`task list`), verificación nativa después. Mismo fixture (subconjunto de `44890f8`, tar SHA-256
`37232d8b…`), mismo prompt salvo la instrucción de rama, sesiones independientes y efímeras, orden
A/B alternado. Harness: [`scripts/fsde-sessions.py`](../../scripts/fsde-sessions.py). Criterio de
aceptación = cadenas de oro literales en la respuesta + comprobaciones por caso (fijadas antes de correr).

## Claude Code 2.1.337 · `sonnet` · effort `low` · 3 repeticiones (42 sesiones, 2026-12-09)

Sin ajustes de usuario, sin MCP, sin persistencia; herramientas `Bash, Read, Grep, Glob` (+`Edit` en
`corregir`). Tokens **medidos** (`usage` del cliente): entrada fresca + escritura y lectura de caché + salida.

| Caso | Rama | Completadas | Tokens totales (mediana) | Lectura caché (mediana) | Salida (mediana) | Comandos (mediana) | Bytes de comandos (mediana) | Segundos (mediana) | Tokens por tarea completada |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| localizar | A | 3/3 | 24932 | 20703 | 298 | 2 | 1202 | 5.8 | 24920 |
| localizar | B | 3/3 | 26325 | 21455 | 261 | 2 | 2942 | 5.8 | 26313 |
| consumidor | A | 3/3 | 25351 | 20537 | 364 | 2 | 2374 | 6.8 | 25330 |
| consumidor | B | 3/3 | 27896 | 21972 | 451 | 3 | 4323 | 7.7 | 30143 |
| modulo | A | 3/3 | 26581 | 20693 | 765 | 2 | 3700 | 9.7 | 27406 |
| modulo | B | 0/3 | 30458 | 22786 | 690 | 3 | 7417 | 8.9 | nan |
| corregir | A | 3/3 | 36636 | 31199 | 554 | 4 | 2426 | 9.3 | 36643 |
| corregir | B | 3/3 | 37264 | 31713 | 438 | 3 | 3058 | 7.9 | 37190 |
| pruebas | A | 3/3 | 35290 | 29541 | 677 | 3 | 7616 | 8.5 | 35063 |
| pruebas | B | 3/3 | 35795 | 29863 | 561 | 3 | 3268 | 7.9 | 35625 |
| reanudar | A | 3/3 | 19608 | 12423 | 255 | 1 | 6104 | 4.8 | 19313 |
| reanudar | B | 2/3 | 16401 | 12447 | 272 | 1 | 789 | 5.2 | 24606 |
| revisar | A | 3/3 | 25548 | 20687 | 703 | 2 | 1364 | 10.1 | 25471 |
| revisar | B | 3/3 | 26156 | 21141 | 695 | 2 | 1684 | 10.5 | 26478 |
| **todas** | A | 21/21 | | | | | | | 27735 |
| **todas** | B | 17/21 | | | | | | | 36310 |

| Rama | Tokens totales | Lectura caché | Escritura caché | Salida | Coste equivalente reportado (USD) | Comandos | Bytes de comandos | Segundos |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 582 436 | 463 584 | 107 884 | 10 838 | 0,587 | 50 | 69 878 | 167 |
| B | 617 264 | 500 342 | 106 472 | 10 314 | 0,579 | 51 | 74 225 | 167 |

**Lectura.**
- Con el criterio estricto, B completa 17/21 y A 21/21. Revisión manual de los 4 fallos de B: en los 3 de
  `modulo` el contenido es correcto pero cita `map.ts:26` en vez de la ruta completa exigida; en
  `reanudar` #2 escribe «FSDE-017 – verificar…» con guion. Son falsos negativos de formato, pero también
  una diferencia real: tras leer el pack, B cita rutas abreviadas. Con revisión manual, 21/21 en ambas.
- Coste por tarea completada: A 27 735 tokens; B 36 310 (estricto) o 29 393 (revisión manual). **No hay
  ahorro demostrado**: B gasta un 6 % más de tokens totales y el mismo coste y tiempo.
- Más del 80 % de los tokens de cada sesión son lectura de caché, dominada por el prefijo fijo del
  cliente (~20 k tokens por petición). En tareas de 1–3 comandos sobre un fixture de ~40 archivos, `grep` ya es barato y el pack se
  suma a la verificación nativa en vez de sustituirla (`modulo`: 7 417 B de comandos en B frente a 3 700 en A).
- Donde Foker sí reduce lo que entra al contexto: `reanudar` (789 B frente a 6 104 B; mediana 16 401 frente a
  19 608 tokens) y `pruebas` (3 268 B frente a 7 616 B).
- Efecto caché: la escritura de caché solo aparece en la primera petición de cada sesión; la lectura
  crece con cada turno. Las repeticiones 2–3 no abaratan la sesión siguiente: cada sesión es efímera.

## Codex 0.174.0 · `gpt-6.2-sol` · effort `low` · 1 repetición, 4 casos (sesión anterior)

| Caso | Rama | Completadas | Tokens totales (mediana) | Lectura caché (mediana) | Salida (mediana) | Comandos (mediana) | Bytes de comandos (mediana) | Segundos (mediana) | Tokens por tarea completada |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| localizar | A | 1/1 | 113324 | 102656 | 368 | 5 | 3211 | 17.3 | 113324 |
| localizar | B | 1/1 | 74148 | 68096 | 286 | 3 | 2921 | 14.2 | 74148 |
| consumidor | A | 1/1 | 93200 | 86656 | 383 | 4 | 6909 | 18.7 | 93200 |
| consumidor | B | 1/1 | 73600 | 63232 | 225 | 3 | 2224 | 15.7 | 73600 |
| modulo | A | 1/1 | 98665 | 90240 | 533 | 4 | 7872 | 21.3 | 98665 |
| modulo | B | 1/1 | 74775 | 68352 | 379 | 3 | 4503 | 17.2 | 74775 |
| corregir | A | 0/1 | 115597 | 108032 | 404 | 5 | 8086 | 18.0 | nan |
| corregir | B | 0/1 | 114374 | 102144 | 370 | 5 | 3687 | 22.5 | nan |
| **todas** | A | 3/4 | | | | | | | 140262 |
| **todas** | B | 3/4 | | | | | | | 112299 |

Muestra mínima (n = 1). `corregir` falló en ambas ramas por un defecto del harness, ya corregido: exigía
que `git diff` mostrara `shrink.ts`, pero reparar el defecto sembrado deja el diff vacío. La rama B de
esa sesión además chocó con FSDE-P1-03 (shim llamado `foker`). La repetición validada (28 sesiones)
falló entera por límite de uso de la cuenta de Codex: sin datos.

## Límites y siguiente medición

- El fixture es pequeño a propósito (reproducible y barato); favorece a A. El efecto de Foker esperado
  está en repos grandes y sesiones largas, donde el historial se relee en cada turno ([perfil](perfil.md)).
  Siguiente corrida: árbol completo de Foker y tareas multi-paso.
- Criterios a versionar antes de la próxima corrida: aceptar ruta relativa con número de línea y
  normalizar guiones. No se aplican a los datos de esta corrida.
- Sin datos: razonamiento de Claude Code, coste real de suscripción, latencia del proveedor aislada.
- Reproducir: `python3 scripts/fsde-sessions.py --client claude --repeat 3 --out ab.jsonl` y
  `--summary ab.jsonl`. Los JSONL crudos no se versionan (contienen respuestas completas).
