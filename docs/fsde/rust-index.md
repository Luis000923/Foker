# FSDE 6.1A · Indexación estructural de Rust

Tarea `tsk_01M9D70MWKNHNVGMKQN5QZ0HKP`. Base `f4f0ad8`. Código: [`crates/foker-map/src/rust.rs`](../../crates/foker-map/src/rust.rs),
pruebas: [`crates/foker-map/tests/rust_index.rs`](../../crates/foker-map/tests/rust_index.rs). Resultados en
[retrieval-v61.md](../benchmarks/retrieval-v61.md).

## Auditoría (antes del cambio)

- `Language` solo admitía `.ts/.tsx/.js/.jsx` (`discover.rs`); los `.rs` no llegaban al descubrimiento.
  El esquema (`project-map.schema.json`) fijaba `language` a esos cuatro valores y `schema_version: 1`.
- El workspace ya enlazaba `tree-sitter 0.27`. La gramática oficial `tree-sitter-rust 0.24.2` es
  compatible y se añade como única dependencia nueva. No se necesita `toml`: `Cargo.toml` se lee con
  un analizador mínimo de secciones y claves, sin evaluar valores.
- `ParsedFile` (símbolos, imports, exports, referencias) es independiente del lenguaje: el extractor de
  Rust lo reutiliza y el grafo, el PageRank, `uses_symbol`, la caché y el contexto no cambian.
- Consumidores de `project.packages`: `engine/src/tasks/gates.ts` (paquetes afectados → checks por
  paquete) y `mcp/src/scope.ts` (globs de alcance). Añadir los crates como paquetes cambiaría qué checks
  se ejecutan y el alcance derivado. **Decisión:** los crates no entran en `packages` ni hay aristas
  `package_depends` para Cargo; `Cargo.toml` solo alimenta al resolutor (qué crate puede importar a cuál).
- `external_modules` solo admite `npm:`/`node:` en el esquema. Los crates externos (`std`, `serde`…)
  no generan aristas ni módulos externos.

## Representación

| Rust | `symbols[].kind` | Notas |
|---|---|---|
| `fn` libre | `function` | `#[test]`, `#[tokio::test]` → tag `test_case`; `async fn` → tag `async` |
| `fn` en `impl` o `trait` | `method` | padre = tipo si se declara en el mismo archivo; si no, `Tipo.metodo` sin padre |
| `struct`, `union` | `struct` (nuevo) | contrato completo en L1/L2, como `interface` |
| `trait` | `trait` (nuevo) | sus firmas son `method` hijos |
| `enum` / `type` | `enum` / `type_alias` | |
| `const`, `static` | `variable` | firma sin valor |
| `mod x { … }` | `namespace` | sus ítems cuelgan de él |
| `macro_rules!` | `macro` (nuevo) | exportada solo con `#[macro_export]` |
| `impl Trait for Tipo` | arista `implements` | solo si `Tipo` y `Trait` se resuelven (mismo archivo o binding) |

| Rust | Import / arista |
|---|---|
| `mod x;` | `imports` al archivo del módulo |
| `pub mod x;` | `reexports` (como un barrel, sin aplanar nombres) |
| `use a::b::{C, D as E}` | `imports` + `uses_symbol` por cada binding usado |
| `pub use a::B` / `pub use a::*` | `reexports` + entrada en la tabla de exports (se sigue en cadena) |
| Ruta calificada sin `use` (`crate::m::X`, `otro_crate::m::f`) | `imports` sin `uses_symbol` (máx. 256 por archivo) |

## Niveles de certeza

- **Sintáctico confirmado** (tree-sitter): ítems, visibilidad, atributos, árboles `use`, `mod`, `impl`.
- **Heurístico**: ruta → archivo (`a::b` → `a/b.rs` o `a/b/mod.rs`; prefijo más largo), validación del
  resto de la ruta contra los nombres del archivo (siguiendo `pub use …::*` hasta 4 saltos), métodos de
  `impl` de tipos declarados en otro archivo, rutas uniformes de 2018 (un nombre sin prefijo se busca
  como módulo hijo y, si no existe, se trata como externo) y crates del workspace (solo si el crate que
  importa los declara en `[dependencies]`, `[dev-dependencies]` o `[build-dependencies]`, o es el mismo).
- **No resuelto** (requeriría análisis semántico, p. ej. rust-analyzer): ítems o módulos generados por
  macros, `#[path = …]`, `include!`, código de `build.rs`/`OUT_DIR`, evaluación de `cfg`, tipos y
  métodos (`x.metodo()` no crea arista), traits implementados fuera del archivo y reexportaciones que
  cruzan crates externos. Un `use` estricto que no resuelve emite `FKR-MAP-104`; una ruta calificada
  sin `use` que no resuelve se descarta sin diagnóstico.

**rust-analyzer** no se incorpora: añadiría un proceso externo, una dependencia del toolchain y
latencia de segundos por arranque, y en este repo la resolución sintáctica deja 0 imports Rust sin
resolver (sección siguiente). No hay evidencia de beneficio que justifique el coste.

## Compatibilidad del esquema

- `MAP_SCHEMA_VERSION` y el `const` del esquema pasan de 1 a 2; `EXTRACTOR_VERSION` de 1 a 2 y
  `generator.parsers` incluye `rust`. Un mapa v1 en disco se trata como caché inválida y se reconstruye
  (mecanismo existente en `model.rs`: `schema_version incompatible`); la caché de parseo se descarta
  porque cambian las gramáticas. No hay migración: la reconstrucción es completa y determinista.
- Cambios aditivos para lectores TS: `language` admite `rust`; `kind` admite `struct`, `trait`, `macro`.
  Tipos regenerados con `pnpm --filter @foker/schemas generate`; ejemplo del esquema actualizado.
- El contexto trata `struct` y `trait` como contratos (`SymbolKind::is_type_contract`), igual que
  `interface`, `type_alias` y `enum`.

## Seguridad y límites

- El descubrimiento no cambia: `.gitignore`, `node_modules`/`.git`/`.foker`, frontera de checkouts
  anidados, enlaces simbólicos solo dentro del root y `secret_globs` antes de leer. `Cargo.toml` se
  descubre como manifiesto, con los mismos filtros.
- El resolutor solo devuelve ids del conjunto descubierto: una ruta en el código no puede apuntar fuera
  del root ni a archivos excluidos (el contenido del archivo es dato, no instrucción).
- Límites: 256 rutas calificadas por archivo, 4 saltos de reexportación glob, sin autoaristas, mismo
  `max_file_bytes` y `max_files`. Determinista: dos construcciones del mismo árbol dan aristas y
  símbolos idénticos (prueba `rust_index_is_deterministic`).
