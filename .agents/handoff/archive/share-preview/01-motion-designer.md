# Hand-off: motion-designer

## Done
- `scripts/og/render.mjs`: every frame is an SVG computed from one timeline, rasterised by ffmpeg (librsvg); no npm packages.
  - Card: app background #0D0E0D with a soft glow, the graph grid and axes, the Matharium icon on a raised tile,
    the wordmark (Space Grotesk 600), a tagline, the six apps and "Free · Works offline · English and Arabic".
  - Motion (4.8 s loop, 20 fps): coral y = 2 sin(1.1x) draws 0.25–2.05 s, teal y = 0.12x² − 2.4 draws 0.85–2.65 s,
    each with a pen tip and halo and ease-in-out; the crossing point pops in (2.65–2.95 s, ease-out-back); hold;
    fade out 4.05–4.55 s; the empty grid leads back into frame 0. Curves come out from behind the text fade.
- `scripts/og/text.py` + `text.json`: the words as outlines (HarfBuzz shaping, fontTools), so no font is needed to render.
- Rendered: `public/og/card.png` 191 KB (frame at 3.6 s), `public/og/card.gif` 402 KB, both 1200x630.

## For the next role
- Meta tags must point to /og/card.png (still) and /og/card.gif (moving copy). Keep both out of the PWA precache.
