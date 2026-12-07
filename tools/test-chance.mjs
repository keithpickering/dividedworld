/**
 * Tests for the guard in tools/check-chance.mjs.
 *
 *   node tools/test-chance.mjs
 *
 * The guard holds "every draw on a screen reads `useKayfa().chance`": no component, module or card under
 * engine/ui/, instances/<name>/ui/ or instances/<name>/cards/ reads `Math.random` or `getRandomValues`
 * itself, because a draw the end-to-end build cannot seed is a draw it cannot make repeat. The one place that
 * may is engine/ui/chance.ts. Each way a file can read chance is planted here and must fire, and each way a
 * file can look like it does without doing it (a test, a comment of any form, a string) must stay clean. The
 * last case runs the guard over the real tree.
 */
import { chanceFaults, emptyRoots, selectSources, treeFiles } from './check-chance.mjs';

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

const CARD = 'instances/divided-world/cards/whoops/Whoops.tsx';
const fires = (text, file = CARD) => chanceFaults({ [file]: text });

/* ---- the throwaway tree the plan names ---- */
{
  const tree = {
    'engine/ui/board/Component.tsx': `export const C = () => <i>{Math.random()}</i>;\n`,
    'engine/ui/audio/pick.ts': `export const pick = (a: Uint32Array) => crypto.getRandomValues(a);\n`,
    'instances/divided-world/ui/seed.ts': `const c = globalThis.crypto;\nexport const seed = () => c.getRandomValues(new Uint32Array(1))[0];\n`,
    'engine/ui/chance.ts': `export const a = Math.random(); export const b = crypto.getRandomValues(new Uint32Array(1));\n`,
    'engine/ui/board/Component.test.tsx': `it('x', () => { Math.random(); });\n`,
    'engine/ui/board/Quiet.tsx': `// never Math.random here\n/* no Math.random either */\n/** @remarks never call crypto.getRandomValues */\nexport const Q = 1;\n`,
  };
  const bad = [...new Set(chanceFaults(tree).map((f) => f.file))].sort();
  check('the throwaway tree fails, naming exactly the three bad files',
    JSON.stringify(bad) === JSON.stringify(['engine/ui/audio/pick.ts', 'engine/ui/board/Component.tsx', 'instances/divided-world/ui/seed.ts']), JSON.stringify(bad));
  for (const f of bad) delete tree[f];
  check('and it passes once the three are removed', chanceFaults(tree).length === 0, JSON.stringify(chanceFaults(tree)));
}

/* ---- what fires ---- */
{
  const r = fires(`import x from 'y';\nconst n = Math.random();\n`);
  check('Math.random fires, with its file and line', r.length === 1 && r[0].file === CARD && r[0].line === 2, JSON.stringify(r));
  check('the message says to read useKayfa().chance', /useKayfa\(\)\.chance/.test(r[0]?.why ?? ''), JSON.stringify(r));
}
check('Math["random"] fires', fires(`const n = Math['random']();`).length === 1);
check('Math[`random`] fires', fires('const n = Math[`random`]();').length === 1);
check('globalThis.Math.random fires', fires(`const n = globalThis.Math.random();`).length === 1);
check('window.Math.random fires', fires(`const n = window.Math.random();`).length === 1);
check('a Math.random passed as a value fires', fires(`const f = Math.random;`).length === 1);
check('a destructured random from Math fires', fires(`const { random } = Math;`).length === 1);
check('crypto.getRandomValues fires', fires(`crypto.getRandomValues(a);`).length === 1);
check('globalThis.crypto.getRandomValues fires', fires(`globalThis.crypto.getRandomValues(a);`).length === 1);
check('an aliased getRandomValues fires', fires(`const c = globalThis.crypto;\nc.getRandomValues(a);`).length === 1);
check('crypto["getRandomValues"] fires', fires(`crypto['getRandomValues'](a);`).length === 1);
check('an optional-chained getRandomValues fires', fires(`crypto?.getRandomValues?.(a);`).length === 1);
check('a destructured getRandomValues fires', fires(`const { getRandomValues } = crypto;`).length === 1);
check('a .js and a .mjs file are read too', fires(`Math.random();`, 'engine/ui/x.js').length === 1 && fires(`Math.random();`, 'instances/a/ui/x.mjs').length === 1);
check('a file in each of the three roots is read',
  fires(`Math.random();`, 'engine/ui/a.ts').length === 1 && fires(`Math.random();`, 'instances/a/ui/a.ts').length === 1 && fires(`Math.random();`, 'instances/a/cards/a.ts').length === 1);

check('a type-asserted Math fires: (Math as any).random()', fires(`(Math as any).random();`).length === 1);
check('a non-null Math fires: Math!.random', fires(`const f = Math!.random;`).length === 1);
check('an angle-bracket-asserted Math fires', fires(`const n = (<any>Math).random();`, 'engine/ui/a.ts').length === 1);
check('a satisfies-wrapped Math fires', fires(`const n = (Math satisfies object).random();`).length === 1);
check('getRandomValues on an arbitrary receiver fires (a false hit is resolved by renaming)', fires(`mock.getRandomValues(a);`).length === 1);

/* ---- which files are read ---- */
{
  const picked = selectSources(['engine/ui/a.ts', 'engine/ui/a.test.ts', 'engine/ui/a.stories.tsx', 'engine/rules/a.ts', 'instances/x/ui/a.tsx', 'instances/x/cards/a.tsx', 'instances/x/index.ts', 'engine/ui/a.css']);
  check('selectSources keeps the three roots\' sources and drops skipped files and other paths',
    JSON.stringify(picked) === JSON.stringify(['engine/ui/a.ts', 'instances/x/ui/a.tsx', 'instances/x/cards/a.tsx']), JSON.stringify(picked));
}

/* ---- a root that reads nothing is a broken read ---- */
{
  const full = { 'engine/ui/a.ts': '', 'instances/x/ui/a.ts': '', 'instances/x/cards/a.ts': '' };
  check('all three roots read: none is empty', emptyRoots(full).length === 0, JSON.stringify(emptyRoots(full)));
  check('an empty map names all three roots', emptyRoots({}).length === 3, JSON.stringify(emptyRoots({})));
  check('only engine/ui names the two instance roots', emptyRoots({ 'engine/ui/a.ts': '' }).length === 2);
  for (const missing of Object.keys(full)) {
    const rest = { ...full };
    delete rest[missing];
    check(`without ${missing} it names exactly one root`, emptyRoots(rest).length === 1, JSON.stringify(emptyRoots(rest)));
  }
}

/* ---- what stays clean ---- */
check('engine/ui/chance.ts may read both', fires(`Math.random(); crypto.getRandomValues(a);`, 'engine/ui/chance.ts').length === 0);
check('a chance.ts anywhere else may not', fires(`Math.random();`, 'engine/ui/board/chance.ts').length === 1);
check('a .test. file is skipped', fires(`Math.random();`, 'engine/ui/a.test.ts').length === 0 && fires(`Math.random();`, 'instances/a/cards/a.test.tsx').length === 0);
check('a .stories. file is skipped', fires(`Math.random();`, 'engine/ui/a.stories.tsx').length === 0);
check('a file outside the three roots is not read', fires(`Math.random();`, 'engine/rules/a.ts').length === 0 && fires(`Math.random();`, 'tools/a.mjs').length === 0 && fires(`Math.random();`, 'instances/a/index.ts').length === 0);
check('a line comment is not a read', fires(`// never Math.random\nconst a = 1;`).length === 0);
check('a trailing line comment is not a read', fires(`const a = 1; // no Math.random here`).length === 0);
check('a block comment is not a read', fires(`/* never Math.random */ const a = 1;`).length === 0);
check('a multi-line block comment is not a read', fires(`/*\n * Math.random is banned,\n * and so is crypto.getRandomValues\n */\nconst a = 1;`).length === 0);
check('a JSDoc comment is not a read', fires(`/**\n * @example Math.random()\n * Uses crypto.getRandomValues no more.\n */\nexport const a = 1;`).length === 0);
check('a JSX comment is not a read', fires(`export const A = () => <div>{/* no Math.random */}</div>;`).length === 0);
check('a string is not a read', fires(`const s = 'Math.random()'; const t = "crypto.getRandomValues"; const u = \`Math.random\`;`).length === 0);
check('a URL with // in a string does not open a comment that hides the next read',
  fires(`const u = 'http://x.test/'; const n = Math.random();`).length === 1);
check('a // inside a regex does not open a comment that hides the next read',
  fires(`const r = /a\\/\\/b/; const n = Math.random();`).length === 1);
check('a comment after a URL string still hides its words', fires(`const u = 'http://x.test/'; // Math.random\n`).length === 0);
check('a property that is merely named random is not Math.random', fires(`const n = rng.random() + Math.floor(1) + Math.max(1, 2);`).length === 0);
check('an unrelated crypto use is not a read', fires(`const id = crypto.randomUUID();`).length === 0);

/* ---- the real tree ---- */
{
  const files = treeFiles();
  check('the real tree is clean', chanceFaults(files).length === 0, JSON.stringify(chanceFaults(files)));
  check('and the guard reads a non-empty tree', Object.keys(files).some((f) => f.startsWith('engine/ui/')));
}

console.log(`\n  chance: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-chance: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
