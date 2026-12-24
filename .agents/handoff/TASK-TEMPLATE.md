# Task {{id}}: {{title}}

- **Id:** {{id}}
- **Branch:** {{branch}}
- **Opened:** {{date}} by the lead
- **Status:** planning <!-- planning | in progress | review | gate open | merged into dev | released -->

## Goal

<!-- What a user gets, in one or two sentences. Link the issue or the owner's message if there is one. -->

## Acceptance criteria

<!-- Checkable lines. QA tests these; the reviewer checks the code against them. -->
- [ ] Works in English and Arabic (RTL), desktop and phone width.
- [ ] 

## Out of scope

<!-- What this task must not touch. `mcp/` is worked on separately: list it here unless this task is about it. -->
- `mcp/`

## Pipeline

Each row is one clean session: the role reads only the files in "Reads" (plus this task.md and its role file) and
writes only the file in "Writes". Number the files in the order they are written. Remove the rows this task does not need.

| # | Role | Reads | Writes |
|---|---|---|---|
| 1 | researcher | task.md | 01-researcher.md |
| 2 | ux-designer | 01-researcher.md | 02-ux-designer.md |
| 3 | copywriter | 02-ux-designer.md | 03-copywriter.md |
| 4 | frontend-dev | 02-ux-designer.md, 03-copywriter.md | 04-frontend-dev.md |
| 5 | qa | 04-frontend-dev.md | qa.md |
| 6 | reviewer | 04-frontend-dev.md | review.md |

## Decisions

<!-- The lead adds dated lines: what was decided, by whom, why. Conflicts between roles are settled here. -->

## Owner approvals

<!-- The owner's own yes, quoted with its date: scope, merge into dev, release to main. Nothing merges without one. -->
