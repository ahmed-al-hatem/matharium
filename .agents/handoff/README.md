# Hand-offs

The team talks through files, not through chat memory. A session that starts a step reads the files the task's
pipeline names, and leaves one file for the next role. The whole protocol is in [docs/TEAM.md](../../docs/TEAM.md).

## Where the files live

| Path | Tracked by git | What |
|---|---|---|
| `.agents/handoff/tasks/<task-id>/` | no (`.gitignore`) | The live folder of a task, **in the main checkout only**. Every role worktree reads and writes this same folder, so nothing in it ever conflicts between branches. `npm run team -- where` prints its full path. |
| `.agents/handoff/archive/<task-id>/` | yes | The finished task's hand-offs, copied by the lead (`npm run team -- archive <task-id>`) and committed with the task's PR, so the record outlives every session. |
| `TASK-TEMPLATE.md` | yes | The lead's `task.md`: goal, acceptance criteria, pipeline, decisions, the owner's approvals. |
| `HANDOFF-TEMPLATE.md` | yes | What every role writes when its step ends (`NN-<role>.md`). |
| `REVIEW-TEMPLATE.md`, `QA-TEMPLATE.md` | yes | The two verdicts the quality gate reads (`review.md`, `qa.md`). |

## A task folder

```
tasks/ui-graph-toolbar/
  task.md               the lead: goal, criteria, pipeline, decisions, approvals
  01-researcher.md      each role's hand-off, numbered in pipeline order
  02-ux-designer.md
  03-copywriter.md
  04-frontend-dev.md
  qa.md                 QA's verdict: PASS or FAIL, and the commit it tested
  review.md             the reviewer's verdict: APPROVED or CHANGES_REQUESTED, and the commit it read
```

## Rules

1. Read only what your row of the pipeline lists (`npm run team -- brief <role> <task-id>` prints it). If you need
   more, write it as an open question in your hand-off; the lead decides.
2. Write only your own file. Never edit another role's hand-off; answer it in yours.
3. A hand-off stands on its own: the next role must be able to start from it without asking you anything.
4. Never put secrets, keys or personal data in a hand-off.
5. `review.md` and `qa.md` name the full commit SHA they checked. A new commit on the branch (other than the archive)
   makes them stale, and the gate closes again.
