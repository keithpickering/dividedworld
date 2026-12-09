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
import { readPack, layPack } from './acceptance.mjs';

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
  refused('a plan that does not exist is refused', (m) => (m.plan = 'docs/plans/none-plan.md'), 'docs/plans/none-plan.md', 'plan');
  refused('a boundary that is not task to string arrays is refused', (m) => (m.boundary = { 1: 'src/level.ts' }), 'task "1"', 'boundary');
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
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
