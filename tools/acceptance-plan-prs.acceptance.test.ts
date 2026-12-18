/**
 * Acceptance tests for a plan's `PR:` lines (Task 1): `planPrs`, and `checkAcceptance` holding a plan's problems.
 * Boundary: tools/acceptance.mjs, tools/check-acceptance.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planPrs } from './acceptance.mjs';
import { ACCEPTANCE_FROM, checkAcceptance } from './check-acceptance.mjs';

type Task = { id: string; pr?: string };
type Prs = { prs: { pr: number; after: number[]; tasks: string[] }[]; problems: string[] };

/** A plan: a heading, then one `## Task <id>.` section for each task, with its `PR:` line when it has one. */
const plan = (tasks: Task[], before: string[] = []): string =>
  [
    '# A plan',
    '',
    'An introduction.',
    '',
    ...before,
    ...tasks.flatMap((t) => [`## Task ${t.id}. The ${t.id}th thing`, '', ...(t.pr !== undefined ? [`PR: ${t.pr}`] : []), 'Acceptance: by eye: look at it', '', 'Spec:', '- it works', '']),
  ].join('\n');

const plansOf = (ids: string[], prs: (string | undefined)[]): Task[] => ids.map((id, i) => ({ id, pr: prs[i] }));
const run = (tasks: Task[]): Prs => planPrs(plan(tasks)) as Prs;
const withId = (problems: string[], id: string) => problems.filter((p) => p.includes(id));

/* ---- no PR line, no task ---- */

test('planPrs: a plan with no PR line in any task is one PR of every task, in order', () => {
  const text = ['# P', '', '## Task 1. First', '', 'Acceptance: by eye: x', '', '## Task 2: Second', '', 'Spec:', '- a', '', '## Task 3', ''].join('\n');
  assert.deepEqual(planPrs(text), { prs: [{ pr: 1, after: [], tasks: ['1', '2', '3'] }], problems: [] });
});

test('planPrs: a plan with no task section has no PR and no problem', () => {
  assert.deepEqual(planPrs(''), { prs: [], problems: [] });
  assert.deepEqual(planPrs('# P\n\nNothing to build.\n\n## Overview\n\nPR: 1\n'), { prs: [], problems: [] });
});

test('planPrs: a PR line outside a task section is not a task\'s', () => {
  const text = plan(plansOf(['1', '2'], [undefined, undefined]), ['## Overview', '', 'PR: 4', '']);
  assert.deepEqual(planPrs(text), { prs: [{ pr: 1, after: [], tasks: ['1', '2'] }], problems: [] });
});

/* ---- the line's forms ---- */

test('planPrs: the line\'s forms give their `after`, and a PR\'s tasks stay in plan order', () => {
  const r = run([
    { id: '7', pr: '1' },
    { id: '8', pr: '1' },
    { id: '9', pr: '2' },
    { id: '10', pr: '3, after 1' },
    { id: '11', pr: '3, after 1' },
    { id: '12', pr: '4, after none' },
    { id: '13', pr: '5, after 3, 1, 3' },
  ]);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.prs, [
    { pr: 1, after: [], tasks: ['7', '8'] },
    { pr: 2, after: [1], tasks: ['9'] },
    { pr: 3, after: [1], tasks: ['10', '11'] },
    { pr: 4, after: [], tasks: ['12'] },
    { pr: 5, after: [1, 3], tasks: ['13'] },
  ]);
});

test('planPrs: `PR: 1, after none` is PR 1 with no `after`, and a bare PR n names the PR before it', () => {
  const one = run([{ id: '7', pr: '1, after none' }]);
  assert.deepEqual(one, { prs: [{ pr: 1, after: [], tasks: ['7'] }], problems: [] });
  const two = run([{ id: '7', pr: '1' }, { id: '8', pr: '2' }, { id: '9', pr: '3' }]);
  assert.deepEqual(two.problems, []);
  assert.deepEqual(two.prs.map((p) => p.after), [[], [1], [2]]);
});

test('planPrs: `after` is sorted as numbers, ascending, with duplicates dropped', () => {
  const ids = Array.from({ length: 11 }, (_, i) => String(i + 1));
  const lines = ids.map((_, i) => (i === 10 ? '11, after 10, 9, 10, 2' : String(i + 1)));
  const r = planPrs(plan(plansOf(ids, lines))) as Prs;
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.prs[10], { pr: 11, after: [2, 9, 10], tasks: ['11'] });
});

test('planPrs: spaces after `PR:` and around the line do not matter', () => {
  const r = run([{ id: '7', pr: '1' }, { id: '8', pr: ' 1 ' }]);
  assert.deepEqual(r, { prs: [{ pr: 1, after: [], tasks: ['7', '8'] }], problems: [] });
  const tight = planPrs(plan([{ id: '7' }]).replace('Acceptance:', 'PR:1\nAcceptance:')) as Prs;
  assert.deepEqual(tight, { prs: [{ pr: 1, after: [], tasks: ['7'] }], problems: [] });
});

test('planPrs: a line of any other form is a problem that holds the task id and the line\'s text', () => {
  const bad = ['0', '-1', '+1', '01', '1.5', 'banana', '', '1, after', '1, after 1,', '1 after none', '1, after none, 1', '1, afterwards 0', '1, after 0', '1, after x', '1, after -1', '1;'];
  for (const text of bad) {
    const r = run([{ id: '5', pr: text }]);
    const holds = r.problems.filter((p) => p.includes('5') && (text === '' || p.includes(text)));
    assert.ok(holds.length >= 1, `"PR: ${text}" gave ${JSON.stringify(r.problems)}`);
  }
});

test('planPrs: a bad line on a task of several names that task', () => {
  const r = run([{ id: '7', pr: '1' }, { id: '8', pr: 'banana' }, { id: '9', pr: '1' }]);
  assert.ok(withId(r.problems, '8').some((p) => p.includes('banana')), JSON.stringify(r.problems));
});

/* ---- the problems ---- */

test('planPrs: a plan where some task has a PR line and some have none: one problem for each task without one', () => {
  const r = run([{ id: '7', pr: '1' }, { id: '8' }, { id: '9' }]);
  assert.equal(r.problems.length, 2, JSON.stringify(r.problems));
  assert.equal(withId(r.problems, '8').length, 1, JSON.stringify(r.problems));
  assert.equal(withId(r.problems, '9').length, 1, JSON.stringify(r.problems));
  assert.deepEqual(withId(r.problems, '7'), []);
});

test('planPrs: a first task whose PR is not 1 is a problem that names it', () => {
  const r = run([{ id: '7', pr: '2' }, { id: '8', pr: '2' }]);
  assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
  assert.ok(r.problems[0]!.includes('7'));
});

test('planPrs: a task whose PR is neither the previous task\'s nor one more is a problem that names it', () => {
  const skip = run([{ id: '7', pr: '1' }, { id: '8', pr: '3' }]);
  assert.equal(skip.problems.length, 1, JSON.stringify(skip.problems));
  assert.ok(skip.problems[0]!.includes('8'));
  const back = run([{ id: '7', pr: '1' }, { id: '8', pr: '2' }, { id: '9', pr: '1' }]);
  assert.equal(back.problems.length, 1, JSON.stringify(back.problems));
  assert.ok(back.problems[0]!.includes('9'));
});

test('planPrs: the tasks of one PR must be contiguous', () => {
  const r = run([{ id: '7', pr: '1' }, { id: '8', pr: '2' }, { id: '9', pr: '2' }, { id: '10', pr: '1' }]);
  assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
  assert.ok(r.problems[0]!.includes('10'));
});

test('planPrs: a task whose line text differs from the first task of its PR is a problem that names it', () => {
  const r = run([{ id: '7', pr: '1' }, { id: '8', pr: '2, after none' }, { id: '9', pr: '2' }]);
  assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
  assert.ok(r.problems[0]!.includes('9'));
});

test('planPrs: an `after` that names a number not less than its own PR is a problem that names the task', () => {
  const same = run([{ id: '7', pr: '1' }, { id: '8', pr: '2, after 2' }]);
  assert.equal(same.problems.length, 1, JSON.stringify(same.problems));
  assert.ok(same.problems[0]!.includes('8'));
  const more = run([{ id: '7', pr: '1' }, { id: '8', pr: '2, after 1, 3' }]);
  assert.equal(more.problems.length, 1, JSON.stringify(more.problems));
  assert.ok(more.problems[0]!.includes('8'));
  const first = run([{ id: '7', pr: '1, after 1' }]);
  assert.equal(first.problems.length, 1, JSON.stringify(first.problems));
});

test('planPrs: it never throws on text, and with a problem still returns the PRs that parsed', () => {
  const odd = ['', '## Task', '## Task\nPR:', 'PR: 1', '## Task 1\nPR: \u0000\u0000', '## Task 1\nPR: ' + '9'.repeat(5000), '## Task 1\r\nPR: 1\r\n## Task 2\r\nPR: 2\r\n', '## Task ,;:.\nPR: 1, after ,'];
  for (const text of odd) assert.doesNotThrow(() => planPrs(text), JSON.stringify(text.slice(0, 40)));
  const r = planPrs(plan([{ id: '7', pr: '1' }, { id: '8', pr: '2, after oops' }])) as Prs;
  assert.ok(withId(r.problems, '8').some((p) => p.includes('oops')), JSON.stringify(r.problems));
  assert.deepEqual(r.prs.find((p) => p.pr === 1), { pr: 1, after: [], tasks: ['7'] });
});

/* ---- the line's whole form, and what counts as a line ---- */

test('planPrs: a task with no line in a plan that has others, or a malformed one, is in no entry of prs; the other checks still run on the rest', () => {
  const none = run([{ id: '7', pr: '1' }, { id: '8' }, { id: '9', pr: '2' }]);
  assert.deepEqual(none.prs, [{ pr: 1, after: [], tasks: ['7'] }, { pr: 2, after: [1], tasks: ['9'] }]);
  assert.equal(none.problems.length, 1, JSON.stringify(none.problems));
  assert.ok(none.problems[0]!.includes('8'));
  const bad = run([{ id: '7', pr: '1' }, { id: '8', pr: 'banana' }, { id: '9', pr: '2' }]);
  assert.deepEqual(bad.prs, [{ pr: 1, after: [], tasks: ['7'] }, { pr: 2, after: [1], tasks: ['9'] }]);
  assert.equal(bad.problems.length, 1, JSON.stringify(bad.problems));
  /* the checks that remain still run: PR 3 does not follow PR 1 */
  const skip = run([{ id: '7', pr: '1' }, { id: '8', pr: 'banana' }, { id: '9', pr: '3' }]);
  assert.ok(skip.problems.some((p) => p.includes('9')), JSON.stringify(skip.problems));
  assert.deepEqual(skip.prs.map((p) => p.pr), [1, 3]);
});

test('planPrs: a problem for a bad line holds the whole line', () => {
  const r = run([{ id: '5', pr: '1, after oops' }]);
  assert.ok(r.problems.some((p) => p.includes('5') && p.includes('PR: 1, after oops')), JSON.stringify(r.problems));
});

test('planPrs: `after` and `none` are lowercase, and spaces around a comma and before the list are free', () => {
  const free = planPrs(plan([{ id: '7', pr: '1,after none' }, { id: '8', pr: '2' }, { id: '9', pr: '3 , after 1 ,2' }])) as Prs;
  assert.deepEqual(free.problems, []);
  assert.deepEqual(free.prs, [{ pr: 1, after: [], tasks: ['7'] }, { pr: 2, after: [1], tasks: ['8'] }, { pr: 3, after: [1, 2], tasks: ['9'] }]);
  for (const text of ['1, After none', '1, after None', '1, AFTER none', '1, after NONE']) {
    const r = run([{ id: '5', pr: text }]);
    assert.ok(r.problems.some((p) => p.includes('5') && p.includes(text)), `"PR: ${text}" gave ${JSON.stringify(r.problems)}`);
  }
});

test('planPrs: a PR line counts only at the start of a line; an indented one or one in a bullet is not a line', () => {
  for (const lead of ['  ', '\t', '- ', '* ', '> ', '1. ']) {
    const text = plan([{ id: '7' }, { id: '8' }]).replace('Acceptance:', `${lead}PR: 4\nAcceptance:`);
    assert.deepEqual(planPrs(text), { prs: [{ pr: 1, after: [], tasks: ['7', '8'] }], problems: [] }, JSON.stringify(lead));
  }
  const second = plan([{ id: '7', pr: '1' }, { id: '8', pr: '1' }]).replace('## Task 8.', '  PR: 9\n## Task 8.');
  assert.deepEqual(planPrs(second), { prs: [{ pr: 1, after: [], tasks: ['7', '8'] }], problems: [] });
});

test('planPrs: a task with two PR lines is a problem holding its id', () => {
  for (const second of ['1', '2']) {
    const text = plan([{ id: '7', pr: '1' }, { id: '8', pr: '2' }]).replace('PR: 2\n', `PR: 2\nPR: ${second}\n`);
    const r = planPrs(text) as Prs;
    assert.ok(r.problems.some((p) => p.includes('8')), `second line ${second}: ${JSON.stringify(r.problems)}`);
  }
});

test('planPrs: a `## Task` heading with no id is a problem, and that section is not a task for prs', () => {
  const text = ['# P', '', '## Task', '', 'PR: 1', '', '## Task 7. Real', '', 'PR: 1', ''].join('\n');
  const r = planPrs(text) as Prs;
  assert.deepEqual(r.prs, [{ pr: 1, after: [], tasks: ['7'] }]);
  assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
  const alone = planPrs(plan([{ id: '7' }, { id: '8' }]).replace('## Task 8.', '## Task\n\nstray\n\n## Task 8.')) as Prs;
  assert.deepEqual(alone.prs, [{ pr: 1, after: [], tasks: ['7', '8'] }]);
  assert.equal(alone.problems.length, 1, JSON.stringify(alone.problems));
});

/* ---- checkAcceptance ---- */

/** A scratch root with `docs/plans/<name>` written; its problems from checkAcceptance. */
function problemsOf(name: string, text: string): string[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-plan-prs-'));
  try {
    fs.mkdirSync(path.join(dir, 'docs/plans'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs/plans', name), text);
    return checkAcceptance(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('checkAcceptance: a plan dated from ACCEPTANCE_FROM carries each problem planPrs gives, prefixed with its path', () => {
  const name = '2026-12-18-prs-plan.md';
  const text = plan([{ id: '7', pr: '1' }, { id: '8' }, { id: '9', pr: '3' }]);
  const want = (planPrs(text) as Prs).problems;
  assert.ok(want.length >= 1, JSON.stringify(want));
  const got = problemsOf(name, text);
  for (const p of want) assert.ok(got.includes(`docs/plans/${name}: ${p}`), `${p} is not among ${JSON.stringify(got)}`);
  assert.ok(got.some((p) => p.startsWith(`docs/plans/${name}: `) && p.includes('8')), JSON.stringify(got));
});

test('checkAcceptance: the day of ACCEPTANCE_FROM is held to the PR lines too', () => {
  const name = `${ACCEPTANCE_FROM}-edge-plan.md`;
  const got = problemsOf(name, plan([{ id: '7', pr: '2' }]));
  assert.ok(got.some((p) => p.startsWith(`docs/plans/${name}: `) && p.includes('7')), JSON.stringify(got));
});

test('[holds] checkAcceptance: a plan with no PR line adds none', () => {
  const name = '2026-12-18-quiet-plan.md';
  const got = problemsOf(name, plan(plansOf(['7', '8', '9'], [undefined, undefined, undefined])));
  assert.deepEqual(got.filter((p) => p.startsWith(`docs/plans/${name}: `)), []);
  assert.deepEqual(got, []);
});

test('[holds] checkAcceptance: a plan dated before ACCEPTANCE_FROM is a record and is left alone', () => {
  assert.ok('2026-12-10' < ACCEPTANCE_FROM);
  const got = problemsOf('2026-12-10-old-plan.md', plan([{ id: '7', pr: '3' }, { id: '8' }]));
  assert.deepEqual(got, []);
});
