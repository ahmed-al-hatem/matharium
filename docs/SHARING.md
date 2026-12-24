# Sharing and search

What a chat app or a search engine sees when someone shares or looks up Matharium, and how to change it.

## What each app shows

The tags are in `index.html`; `vite.config.ts` (the `matharium-share-preview` plugin) fills in the site address.
Every address is absolute (`https://matharium.ahmadhatem.dev/...`), because preview bots do not resolve relative ones.

| App | Reads | Shows |
|---|---|---|
| Telegram, Discord | `share/animated.html` (see below) | the card with the curves drawing themselves (`og/card.gif`) |
| WhatsApp, LinkedIn, Facebook, X, Slack, iMessage, Signal | `index.html` | the still card (`og/card.png`) |
| Google and other search engines | `index.html`, `robots.txt`, `sitemap.xml` | the title, the description, and the `WebApplication` data (JSON-LD) |

Preview bots do not run JavaScript, so everything they need is in the HTML itself. Everything after `#` in a link
(`#/cas`, `#p=...`) never reaches a server, so every link to the app gets the same preview for now.

## The moving card

Only Telegram and Discord play a moving preview, and a page can name one `og:image`. So the build writes a second copy
of the page, `share/animated.html`, whose image is `og/card.gif`, and `vercel.json` serves that copy at `/` to
requests whose user agent contains `TelegramBot` or `Discordbot`. Everyone else, people included, gets the normal page.
It is a `routes` entry, not a rewrite, because Vercel checks the file system before rewrites, and `/` is a file.
Vercel does not allow `routes` together with `rewrites`, `redirects`, `headers` or `cleanUrls`: a later need for one of
those means moving this rule to Routing Middleware.

## Rendering the card again

```bash
npm run og                                   # public/og/card.png and card.gif; needs ffmpeg with librsvg
python3 -I scripts/og/text.py node_modules/@fontsource   # only after changing a text on the card
```

`scripts/og/render.mjs` draws every frame as SVG from an explicit timeline (curves drawn with easing, the crossing
points, a hold) and ffmpeg turns them into the GIF. The loop starts and ends on the finished card, so an app that
shows only the first frame still shows the full design; the still PNG is that same frame (`STILL_AT`). The words are outlines from `scripts/og/text.json`, so no font needs to be
installed. The wordmark is the top bar's own (`.logo`: Caveat, the "a" in coral), drawn from the font, so it stays sharp
at any size. Budgets: PNG under 300 KB, GIF under 2 MB; `e2e/share-pwa.spec.ts` checks sizes and dimensions.

## Checking a change

After a release to `main`, on a phone:

1. Telegram: send the link to `@WebpageBot` to clear its cached preview, then paste it in a chat. The card should move.
2. WhatsApp: paste `https://matharium.ahmadhatem.dev/?v=2` (a new `v` skips the cached preview). The still card shows.
3. Discord: paste the link with a new `?v=`. The card should move.
4. LinkedIn: [Post Inspector](https://www.linkedin.com/post-inspector/). Facebook: [Sharing Debugger](https://developers.facebook.com/tools/debug/).
5. Google: [Rich Results Test](https://search.google.com/test/rich-results) for the JSON-LD, and add `sitemap.xml` in
   Search Console once.

Vercel preview deployments ask for a sign-in, so preview bots cannot read them: check previews on the live site only.

## The GitHub Pages mirror

The mirror under `/matharium/` is built with `BASE_PATH`; it gets `<meta name="robots" content="noindex">` and its
canonical link names the official site, so it never competes with it in search results.
