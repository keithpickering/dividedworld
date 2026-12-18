/**
 * Acceptance tests for laying, and proving red, one PR's tasks (Task 2): `layPack` with `opts.tasks`, `packsFor`'s `laid`,
 * the `lay` command's `--pr` and `--task`, `parseArgs`, `checkRed` and `layAmended` of tools/check-acceptance-red.mjs.
 * Everything runs on scratch directories and scratch git repositories. Boundary: tools/acceptance.mjs,
 * tools/check-acceptance-red.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { layPack, packsFor } from './acceptance.mjs';
import { checkRed, layAmended, parseArgs } from './check-acceptance-red.mjs';

const ACCEPTANCE = fileURLToPath(new URL('./acceptance.mjs', import.meta.url));

const gitRaw = (cwd: string, ...args: string[]) => {
  const r = spawnSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
const git = (cwd: string, ...args: string[]) => gitRaw(cwd, ...args).trim();
const put = (root: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const read = (root: string, file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const has = (root: string, file: string) => fs.existsSync(path.join(root, file));
const scratch = <T>(fn: (dir: string) => T): T => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-lay-pr-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const scratchAsync = async <T>(fn: (dir: string) => Promise<T>): Promise<T> => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-lay-pr-'));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

/* ---- a scratch pack ---- */

type PackEntry = { target: string; task: string; kind: 'test' | 'stub' | 'stub-patch'; text: string };
type Amendment = { nn: string; target: string; task: string; text: string };
const PACK = 'docs/plans/2026-12-18-x-acceptance';
const PLAN = 'docs/plans/2026-12-18-x-plan.md';

/** Writes the pack (and its plan) under `root`; the entries in manifest order. Returns the pack's path from `root`. */
function writePack(root: string, entries: PackEntry[], plan = '# A plan\n', amendments: Amendment[] = []): string {
  put(root, PLAN, plan);
  const files = entries.map((e) => ({ source: `files/${e.target}${e.kind === 'stub-patch' ? '.stub.patch' : ''}`, target: e.target, task: e.task, kind: e.kind }));
  entries.forEach((e, i) => put(root, `${PACK}/${files[i]!.source}`, e.text));
  put(root, `${PACK}/manifest.json`, JSON.stringify({ plan: PLAN, boundary: {}, files }, null, 2));
  put(root, `${PACK}/amendments/README.md`, ['# Amendments', '', ...amendments.map((a) => `${a.nn} ${a.target} (Task ${a.task}): reason`)].join('\n') + '\n');
  for (const a of amendments) put(root, `${PACK}/amendments/${a.nn}-${path.posix.basename(a.target)}`, a.text);
  return PACK;
}

/** A plan with the given tasks, each with its PR line where it has one. */
const planOf = (tasks: { id: string; pr?: string }[]) =>
  ['# A plan', '', ...tasks.flatMap((t) => [`## Task ${t.id}. The ${t.id}th thing`, '', ...(t.pr !== undefined ? [`PR: ${t.pr}`] : []), 'Acceptance: by eye: look at it', '', 'Spec:', '- it works', ''])].join('\n');

const failing = (name: string) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest(${JSON.stringify(name)}, () => { assert.equal(1, 2); });\n`;

/* ---- layPack with opts.tasks ---- */

const ONE = 'a/one.acceptance.test.ts';
const STUB1 = 'a/stub1.mjs';
const TWO = 'a/two.acceptance.test.ts';
const P = 'a/p.mjs';
const THREE = 'a/three.acceptance.test.ts';
const Q = 'a/q.mjs';
const numbered = (edits: Record<number, string> = {}) => Array.from({ length: 30 }, (_, i) => edits[i + 1] ?? `line ${i + 1}`).join('\n') + '\n';

type Lay = { src: string; dest: string; pack: string; lay: (opts?: Record<string, unknown>) => string[]; commit: (file: string, edits: Record<number, string>) => void };

/**
 * A pack of six entries in this order: a test and a stub of task 1, a test and a stub patch (of a/p.mjs) of task 2, a test and a
 * stub patch (of a/q.mjs) of task 3. `src` holds the pack and its plan; `dest` is a git repository holding a/p.mjs and a/q.mjs,
 * the tree the pack is laid into.
 */
function withLay(fn: (c: Lay) => void) {
  scratch((dir) => {
    const src = path.join(dir, 'src');
    const dest = path.join(dir, 'dest');
    fs.mkdirSync(src);
    fs.mkdirSync(dest);
    git(dest, 'init', '-q');
    put(dest, P, numbered());
    put(dest, Q, numbered());
    git(dest, 'add', '-A');
    git(dest, 'commit', '-q', '-m', 'base');
    const patchOf = (file: string) => {
      put(dest, file, numbered({ 15: 'line 15 patched' }));
      const text = gitRaw(dest, 'diff', '--', file);
      git(dest, 'checkout', '--', file);
      return text;
    };
    const entries: PackEntry[] = [
      { target: ONE, task: '1', kind: 'test', text: failing('one') },
      { target: STUB1, task: '1', kind: 'stub', text: 'export const one = 1;\n' },
      { target: TWO, task: '2', kind: 'test', text: failing('two') },
      { target: P, task: '2', kind: 'stub-patch', text: patchOf(P) },
      { target: THREE, task: '3', kind: 'test', text: failing('three') },
      { target: Q, task: '3', kind: 'stub-patch', text: patchOf(Q) },
    ];
    const pack = path.join(src, writePack(src, entries));
    fn({
      src,
      dest,
      pack,
      lay: (opts) => layPack(pack, dest, src, opts) as string[],
      commit: (file, edits) => {
        put(dest, file, numbered(edits));
        git(dest, 'add', '-A');
        git(dest, 'commit', '-q', '-m', `change ${file}`);
      },
    });
  });
}

test('layPack: opts.tasks lays only the entries of those tasks, and returns their targets in manifest order', () => {
  withLay(({ dest, lay }) => {
    assert.deepEqual(lay({ tasks: ['3', '1'] }), [ONE, STUB1, THREE, Q]);
    assert.ok(has(dest, ONE) && has(dest, STUB1) && has(dest, THREE));
    assert.ok(!has(dest, TWO), 'a test of a task that was not asked for was laid');
    assert.equal(read(dest, P), numbered(), 'the patch of a task that was not asked for was applied');
    assert.equal(read(dest, Q), numbered({ 15: 'line 15 patched' }));
  });
});

test('layPack: one task lays its test, its stub and its patch, and nothing else', () => {
  withLay(({ dest, lay }) => {
    assert.deepEqual(lay({ tasks: ['2'] }), [TWO, P]);
    assert.ok(!has(dest, ONE) && !has(dest, STUB1) && !has(dest, THREE));
    assert.equal(read(dest, P), numbered({ 15: 'line 15 patched' }));
    assert.equal(read(dest, Q), numbered());
  });
});

test('[holds] layPack: without opts.tasks the whole pack is laid, and every target is returned in manifest order', () => {
  withLay(({ dest, lay }) => {
    assert.deepEqual(lay(), [ONE, STUB1, TWO, P, THREE, Q]);
    assert.ok(has(dest, ONE) && has(dest, STUB1) && has(dest, TWO) && has(dest, THREE));
    assert.equal(read(dest, P), numbered({ 15: 'line 15 patched' }));
    assert.equal(read(dest, Q), numbered({ 15: 'line 15 patched' }));
  });
});

test('layPack: an existing target of a task that was not asked for is no refusal, and is left as it was', () => {
  withLay(({ dest, lay }) => {
    put(dest, TWO, 'already here\n');
    assert.deepEqual(lay({ tasks: ['1'] }), [ONE, STUB1]);
    assert.equal(read(dest, TWO), 'already here\n');
  });
});

test('[holds] layPack: an existing target of a task that was asked for is a refusal that names it, and nothing is written', () => {
  withLay(({ dest, lay }) => {
    put(dest, ONE, 'already here\n');
    assert.throws(() => lay({ tasks: ['1', '3'] }), (e: Error) => e.message.includes(ONE));
    assert.equal(read(dest, ONE), 'already here\n');
    assert.ok(!has(dest, STUB1) && !has(dest, THREE));
    assert.equal(read(dest, Q), numbered());
  });
});

test('layPack: a patch of a task that was not asked for is not checked, even where it would conflict', () => {
  withLay(({ dest, lay, commit }) => {
    commit(Q, { 15: 'line 15 theirs' });
    assert.deepEqual(lay({ tasks: ['1', '2'] }), [ONE, STUB1, TWO, P]);
    assert.equal(read(dest, Q), numbered({ 15: 'line 15 theirs' }));
    assert.equal(read(dest, P), numbered({ 15: 'line 15 patched' }));
  });
});

test('layPack: opts.tasks naming a task with no entry is an Error that names the task, and nothing is written', () => {
  withLay(({ dest, lay }) => {
    assert.throws(() => lay({ tasks: ['9'] }), (e: Error) => e instanceof Error && e.message.includes('9'));
    assert.throws(() => lay({ tasks: ['1', '9'] }), (e: Error) => e instanceof Error && e.message.includes('9'));
    assert.ok(!has(dest, ONE) && !has(dest, STUB1));
    assert.equal(read(dest, P), numbered());
  });
});

test('layPack: with opts.tasks, a patch that does not apply strictly is tried 3-way', () => {
  withLay(({ dest, lay, commit }) => {
    commit(P, { 18: 'line 18 theirs' });
    assert.deepEqual(lay({ tasks: ['1', '2'] }), [ONE, STUB1, TWO, P]);
    assert.equal(read(dest, P), numbered({ 15: 'line 15 patched', 18: 'line 18 theirs' }));
  });
});

test('[holds] layPack: without opts.tasks or opts.threeWay, a patch that does not apply strictly is a refusal', () => {
  withLay(({ dest, lay, commit }) => {
    commit(P, { 18: 'line 18 theirs' });
    assert.throws(() => lay(), (e: Error) => /do not apply/.test(e.message));
    assert.ok(!has(dest, ONE));
  });
});

test('[holds] layPack: opts.threeWay lays a patch main has moved, and refuses one that conflicts', () => {
  withLay(({ dest, lay, commit }) => {
    commit(P, { 18: 'line 18 theirs' });
    assert.deepEqual(lay({ threeWay: true }), [ONE, STUB1, TWO, P, THREE, Q]);
    assert.equal(read(dest, P), numbered({ 15: 'line 15 patched', 18: 'line 18 theirs' }));
  });
});

test('layPack: with opts.tasks, a patch that conflicts throws naming its target and "conflicts", and nothing is written', () => {
  withLay(({ dest, lay, commit }) => {
    commit(P, { 15: 'line 15 theirs' });
    assert.throws(() => lay({ tasks: ['1', '2'] }), (e: Error) => e.message.includes(P) && /conflicts/.test(e.message));
    assert.ok(!has(dest, ONE) && !has(dest, STUB1) && !has(dest, TWO), 'something was written');
    assert.equal(read(dest, P), numbered({ 15: 'line 15 theirs' }));
    assert.equal(git(dest, 'status', '--porcelain'), '');
  });
});

test('layPack: an empty opts.tasks is an Error, and nothing is written', () => {
  withLay(({ dest, lay }) => {
    assert.throws(() => lay({ tasks: [] }), Error);
    assert.ok(!has(dest, ONE) && !has(dest, TWO) && !has(dest, THREE));
    assert.equal(read(dest, P), numbered());
  });
});

/* ---- packsFor ---- */

const testsOf = (...ts: [string, string][]) => ts.map(([target, task]) => ({ target, task, kind: 'test' }));
const PK = 'docs/plans/2026-12-18-x-acceptance';
const noRead = () => {
  throw new Error('no such file');
};

test('packsFor: `laid` holds the pack and the task ids of the tests the change adds, each once, in manifest order', () => {
  const manifest = { files: [...testsOf(['t/a.acceptance.test.ts', '3'], ['t/b.acceptance.test.ts', '1'], ['t/c.acceptance.test.ts', '3'], ['t/d.acceptance.test.ts', '2']), { target: 't/s.mjs', task: '4', kind: 'stub' }] };
  const packs = [{ dir: PK, manifest }];
  const added = (...paths: string[]) => paths.map((p) => ({ status: 'A', path: p }));
  assert.deepEqual(packsFor(added('t/a.acceptance.test.ts', 't/c.acceptance.test.ts', 't/d.acceptance.test.ts'), packs, noRead).laid, [`${PK}:3,2`]);
  assert.deepEqual(packsFor(added('t/d.acceptance.test.ts', 't/b.acceptance.test.ts', 't/c.acceptance.test.ts'), packs, noRead).laid, [`${PK}:1,3,2`]);
  assert.deepEqual(packsFor(added('t/b.acceptance.test.ts'), packs, noRead).laid, [`${PK}:1`]);
});

test('packsFor: `laid` is one string for each pack that has a test added, in pack order, and a stub alone adds none', () => {
  const m1 = { files: testsOf(['t/a.acceptance.test.ts', '1'], ['t/b.acceptance.test.ts', '2']) };
  const m2 = { files: [...testsOf(['u/c.acceptance.test.ts', '5']), { target: 'u/s.mjs', task: '5', kind: 'stub' }] };
  const m3 = { files: testsOf(['v/d.acceptance.test.ts', '1']) };
  const packs = [{ dir: 'docs/plans/a-acceptance', manifest: m1 }, { dir: 'docs/plans/b-acceptance', manifest: m2 }, { dir: 'docs/plans/c-acceptance', manifest: m3 }];
  const changed = [{ status: 'A', path: 'u/c.acceptance.test.ts' }, { status: 'A', path: 'u/s.mjs' }, { status: 'A', path: 't/b.acceptance.test.ts' }];
  assert.deepEqual(packsFor(changed, packs, noRead).laid, ['docs/plans/a-acceptance:2', 'docs/plans/b-acceptance:5']);
  assert.deepEqual(packsFor([{ status: 'A', path: 'u/s.mjs' }], packs, noRead).laid, []);
});

test('[holds] packsFor: `planned`, `amended` and `removed` are as before', () => {
  const manifest = { files: testsOf(['t/a.acceptance.test.ts', '1'], ['t/b.acceptance.test.ts', '2']) };
  const packs = [{ dir: PK, manifest }];
  const readme = '# Amendments\n\n01 t/b.acceptance.test.ts (Task 2): gone\n';
  const files: Record<string, string> = { [`${PK}/amendments/README.md`]: readme, [`${PK}/amendments/01-b.acceptance.test.ts`]: '' };
  const r = packsFor(
    [
      { status: 'A', path: `${PK}/manifest.json` },
      { status: 'A', path: `${PK}/amendments/01-b.acceptance.test.ts` },
      { status: 'D', path: 't/b.acceptance.test.ts' },
    ],
    packs,
    (f: string) => {
      if (f in files) return files[f]!;
      throw new Error('no such file');
    },
  );
  assert.deepEqual(r.planned, [PK]);
  assert.deepEqual(r.amended, [{ pack: PK, file: `${PK}/amendments/01-b.acceptance.test.ts` }]);
  assert.deepEqual(r.removed, [{ pack: PK, target: 't/b.acceptance.test.ts', amendment: true }]);
});

/* ---- the command ---- */

const CLI_ENTRIES: PackEntry[] = [
  { target: 't/one.acceptance.test.ts', task: '1', kind: 'test', text: failing('one') },
  { target: 't/two.acceptance.test.ts', task: '2', kind: 'test', text: failing('two') },
  { target: 't/helper.mjs', task: '2', kind: 'stub', text: 'export const helper = 1;\n' },
  { target: 't/three.acceptance.test.ts', task: '3', kind: 'test', text: failing('three') },
];
const ONE_T = 't/one.acceptance.test.ts';
const TWO_T = 't/two.acceptance.test.ts';
const HELPER_T = 't/helper.mjs';
const THREE_T = 't/three.acceptance.test.ts';

function withCli(plan: string, fn: (root: string, cli: (...args: string[]) => { status: number | null; out: string; err: string }) => void) {
  scratch((root) => {
    writePack(root, CLI_ENTRIES, plan);
    fn(root, (...args) => {
      const r = spawnSync(process.execPath, [ACCEPTANCE, ...args], { cwd: root, encoding: 'utf8' });
      return { status: r.status, out: r.stdout, err: r.stderr };
    });
  });
}
const PR_PLAN = planOf([{ id: '1', pr: '1' }, { id: '2', pr: '2' }, { id: '3', pr: '2' }]);
const NO_PR_PLAN = planOf([{ id: '1' }, { id: '2' }, { id: '3' }]);

test('[holds] lay <pack> alone lays the whole pack and prints each target', () => {
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK);
    assert.equal(r.status, 0, r.err);
    for (const t of [ONE_T, TWO_T, HELPER_T, THREE_T]) {
      assert.ok(has(root, t), `${t} was not laid`);
      assert.ok(r.out.split('\n').includes(`wrote ${t}`), r.out);
    }
  });
});

test('lay <pack> --pr n lays the tasks of PR n of the pack\'s plan', () => {
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '2');
    assert.equal(r.status, 0, r.err);
    assert.ok(has(root, TWO_T) && has(root, HELPER_T) && has(root, THREE_T));
    assert.ok(!has(root, ONE_T), 'a task of another PR was laid');
    for (const t of [TWO_T, HELPER_T, THREE_T]) assert.ok(r.out.split('\n').includes(`wrote ${t}`), r.out);
    assert.ok(!r.out.includes(ONE_T), r.out);
  });
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '1');
    assert.equal(r.status, 0, r.err);
    assert.ok(has(root, ONE_T));
    assert.ok(!has(root, TWO_T) && !has(root, HELPER_T) && !has(root, THREE_T));
  });
});

test('lay <pack> --pr 1 on a plan with no PR lines lays every task, and --pr 2 is a PR it does not have', () => {
  withCli(NO_PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '1');
    assert.equal(r.status, 0, r.err);
    for (const t of [ONE_T, TWO_T, HELPER_T, THREE_T]) assert.ok(has(root, t), `${t} was not laid`);
  });
  withCli(NO_PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '2');
    assert.equal(r.status, 1);
    assert.ok(r.err.includes('2'), r.err);
    assert.ok(!has(root, ONE_T) && !has(root, TWO_T));
  });
});

test('lay <pack> --pr n with a PR the plan does not have exits 1, naming n, and lays nothing', () => {
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '7');
    assert.equal(r.status, 1);
    assert.ok(r.err.includes('7'), r.err);
    for (const t of [ONE_T, TWO_T, HELPER_T, THREE_T]) assert.ok(!has(root, t), `${t} was laid`);
  });
});

test('lay <pack> --task lays those tasks', () => {
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--task', '3,1');
    assert.equal(r.status, 0, r.err);
    assert.ok(has(root, ONE_T) && has(root, THREE_T));
    assert.ok(!has(root, TWO_T) && !has(root, HELPER_T));
  });
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--task', '2');
    assert.equal(r.status, 0, r.err);
    assert.ok(has(root, TWO_T) && has(root, HELPER_T));
    assert.ok(!has(root, ONE_T) && !has(root, THREE_T));
  });
});

test('lay <pack> --task naming a task with no entry exits 1, naming it, and lays nothing', () => {
  withCli(PR_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--task', '1,9');
    assert.equal(r.status, 1);
    assert.ok(r.err.includes('9'), r.err);
    assert.ok(!has(root, ONE_T));
  });
});

test('any other form of the lay command prints the usage line, which names --pr and --task, and exits 2', () => {
  withCli(PR_PLAN, (_root, cli) => {
    for (const args of [['lay'], ['lay', PACK, '--pr'], ['lay', PACK, '--task'], ['lay', PACK, '--bogus'], ['lay', PACK, '--bogus', '1'], ['bogus']]) {
      const r = cli(...args);
      assert.equal(r.status, 2, `${args.join(' ')}: ${r.err}`);
      assert.ok(r.err.includes('--pr') && r.err.includes('--task'), `${args.join(' ')}: ${r.err}`);
    }
  });
});

const EXTRA_PLAN = planOf([{ id: '1', pr: '1' }, { id: '2', pr: '2' }, { id: '3', pr: '2' }, { id: '4', pr: '2' }, { id: '5', pr: '3' }]);

test('lay <pack> --pr n skips the PR\'s tasks that have no manifest entry', () => {
  withCli(EXTRA_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '2');
    assert.equal(r.status, 0, r.err);
    assert.ok(has(root, TWO_T) && has(root, HELPER_T) && has(root, THREE_T));
    assert.ok(!has(root, ONE_T));
  });
});

test('lay <pack> --pr n of a PR none of whose tasks has an entry lays nothing, says so, and exits 0', () => {
  withCli(EXTRA_PLAN, (root, cli) => {
    const r = cli('lay', PACK, '--pr', '3');
    assert.equal(r.status, 0, r.err);
    assert.ok(/nothing/i.test(`${r.out}${r.err}`), `${r.out}${r.err}`);
    for (const t of [ONE_T, TWO_T, HELPER_T, THREE_T]) assert.ok(!has(root, t), `${t} was laid`);
    assert.ok(!r.out.split('\n').some((l) => l.startsWith('wrote ')), r.out);
  });
});

test('lay <pack>: --pr and --task together, a missing value, an n that is not a positive integer, or an unknown option exit 2 with the usage', () => {
  withCli(PR_PLAN, (root, cli) => {
    const forms = [
      ['--pr', '1', '--task', '1'],
      ['--task', '1', '--pr', '1'],
      ['--pr'],
      ['--task'],
      ['--pr', '0'],
      ['--pr', '-1'],
      ['--pr', 'x'],
      ['--pr', '1.5'],
      ['--pr', '1', '--bogus'],
      ['--bogus'],
    ];
    for (const f of forms) {
      const r = cli('lay', PACK, ...f);
      assert.equal(r.status, 2, `${f.join(' ')}: exit ${r.status}, ${r.err}`);
      assert.ok(r.err.includes('--pr') && r.err.includes('--task'), `${f.join(' ')}: ${r.err}`);
    }
    for (const t of [ONE_T, TWO_T, HELPER_T, THREE_T]) assert.ok(!has(root, t), `${t} was laid`);
  });
});

/* ---- parseArgs ---- */

test('parseArgs: a pack argument is <pack> or <pack>:<id>[,<id>], and `packs` holds { dir, tasks } with tasks null for a bare pack', () => {
  const r = parseArgs(['--base', 'main', '--typecheck=none', '--amended', 'docs/plans/a-acceptance:1,2', 'docs/plans/b-acceptance', 'docs/plans/c-acceptance:3']);
  assert.deepEqual(r.packs, [
    { dir: 'docs/plans/a-acceptance', tasks: ['1', '2'] },
    { dir: 'docs/plans/b-acceptance', tasks: null },
    { dir: 'docs/plans/c-acceptance', tasks: ['3'] },
  ]);
  assert.equal(r.base, 'main');
  assert.equal(r.amended, true);
  assert.equal(r.typecheck, null);
});

test('parseArgs: a bare pack is { dir, tasks: null } whatever else is given', () => {
  assert.deepEqual(parseArgs(['--base=origin/main', '--typecheck=none', 'docs/plans/a-acceptance']).packs, [{ dir: 'docs/plans/a-acceptance', tasks: null }]);
});

test('parseArgs: an empty task list is an Error', () => {
  assert.throws(() => parseArgs(['--base', 'main', '--typecheck=none', 'docs/plans/a-acceptance:']), Error);
  assert.throws(() => parseArgs(['--base', 'main', '--typecheck=none', 'docs/plans/b-acceptance', 'docs/plans/a-acceptance:']), Error);
});

test('[holds] parseArgs: the options and the usage refusal are as before', () => {
  const r = parseArgs(['--base', 'abc', '--typecheck=none', '--amended', 'p']);
  assert.equal(r.base, 'abc');
  assert.equal(r.amended, true);
  assert.equal(r.typecheck, null);
  assert.throws(() => parseArgs(['p']), /usage/);
  assert.throws(() => parseArgs(['--base', 'abc', '--nope', 'p']), /unknown option/);
});

/* ---- layAmended ---- */

const AMENDED_ENTRIES: PackEntry[] = [
  { target: ONE_T, task: '1', kind: 'test', text: failing('one original') },
  { target: TWO_T, task: '2', kind: 'test', text: failing('two original') },
  { target: THREE_T, task: '3', kind: 'test', text: failing('three original') },
];
const AMENDMENTS: Amendment[] = [
  { nn: '01', target: ONE_T, task: '1', text: failing('one amended') },
  { nn: '02', target: TWO_T, task: '2', text: '' },
];

test('layAmended: lays the given tasks\' entries, each test as its newest amendment, and returns the targets it left in place', () => {
  scratch((dir) => {
    const src = path.join(dir, 'src');
    const wt = path.join(dir, 'wt');
    fs.mkdirSync(wt);
    const pack = path.join(src, writePack(src, AMENDED_ENTRIES, '# A plan\n', AMENDMENTS));
    assert.deepEqual(layAmended(pack, wt, src, ['1', '2']), [ONE_T]);
    assert.equal(read(wt, ONE_T), failing('one amended'));
    assert.ok(!has(wt, TWO_T), 'a test with an empty newest amendment was left in place');
    assert.ok(!has(wt, THREE_T), 'a task that was not asked for was laid');
  });
  scratch((dir) => {
    const src = path.join(dir, 'src');
    const wt = path.join(dir, 'wt');
    fs.mkdirSync(wt);
    const pack = path.join(src, writePack(src, AMENDED_ENTRIES, '# A plan\n', AMENDMENTS));
    assert.deepEqual(layAmended(pack, wt, src, ['3']), [THREE_T]);
    assert.equal(read(wt, THREE_T), failing('three original'));
    assert.ok(!has(wt, ONE_T) && !has(wt, TWO_T));
  });
});

test('[holds] layAmended: without tasks it lays the whole pack as amended', () => {
  scratch((dir) => {
    const src = path.join(dir, 'src');
    const wt = path.join(dir, 'wt');
    fs.mkdirSync(wt);
    const pack = path.join(src, writePack(src, AMENDED_ENTRIES, '# A plan\n', AMENDMENTS));
    assert.deepEqual(layAmended(pack, wt, src), [ONE_T, THREE_T]);
    assert.equal(read(wt, ONE_T), failing('one amended'));
    assert.ok(!has(wt, TWO_T));
  });
});

/* ---- checkRed ---- */

const RED_ENTRIES: PackEntry[] = [
  { target: ONE_T, task: '1', kind: 'test', text: failing('one is red') },
  { target: TWO_T, task: '2', kind: 'test', text: failing('two is red') },
  { target: THREE_T, task: '3', kind: 'test', text: failing('three is red') },
];

/** A scratch repository whose base commit holds the pack, an empty node_modules beside it, and the tests of `onBase` already laid. */
async function withRed(onBase: string[], amendments: Amendment[], fn: (c: { root: string; pack: string; base: string; log: string[]; logger: (l: string) => void }) => Promise<void>) {
  await scratchAsync(async (dir) => {
    const root = path.join(dir, 'repo');
    fs.mkdirSync(root);
    git(root, 'init', '-q');
    const pack = path.join(root, writePack(root, [...RED_ENTRIES, { target: 't/helper.mjs', task: '4', kind: 'stub', text: 'export const helper = 1;\n' }], '# A plan\n', amendments));
    for (const e of RED_ENTRIES) if (onBase.includes(e.target)) put(root, e.target, e.text);
    put(root, '.gitignore', 'node_modules\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    fs.mkdirSync(path.join(root, 'node_modules'));
    const log: string[] = [];
    /* checkRed runs `node --test` itself: a child of this test process must not inherit the runner's own context, or it reports nothing. */
    const context = process.env.NODE_TEST_CONTEXT;
    delete process.env.NODE_TEST_CONTEXT;
    try {
      await fn({ root, pack, base: git(root, 'rev-parse', 'HEAD'), log, logger: (l) => log.push(l) });
    } finally {
      if (context !== undefined) process.env.NODE_TEST_CONTEXT = context;
    }
  });
}

test('checkRed: a pack\'s tasks lay only those tasks\' tests on the base and judge only them; an earlier PR\'s tests already there are no refusal', async () => {
  await withRed([ONE_T], [], async ({ root, pack, base, log, logger }) => {
    const r = await checkRed({ base, packs: [{ dir: pack, tasks: ['2'] }], typecheck: null, root, log: logger });
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true, JSON.stringify(r.verdicts));
    assert.deepEqual(r.verdicts.map((v: { file: string }) => v.file), [TWO_T]);
    assert.ok(log.some((l) => l.includes(`laid  ${TWO_T}`)), log.join('\n'));
    assert.ok(!log.some((l) => l.includes(THREE_T)), log.join('\n'));
  });
});

test('checkRed: two tasks of a pack are laid and judged together', async () => {
  await withRed([], [], async ({ root, pack, base, logger }) => {
    const r = await checkRed({ base, packs: [{ dir: pack, tasks: ['2', '3'] }], typecheck: null, root, log: logger });
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true, JSON.stringify(r.verdicts));
    assert.deepEqual(r.verdicts.map((v: { file: string }) => v.file).sort(), [THREE_T, TWO_T]);
  });
});

test('checkRed: with tasks null the whole pack is laid and judged', async () => {
  await withRed([], [], async ({ root, pack, base, logger }) => {
    const r = await checkRed({ base, packs: [{ dir: pack, tasks: null }], typecheck: null, root, log: logger });
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true, JSON.stringify(r.verdicts));
    assert.deepEqual(r.verdicts.map((v: { file: string }) => v.file).sort(), [ONE_T, THREE_T, TWO_T]);
  });
});

test('checkRed: under amended, the tasks\' tests are laid as their newest amendment, and judged as amended', async () => {
  const amendments: Amendment[] = [{ nn: '01', target: TWO_T, task: '2', text: failing('two is amended') }, { nn: '02', target: THREE_T, task: '3', text: failing('three is amended') }];
  await withRed([ONE_T], amendments, async ({ root, pack, base, logger }) => {
    const r = await checkRed({ base, packs: [{ dir: pack, tasks: ['2'] }], typecheck: null, amended: true, root, log: logger });
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true, JSON.stringify(r.verdicts));
    assert.deepEqual(r.verdicts.map((v: { file: string; name: string }) => `${v.file} :: ${v.name}`), [`${TWO_T} :: two is amended`]);
  });
});

test('[holds] checkRed: a plain string in packs is a bare pack, laid and judged whole', async () => {
  await withRed([], [], async ({ root, pack, base, logger }) => {
    const r = await checkRed({ base, packs: [pack], typecheck: null, root, log: logger });
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true, JSON.stringify(r.verdicts));
    assert.deepEqual(r.verdicts.map((v: { file: string }) => v.file).sort(), [ONE_T, THREE_T, TWO_T]);
  });
});

test('checkRed: a task id with no manifest entry is a problem naming it', async () => {
  await withRed([], [], async ({ root, pack, base, logger }) => {
    const r = await checkRed({ base, packs: [{ dir: pack, tasks: ['2', '9'] }], typecheck: null, root, log: logger });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('9')), JSON.stringify(r.problems));
  });
});

test('checkRed: tasks that hold no test give the problem that the packs lay no acceptance test', async () => {
  await withRed([], [], async ({ root, pack, base, logger }) => {
    const r = await checkRed({ base, packs: [{ dir: pack, tasks: ['4'] }], typecheck: null, root, log: logger });
    assert.equal(r.ok, false);
    assert.deepEqual(r.verdicts, []);
    assert.ok(r.problems.some((p: string) => /lay no acceptance test/.test(p)), JSON.stringify(r.problems));
  });
});
