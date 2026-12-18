/**
 * Tests for tools/acceptance.mjs: readPack's refusals and layPack's all-or-nothing lay.
 *
 * A pack is laid into a scratch copy of a tiny tree (tools/fixtures/acceptance/tree) in
 * os.tmpdir(), git-initialized so `git apply` works. Bad packs are the good pack
 * (tools/fixtures/acceptance/good) with one manifest entry spoiled, so each refusal is
 * driven by exactly one defect and must name the entry it is about.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readPack, layPack, packsFor, parseNameStatus } from './acceptance.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'acceptance');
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

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'acceptance-lay-'));
let n = 0;
/** A fresh scratch root (the tiny tree, git-initialized) and a fresh copy of the good pack. */
function fresh() {
  const base = path.join(scratch, String(n++));
  const root = path.join(base, 'root');
  const pack = path.join(base, 'pack');
  fs.cpSync(path.join(FIX, 'tree'), root, { recursive: true });
  fs.cpSync(path.join(FIX, 'good'), pack, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: root });
  return { root, pack };
}
/** A fresh pack whose manifest is the good one after `mutate`. */
function spoiled(mutate) {
  const w = fresh();
  const mp = path.join(w.pack, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  mutate(m);
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  return w;
}
const thrown = (fn) => {
  try {
    fn();
    return null;
  } catch (e) {
    return e.message;
  }
};
const listing = (root) => {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (f.name === '.git') continue;
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else out.push(path.relative(root, p) + ':' + fs.readFileSync(p, 'utf8'));
    }
  };
  walk(root);
  return out.sort().join('\n');
};

try {
/* A good pack. */
{
  const { root, pack } = fresh();
  const m = readPack(pack, root);
  check('a good pack reads, with its boundary', m.files.length === 5 && m.boundary['1'][0] === 'src/level.ts');
  const written = layPack(pack, root);
  check('a good pack lays every entry and names each target', written.length === 5, written.join(','));
  const same = (rel, src) => fs.existsSync(path.join(root, rel)) && fs.readFileSync(path.join(root, rel), 'utf8') === fs.readFileSync(path.join(pack, 'files', src), 'utf8');
  check('the laid test equals the pack\'s', same('src/level.acceptance.test.ts', 'src/level.acceptance.test.ts'));
  check('the laid e2e test equals the pack\'s', same('e2e/flow.acceptance.spec.ts', 'e2e/flow.acceptance.spec.ts'));
  check('the laid holds SQL test equals the pack\'s', same('supabase/tests/0042-thing.holds.acceptance.sql', 'supabase/tests/0042-thing.holds.acceptance.sql'));
  check('the laid stub equals the pack\'s', same('src/level.ts', 'src/level.ts'));
  check('the patch was applied', fs.readFileSync(path.join(root, 'src/greet.txt'), 'utf8') === 'hello world\n');
}

/* readPack's refusals, each naming the entry. */
{
  const entry = (m, target) => m.files.find((f) => f.target === target);
  const refused = (label, mutate, mustName, mustSay) => {
    const { root, pack } = spoiled(mutate);
    const msg = thrown(() => readPack(pack, root));
    check(label, msg !== null && msg.includes(mustName) && msg.includes(mustSay), String(msg));
  };
  refused('a kind outside the list is refused', (m) => (entry(m, 'src/level.ts').kind = 'script'), 'src/level.ts', 'kind');
  refused('a source outside files/ is refused', (m) => (entry(m, 'src/level.ts').source = '../manifest.json'), 'src/level.ts', 'not under');
  refused('a missing source is refused', (m) => (entry(m, 'src/level.ts').source = 'files/src/nope.ts'), 'src/level.ts', 'missing');
  refused('a test with a non-acceptance target is refused', (m) => (entry(m, 'src/level.acceptance.test.ts').target = 'src/level.test.ts'), 'src/level.test.ts', 'target');
  refused('an e2e test outside e2e/ is refused', (m) => (entry(m, 'e2e/flow.acceptance.spec.ts').target = 'web/flow.acceptance.spec.ts'), 'web/flow.acceptance.spec.ts', 'target');
  refused('an SQL test without its number is refused', (m) => (entry(m, 'supabase/tests/0042-thing.holds.acceptance.sql').target = 'supabase/tests/thing.acceptance.sql'), 'supabase/tests/thing.acceptance.sql', 'target');
  refused('two entries with one target are refused', (m) => (entry(m, 'src/level.ts').target = 'src/level.acceptance.test.ts'), 'src/level.acceptance.test.ts', 'two entries');
  refused('two tests with one base name are refused, by name', (m) => m.files.push({ source: 'files/src/level.acceptance.test.ts', target: 'other/level.acceptance.test.ts', task: '1', kind: 'test' }), 'other/level.acceptance.test.ts', 'base name');
  refused('a plan that does not exist is refused', (m) => (m.plan = 'docs/plans/none-plan.md'), 'docs/plans/none-plan.md', 'plan');
  refused('a boundary that is not task to string arrays is refused', (m) => (m.boundary = { 1: 'src/level.ts' }), 'task "1"', 'boundary');
}

/* Two roots: a plan PR's plan and pack are new together, so the plan exists where the pack is read, not where it is laid. */
{
  const w = fresh();
  const dest = path.join(path.dirname(w.root), 'dest');
  fs.cpSync(w.root, dest, { recursive: true });
  const plan = JSON.parse(fs.readFileSync(path.join(w.pack, 'manifest.json'), 'utf8')).plan;
  fs.rmSync(path.join(dest, plan));
  check('readPack with a pack root that has the plan reads it', readPack(w.pack, w.root).files.length === 5);
  const written = layPack(w.pack, dest, w.root);
  check('a plan only at the pack\'s root lays into a dest root without it', written.length === 5 && fs.existsSync(path.join(dest, 'src/level.ts')) && !fs.existsSync(path.join(dest, plan)));
  check('and the pack\'s root is untouched by that lay', !fs.existsSync(path.join(w.root, 'e2e/flow.acceptance.spec.ts')));

  const none = fresh();
  const dest2 = path.join(path.dirname(none.root), 'dest');
  fs.cpSync(none.root, dest2, { recursive: true });
  const plan2 = JSON.parse(fs.readFileSync(path.join(none.pack, 'manifest.json'), 'utf8')).plan;
  fs.rmSync(path.join(none.root, plan2));
  fs.rmSync(path.join(dest2, plan2));
  const before = listing(dest2);
  const msg = thrown(() => layPack(none.pack, dest2, none.root));
  check('a plan missing from both roots is still refused, and nothing is laid', msg !== null && msg.includes('does not exist') && listing(dest2) === before, String(msg));
  const msg2 = thrown(() => layPack(none.pack, dest2));
  check('a plan missing from the dest root alone (one root given) is still refused', msg2 !== null && msg2.includes('does not exist'), String(msg2));
}

/* All or nothing. */
{
  const existing = fresh();
  fs.writeFileSync(path.join(existing.root, 'src/level.ts'), 'mine\n');
  const before = listing(existing.root);
  const msg = thrown(() => layPack(existing.pack, existing.root));
  check('a stub whose target exists is refused, by name', msg !== null && msg.includes('src/level.ts') && msg.includes('exists'), String(msg));
  check('a refused lay (target exists) writes nothing, the patch included', listing(existing.root) === before);

  const exTest = fresh();
  fs.mkdirSync(path.join(exTest.root, 'e2e'));
  fs.writeFileSync(path.join(exTest.root, 'e2e/flow.acceptance.spec.ts'), 'old\n');
  const before2 = listing(exTest.root);
  const msg2 = thrown(() => layPack(exTest.pack, exTest.root));
  check('a test whose target exists is refused, by name', msg2 !== null && msg2.includes('e2e/flow.acceptance.spec.ts'), String(msg2));
  check('a refused lay (test exists) writes nothing', listing(exTest.root) === before2);

  const bad = fresh();
  fs.writeFileSync(path.join(bad.root, 'src/greet.txt'), 'changed underneath\n');
  const before3 = listing(bad.root);
  const msg3 = thrown(() => layPack(bad.pack, bad.root));
  check('a patch that does not apply is refused, by name', msg3 !== null && msg3.includes('src/greet.txt') && msg3.includes('does not apply'), String(msg3));
  check('a refused lay (patch fails) writes nothing, the tests included', listing(bad.root) === before3);
}

/* A stub-patch's target is the one file its diff changes. */
{
  const patchEntry = (m) => m.files.find((f) => f.kind === 'stub-patch');
  const wrong = spoiled((m) => (patchEntry(m).target = 'src/other.txt'));
  const msg = thrown(() => readPack(wrong.pack, wrong.root));
  check('a stub-patch whose target is not the file its diff changes is refused, by name', msg !== null && msg.includes('src/other.txt') && msg.includes('changes'), String(msg));

  const two = fresh();
  fs.appendFileSync(path.join(two.pack, 'files/src/greet.txt.patch'), '--- a/src/other.txt\n+++ b/src/other.txt\n@@ -1 +1 @@\n-a\n+b\n');
  const msg2 = thrown(() => readPack(two.pack, two.root));
  check('a stub-patch changing two files is refused, by name', msg2 !== null && msg2.includes('src/greet.txt') && msg2.includes('changes'), String(msg2));
}

/* A patch aimed at a file a stub in the same pack creates: readPack's duplicate-target refusal, and nothing is laid. */
{
  const w = spoiled((m) => {
    m.files.find((f) => f.kind === 'stub').target = 'src/greet.txt';
  });
  const before = listing(w.root);
  const msg = thrown(() => layPack(w.pack, w.root));
  check('two entries with one target (a patch on a stub\'s target) are refused, by name', msg !== null && msg.includes('src/greet.txt') && msg.includes('two entries'), String(msg));
  check('that refused lay writes nothing', listing(w.root) === before);
}

/* A target is a normalized relative posix path inside the root. */
{
  const bad = [
    ['a test target with ../', 'src/level.acceptance.test.ts', '../../evil.acceptance.test.ts'],
    ['an e2e test target with a .. segment', 'e2e/flow.acceptance.spec.ts', 'e2e/../../x.acceptance.spec.ts'],
    ['a stub target with ../', 'src/level.ts', '../evil.ts'],
    ['an absolute target', 'src/level.ts', '/tmp/evil.ts'],
    ['a backslash target', 'src/level.ts', 'src\\evil.ts'],
    ['an unnormalized target', 'src/level.ts', 'src/./level2.ts'],
    ['a target that is the tree itself', 'src/level.ts', '.'],
  ];
  for (const [label, from, to] of bad) {
    const w = spoiled((m) => (m.files.find((f) => f.target === from).target = to));
    const outside = path.dirname(w.root);
    const before = fs.readdirSync(outside).sort().join();
    const msg = thrown(() => layPack(w.pack, w.root));
    check(label + ' is refused, by name', msg !== null && msg.includes(to) && msg.includes('relative'), String(msg));
    check(label + ' writes nothing outside the root', fs.readdirSync(outside).sort().join() === before && !fs.existsSync(path.join(outside, 'evil.ts')));
  }
}

/* Which packs a PR brings. */
{
  const dir = 'docs/plans/2026-01-01-x-acceptance';
  const other = 'docs/plans/2026-02-02-y-acceptance';
  const mk = (d, targets) => ({ dir: d, manifest: { files: targets.map(([target, kind]) => ({ target, kind, task: '1' })) } });
  const packs = [mk(dir, [['src/a.acceptance.test.ts', 'test'], ['src/a.ts', 'stub']]), mk(other, [['src/b.acceptance.test.ts', 'test']])];
  /* `git diff --name-status -z`: the tab-and-newline notation below becomes NUL-separated fields. */
  const z = (text) => text.split('\n').filter(Boolean).map((l) => l.split('\t').join('\0')).join('\0') + '\0';
  const sel = (text, read) => packsFor(parseNameStatus(z(text)), packs, read);
  const none = (r) => r.planned.length + r.laid.length + r.amended.length + r.removed.length === 0;
  let r = sel(`A\t${dir}/manifest.json\nA\t${dir}/files/src/a.ts\nM\tdocs/plans/2026-01-01-x-plan.md`);
  check('a diff adding a manifest is planned', r.planned.join() === dir && r.laid.length === 0 && r.amended.length === 0, JSON.stringify(r));
  r = sel('A\tsrc/a.acceptance.test.ts\nA\tsrc/a.ts');
  check('a diff adding a laid test is laid, only for its pack', r.laid.join() === `${dir}:1` && r.planned.length === 0, JSON.stringify(r));
  r = sel(`A\t${dir}/amendments/01-a.acceptance.test.ts\nA\t${dir}/amendments/README.md`);
  check('a diff adding an amendment is amended, with its pack, and the README is not one', r.amended.length === 1 && r.amended[0].pack === dir && r.amended[0].file === `${dir}/amendments/01-a.acceptance.test.ts`, JSON.stringify(r));
  r = sel(`M\tdocs/plans/2026-01-01-x-plan.md\nM\t${dir}/files/src/a.ts\nA\tsrc/a.ts`);
  check('a diff touching only a plan\'s prose is none of them', none(r), JSON.stringify(r));
  r = sel('M\tsrc/a.acceptance.test.ts');
  check('an M on an acceptance test without an amendment is none of them', none(r), JSON.stringify(r));
  r = sel('A\tsrc/a.ts');
  check('adding a stub alone is not laid', none(r), JSON.stringify(r));
  const p = parseNameStatus(z('R100\told/x.ts\tnew/x.ts\nA\tsrc/q.ts\nM\tsrc/m.ts'));
  check('a rename parses as its new path with status R', p.length === 3 && p[0].status === 'R' && p[0].path === 'new/x.ts' && p[0].from === 'old/x.ts' && p[1].status === 'A' && p[1].path === 'src/q.ts', JSON.stringify(p));
  const odd = parseNameStatus(z('A\tdocs/a b/ünï.ts\nM\t"quoted".ts'));
  check('a path with a space or a non-ASCII character parses with -z', odd[0].path === 'docs/a b/ünï.ts' && odd[1].path === '"quoted".ts', JSON.stringify(odd));
  const t = 'src/a.acceptance.test.ts';
  const am = `${dir}/amendments/01-a.acceptance.test.ts`;
  r = sel(`D\t${t}`);
  check('a deleted laid test is removed, with no amendment', r.removed.length === 1 && r.removed[0].pack === dir && r.removed[0].target === t && r.removed[0].amendment === false && r.amended.length === 0, JSON.stringify(r));
  const readme = `# Amendments\n\n01 ${t} (Task 1): the test is dropped\n`;
  const readOf = (text) => (p) => (p.endsWith('README.md') ? readme : text);
  r = sel(`D\t${t}\nA\t${am}\nA\t${dir}/amendments/README.md`, readOf(''));
  check('the same with an empty amendment is amended, and removed with amendment true', r.amended.length === 1 && r.removed.length === 1 && r.removed[0].amendment === true, JSON.stringify(r));
  r = sel(`D\t${t}\nA\t${am}`, readOf('not empty\n'));
  check('a non-empty amendment does not excuse the removal', r.removed.length === 1 && r.removed[0].amendment === false, JSON.stringify(r));
  r = sel(`R100\t${t}\tsrc/elsewhere.ts`);
  check('a rename away from a laid test is removed', r.removed.length === 1 && r.removed[0].target === t && r.removed[0].amendment === false, JSON.stringify(r));
  r = sel(`D\t${t}\nA\t${am}`, () => '');
  check('an empty amendment whose README line is missing does not excuse the removal', r.removed[0].amendment === false, JSON.stringify(r));
  const twoDirs = [mk(dir, [['src/a/x.acceptance.test.ts', 'test'], ['src/b/x.acceptance.test.ts', 'test']])];
  const xam = `${dir}/amendments/01-x.acceptance.test.ts`;
  const xr = packsFor(parseNameStatus(z('D\tsrc/b/x.acceptance.test.ts\nA\t' + xam)), twoDirs, (p) => (p.endsWith('README.md') ? '01 src/a/x.acceptance.test.ts (Task 1): a\n' : ''));
  check('an empty amendment for one test does not excuse deleting another of the same base name', xr.removed.length === 1 && xr.removed[0].target === 'src/b/x.acceptance.test.ts' && xr.removed[0].amendment === false, JSON.stringify(xr));
  r = sel('D\tsrc/a.ts');
  check('deleting a stub is not a removal', r.removed.length === 0, JSON.stringify(r));
  r = sel('R100\tsrc/old.test.ts\tsrc/b.acceptance.test.ts');
  check('a rename into a laid test name is laid', r.laid.join() === `${other}:1`, JSON.stringify(r));
}

/* select, run on a scratch repo with a base and a head. */
{
  const base = path.join(scratch, 'sel');
  const sh = (args) => execFileSync('git', args, { cwd: base, stdio: ['ignore', 'pipe', 'pipe'] });
  fs.cpSync(path.join(FIX, 'tree'), base, { recursive: true });
  sh(['init', '-q', '-b', 'main']);
  sh(['config', 'user.email', 'a@b.c']);
  sh(['config', 'user.name', 'n']);
  sh(['add', '-A']);
  sh(['commit', '-qm', 'base']);
  fs.mkdirSync(path.join(base, 'docs/plans'), { recursive: true });
  fs.writeFileSync(path.join(base, 'docs/plans/p-plan.md'), 'plan\n');
  const pdir = 'docs/plans/2026-01-01-x-acceptance';
  fs.cpSync(path.join(FIX, 'good'), path.join(base, pdir), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(base, pdir, 'manifest.json'), 'utf8'));
  m.plan = 'docs/plans/p-plan.md';
  fs.writeFileSync(path.join(base, pdir, 'manifest.json'), JSON.stringify(m, null, 2));
  fs.mkdirSync(path.join(base, pdir, 'amendments'));
  fs.writeFileSync(path.join(base, pdir, 'amendments/01-level.acceptance.test.ts'), 'x\n');
  const laidTarget = m.files.find((f) => f.kind === 'test').target;
  fs.mkdirSync(path.dirname(path.join(base, laidTarget)), { recursive: true });
  fs.writeFileSync(path.join(base, laidTarget), 'laid\n');
  sh(['add', '-A']);
  sh(['commit', '-qm', 'head']);
  const cli = (...args) => {
    try {
      return { code: 0, out: execFileSync('node', [path.join(path.dirname(fileURLToPath(import.meta.url)), 'acceptance.mjs'), ...args], { cwd: base, stdio: ['ignore', 'pipe', 'pipe'] }).toString() };
    } catch (e) {
      return { code: e.status, out: String(e.stderr) };
    }
  };
  const ok = cli('select', '--base', 'HEAD~1');
  let parsed = null;
  try { parsed = JSON.parse(ok.out); } catch {}
  check('select prints planned, laid and amended as JSON', ok.code === 0 && parsed && parsed.planned.join() === pdir && parsed.laid.join() === `${pdir}:1` && parsed.amended.length === 1 && parsed.amended[0].pack === pdir && parsed.amended[0].file === `${pdir}/amendments/01-level.acceptance.test.ts` && Array.isArray(parsed.removed) && parsed.removed.length === 0, ok.out);
  /* A test deleted in a later commit is removed; an empty amendment with its README line in the same commit excuses it. */
  const removedAt = (extra) => {
    sh(['reset', '-q', '--hard', 'HEAD']);
    fs.rmSync(path.join(base, laidTarget));
    extra();
    sh(['add', '-A']);
    sh(['commit', '-qm', 'delete']);
    const out = cli('select', '--base', 'HEAD~1');
    sh(['reset', '-q', '--hard', 'HEAD~1']);
    try { return JSON.parse(out.out); } catch { return { error: out.out }; }
  };
  const del = removedAt(() => {});
  check('select reports a deleted laid test as removed, with no amendment', del.removed && del.removed.length === 1 && del.removed[0].pack === pdir && del.removed[0].target === laidTarget && del.removed[0].amendment === false, JSON.stringify(del));
  const am = `02-${path.posix.basename(laidTarget)}`;
  const excused = removedAt(() => {
    fs.writeFileSync(path.join(base, pdir, 'amendments', am), '');
    fs.writeFileSync(path.join(base, pdir, 'amendments/README.md'), `# Amendments\n\n02 ${laidTarget} (Task 1): dropped\n`);
  });
  check('select reports the removal with an empty amendment and its README line as excused, and amended', excused.removed && excused.removed.length === 1 && excused.removed[0].amendment === true && excused.amended.some((x) => x.file === `${pdir}/amendments/${am}`), JSON.stringify(excused));
  const bad = cli('select', '--base', '--output=x');
  check('select refuses a --base that looks like an option', bad.code !== 0 && !fs.existsSync(path.join(base, 'x')), bad.out);
  const missing = cli('select', '--base', 'no-such-ref');
  check('select refuses a ref that does not resolve', missing.code !== 0, missing.out);
}

/* layPack's opts.tasks: a pack of two tasks (good, with its stub and test of task 2 added), laid by task. */
{
  const two = () => spoiled((m) => {
    m.files.find((f) => f.target === 'src/level.acceptance.test.ts').task = '2';
    m.files.find((f) => f.target === 'src/level.ts').task = '2';
  });
  const w = two();
  const written = layPack(w.pack, w.root, w.root, { tasks: ['1'] });
  check('opts.tasks lays only the entries of those tasks, in manifest order', written.join() === 'e2e/flow.acceptance.spec.ts,supabase/tests/0042-thing.holds.acceptance.sql,src/greet.txt' && !fs.existsSync(path.join(w.root, 'src/level.acceptance.test.ts')) && !fs.existsSync(path.join(w.root, 'src/level.ts')), written.join());
  const w2 = two();
  fs.mkdirSync(path.join(w2.root, 'e2e'), { recursive: true });
  fs.writeFileSync(path.join(w2.root, 'e2e/flow.acceptance.spec.ts'), 'earlier\n');
  const w2laid = layPack(w2.pack, w2.root, w2.root, { tasks: ['2'] });
  check('opts.tasks: an existing target of a task not asked for is no refusal and is left alone', w2laid.join() === 'src/level.acceptance.test.ts,src/level.ts' && fs.readFileSync(path.join(w2.root, 'e2e/flow.acceptance.spec.ts'), 'utf8') === 'earlier\n', w2laid.join());
  const w3 = two();
  const before3 = listing(w3.root);
  const m9 = thrown(() => layPack(w3.pack, w3.root, w3.root, { tasks: ['2', '9'] }));
  check('opts.tasks naming a task with no entry is refused, naming it, and nothing is laid', m9 !== null && m9.includes('9') && listing(w3.root) === before3, String(m9));
  const m0 = thrown(() => layPack(w3.pack, w3.root, w3.root, { tasks: [] }));
  check('an empty opts.tasks is refused, and nothing is laid', m0 !== null && listing(w3.root) === before3, String(m0));
  /* The patch of task 1 changes line 15 of a 30-line file. Main then moved the file: a change near the hunk's context makes the strict apply fail. */
  const numbered = (edits = {}) => Array.from({ length: 30 }, (_, i) => edits[i + 1] ?? `line ${i + 1}`).join('\n') + '\n';
  const movedPack = (edits) => {
    const x = two();
    const sh = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: x.root, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
    const target = path.join(x.root, 'src/greet.txt');
    fs.writeFileSync(target, numbered());
    sh('add', '-A');
    sh('commit', '-qm', 'base');
    fs.writeFileSync(target, numbered({ 15: 'line 15 patched' }));
    const patch = sh('diff', '--', 'src/greet.txt');
    sh('checkout', '--', 'src/greet.txt');
    fs.writeFileSync(path.join(x.pack, 'files/src/greet.txt.patch'), patch);
    fs.writeFileSync(target, numbered(edits));
    sh('commit', '-qam', 'main moved');
    return { x, target };
  };
  const { x: moved, target: movedTarget } = movedPack({ 18: 'line 18 theirs' });
  const strictFails = thrown(() => layPack(moved.pack, moved.root, moved.root));
  check('a moved patch does not apply strictly (the setup is real)', strictFails !== null && /do not apply/.test(strictFails), String(strictFails));
  const movedLaid = thrown(() => layPack(moved.pack, moved.root, moved.root, { tasks: ['1'] }));
  check('opts.tasks: a patch whose context moved on the base is 3-way applied, keeping the base\'s edit', movedLaid === null && fs.readFileSync(movedTarget, 'utf8') === numbered({ 15: 'line 15 patched', 18: 'line 18 theirs' }), String(movedLaid));
  const { x: conflicted } = movedPack({ 15: 'line 15 theirs' });
  const cBefore = listing(conflicted.root);
  const cMsg = thrown(() => layPack(conflicted.pack, conflicted.root, conflicted.root, { tasks: ['1', '2'] }));
  check('opts.tasks: a patch that conflicts is refused naming its target and "conflicts", and nothing is written', cMsg !== null && cMsg.includes('src/greet.txt') && /conflicts/.test(cMsg) && listing(conflicted.root) === cBefore, String(cMsg));
}

/* The lay command: --pr, --task and the usage. */
{
  const setup = (plan) => {
    const w = spoiled((m) => {
      m.files.find((f) => f.target === 'src/level.acceptance.test.ts').task = '2';
      m.files.find((f) => f.target === 'src/level.ts').task = '2';
    });
    const rel = path.join('docs/plans', 'p-plan.md');
    fs.mkdirSync(path.join(w.root, 'docs/plans'), { recursive: true });
    fs.writeFileSync(path.join(w.root, rel), plan);
    const mp = path.join(w.pack, 'manifest.json');
    const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
    m.plan = rel;
    fs.writeFileSync(mp, JSON.stringify(m, null, 2));
    return w;
  };
  const run = (w, ...args) => {
    try {
      return { code: 0, out: execFileSync('node', [path.join(path.dirname(fileURLToPath(import.meta.url)), 'acceptance.mjs'), ...args], { cwd: w.root, stdio: ['ignore', 'pipe', 'pipe'] }).toString(), err: '' };
    } catch (e) {
      return { code: e.status, out: String(e.stdout), err: String(e.stderr) };
    }
  };
  const plan = '# P\n\n## Task 1. a\n\nPR: 1\n\n## Task 2. b\n\nPR: 2\n\n## Task 3. by eye\n\nPR: 2\n';
  const a = setup(plan);
  const r1 = run(a, 'lay', a.pack, '--pr', '2');
  check('lay --pr 2 lays the PR\'s tasks that have entries, skipping a by-eye task', r1.code === 0 && r1.out.includes('wrote src/level.acceptance.test.ts') && !r1.out.includes('flow.acceptance'), r1.out + r1.err);
  const b = setup(plan);
  const r2 = run(b, 'lay', b.pack, '--pr', '5');
  check('lay --pr n of a PR the plan does not have exits 1, naming n', r2.code === 1 && r2.err.includes('5') && !fs.existsSync(path.join(b.root, 'src/level.ts')), r2.err);
  const c = setup('# P\n\n## Task 3. by eye\n\nPR: 1\n\n## Task 4. b\n\nPR: 2\n');
  const r3 = run(c, 'lay', c.pack, '--pr', '1');
  check('lay --pr n of a PR with no entry lays nothing, says so and exits 0', r3.code === 0 && /nothing/i.test(r3.out + r3.err) && !r3.out.includes('wrote '), r3.out + r3.err);
  const d = setup(plan);
  const r4 = run(d, 'lay', d.pack, '--task', '1');
  check('lay --task lays those tasks', r4.code === 0 && r4.out.includes('wrote e2e/flow.acceptance.spec.ts') && !fs.existsSync(path.join(d.root, 'src/level.ts')), r4.out + r4.err);
  const r5 = run(d, 'lay', d.pack, '--task', '7');
  check('lay --task naming a task with no entry exits 1, naming it', r5.code === 1 && r5.err.includes('7'), r5.err);
  for (const args of [['--pr', '1', '--task', '1'], ['--pr'], ['--task'], ['--pr', '0'], ['--pr', '1.5'], ['--bogus']]) {
    const e = setup(plan);
    const r = run(e, 'lay', e.pack, ...args);
    check(`lay ${args.join(' ')} exits 2 with a usage line naming --pr and --task`, r.code === 2 && r.err.includes('--pr') && r.err.includes('--task') && !fs.existsSync(path.join(e.root, 'src/level.ts')), r.err);
  }
  const f = setup(plan);
  const r6 = run(f, 'lay', f.pack);
  check('lay <pack> alone still lays the whole pack', r6.code === 0 && r6.out.includes('wrote src/level.ts') && r6.out.includes('wrote e2e/flow.acceptance.spec.ts'), r6.out + r6.err);
}

/* packsFor: `laid` is `<dir>:<ids>`, each task once, in manifest order. */
{
  const dir = 'docs/plans/2026-01-01-x-acceptance';
  const manifest = { files: [
    { target: 't/a.acceptance.test.ts', task: '3', kind: 'test' },
    { target: 't/b.acceptance.test.ts', task: '1', kind: 'test' },
    { target: 't/c.acceptance.test.ts', task: '3', kind: 'test' },
  ] };
  const added = (...ps) => ps.map((p) => ({ status: 'A', path: p }));
  const r = packsFor(added('t/c.acceptance.test.ts', 't/b.acceptance.test.ts', 't/a.acceptance.test.ts'), [{ dir, manifest }], () => { throw new Error('none'); });
  check('packsFor: laid is <dir>:<ids>, each task once, in manifest order', r.laid.join('|') === `${dir}:3,1`, JSON.stringify(r.laid));
}
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
