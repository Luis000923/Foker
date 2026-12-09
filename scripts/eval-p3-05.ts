/**
 * FSDE-P3-05 · Evaluación de `generic-password-assignment`: regla actual frente a la clasificación
 * contextual propuesta. NO modifica la policy: la propuesta se implementa aquí, como filtro sobre los
 * hallazgos de la regla actual, para medir falsos positivos y negativos antes de pedir autorización.
 * Los valores de alta entropía se generan en tiempo de ejecución: este archivo no contiene secretos.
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

const RULE = /\b(?:password|secret|token|api_key)["']?\s*[:=]\s*(["']?)([^\s"';,}]{12,})/i;
const CODE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|cs|php|swift|scala)$/i;
/** Clasificación contextual propuesta: true = conserva el hallazgo. */
function proposedKeeps(text: string, file: string): boolean {
  const m = RULE.exec(text);
  if (!m) return true;
  const quoted = m[1] !== '';
  const value = m[2] as string;
  if (quoted) return !value.startsWith('$'); // literal de cadena; "$VAR" es una referencia de shell.
  if (/[().?[\]+]|=>|\$/.test(value)) return false; // sintaxis de expresión o referencia.
  if (CODE.test(file) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) return false; // identificador en código.
  return true; // valor sin comillas en configuración (.env, yaml, ini, sh): literal.
}
const generic = (f: { rule: string }) => f.rule === 'secret/generic-password-assignment';

const rows = corpus.map((s) => {
  const found = scanText(s.text, { file: s.file });
  const current = found.length > 0;
  const proposed = found.some((f) => !generic(f)) || (found.some(generic) && proposedKeeps(s.text, s.file));
  // El texto no se guarda: la evidencia no debe contener las muestras (el detector actual las marcaría).
  return { id: s.id, category: s.category, label: s.label, file: s.file, current, proposed };
});
const score = (key: 'current' | 'proposed') => {
  const scored = rows.filter((r) => r.label !== 'ambiguous');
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
    ambiguous_flagged: rows.filter((r) => r.label === 'ambiguous' && r[key]).map((r) => r.id),
  };
};
const report = {
  schema: 'foker.eval.p3-05/1',
  samples: rows.length,
  current: score('current'),
  proposed: score('proposed'),
  rows,
};
console.log(JSON.stringify({ current: report.current, proposed: report.proposed }, null, 2));
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
