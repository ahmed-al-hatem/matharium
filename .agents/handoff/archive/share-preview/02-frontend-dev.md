# Hand-off: frontend-dev

## Done
- index.html: title, description, canonical, Open Graph, Twitter card, JSON-LD (WebApplication), noscript text,
  and an inline script that applies a saved Arabic choice (lang/dir) before the first paint.
- vite.config.ts: plugin `matharium-share-preview` fills %SITE_URL%, adds noindex on the mirror build, writes
  share/animated.html (the page with og:image = card.gif); og/ and share/ are kept out of the Workbox precache;
  the manifest description matches.
- vercel.json: a `routes` entry sends `/` to share/animated.html when the user agent has TelegramBot or Discordbot
  (routes run before the file system; rewrites do not, and `/` is a file).
- src/App.tsx: an untitled project's tab title is its app's name in the interface language.
- public/robots.txt, public/sitemap.xml; docs/SHARING.md; `npm run og`.
- Tests: e2e/share.spec.ts (tags, titles in English and Arabic, early RTL, first visit LTR),
  e2e/share-pwa.spec.ts (build serves the cards with the right sizes, robots, sitemap, the animated copy; mirror noindex).

## What to test
- Desktop and mobile, English and Arabic. The Telegram/Discord route can only be checked on the live site
  (Vercel previews ask for a sign-in, so bots cannot read them): docs/SHARING.md lists the phone checks.
