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
