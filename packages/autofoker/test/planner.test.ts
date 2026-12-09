import { describe, expect, it } from 'vitest';
import {
  criticalPath,
  PROJECT_SECTIONS,
  planItems,
  projectSections,
  renderBacklog,
  renderPlan,
  renderProject,
  resolveProject,
  topoOrder,
} from '../src/index.js';
import { ANSWERS, TARGET } from './helpers.js';

const resolved = () => resolveProject(ANSWERS as never, TARGET);

describe('Planificador', () => {
  it('PROJECT.md tiene las 16 secciones y projectSections extrae solo las pedidas', () => {
    const md = renderProject(resolved());
    expect(PROJECT_SECTIONS).toHaveLength(16);
    for (const s of PROJECT_SECTIONS) expect(md).toContain(`## ${s.title}`);
    const [first, second] = PROJECT_SECTIONS;
    const part = projectSections(md, [first?.id as string]);
    expect(part).toContain(`## ${first?.title}`);
    expect(part).not.toContain(`## ${second?.title}`);
  });

  it('el backlog es un DAG con dependencias válidas, aprobación de diseño antes de construir y cierre QA/Security/Lifecycle', () => {
    const items = planItems(resolved());
    const ids = new Set(items.map((i) => i.id));
    for (const i of items) for (const d of i.deps) expect(ids.has(d)).toBe(true);
    const order = topoOrder(items);
    const at = (id: string) => order.indexOf(id);
    expect(at('P01')).toBeLessThan(at('A01'));
    expect(at('D01')).toBeLessThan(at('D02'));
    const tokens = items.find((i) => i.id.startsWith('T') && i.agent === 'foker-frontend');
    expect(tokens?.deps).toContain('D02');
    for (const id of ['Q01', 'S01', 'L01']) expect(ids.has(id)).toBe(true);
    expect(items.find((i) => i.id === 'D02')?.kind).toBe('approval');
    expect(criticalPath(items)[0]).toBe('P01');
  });

  it('detecta ciclos', () => {
    expect(() =>
      topoOrder([
        { id: 'A', deps: ['B'] },
        { id: 'B', deps: ['A'] },
      ]),
    ).toThrow();
  });

  it('BACKLOG y PLAN son deterministas y listan cada elemento', () => {
    const items = planItems(resolved());
    const backlog = renderBacklog(items);
    expect(renderBacklog(planItems(resolved()))).toBe(backlog);
    for (const i of items) expect(backlog).toContain(i.id);
    expect(renderPlan(resolved(), items, 'guided')).toContain('P01');
  });
});
