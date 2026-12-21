/**
 * Acceptance tests for build-time flags (Task 5): `flags`, `WHERES`, `engineFlags`, `whereOf`, `WHERE`, `whereOfEnv` and
 * `checkFlags` (and its command) on scratch roots holding registries and plans.
 * Boundary: engine/flags.ts, engine/ui/where.ts, supabase/functions/_shared/where.ts, tools/check-flags.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { WHERES, engineFlags, flags } from '../engine/flags.ts';
import { WHERE, whereOf } from '../engine/ui/where.ts';
import { whereOfEnv } from '../supabase/functions/_shared/where.ts';
import { checkFlags } from './check-flags.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const PLAN = 'docs/plans/2026-12-18-x-plan.md';
const any = (x: unknown) => x as any;

/* ---- flags ---- */

test('flags: names are sorted in JavaScript string order, and the registry is frozen', () => {
  const r = flags({ beta: { plan: PLAN }, 'alpha-2': { plan: PLAN }, alpha: { plan: PLAN }, a1: { plan: PLAN } });
  assert.deepEqual([...r.names], ['a1', 'alpha', 'alpha-2', 'beta']);
  assert.ok(Object.isFrozen(r));
});

test('flags: planOf gives a flag\'s plan', () => {
  const r = flags({ a: { plan: PLAN }, b: { plan: 'docs/plans/2026-11-02-other-thing-plan.md' } });
  assert.equal(r.planOf('a'), PLAN);
  assert.equal(r.planOf('b'), 'docs/plans/2026-11-02-other-thing-plan.md');
});

test('flags: lit is true exactly when where is dev', () => {
  const r = flags({ a: { plan: PLAN } });
  assert.equal(r.lit('a', 'dev'), true);
  assert.equal(r.lit('a', 'deployed'), false);
});

test('flags: a name that is not lowercase words joined by single hyphens throws an Error holding the name', () => {
  for (const name of ['Bad', '1a', 'a--b', 'a-', '-a', 'a_b', 'a b', 'aB', 'a.b']) {
    assert.throws(() => flags(any({ [name]: { plan: PLAN } })), (e: Error) => e instanceof Error && e.message.includes(name), name);
  }
  assert.doesNotThrow(() => flags({ a: { plan: PLAN }, 'a1-b2-c': { plan: PLAN } }));
});

test('flags: a plan that is not docs/plans/YYYY-MM-DD-<slug>-plan.md throws an Error holding the name and the plan', () => {
  const bad = ['docs/plans/x.md', 'docs/plans/2026-12-18-x-design.md', 'docs/plans/2026-12-18-X-plan.md', 'plans/2026-12-18-x-plan.md', 'docs/plans/2026-12-18--plan.md', 'docs/plans/2026-12-1-x-plan.md', 'docs/plans/2026-12-18-x-plan.md.bak', '/docs/plans/2026-12-18-x-plan.md', ''];
  for (const plan of bad) {
    assert.throws(() => flags(any({ thing: { plan } })), (e: Error) => e instanceof Error && e.message.includes('thing') && e.message.includes(plan), JSON.stringify(plan));
  }
});

test('flags: lit or planOf given a name the registry lacks throws an Error holding the name', () => {
  const r = any(flags({ a: { plan: PLAN } }));
  assert.throws(() => r.lit('missing', 'dev'), (e: Error) => e instanceof Error && e.message.includes('missing'));
  assert.throws(() => r.planOf('missing'), (e: Error) => e instanceof Error && e.message.includes('missing'));
});

test('flags: lit given a where other than the two throws', () => {
  const r = any(flags({ a: { plan: PLAN } }));
  for (const where of ['prod', 'DEV', '', undefined, null, 1]) assert.throws(() => r.lit('a', where), Error, String(where));
});

/* ---- Where, engineFlags ---- */

test('WHERES is the frozen array deployed, dev', () => {
  assert.deepEqual([...WHERES], ['deployed', 'dev']);
  assert.ok(Object.isFrozen(WHERES));
});

test('engineFlags is a frozen registry: each name it holds is dark when deployed and lit in dev, and a name it does not hold throws', () => {
  assert.ok(Object.isFrozen(engineFlags));
  for (const name of engineFlags.names) {
    assert.equal(engineFlags.lit(name, 'deployed'), false);
    assert.equal(engineFlags.lit(name, 'dev'), true);
  }
  assert.throws(() => any(engineFlags).lit('anything', 'dev'), Error);
});

/* ---- whereOf, WHERE ---- */

test('whereOf: dev exactly when there is no env or MODE is development, test or e2e; deployed otherwise, whatever PROD says', () => {
  assert.equal(whereOf(undefined), 'dev');
  assert.equal(whereOf({ MODE: 'development' }), 'dev');
  assert.equal(whereOf({ PROD: false, MODE: 'development' }), 'dev');
  assert.equal(whereOf({ PROD: true, MODE: 'development' }), 'dev');
  assert.equal(whereOf({ PROD: false, MODE: 'test' }), 'dev');
  assert.equal(whereOf({ PROD: true, MODE: 'e2e' }), 'dev');
  assert.equal(whereOf({ MODE: 'e2e' }), 'dev');
  assert.equal(whereOf({ PROD: true }), 'deployed');
  assert.equal(whereOf({ PROD: true, MODE: 'production' }), 'deployed');
  assert.equal(whereOf({ PROD: false, MODE: 'production' }), 'deployed');
  assert.equal(whereOf({ MODE: 'production' }), 'deployed');
  assert.equal(whereOf({ PROD: false }), 'deployed');
  assert.equal(whereOf({}), 'deployed');
  assert.equal(whereOf({ MODE: 'staging' }), 'deployed');
  assert.equal(whereOf({ MODE: 'Development' }), 'deployed');
  assert.equal(whereOf({ MODE: 'e2e ' }), 'deployed');
  assert.equal(whereOf(any({ MODE: 1 })), 'deployed');
});

test('WHERE is whereOf of import.meta.env, and loading the module under Node does not throw', () => {
  assert.equal(any(import.meta).env, undefined);
  assert.equal(WHERE, whereOf(any(import.meta).env));
  assert.equal(WHERE, 'dev');
});

/* ---- whereOfEnv ---- */

test('whereOfEnv: dev exactly when KAYFABB_WHERE is dev; every other value, and none, is deployed', () => {
  const asked: string[] = [];
  const get = (value: string | undefined) => (key: string) => { asked.push(key); return key === 'KAYFABB_WHERE' ? value : 'dev'; };
  assert.equal(whereOfEnv(get('dev')), 'dev');
  assert.ok(asked.every((k) => k === 'KAYFABB_WHERE'), asked.join());
  for (const value of ['deployed', '', 'DEV', 'Dev', ' dev', 'dev ', 'prod', 'true', '1', undefined]) assert.equal(whereOfEnv(get(value)), 'deployed', JSON.stringify(value));
  assert.equal(whereOfEnv(() => undefined), 'deployed');
});

/* ---- checkFlags ---- */

type Files = Record<string, string>;
function withRoot<T>(files: Files, fn: (root: string) => T): T {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-flags-'));
  try {
    for (const [f, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.writeFileSync(path.join(root, f), text);
    }
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const registry = (entries: Record<string, string>) =>
  `import { flags } from './flags-impl.ts';\nexport const registry = flags({\n${Object.entries(entries).map(([k, plan]) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: { plan: ${JSON.stringify(plan)} },`).join('\n')}\n});\n`;

/** A plan. `tasks` are its `## Task` sections: an optional PR line and an optional Lifts line each. */
const planText = (o: { flags?: string; tasks: { pr?: string; lifts?: string }[] }) =>
  [
    '# A plan',
    '',
    ...(o.flags !== undefined ? [`Flags: ${o.flags}`, ''] : []),
    ...o.tasks.flatMap((t, i) => [`## Task ${i + 1}. Thing ${i + 1}`, '', ...(t.pr !== undefined ? [`PR: ${t.pr}`] : []), ...(t.lifts !== undefined ? [`Lifts: ${t.lifts}`] : []), 'Acceptance: by eye: look', '']),
  ].join('\n');

const GOOD_PLAN = planText({ flags: 'cool-flag', tasks: [{ lifts: 'cool-flag' }] });
const ENGINE = 'engine/flags.ts';
const DW = 'instances/divided-world/flags.ts';

test('checkFlags: a root whose registries are empty gives no problem', () => {
  assert.deepEqual(withRoot({ [ENGINE]: 'export const engineFlags = flags({});\n' }, (r) => checkFlags(r)), []);
  assert.deepEqual(withRoot({ [ENGINE]: 'export const engineFlags = flags({});\n', [DW]: 'export const dw = flags({});\n' }, (r) => checkFlags(r)), []);
});

test('checkFlags: a flag whose plan exists, lists it under Flags: and lifts it gives no problem', () => {
  assert.deepEqual(withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: GOOD_PLAN }, (r) => checkFlags(r)), []);
  assert.deepEqual(withRoot({ [DW]: registry({ 'cool-flag': PLAN }), [PLAN]: GOOD_PLAN }, (r) => checkFlags(r)), []);
});

test('checkFlags: string and identifier keys are both read, and every call in a registry is read', () => {
  const text = `${registry({ 'a-flag': PLAN, plain: PLAN })}\nexport const more = flags({ other: { plan: ${JSON.stringify(PLAN)} } });\n`;
  const plan = planText({ flags: 'a-flag, plain, other', tasks: [{ lifts: 'a-flag, plain' }] });
  const got = withRoot({ [ENGINE]: text, [PLAN]: plan }, (r) => checkFlags(r));
  assert.equal(got.length, 1, JSON.stringify(got));
  assert.ok(got[0]!.includes('other'));
  const fixed = planText({ flags: 'a-flag, plain, other', tasks: [{ lifts: 'a-flag, plain, other' }] });
  assert.deepEqual(withRoot({ [ENGINE]: text, [PLAN]: fixed }, (r) => checkFlags(r)), []);
});

test('checkFlags: a flag whose plan does not exist is a problem holding the flag\'s name', () => {
  const got = withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }) }, (r) => checkFlags(r));
  assert.equal(got.length, 1, JSON.stringify(got));
  assert.ok(got[0]!.includes('cool-flag'));
});

test('checkFlags: a plan with no Flags: line, or one that does not list the name, is a problem holding the name', () => {
  for (const flagsLine of [undefined, 'other-flag', 'cool-flag-2, other', '']) {
    const plan = planText({ ...(flagsLine !== undefined ? { flags: flagsLine } : {}), tasks: [{ lifts: 'cool-flag' }] });
    const got = withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: plan }, (r) => checkFlags(r));
    assert.equal(got.length, 1, `${JSON.stringify(flagsLine)}: ${JSON.stringify(got)}`);
    assert.ok(got[0]!.includes('cool-flag'), got[0]);
  }
});

test('checkFlags: the Flags: list is comma-separated and trimmed', () => {
  const plan = planText({ flags: '  other ,   cool-flag  ,third', tasks: [{ lifts: 'cool-flag' }] });
  assert.deepEqual(withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: plan }, (r) => checkFlags(r)), []);
});

test('checkFlags: some task of the plan\'s highest-numbered PR must lift the flag', () => {
  const lifted = (task: number) => planText({ flags: 'cool-flag', tasks: [{ pr: '1', lifts: task === 0 ? 'cool-flag' : undefined }, { pr: '2', lifts: task === 1 ? 'cool-flag' : undefined }, { pr: '2', lifts: task === 2 ? 'cool-flag' : undefined }].map((t) => (t.lifts === undefined ? { pr: t.pr } : t)) });
  const run = (plan: string) => withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: plan }, (r) => checkFlags(r));
  const early = run(lifted(0));
  assert.equal(early.length, 1, JSON.stringify(early));
  assert.ok(early[0]!.includes('cool-flag'));
  assert.deepEqual(run(lifted(1)), []);
  assert.deepEqual(run(lifted(2)), []);
  assert.equal(run(planText({ flags: 'cool-flag', tasks: [{ pr: '1' }, { pr: '2' }] })).length, 1);
});

test('checkFlags: the Lifts: list is comma-separated and trimmed, and a name inside another name does not count', () => {
  const ok = planText({ flags: 'cool-flag', tasks: [{ lifts: ' other ,  cool-flag ' }] });
  assert.deepEqual(withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: ok }, (r) => checkFlags(r)), []);
  const near = planText({ flags: 'cool-flag', tasks: [{ lifts: 'cool-flag-2, not-cool-flag' }] });
  const got = withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: near }, (r) => checkFlags(r));
  assert.equal(got.length, 1, JSON.stringify(got));
});

test('checkFlags: for a plan with no PR lines any task may lift the flag, and with none that does it is a problem', () => {
  const any3 = planText({ flags: 'cool-flag', tasks: [{}, { lifts: 'cool-flag' }, {}] });
  assert.deepEqual(withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: any3 }, (r) => checkFlags(r)), []);
  const none = planText({ flags: 'cool-flag', tasks: [{}, {}] });
  const got = withRoot({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: none }, (r) => checkFlags(r));
  assert.equal(got.length, 1, JSON.stringify(got));
  assert.ok(got[0]!.includes('cool-flag'));
});

test('checkFlags: every instance\'s registry is read, and each problem holds the flag it is about', () => {
  const files = { [ENGINE]: registry({ 'engine-one': PLAN }), 'instances/alpha/flags.ts': registry({ 'alpha-one': 'docs/plans/2026-12-18-gone-plan.md' }), 'instances/beta/flags.ts': registry({ 'beta-one': PLAN }), [PLAN]: planText({ flags: 'engine-one, beta-one', tasks: [{ lifts: 'engine-one' }] }) };
  const got = withRoot(files, (r) => checkFlags(r));
  assert.equal(got.length, 2, JSON.stringify(got));
  assert.ok(got.some((p) => p.includes('alpha-one')), JSON.stringify(got));
  assert.ok(got.some((p) => p.includes('beta-one')), JSON.stringify(got));
  assert.ok(!got.some((p) => p.includes('engine-one')), JSON.stringify(got));
});

test('checkFlags: a name in two registries is a problem holding the name and both files', () => {
  const files = { [ENGINE]: registry({ 'cool-flag': PLAN }), [DW]: registry({ 'cool-flag': PLAN }), [PLAN]: GOOD_PLAN };
  const got = withRoot(files, (r) => checkFlags(r));
  const dup = got.filter((p) => p.includes('cool-flag') && p.includes(ENGINE) && p.includes(DW));
  assert.equal(dup.length, 1, JSON.stringify(got));
  const two = withRoot({ ...files, 'instances/other/flags.ts': registry({ 'cool-flag': PLAN }) }, (r) => checkFlags(r));
  assert.ok(two.filter((p) => p.includes('cool-flag') && p.includes('instances/other/flags.ts')).length >= 1, JSON.stringify(two));
});

test('checkFlags: an argument that is not an object literal is a problem naming the file', () => {
  const got = withRoot({ [DW]: 'const defs = {};\nexport const dw = flags(defs);\n' }, (r) => checkFlags(r));
  assert.equal(got.length, 1, JSON.stringify(got));
  assert.ok(got[0]!.includes(DW));
  assert.ok(withRoot({ [ENGINE]: 'export const e = flags();\n' }, (r) => checkFlags(r)).some((p) => p.includes(ENGINE)));
});

test('checkFlags: an entry whose key is not a string or identifier is a problem naming the file', () => {
  for (const key of ['[computed]', '42', '[`tpl`]']) {
    const text = `const computed = 'x';\nexport const dw = flags({ ${key}: { plan: ${JSON.stringify(PLAN)} } });\n`;
    const got = withRoot({ [DW]: text, [PLAN]: GOOD_PLAN }, (r) => checkFlags(r));
    assert.ok(got.some((p) => p.includes(DW)), `${key}: ${JSON.stringify(got)}`);
  }
});

test('checkFlags: an entry whose plan is not a string literal is a problem naming the file', () => {
  for (const plan of ['PLAN_PATH', '`docs/plans/${x}`', '"a" + "b"', '1']) {
    const text = `const PLAN_PATH = ${JSON.stringify(PLAN)};\nexport const dw = flags({ 'cool-flag': { plan: ${plan} } });\n`;
    const got = withRoot({ [DW]: text, [PLAN]: GOOD_PLAN }, (r) => checkFlags(r));
    assert.ok(got.some((p) => p.includes(DW)), `${plan}: ${JSON.stringify(got)}`);
  }
  const noPlan = withRoot({ [DW]: "export const dw = flags({ 'cool-flag': {} });\n", [PLAN]: GOOD_PLAN }, (r) => checkFlags(r));
  assert.ok(noPlan.some((p) => p.includes(DW)), JSON.stringify(noPlan));
});

test('checkFlags: the repository on this tree gives no problem', () => {
  assert.deepEqual(checkFlags(REPO), []);
});

/* ---- the command ---- */

/** The command run over a scratch root: its own copy of tools/ beside the root's files, with the repository's node_modules. */
function cli(files: Files): { status: number | null; out: string; err: string } {
  return withRoot(files, (root) => {
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
    for (const f of ['check-flags.mjs', 'acceptance.mjs']) fs.copyFileSync(path.join(REPO, 'tools', f), path.join(root, 'tools', f));
    fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(root, 'node_modules'));
    const r = spawnSync(process.execPath, ['tools/check-flags.mjs'], { cwd: root, encoding: 'utf8' });
    return { status: r.status, out: r.stdout, err: r.stderr };
  });
}

test('the command prints each problem and exits 1 when any exists', () => {
  const r = cli({ [ENGINE]: registry({ 'cool-flag': PLAN, 'other-flag': 'docs/plans/2026-12-18-gone-plan.md' }), [PLAN]: planText({ flags: 'other-flag', tasks: [{}] }) });
  assert.equal(r.status, 1, `${r.out}${r.err}`);
  const text = `${r.out}${r.err}`;
  assert.ok(text.includes('cool-flag') && text.includes('other-flag'), text);
});

test('the command exits 0 when there is no problem', () => {
  const r = cli({ [ENGINE]: registry({ 'cool-flag': PLAN }), [PLAN]: GOOD_PLAN });
  assert.equal(r.status, 0, `${r.out}${r.err}`);
  assert.equal(cli({ [ENGINE]: 'export const engineFlags = flags({});\n' }).status, 0);
});
