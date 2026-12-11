import { describe, expect, it } from 'vitest';
import { SvgCtx } from './svgctx';

const text = (setup: (c: SvgCtx) => void) => {
  const c = new SvgCtx(10, 10);
  setup(c);
  c.fillText('t', 0, 0);
  return /<text[^>]*>/.exec(c.toString())![0];
};

describe('SvgCtx text direction', () => {
  it('pins the drawing to LTR so numbers keep their minus sign in front', () => {
    expect(new SvgCtx(10, 10).toString()).toContain('direction="ltr"');
    expect(text((c) => { c.textAlign = 'right'; })).not.toContain('direction=');
  });

  it('marks RTL text and keeps absolute left/right anchors', () => {
    const r = text((c) => { c.direction = 'rtl'; c.textAlign = 'right'; });
    expect(r).toContain('direction="rtl"');
    expect(r).toContain('text-anchor="start"');
    expect(text((c) => { c.direction = 'rtl'; c.textAlign = 'left'; })).toContain('text-anchor="end"');
    expect(text((c) => { c.direction = 'rtl'; c.textAlign = 'start'; })).toContain('text-anchor="start"');
    expect(text((c) => { c.textAlign = 'left'; })).toContain('text-anchor="start"');
    expect(text((c) => { c.textAlign = 'center'; c.direction = 'rtl'; })).toContain('text-anchor="middle"');
  });
});
