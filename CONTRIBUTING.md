# Contributing to Matharium

Thank you for helping. Matharium is a free, open-source math app for students and teachers, in English and Arabic.
Bug reports, wrong answers, ideas and pull requests are all welcome.

<div dir="rtl">

**بالعربية باختصار:** يسعدنا إسهامك. افتح Issue للمشكلة أو الفكرة (بالعربية أو الإنجليزية)، وإذا وجدت نتيجة رياضية خاطئة فاكتب المدخل والنتيجة الصحيحة وكيف حسبتها. للكود: أنشئ فرعاً من `dev`، وأضف الاختبارات، وتأكد أن `npm run build && npm run lint && npm test` تنجح، ثم افتح Pull Request إلى `dev`. أي نص جديد في الواجهة يُكتب بالعربية والإنجليزية معاً. الثغرات الأمنية لا تُنشر في Issue: راجع [SECURITY.md](SECURITY.md).

</div>

## Reporting a problem

Open an [issue](https://github.com/ahmed-al-hatem/matharium/issues/new/choose), in English or Arabic. Please include:

- what you typed or did, step by step;
- what you expected and what happened (a screenshot helps);
- the app (Graphing, CAS, …), the language, and your browser and device.

**A wrong math answer** is the most useful report there is. Give the exact input, Matharium's answer, the correct
answer and how you know it (your working, a textbook, another tool). Settings matter here: degrees or radians, decimal
places, and that `log(x)` means base 10 and `ln(x)` the natural logarithm.

Security problems are the exception: do not open a public issue; follow [SECURITY.md](SECURITY.md).

## Suggesting a feature

Open an issue describing who it helps and an example of how it would be used. For large changes, please wait for a
reply before writing code, so the work fits the plan in [docs/](docs/README.md).

## Sending a pull request

1. **Set up** (Node.js 22, npm): fork the repository, then
   ```bash
   git clone https://github.com/<you>/matharium.git && cd matharium
   git switch dev && npm ci && npm run dev
   ```
2. **Branch from `dev`**: `git switch -c fix/short-description` (`feat/`, `fix/`, `docs/`, `chore/`, `refactor/`).
3. **Follow the project rules** in [AGENTS.md](AGENTS.md). The important ones:
   - every new UI text in `src/i18n/i18n.ts` in **English and Arabic**, and the layout checked in Arabic (RTL);
   - **no network at run time**: no CDN, no remote fonts; new dependencies only after discussion;
   - every new command or syntax gets a **hand-checked golden answer** ([docs/GOLDEN-ANSWERS.md](docs/GOLDEN-ANSWERS.md));
   - unit tests next to new logic, a Playwright spec in `e2e/` for new UI;
   - a change to the saved file follows [docs/FILE-FORMAT.md](docs/FILE-FORMAT.md) so old files still open.
4. **Check** before you push:
   ```bash
   npm run build && npm run lint && npm test
   npm run e2e   # for UI changes; run `npx playwright install chromium` once first
   ```
5. **Commit** with [Conventional Commits](https://www.conventionalcommits.org/): `fix(cas): keep ln exact in derivatives`.
6. **Open the pull request into `dev`** (not `main`) and fill in the template: what changes for the user, how you
   tested it, and screenshots for UI changes in both languages. CI runs the build, lint, unit and browser tests.

The maintainer reviews every pull request and merges it into `dev`; releases go from `dev` to `main`, which deploys
https://matharium.ahmadhatem.dev.

Using a coding agent? [AGENTS.md](AGENTS.md) and the skills in [.agents/skills/](.agents/skills/) are written for it.
Running several agents as a team (lead, designers, developers, reviewer, QA)? Follow [docs/TEAM.md](docs/TEAM.md): one
worktree per role, hand-off files in `.agents/handoff/`, and a gate of build, review and QA before the lead merges.

## Licence of contributions

By contributing, you agree that your contribution is released under the [MIT License](LICENSE) of this project. Do not
copy code, text, icons or test data from other math software; Matharium learns from how other tools behave, not from
their material.
