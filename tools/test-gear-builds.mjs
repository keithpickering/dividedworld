/**
 * Tests for the guard in tools/check-gear-builds.mjs.
 *
 *   node tools/test-gear-builds.mjs
 *
 * The guard holds the record of a built gear item (instances/<name>/ui/gear/<key>/,
 * docs/plans/2026-12-19-scripted-gear-design.md, section 6, and docs/plans/2026-12-19-scripted-gear-plan.md, Task 1):
 * a spec.json that is unreadable or wrong, a built.json that is missing, malformed or older than its spec, a missing
 * model or views.json, and renders that disagree with the spec all fail; a model changed by hand is listed and never
 * failed. This reads no file in the repository: each case writes a repository-shaped scratch folder in os.tmpdir() and
 * runs the check over it through its function and through the command, whose exit code is what the build reads.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gearBuildFaults } from './check-gear-builds.mjs';

const tools = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(tools, 'check-gear-builds.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gear-builds-test-'));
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
  return Boolean(condition);
}

const sha = (b) => createHash('sha256').update(b).digest('hex');
const MODEL = Buffer.from('BLENDER-v405 pretend');
const FRONT = 'instances/demo/ui/gear/demo-cap';
const SPEC = { family: 'demo-family', params: { radius: 3 }, views: ['front', 'side-left'], default: 'front', worn: 'head' };
/** The clean spec with `patch` over it and the keys of `drop` taken out. */
const spec = (patch = {}, drop = []) => {
  const s = { ...SPEC, ...patch };
  for (const k of drop) delete s[k];
  return s;
};
const dressed = (dress) => spec({ dress }, ['family']);
const VIEWS_JSON = (names = ['front', 'side-left'], def = 'front') => ({ default: def, views: Object.fromEntries(names.map((n) => [n, {}])) });

let n = 0;
const scratch = () => {
  const dir = path.join(root, `r${n++}`);
  fs.mkdirSync(dir);
  return dir;
};
const put = (dir, rel, body) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
};
/** Writes one more file into a tree and hands the tree back. */
const also = (dir, rel, body = '# family\n') => {
  put(dir, rel, body);
  return dir;
};
/**
 * One item of a scratch tree, clean unless an option poisons it. `spec` is an object (or `specText` the exact text);
 * `built` is merged over the true record, a string is written as it is, null writes none; `model`, `views` null write
 * none; `family` null writes no family file.
 */
function item(dir, { inst = 'demo', key = 'demo-cap', spec: s = SPEC, specText = undefined, built = {}, model = MODEL, views = VIEWS_JSON(), family = 'demo-family' } = {}) {
  const at = `instances/${inst}/ui/gear/${key}`;
  const text = specText === undefined ? JSON.stringify(s, null, 2) + '\n' : specText;
  if (text !== null) put(dir, `${at}/spec.json`, text);
  if (family !== null) put(dir, `instances/${inst}/ui/gear-kit/families/${family}.py`, '# family\n');
  if (model !== null) put(dir, `${at}/model.blend`, model);
  if (built !== null) {
    const record = { spec: sha((text ?? '').replace(/\r\n/g, '\n')), model: sha(MODEL), bpy: '4.5.0' };
    put(dir, `${at}/built.json`, typeof built === 'string' ? built : JSON.stringify({ ...record, ...built }));
  }
  if (views !== null) put(dir, `${at}/views.json`, typeof views === 'string' ? views : JSON.stringify(views));
  return dir;
}
const tree = (o) => item(scratch(), o);
/** The function's answer; a throw is an answer no case expects, so it fails that case and the rest still run. */
const read = (dir) => {
  try {
    return gearBuildFaults(dir);
  } catch (e) {
    return { faults: [`threw: ${e.message}`], tweaked: [] };
  }
};
const run = (dir) => spawnSync(process.execPath, [script, '--root', dir], { encoding: 'utf8' });

/**
 * One poison of the clean item: the function gives exactly `count` faults, each naming the item and one of them
 * matching `want`, and the command exits 1 printing every one as the function returned it.
 */
function red(name, o, want, { count = 1, tweaked = [], dir = tree(o), item: at = FRONT } = {}) {
  const got = read(dir);
  check(
    name,
    got.faults.length === count && got.faults.every((f) => f.startsWith(`${at}: `)) && got.faults.some((f) => want.test(f)) && JSON.stringify(got.tweaked) === JSON.stringify(tweaked),
    JSON.stringify(got),
  );
  const c = run(dir);
  check(`  and the command exits 1 printing it (${name})`, c.status === 1 && got.faults.every((f) => c.stderr.includes(f)), `${c.status} ${c.stderr}`);
}
/** A tree with no fault, whose tweaked items are `tweaked`; the command exits 0 and gives a note for each. */
function green(name, o, { tweaked = [], dir = tree(o) } = {}) {
  const got = read(dir);
  check(name, got.faults.length === 0 && JSON.stringify(got.tweaked) === JSON.stringify(tweaked), JSON.stringify(got));
  const c = run(dir);
  const notes = c.stdout.split('\n').filter((l) => /changed by hand since its build.*not a fault/.test(l));
  check(
    `  and the command exits 0 with ${tweaked.length} note(s) (${name})`,
    c.status === 0 && notes.length === tweaked.length && tweaked.every((t, i) => notes[i].includes(`${t}: `)),
    `${c.status} ${c.stdout}${c.stderr}`,
  );
}

/** A spec.json of exactly `bytes` bytes, padded with a two-byte character so bytes and characters differ. */
function sized(bytes) {
  const room = bytes - Buffer.byteLength(JSON.stringify(spec({ params: { pad: '' } })));
  const text = JSON.stringify(spec({ params: { pad: 'é'.repeat(Math.floor(room / 2)) + 'a'.repeat(room % 2) } }));
  if (Buffer.byteLength(text) !== bytes) throw new Error(`sized(${bytes}) made ${Buffer.byteLength(text)}`);
  return text;
}
const LF = JSON.stringify(SPEC, null, 2) + '\n';
const CRLF = LF.replace(/\n/g, '\r\n');
const HAND = Buffer.from(MODEL);
HAND[0] ^= 1;

try {
  /* ---- clean trees ---- */
  green('a good item has no fault', {});
  green('a dressed item with no worn passes', { spec: spec({ dress: { top: 'red' } }, ['family', 'worn']), family: null });
  green('worn: "neck" passes', { spec: spec({ worn: 'neck' }) });
  {
    const views = ['front', 'three-quarter-left', 'three-quarter-right', 'side-left', 'side-right'];
    green('all five views pass, listed in another order in views.json', { spec: spec({ views }), views: VIEWS_JSON([...views].reverse()) });
  }
  green('a root with no instances has nothing', null, { dir: scratch() });
  {
    const dir = scratch();
    put(dir, 'instances/demo/ui/theme.json', '{}');
    put(dir, 'instances/other/ui/gear', 'a file where the folder would be');
    put(dir, 'instances/README.md', 'a plain file in instances/');
    green('instances with no ui/gear folder have nothing', null, { dir });
  }
  {
    const dir = scratch();
    for (const bad of ['__pycache__', '.cache', 'Demo_Cap', '-cap']) put(dir, `instances/demo/ui/gear/${bad}/built.json`, 'not json');
    put(dir, 'instances/demo/ui/gear/notes', 'a plain file named as a key could be');
    put(dir, 'instances/demo/ui/gear/README.md', 'notes');
    green('a folder that is no key (__pycache__) and a plain file in ui/gear are not read', null, { dir });
  }
  {
    const dir = scratch();
    put(dir, `${FRONT}/model.blend`, HAND);
    put(dir, `${FRONT}/front.webp`, 'x');
    green('a hand-made item (no spec.json, no built.json) is no fault and not tweaked', null, { dir });
  }

  /* ---- spec.json and built.json's presence ---- */
  red('built.json alone', null, /built\.json.*no spec\.json/, { dir: item(scratch(), { specText: null }) });
  red('built.json and no spec.json still has its record read', null, /built\.json.*not JSON/, { dir: item(scratch(), { specText: null, built: '{' }), count: 2 });
  red('a spec.json that is not JSON is the only fault', { specText: '{ nope\n', built: 'junk', model: null, views: null }, /spec\.json is not JSON/);
  for (const t of ['[]', 'null', '"s"', '3']) red(`a spec.json that is ${t}`, { specText: t, built: null, model: null, views: null }, /spec\.json is not a JSON object/);
  red('a spec.json of 4097 bytes is the only fault', { specText: sized(4097), built: null, model: null, views: null }, /spec\.json is 4097 bytes/);
  green('a spec.json of 4096 bytes passes', { specText: sized(4096) });

  /* ---- family and dress ---- */
  red('both family and dress', { spec: spec({ dress: { a: 'b' } }) }, /exactly one of family and dress/);
  red('neither family nor dress', { spec: spec({}, ['family']) }, /exactly one of family and dress/);
  for (const family of ['', 3, null]) red(`family ${JSON.stringify(family)}`, { spec: spec({ family }) }, /family must be a non-empty string/);
  red('a family named with no family file', { spec: spec({ family: 'ghost' }) }, /family "ghost" has no file/);
  red('a family named constructor with no file', { spec: spec({ family: 'constructor' }) }, /family "constructor" has no file/);
  red('a family file under another instance only', null, /family "demo-family" has no file/, {
    dir: also(tree({ family: null }), 'instances/other/ui/gear-kit/families/demo-family.py'),
  });
  red('a family that is a path out of families/, to a file that is there', null, /has no file/, {
    dir: also(tree({ spec: spec({ family: '../outside' }) }), 'instances/demo/ui/gear-kit/outside.py'),
  });
  red('a family that is a folder, not a file', null, /family "folder" has no file/, {
    dir: also(tree({ spec: spec({ family: 'folder' }) }), 'instances/demo/ui/gear-kit/families/folder.py/x'),
  });
  red('families/ that is a plain file, not a folder', null, /family "demo-family" has no file/, {
    dir: also(tree({ family: null }), 'instances/demo/ui/gear-kit/families'),
  });
  red('a family too long to be a file name', { spec: spec({ family: 'f'.repeat(600) }) }, /has no file/);
  for (const dress of [{}, [], ['a'], 'red', null, { a: '' }, { a: 'ok', b: 3 }]) {
    red(`dress ${JSON.stringify(dress)}`, { spec: dressed(dress) }, /dress must be a non-empty object/);
  }

  /* ---- views, default and worn ---- */
  red('views naming back', { spec: spec({ views: ['front', 'back'] }), views: VIEWS_JSON(['front', 'back']) }, /views names "back"/);
  red('views naming constructor', { spec: spec({ views: ['front', 'constructor'] }), views: VIEWS_JSON(['front', 'constructor']) }, /views names "constructor"/);
  red('views with a number in it', { spec: spec({ views: ['front', 7] }), views: VIEWS_JSON(['front', '7']) }, /views names 7/, { count: 2 });
  red('a repeated view', { spec: spec({ views: ['front', 'front'] }), views: VIEWS_JSON(['front']) }, /views repeats "front"/);
  red('views that is empty', { spec: spec({ views: [] }), views: VIEWS_JSON([]) }, /views must be a non-empty array/, { count: 2 });
  red('views that is not an array', { spec: spec({ views: 'front' }) }, /views must be a non-empty array/, { count: 3 });
  red('a default outside views', { spec: spec({ default: 'side-right' }), views: VIEWS_JSON(undefined, 'side-right') }, /default is not one of its views/);
  red('no default at all', { spec: spec({}, ['default']), views: { views: VIEWS_JSON().views } }, /default is not one of its views/);
  for (const worn of ['feet', null, '']) red(`worn: ${JSON.stringify(worn)}`, { spec: spec({ worn }) }, /worn, when there, must be "head" or "neck"/);

  /* ---- built.json ---- */
  red('a good spec with no built.json', { built: null }, /is not built/);
  red('a built.json that is not JSON', { built: '{ nope' }, /built\.json is not JSON/);
  for (const t of ['[]', 'null', '"s"']) red(`a built.json that is ${t}`, { built: t }, /built\.json is not a JSON object/);
  for (const k of ['spec', 'model']) {
    for (const [what, v] of [['uppercase', sha(LF).toUpperCase()], ['short', 'a'.repeat(63)], ['long', 'a'.repeat(65)], ['not hex', 'g'.repeat(64)], ['in an array', [sha(LF)]]]) {
      red(`a ${k} hash that is ${what} is a malformed built.json`, { built: { [k]: v } }, new RegExp(`built\\.json's ${k} must be 64 lowercase hex digits`));
    }
  }
  for (const bpy of ['', 4, null]) red(`bpy ${JSON.stringify(bpy)}`, { built: { bpy } }, /built\.json's bpy must be a non-empty string/);
  red('a spec edited by one byte after its built.json', null, /spec\.json changed since it was built/, {
    dir: also(tree({}), `${FRONT}/spec.json`, LF.replace('3', '4')),
  });
  green('a spec saved with CRLF line endings whose LF form matches', { specText: CRLF, built: { spec: sha(LF) } });
  red('a record of the raw CRLF bytes does not match', { specText: CRLF, built: { spec: sha(CRLF) } }, /spec\.json changed since it was built/);
  red('a stale spec beside a bad bpy gives both faults', { built: { spec: sha('old'), bpy: '' } }, /changed since/, { count: 2 });

  /* ---- the model and the renders ---- */
  red('no model.blend', { model: null }, /has no model/);
  green('a model changed by one byte is tweaked, and passes', { model: HAND }, { tweaked: [FRONT] });
  red('no views.json', { views: null }, /not rendered.*no views\.json/);
  red('a views.json with one view fewer than the spec', { views: VIEWS_JSON(['front']) }, /renders disagree.*views\.json's views/);
  red('a views.json with one view more', { views: VIEWS_JSON(['front', 'side-left', 'side-right']) }, /renders disagree.*views\.json's views/);
  red('a views.json with another default', { views: VIEWS_JSON(undefined, 'side-left') }, /renders disagree.*views\.json's default is "side-left".*"front".*render it again/);
  red('a views.json that is not JSON', { views: '{' }, /renders disagree.*views\.json is not JSON/);
  red('a views.json with no views', { views: { default: 'front' } }, /renders disagree.*\(none\).*\(front, side-left\).*render it again/);
  red('a views.json with views: null', { views: { default: 'front', views: null } }, /renders disagree.*views\.json's views/);
  red('views that is a number is read as no views, and does not throw', { spec: spec({ views: 5 }) }, /spec\.json's views must be/, { count: 3 });
  red('a views.json whose views is an array', { views: { default: 'front', views: ['front', 'side-left'] } }, /renders disagree.*views\.json's views/);

  /* ---- tweaked beside faults ---- */
  red('a tweaked item with a fault is in both lists', { model: HAND, views: null }, /not rendered/, { tweaked: [FRONT] });
  red('a hand-changed model under a malformed built.json is not tweaked', { model: HAND, built: { bpy: '' } }, /bpy/);
  red('every fault of one item is reported', { spec: spec({ family: 'ghost', worn: 'hand', default: 'side-right' }), built: { bpy: '' }, model: null, views: VIEWS_JSON(['front'], 'side-right') }, /ghost/, {
    count: 6,
  });
  red('a spec with faults and no built.json still says not built', { spec: spec({ worn: 'hand' }), built: null, views: null }, /is not built/, { count: 3 });

  /* ---- more than one item ---- */
  {
    const dir = item(tree({}), { inst: 'other', family: null });
    red('two instances are read, each against its own families', null, /family "demo-family" has no file in instances\/other\//, { dir, item: 'instances/other/ui/gear/demo-cap' });
  }
  {
    const dir = scratch();
    for (const [inst, key] of [['b', 'cap'], ['a', 'cap'], ['a', 'bow'], ['a-b', 'cap']]) item(dir, { inst, key, model: HAND });
    item(dir, { inst: 'a', key: 'fine' });
    green('tweaked items are sorted by name', null, {
      dir,
      tweaked: ['instances/a-b/ui/gear/cap', 'instances/a/ui/gear/bow', 'instances/a/ui/gear/cap', 'instances/b/ui/gear/cap'],
    });
  }

  /* ---- the default root: a copy of the command in a scratch tree reads that tree ---- */
  {
    const dir = tree({ built: null });
    for (const f of ['check-gear-builds.mjs', 'art-files.mjs']) put(dir, `tools/${f}`, fs.readFileSync(path.join(tools, f)));
    const c = spawnSync(process.execPath, [path.join(dir, 'tools/check-gear-builds.mjs')], { cwd: root, encoding: 'utf8' });
    check('the command with no --root reads the repository it is in', c.status === 1 && c.stderr.includes(`${FRONT}: is not built`), `${c.status} ${c.stdout}${c.stderr}`);
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n  gear builds: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-gear-builds: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
