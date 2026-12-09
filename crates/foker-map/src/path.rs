//! Normalización y validación de rutas (REQ-XPLAT-001…003, FOKER-SPEC §7.6).
//!
//! Implementación única para todo Foker: cualquier ruta que llegue de un agente, de la CLI o de la
//! configuración pasa por aquí antes de tocar el disco. Un id de archivo es POSIX, relativo al root,
//! en NFC y sin segmentos `.` ni `..`.

use std::ffi::OsStr;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use unicode_normalization::UnicodeNormalization;

use crate::FokerCode;

/// Motivo por el que se rechaza una ruta. Todos se informan como `FKR-POL-001`.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum PathError {
    /// Cadena vacía.
    #[error("ruta vacía")]
    Empty,
    /// Contiene el carácter NUL.
    #[error("la ruta contiene el carácter NUL")]
    Nul,
    /// Empieza por `/` (o `\`).
    #[error("ruta absoluta no permitida: {0}")]
    Absolute(String),
    /// Empieza por un prefijo de unidad como `C:`.
    #[error("prefijo de unidad no permitido: {0}")]
    DrivePrefix(String),
    /// Ruta UNC (`\\servidor\recurso` o `//servidor/recurso`).
    #[error("ruta UNC no permitida: {0}")]
    Unc(String),
    /// Un `..` sale del root.
    #[error("la ruta sale del root: {0}")]
    Escapes(String),
    /// La ruta normalizada es el propio root, que no es un archivo.
    #[error("la ruta apunta al root: {0}")]
    Root(String),
    /// `:` en un nombre en Windows (flujo de datos alternativo).
    #[error("nombre con ':' no permitido en Windows (flujo alternativo): {0}")]
    AlternateStream(String),
    /// Nombre de dispositivo reservado en Windows (`CON`, `NUL`, `COM1`…).
    #[error("nombre reservado en Windows: {0}")]
    Reserved(String),
    /// Un enlace simbólico de la ruta apunta fuera del root (o no se puede resolver).
    #[error("enlace simbólico fuera del root o roto: {0}")]
    SymlinkOutside(String),
    /// Error de E/S al comprobar la ruta en disco.
    #[error("no se pudo comprobar {path}: {message}")]
    Io {
        /// Ruta afectada.
        path: String,
        /// Mensaje del sistema operativo.
        message: String,
    },
}

impl PathError {
    /// Código de error público (FOKER-SPEC §18).
    pub fn code(&self) -> FokerCode {
        FokerCode::Pol001
    }
}

/// Reglas dependientes de la plataforma.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PathRules {
    /// Aplica las restricciones de nombres de Windows (`:` y dispositivos reservados).
    pub windows: bool,
}

impl PathRules {
    /// Reglas del sistema operativo actual.
    pub const fn host() -> Self {
        PathRules {
            windows: cfg!(windows),
        }
    }
}

const RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

fn is_reserved(segment: &str) -> bool {
    let stem = segment
        .split('.')
        .next()
        .unwrap_or(segment)
        .trim_end_matches(' ');
    RESERVED.iter().any(|r| r.eq_ignore_ascii_case(stem))
}

fn check_segment(segment: &str, rules: PathRules) -> Result<(), PathError> {
    if rules.windows {
        if segment.contains(':') {
            return Err(PathError::AlternateStream(segment.to_owned()));
        }
        if is_reserved(segment) {
            return Err(PathError::Reserved(segment.to_owned()));
        }
    }
    Ok(())
}

/// Normaliza una ruta de forma léxica (sin tocar el disco) con las reglas del sistema actual.
pub fn normalize_lexical(input: &str) -> Result<String, PathError> {
    normalize_lexical_with(input, PathRules::host())
}

/// Normaliza una ruta de forma léxica con reglas explícitas.
///
/// `\` se trata como separador en todas las plataformas, para que una misma entrada produzca el
/// mismo id en Linux, macOS y Windows.
pub fn normalize_lexical_with(input: &str, rules: PathRules) -> Result<String, PathError> {
    if input.is_empty() {
        return Err(PathError::Empty);
    }
    if input.contains('\0') {
        return Err(PathError::Nul);
    }
    let unified = input.replace('\\', "/");
    if unified.starts_with("//") {
        return Err(PathError::Unc(input.to_owned()));
    }
    if unified.starts_with('/') {
        return Err(PathError::Absolute(input.to_owned()));
    }
    let bytes = unified.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return Err(PathError::DrivePrefix(input.to_owned()));
    }

    let nfc: String = unified.nfc().collect();
    let mut parts: Vec<&str> = Vec::new();
    for segment in nfc.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                if parts.pop().is_none() {
                    return Err(PathError::Escapes(input.to_owned()));
                }
            }
            name => {
                check_segment(name, rules)?;
                parts.push(name);
            }
        }
    }
    if parts.is_empty() {
        return Err(PathError::Root(input.to_owned()));
    }
    Ok(parts.join("/"))
}

/// `true` si el error equivale a «esa ruta no existe».
///
/// `NotADirectory`: un segmento intermedio es un archivo regular (p. ej. un ejecutable `foker` en
/// la raíz al pedir `foker/rules.md`). Bajo un archivo no puede existir nada, y el prefijo ya pasó
/// la comprobación de enlaces, así que equivale a «no existe» sin relajar ninguna validación.
///
/// Además de `NotFound`: en Windows, un nombre que el sistema de archivos no puede representar
/// (por ejemplo un glob con `*` o `?`, como `src/**` en un `--scope`) falla con `ERROR_INVALID_NAME`
/// (123) en lugar de `NotFound`. Ese nombre no puede existir en disco, así que se trata igual.
fn is_missing(error: &io::Error) -> bool {
    if matches!(
        error.kind(),
        io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
    ) {
        return true;
    }
    #[cfg(windows)]
    {
        const ERROR_INVALID_NAME: i32 = 123;
        if error.raw_os_error() == Some(ERROR_INVALID_NAME) {
            return true;
        }
    }
    false
}

fn io_error(path: &Path, error: &io::Error) -> PathError {
    PathError::Io {
        path: path.display().to_string(),
        message: error.to_string(),
    }
}

fn nfc(name: &OsStr) -> Option<String> {
    name.to_str().map(|s| s.nfc().collect())
}

/// Nombre real en disco de `segment` dentro de `dir`, en NFC.
///
/// En sistemas de archivos que no distinguen mayúsculas, devuelve la grafía del disco
/// (REQ-XPLAT-002). Requiere que la entrada exista.
fn disk_name(dir: &Path, segment: &str) -> Result<String, PathError> {
    let entries = fs::read_dir(dir).map_err(|e| io_error(dir, &e))?;
    let wanted_lower = segment.to_lowercase();
    let mut folded: Option<String> = None;
    for entry in entries {
        let entry = entry.map_err(|e| io_error(dir, &e))?;
        let Some(name) = nfc(&entry.file_name()) else {
            continue;
        };
        if name == segment {
            return Ok(name);
        }
        if folded.is_none() && name.to_lowercase() == wanted_lower {
            folded = Some(name);
        }
    }
    // Existe (symlink_metadata lo encontró) pero el listado no lo muestra con esa grafía:
    // sistema de archivos que pliega mayúsculas o normaliza Unicode.
    Ok(folded.unwrap_or_else(|| segment.to_owned()))
}

/// Normaliza `input` respecto a `root` y lo valida contra el disco (REQ-XPLAT-001…003).
///
/// - Aplica [`normalize_lexical`].
/// - Si la ruta (o parte de ella) existe, usa la grafía real del disco y rechaza cualquier enlace
///   simbólico cuyo destino real quede fuera del root.
/// - Una ruta inexistente es válida (p. ej. un archivo que el agente va a crear).
pub fn normalize_path(root: &Path, input: &str) -> Result<String, PathError> {
    normalize_path_with(root, input, PathRules::host())
}

/// [`normalize_path`] con reglas explícitas.
pub fn normalize_path_with(
    root: &Path,
    input: &str,
    rules: PathRules,
) -> Result<String, PathError> {
    let lexical = normalize_lexical_with(input, rules)?;
    let root_real = fs::canonicalize(root).map_err(|e| io_error(root, &e))?;
    let segments: Vec<&str> = lexical.split('/').collect();

    let mut current: PathBuf = root_real.clone();
    let mut out: Vec<String> = Vec::with_capacity(segments.len());
    for (i, segment) in segments.iter().enumerate() {
        let candidate = current.join(segment);
        let meta = match fs::symlink_metadata(&candidate) {
            Ok(meta) => meta,
            Err(e) if is_missing(&e) => {
                out.extend(segments[i..].iter().map(|s| (*s).to_owned()));
                return Ok(out.join("/"));
            }
            Err(e) => return Err(io_error(&candidate, &e)),
        };
        let name = disk_name(&current, segment)?;
        let next = current.join(&name);
        if meta.file_type().is_symlink() {
            match fs::canonicalize(&next) {
                Ok(target) if target.starts_with(&root_real) => {}
                _ => return Err(PathError::SymlinkOutside(lexical.clone())),
            }
        }
        out.push(name);
        current = next;
    }
    Ok(out.join("/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_glob_inexistente_es_una_ruta_valida() {
        // En Windows `*` no es un nombre de archivo válido: antes fallaba con `os error 123`.
        let root = tempfile::tempdir().unwrap();
        assert_eq!(normalize_path(root.path(), "src/**").unwrap(), "src/**");
        assert_eq!(
            normalize_path(root.path(), "packages/*/src/**/*.ts").unwrap(),
            "packages/*/src/**/*.ts"
        );
        assert_eq!(normalize_path(root.path(), "a/b?.ts").unwrap(), "a/b?.ts");
    }

    #[test]
    fn un_glob_bajo_un_directorio_existente_conserva_la_grafia_del_disco() {
        let root = tempfile::tempdir().unwrap();
        fs::create_dir(root.path().join("src")).unwrap();
        assert_eq!(normalize_path(root.path(), "src/**").unwrap(), "src/**");
    }

    #[test]
    fn una_ruta_bajo_un_archivo_regular_no_existe() {
        // FSDE-P1-03: un archivo `foker` en la raíz rompía `foker/rules.md` con `os error 20`.
        let root = tempfile::tempdir().unwrap();
        fs::write(root.path().join("foker"), "#!/bin/sh\n").unwrap();
        assert_eq!(
            normalize_path(root.path(), "foker/rules.md").unwrap(),
            "foker/rules.md"
        );
    }

    #[cfg(unix)]
    #[test]
    fn un_enlace_fuera_del_root_sigue_rechazado_bajo_un_archivo() {
        // La equivalencia con «no existe» no salta la comprobación de enlaces del prefijo.
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("f"), "x").unwrap();
        let root = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path().join("f"), root.path().join("foker")).unwrap();
        assert!(matches!(
            normalize_path(root.path(), "foker/rules.md"),
            Err(PathError::SymlinkOutside(_))
        ));
    }

    #[test]
    fn los_saltos_al_padre_siguen_rechazados() {
        let root = tempfile::tempdir().unwrap();
        assert!(matches!(
            normalize_path(root.path(), "../fuera/**"),
            Err(PathError::Escapes(_))
        ));
    }
}
