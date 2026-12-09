import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { renderTokensCss } from '@foker/engine';
import type { ResolvedProject } from './project.js';
import { PATHS, readInside } from './store.js';

/**
 * Boceto navegable (ADR-043 §7): HTML estático, sin JavaScript ni recursos externos, que usa solo
 * los Design Tokens. Sirve para evaluar la dirección visual; no es la implementación.
 */

export const PROTOTYPE_DIR = `${PATHS.design}/prototype`;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Archivo de una ruta: `/` → index.html; `/a/[id]` → a-id.html. */
export function routeFile(path: string): string {
  if (path === '/') return 'index.html';
  return `${path
    .split('/')
    .filter(Boolean)
    .map((s) => s.replace(/^\[|\]$/g, ''))
    .join('-')}.html`;
}

const STYLE = `*{box-sizing:border-box}body{margin:0;font-family:var(--font-sans);background:var(--color-background);color:var(--color-foreground);line-height:1.5}
h1,h2{font-family:var(--font-heading)}a{color:var(--color-primary)}a:focus-visible,button:focus-visible{outline:3px solid var(--color-accent);outline-offset:2px}
header{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;justify-content:space-between;padding:1rem 1.5rem;background:var(--color-surface);border-bottom:1px solid var(--color-border)}
nav ul{display:flex;flex-wrap:wrap;gap:.75rem;list-style:none;margin:0;padding:0}nav a[aria-current=page]{font-weight:700;text-decoration:underline}
main{max-width:72rem;margin:0 auto;padding:2rem 1.5rem}.grid{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}
.card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-md,.5rem);padding:1rem}
.badge{display:inline-block;padding:.125rem .5rem;border-radius:999px;background:var(--color-secondary);color:var(--color-secondary-foreground,var(--color-foreground));font-size:.875rem}
button{font:inherit;padding:.5rem 1rem;border:0;border-radius:var(--radius-md,.5rem);background:var(--color-primary);color:var(--color-primary-foreground,#fff);cursor:pointer}
footer{padding:2rem 1.5rem;color:var(--color-muted-foreground)}`;

/** Archivos del diseño: DESIGN.md, tokens.css y una página por ruta. */
export function prototypeFiles(p: ResolvedProject): { path: string; content: string }[] {
  const routes = p.req.architecture.routes;
  const nav = (current: string) =>
    `<nav aria-label="Principal"><ul>${routes
      .filter((r) => !r.path.includes('['))
      .map(
        (r) =>
          `<li><a href="${routeFile(r.path)}"${r.path === current ? ' aria-current="page"' : ''}>${escapeHtml(r.purpose)}</a></li>`,
      )
      .join('')}</ul></nav>`;
  const page = (route: (typeof routes)[number]) => `<!doctype html>
<html lang="${escapeHtml(p.req.constraints.language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(route.purpose)} · ${escapeHtml(p.name)}</title>
<link rel="stylesheet" href="../tokens.css">
<style>${STYLE}</style>
</head>
<body>
<header><strong>${escapeHtml(p.name)}</strong>${nav(route.path)}</header>
<main>
<p><span class="badge">Prototipo · ${escapeHtml(route.path)}${route.auth ? ' · requiere sesión' : ''}</span></p>
<h1>${escapeHtml(route.purpose)}</h1>
<div class="grid">
${p.req.product.features
  .slice(0, 3)
  .map(
    (f) =>
      `<section class="card"><h2>${escapeHtml(f)}</h2><p>Contenido de ejemplo.</p><button type="button">Acción</button></section>`,
  )
  .join('\n')}
</div>
</main>
<footer>Boceto generado por Autofoker. No es la implementación.</footer>
</body>
</html>
`;
  const { tokens, checks } = p.tokens;
  const failing = checks.filter((c) => !c.pass);
  const design = [
    '<!-- foker:design v1 -->',
    `# Diseño: ${p.name.replace(/[<>`]/g, '')}`,
    '',
    '## Navegación',
    '',
    '| Ruta | Pantalla | Sesión | Archivo |',
    '|---|---|---|---|',
    ...routes.map(
      (r) =>
        `| \`${r.path}\` | ${r.purpose.replace(/[|<>`]/g, '')} | ${r.auth ? 'sí' : 'no'} | \`prototype/${routeFile(r.path)}\` |`,
    ),
    '',
    '## Componentes',
    '',
    '- Header con navegación principal (`nav` con `aria-current`)',
    '- Card de contenido (`surface`, `border`, `radius-md`)',
    '- Botón primario (`primary` / `primary-foreground`), foco visible con `accent`',
    '- Badge de estado (`secondary`)',
    '',
    '## Responsive y accesibilidad',
    '',
    '- Rejilla fluida `auto-fit` desde 320 px; navegación que se pliega en varias líneas.',
    `- Contraste WCAG AA: ${checks.length - failing.length}/${checks.length} pares cumplen${failing.length ? ` (fallan: ${failing.map((c) => c.pair).join(', ')})` : ''}.`,
    '- Sin JavaScript ni recursos externos: el prototipo se abre directamente en el navegador.',
    '',
    `Estilo \`${p.req.design.style}\`, tema \`${p.req.design.theme}\`, tipografía \`${tokens.typography.font_heading ?? tokens.typography.font_sans}\`.`,
    '',
  ].join('\n');
  return [
    { path: `${PATHS.design}/DESIGN.md`, content: design },
    { path: `${PATHS.design}/tokens.css`, content: renderTokensCss(tokens) },
    ...routes.map((r) => ({ path: `${PROTOTYPE_DIR}/${routeFile(r.path)}`, content: page(r) })),
  ];
}

export interface DesignGate {
  pass: boolean;
  checks: { name: string; pass: boolean; detail: string }[];
}

/** Gate determinista del diseño: lo que se puede verificar sin juicio humano. */
export async function designGate(root: string, p: ResolvedProject): Promise<DesignGate> {
  const checks: DesignGate['checks'] = [];
  const css = await readInside(root, `${PATHS.design}/tokens.css`);
  checks.push({ name: 'tokens.css', pass: !!css?.includes('--color-primary'), detail: `${PATHS.design}/tokens.css` });
  const files = new Set(await readdir(join(root, PROTOTYPE_DIR)).catch(() => [] as string[]));
  const missing = p.req.architecture.routes.map((r) => routeFile(r.path)).filter((f) => !files.has(f));
  checks.push({
    name: 'una página por ruta',
    pass: missing.length === 0,
    detail: missing.length ? `faltan ${missing.join(', ')}` : `${files.size} páginas`,
  });
  const external: string[] = [];
  for (const file of [...files].filter((f) => f.endsWith('.html')).sort()) {
    const html = (await readInside(root, `${PROTOTYPE_DIR}/${file}`)) ?? '';
    if (/<script\b|\b(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i.test(html)) external.push(file);
  }
  checks.push({
    name: 'sin scripts ni recursos externos',
    pass: external.length === 0,
    detail: external.length ? external.join(', ') : 'ok',
  });
  const failing = p.tokens.checks.filter((c) => !c.pass);
  checks.push({
    name: 'contraste WCAG AA',
    pass: failing.length === 0,
    detail: failing.length
      ? failing.map((c) => `${c.mode}:${c.pair}=${c.ratio}`).join(', ')
      : `${p.tokens.checks.length} pares`,
  });
  return { pass: checks.every((c) => c.pass), checks };
}
