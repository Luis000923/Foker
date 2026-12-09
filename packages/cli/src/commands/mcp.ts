import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { FokerError } from '@foker/engine';
import { type Command, flag } from '../types.js';

export const mcpCommand: Command = {
  name: 'mcp',
  description: 'Arranca MCP stdio',
  maxArgs: 0,
  flags: [
    flag('root', 'string', 'Raíz'),
    flag('expose-check', 'string[]', 'Publica solo exec/log para estos checks (repetible)'),
    flag('commands-hash', 'string', 'Hash revisado; obligatorio con --expose-check'),
  ],
  async run(ctx) {
    // Import perezoso: el servidor MCP (SDK y validadores Ajv) solo se carga para `foker mcp`.
    const { runStdio } = await import('@foker/mcp');
    const checks = ctx.flags['expose-check'] as string[];
    const hash = String(ctx.flags['commands-hash'] || '');
    if (Boolean(checks.length) !== Boolean(hash) || checks.some((c) => !/^[a-z][a-z0-9-]{0,63}$/.test(c)))
      throw new FokerError('FKR-INP-001', 'Usa --expose-check NOMBRE junto con --commands-hash HASH.');
    const root = resolve(ctx.cwd, String(ctx.flags['root'] || '.'));
    if (checks.length && (await realpath(root)) !== (await realpath(process.cwd())))
      throw new FokerError('FKR-POL-001', 'El servidor de ejecución debe arrancar en la raíz revisada.');
    try {
      await runStdio({
        root,
        ...(checks.length
          ? { execution: { checks, hash, budgetTokens: Number(ctx.env['FOKER_MCP_RESPONSE_TOKENS'] ?? 600) } }
          : {}),
        ...(ctx.trustBaseDir ? { trustBaseDir: ctx.trustBaseDir } : {}),
      });
    } catch (error) {
      const data = (error as { data?: { code?: string } }).data;
      if (data?.code === 'FKR-CFG-002') throw new FokerError('FKR-CFG-002', 'Root inexistente o no es directorio.');
      throw error;
    }
    return { data: null, warnings: [], exitCode: 0, human: '' };
  },
};
