/**
 * FSDE-P3-05 · Evaluación de `generic-password-assignment`: regla actual frente a la clasificación
 * contextual propuesta. NO modifica la policy: la propuesta se implementa aquí, como filtro sobre los
 * hallazgos de la regla actual, para medir falsos positivos y negativos antes de pedir autorización.
 * Los valores de alta entropía se generan en tiempo de ejecución: este archivo no contiene secretos.
 * FTIE-4: conjunto independiente (`heldOut`) y variante con prefijo snake_case (falso negativo DB_PASSWORD).
 * Uso: node --experimental-strip-types scripts/eval-p3-05.ts [--json salida.json]
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const repo = resolve(import.meta.dirname, '..');
const { scanText } = (await import(join(repo, 'packages/policy/dist/index.js'))) as {
  scanText(text: string, o?: { file?: string }): { rule: string; line: number; col: number }[];
};
const { values } = parseArgs({ options: { json: { type: 'string' } } });

// Valor aleatorio de alta entropía (sintético). `alnum` evita símbolos que cortan la captura.
const rnd = (n = 24) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'q').slice(0, n);
type Label = 'secret' | 'clean' | 'ambiguous';
type Sample = { id: string; category: string; label: Label; file: string; text: string };
const K = (k: string) => k; // palabra clave tal cual: password, secret, token, api_key

const corpus: Sample[] = [
  // Positivos reales: literales en código y configuración.
  {
    id: 'pos-ts-quoted',
    category: 'positivo',
    label: 'secret',
    file: 'src/a.ts',
    text: `const ${K('password')} = "${rnd()}";`,
  },
  {
    id: 'pos-ts-single',
    category: 'positivo',
    label: 'secret',
    file: 'src/a.ts',
    text: `const ${K('api_key')} = '${rnd()}';`,
  },
  { id: 'pos-py', category: 'positivo', label: 'secret', file: 'app.py', text: `${K('token')} = "${rnd(32)}"` },
  {
    id: 'pos-json',
    category: 'positivo',
    label: 'secret',
    file: 'config.json',
    text: `{ "${K('secret')}": "${rnd()}" }`,
  },
  { id: 'pos-yaml', category: 'positivo', label: 'secret', file: 'deploy.yaml', text: `${K('password')}: ${rnd()}` },
  {
    id: 'pos-yaml-quoted',
    category: 'positivo',
    label: 'secret',
    file: 'deploy.yaml',
    text: `${K('token')}: "${rnd()}"`,
  },
  { id: 'pos-env', category: 'positivo', label: 'secret', file: '.env', text: `${K('API_KEY')}=${rnd()}` },
  {
    id: 'pos-env-upper',
    category: 'positivo',
    label: 'secret',
    file: '.env.production',
    text: `DB_${K('PASSWORD')}=${rnd()}`,
  },
  { id: 'pos-ini', category: 'positivo', label: 'secret', file: 'app.ini', text: `${K('secret')} = ${rnd()}` },
  {
    id: 'pos-obj',
    category: 'positivo',
    label: 'secret',
    file: 'src/client.ts',
    text: `new Client({ ${K('token')}: "${rnd()}" })`,
  },
  { id: 'pos-sh', category: 'positivo', label: 'secret', file: 'run.sh', text: `export ${K('TOKEN')}=${rnd()}` },
  // Asignaciones simuladas en tests y fixtures: el detector no puede saber que son ficticias.
  {
    id: 'sim-test-literal',
    category: 'simulada',
    label: 'secret',
    file: 'test/auth.test.ts',
    text: `const ${K('token')} = "${rnd()}";`,
  },
  {
    id: 'sim-fixture-json',
    category: 'fixture',
    label: 'secret',
    file: 'test/fixtures/creds.json',
    text: `{"${K('password')}":"${rnd()}"}`,
  },
  {
    id: 'sim-placeholder',
    category: 'simulada',
    label: 'clean',
    file: 'test/a.test.ts',
    text: `const ${K('password')} = "<placeholder-value>";`,
  },
  {
    id: 'sim-example',
    category: 'simulada',
    label: 'clean',
    file: 'docs/x.md',
    text: `${K('token')}: EXAMPLEEXAMPLE123`,
  },
  {
    id: 'fixture-low-entropy',
    category: 'fixture',
    label: 'clean',
    file: 'test/fixtures/a.yaml',
    text: `${K('password')}: aaaaaaaaaaaaaaaa`,
  },
  // Expresiones de código: no son literales.
  {
    id: 'expr-call',
    category: 'expresión',
    label: 'clean',
    file: 'src/a.ts',
    text: `const ${K('secret')} = loadSecretFromVault(cfg);`,
  },
  {
    id: 'expr-member',
    category: 'expresión',
    label: 'clean',
    file: 'src/a.ts',
    text: `${K('token')} = session.refreshTokenValue;`,
  },
  {
    id: 'expr-ternary',
    category: 'expresión',
    label: 'clean',
    file: 'src/a.ts',
    text: `const ${K('password')} = useHashed?.digestValue ?? fallbackValue;`,
  },
  {
    id: 'expr-arrow',
    category: 'expresión',
    label: 'clean',
    file: 'src/a.ts',
    text: `const ${K('secret')} = (k: Key)=>deriveSubKey(k);`,
  },
  {
    id: 'expr-index',
    category: 'expresión',
    label: 'clean',
    file: 'src/a.py',
    text: `${K('token')} = response["accessTokenX"]`,
  },
  {
    id: 'expr-await',
    category: 'expresión',
    label: 'clean',
    file: 'src/a.ts',
    text: `const ${K('token')} = await issuer.mintToken(user);`,
  },
  {
    id: 'expr-ftie1',
    category: 'expresión',
    label: 'clean',
    file: 'packages/engine/test/x.test.ts',
    text: `const ${K('secret')} = readFileSync(fixturePathForPem);`,
  },
  // Nombres de variable: identificadores, no valores.
  {
    id: 'var-camel',
    category: 'nombre de variable',
    label: 'clean',
    file: 'src/a.ts',
    text: `const ${K('token')} = nextTokenFromLexerQueue;`,
  },
  {
    id: 'var-snake',
    category: 'nombre de variable',
    label: 'clean',
    file: 'src/a.py',
    text: `${K('password')} = user_supplied_password_hash`,
  },
  {
    id: 'var-param',
    category: 'nombre de variable',
    label: 'clean',
    file: 'src/a.ts',
    text: `function f(${K('secret')}: SecretMaterialKind) {}`,
  },
  // Referencias a entorno.
  {
    id: 'env-process',
    category: 'referencia de entorno',
    label: 'clean',
    file: 'src/a.ts',
    text: `const ${K('token')} = process.env.GITHUB_TOKEN_VALUE;`,
  },
  {
    id: 'env-template',
    category: 'referencia de entorno',
    label: 'clean',
    file: 'ci.yaml',
    text: `${K('token')}: \${{ secrets.DEPLOY_TOKEN }}`,
  },
  {
    id: 'env-shell',
    category: 'referencia de entorno',
    label: 'clean',
    file: 'run.sh',
    text: `${K('TOKEN')}="$DEPLOY_TOKEN_VALUE"`,
  },
  {
    id: 'env-python',
    category: 'referencia de entorno',
    label: 'clean',
    file: 'a.py',
    text: `${K('password')} = os.environ["DB_PASSWORD_X"]`,
  },
  {
    id: 'env-compose',
    category: 'referencia de entorno',
    label: 'clean',
    file: 'docker-compose.yaml',
    text: `${K('password')}: \${POSTGRES_PASSWORD_VAR}`,
  },
  // Ambiguos: identificador sin comillas fuera de código (config) o fuera de contexto conocido.
  {
    id: 'amb-yaml-ident',
    category: 'ambiguo',
    label: 'ambiguous',
    file: 'deploy.yaml',
    text: `${K('password')}: changeMeBeforeDeploy`,
  },
  {
    id: 'amb-noext',
    category: 'ambiguo',
    label: 'ambiguous',
    file: 'Procfile',
    text: `${K('secret')}=someValueWithEntropyX9`,
  },
  {
    id: 'amb-md',
    category: 'ambiguo',
    label: 'ambiguous',
    file: 'README.md',
    text: `Set ${K('token')}=yourGeneratedTokenHere`,
  },
];

/**
 * Conjunto de evaluación independiente (FTIE-4). Se construyó después de fijar la propuesta, con sintaxis
 * y lenguajes que no se usaron para diseñarla. Limitación: no es un corpus real, lo escribe el mismo equipo.
 */
const heldOut: Sample[] = [
  { id: 'ho-toml', category: 'positivo', label: 'secret', file: 'config.toml', text: `${K('password')} = "${rnd()}"` },
  { id: 'ho-ini', category: 'positivo', label: 'secret', file: 'app.ini', text: `${K('secret')}=${rnd()}` },
  {
    id: 'ho-props',
    category: 'positivo',
    label: 'secret',
    file: 'application.properties',
    text: `db.${K('password')}=${rnd()}`,
  },
  { id: 'ho-go', category: 'positivo', label: 'secret', file: 'main.go', text: `const ${K('token')} = "${rnd()}"` },
  { id: 'ho-rb', category: 'positivo', label: 'secret', file: 'app.rb', text: `${K('api_key')} = '${rnd()}'` },
  { id: 'ho-kt', category: 'positivo', label: 'secret', file: 'A.kt', text: `val ${K('password')} = "${rnd()}"` },
  { id: 'ho-cs', category: 'positivo', label: 'secret', file: 'A.cs', text: `var ${K('secret')} = "${rnd()}";` },
  { id: 'ho-docker', category: 'positivo', label: 'secret', file: 'Dockerfile', text: `ENV ${K('API_KEY')}=${rnd()}` },
  {
    id: 'ho-export',
    category: 'positivo',
    label: 'secret',
    file: 'deploy.sh',
    text: `export ${K('TOKEN')}="${rnd()}"`,
  },
  { id: 'ho-tf', category: 'positivo', label: 'secret', file: 'main.tf', text: `${K('password')} = "${rnd()}"` },
  // Prefijo snake_case: la causa del falso negativo DB_PASSWORD (\b no separa «_» de la palabra clave).
  {
    id: 'ho-snake-env',
    category: 'prefijo snake_case',
    label: 'secret',
    file: '.env',
    text: `DB_${K('PASSWORD')}=${rnd()}`,
  },
  {
    id: 'ho-snake-ts',
    category: 'prefijo snake_case',
    label: 'secret',
    file: 'src/c.ts',
    text: `const GITHUB_${K('TOKEN')} = "${rnd()}";`,
  },
  // Fuera del alcance de la regla (ni la actual ni la propuesta los cubren): se miden para no ocultarlos.
  {
    id: 'ho-suffix',
    category: 'fuera de alcance',
    label: 'secret',
    file: 'ci.yaml',
    text: `AWS_${K('SECRET')}_KEY: ${rnd()}`,
  },
  {
    id: 'ho-url',
    category: 'fuera de alcance',
    label: 'secret',
    file: 'config.yaml',
    text: `url: postgres://app:${rnd()}@db:5432/app`,
  },
  // Negativos: referencias, expresiones y tipos en lenguajes no usados en el diseño.
  {
    id: 'ho-actions',
    category: 'referencia de entorno',
    label: 'clean',
    file: '.github/workflows/ci.yml',
    text: `${K('token')}: \${{ secrets.GITHUB_TOKEN }}`,
  },
  {
    id: 'ho-kt-call',
    category: 'expresión',
    label: 'clean',
    file: 'A.kt',
    text: `val ${K('password')} = passwordFromVault()`,
  },
  {
    id: 'ho-rs-env',
    category: 'expresión',
    label: 'clean',
    file: 'src/main.rs',
    text: `let ${K('secret')} = std::env::var("APP_SECRET_NAME")?;`,
  },
  {
    id: 'ho-cs-config',
    category: 'expresión',
    label: 'clean',
    file: 'A.cs',
    text: `var ${K('password')} = Configuration["DbPasswordKey"];`,
  },
  {
    id: 'ho-props-ref',
    category: 'referencia de entorno',
    label: 'clean',
    file: 'application.properties',
    text: `${K('password')}=\${DB_PASSWORD_REF}`,
  },
  {
    id: 'ho-ts-type',
    category: 'tipo',
    label: 'clean',
    file: 'src/t.ts',
    text: `${K('password')}: PasswordHashString;`,
  },
  {
    id: 'ho-go-call',
    category: 'expresión',
    label: 'clean',
    file: 'main.go',
    text: `${K('token')} := cfg.LookupToken(ctx)`,
  },
  {
    id: 'ho-test-literal',
    category: 'ambiguo',
    label: 'ambiguous',
    file: 'test/a.test.ts',
    text: `const ${K('password')} = "correct-horse-battery";`,
  },
];

const RULE = /\b(?:password|secret|token|api_key)["']?\s*[:=]\s*(["']?)([^\s"';,}]{12,})/i;
/** Variante con prefijo snake_case (DB_PASSWORD, GITHUB_TOKEN). Propuesta medida aquí, sin aplicar. */
const PREFIX_RULE =
  /(?<![A-Za-z0-9])(?:[A-Za-z0-9]+_)?(?:password|secret|token|api_key)["']?\s*[:=]\s*(["']?)([^\s"';,}]{12,})/i;
const CODE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|cs|php|swift|scala)$/i;
/** Clasificación contextual propuesta: true = conserva el hallazgo. */
function proposedKeeps(text: string, file: string, rule = RULE): boolean {
  const m = rule.exec(text);
  if (!m) return true;
  const quoted = m[1] !== '';
  const value = m[2] as string;
  if (quoted) return !value.startsWith('$'); // literal de cadena; "$VAR" es una referencia de shell.
  if (/[().?[\]+]|=>|\$/.test(value)) return false; // sintaxis de expresión o referencia.
  if (CODE.test(file) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) return false; // identificador en código.
  return true; // valor sin comillas en configuración (.env, yaml, ini, sh): literal.
}
const generic = (f: { rule: string }) => f.rule === 'secret/generic-password-assignment';

const evaluate = (set: 'diseño' | 'independiente') => (s: Sample) => {
  const found = scanText(s.text, { file: s.file });
  const current = found.length > 0;
  const proposed = found.some((f) => !generic(f)) || (found.some(generic) && proposedKeeps(s.text, s.file));
  const proposed_prefix =
    found.some((f) => !generic(f)) || (PREFIX_RULE.test(s.text) && proposedKeeps(s.text, s.file, PREFIX_RULE));
  // El texto no se guarda: la evidencia no debe contener las muestras (el detector actual las marcaría).
  return { id: s.id, set, category: s.category, label: s.label, file: s.file, current, proposed, proposed_prefix };
};
const rows = [...corpus.map(evaluate('diseño')), ...heldOut.map(evaluate('independiente'))];
type Key = 'current' | 'proposed' | 'proposed_prefix';
const score = (key: Key, set?: string) => {
  const scored = rows.filter((r) => r.label !== 'ambiguous' && (!set || r.set === set));
  const tp = scored.filter((r) => r.label === 'secret' && r[key]).length;
  const fn = scored.filter((r) => r.label === 'secret' && !r[key]).map((r) => r.id);
  const fp = scored.filter((r) => r.label === 'clean' && r[key]).map((r) => r.id);
  const positives = scored.filter((r) => r.label === 'secret').length;
  const negatives = scored.filter((r) => r.label === 'clean').length;
  return {
    tp,
    positives,
    negatives,
    fp: fp.length,
    fn: fn.length,
    fp_ids: fp,
    fn_ids: fn,
    recall: +(tp / positives).toFixed(3),
    fp_rate: +(fp.length / negatives).toFixed(3),
    ambiguous_flagged: rows
      .filter((r) => r.label === 'ambiguous' && (!set || r.set === set) && r[key])
      .map((r) => r.id),
  };
};
const keys: Key[] = ['current', 'proposed', 'proposed_prefix'];
const bySet = (set?: string) => Object.fromEntries(keys.map((k) => [k, score(k, set)]));
const report = {
  schema: 'foker.eval.p3-05/2',
  samples: rows.length,
  design: bySet('diseño'),
  held_out: bySet('independiente'),
  total: bySet(),
  rows,
};
const table = [
  '| conjunto | variante | recall | FP | FN | ids FN | ids FP |',
  '|---|---|---|---|---|---|---|',
  ...(['design', 'held_out', 'total'] as const).flatMap((set) =>
    keys.map((k) => {
      const m = report[set][k] as ReturnType<typeof score>;
      return `| ${set} | ${k} | ${m.recall} | ${m.fp}/${m.negatives} | ${m.fn}/${m.positives} | ${m.fn_ids.join(' ')} | ${m.fp_ids.join(' ')} |`;
    }),
  ),
].join('\n');
console.log(table);
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
