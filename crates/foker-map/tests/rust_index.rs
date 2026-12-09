//! Indexación de Rust (FSDE 6.1A): ítems, `mod`, `use`, reexportaciones, crates del workspace,
//! tests y límites (crates no declarados, rutas externas, macros).
use foker_map::{
    config::MapConfig,
    engine::{MapEngine, RefreshOptions},
    model::{EdgeKind, FileKind, ProjectMap},
};
use std::{fs, path::Path};

fn write(root: &Path, id: &str, text: &str) {
    let path = root.join(id);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

fn fixture(root: &Path) {
    write(
        root,
        "Cargo.toml",
        "[workspace]\nmembers = [\"crates/*\"]\n[workspace.dependencies]\ncore-lib = { path = \"crates/core-lib\" }\n",
    );
    write(
        root,
        "crates/core-lib/Cargo.toml",
        "[package]\nname = \"core-lib\"\n[dependencies]\nserde.workspace = true\n",
    );
    write(
        root,
        "crates/core-lib/src/lib.rs",
        "//! Raíz.\npub mod model;\nmod util;\npub use model::Order;\npub use util::*;\n\n/// Error del crate.\n#[derive(Debug)]\npub enum CoreError { Missing }\n",
    );
    write(
        root,
        "crates/core-lib/src/model.rs",
        concat!(
            "use std::fmt;\nuse crate::util::{self, clamp as limit};\n\n",
            "/// Pedido.\npub struct Order { pub id: u32, total: i64 }\n\n",
            "pub trait Priced { fn price(&self) -> i64; }\n\n",
            "impl Order {\n    pub fn new(id: u32) -> Self { Order { id, total: limit(0) } }\n    async fn sync(&self) {}\n}\n\n",
            "impl Priced for Order { fn price(&self) -> i64 { self.total } }\n\n",
            "impl fmt::Display for Order { fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, \"{}\", self.id) } }\n\n",
            "pub const MAX: u32 = 10;\n\n",
            "#[cfg(test)]\nmod tests {\n    use super::*;\n    #[test]\n    fn builds() { assert_eq!(Order::new(1).id, util::ONE); }\n}\n",
        ),
    );
    write(
        root,
        "crates/core-lib/src/util.rs",
        "pub const ONE: u32 = 1;\npub fn clamp(v: i64) -> i64 { v.max(0) }\n#[macro_export]\nmacro_rules! twice { ($e:expr) => { $e * 2 }; }\n",
    );
    write(
        root,
        "crates/core-lib/tests/orders.rs",
        "use core_lib::Order;\n#[test]\nfn order_is_built() { let o = Order::new(2); assert_eq!(o.id, 2); }\n",
    );
    write(
        root,
        "crates/app/Cargo.toml",
        "[package]\nname = \"app\"\n[dependencies]\ncore-lib.workspace = true\n",
    );
    write(
        root,
        "crates/app/src/main.rs",
        "use core_lib::{model::Priced, CoreError, clamp};\nfn main() { let o = core_lib::model::Order::new(clamp(1) as u32); let _ = o.price(); let _: Option<CoreError> = None; }\n",
    );
    // Crate que NO declara core-lib: la ruta no debe resolverse hacia él.
    write(
        root,
        "crates/other/Cargo.toml",
        "[package]\nname = \"other\"\n",
    );
    write(
        root,
        "crates/other/src/lib.rs",
        "use core_lib::Order;\nuse serde::Serialize;\npub fn f() {}\n",
    );
}

fn build(root: &Path) -> ProjectMap {
    let mut engine = MapEngine::open(root, MapConfig::default()).unwrap();
    engine.refresh(&RefreshOptions::default()).unwrap();
    engine.map().unwrap().clone()
}

fn has_edge(map: &ProjectMap, kind: EdgeKind, from: &str, to: &str) -> bool {
    map.edges
        .iter()
        .any(|e| e.kind == kind && e.from == from && e.to == to)
}

#[test]
fn rust_items_and_modules_are_indexed() {
    let dir = tempfile::tempdir().unwrap();
    fixture(dir.path());
    let map = build(dir.path());

    let file = |id: &str| map.files.iter().find(|f| f.id == id).unwrap();
    assert_eq!(
        file("crates/core-lib/src/model.rs").language.as_str(),
        "rust"
    );
    assert_eq!(file("crates/core-lib/tests/orders.rs").kind, FileKind::Test);
    assert_eq!(file("crates/core-lib/src/model.rs").kind, FileKind::Source);

    let symbol = |id: &str| {
        map.symbols.iter().find(|s| s.id == id).unwrap_or_else(|| {
            panic!(
                "falta {id}: {:#?}",
                map.symbols.iter().map(|s| &s.id).collect::<Vec<_>>()
            )
        })
    };
    let m = "crates/core-lib/src/model.rs";
    assert_eq!(symbol(&format!("{m}#Order")).kind.as_str(), "struct");
    assert_eq!(symbol(&format!("{m}#Order")).signature, "pub struct Order");
    assert_eq!(
        symbol(&format!("{m}#Order")).doc.as_deref(),
        Some("Pedido.")
    );
    assert_eq!(symbol(&format!("{m}#Priced")).kind.as_str(), "trait");
    assert_eq!(symbol(&format!("{m}#Priced.price")).kind.as_str(), "method");
    let new = symbol(&format!("{m}#Order.new"));
    assert_eq!(new.kind.as_str(), "method");
    assert_eq!(new.signature, "pub fn new(id: u32) -> Self");
    assert_eq!(new.parent.as_deref(), Some(format!("{m}#Order").as_str()));
    assert!(
        symbol(&format!("{m}#Order.sync"))
            .tags
            .contains(&"async".to_owned())
    );
    // Dos `impl` con métodos homónimos no colisionan.
    assert_eq!(symbol(&format!("{m}#Order.price")).kind.as_str(), "method");
    assert_eq!(symbol(&format!("{m}#MAX")).kind.as_str(), "variable");
    assert_eq!(symbol(&format!("{m}#tests")).kind.as_str(), "namespace");
    assert!(
        symbol(&format!("{m}#tests.builds"))
            .tags
            .contains(&"test_case".to_owned())
    );
    assert_eq!(
        symbol("crates/core-lib/src/util.rs#twice").kind.as_str(),
        "macro"
    );
    assert_eq!(
        symbol("crates/core-lib/src/lib.rs#CoreError")
            .doc
            .as_deref(),
        Some("Error del crate.")
    );
    // `impl Priced for Order` en el mismo archivo → arista implements.
    assert!(has_edge(
        &map,
        EdgeKind::Implements,
        &format!("{m}#Order"),
        &format!("{m}#Priced")
    ));
}

#[test]
fn rust_paths_resolve_to_files_and_symbols() {
    let dir = tempfile::tempdir().unwrap();
    fixture(dir.path());
    let map = build(dir.path());
    let lib = "crates/core-lib/src/lib.rs";
    let model = "crates/core-lib/src/model.rs";
    let util = "crates/core-lib/src/util.rs";
    // `pub mod` expone el módulo (reexportación); `mod` privado es un import.
    assert!(has_edge(&map, EdgeKind::Reexports, lib, model));
    assert!(
        has_edge(&map, EdgeKind::Imports, lib, util)
            || has_edge(&map, EdgeKind::Reexports, lib, util)
    );
    // `use crate::util::{self, clamp as limit}` → import y uso del símbolo.
    assert!(has_edge(&map, EdgeKind::Imports, model, util));
    assert!(has_edge(
        &map,
        EdgeKind::UsesSymbol,
        model,
        &format!("{util}#clamp")
    ));
    // El test de integración importa el crate por su nombre y llega al símbolo reexportado.
    let test = "crates/core-lib/tests/orders.rs";
    assert!(has_edge(&map, EdgeKind::Imports, test, lib));
    assert!(has_edge(
        &map,
        EdgeKind::UsesSymbol,
        test,
        &format!("{model}#Order")
    ));
    // Crate dependiente declarado en Cargo.toml: `use` y ruta calificada sin `use`.
    let main = "crates/app/src/main.rs";
    assert!(has_edge(&map, EdgeKind::Imports, main, model));
    assert!(has_edge(
        &map,
        EdgeKind::UsesSymbol,
        main,
        &format!("{lib}#CoreError")
    ));
    // Nombre que solo existe a través de `pub use util::*`.
    assert!(has_edge(
        &map,
        EdgeKind::UsesSymbol,
        main,
        &format!("{util}#clamp")
    ));
    // Crate que no declara la dependencia y crate externo: sin aristas ni diagnósticos.
    let other = "crates/other/src/lib.rs";
    assert!(!map.edges.iter().any(|e| e.from == other));
    assert!(
        !map.diagnostics
            .iter()
            .any(|d| d.file.as_deref() == Some(other))
    );
    // `use super::*` dentro de `mod tests` apunta al propio archivo: sin autoarista.
    assert!(!map.edges.iter().any(|e| e.from == model && e.to == model));
    // `std::…` no genera módulos externos (el esquema solo admite npm:/node:).
    assert!(map.external_modules.iter().all(|m| !m.contains("std")));
    assert_eq!(map.stats.unresolved_imports, 0, "{:#?}", map.diagnostics);
}

#[test]
fn rust_index_is_deterministic() {
    let a = tempfile::tempdir().unwrap();
    let b = tempfile::tempdir().unwrap();
    fixture(a.path());
    fixture(b.path());
    let (ma, mb) = (build(a.path()), build(b.path()));
    assert_eq!(ma.edges, mb.edges);
    assert_eq!(ma.symbols, mb.symbols);
}
