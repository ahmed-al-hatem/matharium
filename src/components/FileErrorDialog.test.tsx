import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FileErrorView } from './FileErrorDialog';
import { readProject } from '../io/mthFile';

const text = (html: string) => html.replace(/<[^>]+>/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
const close = () => {};

describe('FileErrorDialog', () => {

  it('names the file, lists the first problems, counts the rest and says nothing changed', () => {
    const r = readProject({ app: 'matharium', version: 7, objects: Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, name: `P${i}`, input: 'x', color: '#fff' })) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const html = renderToStaticMarkup(<FileErrorView error={{ source: { kind: 'file', name: 'lesson.mth' }, issues: r.issues }} lang="en" onClose={close} />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Could not open the file"');
    expect(text(html)).toEqual([
      'Could not open the file',
      'Matharium cannot open “lesson.mth”:',
      ...[0, 1, 2, 3, 4, 5].map((i) => `objects[${i}] (object P${i}): “visible” is missing`),
      '…and 2 more',
      'Nothing was changed: your current work is still open.',
      'Close',
    ]);
  });

  it('in Arabic, for a shared link', () => {
    expect(text(renderToStaticMarkup(<FileErrorView error={{ source: { kind: 'link' }, issues: [{ code: 'notMatharium' }] }} lang="ar" onClose={close} />))).toEqual([
      'تعذّر فتح الملف', 'لا يستطيع Matharium فتح رابط المشاركة:', 'هذا ليس مشروع Matharium: ينقصه &quot;app&quot;: &quot;matharium&quot;.',
      'لم يتغيّر شيء: عملك الحالي ما زال مفتوحًا.', 'إغلاق',
    ]);
  });
});
