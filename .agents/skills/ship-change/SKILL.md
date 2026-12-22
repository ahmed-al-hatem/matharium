---
name: ship-change
description: Take a finished change in Matharium from its branch to a pull request into dev, with the checks CI runs. Use when work is ready to commit, push and open as a PR, or when asked to "ship", "open a PR" or "send for review".
---

# Ship a change

1. **Branch.** Work is on its own branch from an up-to-date `dev`:
   `git fetch origin && git switch -c <type>/<short-name> origin/dev` (`feat`, `fix`, `chore`, `docs`, `refactor`).
   Never commit to `dev` or `main` directly.
2. **Checks**, in this order, and fix what fails:
   ```bash
   npm run build   # type-check + production build
   npm run lint    # errors fail CI; do not add new warnings
   npm test        # unit tests, including golden answers and performance budgets
   npm run e2e     # when the UI changed (CI runs it on every PR)
   ```
   Never skip, delete or loosen a test to get green.
3. **Look at it.** For UI changes, run `npm run dev` and check English and Arabic (RTL), desktop and a phone-width
   window.
4. **Docs.** Update what the change touches: `README.md` features, `docs/` (file format, golden answers, architecture),
   and `AGENTS.md` if a rule or command changed.
5. **Commit** with a Conventional Commit message: `feat(cas): add PartialFractions for rational functions`.
6. **Push and open the PR into `dev`** (not `main`). The description says what a user sees before and after, what
   changed, and how it was tested. Fill in the PR template.
7. **Wait for CI** and fix any failure with new commits on the branch.
8. **Stop there.** Do not merge. Merging into `dev`, and releasing `dev` → `main` with a merge commit, need the
   owner's explicit approval each time.
