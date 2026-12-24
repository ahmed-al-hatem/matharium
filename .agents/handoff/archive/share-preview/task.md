# Task: share-preview (UI roadmap, phase 1: sharing and search basics)

## Goal
A shared Matharium link shows a professional preview: the logo with a graph curve drawing itself where the app can play
motion (Telegram, Discord), and a strong still card everywhere else. Search engines get a title, a description,
structured data, robots.txt and a sitemap.

## Owner's decisions (Ahmed, 2026-12-24)
- First visit: English. Preview title and description: English.
- Motion: Telegram and Discord; WhatsApp, LinkedIn, X and Facebook show the still card.
- Animation: made by a professional animation role, with suitable skills and libraries.
- Still card: the last frame of the animation (logo, name, the drawn curves) on the app's dark background.
- GitHub Pages mirror: noindex, canonical to the official site.
- Plan: Claude Doc "Matharium: خطة المرحلة الأولى (المشاركة والبحث)".

## Acceptance criteria
- index.html has Open Graph and Twitter tags with absolute addresses, a canonical link and JSON-LD.
- public/og/card.png (1200x630, < 300 KB) and card.gif (1200x630, < 2 MB), rendered by `npm run og`.
- Telegram's and Discord's bots get share/animated.html (vercel.json); everyone else gets index.html.
- A saved Arabic choice sets lang/dir before the app loads; the tab title names the open app.
- robots.txt, sitemap.xml; the mirror build is noindex.
- e2e: e2e/share.spec.ts, e2e/share-pwa.spec.ts. Nothing under mcp/ changes.

## Pipeline
1. motion-designer: scripts/og/, public/og/ (reads: task.md)
2. frontend-dev: index.html, vite.config.ts, vercel.json, src/App.tsx, e2e (reads: task.md, 01)
3. reviewer: the whole diff and the rendered cards (reads: task.md, 01, 02)
4. qa: CI (build, lint, unit, e2e desktop/mobile/pwa)

## Approvals
- Merge into dev: only with the owner's explicit yes.
