/**
 * Tests for tools/check-acceptance.mjs: the freeze, the plan's Acceptance:/Boundary:/Spec:
 * lines, the boundary import rule and the mock rule. Every case builds a scratch tree in
 * os.tmpdir() (a pack, maybe a plan, maybe a laid test) and runs checkAcceptance on it, so
 * each refusal is driven by exactly one defect and must name it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAcceptance, ACCEPTANCE_FROM } from './check-acceptance.mjs';
import { planPrs, taskId } from './acceptance.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'acceptance-check-'));
let n = 0;
const TEST = 'src/level.acceptance.test.ts';
const GOOD = "import { level } from './level.ts';\nexport const t = level;\n";
const dayBefore = (d) => new Date(Date.parse(d) - 86400000).toISOString().slice(0, 10);

function put(root, rel, text) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}

/**
 * A scratch repository with one pack. o: testText (the pack's source), laid (write the test at its
 * target, default false; a string lays that text), extra (more manifest entries and their texts),
 * boundary, planDate (the plan's date, default long ago), plan (its text), amendments { name: text },
 * readme (text of amendments/README.md).
 */
function mk(o = {}) {
  const root = path.join(scratch, String(n++));
  const planDate = o.planDate || '2020-01-01';
  const planRel = `docs/plans/${planDate}-demo-plan.md`;
  const pack = `docs/plans/${planDate}-demo-acceptance`;
  put(root, 'web/test-setup.ts', 'export const setup = 1;\n');
  put(root, 'engine/ui/test-world.tsx', 'export const testInstance = 1;\n');
  put(root, 'src/level.ts', 'export const level = 1;\n');
  put(root, 'node_modules/vitest/package.json', '{}');
  put(root, 'node_modules/@scope/pkg/package.json', '{}');
  put(root, 'src/dir/index.ts', 'export const d = 1;\n');
  put(root, 'src/helper.ts', 'export const helper = 1;\n');
  put(root, planRel, o.plan || '# Plan\n\n## Task 1: the thing\n\nBody.\n');
  const text = o.testText ?? GOOD;
  put(root, `${pack}/files/${TEST}`, text);
  put(root, `${pack}/files/src/level.ts`, 'export const level = 1;\n');
  const files = [
    { source: `files/${TEST}`, target: TEST, task: '1', kind: 'test' },
    { source: 'files/src/level.ts', target: 'src/level.ts', task: '1', kind: 'stub' },
  ];
  for (const [target, t] of Object.entries(o.extra || {})) {
    put(root, `${pack}/files/${target}`, t);
    files.push({ source: `files/${target}`, target, task: '1', kind: 'test' });
  }
  put(root, `${pack}/manifest.json`, JSON.stringify({ plan: planRel, boundary: { 1: o.boundary || ['src/level.ts'] }, files }, null, 2));
  if (o.laid) put(root, TEST, typeof o.laid === 'string' ? o.laid : text);
  for (const [name, t] of Object.entries(o.amendments || {})) put(root, `${pack}/amendments/${name}`, t);
  if (o.readme !== undefined) put(root, `${pack}/amendments/README.md`, o.readme);
  return root;
}
const run = (root) => checkAcceptance(root);
const redNaming = (root, ...words) => {
  const p = run(root);
  return p.length > 0 && words.every((w) => p.some((x) => x.includes(w)));
};
const green = (root) => run(root).length === 0;

try {
/* The freeze. */
{
  check('a pack whose test is not laid yet is green', green(mk()));
  check('a laid test equal to its source is green', green(mk({ laid: true })));
  check('poison: a laid test with one character changed is red, by name', redNaming(mk({ laid: GOOD.replace('level', 'levex') + '' }), TEST));
  const amended = GOOD + '// amended\n';
  check(
    'the same change as an amendment with its README line is green',
    green(mk({ laid: amended, amendments: { '01-level.acceptance.test.ts': amended }, readme: '# Amendments\n\n01 src/level.acceptance.test.ts (Task 1): the spec changed\n' })),
    run(mk({ laid: amended, amendments: { '01-level.acceptance.test.ts': amended }, readme: '# Amendments\n\n01 src/level.acceptance.test.ts (Task 1): the spec changed\n' })).join('|'),
  );
  check(
    'an amendment with no README line is red, by name',
    redNaming(mk({ laid: amended, amendments: { '01-level.acceptance.test.ts': amended }, readme: '# Amendments\n' }), '01-level.acceptance.test.ts'),
  );
  check('an amendment with no README at all is red', redNaming(mk({ amendments: { '01-level.acceptance.test.ts': amended } }), '01-level.acceptance.test.ts'));
  check(
    'a README line naming no file is red',
    redNaming(mk({ readme: '01 src/level.acceptance.test.ts (Task 1): gone\n' }), '01-level.acceptance.test.ts'),
  );
  const v1 = GOOD + '// one\n';
  const v2 = GOOD + '// two\n';
  const two = { '01-level.acceptance.test.ts': v1, '02-level.acceptance.test.ts': v2 };
  const readme2 = '01 src/level.acceptance.test.ts (Task 1): one\n02 src/level.acceptance.test.ts (Task 1): two\n';
  check('two amendments: the newer is held, and green', green(mk({ laid: v2, amendments: two, readme: readme2 })));
  check('two amendments: the older alone is red', redNaming(mk({ laid: v1, amendments: two, readme: readme2 }), TEST));
  check('newest is by number, not by name order: 10 beats 9', green(mk({ laid: v2, amendments: { '9-level.acceptance.test.ts': v1, '10-level.acceptance.test.ts': v2 }, readme: '9 src/level.acceptance.test.ts (Task 1): a\n10 src/level.acceptance.test.ts (Task 1): b\n' })));
}

/* A removal is an empty newest amendment, and the target must be gone. */
{
  const rd = '01 src/level.acceptance.test.ts (Task 1): the test is dropped\n';
  const empty = { '01-level.acceptance.test.ts': '' };
  check('an empty newest amendment with the target still present is red, by name', redNaming(mk({ laid: true, amendments: empty, readme: rd }), TEST, 'empty'));
  check('an empty newest amendment with the target absent is green', green(mk({ amendments: empty, readme: rd })));
  check('an empty amendment with no README line is still red', redNaming(mk({ amendments: empty, readme: '# Amendments\n' }), '01-level.acceptance.test.ts'));
}

/* The Acceptance: line. */
{
  const plan = (body) => `# Plan\n\n## Task 1: the thing\n\n${body}\n\n## Task 2: other\n\nAcceptance: by eye: the banner on the home page\n`;
  /* Task 2 has no pack entry, so it is judged by its line alone; Task 1 is complete. */
  const eye = (line) => `# Plan\n\n## Task 1: the thing\n\nAcceptance: \`${TEST}\`\nBoundary: \`src/level.ts\`\nSpec: x.\n\n## Task 2: other\n\n${line}\n`;
  const noLine = plan('No line here.');
  check('poison: a plan dated on ACCEPTANCE_FROM with a task lacking Acceptance: is red', redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: noLine }), 'Task 1'));
  check('the same plan dated the day before is green', green(mk({ planDate: dayBefore(ACCEPTANCE_FROM), plan: noLine })));
  check('Acceptance: by eye: with text is green', green(mk({ planDate: ACCEPTANCE_FROM, plan: eye('Acceptance: by eye: the drawing looks right') })));
  check('Acceptance: by eye: with nothing after it is red', redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: eye('Acceptance: by eye:   ') }), 'Task 2', 'by eye'));
  check('an Acceptance: line naming a file no pack entry lays is red, by name', redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: plan('Acceptance: `src/nope.acceptance.test.ts`') }), 'src/nope.acceptance.test.ts'));
  const full = (extra) => plan(`Acceptance: \`${TEST}\`\nBoundary: \`src/level.ts\`\n${extra}`);
  check('a task with its tests, Boundary: and Spec: is green', green(mk({ planDate: ACCEPTANCE_FROM, plan: full('Spec: level() returns 1.') })), run(mk({ planDate: ACCEPTANCE_FROM, plan: full('Spec: level() returns 1.') })).join('|'));
  check('poison: a task with tests and no Spec: is red', redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: full('') }), 'Spec:'));
  check(
    'poison: a Boundary: line naming a module its manifest does not is red',
    redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: plan(`Acceptance: \`${TEST}\`\nBoundary: \`src/level.ts\`, \`src/helper.ts\`\nSpec: x.`) }), 'Boundary:', 'src/helper.ts'),
  );
  {
    const wrapped = `Acceptance: \`${TEST}\`,\n  \`e2e/flow.acceptance.spec.ts\`\nBoundary: \`src/level.ts\`,\n  \`src/helper.ts\`\nSpec: first line\n  and its wrap.\n\n- a bullet`;
    const w = mk({ planDate: ACCEPTANCE_FROM, plan: plan(wrapped), boundary: ['src/level.ts', 'src/helper.ts'], extra: { 'e2e/flow.acceptance.spec.ts': 'export {};\n' } });
    check('poison: wrapped Acceptance: and Boundary: lists that match are green', green(w), run(w).join('|'));
    const w2 = mk({ planDate: ACCEPTANCE_FROM, plan: plan(wrapped.replace('`src/helper.ts`', '`src/other.ts`')), boundary: ['src/level.ts', 'src/helper.ts'], extra: { 'e2e/flow.acceptance.spec.ts': 'export {};\n' } });
    check('a wrapped Boundary: list that differs is still red', redNaming(w2, 'Boundary:', 'src/other.ts'));
  }
  {
    const p = run(mk({ planDate: ACCEPTANCE_FROM, plan: plan(`Acceptance: \`src/nope.acceptance.test.ts\``) }));
    check('an Acceptance: refusal cites the Acceptance: line itself', p.some((x) => x.includes('-plan.md:5:') && x.includes('nope')), p.join('|'));
  }
  {
    const grouped = '# Plan\n\n## Tasks 6 to 10: many\n\nAcceptance: by eye: x\n';
    check('a ## Tasks grouped heading is red by line, in a plan on ACCEPTANCE_FROM', redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: grouped }), '-plan.md:3:', 'one task a section'));
    check('a ## Tasks heading in an older plan is green', green(mk({ planDate: dayBefore(ACCEPTANCE_FROM), plan: grouped })));
    const dot = `# Plan\n\n## Task 1. Foo\n\nAcceptance: \`${TEST}\`\nBoundary: \`src/level.ts\`\nSpec: x.\n`;
    const w = mk({ planDate: ACCEPTANCE_FROM, plan: dot });
    check('a "## Task 1. Foo" heading has task id 1, not "1."', green(w), run(w).join('|'));
  }
  check('a task with tests and no Boundary: line is red', redNaming(mk({ planDate: ACCEPTANCE_FROM, plan: plan(`Acceptance: \`${TEST}\`\nSpec: x.`) }), 'Boundary:'));
}

/* The boundary. */
{
  const bad = (text, ...words) => redNaming(mk({ testText: text }), TEST, ...words);
  check('poison: importing an internal helper of its task is red, naming the line', bad("import { x } from './level.ts';\nimport { helper } from './helper.ts';\n", ':2:', 'helper'));
  check('the same import as a dynamic import() is red', bad("const m = await import('./helper.ts');\n", ':1:', 'helper'));
  check('the same import split over two lines is red', bad("import {\n  helper,\n} from\n  './helper.ts';\n", 'helper'));
  check('a require of the helper is red', bad("const h = require('./helper.ts');\n", 'helper'));
  check('a re-export of the helper is red', bad("export { helper } from './helper.ts';\n", 'helper'));
  check('a repository path import outside the boundary is red', bad("import { helper } from 'src/helper.ts';\n", 'helper'));
  check('importing its boundary module is green', green(mk({ testText: "import { level } from './level.ts';\n" })));
  check('importing its boundary module without an extension, or by .js, is green', green(mk({ testText: "import { a } from './level';\nimport { b } from './level.js';\n" })));
  check('importing its boundary module by repository path is green', green(mk({ testText: "import { level } from 'src/level.ts';\n" })));
  check("poison: a path alias import '@/level' is red", bad("import x from '@/level';\n", '@/level'));
  check("poison: a path alias import '~/level' is red", bad("import x from '~/level';\n", '~/level'));
  check('a boundary directory matches an import written dir/index.ts', green(mk({ boundary: ['src/dir'], testText: "import { d } from './dir/index.ts';\n" })));
  check('a boundary index file matches an import of its directory', green(mk({ boundary: ['src/dir/index.ts'], testText: "import { d } from './dir';\n" })));
  check('a sibling directory is not matched by a boundary directory', redNaming(mk({ boundary: ['src/dir'], testText: "import { d } from './dir2/index.ts';\n" }), 'dir2'));
  check('importing a package is green', green(mk({ testText: "import fs from 'node:fs';\nimport { it } from 'vitest';\nimport ts from '@scope/pkg';\n" })));
  check('importing web/test-setup.ts is green', green(mk({ testText: "import { setup } from '../web/test-setup.ts';\n" })));
  check("importing the engine's test world is green", green(mk({ testText: "import { testInstance } from '../engine/ui/test-world.tsx';\n" })));
  check('a SQL acceptance test is not read for imports', green(mk({ extra: { 'supabase/tests/0001-x.acceptance.sql': "select 'import ./helper.ts';\n" } })));
  check('a stub is not read for imports', green(mk()));
}

/* The mocks. */
{
  const red = (text) => redNaming(mk({ testText: text }), TEST, ':');
  check("poison: vi.mock('../level.ts') is red", red("import { vi } from 'vitest';\nvi.mock('../level.ts');\n"));
  check('vi.mock split over lines is red', red("vi.mock(\n  './level.ts',\n  () => ({}),\n);\n"));
  check('vi.doMock of a repository path is red', red("vi.doMock('./level.ts', () => ({}));\n"));
  check('mock.module of a repository path is red', red("import { mock } from 'node:test';\nmock.module('./level.ts', {});\n"));
  check('t.mock.module of a repository path is red', red("t.mock.module('./level.ts', {});\n"));
  check('vi.mock of a repository path by name is red', red("vi.mock('web/test-setup.ts');\n"));
  check('a mock whose module is not a plain string is red', red("vi.mock(someVariable);\n"));
  check("a mock of an alias path '@/level' is red", red("vi.mock('@/level');\n"));
  check('poison: an aliased vi (import { vi as v }) is read: v.mock is red', red("import { vi as v } from 'vitest';\nv.mock('../level.ts');\n"));
  check('an aliased vi doMock is red', red("import { vi as v } from 'vitest';\nv.doMock('../level.ts');\n"));
  check('an aliased mock (import { mock as m }) is read: m.module is red', red("import { mock as m } from 'node:test';\nm.module('./level.ts', {});\n"));
  check('a namespace import of vitest is read: vt.vi.mock is red', red("import * as vt from 'vitest';\nvt.vi.mock('./level.ts');\n"));
  check('an aliased vi mocking a package is green', green(mk({ testText: "import { vi as v } from 'vitest';\nv.mock('vitest');\n" })));
  check("vi.mock('node:fs') names a package, so it is green", green(mk({ testText: "vi.mock('node:fs');\nvi.mock('vitest');\n" })));
  check('vi.useFakeTimers() is green', green(mk({ testText: 'vi.useFakeTimers();\nmock.timers.enable();\n' })));
  check('an e2e acceptance test is read for mocks', redNaming(mk({ extra: { 'e2e/flow.acceptance.spec.ts': "vi.mock('../src/level.ts');\n" } }), 'e2e/flow.acceptance.spec.ts'));
  check('an e2e acceptance test is not read for imports', green(mk({ extra: { 'e2e/flow.acceptance.spec.ts': "import { helper } from '../src/helper.ts';\n" } })));
}

/* A plan's PR: lines: planPrs, and checkAcceptance reporting what it finds. */
{
  const tasksFrom = (first) => (...lines) => '# Plan\n\n' + lines.map((l, i) => `## Task ${i + first}. A thing\n\n${l === undefined ? '' : l + '\n'}Acceptance: by eye: look\n\n`).join('');
  const tasks = tasksFrom(1);
  /* The scratch pack lays a test for Task 1, so a plan judged as a whole by checkAcceptance numbers its tasks from 5. */
  const tasks5 = tasksFrom(5);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const forms = planPrs(tasks('PR: 1', 'PR: 1', 'PR: 2', 'PR: 3, after 1', 'PR: 4,after none', 'PR: 5 , after 3 ,1, 3'));
  check(
    'planPrs: the forms give their after, and a PR keeps its tasks in order',
    same(forms, { prs: [{ pr: 1, after: [], tasks: ['1', '2'] }, { pr: 2, after: [1], tasks: ['3'] }, { pr: 3, after: [1], tasks: ['4'] }, { pr: 4, after: [], tasks: ['5'] }, { pr: 5, after: [1, 3], tasks: ['6'] }], problems: [] }),
    JSON.stringify(forms),
  );
  check('planPrs: no PR line is one PR of every task', same(planPrs(tasks(undefined, undefined)), { prs: [{ pr: 1, after: [], tasks: ['1', '2'] }], problems: [] }));
  check('planPrs: no task section is nothing', same(planPrs('# P\n\nPR: 1\n'), { prs: [], problems: [] }));
  const bad = planPrs(tasks('PR: 1', 'PR: 2, after oops', 'PR: 2'));
  check('planPrs: a malformed line is a problem with the task id and the whole line, and the rest still parse', bad.problems.length === 1 && bad.problems[0].includes('task 2') && bad.problems[0].includes('PR: 2, after oops') && same(bad.prs.map((p) => p.tasks), [['1'], ['3']]), JSON.stringify(bad));
  for (const text of ['0', '01', '+1', '-1', '1, After none', '1, after none, 2', '1, after', '1 after none', '1, after 0', '1, after 1,', '']) {
    check(`planPrs: "PR: ${text}" is a problem`, planPrs(tasks(`PR: ${text}`)).problems.length === 1);
  }
  const some = planPrs(tasks('PR: 1', undefined, undefined));
  check('planPrs: a task without a line where others have one is a problem each', some.problems.length === 2 && some.problems[0].includes('task 2') && some.problems[1].includes('task 3'), JSON.stringify(some));
  check('planPrs: a first task not in PR 1 is a problem', planPrs(tasks('PR: 2', 'PR: 2')).problems.length === 1);
  for (const [what, first] of [['has no line', undefined], ['has two lines', 'PR: 1\nPR: 1'], ['has a malformed line', 'PR: one']]) {
    const after = planPrs(tasks(first, 'PR: 2'));
    check(`planPrs: when the plan's first task ${what}, the next task is not judged as the plan's first`, after.problems.length === 1 && after.problems[0].includes('task 1'), JSON.stringify(after.problems));
  }
  check('planPrs: CRLF lines read as LF lines', same(planPrs('## Task 1. a\r\nPR: 1\r\n\r\n## Task 2. b\r\nPR: 2\r\n'), { prs: [{ pr: 1, after: [], tasks: ['1'] }, { pr: 2, after: [1], tasks: ['2'] }], problems: [] }));
  check('planPrs: a PR: line under a heading that is not a task belongs to no task', same(planPrs('## Task 1. a\nPR: 1\n\n## Review focus\nPR: 9\n'), { prs: [{ pr: 1, after: [], tasks: ['1'] }], problems: [] }));
  check('planPrs: a PR that skips one is a problem', planPrs(tasks('PR: 1', 'PR: 3')).problems.length === 1);
  check('planPrs: tasks of one PR not together are a problem', planPrs(tasks('PR: 1', 'PR: 2', 'PR: 1')).problems.length === 1);
  check('planPrs: a line differing in its PR is a problem', planPrs(tasks('PR: 1', 'PR: 2, after none', 'PR: 2')).problems.length === 1);
  check('planPrs: an after not below its PR is a problem', planPrs(tasks('PR: 1', 'PR: 2, after 2')).problems.length === 1 && planPrs(tasks('PR: 1, after 1')).problems.length === 1);
  check('planPrs: two lines in a task are a problem', planPrs(tasks('PR: 1\nPR: 1')).problems.length === 1);
  check('planPrs: an indented or bulleted line is no line', same(planPrs(tasks('  PR: 3', '- PR: 3')), { prs: [{ pr: 1, after: [], tasks: ['1', '2'] }], problems: [] }));
  const noId = planPrs('## Task\n\nPR: 1\n\n## Task 7. Real\n\nPR: 1\n');
  check('planPrs: a heading with no id is a problem and no task', noId.problems.length === 1 && same(noId.prs, [{ pr: 1, after: [], tasks: ['7'] }]), JSON.stringify(noId));
  let threw = false;
  try {
    for (const t of ['', '## Task\nPR:', '## Task 1\nPR: ' + '9'.repeat(5000), '## Task 1\r\nPR: 1\r\n']) planPrs(t);
  } catch {
    threw = true;
  }
  check('planPrs never throws', !threw);
  check('taskId reads a heading the way checkPlan does', taskId('## Task 3. A title') === '3' && taskId('## Task 4: x') === '4' && taskId('## Task') === undefined);

  const planOf = (body) => ({ planDate: ACCEPTANCE_FROM, plan: body });
  const prefixed = (root) => run(root).filter((p) => p.startsWith(`docs/plans/${ACCEPTANCE_FROM}-demo-plan.md: `));
  const lacking = '# Plan\n\n## Task 5. One\n\nPR: 1\nAcceptance: by eye: x\n\n## Task 6. Two\n\nAcceptance: by eye: x\n';
  check('poison: a plan whose second task lacks its PR: line is red, naming the plan and the task', prefixed(mk(planOf(lacking))).some((p) => p.includes('task 6')), run(mk(planOf(lacking))).join('|'));
  check('checkAcceptance: every planPrs problem is carried, prefixed', prefixed(mk(planOf(tasks5('PR: 2', 'PR: 2, after oops')))).length === planPrs(tasks5('PR: 2', 'PR: 2, after oops')).problems.length);
  check('checkAcceptance: a plan with no PR line adds none', green(mk(planOf(tasks5(undefined, undefined)))));
  check('checkAcceptance: a plan with good PR lines is green', green(mk(planOf(tasks5('PR: 1', 'PR: 2')))));
  check('checkAcceptance: a plan before ACCEPTANCE_FROM is not held to PR lines', green(mk({ planDate: dayBefore(ACCEPTANCE_FROM), plan: lacking })));
}

/* A bad manifest. */
{
  const root = mk();
  const mp = path.join(root, 'docs/plans/2020-01-01-demo-acceptance/manifest.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  m.files[0].kind = 'bogus';
  fs.writeFileSync(mp, JSON.stringify(m));
  const p = run(root);
  check('readPack errors are repo-relative', p.length === 1 && p[0].startsWith('docs/plans/2020-01-01-demo-acceptance/manifest.json:') && !p[0].includes(root), p.join('|'));
}

/* The real repository. */
{
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  check('checkAcceptance is green on this repository', green(here));
}
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
