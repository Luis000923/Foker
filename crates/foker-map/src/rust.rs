//! Indexación estructural de Rust con tree-sitter (FSDE 6.1A).
//!
//! El extractor reutiliza el modelo de `parse.rs` (símbolos, imports, exports y referencias) y el
//! resolutor traduce rutas `use` y rutas calificadas a archivos del mapa. Distingue tres niveles de
//! certeza, que se documentan en `docs/fsde/rust-index.md`:
//!
//! - **Sintáctico confirmado**: ítems (`fn`, `struct`, `enum`, `trait`, `impl`, `mod`, `const`,
//!   `static`, `type`, `macro_rules!`), visibilidad, atributos `#[test]` y declaraciones `use`.
//! - **Heurístico**: correspondencia ruta → archivo (`a::b` → `a/b.rs` o `a/b/mod.rs`), métodos de
//!   `impl` sobre tipos de otro archivo, rutas calificadas sin `use` y crates del workspace
//!   declarados en `Cargo.toml`.
//! - **No resuelto** (requeriría resolución semántica, p. ej. rust-analyzer): macros que generan
//!   ítems o módulos, `#[path]`, `include!`, código de `build.rs`/`OUT_DIR`, `cfg` evaluado,
//!   reexportaciones a través de crates externos y resolución de tipos o traits.
//!
//! El código del archivo se trata como datos: nada de lo que contiene cambia rutas fuera del
//! conjunto de archivos ya descubiertos (la resolución solo devuelve ids de ese conjunto).

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;

use tree_sitter::Node;

use crate::discover::Candidate;
use crate::parse::{
    ExportEntry, Exported, Heritage, Import, ImportBinding, ImportKind, Imported, MAX_DOC_CHARS,
    MAX_SIGNATURE_CHARS, ParsedFile, Relation, Symbol, SymbolKind, collapse, named_children,
    range_of, tidy, truncate,
};
use crate::resolve::Outcome;

/// Rutas calificadas sin `use` que se registran por archivo, como máximo (límite de recursos).
const MAX_INLINE_PATHS: usize = 256;

/// Extrae símbolos, imports, exports y referencias de un árbol de Rust.
pub(crate) fn extract(
    root: Node,
    src: &[u8],
) -> (
    Vec<Symbol>,
    Vec<Import>,
    Vec<ExportEntry>,
    BTreeMap<String, u32>,
) {
    let mut x = Extractor {
        src,
        symbols: Vec::new(),
        imports: Vec::new(),
        exports: Vec::new(),
        name_counts: HashMap::new(),
        locals: BTreeMap::new(),
    };
    let types = x.declared_types(root, &[]);
    x.items(root, &[], None, false, &types);
    x.inline_paths(root, &[]);
    let refs = x.count_refs(root);
    (x.symbols, x.imports, x.exports, refs)
}

struct Extractor<'a> {
    src: &'a [u8],
    symbols: Vec<Symbol>,
    imports: Vec<Import>,
    exports: Vec<ExportEntry>,
    name_counts: HashMap<String, u32>,
    /// Nombre local introducido por `use` → ruta normalizada.
    locals: BTreeMap<String, String>,
}

/// Hoja de un árbol `use`.
struct Leaf {
    path: Vec<String>,
    alias: Option<String>,
    glob: bool,
}

impl<'a> Extractor<'a> {
    fn text(&self, node: Node) -> &'a str {
        node.utf8_text(self.src).unwrap_or("")
    }

    fn slice(&self, start: usize, end: usize) -> &'a str {
        std::str::from_utf8(&self.src[start..end.max(start)]).unwrap_or("")
    }

    fn qualified(&mut self, parent: Option<&str>, name: &str) -> String {
        let base = match parent {
            Some(p) => format!("{p}.{name}"),
            None => name.to_owned(),
        };
        let count = self.name_counts.entry(base.clone()).or_insert(0);
        *count += 1;
        if *count == 1 {
            base
        } else {
            format!("{base}~{count}")
        }
    }

    /// Firma: desde el ítem hasta su cuerpo (o hasta `=` en constantes), sin cuerpo.
    fn header(&self, node: Node, body: Option<Node>) -> String {
        let end = body.map_or(node.end_byte(), |b| b.start_byte());
        let text = tidy(&collapse(self.slice(node.start_byte(), end)));
        truncate(
            text.trim_end_matches([' ', '{', ';']).to_owned(),
            MAX_SIGNATURE_CHARS,
        )
    }

    /// Atributos (`#[...]`) y comentarios de documentación inmediatamente anteriores.
    fn preamble(&self, node: Node) -> (Vec<&'a str>, Option<String>) {
        let mut attrs = Vec::new();
        let mut doc = Vec::new();
        let mut cur = node.prev_named_sibling();
        let mut next_row = node.start_position().row;
        while let Some(prev) = cur {
            if prev.end_position().row + 1 < next_row {
                break;
            }
            match prev.kind() {
                "attribute_item" => attrs.push(self.text(prev)),
                "line_comment" => {
                    let t = self.text(prev);
                    match t.strip_prefix("///") {
                        Some(rest) if !rest.starts_with('/') => doc.push(rest.trim()),
                        _ => break,
                    }
                }
                _ => break,
            }
            next_row = prev.start_position().row;
            cur = prev.prev_named_sibling();
        }
        doc.reverse();
        let paragraph: Vec<&str> = doc
            .iter()
            .copied()
            .skip_while(|l| l.is_empty())
            .take_while(|l| !l.is_empty())
            .collect();
        let doc = (!paragraph.is_empty())
            .then(|| truncate(collapse(&paragraph.join(" ")), MAX_DOC_CHARS));
        (attrs, doc)
    }

    /// `async` y `test_case` (`#[test]`, `#[tokio::test]`…), ordenadas.
    fn fn_tags(&self, node: Node, attrs: &[&str]) -> Vec<String> {
        let mut tags = Vec::new();
        if named_children(node).iter().any(|c| {
            c.kind() == "function_modifiers"
                && self.text(*c).split_whitespace().any(|w| w == "async")
        }) {
            tags.push("async".to_owned());
        }
        if attrs.iter().any(|a| is_test_attr(a)) {
            tags.push("test_case".to_owned());
        }
        tags
    }

    fn is_pub(&self, node: Node) -> bool {
        named_children(node)
            .iter()
            .any(|c| c.kind() == "visibility_modifier")
    }

    fn field_text(&self, node: Node, field: &str) -> Option<&'a str> {
        node.child_by_field_name(field).map(|n| self.text(n))
    }

    /// Nombre simple del tipo de un `impl` (`Foo<T>` → `Foo`, `a::Foo` → `Foo`, `&Foo` → `Foo`).
    fn type_name(&self, node: Node) -> Option<String> {
        match node.kind() {
            "type_identifier" | "primitive_type" => Some(self.text(node).to_owned()),
            "generic_type" => node
                .child_by_field_name("type")
                .and_then(|t| self.type_name(t)),
            "scoped_type_identifier" => node
                .child_by_field_name("name")
                .map(|n| self.text(n).to_owned()),
            "reference_type" => node
                .child_by_field_name("type")
                .and_then(|t| self.type_name(t)),
            _ => None,
        }
    }

    /// Tipos declarados en cada módulo en línea, para asociar los `impl` que los preceden.
    fn declared_types(&self, node: Node, module: &[String]) -> HashSet<(Vec<String>, String)> {
        let mut out = HashSet::new();
        for child in named_children(node) {
            match child.kind() {
                "struct_item" | "enum_item" | "union_item" | "trait_item" | "type_item" => {
                    if let Some(name) = self.field_text(child, "name") {
                        out.insert((module.to_vec(), name.to_owned()));
                    }
                }
                "mod_item" => {
                    if let (Some(name), Some(body)) = (
                        self.field_text(child, "name"),
                        child.child_by_field_name("body"),
                    ) {
                        let mut inner = module.to_vec();
                        inner.push(name.to_owned());
                        out.extend(self.declared_types(body, &inner));
                    }
                }
                _ => {}
            }
        }
        out
    }

    #[allow(clippy::too_many_arguments)]
    fn push(
        &mut self,
        node: Node,
        name: &str,
        kind: SymbolKind,
        parent: Option<&str>,
        signature: String,
        exported: Exported,
        tags: Vec<String>,
        doc: Option<String>,
    ) -> String {
        let qualified = self.qualified(parent, name);
        self.symbols.push(Symbol {
            qualified: qualified.clone(),
            name: name.to_owned(),
            kind,
            tags,
            heritage: Vec::new(),
            exported,
            signature,
            doc,
            range: range_of(node),
            parent: parent.map(String::from),
        });
        qualified
    }

    /// Recorre los ítems de un módulo (archivo o `mod { … }`).
    fn items(
        &mut self,
        container: Node,
        module: &[String],
        parent: Option<&str>,
        in_trait: bool,
        types: &HashSet<(Vec<String>, String)>,
    ) {
        // Qualified del tipo declarado en este módulo, por nombre (para los `impl`).
        let mut type_symbols: HashMap<String, String> = HashMap::new();
        let mut pending_impls: Vec<(String, String)> = Vec::new();
        for node in named_children(container) {
            let (attrs, doc) = self.preamble(node);
            let exported = if self.is_pub(node) {
                Exported::Named
            } else {
                Exported::None
            };
            match node.kind() {
                "function_item" | "function_signature_item" => {
                    let Some(name) = self.field_text(node, "name") else {
                        continue;
                    };
                    let tags = self.fn_tags(node, &attrs);
                    let sig = self.header(node, node.child_by_field_name("body"));
                    let kind = if in_trait {
                        SymbolKind::Method
                    } else {
                        SymbolKind::Function
                    };
                    self.push(node, name, kind, parent, sig, exported, tags, doc);
                }
                "struct_item" | "union_item" | "enum_item" | "trait_item" | "type_item" => {
                    let Some(name) = self.field_text(node, "name") else {
                        continue;
                    };
                    let kind = match node.kind() {
                        "enum_item" => SymbolKind::Enum,
                        "trait_item" => SymbolKind::Trait,
                        "type_item" => SymbolKind::TypeAlias,
                        _ => SymbolKind::Struct,
                    };
                    let body = node.child_by_field_name("body");
                    let sig = match kind {
                        SymbolKind::TypeAlias => truncate(
                            tidy(&collapse(self.text(node)))
                                .trim_end_matches(';')
                                .to_owned(),
                            MAX_SIGNATURE_CHARS,
                        ),
                        _ => self.header(node, body),
                    };
                    let q = self.push(node, name, kind, parent, sig, exported, Vec::new(), doc);
                    type_symbols.insert(name.to_owned(), q.clone());
                    if kind == SymbolKind::Trait
                        && let Some(body) = body
                    {
                        self.items(body, module, Some(&q), true, types);
                    }
                }
                "const_item" | "static_item" => {
                    let Some(name) = self.field_text(node, "name") else {
                        continue;
                    };
                    let sig = self.header(node, node.child_by_field_name("value"));
                    let sig = sig.trim_end_matches([' ', '=']).to_owned();
                    self.push(
                        node,
                        name,
                        SymbolKind::Variable,
                        parent,
                        sig,
                        exported,
                        Vec::new(),
                        doc,
                    );
                }
                "macro_definition" => {
                    let Some(name) = self.field_text(node, "name") else {
                        continue;
                    };
                    let exported = if attrs.iter().any(|a| a.contains("macro_export")) {
                        Exported::Named
                    } else {
                        Exported::None
                    };
                    let sig = format!("macro_rules! {name}");
                    self.push(
                        node,
                        name,
                        SymbolKind::Macro,
                        parent,
                        sig,
                        exported,
                        Vec::new(),
                        doc,
                    );
                }
                "mod_item" => {
                    let Some(name) = self.field_text(node, "name") else {
                        continue;
                    };
                    match node.child_by_field_name("body") {
                        Some(body) => {
                            let sig = self.header(node, Some(body));
                            let q = self.push(
                                node,
                                name,
                                SymbolKind::Namespace,
                                parent,
                                sig,
                                exported,
                                Vec::new(),
                                doc,
                            );
                            let mut inner = module.to_vec();
                            inner.push(name.to_owned());
                            self.items(body, &inner, Some(&q), false, types);
                        }
                        None => {
                            // `mod x;`: el módulo vive en otro archivo. `pub mod` lo expone (como un
                            // barrel), así que se registra como reexportación sin aplanar nombres.
                            let mut path = vec!["self".to_owned()];
                            path.extend(module.iter().cloned());
                            path.push(name.to_owned());
                            self.imports.push(Import {
                                specifier: path.join("::"),
                                kind: if exported == Exported::Named {
                                    ImportKind::ReexportNamed
                                } else {
                                    ImportKind::Static
                                },
                                type_only: false,
                                bindings: Vec::new(),
                                line: line_of(node),
                            });
                        }
                    }
                }
                "impl_item" => {
                    let Some(ty) = node
                        .child_by_field_name("type")
                        .and_then(|t| self.type_name(t))
                    else {
                        continue;
                    };
                    let trait_name = node
                        .child_by_field_name("trait")
                        .and_then(|t| self.type_name(t));
                    if let Some(t) = trait_name {
                        pending_impls.push((ty.clone(), t));
                    }
                    let Some(body) = node.child_by_field_name("body") else {
                        continue;
                    };
                    // Métodos: padre = tipo si está declarado en este módulo; si no, el nombre
                    // calificado `Tipo.metodo` sin padre (heurístico: el tipo vive en otro archivo).
                    let local_type = types.contains(&(module.to_vec(), ty.clone()));
                    let owner = if local_type {
                        Some(match parent {
                            Some(p) => format!("{p}.{ty}"),
                            None => ty.clone(),
                        })
                    } else {
                        None
                    };
                    self.impl_body(body, module, owner.as_deref(), &ty);
                }
                "use_declaration" => {
                    self.use_declaration(node, module, exported == Exported::Named);
                }
                _ => {}
            }
        }
        // `impl Trait for Tipo` → herencia `implements` en el símbolo del tipo (mismo módulo).
        for (ty, tr) in pending_impls {
            if let Some(q) = type_symbols.get(&ty)
                && let Some(symbol) = self.symbols.iter_mut().find(|s| &s.qualified == q)
            {
                let h = Heritage {
                    relation: Relation::Implements,
                    name: tr,
                };
                if !symbol.heritage.contains(&h) {
                    symbol.heritage.push(h);
                    symbol.heritage.sort();
                }
            }
        }
    }

    fn impl_body(&mut self, body: Node, module: &[String], owner: Option<&str>, ty: &str) {
        for node in named_children(body) {
            let (attrs, doc) = self.preamble(node);
            let exported = if self.is_pub(node) {
                Exported::Named
            } else {
                Exported::None
            };
            let Some(name) = self.field_text(node, "name") else {
                continue;
            };
            let (kind, sig) = match node.kind() {
                "function_item" => (
                    SymbolKind::Method,
                    self.header(node, node.child_by_field_name("body")),
                ),
                "const_item" => (
                    SymbolKind::Variable,
                    self.header(node, node.child_by_field_name("value"))
                        .trim_end_matches([' ', '='])
                        .to_owned(),
                ),
                "type_item" => (
                    SymbolKind::TypeAlias,
                    truncate(collapse(self.text(node)), MAX_SIGNATURE_CHARS),
                ),
                _ => continue,
            };
            let tags = if node.kind() == "function_item" {
                self.fn_tags(node, &attrs)
            } else {
                Vec::new()
            };
            match owner {
                Some(owner) => {
                    self.push(node, name, kind, Some(owner), sig, exported, tags, doc);
                }
                None => {
                    // Sin padre en este archivo: el nombre calificado conserva el tipo para que
                    // no colisione con funciones libres; no se exporta como ítem de nivel superior.
                    let base = format!("{ty}.{name}");
                    let qualified = self.qualified(None, &base);
                    let _ = module;
                    self.symbols.push(Symbol {
                        qualified,
                        name: name.to_owned(),
                        kind,
                        tags,
                        heritage: Vec::new(),
                        exported: Exported::None,
                        signature: sig,
                        doc,
                        range: range_of(node),
                        parent: None,
                    });
                }
            }
        }
    }

    fn use_declaration(&mut self, node: Node, module: &[String], public: bool) {
        let Some(arg) = node.child_by_field_name("argument") else {
            return;
        };
        let mut leaves = Vec::new();
        self.expand(arg, &[], &mut leaves);
        for leaf in leaves {
            let Some(mut path) = normalize(&leaf.path, module) else {
                continue;
            };
            let line = line_of(node);
            if leaf.glob {
                let specifier = path.join("::");
                if public {
                    self.exports.push(ExportEntry {
                        exported: "*".into(),
                        local: None,
                        source: Some(specifier.clone()),
                        type_only: false,
                    });
                }
                self.imports.push(Import {
                    specifier,
                    kind: if public {
                        ImportKind::ReexportAll
                    } else {
                        ImportKind::Static
                    },
                    type_only: false,
                    bindings: vec![ImportBinding {
                        imported: Imported::Namespace,
                        local: None,
                        type_only: false,
                    }],
                    line,
                });
                continue;
            }
            // `a::b::{self}` importa el módulo `b`.
            let module_import = path.last().is_some_and(|s| s == "self");
            if module_import {
                path.pop();
            }
            let Some(last) = path.last().cloned() else {
                continue;
            };
            let local = match leaf.alias.as_deref() {
                Some("_") => None,
                Some(a) => Some(a.to_owned()),
                None => Some(last.clone()),
            };
            let specifier = path.join("::");
            if let Some(local) = &local {
                self.locals.insert(local.clone(), specifier.clone());
            }
            let imported = if module_import {
                Imported::Namespace
            } else {
                Imported::Named(last.clone())
            };
            if public {
                self.exports.push(ExportEntry {
                    exported: local.clone().unwrap_or_else(|| last.clone()),
                    local: Some(last.clone()),
                    source: Some(specifier.clone()),
                    type_only: false,
                });
            }
            self.imports.push(Import {
                specifier,
                kind: if public {
                    ImportKind::ReexportNamed
                } else {
                    ImportKind::Static
                },
                type_only: false,
                bindings: vec![ImportBinding {
                    imported,
                    local: if public { None } else { local },
                    type_only: false,
                }],
                line,
            });
        }
    }

    fn segments(&self, node: Node) -> Vec<String> {
        self.text(node)
            .split("::")
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty())
            .collect()
    }

    fn expand(&self, node: Node, prefix: &[String], out: &mut Vec<Leaf>) {
        let with = |extra: Vec<String>| {
            let mut p = prefix.to_vec();
            p.extend(extra);
            p
        };
        match node.kind() {
            "identifier" | "crate" | "self" | "super" | "scoped_identifier" => {
                out.push(Leaf {
                    path: with(self.segments(node)),
                    alias: None,
                    glob: false,
                });
            }
            "use_as_clause" => {
                let path = node
                    .child_by_field_name("path")
                    .map(|p| self.segments(p))
                    .unwrap_or_default();
                let alias = self.field_text(node, "alias").map(String::from);
                out.push(Leaf {
                    path: with(path),
                    alias,
                    glob: false,
                });
            }
            "use_wildcard" => {
                let path = named_children(node)
                    .first()
                    .map(|p| self.segments(*p))
                    .unwrap_or_default();
                out.push(Leaf {
                    path: with(path),
                    alias: None,
                    glob: true,
                });
            }
            "use_list" => {
                for child in named_children(node) {
                    self.expand(child, prefix, out);
                }
            }
            "scoped_use_list" => {
                let base = node
                    .child_by_field_name("path")
                    .map(|p| self.segments(p))
                    .unwrap_or_default();
                let next = with(base);
                if let Some(list) = node.child_by_field_name("list") {
                    self.expand(list, &next, out);
                }
            }
            _ => {}
        }
    }

    /// Rutas calificadas usadas sin `use` (`crate::a::B`, `foker_map::x::y`, `modulo::f`).
    /// Se registran como imports dinámicos: arista `imports` sin `uses_symbol`.
    fn inline_paths(&mut self, root: Node, module: &[String]) {
        let mut seen = BTreeSet::new();
        let mut stack = vec![(root, module.to_vec())];
        while let Some((node, module)) = stack.pop() {
            match node.kind() {
                "use_declaration" | "attribute_item" | "macro_definition" => continue,
                "mod_item" => {
                    if let (Some(name), Some(body)) = (
                        self.field_text(node, "name"),
                        node.child_by_field_name("body"),
                    ) {
                        let mut inner = module.clone();
                        inner.push(name.to_owned());
                        stack.push((body, inner));
                    }
                    continue;
                }
                "scoped_identifier" | "scoped_type_identifier" => {
                    let segs = self.segments(node);
                    if segs.len() >= 2 && segs.iter().all(|s| is_ident(s)) {
                        let root_seg = &segs[0];
                        let expanded = match self.locals.get(root_seg) {
                            Some(full) => {
                                let mut p: Vec<String> =
                                    full.split("::").map(String::from).collect();
                                p.extend(segs[1..].iter().cloned());
                                Some(p)
                            }
                            None if matches!(root_seg.as_str(), "crate" | "self" | "super")
                                || root_seg
                                    .chars()
                                    .next()
                                    .is_some_and(|c| c.is_ascii_lowercase()) =>
                            {
                                normalize(&segs, &module)
                            }
                            None => None,
                        };
                        if let Some(path) = expanded
                            && seen.len() < MAX_INLINE_PATHS
                            && seen.insert(path.join("::"))
                        {
                            self.imports.push(Import {
                                specifier: path.join("::"),
                                kind: ImportKind::Dynamic,
                                type_only: false,
                                bindings: Vec::new(),
                                line: line_of(node),
                            });
                        }
                    }
                    continue;
                }
                _ => {}
            }
            for child in named_children(node).into_iter().rev() {
                stack.push((child, module.clone()));
            }
        }
    }

    /// Referencias a cada nombre local importado con `use` (fuera de las propias declaraciones).
    fn count_refs(&self, root: Node) -> BTreeMap<String, u32> {
        let locals: HashSet<&str> = self
            .imports
            .iter()
            .filter(|i| i.kind == ImportKind::Static)
            .flat_map(|i| i.bindings.iter().filter_map(|b| b.local.as_deref()))
            .collect();
        let mut counts = BTreeMap::new();
        if locals.is_empty() {
            return counts;
        }
        let mut stack = vec![root];
        while let Some(node) = stack.pop() {
            match node.kind() {
                "use_declaration" => continue,
                "identifier" | "type_identifier" => {
                    let t = self.text(node);
                    if locals.contains(t) {
                        *counts.entry(t.to_owned()).or_insert(0u32) += 1;
                    }
                }
                _ => {}
            }
            stack.extend(named_children(node));
        }
        counts
    }
}

fn line_of(node: Node) -> u32 {
    u32::try_from(node.start_position().row).unwrap_or(u32::MAX)
}

fn is_ident(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_alphanumeric() || c == '_')
}

fn is_test_attr(attr: &str) -> bool {
    let inner = attr.trim_start_matches("#[").trim_end_matches(']').trim();
    inner == "test"
        || inner.ends_with("::test")
        || inner.starts_with("test(")
        || inner.ends_with("::test(")
}

/// Normaliza una ruta respecto del archivo: `self`/`super` dentro de módulos en línea se reescriben
/// a rutas del módulo del archivo (`self::…` o `super::…`). Devuelve `None` si la ruta no es
/// resoluble sintácticamente (macros `$crate`, metavariables, rutas vacías).
fn normalize(path: &[String], module: &[String]) -> Option<Vec<String>> {
    let first = path.first()?;
    if first.starts_with('$') || path.iter().any(|s| !is_ident(s)) {
        return None;
    }
    let mut out = Vec::new();
    match first.as_str() {
        "self" => {
            out.push("self".to_owned());
            out.extend(module.iter().cloned());
            out.extend(path[1..].iter().cloned());
        }
        "super" => {
            let ups = path.iter().take_while(|s| *s == "super").count();
            if ups <= module.len() {
                out.push("self".to_owned());
                out.extend(module[..module.len() - ups].iter().cloned());
            } else {
                out.extend(std::iter::repeat_n("super".to_owned(), ups - module.len()));
            }
            out.extend(path[ups..].iter().cloned());
        }
        _ => out.extend(path.iter().cloned()),
    }
    Some(out)
}

// ---------------------------------------------------------------------------------------------
// Cargo y resolución
// ---------------------------------------------------------------------------------------------

/// Crate del workspace leído de un `Cargo.toml` con `[package]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Crate {
    /// Nombre del paquete (`foker-map`).
    pub name: String,
    /// Identificador en rutas (`foker_map`, o `[lib] name`).
    pub ident: String,
    /// Directorio del crate (`crates/foker-map`, o `.`).
    pub dir: String,
    /// Dependencias declaradas (`dependencies`, `dev-dependencies`, `build-dependencies`).
    pub deps: BTreeSet<String>,
}

/// Lee un `Cargo.toml` con un analizador mínimo de líneas: secciones y claves, sin evaluar valores.
pub fn parse_cargo_manifest(dir: &str, text: &str) -> Option<Crate> {
    let mut section = String::new();
    let mut name = None;
    let mut lib_name = None;
    let mut deps = BTreeSet::new();
    for raw in text.lines() {
        let line = raw.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with('[') {
            section = line.trim_matches(['[', ']']).trim().to_owned();
            for prefix in ["dependencies.", "dev-dependencies.", "build-dependencies."] {
                if let Some(dep) = section.strip_prefix(prefix) {
                    deps.insert(dep.trim_matches('"').to_owned());
                }
            }
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim().trim_matches('"');
        let value = value.trim().trim_matches('"');
        match section.as_str() {
            "package" if key == "name" => name = Some(value.to_owned()),
            "lib" if key == "name" => lib_name = Some(value.to_owned()),
            "dependencies" | "dev-dependencies" | "build-dependencies" => {
                let dep = key
                    .split('.')
                    .next()
                    .unwrap_or(key)
                    .trim()
                    .trim_matches('"');
                if !dep.is_empty() {
                    deps.insert(dep.to_owned());
                }
            }
            _ => {}
        }
    }
    let name = name?;
    let ident = lib_name.unwrap_or_else(|| name.replace('-', "_"));
    Some(Crate {
        name,
        ident,
        dir: dir.to_owned(),
        deps,
    })
}

/// Resolutor de rutas Rust a archivos del mapa.
pub struct RustResolver<'a> {
    sources: &'a BTreeSet<String>,
    crates: Vec<Crate>,
    parsed: &'a BTreeMap<String, ParsedFile>,
}

fn join(dir: &str, rest: &str) -> String {
    if dir == "." || dir.is_empty() {
        rest.to_owned()
    } else {
        format!("{dir}/{rest}")
    }
}

fn parent_dir(id: &str) -> &str {
    id.rsplit_once('/').map_or(".", |(d, _)| d)
}

impl<'a> RustResolver<'a> {
    /// Construye el resolutor con los `Cargo.toml` descubiertos.
    pub fn new(
        sources: &'a BTreeSet<String>,
        manifests: &[Candidate],
        parsed: &'a BTreeMap<String, ParsedFile>,
    ) -> Self {
        let mut crates: Vec<Crate> = manifests
            .iter()
            .filter(|m| m.id == "Cargo.toml" || m.id.ends_with("/Cargo.toml"))
            .filter_map(|m| {
                let text = fs::read_to_string(&m.path).ok()?;
                parse_cargo_manifest(parent_dir(&m.id), &text)
            })
            .collect();
        crates.sort_by(|a, b| a.dir.cmp(&b.dir));
        RustResolver {
            sources,
            crates,
            parsed,
        }
    }

    /// Crates leídos (orden por directorio).
    pub fn crates(&self) -> &[Crate] {
        &self.crates
    }

    fn crate_of(&self, id: &str) -> Option<&Crate> {
        self.crates
            .iter()
            .filter(|c| c.dir == "." || id.starts_with(&format!("{}/", c.dir)))
            .max_by_key(|c| if c.dir == "." { 0 } else { c.dir.len() + 1 })
    }

    /// Raíz de módulos de un archivo: (directorio raíz, archivo raíz si se conoce, ruta de módulo).
    fn module_of(&self, id: &str) -> (String, Option<String>, Vec<String>) {
        let krate_dir = self
            .crate_of(id)
            .map_or_else(|| ".".to_owned(), |c| c.dir.clone());
        let rel = if krate_dir == "." {
            id
        } else {
            id.strip_prefix(&format!("{krate_dir}/")).unwrap_or(id)
        };
        let (top, rest) = rel.split_once('/').unwrap_or(("", rel));
        let file_name = id.rsplit('/').next().unwrap_or(id);
        // Raíces de crate: build.rs, src/lib.rs, src/main.rs, src/bin/*.rs y archivos directos de
        // tests/, examples/ y benches/.
        let is_root = rel == "build.rs"
            || rel == "src/lib.rs"
            || rel == "src/main.rs"
            || (top == "src" && rest.starts_with("bin/") && !rest[4..].contains('/'))
            || (matches!(top, "tests" | "examples" | "benches") && !rest.contains('/'));
        if is_root {
            return (parent_dir(id).to_owned(), Some(id.to_owned()), Vec::new());
        }
        let (root_dir, root_file, inner) = match top {
            "src" => {
                let src = join(&krate_dir, "src");
                let lib = join(&src, "lib.rs");
                let main = join(&src, "main.rs");
                let root = if self.sources.contains(&lib) {
                    Some(lib)
                } else if self.sources.contains(&main) {
                    Some(main)
                } else {
                    None
                };
                (src, root, rest)
            }
            "tests" | "examples" | "benches" => (join(&krate_dir, top), None, rest),
            _ => (parent_dir(id).to_owned(), None, file_name),
        };
        let mut module: Vec<String> = inner
            .trim_end_matches(".rs")
            .split('/')
            .map(String::from)
            .collect();
        if module.last().is_some_and(|s| s == "mod") {
            module.pop();
        }
        (root_dir, root_file, module)
    }

    /// Nombres visibles en el nivel superior de un archivo (ítems, módulos en línea, `use`, exports).
    fn has_name(&self, file: &str, name: &str) -> bool {
        self.has_name_within(file, name, 4)
    }

    /// Como `has_name`, siguiendo `pub use x::*` hasta `depth` saltos (evita ciclos).
    fn has_name_within(&self, file: &str, name: &str, depth: u8) -> bool {
        let Some(parsed) = self.parsed.get(file) else {
            return false;
        };
        let direct = parsed
            .symbols
            .iter()
            .any(|s| s.parent.is_none() && s.name == name)
            || parsed.exports.iter().any(|e| e.exported == name)
            || parsed.imports.iter().any(|i| {
                i.bindings.iter().any(|b| b.local.as_deref() == Some(name))
                    || i.specifier.rsplit("::").next() == Some(name)
            });
        if direct || depth == 0 {
            return direct;
        }
        parsed
            .exports
            .iter()
            .filter(|e| e.exported == "*")
            .filter_map(|e| e.source.as_deref())
            .any(|source| {
                let segs: Vec<String> = source.split("::").map(String::from).collect();
                matches!(
                    self.module_target(file, &segs),
                    Some(target) if target != file && self.has_name_within(&target, name, depth - 1)
                )
            })
    }

    /// Archivo del módulo nombrado por `segs` (sin validar ítems): para seguir reexportaciones.
    fn module_target(&self, importer: &str, segs: &[String]) -> Option<String> {
        let (dir, root_file, module) = self.module_of(importer);
        let full: Vec<String> = match segs.first()?.as_str() {
            "crate" => segs[1..].to_vec(),
            "self" => module.iter().chain(&segs[1..]).cloned().collect(),
            _ => module.iter().chain(segs).cloned().collect(),
        };
        if full.is_empty() {
            return root_file;
        }
        self.longest(&dir, &full)
            .filter(|(_, used)| *used == full.len())
            .map(|(f, _)| f)
    }

    /// Prefijo más largo de `segs` que corresponde a un archivo de módulo bajo `dir`.
    fn longest(&self, dir: &str, segs: &[String]) -> Option<(String, usize)> {
        (1..=segs.len()).rev().find_map(|i| {
            let base = join(dir, &segs[..i].join("/"));
            [format!("{base}.rs"), format!("{base}/mod.rs")]
                .into_iter()
                .find(|c| self.sources.contains(c))
                .map(|c| (c, i))
        })
    }

    fn locate(
        &self,
        dir: &str,
        root_file: Option<&str>,
        segs: &[String],
        min: usize,
    ) -> Option<String> {
        let found = self.longest(dir, segs).filter(|(_, i)| *i >= min);
        let (file, used) = match found {
            Some(f) => f,
            None if min == 0 => (root_file?.to_owned(), 0),
            None => return None,
        };
        let rest = &segs[used..];
        (rest.is_empty() || self.has_name(&file, &rest[0])).then_some(file)
    }

    /// Resuelve un especificador producido por el extractor desde `importer`.
    pub fn resolve(&self, importer: &str, specifier: &str, kind: ImportKind) -> Outcome {
        let segs: Vec<String> = specifier.split("::").map(String::from).collect();
        let strict = kind != ImportKind::Dynamic;
        let miss = |reason: &str| {
            if strict {
                Outcome::Unresolved(format!("ruta Rust {reason}"))
            } else {
                Outcome::NotSource(specifier.to_owned())
            }
        };
        let (dir, root_file, module) = self.module_of(importer);
        let found = match segs[0].as_str() {
            "crate" => self.locate(&dir, root_file.as_deref(), &segs[1..], 0),
            "self" => {
                let mut full = module.clone();
                full.extend(segs[1..].iter().cloned());
                self.locate(&dir, root_file.as_deref(), &full, 0)
            }
            "super" => {
                let ups = segs.iter().take_while(|s| *s == "super").count();
                if ups > module.len() {
                    return miss("sale de la raíz del crate");
                }
                let mut full = module[..module.len() - ups].to_vec();
                full.extend(segs[ups..].iter().cloned());
                self.locate(&dir, root_file.as_deref(), &full, 0)
            }
            first => {
                let own = self.crate_of(importer);
                let target = self.crates.iter().find(|c| {
                    c.ident == first
                        && own.is_some_and(|o| o.name == c.name || o.deps.contains(&c.name))
                });
                if let Some(target) = target {
                    let src = join(&target.dir, "src");
                    let lib = join(&src, "lib.rs");
                    if !self.sources.contains(&lib) {
                        return Outcome::NotSource(specifier.to_owned());
                    }
                    self.locate(&src, Some(&lib), &segs[1..], 0)
                } else {
                    // Ruta uniforme (2018): un módulo hijo del módulo actual; si no, externa.
                    let mut full = module.clone();
                    full.extend(segs.iter().cloned());
                    match self.locate(&dir, root_file.as_deref(), &full, module.len() + 1) {
                        Some(file) => Some(file),
                        None => return Outcome::NotSource(specifier.to_owned()),
                    }
                }
            }
        };
        match found {
            Some(file) if file == importer => Outcome::NotSource(file),
            Some(file) => Outcome::File(file),
            None => miss("no encontrada"),
        }
    }
}
