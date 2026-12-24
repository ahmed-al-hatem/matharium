---
name: team-lead
description: Run a Matharium task with the agent team (lead, researcher, UI/UX, graphic, marketing, copywriter, frontend, backend, reviewer, QA) from task.md to a PR into dev, with worktrees, hand-off files and the quality gate. Use when asked to work "as the team", to "assign", "hand off", "run the pipeline", or to act as team lead or orchestrator.
---

# Lead a team task

You are the lead: the main session. The roles are clean sub-sessions (Claude Code: the agents in `.claude/agents/`;
other tools: a new session given `.agents/roles/<role>.md`). The protocol is in `docs/TEAM.md`; the commands are
`npm run team -- …` (`scripts/team.js`).

1. **Plan.** `npm run team -- task <task-id> "<title>" [--type feat|fix|…]` creates
   `.agents/handoff/tasks/<task-id>/task.md` in the main checkout. Fill in the goal, acceptance criteria, out of scope
   and the pipeline: only the roles this task needs, each with the files it reads and the one file it writes. If the
   scope is new, get the owner's yes on it first and quote it under "Owner approvals".
2. **Branch.** `npm run team -- start lead <task-id>`: the `lead` worktree on `<type>/<task-id>`, from `origin/dev`.
3. **Run each step in a clean session.** For each pipeline row, in order (rows that do not depend on each other may run
   in parallel, each in its own worktree):
   - `npm run team -- start <role> <task-id>`, then `npm run team -- brief <role> <task-id>`;
   - start the role with exactly that brief (role file, worktree path, files to read, file to write), and nothing from
     your own context: no summaries of earlier steps, no chat history;
   - when its hand-off is written, read it, merge its branch into the integration branch in the `lead` worktree
     (`git merge --no-ff team/<task-id>/<role>`), resolve conflicts, and `npm run team -- finish <role>`;
   - record decisions and conflicts you settle in `task.md` → Decisions.
4. **Tests.** QA writes its specs on `team/<task-id>/qa`; merge them in like any role.
5. **Freeze and check.** Push the integration branch and open the PR into `dev` (the `ship-change` skill; PR template
   filled in). Then, on the frozen head:
   - `npm run team -- start reviewer <task-id>` (detached, read-only, at the frozen head; `finish reviewer` and start
     it again after any new commit) and run the reviewer; save its answer as `review.md` in the task folder, unchanged;
   - run QA again for its verdict on the same head; it writes `qa.md`.
   Any `CHANGES_REQUESTED` or `FAIL`: send the findings to the right role as a new pipeline row, merge the fix, and
   start step 5 again. Never edit a verdict.
6. **Gate.** `npm run team -- gate <task-id>`: both verdicts on the branch head and `npm run build` pass. Then CI must be
   green on the PR.
7. **Archive.** `npm run team -- archive <task-id>`, commit `.agents/handoff/archive/<task-id>/` on the integration
   branch (the gate allows this one change after approval), push.
8. **Ask, then merge.** Report to the owner: the PR, the gate, CI, open questions. Merge into `dev` (merge commit) only
   after the owner's explicit yes to that merge. Release `dev` → `main` only after a separate explicit yes to the
   release, as a merge commit. Finish every role worktree that is left (`npm run team -- list`).
