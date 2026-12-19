/**
 * Acceptance, Task 1: the record's guard (docs/plans/2026-12-19-scripted-gear-plan.md). Written from the spec alone.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as chk from './check-gear-builds.mjs';

const SCRIPT = fileURLToPath(new URL('./check-gear-builds.mjs', import.meta.url));
const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const MODEL = Buffer.from('a blender file, pretend');

/** A scratch repository-shaped tree. */
function tree(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gear-builds-'));
}
const put = (root: string, rel: string, data: string | Buffer) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data);
};
const rm = (root: string, rel: string) => fs.rmSync(path.join(root, rel), { recursive: true, force: true });
const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const SPEC = { family: 'bucket-hat', params: { radius: 3 }, views: ['front', 'side-left'], default: 'front', worn: 'head' };
const dir = (inst: string, key: string) => `instances/${inst}/ui/gear/${key}`;
const name = (inst: string, key: string) => dir(inst, key);

type Opts = { spec?: unknown; specText?: string; built?: object | null; model?: Buffer | null; views?: object | null; family?: string | null };

/** Lays a good item (or a poisoned one) under a root. */
function item(root: string, inst = 'x', key = 'hat', o: Opts = {}) {
  const d = dir(inst, key);
  const specText = o.specText ?? JSON.stringify(o.spec ?? SPEC, null, 2) + '\n';
  put(root, `${d}/spec.json`, specText);
  const fam = o.family === undefined ? 'bucket-hat' : o.family;
  if (fam) put(root, `instances/${inst}/ui/gear-kit/families/${fam}.py`, '# family\n');
  const model = o.model === undefined ? MODEL : o.model;
  if (model) put(root, `${d}/model.blend`, model);
  if (o.built !== null) {
    put(root, `${d}/built.json`, JSON.stringify({ spec: sha(specText.replace(/\r\n/g, '\n')), model: sha(MODEL), bpy: '4.5.0', ...(o.built ?? {}) }));
  }
  if (o.views !== null) put(root, `${d}/views.json`, JSON.stringify(o.views ?? { views: { front: 'front.webp', 'side-left': 'side-left.webp' }, default: 'front' }));
  return d;
}
const good = () => {
  const r = tree();
  item(r);
  return r;
};
const run = (root: string) => chk.gearBuildFaults(root);
const NAME = name('x', 'hat');
const mentions = (faults: string[], s: string) => faults.some((f) => f.includes(s));
const faultsOf = (root: string) => {
  const r = run(root);
  assert.deepEqual(r.tweaked, [], 'not tweaked');
  return r.faults;
};
/** A single-rule poison: some fault, every fault names the item. */
function expectFault(root: string, extra?: string) {
  const f = faultsOf(root);
  assert.ok(f.length >= 1, 'a fault');
  for (const x of f) assert.ok(x.includes(NAME), `fault names the item: ${x}`);
  if (extra) assert.ok(mentions(f, extra), `a fault contains ${extra}: ${f.join(' | ')}`);
  return f;
}
const specWith = (patch: Record<string, unknown>, drop: string[] = []) => {
  const s: Record<string, unknown> = { ...SPEC, ...patch };
  for (const k of drop) delete s[k];
  return s;
};
const withSpec = (spec: unknown) => {
  const r = tree();
  item(r, 'x', 'hat', { spec });
  return r;
};

test('a good item gives no faults and no tweaked', () => {
  assert.deepEqual(run(good()), { faults: [], tweaked: [] });
});
test('a good item with dress instead of family passes', () => {
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({ dress: { top: 'red', brim: 'blue' } }, ['family']), family: null });
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
});
test('a good spec without worn passes; neck passes', () => {
  assert.deepEqual(run(withSpec(specWith({}, ['worn']))), { faults: [], tweaked: [] });
  assert.deepEqual(run(withSpec(specWith({ worn: 'neck' }))), { faults: [], tweaked: [] });
});
test('a good spec with all five views passes', () => {
  const views = ['front', 'three-quarter-left', 'three-quarter-right', 'side-left', 'side-right'];
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({ views }), views: { views: Object.fromEntries(views.map((v) => [v, `${v}.webp`])), default: 'front' } });
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
});

test('a root with no instances folder gives nothing', () => {
  assert.deepEqual(run(tree()), { faults: [], tweaked: [] });
});
test('an instance with no ui/gear gives nothing', () => {
  const r = tree();
  put(r, 'instances/x/ui/theme.json', '{}');
  fs.mkdirSync(path.join(r, 'instances/y'), { recursive: true });
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
});
test('a hand-made item (neither spec.json nor built.json) is no fault and not tweaked', () => {
  const r = tree();
  put(r, `${dir('x', 'hat')}/model.blend`, MODEL);
  put(r, `${dir('x', 'hat')}/front.webp`, 'x');
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
});
test('a folder that is not a key, and a plain file in ui/gear, are not read', () => {
  const r = tree();
  for (const bad of ['__pycache__', 'Bad_Name', '-x', 'Hat']) {
    put(r, `${dir('x', bad)}/built.json`, 'not json');
    put(r, `${dir('x', bad)}/spec.json`, 'not json');
  }
  put(r, 'instances/x/ui/gear/notes.txt', 'hello');
  put(r, 'instances/x/ui/gear/hat', 'a plain file named like a key');
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
});
test('a hyphenated key is read', () => {
  const r = tree();
  item(r, 'x', 'bucket-hat', { built: null });
  const f = run(r).faults;
  assert.ok(f.length >= 1 && f.every((x) => x.includes(name('x', 'bucket-hat'))));
});

test('built.json with no spec.json is a fault naming the item', () => {
  const r = tree();
  put(r, `${dir('x', 'hat')}/built.json`, JSON.stringify({ spec: sha('x'), model: sha('y'), bpy: '4' }));
  expectFault(r, 'built.json');
  assert.ok(mentions(run(r).faults, 'spec.json'));
});

test('spec.json that is not JSON is a fault naming spec.json, and nothing else is reported for the item', () => {
  const r = tree();
  item(r, 'x', 'hat', { specText: '{ nope', built: null, model: null, views: null });
  const f = expectFault(r, 'spec.json');
  assert.equal(f.length, 1, f.join(' | '));
});
test('nothing past an unreadable spec.json is checked, even with built.json garbage', () => {
  const r = tree();
  item(r, 'x', 'hat', { specText: '[1,2]', built: null, model: null, views: null });
  put(r, `${dir('x', 'hat')}/built.json`, 'garbage');
  const f = expectFault(r, 'spec.json');
  assert.equal(f.length, 1, f.join(' | '));
  assert.ok(!mentions(f, 'built.json'));
});
test('spec.json that is JSON but not an object is a fault', () => {
  for (const t of ['[]', '"s"', '3', 'null', 'true']) {
    const r = tree();
    item(r, 'x', 'hat', { specText: t });
    expectFault(r, 'spec.json');
  }
});
test('spec.json over 4096 bytes is a fault naming spec.json; 4096 exactly is not', () => {
  const mk = (n: number) => {
    const base = JSON.stringify({ ...SPEC, params: { pad: '' } });
    const pad = n - Buffer.byteLength(base);
    return JSON.stringify({ ...SPEC, params: { pad: 'a'.repeat(pad) } });
  };
  const over = mk(4097);
  assert.equal(Buffer.byteLength(over), 4097);
  const r = tree();
  item(r, 'x', 'hat', { specText: over });
  expectFault(r, 'spec.json');
  const ok = mk(4096);
  assert.equal(Buffer.byteLength(ok), 4096);
  const r2 = tree();
  item(r2, 'x', 'hat', { specText: ok });
  assert.deepEqual(run(r2), { faults: [], tweaked: [] });
});

test('both family and dress is a fault', () => {
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({ dress: { a: 'b' } }) });
  expectFault(r);
});
test('neither family nor dress is a fault', () => {
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({}, ['family']), family: null });
  expectFault(r);
});
test('family that is not a non-empty string is a fault', () => {
  for (const family of ['', 3, null, ['bucket-hat'], {}]) expectFault(withSpec(specWith({ family })));
});
test('family with no families/<f>.py file is a fault naming the family', () => {
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({ family: 'ghost-family' }), family: null });
  expectFault(r, 'ghost-family');
});
test('a family file in another instance does not satisfy this instance', () => {
  const r = tree();
  item(r, 'x', 'hat', { family: null });
  put(r, 'instances/y/ui/gear-kit/families/bucket-hat.py', '#');
  expectFault(r, 'bucket-hat');
});
test('dress that is not a non-empty object of non-empty strings is a fault', () => {
  const bad: unknown[] = [{}, [], ['a'], 'red', 3, null, { a: '' }, { a: 3 }, { a: 'ok', b: null }, { a: 'ok', b: {} }];
  for (const dress of bad) {
    const r = tree();
    item(r, 'x', 'hat', { spec: specWith({ dress }, ['family']), family: null });
    expectFault(r);
  }
});

test('views that is not a non-empty array of distinct known names is a fault', () => {
  for (const views of [[], 'front', {}, null, 3]) expectFault(withSpec(specWith({ views, default: 'front' })));
});
test('a views entry that is not a known name is a fault naming the entry', () => {
  expectFault(withSpec(specWith({ views: ['front', 'upside-down'] })), 'upside-down');
});
test('a views entry that is not a string is a fault', () => {
  expectFault(withSpec(specWith({ views: ['front', 7] })));
});
test('views with a repeated name is a fault', () => {
  expectFault(withSpec(specWith({ views: ['front', 'front'] })));
});
test('default that is not one of views is a fault', () => {
  expectFault(withSpec(specWith({ default: 'side-right' })));
  expectFault(withSpec(specWith({ default: 'nonsense' })));
  expectFault(withSpec(specWith({ default: 3 })));
  expectFault(withSpec(specWith({}, ['default'])));
});
test('worn present and not head or neck is a fault', () => {
  for (const worn of ['hand', '', 3, null, 'Head']) expectFault(withSpec(specWith({ worn })));
});

test('a good spec with no built.json is a fault: not built', () => {
  const r = tree();
  item(r, 'x', 'hat', { built: null });
  expectFault(r);
  assert.ok(mentions(run(r).faults, 'built'));
});

test('built.json that is not JSON or not an object is a fault naming built.json', () => {
  for (const t of ['{ nope', '[]', '"s"', 'null', '3']) {
    const r = good();
    put(r, `${dir('x', 'hat')}/built.json`, t);
    expectFault(r, 'built.json');
  }
});
test('built.json spec or model that is not 64 lowercase hex digits is a fault naming built.json', () => {
  const h = sha('whatever');
  const bad: unknown[] = ['', 'abc', h.toUpperCase(), h.slice(1), h + '0', 7, null, 'g'.repeat(64)];
  for (const key of ['spec', 'model']) {
    for (const v of bad) {
      const r = tree();
      item(r, 'x', 'hat', { built: { [key]: v } });
      expectFault(r, 'built.json');
    }
  }
});
test('built.json bpy that is not a non-empty string is a fault naming built.json', () => {
  for (const bpy of ['', 4, null, ['4.5']]) {
    const r = tree();
    item(r, 'x', 'hat', { built: { bpy } });
    expectFault(r, 'built.json');
  }
  const r = tree();
  item(r, 'x', 'hat');
  rm(r, `${dir('x', 'hat')}/built.json`);
  put(r, `${dir('x', 'hat')}/built.json`, JSON.stringify({ spec: sha(read(r, `${dir('x', 'hat')}/spec.json`)), model: sha(MODEL) }));
  expectFault(r, 'built.json');
});
test('a built.json spec hash that is not the spec.json text hash is a fault: changed since built', () => {
  const r = tree();
  item(r, 'x', 'hat', { built: { spec: sha('something else') } });
  expectFault(r, 'spec.json');
});
test('editing spec.json after the build is a fault', () => {
  const r = good();
  const f = `${dir('x', 'hat')}/spec.json`;
  put(r, f, read(r, f).replace('"head"', '"neck"'));
  expectFault(r, 'spec.json');
});
test('a spec.json with CRLF whose LF form was hashed passes; a hash of the CRLF bytes does not', () => {
  const lf = JSON.stringify(SPEC, null, 2) + '\n';
  const crlf = lf.replace(/\n/g, '\r\n');
  const r = tree();
  item(r, 'x', 'hat', { specText: crlf, built: { spec: sha(lf) } });
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
  const r2 = tree();
  item(r2, 'x', 'hat', { specText: crlf, built: { spec: sha(crlf) } });
  expectFault(r2, 'spec.json');
});
test('the spec hash is of lowercase hex; an uppercase-hex hash is a fault', () => {
  const r = tree();
  const text = JSON.stringify(SPEC) + '\n';
  item(r, 'x', 'hat', { specText: text, built: { spec: sha(text).toUpperCase() } });
  expectFault(r, 'built.json');
});

test('no model.blend is a fault: no model', () => {
  const r = tree();
  item(r, 'x', 'hat', { model: null });
  expectFault(r, 'model');
});
test('a model.blend with another hash is tweaked, not a fault', () => {
  const r = tree();
  item(r, 'x', 'hat', { model: Buffer.from('hand tweaked') });
  assert.deepEqual(run(r), { faults: [], tweaked: [NAME] });
});

test('no views.json is a fault: not rendered', () => {
  const r = tree();
  item(r, 'x', 'hat', { views: null });
  expectFault(r);
  assert.ok(mentions(run(r).faults, 'views.json') || mentions(run(r).faults, 'render'));
});
test('views.json whose views keys differ from spec views is a fault', () => {
  for (const keys of [['front'], ['front', 'side-left', 'side-right'], ['front', 'side-right'], []]) {
    const r = tree();
    item(r, 'x', 'hat', { views: { views: Object.fromEntries(keys.map((k) => [k, `${k}.webp`])), default: 'front' } });
    expectFault(r);
  }
});
test('views.json keys are compared as a set: order does not matter', () => {
  const r = tree();
  item(r, 'x', 'hat', { views: { views: { 'side-left': 'a.webp', front: 'b.webp' }, default: 'front' } });
  assert.deepEqual(run(r), { faults: [], tweaked: [] });
});
test('views.json whose default is not the spec default is a fault', () => {
  const r = tree();
  item(r, 'x', 'hat', { views: { views: { front: 'a', 'side-left': 'b' }, default: 'side-left' } });
  expectFault(r);
});

test('every rule of an item is reported, not only the first', () => {
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({ family: 'ghost', worn: 'hand', default: 'side-right' }), family: null, built: { bpy: '' }, model: null, views: { views: { front: 'a' }, default: 'front' } });
  const f = expectFault(r);
  assert.ok(f.length >= 5, `several faults: ${f.join(' | ')}`);
  assert.ok(mentions(f, 'ghost'));
});
test('a bad spec still gets its build record checked (all rules, not first)', () => {
  const r = tree();
  item(r, 'x', 'hat', { spec: specWith({ worn: 'hand' }), built: null, views: null });
  const f = expectFault(r);
  assert.ok(f.length >= 3, f.join(' | '));
});
test('a fault in one item does not hide another item\'s fault', () => {
  const r = tree();
  item(r, 'x', 'hat', { built: null });
  item(r, 'x', 'cape', { views: null });
  const f = run(r).faults;
  assert.ok(mentions(f, name('x', 'hat')) && mentions(f, name('x', 'cape')));
});
test('every fault names an item as instances/<instance>/ui/gear/<key>', () => {
  const r = tree();
  item(r, 'x', 'hat', { built: null });
  item(r, 'y', 'cape', { model: null });
  const f = run(r).faults;
  for (const x of f) assert.match(x, /instances\/(x\/ui\/gear\/hat|y\/ui\/gear\/cape)/u);
});
test('two instances are both read', () => {
  const r = tree();
  item(r, 'x', 'hat');
  item(r, 'y', 'hat', { built: null });
  const f = run(r).faults;
  assert.ok(f.length >= 1);
  assert.ok(f.every((x) => x.includes(name('y', 'hat'))));
  assert.ok(!mentions(f, name('x', 'hat')));
});
test('the same key under two instances is judged apart, by each instance\'s own families', () => {
  const r = tree();
  item(r, 'x', 'hat');
  item(r, 'y', 'hat', { family: null });
  put(r, 'instances/y/ui/gear-kit/families/other.py', '#');
  const f = run(r).faults;
  assert.ok(f.length >= 1 && f.every((x) => x.includes(name('y', 'hat'))));
});

test('tweaked is sorted and holds the item names; tweaked items are no faults', () => {
  const r = tree();
  for (const [i, k] of [['y', 'cape'], ['x', 'scarf'], ['x', 'hat'], ['y', 'bow']]) item(r, i, k, { model: Buffer.from(`hand ${i}${k}`) });
  item(r, 'x', 'fine');
  assert.deepEqual(run(r), { faults: [], tweaked: [name('x', 'hat'), name('x', 'scarf'), name('y', 'bow'), name('y', 'cape')] });
});
test('a tweaked item that also has a real fault is both', () => {
  const r = tree();
  item(r, 'x', 'hat', { model: Buffer.from('hand'), views: null });
  const res = run(r);
  assert.deepEqual(res.tweaked, [NAME]);
  assert.ok(res.faults.length >= 1 && res.faults.every((x) => x.includes(NAME)));
});

test('the function reads only under the root it is handed', () => {
  const outer = tree();
  item(outer, 'x', 'hat', { built: null });
  const inner = path.join(outer, 'nested');
  fs.mkdirSync(inner);
  assert.deepEqual(run(inner), { faults: [], tweaked: [] });
  const other = tree();
  item(other, 'x', 'hat');
  assert.deepEqual(run(other), { faults: [], tweaked: [] });
});
test('the function does not change the tree', () => {
  const r = tree();
  item(r, 'x', 'hat', { built: null, model: Buffer.from('z') });
  const snap = () => fs.readdirSync(r, { recursive: true }).map(String).sort().join('\n');
  const before = snap();
  run(r);
  assert.equal(snap(), before);
});

const cmd = (root: string) => spawnSync(process.execPath, [SCRIPT, '--root', root], { encoding: 'utf8' });
test('the command exits 0 and prints nothing about faults on a good tree', () => {
  const p = cmd(good());
  assert.equal(p.status, 0, p.stdout + p.stderr);
});
test('the command exits 0 on a root with no instances', () => {
  assert.equal(cmd(tree()).status, 0);
});
test('the command exits 1 and prints each fault when there is any', () => {
  const r = tree();
  item(r, 'x', 'hat', { built: null });
  item(r, 'x', 'cape', { views: null });
  const p = cmd(r);
  assert.equal(p.status, 1, p.stdout + p.stderr);
  const out = p.stdout + p.stderr;
  assert.ok(out.includes(name('x', 'hat')) && out.includes(name('x', 'cape')));
  for (const f of run(r).faults) assert.ok(out.includes(f), `prints the fault: ${f}`);
});
test('the command exits 0 and names each tweaked item', () => {
  const r = tree();
  item(r, 'x', 'hat', { model: Buffer.from('hand') });
  item(r, 'y', 'cape', { model: Buffer.from('hand2') });
  item(r, 'x', 'fine');
  const p = cmd(r);
  assert.equal(p.status, 0, p.stdout + p.stderr);
  assert.ok(p.stdout.includes(name('x', 'hat')) && p.stdout.includes(name('y', 'cape')));
  assert.ok(!p.stdout.includes(name('x', 'fine')));
});
test('the exit code is 0 exactly when faults is empty', () => {
  const cases: Array<(r: string) => void> = [
    () => {},
    (r) => item(r, 'x', 'hat'),
    (r) => item(r, 'x', 'hat', { model: Buffer.from('t') }),
    (r) => item(r, 'x', 'hat', { built: null }),
    (r) => item(r, 'x', 'hat', { specText: 'nope' }),
    (r) => put(r, `${dir('x', 'hat')}/built.json`, '{}'),
  ];
  for (const mk of cases) {
    const r = tree();
    mk(r);
    assert.equal(cmd(r).status === 0, run(r).faults.length === 0);
  }
});
test('the command reads the default root (the repository) when given no --root, and exits 0 or 1 only', () => {
  const p = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.ok(p.status === 0 || p.status === 1, `status ${p.status}: ${p.stderr}`);
});
