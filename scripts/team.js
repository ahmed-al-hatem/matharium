#!/usr/bin/env node
// The team helper: one git worktree and one branch per role, a shared hand-off folder, and the quality gate.
// Usage: `npm run team -- <command> …` (run with no command for help). The rules behind it are in docs/TEAM.md.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import {
  ARCHIVE_DIR, BRANCH_TYPES, READ_ONLY_ROLES, ROLES,
  briefFor, checkGate, integrationBranch, parseTask, parseVerdict, roleBranch, validateRole, validateTaskId,
} from './team-lib.js';

const HELP = `Matharium team helper (docs/TEAM.md)

  npm run team -- where                         main checkout, hand-off folder and worktree folder
  npm run team -- task <task-id> "<title>" [--type feat|fix|chore|docs|refactor|test]
                                                 (lead) new task folder with task.md; integration branch <type>/<task-id>
  npm run team -- start <role> <task-id>         a worktree and branch for one role on one task
  npm run team -- brief <role> <task-id>         what that role's clean session gets: role file, worktree, hand-off files
  npm run team -- list                           the role worktrees in use
  npm run team -- finish <role>                  remove a role's worktree (its branch stays); refuses uncommitted work
  npm run team -- gate <task-id> [--skip-build]  (lead) reviewer APPROVED + QA PASS on the branch head + npm run build
  npm run team -- archive <task-id>              (lead) copy the task's hand-off into the lead worktree, to commit with the PR

Roles: ${ROLES.join(', ')}`;

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (args, cwd) => { try { return git(args, cwd); } catch { return null; } };
const fail = (msg) => { console.error(`team: ${msg}`); process.exit(1); };

/** The main checkout is the first entry of `git worktree list`; the shared hand-off folder lives there. */
function paths() {
  const porcelain = git(['worktree', 'list', '--porcelain']);
  const worktrees = porcelain.split(/\n\n+/).map((block) => {
    const get = (k) => block.split('\n').find((l) => l.startsWith(`${k} `))?.slice(k.length + 1) ?? null;
    return { path: get('worktree'), branch: get('branch')?.replace('refs/heads/', '') ?? null, head: get('HEAD'), detached: block.includes('\ndetached') };
  }).filter((w) => w.path);
  const main = worktrees[0].path;
  return {
    main,
    worktrees,
    handoff: join(main, '.agents', 'handoff', 'tasks'),
    // a sibling folder, so dev servers, ESLint and Vitest in the main checkout never scan the role worktrees
    trees: join(dirname(main), `${basename(main)}.worktrees`),
  };
}

function readTask(p, id) {
  const file = join(p.handoff, validateTaskId(id), 'task.md');
  if (!existsSync(file)) fail(`No task "${id}" (${file}). The lead creates it with: npm run team -- task ${id} "<title>"`);
  const task = parseTask(readFileSync(file, 'utf8'));
  if (!task.branch) fail(`${file} has no "Branch:" line.`);
  return { file, task };
}

const worktreeOf = (p, role) => p.worktrees.find((w) => w.path === join(p.trees, role));

function cmdWhere() {
  const p = paths();
  console.log(`main checkout:   ${p.main}\nhand-off folder: ${p.handoff}\nrole worktrees:  ${p.trees}`);
}

function cmdTask(id, title, opts) {
  const p = paths();
  validateTaskId(id);
  if (!title) fail('Give the task a title: npm run team -- task <task-id> "<title>"');
  const dir = join(p.handoff, id);
  if (existsSync(dir)) fail(`Task "${id}" already exists: ${dir}`);
  const branch = integrationBranch(opts.type ?? 'feat', id);
  const template = readFileSync(join(p.main, '.agents', 'handoff', 'TASK-TEMPLATE.md'), 'utf8');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'task.md'), template
    .replaceAll('{{id}}', id).replaceAll('{{title}}', title).replaceAll('{{branch}}', branch)
    .replaceAll('{{date}}', new Date().toISOString().slice(0, 10)));
  console.log(`Created ${join(dir, 'task.md')}\nFill in the goal, acceptance criteria and pipeline, then: npm run team -- start lead ${id}`);
}

function cmdStart(role, id) {
  const p = paths();
  validateRole(role);
  const { task } = readTask(p, id);
  const path = join(p.trees, role);
  const busy = worktreeOf(p, role);
  if (busy || existsSync(path)) {
    fail(`Role "${role}" already has a worktree (${path}, ${busy?.branch ?? 'detached'}). One task per role at a time: finish it first (npm run team -- finish ${role}).`);
  }
  mkdirSync(p.trees, { recursive: true });
  tryGit(['fetch', 'origin', 'dev'], p.main);
  const branchExists = (b) => tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${b}`], p.main) !== null;
  const integration = task.branch;

  if (role === 'lead') {
    if (branchExists(integration)) git(['worktree', 'add', path, integration], p.main);
    else git(['worktree', 'add', '-b', integration, path, 'origin/dev'], p.main);
    console.log(`lead: ${path} on ${integration} (the task's one PR into dev)`);
    return;
  }
  if (!branchExists(integration)) fail(`The integration branch ${integration} does not exist yet: the lead starts first (npm run team -- start lead ${id}).`);
  if (READ_ONLY_ROLES.includes(role)) {
    // detached at the integration head: the reviewer reads exactly the commit it approves, and cannot commit
    git(['worktree', 'add', '--detach', path, integration], p.main);
    console.log(`${role}: ${path}, read-only, detached at ${git(['rev-parse', '--short', 'HEAD'], path)} (${integration})`);
    return;
  }
  const branch = roleBranch(id, role);
  if (branchExists(branch)) git(['worktree', 'add', path, branch], p.main);
  else git(['worktree', 'add', '-b', branch, path, integration], p.main);
  console.log(`${role}: ${path} on ${branch} (from ${integration}); the lead merges it into ${integration}`);
}

function cmdBrief(role, id) {
  const p = paths();
  validateRole(role);
  const { file, task } = readTask(p, id);
  let brief;
  try { brief = briefFor(task, role); } catch (e) { fail(e.message); }
  const dir = dirname(file);
  const wt = worktreeOf(p, role);
  const missing = brief.reads.filter((f) => !existsSync(join(dir, f)));
  console.log([
    `Clean session for ${role} on task ${id}. Give it only this:`,
    `- role:      .agents/roles/${role}.md${role === 'lead' ? '' : ` (Claude Code: the "${role}" agent)`}`,
    `- worktree:  ${wt ? wt.path : `none yet: npm run team -- start ${role} ${id}`}`,
    `- read:      ${brief.reads.map((f) => join(dir, f)).join('\n             ')}`,
    `- write:     ${brief.writes.length ? brief.writes.map((f) => join(dir, f)).join(', ') : '(nothing in the pipeline)'}`,
    missing.length ? `\nNot written yet: ${missing.join(', ')}. That role's earlier step has to finish first.` : '',
  ].join('\n'));
}

function cmdList() {
  const p = paths();
  const ours = p.worktrees.filter((w) => dirname(w.path) === p.trees);
  if (!ours.length) return console.log('No role worktrees in use.');
  for (const w of ours) console.log(`${basename(w.path).padEnd(17)} ${w.branch ?? `detached at ${w.head?.slice(0, 7)}`}  ${w.path}`);
}

function cmdFinish(role) {
  const p = paths();
  validateRole(role);
  const wt = worktreeOf(p, role);
  if (!wt) fail(`Role "${role}" has no worktree.`);
  if (git(['status', '--porcelain'], wt.path)) fail(`${wt.path} has uncommitted changes. Commit them (or hand them off) first.`);
  git(['worktree', 'remove', wt.path], p.main);
  console.log(`Removed ${wt.path}${wt.branch ? `; branch ${wt.branch} kept` : ''}.`);
}

function cmdGate(id, opts) {
  const p = paths();
  const { file, task } = readTask(p, id);
  const dir = dirname(file);
  const verdict = (name) => (existsSync(join(dir, name)) ? parseVerdict(readFileSync(join(dir, name), 'utf8')) : null);
  const review = verdict('review.md');
  const qa = verdict('qa.md');
  const head = tryGit(['rev-parse', task.branch], p.main);
  if (!head) fail(`Branch ${task.branch} not found.`);
  let changed = null;
  if (review?.commit && tryGit(['cat-file', '-e', `${review.commit}^{commit}`], p.main) !== null) {
    changed = git(['diff', '--name-only', `${review.commit}..${task.branch}`], p.main).split('\n').filter(Boolean);
  }
  const problems = checkGate({ review, qa, head, changedSinceApproved: changed });
  if (problems.length) fail(`gate closed for ${id}:\n- ${problems.join('\n- ')}`);
  if (!opts['skip-build']) {
    const lead = worktreeOf(p, 'lead');
    if (!lead || lead.branch !== task.branch) fail(`Build check needs the lead worktree on ${task.branch} (npm run team -- start lead ${id}), or --skip-build when CI already built this commit.`);
    console.log(`Building ${task.branch} in ${lead.path} …`);
    try {
      execFileSync('npm', ['run', 'build'], { cwd: lead.path, stdio: 'inherit', shell: process.platform === 'win32' });
    } catch { fail('npm run build failed: the gate stays closed.'); }
  }
  const after = review.commit && !head.startsWith(review.commit) ? ` (the head ${head.slice(0, 7)} only adds the archive)` : '';
  console.log(`Gate open for ${id}: reviewer APPROVED and QA PASS on ${review.commit.slice(0, 7)}${after}${opts['skip-build'] ? '' : ', build passed'}.
Next: CI green on the PR, then the owner's explicit yes before the lead merges into dev.`);
}

function cmdArchive(id) {
  const p = paths();
  const { file, task } = readTask(p, id);
  const lead = worktreeOf(p, 'lead');
  if (!lead || lead.branch !== task.branch) fail(`Archive goes into the lead worktree on ${task.branch}; start it first.`);
  const target = join(lead.path, ARCHIVE_DIR, id);
  cpSync(dirname(file), target, { recursive: true });
  console.log(`Copied ${readdirSync(target).length} files to ${relative(lead.path, target)}; commit them on ${task.branch}.`);
}

function parseArgs(argv) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (key === 'skip-build') opts[key] = true;
      else opts[key] = argv[++i];
    } else pos.push(a);
  }
  return { pos, opts };
}

const { pos: [cmd, a, b], opts } = parseArgs(process.argv.slice(2));
if (opts.type && !BRANCH_TYPES.includes(opts.type)) fail(`--type must be one of ${BRANCH_TYPES.join(', ')}.`);
try {
  switch (cmd) {
    case 'where': cmdWhere(); break;
    case 'task': cmdTask(a, b, opts); break;
    case 'start': cmdStart(a, b); break;
    case 'brief': cmdBrief(a, b); break;
    case 'list': cmdList(); break;
    case 'finish': cmdFinish(a); break;
    case 'gate': cmdGate(a, opts); break;
    case 'archive': cmdArchive(a); break;
    default: console.log(HELP); if (cmd && cmd !== 'help') process.exit(1);
  }
} catch (e) {
  fail(e.stderr?.toString().trim() || e.message);
}
