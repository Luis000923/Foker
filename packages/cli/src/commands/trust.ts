import { readFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { resolve } from 'node:path';
import { FokerError } from '@foker/core';
import { describeChallenge, grantTrust, loadConfig, parseChallenge, resolveAuthz, TrustStore } from '@foker/engine';
import { type Command, flag } from '../types.js';
export const trustCommand: Command = {
  name: 'trust',
  description: 'Confía en el workspace',
  flags: [
    flag('yes', 'boolean', 'Solo sin registro de autorización, con --ci y CI=true: confianza de automatización (L0)'),
    flag('authorization', 'string', 'Desafío trust.grant firmado (registro de autorización activo)'),
    flag('signature', 'string', 'Firma SSHSIG del desafío'),
  ],
  maxArgs: 0,
  async run(ctx) {
    const configPath = ctx.flags['config'] ? String(ctx.flags['config']) : undefined;
    const base = {
      ...(ctx.trustBaseDir ? { trustBaseDir: ctx.trustBaseDir } : {}),
      ...(configPath ? { configPath } : {}),
    };
    const authPath = ctx.flags['authorization'] ? String(ctx.flags['authorization']) : '';
    const sigPath = ctx.flags['signature'] ? String(ctx.flags['signature']) : '';
    if (authPath || sigPath) {
      if (!authPath || !sigPath) throw new FokerError('FKR-INP-001', '--authorization y --signature van juntos');
      const challenge = parseChallenge(await readFile(resolve(ctx.cwd, authPath), 'utf8'));
      if (!ctx.nonInteractive) ctx.display(describeChallenge(challenge));
      const signature = await readFile(resolve(ctx.cwd, sigPath), 'utf8');
      const { entry, verified } = await grantTrust(ctx.cwd, { challenge, signature }, base);
      return {
        data: {
          trusted: true,
          commands_hash: entry.commands_hash,
          assurance: 'L2',
          variant: verified.variant,
          identity: verified.identity.id,
        },
        warnings: [],
        exitCode: 0,
      };
    }
    const mode = await resolveAuthz(ctx.cwd, {
      ...(ctx.trustBaseDir ? { baseDir: ctx.trustBaseDir } : {}),
      ...(configPath ? { configPath } : {}),
    });
    if (mode.mode === 'enforced')
      throw new FokerError(
        'FKR-POL-010',
        'Este repositorio tiene registro de autorización: «foker auth challenge trust.grant --identity <id>», firma y «foker trust --authorization <desafío> --signature <firma>».',
      );
    // Legacy: --yes con --ci y CI=true es automatización declarada (L0), nunca una autorización humana.
    if (ctx.flags['yes'] && !(ctx.flags['ci'] && ctx.env['CI'] === 'true'))
      throw new FokerError('FKR-INP-001', '--yes exige --ci y CI=true');
    if (!ctx.flags['yes'] && (ctx.nonInteractive || !ctx.confirm))
      throw new FokerError(
        'FKR-POL-010',
        'Trust requiere confirmación por TTY. Sal de la sesión del agente y ejecuta «foker trust» (o «npx foker trust») en un terminal interactivo, en la raíz del proyecto.',
      );
    const loaded = await loadConfig(ctx.cwd, configPath ? { configPath } : {});
    for (const [name, check] of Object.entries(loaded.config.validation.checks))
      ctx.display(`${name}: ${JSON.stringify(check && 'run' in check ? check.run : check)}\n`);
    if (!ctx.flags['yes'] && !(await ctx.confirm?.('¿Confiar en estos comandos? [s/N] ')))
      throw new FokerError('FKR-POL-010', 'Confianza no concedida');
    const automation = Boolean(ctx.flags['yes']);
    await new TrustStore(ctx.trustBaseDir).approve(
      ctx.cwd,
      loaded.commandsHash,
      automation ? `ci:${userInfo().username}` : userInfo().username,
    );
    return {
      data: { trusted: true, commands_hash: loaded.commandsHash, assurance: automation ? 'L0' : 'L1' },
      warnings: automation
        ? [
            {
              code: 'FKR-POL-010',
              message: 'Confianza de automatización declarada (L0): no es una autorización humana',
            },
          ]
        : [],
      exitCode: 0,
    };
  },
};
