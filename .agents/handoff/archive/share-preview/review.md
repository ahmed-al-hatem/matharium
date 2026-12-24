# Review: share-preview

Reviewer: a read-only session that read the diff and the rendered cards (no install, so no local runs; CI runs them).

## Findings and what was done
- High: the GIF's first frame was an empty grid, so an app that shows only the first frame would show no curves.
  Fixed: the loop now starts and ends on the finished card; the still PNG is that frame.
- Medium: `%SITE_URL%` could meet Vite's own %ENV% replacement first. Fixed: the plugin's hook runs with order 'pre'.
- Medium: `routes` in vercel.json excludes rewrites, redirects, headers and cleanUrls later. Noted in docs/SHARING.md.
  The Telegram/Discord route can be confirmed only on the live site (Vercel previews need a sign-in).
- Low: `globIgnores` replaces the plugin's default; the node_modules pattern is kept.
- Low: the "first visit stays English" test passed trivially. Fixed: it runs with an Arabic browser locale.
- Design: legibility at ~300 px (bigger tagline, logo and app line; second meta line dropped), the curve's tail too close
  to the wordmark (graph moved 60 px right, fade wider), timing (longer hold on the full card), grid opacity raised.

## Verdict
APPROVED after the fixes above, pending green CI.
