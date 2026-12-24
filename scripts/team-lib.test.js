import { describe, expect, it } from 'vitest';
import {
  briefFor, checkGate, field, integrationBranch, parseTask, parseVerdict, roleBranch, sameCommit, validateTaskId,
} from './team-lib.js';

const TASK = `# Task ui-graph-toolbar: Graph toolbar

- **Id:** ui-graph-toolbar
- **Branch:** feat/ui-graph-toolbar

## Pipeline

| # | Role | Reads | Writes |
|---|---|---|---|
| 1 | researcher | task.md | 01-researcher.md |
| 2 | ux-designer | 01-researcher.md | 02-ux-designer.md |
| 3 | frontend-dev | \`02-ux-designer.md\`, 01-researcher.md | 03-frontend-dev.md |
| 4 | qa | 03-frontend-dev.md | qa.md |
| 5 | frontend-dev | qa.md | 05-frontend-dev.md |
| x | not-a-role | a | b |
`;

const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const OTHER = 'ffffffffffffffffffffffffffffffffffffffff';

describe('task ids and branches', () => {
  it('accepts short kebab-case ids and refuses anything a branch or folder name could trip on', () => {
    expect(validateTaskId('ui-graph-toolbar')).toBe('ui-graph-toolbar');
    for (const bad of ['', 'a', 'UI-x', 'ui_x', 'ui--x', 'ui-x-', '-ui', 'ui/x', '../x', 'x'.repeat(49)]) {
      expect(() => validateTaskId(bad)).toThrow();
    }
  });

  it('names role branches team/<task>/<role> and integration branches <type>/<task>', () => {
    expect(roleBranch('ui-graph-toolbar', 'qa')).toBe('team/ui-graph-toolbar/qa');
    expect(integrationBranch('feat', 'ui-graph-toolbar')).toBe('feat/ui-graph-toolbar');
    expect(() => roleBranch('ui-graph-toolbar', 'boss')).toThrow(/Unknown role/);
    expect(() => integrationBranch('main', 'ui-graph-toolbar')).toThrow();
  });
});

describe('task.md', () => {
  it('reads the branch and the pipeline rows, skipping rows that are not roles', () => {
    const task = parseTask(TASK);
    expect(task.branch).toBe('feat/ui-graph-toolbar');
    expect(task.pipeline.map((r) => r.role)).toEqual(['researcher', 'ux-designer', 'frontend-dev', 'qa', 'frontend-dev']);
    expect(task.pipeline[2].reads).toEqual(['02-ux-designer.md', '01-researcher.md']);
  });

  it('gives a role only task.md and the files its rows list (the clean-session brief)', () => {
    const task = parseTask(TASK);
    expect(briefFor(task, 'frontend-dev')).toEqual({
      reads: ['task.md', '02-ux-designer.md', '01-researcher.md', 'qa.md'],
      writes: ['03-frontend-dev.md', '05-frontend-dev.md'],
    });
    expect(() => briefFor(task, 'marketing')).toThrow(/no step/);
  });

  it('reads Key: value lines with or without bold', () => {
    expect(field('- **Verdict:** PASS', 'Verdict')).toBe('PASS');
    expect(field('Commit: `abc1234`', 'Commit')).toBe('abc1234');
    expect(field('nothing here', 'Commit')).toBeNull();
  });
});

describe('quality gate', () => {
  const review = parseVerdict(`- **Verdict:** APPROVED\n- **Commit:** ${SHA}`);
  const qa = parseVerdict(`- **Verdict:** PASS <!-- PASS | FAIL -->\n- **Commit:** ${SHA}`);

  it('opens when the reviewer approved and QA passed the branch head', () => {
    expect(checkGate({ review, qa, head: SHA, changedSinceApproved: [] })).toEqual([]);
  });

  it('stays closed without both verdicts, or with a negative one', () => {
    expect(checkGate({ review: null, qa, head: SHA })).toHaveLength(1);
    expect(checkGate({ review, qa: null, head: SHA })).toHaveLength(1);
    const rejected = parseVerdict(`Verdict: CHANGES_REQUESTED\nCommit: ${SHA}`);
    expect(checkGate({ review: rejected, qa, head: SHA }).join()).toMatch(/not APPROVED/);
    const failed = parseVerdict(`Verdict: FAIL\nCommit: ${SHA}`);
    expect(checkGate({ review, qa: failed, head: SHA }).join()).toMatch(/not PASS/);
  });

  it('stays closed when review and QA checked different commits, or a verdict names none', () => {
    const qaOther = { verdict: 'PASS', commit: OTHER };
    expect(checkGate({ review, qa: qaOther, head: SHA }).join()).toMatch(/same commit/);
    expect(checkGate({ review, qa: { verdict: 'PASS', commit: null }, head: SHA }).join()).toMatch(/no "Commit:"/);
  });

  it('allows only the archived hand-off after approval; any other change closes it again', () => {
    expect(checkGate({ review, qa, head: OTHER, changedSinceApproved: ['.agents/handoff/archive/t/review.md'] })).toEqual([]);
    expect(checkGate({ review, qa, head: OTHER, changedSinceApproved: ['src/App.tsx'] }).join()).toMatch(/changed after approval/);
    expect(checkGate({ review, qa, head: OTHER, changedSinceApproved: null }).join()).toMatch(/moved past/);
  });

  it('matches a short SHA to its full form, but not to too short a prefix', () => {
    expect(sameCommit('a1b2c3d', SHA)).toBe(true);
    expect(sameCommit('a1b2c3', SHA)).toBe(false);
    expect(sameCommit(SHA, OTHER)).toBe(false);
  });
});
