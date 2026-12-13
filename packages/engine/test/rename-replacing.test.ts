import { describe, expect, it } from 'vitest';
import { renameReplacing } from '../src/tasks/storage.js';

const fail = (code: string) => Object.assign(new Error(code), { code });

describe('renameReplacing (FPC-010)', () => {
  it('en Windows reintenta EPERM/EACCES/EBUSY transitorios hasta lograr el rename', async () => {
    const codes = ['EPERM', 'EACCES', 'EBUSY'];
    let calls = 0;
    await renameReplacing('a', 'b', 'win32', async () => {
      const code = codes[calls++];
      if (code) throw fail(code);
    });
    expect(calls).toBe(4);
  });

  it('en Windows propaga otros errores sin reintentar y se rinde tras 10 intentos', async () => {
    let calls = 0;
    await expect(
      renameReplacing('a', 'b', 'win32', async () => {
        calls++;
        throw fail('ENOENT');
      }),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    expect(calls).toBe(1);
    calls = 0;
    await expect(
      renameReplacing('a', 'b', 'win32', async () => {
        calls++;
        throw fail('EPERM');
      }),
    ).rejects.toMatchObject({ code: 'EPERM' });
    expect(calls).toBe(10);
  }, 10_000);

  it('en POSIX no reintenta', async () => {
    let calls = 0;
    await expect(
      renameReplacing('a', 'b', 'linux', async () => {
        calls++;
        throw fail('EPERM');
      }),
    ).rejects.toMatchObject({ code: 'EPERM' });
    expect(calls).toBe(1);
  });
});
