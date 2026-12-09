# Benchmark FTIE-3 · Trusted Identity Engine

Reproducir: `pnpm build && node --experimental-strip-types scripts/bench-ftie3.ts --json docs/benchmarks/ftie-3.json`.
Datos: [ftie-3.json](ftie-3.json).

- Máquina de desarrollo: Node v22.23.2 y OpenSSH 10.6p2.
- n = 50; las operaciones en memoria, n = 500.
- Claves ed25519 sintéticas en un temporal.
- Solo se mide procesamiento. El tiempo humano (leer el resumen, teclear la passphrase, tocar la llave)
  no se mide y domina cualquier aprobación real.
- No se ejecutan modelos.

| Operación | p50 (ms) | p95 (ms) |
|---|---|---|
| Generar desafío | 0,004 | 0,013 |
| Serializar (JSON canónico) | 0,014 | 0,044 |
| Analizar (estricto) | 0,013 | 0,017 |
| Validar identidad | 0,004 | 0,006 |
| Verificar firma (`ssh-keygen -Y verify`) | 3,79 | 4,82 |
| Resolver modo y reproducir registro (git y verificación del génesis) | 17,7 | 19,8 |
| Persistir pendiente | 0,093 | 0,175 |
| Consumir (pendiente, marcador `O_EXCL` y `fsync`, `applied`) | 0,48 | 0,66 |
| Detectar replay | 0,062 | 0,114 |
| Génesis completo (desafío, firma y aplicación) | 50,3 | — |

Recursos y almacenamiento:

- Proceso completo: 545 ms de CPU de usuario y 292 ms de sistema. RSS de 143,5 MB, sobre todo por Node
  y el motor cargado.
- Tamaños:
  - desafío: 629 B;
  - firma: 310 B;
  - registro con una identidad: 1540 B;
  - `authz/` tras 52 consumos: 49 KB, unos 0,9 KB por autorización.
- Salida: `describeChallenge` usa unos 158 tokens por desafío.

Lectura:

- El coste dominante es lanzar `ssh-keygen` (unos 4 ms) y resolver el repositorio con Git (unos 18 ms).
  Las dos cosas ocurren una vez por acción humana.
- Una aprobación firmada añade menos de 30 ms de procesamiento al submit y a la transición.
