# FSDE-000 · Checkpoint de bootstrap

**Estado:** listo para la auditoría. **Base:** `44890f8ae627c36479c550a3ac15e4427e8442b2`,
Foker local 0.1.2, Node 22.23.2, Linux. El protocolo de sesión está en [AGENTS.md](../../AGENTS.md).

## Evidencia de la primera sesión

Antes de editar había 400 archivos versionados y siete `SKILL.md` versionados.
El Project Map incluyó 175 archivos de otro checkout bajo `.claude/worktrees/`.
En la consulta «Comprender el comando map», cuatro de los siete archivos
seleccionados procedían de ese checkout, incluido el módulo al que el índice
atribuía una dependencia del ancla.

| Observación local | Antes de editar | Al cerrar el incremento |
|---|---:|---:|
| Archivos indexados | 318 | 145 |
| Símbolos indexados | 2538 | 1100 |
| Archivos de otro worktree en el pack | 4 | 0 |
| Ancla correcta presente | sí | sí |
| Bytes UTF-8 del texto del pack | 2762 | 2766 |
| Tokens del pack estimados por Foker | 865 | 866 |

**Decisión.** Excluir el directorio local de worktrees en el `.gitignore` raíz.
El descubridor existente aplica esa regla al refrescar y conserva cada checkout
como raíz independiente. Se añadieron dos archivos indexables durante el incremento.
El tamaño del mapa depende del checkout y de sus archivos de trabajo.

## Repetir desde la raíz

```sh
node packages/cli/dist/bin.js map
node scripts/fsde-probe.mjs
node packages/cli/dist/bin.js map --check
pnpm exec vitest run packages/cli/test/fsde-bootstrap.test.ts packages/cli/test/main.test.ts
```

La sonda fija tarea, ancla, intención y presupuesto de 1000. Devuelve rutas,
hash, bytes y presupuesto del pack. Sale con fallo si falta el ancla o aparece
otro worktree de Claude. La prueba reproduce la exclusión al refrescar un índice
previo en un directorio temporal, incluso en una máquina sin worktrees de Claude.

El presupuesto utiliza `bytes-lf/3.2@1`. La sesión midió bytes y selección de
archivos. Consumo facturado, caché, razonamiento, coste, latencia comparativa y
calidad de tareas completas quedan sin medir. El hallazgo corrige el alcance
del contexto; la estimación del pack quedó prácticamente igual.

## Reanudar en Fase 1

1. Revisar `git status --short` y ejecutar la sonda. Verificar en Git el alcance de los cambios antes de atribuir diferencias al motor.
2. Auditar el checkout activo mediante manifiestos y símbolos. Partir de `docs/context-engine.md`, `docs/project-map.md`, `packages/cli/src/registry.ts` y `scripts/bench-tokens.ts` según la pregunta. Confirmar cada capacidad en código y pruebas.
3. Registrar por causa una evidencia o «sin medir». Siguen pendientes la investigación con fuentes primarias, las capacidades por cliente y el benchmark de coste por tarea.

Si el CLI falla, el protocolo de recuperación de AGENTS.md permite revisar código y
pruebas con Git. El índice se puede regenerar con el CLI recompilado. La configuración
de clientes se verifica por separado de las métricas del repositorio.
