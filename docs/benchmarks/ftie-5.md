# Benchmark FTIE-5 · Coordinador transaccional, locks y persistencia durable

Reproducir:

```sh
pnpm build
TMPDIR=<directorio en disco> node scripts/bench-ftie5.ts --n 30 \
  --baseline <checkout FTIE-4>/packages/engine/dist/index.js --json docs/benchmarks/ftie-5.json
```

Datos: [ftie-5.json](ftie-5.json). La línea base FTIE-4 es el motor del CLI aprobado en `4e38b94`.

- Máquina de desarrollo, Node v22, `TMPDIR` en ext4 (`ext2/ext3` según `stat -f`). Un `tmpfs`
  falsea `fsync`.
- Repositorios, trust y desafíos sintéticos y temporales.
- Sin modelos: los tokens se estiman con `bytes-lf/3.2@1`.
- Escenarios con n = 30; los de commit, con n = 5.

| Medida | p50 (ms) | p95 (ms) |
|---|---|---|
| Escritura durable (`fsync` archivo + directorio, 2 KB) | 0,79 | 1,53 |
| Escritura + `rename` sin `fsync` (referencia) | 0,10 | 0,26 |
| Lock: adquirir + liberar, sin contención | 1,03 | 1,51 |
| Lock: 8 adquirentes concurrentes (total) | 29,3 | 33,8 |
| Ciclo del ledger (`begin` + `cancel`), **FTIE-5** | 38,0 | 49,4 |
| Ciclo del ledger (`begin` + `cancel`), **FTIE-4** | 12,6 | 14,8 |
| Consumo de autorización (marcador + `applied`) | 1,58 | 2,04 |
| `task commit` atestado | 138,9 | 143,8 |
| Recuperación del commit tras `SIGKILL` después de `update-ref` | 18,7 | 19,3 |
| `foker recover` del repositorio (2 tareas) | 16,6 | 19,2 |

Otros datos:

- Almacenamiento por tarea cancelada: 1570 bytes en FTIE-4 y en FTIE-5. El journal se borra al
  confirmar.
- Informe de `recover` en JSON: 103 tokens estimados.
- Recuperación: 5 de 5 hijos terminados con `SIGKILL` y 5 de 5 tareas completadas sin crear otro commit.
- Proceso completo del benchmark: 1,85 s de CPU de usuario, 1,32 s de sistema y 185 MiB de RSS.

Lectura:

- **El coste es `fsync`.** Cada transición escribe de forma durable el journal, el evento, el registro
  y el ancla, con unos 4 `fsync` de archivo y 4 de directorio. En ext4 eso triplica el ciclo del ledger
  (+25 ms).
  - Es una operación por acción humana o por paso de la tarea, no un bucle caliente.
  - El submit (~230 ms en FTIE-4) y el commit (~135 ms) dominan igualmente.
- **Locks.** El `link()` + `fsync` del directorio cuesta ~1 ms. Con 8 competidores, el total crece de
  forma lineal (~3,7 ms por adquisición), sin esperas largas.
- **Recuperación.** Es barata y no depende del tamaño del repositorio. Para localizar el commit
  recorre `parent..HEAD` y lee la nota.
- **No medido.**
  - RAM por operación: solo el RSS del proceso completo.
  - Tokens de sesiones reales: FTIE-5 no cambia contexto ni MCP.
  - Otros sistemas de archivos.
