# Roles

One file per role of the team. Each is the whole brief for a clean session: the role file, `task.md` and the hand-off
files the task's pipeline lists, nothing else. Claude Code runs them as sub-agents (`.claude/agents/`, which point
here); any other agent gets this file as its instructions. The team's protocol is in [docs/TEAM.md](../../docs/TEAM.md).

| Role | File | Writes code | Worktree |
|---|---|---|---|
| Team lead (orchestrator) | [lead.md](lead.md) | merges only | `lead`, on the task's integration branch |
| Researcher | [researcher.md](researcher.md) | no | `researcher` |
| UI/UX designer | [ux-designer.md](ux-designer.md) | styles and tokens | `ux-designer` |
| Graphic designer | [graphic-designer.md](graphic-designer.md) | assets (SVG, images) | `graphic-designer` |
| Marketing strategist | [marketing.md](marketing.md) | no | `marketing` |
| Copywriter | [copywriter.md](copywriter.md) | UI text (i18n) | `copywriter` |
| Frontend developer | [frontend-dev.md](frontend-dev.md) | yes | `frontend-dev` |
| Backend developer | [backend-dev.md](backend-dev.md) | yes | `backend-dev` |
| Code and security reviewer | [reviewer.md](reviewer.md) | **never** (read-only) | `reviewer`, detached |
| QA and tester | [qa.md](qa.md) | tests only | `qa` |

## Every role, every session

1. **Start clean.** Read your role file, `AGENTS.md`, the task's `task.md` and only the hand-off files your pipeline
   row lists (`npm run team -- brief <role> <task-id>`). Do not rely on earlier chats.
2. **Stay in your worktree** (`npm run team -- start <role> <task-id>` made it). Never open another role's worktree,
   never switch branches inside yours, never commit to `dev` or `main`.
3. **Stay in your lane.** If the task needs work outside your role, say so in your hand-off; do not do it.
4. **Commit** your work on your branch with a Conventional Commit message, and run the checks your role lists.
5. **Hand off.** Write your file from `.agents/handoff/HANDOFF-TEMPLATE.md` into the task folder, with your last
   commit's SHA, then stop. Never merge, push to `dev`/`main`, or open a PR: that is the lead's.
