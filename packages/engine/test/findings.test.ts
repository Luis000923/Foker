import assert from 'node:assert/strict';
import { OutputDigest, parseFindings, runProfileCheck } from '@foker/engine';
import { test } from 'vitest';
import { stableChecks, stableGates } from '../src/integrity/evidence.js';

test('la evidencia estable distingue diagnósticos de nombres, resúmenes y telemetría', async () => {
  const run = async (ms: number, diagnostic: string, exit: number) => {
    const lines = [
      `\x1b[32m✓ handles critical error, failed and failure ${ms}ms\x1b[0m`,
      ...(ms > 300 ? ['✓ foker_context responde sin error 380ms'] : []),
      'test tests::failure_on_error ... ok',
      '{"event":"tool_call","level":"error","tool":"foker_log","code":"FKR-INP-001","duration_ms":4}',
      'INFO: collecting error statistics',
      'an unknown format mentions error',
      diagnostic,
    ];
    const digest = new OutputDigest();
    for (const line of lines) digest.push('stdout', line);
    assert.equal(digest.snapshot().groups.length, 1);
    const check = await runProfileCheck(
      {
        name: 'compile',
        run: [process.execPath, '-e', `console.log(${JSON.stringify(lines.join('\n'))});process.exitCode=${exit}`],
      },
      { root: process.cwd() },
    );
    assert.equal(check.exit_code, exit);
    assert.equal(check.findings.length, 1);
    const gates = [
      {
        gate: 'checks' as const,
        status: check.status === 'pass' ? ('pass' as const) : ('fail' as const),
        checks: [check],
        findings: check.findings,
      },
    ];
    return [stableGates(gates), stableChecks(gates, {})];
  };
  const a = 'src/a.ts(1,2): error TS2322: incompatible types';
  const b = 'src/a.ts(1,2): error TS2304: missing name';
  const baseline = await run(1, a, 0);
  assert.deepEqual(await run(380, a, 0), baseline);
  assert.notDeepEqual(await run(380, b, 0), baseline);
  assert.notDeepEqual(await run(1, a, 2), baseline);
});

test('JSON estructurado: Vitest y Cargo conservan el fallo y el aviso, no el nombre de una prueba verde', () => {
  const options = { root: '/repo' };
  const report = {
    testResults: [
      {
        name: 'a.test.ts',
        assertionResults: [
          { status: 'passed', fullName: 'error handling' },
          { status: 'failed', fullName: 'regression', failureMessages: ['expected 2'] },
        ],
      },
    ],
  };
  const cargo = {
    reason: 'compiler-message',
    message: {
      level: 'warning',
      code: { code: 'clippy::identity_op' },
      message: 'no effect',
      spans: [{ is_primary: true, file_name: 'src/lib.rs', line_start: 7, column_start: 3 }],
    },
  };
  assert.equal(parseFindings('generic', JSON.stringify(report), options)[0]?.rule, 'vitest/fail');
  const [warning] = parseFindings('generic', `${'progress\n'.repeat(12000)}${JSON.stringify(cargo)}`, options);
  assert.equal(warning?.severity, 'warning');
  assert.equal(warning?.line, 7);
  assert.equal(warning?.code, 'clippy::identity_op');
});

test('el parser genérico reconoce Biome y descarta los resúmenes', () => {
  const output = [
    'src/a.ts:3:7 lint/style/useConst  FIXABLE  ━━━━━━━━━━',
    '',
    '  × This let declares a variable that is only assigned once.',
    '',
    '.mcp.json format ━━━━━━━━━━━━',
    '  × Formatter would have printed the following content:',
    'Checked 3 files in 2ms. No fixes applied.',
    'Found 2 errors.',
    '× Some errors were emitted while running checks.',
  ].join('\n');
  assert.deepEqual(parseFindings('generic', output, { root: '/repo' }), [
    {
      message: 'Formatter would have printed the following content:',
      rule: 'biome/format',
      severity: 'error',
      file: '.mcp.json',
    },
    {
      message: 'This let declares a variable that is only assigned once.',
      rule: 'biome/lint/style/useConst',
      severity: 'error',
      file: 'src/a.ts',
      line: 3,
      col: 7,
    },
  ]);
});

test('el parser genérico reconoce errores de tsc con ubicación', () => {
  assert.deepEqual(
    parseFindings(
      'generic',
      "packages/a/src/x.ts(15,14): error TS2322: Type 'string' is not assignable to type 'number'.",
      {
        root: '/repo',
      },
    ),
    [
      {
        message: "Type 'string' is not assignable to type 'number'.",
        rule: 'tsc/TS2322',
        severity: 'error',
        code: 'TS2322',
        file: 'packages/a/src/x.ts',
        line: 15,
        col: 14,
      },
    ],
  );
});
