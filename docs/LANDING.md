# The landing page and the addresses

The site has two parts: a landing page for visitors, and the calculator itself in `app/`.

| Address | What | Built from |
|---|---|---|
| `/` | The landing page, in English | `index.html` |
| `/app/` | The calculator (the React app) | `app/index.html` → `src/main.tsx` |
| `/app/#/cas`, `/app/#/3d`, … | One app of the suite (`src/apps/route.ts`) | the same |
| `/app/#p=…` | A share link | the same |
| `/app/#connect` | The calculator with the "Connect to your AI assistant" dialog open | the same |

Both pages are inputs of the Vite build (`build.rollupOptions.input` in `vite.config.ts`), so both get the share and
search tags, the manifest link and hashed assets.

## When the landing page opens and when the calculator opens

- A browser on `/` gets the landing page. Its buttons open `app/`, which shows the app that was open last.
- Links made before the calculator moved (`/#/cas`, `/#p=…`, `/?shared#p=…`) still open the calculator: a small
  script at the top of `index.html` sends them to `app/` before anything is drawn, keeping the query and the hash.
  The part after `#` never reaches the server, so this has to happen in the page.
- The installed app opens `app/` directly (`start_url` in the manifest), and so do its shortcuts (`app/#/<id>`) and
  `.mth` files opened from the computer (`file_handlers`). An app installed before the move still has `start_url` `.`
  until the browser updates its copy of the manifest; the same script sends it on when it runs standalone.
- The service worker precaches both pages by their own addresses. `navigateFallback` serves `app/index.html` for any
  other address under `app/`.

The GitHub Pages mirror works the same way under `/matharium/` and `/matharium/app/`, because every link between the
pages is relative.

## The pages

| Address | File | Script |
|---|---|---|
| `/` | `index.html` | `src/landing/en.ts` |
| `/ar/` | `ar/index.html` | `src/landing/ar.ts` |
| `/privacy/` | `privacy/index.html` | `src/landing/en.ts` |
| `/ar/privacy/` | `ar/privacy/index.html` | `src/landing/ar.ts` |
| any address with no page | `404.html` | `src/landing/notfound.ts` |

The pages follow the approved design (Claude Design, "Matharium landing page design"): one scroll scene where the
background turns into each of the six apps, the steps come out of the depth and pass the camera, six dots on the side
show where you are, and after 4 seconds without input on the first screen the background alone tours the apps.
With reduced motion, everything is shown in place and nothing moves.

- **No React, no math library.** The landing script (`src/landing/main.ts`) draws the curves with plain arithmetic, so
  the first visit loads about 25 KB (gzip) of HTML, CSS and script, plus the fonts. The calculator's 490 KB load only
  when it is opened, or in the background once the page has loaded (the service worker), except with Data Saver on.
- **Bindings.** The markup is the design's. A value that moves is a binding: `data-b` (attributes and style
  properties, `[kind, name, "template with {key}"]`), `data-t` (text) and `data-click` (a handler). `render()` computes
  every key from the scroll position; `apply()` writes the ones that changed.
- **Both languages.** English and Arabic are separate HTML files with the same structure: a change to one is made to
  the other too. The Arabic page draws the scene mirrored (`dir="rtl"`).
- **The AI section** takes its install links, commands and ready agent requests (Copy prompt) from `src/io/mcpLinks.ts`, like the app's Connect dialog. Claude on the
  web and ChatGPT show "Soon" until `VITE_MCP_REMOTE_URL` is set at build time.
- **Install app** opens the browser's install prompt where there is one (Chrome, Edge, Android) and otherwise opens
  the calculator, which has its own install button.
- **Fonts.** `en.ts` and `ar.ts` import only the font files the pages use; the Arabic headline is Aref Ruqaa.

## The page for addresses that have no page (404)

`404.html` is the approved design's "404 page" (option A): a coral curve draws itself from 400 towards 404, stops at an
open circle with the label "f(404) is undefined", then goes on to 408. Below it, "This page is undefined." with
"Open calculator" and "Home". On a phone the graph zooms in on 402 to 406. With reduced motion the last frame shows
at once.

- **Served with status 404 at any depth.** Vercel and GitHub Pages both answer an address with no file with the
  `404.html` at the root of the site (on the mirror, `/matharium/404.html`). `vite preview` does the same through the
  `matharium-404` plugin in `vite.config.ts`, so `e2e/notfound.pwa.spec.ts` sees what visitors see. Every link and
  asset in the page starts with the base path (`%BASE_URL%`), because the page is shown at any depth.
- **One file, both languages.** A script in the head picks the language before the first paint: Arabic for addresses
  under `ar/`, or when the visitor picked Arabic before (`matharium.lang`); English otherwise. The other language's
  block is hidden (`src/landing/notfound.css`), and a browser downloads only the fonts of the language shown. The
  language button switches in place and keeps the choice, so "Open calculator" opens the calculator in that language.
- **Light.** No landing script: about 5 KB (gzip) of HTML and 1 KB of script and CSS, plus the landing's shared CSS.
- **The logo** in its header is the same markup as the other pages' headers: a change to the logo is made here too.
