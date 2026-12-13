# FPC · Compatibilidad multiplataforma · Índice y checkpoint

**Estado (2026-12-12):** FPC-1A candidato (tarea `tsk_01M9N44JYA22A7FNVPBFNYBQP2`, base `fd1f7d7`).
FPC-002 resultó un **defecto de integridad del motor FTIE**: diagnóstico y propuesta en
[fpc-1a.md](fpc-1a.md) §2, pendiente de decisión del PM. FTIE-7.1 en espera hasta resolver el CI.

| Documento | Contiene | Abrir cuando |
|---|---|---|
| [fpc-0.md](fpc-0.md) | Auditoría en `fd1f7d7` (2026-12-11): matrices, hallazgos FPC-001…021, evidencia E0-E4, fuentes, roadmap | Necesites el diagnóstico de partida |
| [fpc-1a.md](fpc-1a.md) | FPC-002 (causa raíz y reproducción), FPC-011, diseño de capacidades FPC-001, CI del PR #7 | Tocar CI, notas de attestation o garantías por plataforma |
| [evidence/](evidence/) | `fpc002-notes-race.sh` (git puro), `fpc002-barrier.mjs` (Foker con barrera) | Reproducir FPC-002 |

## Decisiones vigentes (dirección técnica aceptada por el PM)

- Arquitectura híbrida C: APIs estándar compartidas y adaptadores solo donde haya diferencias reales.
  Sin `packages/platform` por ahora.
- `unsafe_code = deny` se mantiene; sin dependencias innecesarias.
- Windows sin dependencia obligatoria de WSL; macOS sin dependencia obligatoria de Homebrew.
- Sin overrides para garantías obligatorias ausentes: en `enforced`, una garantía obligatoria ausente o
  desconocida bloquea la operación que depende de ella.
- Objetivos de soporte (no declarados oficiales hasta tener evidencia nativa suficiente):

| Nivel | Plataformas |
|---|---|
| Tier 1 | Linux x64 GNU, Linux ARM64 GNU, Windows x64, macOS ARM64 |
| Tier 2 | Windows ARM64, macOS Intel, WSL2 sobre ext4 |
| Experimental | Linux musl |

## Estado de los hallazgos

Solo cambios respecto de [fpc-0.md](fpc-0.md); el resto sigue como allí.

| ID | Estado | Evidencia |
|---|---|---|
| FPC-002 | Causa demostrada: `git notes add` concurrente pierde notas sin error; tarea `COMPLETED` sin attestation. **No corregido** (toca FTIE) | Reproducción local E3 (Linux x64); CI E4 en L64, MA, W64 |
| FPC-011 | Corregido en el test, con controles positivo y negativo | Linux x64 E3; Windows/macOS NOT_TESTED hasta el próximo CI |
| FPC-001 | Diseño mínimo de capacidades; sin implementar | E1 |
| FPC-015 | Explicado; propuesta de ruleset sin aplicar | E2 (API de GitHub) |

## Validación local de FPC-1A (Linux x64 únicamente)

| Comprobación | Resultado |
|---|---|
| `pnpm lint` | OK |
| `pnpm typecheck` | OK |
| `pnpm test:ts` | 51 archivos, 425 tests OK (incluido el test concurrente, que en local gana la carrera) |
| `cargo test --workspace` | 33 OK |
| Tests de filemode (`-t "bit de ejecución\|filemode"`) | OK; también con `core.filemode=false` forzado |
| `fpc002-barrier.mjs` | `sequential`: 0 fallos · `barrier`: 6/20 rondas sin attestation |

No se afirma nada de Windows ni de macOS a partir de estas pruebas.

## Próxima acción

1. PM: decidir la corrección de FPC-002 ([fpc-1a.md](fpc-1a.md) §2.6) y quién la implementa (FTIE).
2. PM: aplicar el ruleset de [fpc-1a.md](fpc-1a.md) §5.3 cuando el CI vuelva a estar verde.
3. Después: FPC-2 (capacidades FTIE) dentro de FTIE-7, con autorización.
