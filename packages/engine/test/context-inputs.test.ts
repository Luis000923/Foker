import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gatherContextInputs } from '@foker/engine';
import { test } from 'vitest';

test('FSDE-P1-03: un archivo `foker` en la raíz no rompe la lectura de foker/rules.md', async () => {
  const root = await mkdtemp(join(tmpdir(), 'foker-ctx-'));
  try {
    await writeFile(join(root, 'foker'), '#!/bin/sh\nexec node cli.js "$@"\n');
    const inputs = await gatherContextInputs(root);
    assert.equal(inputs.rules, undefined);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
