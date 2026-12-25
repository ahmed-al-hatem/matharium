# Matharium logo

The symbol is two curves that cross at one point, a coral one and a teal one, with a gold dot where they meet. The wordmark is "matharium" in Caveat with the "a" in coral. Every file here is drawn by `npm run brand` (`scripts/brand/render.mjs`), so change the script, not the files.

## Files

| File | Use |
| --- | --- |
| `logo/symbol.svg` | The app icon: the mark on its dark tile. |
| `logo/symbol-small.svg` | The same with thicker lines and a bigger dot, for 16 and 32 px (favicon). |
| `logo/mark.svg` | The mark alone, no tile, for dark backgrounds. |
| `logo/mark-mono.svg` | One colour (`currentColor`), for print, stamps and single-colour places. |
| `logo/wordmark-on-dark.svg`, `logo/wordmark-on-light.svg` | The name alone. |
| `logo/lockup-horizontal-on-dark.svg`, `logo/lockup-horizontal-on-light.svg` | Mark and name side by side: headers, README, banners. |
| `logo/lockup-stacked-on-dark.svg`, `logo/lockup-stacked-on-light.svg` | Mark above the name: square spaces, profile images. |

On a dark background the mark stands alone; on a light one it keeps its dark tile, because the coral and teal lines need the dark behind them.

The script also writes what browsers and installs read: `public/icon.svg`, `public/favicon.svg`, `public/favicon.ico` (16, 32, 48), `public/pwa-64x64.png`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/maskable-icon-512x512.png` and `public/apple-touch-icon-180x180.png`. After a change, also update `mcp/src/icon.ts`, which inlines `public/icon.svg` and `public/pwa-64x64.png` (its test checks they match), and run `npm run og` so the link card picks up the new symbol.

## Colours

| Name | Hex |
| --- | --- |
| Background | `#0D0E0D` |
| Coral | `#E45B45` |
| Teal | `#6DC4AA` |
| Gold | `#E1B549` |
| White (on dark) | `#F5F5F5` |
| Ink (on light) | `#141514` |

## Rules

- Keep clear space around the logo at least as wide as the coral "a" of the wordmark.
- Don't set the wordmark narrower than 80 px; below that use the symbol alone.
- Don't stretch, rotate, outline, recolour or add shadows or glow. For one colour, use `mark-mono.svg`.
- The name is Latin only. There is no Arabic wordmark.
