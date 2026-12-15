import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LiveRegion } from './LiveRegion';
import { LIVE_REGION_ID } from './announce';

describe('LiveRegion', () => {
  it('is an empty, visually hidden, polite status region with the id announce() writes to', () => {
    const html = renderToStaticMarkup(<LiveRegion />);
    expect(html).toBe(`<div id="${LIVE_REGION_ID}" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>`);
  });
});
