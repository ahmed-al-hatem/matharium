import { LIVE_REGION_ATTRS, LIVE_REGION_ID } from './announce';

/**
 * The screen-reader live region announce() writes to. Rendered once, empty, when the app mounts, so it is
 * already in the page when the first message arrives. React never puts children in it; announce() sets its text.
 */
export function LiveRegion() {
  return <div id={LIVE_REGION_ID} className="sr-only" {...LIVE_REGION_ATTRS} />;
}
