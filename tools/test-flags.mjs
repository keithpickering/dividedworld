/**
 * Tests for tools/check-flags.mjs, driven red on purpose: each case builds a scratch root holding a registry and a plan,
 * with exactly one defect, and the check must name it. The four poisons the check exists to catch come first (a missing
 * plan, a plan that does not list the flag, a lift in the wrong PR, a name in two registries); the decided cases follow
 * (a missing plan stops at one problem, only a call to `flags` is read, a malformed registry names its file, a repeated
 * name still gets each registry's own per-flag problems). The last case is the repository itself, so a check gone quiet
 * fails here rather than reading as green.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFlags } from './check-flags.mjs';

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

const PLAN = 'docs/plans/2026-12-18-x-plan.md';
const ENGINE = 'engine/flags.ts';
const DW = 'instances/divided-world/flags.ts';
const registry = (entries) => `export const r = flags({\n${Object.entries(entries).map(([k, p]) => `  '${k}': { plan: ${JSON.stringify(p)} },`).join('\n')}\n});\n`;
const plan = ({ flags, tasks }) =>
  ['# A plan', '', ...(flags !== undefined ? [`Flags: ${flags}`, ''] : []), ...tasks.flatMap((t, i) => [`## Task ${i + 1}. Thing`, '', ...(t.pr ? [`PR: ${t.pr}`] : []), ...(t.lifts ? [`Lifts: ${t.lifts}`] : []), ''])].join('\n');
const GOOD = plan({ flags: 'cool', tasks: [{ pr: '1' }, { pr: '2', lifts: 'cool' }] });

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'check-flags-'));
let n = 0;
function run(files) {
  const root = path.join(scratch, String(n++));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return checkFlags(root);
}
/** The check must report a problem holding every one of `needles`. */
const red = (name, files, ...needles) => {
  const got = run(files);
  check(name, got.some((p) => needles.every((s) => p.includes(s))), JSON.stringify(got));
};

try {
  check('a registry, plan, Flags: line and last-PR lift together give no problem', run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: GOOD }).length === 0);

  /* The four poisons. */
  red('poison: a flag whose plan file is missing', { [ENGINE]: registry({ cool: PLAN }) }, 'cool');
  red('poison: a plan with no Flags: line naming the flag', { [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'other', tasks: [{ pr: '1' }, { pr: '2', lifts: 'cool' }] }) }, 'cool');
  red('poison: a Lifts: line in the second-to-last PR instead of the last', { [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ pr: '1', lifts: 'cool' }, { pr: '2' }] }) }, 'cool');
  red('poison: one name in the engine\'s registry and an instance\'s', { [ENGINE]: registry({ cool: PLAN }), [DW]: registry({ cool: PLAN }), [PLAN]: GOOD }, 'cool', ENGINE, DW);

  /* The fifth poison: the highest-numbered PR must follow every other PR, directly or through others. */
  red(
    'poison: the lifting PR 3 follows only PR 1, so PR 2 may land after it',
    { [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ pr: '1' }, { pr: '2, after 1' }, { pr: '3, after 1', lifts: 'cool' }] }) },
    'cool', PLAN, '2',
  );
  check('a lifting PR 3 after 1 and 2, with PR 2 after none, passes', run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ pr: '1' }, { pr: '2, after none' }, { pr: '3, after 1, 2', lifts: 'cool' }] }) }).length === 0);
  check('a lifting PR 3 that follows PR 2 which follows PR 1 passes (transitive)', run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ pr: '1' }, { pr: '2, after 1' }, { pr: '3, after 2', lifts: 'cool' }] }) }).length === 0);
  check('a plain 1, 2, 3 plan passes', run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ pr: '1' }, { pr: '2' }, { pr: '3', lifts: 'cool' }] }) }).length === 0);

  /* Decided. */
  {
    const got = run({ [ENGINE]: registry({ cool: PLAN }) });
    check('a missing plan gives one problem and no Flags: or Lifts: problem after it', got.length === 1, JSON.stringify(got));
  }
  check('a registry file with no flags( call holds no flag', run({ [ENGINE]: 'export const x = 1;\n' }).length === 0);
  check('only a call to an identifier named flags is read', run({ [ENGINE]: "export const a = other({ 'x': { plan: 'nope' } });\nexport const b = o.flags({ 'y': 1 });\n" }).length === 0);
  red('a spread entry is a malformed-registry problem naming the file', { [DW]: 'const s = {};\nexport const r = flags({ ...s });\n' }, DW);
  red('a shorthand entry is a malformed-registry problem naming the file', { [DW]: 'const cool = {};\nexport const r = flags({ cool });\n' }, DW);
  red('an entry with no plan is a malformed-registry problem naming the file', { [DW]: "export const r = flags({ 'cool': {} });\n" }, DW);
  red('a non-object argument is a malformed-registry problem naming the file', { [DW]: 'export const r = flags(defs);\n' }, DW);
  {
    const got = run({ [ENGINE]: registry({ cool: PLAN }), [DW]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'x', tasks: [{}] }) });
    check('a repeated name gives the repeat problem and each registry its own per-flag problems', got.filter((p) => p.includes(ENGINE)).length >= 2 && got.filter((p) => p.includes(DW)).length >= 2, JSON.stringify(got));
  }
  check('a plan with no PR lines is judged on any task', run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ lifts: 'cool' }, {}] }) }).length === 0);

  check('a plan written with CRLF line endings is read like one with LF', run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: GOOD.replace(/\n/g, '\r\n') }).length === 0);
  {
    const got = run({ [ENGINE]: registry({ cool: PLAN }), [PLAN]: plan({ flags: 'cool', tasks: [{ pr: '1' }, { pr: 'two', lifts: 'cool' }] }) });
    check('a lift missed because a PR: line did not parse says which line', got.length === 1 && got[0].includes('cool') && got[0].includes('PR:'), JSON.stringify(got));
  }
  {
    const files = { [ENGINE]: registry({ cool: PLAN }), [PLAN]: GOOD };
    const root = path.join(scratch, String(n++));
    for (const [f, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.writeFileSync(path.join(root, f), text);
    }
    fs.mkdirSync(path.join(root, 'instances/odd/flags.ts'), { recursive: true });
    let got;
    try { got = checkFlags(root); } catch (e) { got = [`threw ${e.code ?? e}`]; }
    check('an instance whose flags.ts is a directory is a problem naming it, not a crash', got.length === 1 && got[0].includes('instances/odd/flags.ts') && !got[0].startsWith('threw'), JSON.stringify(got));
  }

  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const real = checkFlags(here);
  check('checkFlags is green on this repository', real.length === 0, real.join('|'));
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
