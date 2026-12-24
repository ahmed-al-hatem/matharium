# Hand-off: motion-designer

## Done
- `scripts/og/render.mjs`: every frame is an SVG computed from one timeline, rasterised by ffmpeg (librsvg); no npm packages.
  - Card: app background #0D0E0D with a soft glow, the graph grid and axes, the Matharium icon on a raised tile,
    the wordmark (Space Grotesk 600, 104 px), the tagline (36 px) and the six apps (24 px), sized to read at ~300 px wide.
  - Motion (5.0 s loop, 20 fps), starting and ending on the finished card: hold 0–0.9 s, fade the curves 0.9–1.3 s,
    coral y = 2 sin(1.1x) draws 1.45–3.25 s, teal y = 0.12x² − 2.4 draws 1.9–3.7 s, each with a pen tip, halo and
    ease-in-out; the crossing point pops in 3.7–4.0 s (ease-out-back); hold to 5.0 s. Curves come out from behind the text fade.
- `scripts/og/text.py` + `text.json`: the words as outlines (HarfBuzz shaping, fontTools), so no font is needed to render.
- Rendered: `public/og/card.png` 176 KB (frame 0, the finished card), `public/og/card.gif` 367 KB, both 1200x630.
- After the reviewer's notes: frame 0 is the full card, larger type and logo, graph moved right of the text, stronger grid.

## For the next role
- Meta tags must point to /og/card.png (still) and /og/card.gif (moving copy). Keep both out of the PWA precache.

## Follow-up (owner's ask, 2026-12-24)
- The "Matharium" text is now the app's wordmark ("math" + coral "a" + "rium", Caveat, as `.logo` in the top bar),
  drawn as outlines from the font at 140 px, so it stays sharp; the icon tile stays above it.
- The short yellow line under the tagline is gone; the tagline and the apps line moved up to close the gap.
- Rendered: card.png 180 KB, card.gif 372 KB.

## Fix after the owner's Telegram test (2026-12-24)
- Telegram showed the old still card: the vercel.json route to share/animated.html (GIF) did not reach Telegram, and
  Telegram had cached card.png by its address. Telegram plays og:video (MP4), as tryjuice.ai's preview does.
- Now: `public/og/card.mp4` (H.264, 1200x630, 30 fps, 5 s, 84 KB) in og:video for everyone; the GIF, the animated
  copy and vercel.json are removed. Card addresses end in `?v=<hash>` so caches refresh with every new card.
- Discord shows the still card (it needs og:type video.other for og:video, which would affect every other app).
