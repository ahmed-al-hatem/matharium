import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TablePanel } from './TablePanel';
import { useStore } from '../store/project';

// Server rendering normally reads Zustand's initial snapshot. Render the test's configured table.
vi.mock('../store/project', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/project')>();
  const store = actual.useStore;
  return {
    ...actual,
    useStore: Object.assign((select: (state: ReturnType<typeof store.getState>) => unknown) => select(store.getState()), store),
  };
});

function cell(expression: string, x: number, sigFigs = false, lang: 'en' | 'ar' = 'en') {
  useStore.setState({
    objects: [{ id: 'f', name: 'f', input: `f(x) = ${expression}`, color: '#fff', visible: true }],
    settings: { ...useStore.getState().settings, digits: 2, sigFigs, lang },
    table: { ids: ['f'], start: x, end: x, step: 1 },
  });
  const markup = renderToStaticMarkup(<TablePanel />);
  return markup.match(/<tbody><tr><td>[^<]*<\/td><td>([^<]*)<\/td>/)?.[1];
}

describe('graph table function values', () => {
  it.each([
    ['1/x', 0], ['-1/x', 0], ['0/0', 0], ['(x^2-1)/(x-1)', 1],
  ] as const)('labels %s at %s as undefined', (expression, x) => {
    expect(cell(expression, x)).toBe('Not a real number');
  });

  it('uses the Arabic label for an undefined value', () => {
    expect(cell('1/x', 0, false, 'ar')).toBe('ليس عددًا حقيقيًا');
  });

  it('preserves finite values and the selected rounding mode', () => {
    expect(cell('(x^2-1)/(x-1)', 2)).toBe('3');
    expect(cell('1/x', -3)).toBe('−0.33');
    expect(cell('x/3', 40)).toBe('13.33');
    expect(cell('x/3', 40, true)).toBe('13');
  });
});
