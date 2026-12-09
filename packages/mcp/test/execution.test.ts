import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, TrustStore } from '@foker/engine';
import { expect, it } from 'vitest';
import { stdioClient } from './stdio-client.js';

it('stdio de ejecución: publicación, trust, paginación y revocación, sin acceso al catálogo general', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fsde-stdio-'));
  const home = await mkdtemp(join(tmpdir(), 'fsde-trust-'));
  const config = join(root, 'foker.config.yaml');
  const yaml = `version: 1\nvalidation:\n  checks:\n    small: { run: [${JSON.stringify(process.execPath)}, "small.cjs"] }\n`;
  await writeFile(config, yaml);
  await writeFile(join(root, 'small.cjs'), 'console.log("x".repeat(1300)+"done");process.exitCode=7;');
  const { commandsHash } = await loadConfig(root);
  const client = await stdioClient(
    [
      fileURLToPath(new URL('../../cli/dist/bin.js', import.meta.url)),
      'mcp',
      '--root',
      root,
      '--expose-check',
      'small',
      '--commands-hash',
      commandsHash,
    ],
    root,
    { ...process.env, XDG_CONFIG_HOME: home, APPDATA: home },
  );
  try {
    expect((await client.rpc('tools/list', {})).tools.map((t: { name: string }) => t.name)).toEqual([
      'foker_exec',
      'foker_log',
    ]);
    await expect(client.call('foker_task_submit', {})).rejects.toThrow();
    expect((await client.call('foker_exec', { check: 'small' })).structuredContent.code).toBe('FKR-POL-010');
    await new TrustStore(home).approve(root, commandsHash, 'fixture');
    for (const args of [{ check: 'small', argv: [] }, { check: 'small;false' }, { check: 'other' }])
      expect((await client.call('foker_exec', args)).isError).toBe(true);
    const result = await client.call('foker_exec', { check: 'small' });
    expect(result.structuredContent).toMatchObject({ exit: 7, status: 'fail', ref: 'LOG-0001' });
    expect(JSON.stringify(result.structuredContent)).not.toContain('xxxx');
    const first = await client.call('foker_log', { ref: 'LOG-0001' });
    const next = await client.call('foker_log', { ref: 'LOG-0001', ...first.structuredContent.next });
    expect(next.content[0].text).toContain('done');
    expect((await client.call('foker_log', { ref: 'LOG-9999' })).isError).toBe(true);
    await writeFile(config, yaml.replace('small.cjs', 'other.cjs'));
    for (const [name, args] of [
      ['foker_log', { ref: 'LOG-0001' }],
      ['foker_exec', { check: 'small' }],
    ] as const)
      expect((await client.call(name, args)).structuredContent.code).toBe('FKR-POL-010');
  } finally {
    await client.close();
  }
});
