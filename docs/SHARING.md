# Sharing and search

What a chat app or a search engine sees when someone shares or looks up Matharium, and how to change it.

## What each app shows

The tags are in `index.html` (the landing page) and `app/index.html` (the calculator); `vite.config.ts` (the `matharium-share-preview` plugin) fills in the site address and
the card's version.
Every address is absolute (`https://matharium.ahmadhatem.dev/...`), because preview bots do not resolve relative ones.

| App | Reads | Shows |
|---|---|---|
| Telegram, iMessage | `og:video` | the card with the curves drawing themselves (`og/card.mp4`) |
| WhatsApp, LinkedIn, Facebook, X, Slack, Discord, Signal | `og:image` | the still card (`og/card.png`) |
| Google and other search engines | `index.html`, `app/index.html`, `robots.txt`, `sitemap.xml` | the title, the description, and the `WebApplication` data (JSON-LD) |

Preview bots do not run JavaScript, so everything they need is in the HTML itself. Everything after `#` in a link
(`#/cas`, `#p=...`) never reaches a server, so every link to the app gets the same preview for now.

## The moving card

The page names both a still image (`og:image`) and a short video of the same card (`og:video`, MP4, 1200x630, with its
type and size). Apps that play video in previews use the video; the others ignore it and show the image. The first
version of this (Dec 2026) served an animated GIF to Telegram's bot through a `vercel.json` route instead, and Telegram
showed a still image: Telegram plays `og:video`, not a GIF.

Discord plays `og:video` only when `og:type` is `video.other`, which would change how every other app treats the
page, so Discord shows the still card.

## Changing the card

Chat apps keep a preview's image by its address, often for weeks, so both addresses end in `?v=` and a hash of the two
files (`ogVersion` in `vite.config.ts`). A new render gets a new address, and apps fetch it at once.

## Rendering the card again

```bash
npm run og                                   # public/og/card.png and card.mp4; needs ffmpeg with librsvg and libx264
python3 -I scripts/og/text.py node_modules/@fontsource   # only after changing a text on the card
```

`scripts/og/render.mjs` draws every frame as SVG from an explicit timeline (curves drawn with easing, the crossing
points, a hold) and ffmpeg turns them into an H.264 MP4 (30 fps, no sound, index at the front). The loop starts and ends on the finished card, so an app that
shows only the first frame still shows the full design; the still PNG is that same frame (`STILL_AT`). The words are outlines from `scripts/og/text.json`, so no font needs to be
installed. The wordmark is the top bar's own (`.logo`: Caveat, the "a" in coral), drawn from the font, so it stays sharp
at any size. Budgets: PNG under 300 KB, MP4 under 1 MB; `e2e/share-pwa.spec.ts` checks sizes and dimensions.

## Checking a change

After a release to `main`, on a phone:

1. Telegram: send the link to `@WebpageBot` to clear its cached preview, then paste it in a chat. The card should move.
2. WhatsApp: paste `https://matharium.ahmadhatem.dev/?v=2` (a new `v` skips the cached preview). The still card shows.
3. iPhone Messages (iMessage): paste the link. The card should move.
4. LinkedIn: [Post Inspector](https://www.linkedin.com/post-inspector/). Facebook: [Sharing Debugger](https://developers.facebook.com/tools/debug/).
5. Google: [Rich Results Test](https://search.google.com/test/rich-results) for the JSON-LD, and add `sitemap.xml` in
   Search Console once.

Vercel preview deployments ask for a sign-in, so preview bots cannot read them: check previews on the live site only.

## The GitHub Pages mirror

The mirror under `/matharium/` is built with `BASE_PATH`; it gets `<meta name="robots" content="noindex">` and its
canonical link names the official site, so it never competes with it in search results.
