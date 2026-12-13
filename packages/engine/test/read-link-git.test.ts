import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readLinkGit } from '../src/integrity/git-io.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('readLinkGit', () => {
  it.skipIf(process.platform === 'win32')(
    'en Windows normaliza `\\` a `/` como Git for Windows; fuera conserva los bytes',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'foker-link-'));
      dirs.push(dir);
      symlinkSync('src\\a.ts', join(dir, 'link'));
      expect((await readLinkGit(join(dir, 'link'), 'win32')).toString()).toBe('src/a.ts');
      expect((await readLinkGit(join(dir, 'link'), 'linux')).toString()).toBe('src\\a.ts');
    },
  );
});
