// Pure helpers for scripts/team.js (no git, no file system), so they can be unit-tested.
// The team's rules are in docs/TEAM.md; this file only encodes the parts a script can check.

/** The roles of the team. `lead` is the main session; the others run as sub-agents (.claude/agents/). */
export const ROLES = [
  'lead',
  'researcher',
  'ux-designer',
  'graphic-designer',
  'marketing',
  'copywriter',
  'frontend-dev',
  'backend-dev',
  'reviewer',
  'qa',
];

/** Roles that only read code. The reviewer gets a detached worktree, so it cannot commit by accident. */
export const READ_ONLY_ROLES = ['reviewer'];

/** Branch prefixes the integration branch may use (the same as AGENTS.md). */
export const BRANCH_TYPES = ['feat', 'fix', 'chore', 'docs', 'refactor', 'test'];

/** Files written after the gate may only be the archived hand-off of the task, nothing that changes the app. */
export const ARCHIVE_DIR = '.agents/handoff/archive/';

/** A task id is short, lower case and safe in a branch name and a folder name: `ui-graph-toolbar`. */
export function validateTaskId(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(id) || id.endsWith('-') || id.includes('--')) {
    throw new Error(`Task id "${id}" must be 2-48 characters: lower-case letters, digits and single dashes (e.g. ui-graph-toolbar).`);
  }
  return id;
}

export function validateRole(role) {
  if (!ROLES.includes(role)) throw new Error(`Unknown role "${role}". Roles: ${ROLES.join(', ')}.`);
  return role;
}

/** The branch a role works on for a task. Only the lead's integration branch is opened as a PR. */
export function roleBranch(taskId, role) {
  validateTaskId(taskId);
  validateRole(role);
  return `team/${taskId}/${role}`;
}

/** The integration branch of a task: `<type>/<task-id>`, the one PR into dev. */
export function integrationBranch(type, taskId) {
  if (!BRANCH_TYPES.includes(type)) throw new Error(`Branch type "${type}" must be one of ${BRANCH_TYPES.join(', ')}.`);
  return `${type}/${validateTaskId(taskId)}`;
}

/** Reads a `Key: value` line (the first one) from a hand-off file. Bold markers around the key are allowed. */
export function field(md, key) {
  const re = new RegExp(`^\\s*(?:[-*]\\s*)?(?:\\*\\*)?${key}(?:\\*\\*)?\\s*:\\s*(?:\\*\\*)?\\s*(.+?)\\s*$`, 'im');
  const m = re.exec(md);
  return m ? m[1].replace(/^`|`$/g, '').trim() : null;
}

/**
 * Reads task.md: the integration branch and the pipeline table
 * (`| # | Role | Reads | Writes |`), which says which hand-off files each role gets in its clean session.
 */
export function parseTask(md) {
  const branch = field(md, 'Branch');
  const pipeline = [];
  for (const line of md.split(/\r?\n/)) {
    const cells = line.trim().match(/^\|(.+)\|$/)?.[1].split('|').map((c) => c.trim().replace(/`/g, ''));
    if (!cells || cells.length < 4) continue;
    const [step, role, reads, writes] = cells;
    if (!/^\d+$/.test(step) || !ROLES.includes(role)) continue;
    const list = (s) => s.split(',').map((x) => x.trim()).filter((x) => x && x !== '-' && x !== '—');
    pipeline.push({ step: Number(step), role, reads: list(reads), writes: list(writes) });
  }
  return { branch, pipeline };
}

/** The hand-off files a role may read for this task, and the file it writes. Fails if the role is not in the plan. */
export function briefFor(task, role) {
  const rows = task.pipeline.filter((r) => r.role === role);
  if (rows.length === 0) throw new Error(`Role "${role}" has no step in this task's pipeline (task.md).`);
  const reads = [...new Set(['task.md', ...rows.flatMap((r) => r.reads)])];
  const writes = [...new Set(rows.flatMap((r) => r.writes))];
  return { reads, writes };
}

/** Reads a verdict file (review.md, qa.md): `Verdict:` and `Commit:` lines. */
export function parseVerdict(md) {
  const verdict = field(md, 'Verdict')?.split(/\s/)[0].toUpperCase() ?? null;
  const commit = field(md, 'Commit')?.split(/\s/)[0].toLowerCase() ?? null;
  return { verdict, commit };
}

/**
 * The quality gate, without the build (the CLI runs `npm run build` itself).
 * Both verdicts must approve the same commit, and that commit must be the branch head, or the head may only add the
 * task's archived hand-off on top of it. Returns the list of problems; an empty list means the gate passes.
 */
export function checkGate({ review, qa, head, changedSinceApproved }) {
  const problems = [];
  if (!review) problems.push('review.md is missing: the reviewer has not given a verdict.');
  else if (review.verdict !== 'APPROVED') problems.push(`review.md says "${review.verdict ?? 'no verdict'}", not APPROVED.`);
  if (!qa) problems.push('qa.md is missing: QA has not given a verdict.');
  else if (qa.verdict !== 'PASS') problems.push(`qa.md says "${qa.verdict ?? 'no verdict'}", not PASS.`);
  if (review?.commit && qa?.commit && !sameCommit(review.commit, qa.commit)) {
    problems.push(`Reviewer checked ${review.commit} but QA checked ${qa.commit}: both must check the same commit.`);
  }
  for (const [name, v] of [['review.md', review], ['qa.md', qa]]) {
    if (v && !v.commit) problems.push(`${name} has no "Commit:" line.`);
  }
  const approved = review?.commit;
  if (approved && head && !sameCommit(approved, head)) {
    const other = (changedSinceApproved ?? []).filter((f) => !f.startsWith(ARCHIVE_DIR));
    if (changedSinceApproved == null) problems.push(`The branch moved past the approved commit ${approved}.`);
    else if (other.length) {
      problems.push(`The branch changed after approval (${other.slice(0, 5).join(', ')}${other.length > 5 ? ', …' : ''}): review and QA again.`);
    }
  }
  return problems;
}

/** Short and long SHAs match when one starts with the other (at least 7 characters). */
export function sameCommit(a, b) {
  if (!a || !b) return false;
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return Math.min(x.length, y.length) >= 7 && (x.startsWith(y) || y.startsWith(x));
}
