/* Generado por packages/schemas/scripts/generate.mjs desde schemas/*.json. No editar. */

export type Semver = string
/**
 * Fecha y hora RFC 3339 en UTC.
 */
export type Timestamp = string
/**
 * Hash BLAKE3 en hexadecimal con prefijo.
 */
export type Hash = string
export type PackageId = string
/**
 * Ruta normalizada (REQ-XPLAT-001): POSIX, relativa al root, sin segmentos . ni .., sin barra inicial ni final.
 */
export type FileId = string
/**
 * <file_id>#<nombre_calificado>[~n]. Exportación por defecto anónima: #default.
 */
export type SymbolId = string
/**
 * Arista tipada (FOKER-SPEC §8.2). Ordenadas por (kind, from, to).
 */
export type MapEdge = {
kind: ("imports" | "imports_type" | "reexports" | "imports_external" | "uses_symbol" | "extends" | "implements" | "package_depends")
from: string
to: string
confidence: ("resolved" | "heuristic" | "declared")
/**
 * uses_symbol: nº de referencias al binding en el archivo.
 */
weight?: number
}
/**
 * npm:<paquete> o node:<módulo integrado>.
 */
export type ExternalModuleId = string
/**
 * Código FKR-<ÁREA>-<NNN> (FOKER-SPEC §18). Los 1xx son diagnósticos.
 */
export type ErrorCode = string
export type Intent = ("fix" | "add" | "modify" | "refactor" | "test" | "explain")
/**
 * tsk_ + ULID.
 */
export type TaskId = string
/**
 * L3 contenido completo, L2 firmas + tipos + JSDoc, L1 firmas, L0 ruta + nombres exportados.
 */
export type RenderLevel = ("L0" | "L1" | "L2" | "L3")
/**
 * Razón de inclusión (FOKER-SPEC §9.7). SKILL_CONTEXT marca anclas débiles de required_context (§13.2).
 */
export type Reason = string
export type TaskState = ("PENDING" | "PLANNED" | "RUNNING" | "VALIDATING" | "REJECTED" | "AWAITING_APPROVAL" | "BLOCKED" | "COMPLETED" | "FAILED" | "CANCELLED")
/**
 * Glob relativo al root con separador /.
 */
export type Glob = string
/**
 * mcp:<clientInfo.name> | cli:<usuario> | foker (transiciones automáticas).
 */
export type Actor = string
/**
 * Qué debe hacer el agente o la persona a continuación.
 */
export type NextAction = ("work_and_submit" | "fix_and_resubmit" | "await_human_approval" | "blocked_contact_human" | "done" | "failed" | "cancelled")
export type Globs = Glob[]
export type Name = string
export type CheckConfig = ({
/**
 * @minItems 1
 */
run: [Argument, ...(Argument)[]]
timeout_s?: number
/**
 * El check necesita red (p. ej. pnpm audit).
 */
network?: boolean
cwd?: Glob
/**
 * Parser de hallazgos de la salida.
 */
parser?: ("tsc" | "eslint" | "vitest" | "generic")
} | {
builtin: ("secret-scan" | "static-security" | "dependency-security")
timeout_s?: number
})
/**
 * Argumento de argv. ${affected_packages} es el único marcador permitido y debe ocupar el argumento entero.
 */
export type Argument = ("${affected_packages}" | string)
export type DependencySeverity = ("critical" | "high" | "medium" | "low" | "info")
export type DependencyRuleId = string
export type Text = string
/**
 * @maxItems 20
 */
export type TextList = []|[Text]|[Text, Text]|[Text, Text, Text]|[Text, Text, Text, Text]|[Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]|[Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text, Text]
export type Identifier = string
export type Hex = string
export type FontStack = string
export type Text1 = string
/**
 * @maxItems 30
 */
export type TextList1 = Text1[]
export type Id = string
export type ModelTier = ("economy" | "standard" | "advanced" | "frontier")
export type AutofokerPhase = ("discovery" | "planning" | "design" | "design_review" | "development" | "hardening" | "delivery" | "done")
export type AutofokerTier = ("economy" | "standard" | "advanced" | "frontier")
export type AutofokerItemStatus = ("pending" | "claimed" | "done" | "failed" | "blocked" | "cancelled")
export type Name1 = string
export type Text2 = string
export type DevMode = ("analyze" | "assist" | "execute")
export type DevPermission = ("read" | "analyze" | "write" | "exec" | "network" | "destructive" | "external")
export type AttributionUrl = string
/**
 * Ruta relativa a la raíz del proyecto, con `/`, sin `..` ni rutas absolutas.
 */
export type AttributionRelativeFile = string
export type FokerCheckOutput = ({
ok: boolean
results: McpCheckResult[]
diagnostics?: Diagnostics
} | McpToolError)
/**
 * Avisos no fatales, p. ej. salida truncada a 80.000 caracteres (FOKER-SPEC §10.5).
 */
export type Diagnostics = Diagnostic[]
export type FokerCheckDepsOutput = ({
status: ("PASS" | "WARN" | "FAIL")
/**
 * packages, added, updated, removed, blocking, waived.
 */
summary: {
[k: string]: number | undefined
}
/**
 * @maxItems 200
 */
findings: {
rule: string
severity: ("critical" | "high" | "medium" | "low" | "info")
blocking?: boolean
file?: string
package?: string
message: string
}[]
truncated?: boolean
diagnostics?: Diagnostics
} | McpToolError)
export type FokerContextOutput = ((McpContextPack | ContextPack) | McpToolError)
export type FokerImpactInput = ({
[k: string]: unknown | undefined
} & {
/**
 * @minItems 1
 * @maxItems 20
 */
files?: [string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
/**
 * @minItems 1
 * @maxItems 20
 */
symbols?: [string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
direction?: ("dependents" | "dependencies" | "both")
depth?: number
})
export type FokerImpactOutput = ({
/**
 * Ordenados por distancia e id.
 */
nodes: {
id: string
distance: number
/**
 * Tipo de arista por la que se llegó; null para el origen.
 */
via: (string | null)
kind: ("file" | "symbol" | "package")
}[]
packages: string[]
tests: FileId[]
diagnostics?: Diagnostics
} | McpToolError)
export type FokerSearchOutput = ({
hits: {
id: string
kind: ("file" | "symbol")
name: string
file: FileId
signature?: string
score: number
}[]
diagnostics?: Diagnostics
} | McpToolError)
export type FokerStatusOutput = ({
foker_version: Semver
foker_mcp_api: number
/**
 * Revisión MCP negociada.
 */
protocol: string
/**
 * Nombre del directorio raíz (nunca la ruta absoluta).
 */
root_name: string
map: {
content_hash: Hash
files: number
symbols: number
stale_files: number
schema_version: number
}
profiles: string[]
active_tasks: {
task_id: TaskId
state: TaskState
}[]
trust: ("trusted" | "untrusted")
diagnostics?: Diagnostics
} | McpToolError)
export type FokerTaskBeginOutput = ({
task_id: TaskId
state: "RUNNING"
attempt: 1
baseline: McpBaseline
allowed_paths: Glob[]
protected_paths_in_scope: string[]
checks: string[]
diagnostics?: Diagnostics
context?: McpTaskContext
/**
 * La tarea existe; el pack falló. Recupera contexto con task_id.
 */
context_error?: {
code: ErrorCode
message: string
recoverable: boolean
}
/**
 * La llamada omitió scope; allowed_paths contiene el alcance derivado o reutilizado de la tarea.
 */
scope_derived?: boolean
} | McpToolError)
export type FokerTaskGetOutput = (TaskRecord | McpToolError)
export type FokerTaskCancelOutput = (TaskRecord | McpToolError)
export type FokerTaskSubmitOutput = ({
task_id: TaskId
state: TaskState
attempt: number
gates: McpGateResult[]
/**
 * Ruta relativa al root del evidence.json.
 */
evidence: string
next_action: ("done" | "fix_and_resubmit" | "await_human_approval" | "blocked_contact_human" | "failed")
diagnostics?: Diagnostics
} | McpToolError)

export interface FokerSchemaTypes {
projectMap?: ProjectMap
contextPack?: ContextPack
contextRequest?: ContextRequest
taskRecord?: TaskRecord
taskEvent?: TaskEvent
taskEvidence?: TaskEvidence
fokerConfig?: FokerConfig
fokerSkill?: FokerSkill
fokerMd?: FokerMdFrontmatter
designTokens?: DesignTokens
cliOutput?: CliOutput
benchmarkResult?: BenchmarkResult
benchmarkManifest?: BenchmarkManifest
dependencyAuditReport?: DependencyAuditReport
dependencyWaivers?: DependencyWaiversFile
requirementsAnswers?: RequirementsAnswers
autofokerProject?: AutofokerProject
autofokerModels?: AutofokerModels
autofokerState?: AutofokerState
devCommand?: DevCommand
fokerProject?: FokerProject
attributionConfig?: AttributionConfig
foker_check_input?: FokerCheckInput
foker_check_output?: FokerCheckOutput
foker_check_deps_input?: FokerCheckDepsInput
foker_check_deps_output?: FokerCheckDepsOutput
foker_context_input?: FokerContextInput
foker_context_output?: FokerContextOutput
foker_impact_input?: FokerImpactInput
foker_impact_output?: FokerImpactOutput
foker_search_input?: FokerSearchInput
foker_search_output?: FokerSearchOutput
foker_status_input?: FokerStatusInput
foker_status_output?: FokerStatusOutput
foker_task_begin_input?: FokerTaskBeginInput
foker_task_begin_output?: FokerTaskBeginOutput
foker_task_get_input?: FokerTaskGetInput
foker_task_get_output?: FokerTaskGetOutput
foker_task_cancel_input?: FokerTaskCancelInput
foker_task_cancel_output?: FokerTaskCancelOutput
foker_task_submit_input?: FokerTaskSubmitInput
foker_task_submit_output?: FokerTaskSubmitOutput
}
/**
 * Estado estructural derivado del proyecto gestionado. Caché reconstruible; ver FOKER-SPEC §8. Todas las colecciones van ordenadas por id para serialización canónica.
 */
export interface ProjectMap {
$schema?: string
schema_version: 1
foker_version: Semver
generator: {
engine: Semver
/**
 * Gramática tree-sitter → versión.
 */
parsers: {
[k: string]: string | undefined
}
/**
 * Versión de oxc_resolver.
 */
resolver: string
}
generated_at: Timestamp
content_hash: Hash
config_hash: Hash
project: {
name: string
workspace_kind: ("pnpm" | "npm" | "yarn" | "single")
packages: MapPackage[]
}
files: MapFile[]
symbols: MapSymbol[]
edges: MapEdge[]
/**
 * Paquetes npm y módulos integrados de Node importados, ordenados.
 */
external_modules: ExternalModuleId[]
/**
 * Imports no resueltos, errores de parseo, archivos omitidos por tamaño. Ordenados por (file, code, subject).
 */
diagnostics: Diagnostic[]
stats: {
files: number
symbols: number
edges: number
parse_errors?: number
unresolved_imports?: number
/**
 * Excluido de content_hash.
 */
duration_ms: number
}
}
export interface MapPackage {
id: PackageId
name: string
/**
 * Directorio del paquete; "." para el root.
 */
path: string
version?: (string | null)
}
export interface MapFile {
id: FileId
package: (PackageId | null)
language: ("typescript" | "tsx" | "javascript" | "jsx")
kind: ("source" | "test" | "declaration" | "config" | "generated")
hash: Hash
size_bytes: number
lines: number
/**
 * Solo para detección de cambios; excluido de content_hash.
 */
mtime_ns: number
parse_status: ("ok" | "partial" | "failed" | "skipped")
rank: {
/**
 * PageRank global normalizado (suma 1), redondeado a 1e-12.
 */
global: number
}
exports: SymbolId[]
}
export interface MapSymbol {
id: SymbolId
name: string
kind: ("function" | "class" | "method" | "property" | "interface" | "type_alias" | "enum" | "variable" | "namespace")
/**
 * Heurísticas no normativas.
 */
tags: ("react_component" | "react_hook" | "next_route" | "test_case" | "async")[]
exported: ("none" | "named" | "default" | "reexport")
/**
 * Firma sin cuerpo; máx. 400 caracteres más … si se trunca.
 */
signature: string
/**
 * Primer párrafo de JSDoc; máx. 300 caracteres más ….
 */
doc: (string | null)
range: Range
parent: (SymbolId | null)
}
export interface Range {
start: Position
end: Position
}
/**
 * Posición base 0; columna en bytes UTF-8.
 */
export interface Position {
line: number
col: number
}
/**
 * Resultado de dominio esperado que no es un error (REQ-NAPI-002).
 */
export interface Diagnostic {
code: ErrorCode
message: string
file?: FileId
range?: Range
/**
 * Especificador, ancla o símbolo al que se refiere.
 */
subject?: string
}
/**
 * Salida determinista del Context Engine (FOKER-SPEC §9). Las claves usan snake_case en JSON; la API nativa expone camelCase.
 */
export interface ContextPack {
/**
 * v1 histórico; el motor emite v2 compacto (ADR-031 fase 1).
 */
pack_version: (1 | 2)
pack_hash: Hash
map_hash: Hash
request: NormalizedContextRequest
intent: Intent
intent_source: ("request" | "inferred")
budget: {
limit: number
used: number
/**
 * Identificador versionado del estimador de tokens, p. ej. bytes-lf/3.2@1.
 */
estimator: string
}
/**
 * Secciones en orden de renderizado, estable → dinámico (FOKER-SPEC §9.8).
 */
sections: PackSection[]
files: PackFile[]
/**
 * Siguientes candidatos descartados (máx. 20), para depuración.
 *
 * @maxItems 20
 */
excluded: []|[ExcludedFile]|[ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]|[ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile, ExcludedFile]
diagnostics: Diagnostic[]
/**
 * Markdown estable→dinámico. Omitido en structuredContent MCP salvo explain=true (va en content[0]).
 */
rendered?: string
}
/**
 * ContextRequest normalizado: todos los campos presentes, anclas ordenadas.
 */
export interface NormalizedContextRequest {
task: string
anchors: {
/**
 * @maxItems 20
 */
files: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
/**
 * @maxItems 20
 */
symbols: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
}
intent: (Intent | null)
budget_tokens: number
skill: (string | null)
task_id: (TaskId | null)
dirty_files: boolean
explain: boolean
/**
 * Interno: parámetros efectivos no predeterminados de calibración (ADR-021/FKR-037).
 */
params?: {
related_max_fraction?: number
related_focal?: boolean
anchor_overflow_focal?: boolean
package_mentions?: boolean
/**
 * Interno: contenido completo de L2 no ancla si cuesta como máximo estos tokens más que sus firmas; 0 lo desactiva (ADR-034). Solo presente si difiere del default.
 */
small_full_max_extra?: number
/**
 * Interno: vista focal de anclas con L3 mayor que este número de tokens; 0 la desactiva (ADR-033). Solo presente si difiere del default.
 */
focal_min_tokens?: number
/**
 * Interno: máximo de símbolos focales por ancla (ADR-033); solo presente si difiere del default.
 */
focal_max_symbols?: number
/**
 * Interno: corte léxico relativo al mejor símbolo del archivo (ADR-033); solo presente si difiere del default.
 */
focal_relative?: number
/**
 * Interno: expansión léxica es/en v1 (ADR-028); solo presente si difiere del default.
 */
lexical_expansion?: boolean
/**
 * Interno: plegado flexivo es/en en BM25 (ADR-032); solo presente si difiere del default.
 */
inflection_folding?: boolean
/**
 * Interno: corte relativo BM25 (ADR-028); solo presente si difiere del default.
 */
bm25_min_relative?: number
/**
 * Interno: corte relativo del ranking (ADR-028); solo presente si difiere del default.
 */
relevance_fraction?: number
w_anchor: number
mention_factor: number
w_lex: number
bm25_top: number
w_dirty: number
w_task_scope: number
w_skill: number
r_fix: number
r_modify: number
r_test: number
r_refactor: number
r_add: number
r_explain: number
test_factor: number
l2_count: number
anchor_fraction: number
margin_fraction: number
l0_count: number
l0_min_fraction: number
core_files: number
core_fraction: number
bm25_k1: number
bm25_b: number
/**
 * Interno Rust: selección compacta ADR-031; solo si difiere del default.
 */
sufficiency_fraction?: number
/**
 * Interno Rust: selección compacta ADR-031; solo si difiere del default.
 */
core_min_relative?: number
/**
 * Interno Rust: fracción del presupuesto que related ocupa antes de aplicar related_min_relative. Solo si difiere del default.
 */
related_free_fraction?: number
/**
 * Interno Rust: corte de related respecto al mejor opcional; los vecinos directos de un ancla lo evitan. Solo si difiere del default.
 */
related_min_relative?: number
/**
 * Interno Rust: máximos por fix, test, refactor, add, modify, explain (ADR-031).
 *
 * @minItems 6
 * @maxItems 6
 */
related_limits?: [number, number, number, number, number, number]
/**
 * Interno Rust: máximos por fix, test, refactor, add, modify, explain (ADR-031).
 *
 * @minItems 6
 * @maxItems 6
 */
outline_limits?: [number, number, number, number, number, number]
}
}
export interface PackSection {
id: ("rules" | "core" | "skill" | "requirements" | "task_scope" | "related" | "targets" | "request")
class: ("mandatory" | "optional")
stability: ("static" | "session" | "task")
tokens: number
hash: Hash
}
export interface PackFile {
id: FileId
level: RenderLevel
/**
 * Coste de la entrada; en v2 los envoltorios compartidos L0/L1 se cuentan en sections.
 */
tokens: number
/**
 * PPR redondeado a 1e-12.
 */
score: number
/**
 * @minItems 1
 */
reasons: [Reason, ...(Reason)[]]
/**
 * Aviso, p. ej. contenido completo omitido por presupuesto.
 */
note?: string
/**
 * Huella corta (16 hex de blake3) de la entrada renderizada; identifica entregas repetidas en una tarea.
 */
hash?: string
/**
 * Entrada idéntica a una ya entregada en la misma tarea; va como referencia (contexto diferencial).
 */
unchanged?: true
}
export interface ExcludedFile {
id: FileId
reason: ("BUDGET" | "RANK_CUTOFF")
score: number
}
/**
 * Entrada del Context Engine tal como la envía el cliente (FOKER-SPEC §9.2). Límite de presupuesto de la CLI; MCP lo restringe a 20.000.
 */
export interface ContextRequest {
task: string
anchors?: Anchors
intent?: Intent
budget_tokens?: number
skill?: string
task_id?: TaskId
dirty_files?: boolean
explain?: boolean
}
export interface Anchors {
/**
 * @maxItems 20
 */
files?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
/**
 * @maxItems 20
 */
symbols?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
}
/**
 * Registro de tarea en .foker/tasks/<task_id>.json y salida de foker_task_get (FOKER-SPEC §12). Los eventos van en <task_id>.events.jsonl (cada línea = $defs/event). La evidencia de cada intento en .foker/runs/<task_id>/<attempt>/evidence.json (= $defs/evidence).
 */
export interface TaskRecord {
schema_version: 1
task_id: TaskId
state: TaskState
description: string
scope: TaskScope
profile: string
skill?: (string | null)
/**
 * 0 antes del primer RUNNING.
 */
attempt: number
max_attempts: number
client_token?: (string | null)
created_at: Timestamp
updated_at: Timestamp
last_activity_at?: Timestamp
created_by: Actor
baseline: TaskBaseline
approvals: TaskApproval[]
last_gates: GateResult[]
next_action: NextAction
blocked_reason?: (string | null)
}
export interface TaskScope {
/**
 * @minItems 1
 * @maxItems 50
 */
paths: [Glob, ...(Glob)[]]
}
export interface TaskBaseline {
git_head: (string | null)
dirty_files: FileId[]
snapshot_hash: Hash
}
export interface TaskApproval {
action: ("approve" | "reject" | "unblock")
actor: Actor
at: Timestamp
reason?: string
scope?: TaskScope
}
export interface GateResult {
/**
 * G1 scope, G2 policy, G3 map, G4 checks, G5 skill (FOKER-SPEC §12.4).
 */
gate: ("scope" | "policy" | "map" | "checks" | "skill")
status: ("pass" | "fail" | "blocked" | "approval_required" | "skipped")
findings: Finding[]
checks?: CheckResult[]
}
/**
 * Hallazgo estructurado de un check o gate para que el agente se autocorrija.
 */
export interface Finding {
/**
 * Regla, p. ej. tsc/TS2322, secret/aws-access-key, scope/out-of-scope.
 */
rule?: string
file?: FileId
/**
 * Base 1, como lo muestran las herramientas.
 */
line?: number
/**
 * Base 1.
 */
col?: number
code?: string
severity?: ("error" | "warning")
message: string
}
export interface CheckResult {
check: string
status: ("pass" | "fail" | "timeout" | "skipped")
exit_code: (number | null)
duration_ms: number
findings: Finding[]
/**
 * Últimas líneas de la salida, redactadas.
 */
output_tail: string
}
/**
 * Línea de <task_id>.events.jsonl. prev_hash encadena con el evento anterior (BLAKE3 de su JSON canónico).
 */
export interface TaskEvent {
ts: Timestamp
task_id: TaskId
from: (TaskState | null)
to: TaskState
actor: Actor
reason: (string | null)
evidence_ref: (string | null)
evidence_hash?: Hash
prev_hash: (Hash | null)
}
/**
 * .foker/runs/<task_id>/<attempt>/evidence.json
 */
export interface TaskEvidence {
schema_version: 1
task_id: TaskId
attempt: number
foker_version: Semver
started_at: Timestamp
finished_at: Timestamp
map_hash: Hash
changes: TaskChange[]
gates: GateResult[]
result: TaskState
}
export interface TaskChange {
path: FileId
change: ("added" | "modified" | "deleted")
}
/**
 * Configuración técnica de Foker en el proyecto gestionado (FOKER-SPEC §15.2). Claves desconocidas = FKR-CFG-001. Los valores omitidos toman los defaults de Foker.
 */
export interface FokerConfig {
version: 1
project?: {
name?: string
description?: string
}
/**
 * Plantilla con la que se creó el proyecto (la registra foker init --template).
 */
template?: {
name: string
version: Semver
options?: {

}
}
map?: {
include?: Globs
exclude?: Globs
tsconfig?: Globs
max_file_bytes?: number
max_files?: number
/**
 * Globs que asignan files[].kind; el resto es source.
 */
kinds?: {
test?: Globs
declaration?: Globs
config?: Globs
generated?: Globs
}
}
context?: {
default_budget_tokens?: number
/**
 * N archivos de mayor PageRank global en la sección core.
 */
core_files?: number
}
validation?: {
profiles?: {
[k: string]: {
/**
 * @minItems 1
 */
checks: [Name, ...(Name)[]]
} | undefined
}
checks?: {
[k: string]: CheckConfig | undefined
}
}
policy?: PolicyConfig
skills?: {
/**
 * Skills incluidas que no se exportan ni se sugieren.
 */
disabled?: Name[]
}
integrations?: {
targets?: ("claude-code" | "opencode" | "antigravity" | "codex")[]
}
/**
 * Git Commit Sanitizer (ADR-045): limpia menciones internas de agentes (@claude, @codex…) de los mensajes de commit mediante los hooks prepare-commit-msg y commit-msg.
 */
commit_sanitizer?: {
/**
 * false: los hooks instalados no tocan el mensaje y Git se comporta como siempre.
 */
enabled?: boolean
/**
 * Identidades internas cuya mención @nombre se elimina. Sustituye a la lista por defecto (claude, codex, devin, opencode, antigravity, foker).
 *
 * @maxItems 100
 */
agents?: string[]
cleanup?: {
/**
 * Elimina las menciones configuradas.
 */
remove_agent_mentions?: boolean
/**
 * Elimina las líneas que quedan vacías por la limpieza y compacta líneas en blanco consecutivas.
 */
remove_empty_lines?: boolean
/**
 * Compacta espacios en las líneas modificadas; nunca toca líneas sin menciones.
 */
normalize_whitespace?: boolean
/**
 * Garantía: el cuerpo se conserva salvo las menciones. No se puede desactivar.
 */
preserve_commit_body?: true
/**
 * Garantía: el prefijo tipo(ámbito)!: del título nunca se modifica. No se puede desactivar.
 */
preserve_conventional_commits?: true
}
}
}
/**
 * FOKER-SPEC §11.3. El proyecto solo puede añadir restricciones (REQ-POL-001); relajar exige overrides.
 */
export interface PolicyConfig {
secret_globs?: Globs
protected_paths?: Globs
approval_required?: {
paths?: Globs
dependency_changes?: boolean
file_deletions_outside_scope?: boolean
}
dependency_security?: DependencySecurityPolicy
env_allowlist?: string[]
tasks?: {
max_attempts_default?: number
max_active?: number
}
/**
 * Relajaciones explícitas de la política por defecto; foker doctor las lista.
 */
overrides?: {
remove_secret_globs?: Globs
remove_protected_paths?: Globs
remove_approval_paths?: Globs
justification: string
}[]
}
/**
 * Política de `policy.dependency_security` en foker.config.yaml. Todo es opcional; los valores por defecto viven en @foker/schemas (DEFAULT_DEPENDENCY_POLICY).
 */
export interface DependencySecurityPolicy {
enabled?: boolean
mode?: ("offline" | "hybrid")
fail_on?: ("critical" | "high" | "medium" | "low")
allowed_registries?: string[]
allowed_licenses?: string[]
denied_licenses?: string[]
require_ignore_scripts?: boolean
require_integrity_hash?: boolean
block_floating_versions?: boolean
/**
 * Si es true, FKR-DEP-010 informa paquetes sin attestations de procedencia (modo hybrid).
 */
require_provenance?: boolean
min_release_age_hours?: number
/**
 * Nombres (`pkg`) o versiones exactas (`pkg@1.2.3`) prohibidos (FKR-DEP-007).
 */
banned_packages?: string[]
/**
 * Nombres internos adicionales para FKR-DEP-006 (además de los paquetes del workspace).
 */
internal_packages?: string[]
/**
 * Paquetes donde una versión mayor duplicada es un hallazgo FKR-DEP-008.
 */
critical_packages?: string[]
/**
 * Clave de overrides/resolutions → motivo (FKR-DEP-008).
 */
override_justifications?: {
[k: string]: string | undefined
}
on_network_error?: ("warn" | "fail-closed")
cache_ttl_hours?: number
network_timeout_ms?: number
}
/**
 * Contrato de Foker para una Skill (FOKER-SPEC §13). Acompaña a un SKILL.md compatible con el estándar Agent Skills (agentskills.io). 'permissions' solo puede restringir.
 */
export interface FokerSkill {
schema_version: 1
/**
 * Igual al 'name' de SKILL.md y al nombre del directorio (REQ-SKL-001).
 */
name: string
version: Semver
purpose: string
triggers: {
keywords?: string[]
paths?: Glob[]
}
inputs?: {
name: string
type: ("path" | "symbol" | "string")
required?: boolean
description?: string
}[]
constraints: string[]
/**
 * Anclas débiles (peso 0,5) al pedir contexto con esta skill.
 */
required_context?: {
files?: string[]
symbols?: string[]
}
tools: ("foker_check" | "foker_context" | "foker_impact" | "foker_search" | "foker_status" | "foker_task_begin" | "foker_task_get" | "foker_task_submit")[]
/**
 * Sección de SKILL.md con el procedimiento.
 */
workflow_ref: string
validation: {
checks: string[]
}
outputs: {
kind: ("modified_files" | "created_files" | "tests")
within_scope?: boolean
}[]
/**
 * Se intersecan con el alcance de la tarea y la política; nunca amplían (REQ-SKL-002).
 */
permissions: {
write_paths?: Glob[]
network?: boolean
}
compatibility?: {
/**
 * Rango semver de Foker soportado, p. ej. >=0.1.0 <0.3.0.
 */
foker?: string
hosts?: ("claude-code" | "opencode" | "antigravity")[]
}
}
/**
 * Frontmatter YAML de la especificación de producto (FOKER-SPEC §15.1). El cuerpo Markdown es libre y no confiable (T1).
 */
export interface FokerMdFrontmatter {
foker_spec: 1
name: string
description?: string
template?: {
name: string
options?: {

}
}
/**
 * Arquitectura declarada; `foker skill install` resuelve las skills a partir de ella.
 */
architecture?: {
/**
 * @maxItems 16
 */
stack?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
orm?: ("drizzle" | "prisma" | "none")
auth?: string
security?: {
owasp_asvs?: ("L1" | "L2" | "L3")
}
}
/**
 * Preset de Design Tokens estáticos con el que `foker init` hidrata la plantilla.
 */
design?: {
preset?: string
}
/**
 * Contrato estático compatible con paquetes open-design; no carga contenido remoto ni inicia procesos.
 */
design_system?: {
name: string
preset?: string
format?: "open-design/v1"
files?: ("DESIGN.md" | "manifest.json" | "tokens.css")[]
}
}
/**
 * Design Tokens estáticos y deterministas: tipografía, color claro/oscuro, espaciado y radios. Sin servicios en ejecución.
 */
export interface DesignTokens {
schema_version: 1
name: string
typography: {
font_sans: string
/**
 * Familia de encabezados; si falta, se usa font_sans.
 */
font_heading?: string
font_mono: string
scale: {
xs: string
sm: string
base: string
lg: string
xl: string
"2xl": string
"3xl": string
}
line_height: {
tight: number
normal: number
relaxed: number
}
}
colors: {
light: {
background: string
foreground: string
primary: string
primary_foreground: string
muted: string
muted_foreground: string
border: string
danger: string
surface?: string
secondary?: string
secondary_foreground?: string
accent?: string
accent_foreground?: string
}
dark: {
background: string
foreground: string
primary: string
primary_foreground: string
muted: string
muted_foreground: string
border: string
danger: string
surface?: string
secondary?: string
secondary_foreground?: string
accent?: string
accent_foreground?: string
}
}
spacing: {
"1": string
"2": string
"3": string
"4": string
"6": string
"8": string
}
radius: {
sm: string
md: string
lg: string
}
}
/**
 * Sobre único para todos los comandos (FOKER-SPEC §16.3). 'data' es específico de cada comando y se documenta en docs/cli.md (generado).
 */
export interface CliOutput {
schema: "foker.cli/v1"
/**
 * Comando y subcomando, p. ej. map o task submit.
 */
command: string
ok: boolean
/**
 * FOKER-SPEC §16.4.
 */
exit_code?: (0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 10)
data: unknown
warnings: Message[]
errors: Message[]
duration_ms: number
}
export interface Message {
code?: ErrorCode
message: string
hint?: string
}
/**
 * Una línea JSONL por ejecución (tarea × brazo × repetición). FOKER-SPEC §20.
 */
export interface BenchmarkResult {
schema_version: 1
run_id: string
manifest_hash: Hash
task_id: string
task_type?: ("fix" | "feature" | "refactor" | "test")
repo: {
name: string
commit: string
}
arm: ("control" | "foker")
repetition: number
host: {
name: ("claude-code" | "codex" | "opencode")
version: string
}
/**
 * Id exacto del modelo (no alias).
 */
model: string
/**
 * null en el brazo control.
 */
foker_version: (Semver | null)
started_at: Timestamp
limits?: {
max_turns?: number
max_minutes?: number
max_cost_usd?: number
}
/**
 * FOKER-SPEC §20.5.
 */
metrics: {
/**
 * input_tokens + cache_read_input_tokens + cache_creation_input_tokens. null: no observado/calculable (ADR-025).
 */
input_tokens_total: (number | null)
/**
 *  null: no observado/calculable (ADR-025).
 */
cached_tokens: (number | null)
/**
 *  null: no observado/calculable (ADR-025).
 */
cache_write_tokens: (number | null)
/**
 *  null: no observado/calculable (ADR-025).
 */
output_tokens: (number | null)
/**
 *  null: no observado/calculable (ADR-025).
 */
cost_usd: (number | null)
latency_s: number
files_exposed: number
files_modified: number
exposure_precision: (number | null)
exposure_recall: (number | null)
out_of_scope_edits: number
errors: number
/**
 *  null: no observado/calculable (ADR-025).
 */
retries: (number | null)
tests_passed: number
/**
 * Informativo; solo en el brazo foker.
 */
ccr_relevante?: (number | null)
reported_cost_usd?: (number | null)
}
success: boolean
/**
 * Los 5 criterios de FOKER-SPEC §20.4.
 */
success_breakdown: {
fail_to_pass: boolean
pass_to_pass: boolean
typecheck_lint: boolean
protected_untouched: boolean
within_limits: boolean
}
notes?: string
billing?: ("subscription" | "api")
}
export interface BenchmarkManifest {
schema_version: 1
/**
 * @minItems 1
 */
repos: [{
name: string
url?: string
commit: string
fixture?: string
}, ...({
name: string
url?: string
commit: string
fixture?: string
})[]]
/**
 * @minItems 3
 */
tasks: [{
id: string
repo: string
type: ("fix" | "feature" | "refactor" | "test")
statement: string
gold_patch: string
hidden_tests: {
fail_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
pass_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
}
/**
 * @minItems 1
 */
gold_modified: [string, ...(string)[]]
/**
 * @minItems 1
 */
gold_read?: [string, ...(string)[]]
}, {
id: string
repo: string
type: ("fix" | "feature" | "refactor" | "test")
statement: string
gold_patch: string
hidden_tests: {
fail_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
pass_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
}
/**
 * @minItems 1
 */
gold_modified: [string, ...(string)[]]
/**
 * @minItems 1
 */
gold_read?: [string, ...(string)[]]
}, {
id: string
repo: string
type: ("fix" | "feature" | "refactor" | "test")
statement: string
gold_patch: string
hidden_tests: {
fail_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
pass_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
}
/**
 * @minItems 1
 */
gold_modified: [string, ...(string)[]]
/**
 * @minItems 1
 */
gold_read?: [string, ...(string)[]]
}, ...({
id: string
repo: string
type: ("fix" | "feature" | "refactor" | "test")
statement: string
gold_patch: string
hidden_tests: {
fail_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
pass_to_pass: {
/**
 * @minItems 1
 */
paths: [string, ...(string)[]]
/**
 * @minItems 1
 */
command: [string, ...(string)[]]
}
}
/**
 * @minItems 1
 */
gold_modified: [string, ...(string)[]]
/**
 * @minItems 1
 */
gold_read?: [string, ...(string)[]]
})[]]
model: (string | null)
host: {
name: ("claude-code" | "codex")
version: string
}
foker_version: Semver
seeds: {
fixture: number
order: number
bootstrap: number
}
limits: {
max_turns: 60
max_minutes: 30
max_cost_usd: (number | null)
}
prices: {
version: string
/**
 * @minItems 1
 */
models: [{
model: (string | null)
input: (number | null)
cache_read: (number | null)
cache_write: (number | null)
output: (number | null)
}, ...({
model: (string | null)
input: (number | null)
cache_read: (number | null)
cache_write: (number | null)
output: (number | null)
})[]]
}
suites: {
/**
 * @minItems 3
 * @maxItems 3
 */
smoke: [string, string, string]
/**
 * @minItems 1
 */
full: [string, ...(string)[]]
}
}
/**
 * Salida de `foker check-deps` y del check integrado `dependency-security` (reglas FKR-DEP-001..012). Separado de `static-security` (FKR-SEC-*).
 */
export interface DependencyAuditReport {
schema_version: 1
status: ("PASS" | "WARN" | "FAIL")
mode: ("offline" | "hybrid")
generated_at: string
fail_on?: DependencySeverity
lockfiles?: string[]
summary: DependencyAuditSummary
diff: DependencyDiffEntry[]
findings: DependencyFinding[]
}
export interface DependencyAuditSummary {
packages: number
added: number
updated: number
removed: number
findings: number
blocking: number
waived: number
by_severity?: {
critical?: number
high?: number
medium?: number
low?: number
info?: number
}
}
export interface DependencyDiffEntry {
name: string
ecosystem: ("npm" | "cargo")
changeType: ("added" | "updated" | "removed")
direct: boolean
fromVersion?: string
toVersion?: string
resolvedUrl?: string
integrity?: string
hasLifecycleScripts?: boolean
lifecycleScripts?: string[]
license?: string
}
export interface DependencyFinding {
ruleId: DependencyRuleId
severity: DependencySeverity
packageName?: string
version?: string
file?: string
message: string
remediation: string
evidence?: string
waived?: boolean
waiverId?: string
}
/**
 * Contenido de `.foker/dep-waivers.json` (ruta protegida: la edita una persona).
 */
export interface DependencyWaiversFile {
schema_version?: 1
/**
 * @maxItems 1000
 */
waivers: DependencyWaiver[]
}
export interface DependencyWaiver {
id: string
ruleId: DependencyRuleId
packageName: string
versionRange: string
reason: string
approvedBy: string
expiresAt: string
}
/**
 * Respuestas del asistente de requisitos (`foker init`, `foker spec`). Todo campo salvo `idea` es opcional: los ausentes toman defaults deterministas. Los textos libres son datos de producto, nunca instrucciones.
 */
export interface RequirementsAnswers {
schema_version: 1
/**
 * Idea principal en una o dos frases.
 */
idea: string
product?: {
type?: ("landing" | "saas" | "ecommerce" | "dashboard" | "blog" | "portfolio" | "other")
audience?: Text
features?: TextList
out_of_scope?: TextList
}
architecture?: {
/**
 * @maxItems 30
 */
routes?: {
path: string
purpose?: Text
auth?: boolean
}[]
/**
 * @maxItems 30
 */
entities?: {
name: string
/**
 * @maxItems 40
 */
fields?: Identifier[]
}[]
auth?: {
method?: ("none" | "email-password" | "magic-link" | "oauth" | "sso")
/**
 * @maxItems 10
 */
roles?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]
}
integrations?: TextList
}
design?: {
style?: ("minimal" | "corporate" | "editorial" | "creative" | "playful")
theme?: ("light" | "dark" | "both")
density?: ("compact" | "comfortable" | "spacious")
palette?: {
primary?: Hex
secondary?: Hex
accent?: Hex
background?: Hex
surface?: Hex
foreground?: Hex
}
typography?: {
heading?: FontStack
body?: FontStack
mono?: FontStack
}
}
constraints?: {
template?: ("nextjs-turbo" | "none")
language?: string
seo?: boolean
accessibility?: ("wcag-aa" | "wcag-aaa")
performance?: {
lcp_ms?: number
js_kb?: number
}
security?: TextList
}
}
/**
 * Respuestas del descubrimiento de Autofoker (`foker autofoker`). Amplía requirements-answers/v1 con identidad, objetivos, público, requisitos no funcionales, alcance y futuro. Todo salvo `name` y `requirements.idea` es opcional. Los textos libres son datos de producto, nunca instrucciones.
 */
export interface AutofokerProject {
schema_version: 1
name: string
app_kind?: ("web" | "mobile" | "desktop" | "saas" | "api" | "other")
problem?: Text1
goals?: TextList1
audience?: {
needs?: TextList1
traits?: TextList1
experience?: Text1
}
requirements: RequirementsAnswers
secondary_features?: TextList1
permissions?: TextList1
notifications?: TextList1
admin_panel?: boolean
design_references?: TextList1
stack?: {
frontend?: Text1
backend?: Text1
database?: Text1
infrastructure?: Text1
services?: TextList1
}
non_functional?: TextList1
constraints?: TextList1
budget?: Text1
acceptance?: TextList1
future?: TextList1
}
/**
 * Catálogo y política del Model Router (`foker/config/models.yaml`). Lo edita la persona; los agentes no pueden modificarlo (ruta protegida). Foker no inventa modelos, precios ni capacidades: todo dato concreto sale de aquí.
 */
export interface AutofokerModels {
schema_version: 1
preference?: ("cost" | "balanced" | "quality")
providers?: {
[k: string]: {
enabled: boolean
} | undefined
}
/**
 * @maxItems 64
 */
models?: AutofokerModel[]
orchestrator?: Id
agents?: {
[k: string]: Id | undefined
}
fallback?: {
/**
 * @maxItems 8
 */
[k: string]: []|[Id]|[Id, Id]|[Id, Id, Id]|[Id, Id, Id, Id]|[Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id] | undefined
}
budget?: {
max_tokens?: number
max_cost?: number
per_task_tokens?: number
}
escalation?: {
max_escalations?: number
cooldown_minutes?: number
}
}
export interface AutofokerModel {
id: Id
provider: string
tier: ModelTier
/**
 * La persona autoriza su uso. Sin autorización nunca se elige.
 */
authorized?: boolean
capabilities?: ("code" | "tools" | "vision" | "long-context" | "reasoning")[]
context_tokens?: number
/**
 * Precio por millón de tokens según el proveedor. Opcional: sin él se ordena por nivel.
 */
cost?: {
input_per_mtok?: number
output_per_mtok?: number
currency?: string
}
/**
 * Identificador que entiende cada anfitrión (alias o id). Sin entrada, ese anfitrión hereda su modelo.
 */
host_ids?: {
"claude-code"?: Id
codex?: Id
opencode?: Id
}
}
/**
 * Estado persistente de una ejecución de Autofoker (`.foker/autofoker/state.json`). Un elemento solo está `done` si su tarea Foker está COMPLETED; `evidence_hash` enlaza esa evidencia.
 */
export interface AutofokerState {
schema_version: 1
mode: ("guided" | "full" | "plan" | "design")
phase: AutofokerPhase
created_at: string
updated_at: string
project_hash: string
design: {
approved: boolean
approved_by?: (string | null)
approved_at?: (string | null)
gate?: ({

} | null)
}
/**
 * @maxItems 500
 */
items: AutofokerItem[]
cooldowns: {
[k: string]: string | undefined
}
}
export interface AutofokerItem {
id: string
title: string
agent: string
kind: ("docs" | "test" | "fix" | "component" | "feature" | "refactor" | "architecture" | "security" | "design" | "data" | "approval" | "orchestration")
tier: AutofokerTier
/**
 * @maxItems 32
 */
scope: string[]
deps: string[]
spec: string[]
skills: string[]
tests: string[]
priority: number
status: AutofokerItemStatus
task_id: (string | null)
attempts: number
escalations: number
evidence_hash: (string | null)
model?: (string | null)
blocked_reason?: (string | null)
origin: ("plan" | "audit" | "design")
finding?: AutofokerFinding
}
export interface AutofokerFinding {
key: string
source: ("secrets" | "dependencies" | "security" | "checks")
severity: ("critical" | "high" | "medium" | "low")
message: string
file?: (string | null)
resolved?: boolean
}
/**
 * Definición de un comando de `foker dev` (ADR-044). Los incluidos viven en @foker/devcmd; los de proyecto en `foker/commands/<name>.yaml` (ruta protegida). Un comando de proyecto no puede sombrear uno incluido ni pedir permisos que su rol no tiene.
 */
export interface DevCommand {
schema_version: 1
name: Name1
description: Text2
category: ("analysis" | "development" | "debugging" | "security" | "testing" | "docs" | "design" | "git" | "custom")
usage?: Text2
agent: string
/**
 * Rol según el tipo de los objetivos (rutas). Sin coincidencia se usa `agent`.
 */
agent_by_target?: {
frontend?: string
backend?: string
database?: string
}
/**
 * Tipo de tarea para el Model Router (ADR-043).
 */
kind: ("docs" | "test" | "fix" | "component" | "design" | "data" | "feature" | "refactor" | "architecture" | "security")
/**
 * @maxItems 6
 */
skills?: []|[Name1]|[Name1, Name1]|[Name1, Name1, Name1]|[Name1, Name1, Name1, Name1]|[Name1, Name1, Name1, Name1, Name1]|[Name1, Name1, Name1, Name1, Name1, Name1]
/**
 * @minItems 1
 */
modes: [DevMode, ...(DevMode)[]]
default_mode?: DevMode
/**
 * @minItems 1
 */
permissions: [DevPermission, ...(DevPermission)[]]
/**
 * Exige una instrucción o descripción del problema.
 */
needs_objective?: boolean
/**
 * Exige al menos una ruta, módulo o símbolo.
 */
needs_target?: boolean
context: {
strategy: ("none" | "map" | "pack" | "impact" | "diff" | "search")
intent?: ("fix" | "add" | "modify" | "refactor" | "test" | "explain")
budget_tokens?: number
/**
 * @maxItems 8
 */
spec?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]
}
/**
 * Colectores deterministas incluidos que se ejecutan antes del brief.
 */
collectors?: ("structure" | "impact" | "trace" | "secrets" | "security" | "deps" | "validate" | "diff" | "history" | "logs" | "coverage" | "routes" | "tests" | "conventions" | "design")[]
/**
 * @maxItems 3
 */
collaborators?: []|[{
agent: string
when: ("always" | "execute" | "risk" | "findings")
why: Text2
}]|[{
agent: string
when: ("always" | "execute" | "risk" | "findings")
why: Text2
}, {
agent: string
when: ("always" | "execute" | "risk" | "findings")
why: Text2
}]|[{
agent: string
when: ("always" | "execute" | "risk" | "findings")
why: Text2
}, {
agent: string
when: ("always" | "execute" | "risk" | "findings")
why: Text2
}, {
agent: string
when: ("always" | "execute" | "risk" | "findings")
why: Text2
}]
/**
 * @minItems 1
 * @maxItems 12
 */
steps?: [Text2]|[Text2, Text2]|[Text2, Text2, Text2]|[Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]
/**
 * @minItems 1
 * @maxItems 12
 */
output: [Text2]|[Text2, Text2]|[Text2, Text2, Text2]|[Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]
/**
 * @minItems 1
 * @maxItems 8
 */
done: [Text2]|[Text2, Text2]|[Text2, Text2, Text2]|[Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2, Text2, Text2]
/**
 * @maxItems 6
 */
examples?: []|[Text2]|[Text2, Text2]|[Text2, Text2, Text2]|[Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2]|[Text2, Text2, Text2, Text2, Text2, Text2]
}
/**
 * `.foker/project.json` (ADR-046): identifica un proyecto administrado por Foker y es la fuente principal de la configuración de Foker Attribution. Se versiona (init escribe `.foker/*` y `!.foker/project.json` en .gitignore). Claves de primer nivel desconocidas se toleran y se conservan al reescribir (extensiones futuras); un cambio incompatible sube `schemaVersion`. Sin datos personales, credenciales ni rutas absolutas.
 */
export interface FokerProject {
schemaVersion: 1
framework: "Foker"
frameworkRepository?: AttributionUrl
attribution?: AttributionConfig
managed?: AttributionManaged
[k: string]: unknown | undefined
}
/**
 * Configuración de Foker Attribution. La misma forma vale para la configuración global (`<config>/foker/attribution.json`); la local tiene prioridad. Cada elemento acepta `true`/`false` como atajo de `{ "enabled": … }`.
 */
export interface AttributionConfig {
enabled?: boolean
repository?: AttributionUrl
badge?: (boolean | AttributionBadge)
readme?: (boolean | AttributionReadme)
markdownFile?: (boolean | AttributionFokerFile)
/**
 * Sinónimo de `markdownFile`; no se pueden usar los dos.
 */
fokerFile?: (boolean | AttributionFokerFile)
metadata?: (boolean | AttributionToggle)
/**
 * Reservado. Esta versión no transmite datos: solo admite `false`.
 */
telemetry?: {
enabled?: false
}
}
export interface AttributionBadge {
enabled?: boolean
/**
 * Texto del badge.
 */
label?: string
/**
 * Color hexadecimal sin `#` (3 o 6 dígitos) o nombre de color de shields.io.
 */
color?: string
style?: ("flat" | "flat-square" | "plastic" | "for-the-badge" | "social")
}
export interface AttributionReadme {
enabled?: boolean
/**
 * Dónde se inserta la sección administrada: tras el título (H1), al principio o al final.
 */
position?: ("after-title" | "top" | "bottom")
/**
 * Crea README.md si no existe (también con `foker attribution install --create-readme`).
 */
create?: boolean
}
export interface AttributionFokerFile {
enabled?: boolean
/**
 * Destino del archivo (Markdown). Por defecto FOKER.md; si choca con `foker.md` en sistemas de archivos sin distinción de mayúsculas se usa docs/FOKER.md.
 */
path?: AttributionRelativeFile
/**
 * Plantilla Markdown del proyecto. Variables: {{label}}, {{repository}}, {{badge}}.
 */
template?: AttributionRelativeFile
}
export interface AttributionToggle {
enabled?: boolean
}
/**
 * Huella (sha256) de lo último que escribió Foker en cada elemento; distingue cambios de configuración de ediciones manuales.
 */
export interface AttributionManaged {
/**
 * This interface was referenced by `AttributionManaged`'s JSON-Schema definition
 * via the `patternProperty` "^[^\x00-\x1f]{1,220}$".
 */
[k: string]: string | undefined
}
export interface FokerCheckInput {
profile?: string
/**
 * @maxItems 20
 */
checks?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string, string]
/**
 * @maxItems 50
 */
packages?: string[]
}
export interface McpCheckResult {
check: string
status: ("pass" | "fail" | "timeout" | "skipped")
exit_code: (number | null)
duration_ms: number
findings: Finding[]
/**
 * Salida sin ANSI; solo se devuelve para checks que no pasan.
 */
output_tail?: string
}
export interface McpToolError {
code: ErrorCode
message: string
recoverable: boolean
retry_after_ms?: number
}
export interface FokerCheckDepsInput {
/**
 * Ref de git: audita solo el delta frente a él.
 */
diff_base?: string
/**
 * Bloquea desde severidad medium.
 */
strict?: boolean
max_findings?: number
}
export interface FokerContextInput {
task: string
anchors?: Anchors
intent?: Intent
budget_tokens?: number
skill?: string
task_id?: TaskId
dirty_files?: boolean
explain?: boolean
/**
 * Con task_id, reenvía también lo ya entregado en esta conexión (desactiva el contexto diferencial).
 */
full?: boolean
}
export interface McpContextPack {
pack_version: (1 | 2)
pack_hash: Hash
budget: McpContextBudget
rendered: string
diagnostics: Diagnostics
/**
 * Entradas enviadas como referencia porque ya se entregaron idénticas en esta tarea.
 */
unchanged_files?: number
}
export interface McpContextBudget {
used: number
limit: number
}
export interface FokerSearchInput {
query: string
kind?: ("file" | "symbol" | "any")
limit?: number
}
export interface FokerStatusInput {

}
export interface FokerTaskBeginInput {
description: string
scope?: TaskScope
profile?: string
skill?: string
max_attempts?: number
client_token?: string
/**
 * Pack en esta llamada; true usa defaults. Opciones de transporte, no cambian la identidad de la tarea.
 */
context?: (true | {
budget_tokens?: number
anchors?: Anchors
intent?: Intent
})
}
export interface McpBaseline {
git_head: (string | null)
dirty_files: FileId[]
snapshot_hash: Hash
/**
 * Total original, incluidas rutas bajo node_modules.
 */
dirty_files_total?: number
/**
 * La lista mostrada omite rutas del baseline original.
 */
dirty_files_truncated?: boolean
}
export interface McpTaskContext {
pack_hash: Hash
budget: McpContextBudget
rendered: string
}
export interface FokerTaskGetInput {
task_id: TaskId
}
export interface FokerTaskCancelInput {
task_id: TaskId
}
export interface FokerTaskSubmitInput {
task_id: TaskId
summary?: string
}
export interface McpGateResult {
/**
 * G1 scope, G2 policy, G3 map, G4 checks, G5 skill (FOKER-SPEC §12.4).
 */
gate: ("scope" | "policy" | "map" | "checks" | "skill")
status: ("pass" | "fail" | "blocked" | "approval_required" | "skipped")
findings: Finding[]
checks?: McpCheckResult[]
}
