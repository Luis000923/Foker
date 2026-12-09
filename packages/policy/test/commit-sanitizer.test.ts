import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SANITIZER_AGENTS,
  findAgentMentions,
  resolveSanitizerSettings,
  sanitizeCommitMessage,
} from '../src/commit-sanitizer.js';

const clean = (message: string, config?: Parameters<typeof resolveSanitizerSettings>[0]) =>
  sanitizeCommitMessage(message, resolveSanitizerSettings(config)).message;

describe('Git Commit Sanitizer · limpieza', () => {
  it('ejemplos del encargo', () => {
    expect(
      clean(
        'feat(auth): add JWT authentication\n\n@claude @codex\nImplemented authentication middleware and token validation.\n',
      ),
    ).toBe('feat(auth): add JWT authentication\n\nImplemented authentication middleware and token validation.\n');
    expect(
      clean(
        'feat(api): implement user endpoints\n\n@claude\n@codex\n\nAdded CRUD endpoints for user management.\nCloses #42\n',
      ),
    ).toBe('feat(api): implement user endpoints\n\nAdded CRUD endpoints for user management.\nCloses #42\n');
    expect(clean('fix(database): resolve connection timeout\n\nImplemented connection pooling.\n@devin\n')).toBe(
      'fix(database): resolve connection timeout\n\nImplemented connection pooling.\n',
    );
  });

  it('mención individual, al principio, al final y en medio de una línea', () => {
    expect(clean('fix: typo @claude')).toBe('fix: typo');
    expect(clean('@codex fix: typo')).toBe('fix: typo');
    expect(clean('@codex: please review\n')).toBe('please review\n');
    expect(clean('feat: x\n\nAdded cache with @devin support.\n')).toBe('feat: x\n\nAdded cache with support.\n');
    expect(clean('feat: x\n\nReviewed (@claude, @codex) and merged.\n')).toBe('feat: x\n\nReviewed and merged.\n');
  });

  it('múltiples agentes, mayúsculas y listas', () => {
    expect(clean('feat: x\n\n@Claude, @CODEX & @devin\nBody.\n')).toBe('feat: x\n\nBody.\n');
    expect(clean('feat: x\n\nBody.\n\ncc: @opencode @antigravity\n')).toBe('feat: x\n\nBody.\n');
    expect(clean('feat: x\n\n- @foker\n- real item\n')).toBe('feat: x\n\n- real item\n');
  });

  it('Conventional Commits: el prefijo del título nunca cambia', () => {
    expect(clean('feat(api)!: drop v1 @claude\n')).toBe('feat(api)!: drop v1\n');
    expect(clean('chore(@claude): bump\n')).toBe('chore(@claude): bump\n');
  });

  it('URLs, correos, código, paquetes, dominios e identificadores quedan intactos', () => {
    const legit = [
      'docs: write to dev@claude.ai or ops+codex@devin.io',
      'See https://github.com/org/repo/issues/1#@claude and www.example.com/@codex',
      'Contact <@claude> or <maintainer@codex.dev>',
      'Run `npx @claude --help` and `@codex`',
      'Bump @foker/core and @opencode/sdk',
      "Domain @codex.dev, image @claude:latest, @claude-code agent, @claude_bot, @claude's idea",
      'Refs #42, GH-7, JIRA-12 and @someone-else',
      '"@claude" quoted literal',
    ].join('\n');
    expect(clean(`chore: x\n\n${legit}\n`)).toBe(`chore: x\n\n${legit}\n`);
    expect(findAgentMentions(`chore: x\n\n${legit}\n`, DEFAULT_SANITIZER_AGENTS)).toEqual([]);
  });

  it('trailers Git: se conservan los legítimos; uno vacío tras limpiar desaparece', () => {
    const message =
      'feat: x\n\nBody @claude.\n\nSigned-off-by: Ana <ana@example.com>\nCo-Authored-By: Claude <noreply@anthropic.com>\nReviewed-by: @codex\nRefs: #12\n';
    expect(clean(message)).toBe(
      'feat: x\n\nBody.\n\nSigned-off-by: Ana <ana@example.com>\nCo-Authored-By: Claude <noreply@anthropic.com>\nRefs: #12\n',
    );
  });

  it('mensajes sin menciones, vacíos y multilínea no cambian; las líneas en blanco ajenas se respetan', () => {
    for (const message of ['', '\n', 'fix: x', 'feat: x\n\n\n\nDouble gap kept.\n  indented  spaces  kept\n'])
      expect(sanitizeCommitMessage(message)).toEqual({ message, changed: false, removed: [] });
  });

  it('idempotente', () => {
    const inputs = [
      'feat: x @claude\n\n@codex\n\nBody (@devin) here.\ncc: @foker\n',
      '@claude\n\n\nfeat: y\n',
      'a\r\n\r\n@claude\r\nb\r\n',
    ];
    for (const input of inputs) {
      const once = clean(input);
      expect(clean(once)).toBe(once);
      expect(findAgentMentions(once, DEFAULT_SANITIZER_AGENTS)).toEqual([]);
    }
  });

  it('conserva CRLF y no toca nada bajo la línea de tijeras (git commit -v)', () => {
    expect(clean('fix: x\r\n\r\n@claude\r\nBody\r\n')).toBe('fix: x\r\n\r\nBody\r\n');
    const verbose = 'fix: x @codex\n# ------------------------ >8 ------------------------\n+ const who = "@codex";\n';
    expect(clean(verbose)).toBe(
      'fix: x\n# ------------------------ >8 ------------------------\n+ const who = "@codex";\n',
    );
  });

  it('configurable: agentes propios y reglas', () => {
    expect(clean('feat: x @mybot @claude\n', { agents: ['mybot'] })).toBe('feat: x @claude\n');
    expect(clean('feat: x\n\n@claude\nBody\n', { cleanup: { remove_empty_lines: false } })).toBe('feat: x\n\n\nBody\n');
    expect(clean('feat: a  @claude  b\n', { cleanup: { normalize_whitespace: false } })).toBe('feat: a    b\n');
    expect(clean('feat: x @claude\n', { cleanup: { remove_agent_mentions: false } })).toBe('feat: x @claude\n');
    expect(resolveSanitizerSettings({ agents: ['Bot', 'bot'] }).agents).toEqual(['bot']);
  });

  it('informa posición de cada mención eliminada', () => {
    expect(sanitizeCommitMessage('feat: x\n\nhi @claude\n').removed).toEqual([{ line: 3, column: 4, text: '@claude' }]);
  });
});
