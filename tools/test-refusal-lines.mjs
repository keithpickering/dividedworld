/**
 * Tests for the guard in tools/check-refusal-lines.mjs.
 *
 *   node tools/test-refusal-lines.mjs
 *
 * Each way a refusal can skip the one display point (engine/ui/glass/RefusalLine.tsx) is planted in an in-memory source and must fire on the
 * right line; the exempt shapes must stay clean; and the real tree is read last, so a guard gone quiet over no files fails here (whether the tree is clean is the check's own question).
 */
import { readTree, refusalFaults, refusalFiles } from './check-refusal-lines.mjs';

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

const P = 'engine/ui/x/Thing.tsx';
const faultsOf = (source, path = P) => refusalFaults({ [path]: source });

/* ---- planted: each must fire, once, on the right line ---- */
for (const [name, source, line, why] of /** @type {Array<[string, string, number, RegExp]>} */ ([
  ['a role="alert" attribute', 'export const J = () => (\n  <p role="alert">{refusal}</p>\n);\n', 2, /RefusalLine/],
  ['a role={\'alert\'} attribute', "export const J = () => (\n  <p role={'alert'}>{refusal}</p>\n);\n", 2, /RefusalLine/],
  ['a role={"alert"} attribute', 'export const J = () => (\n  <p role={"alert"}>{refusal}</p>\n);\n', 2, /RefusalLine/],
  ['a role: \'alert\' property spread onto an element', "export const J = () => (\n  <CalmRegion {...(x ? { role: 'alert' } : {})}>hi</CalmRegion>\n);\n", 2, /RefusalLine/],
  ['a marker with an empty reason', 'export const J = () => (\n  <div>\n    {/* refusal-line: */}\n    <p role="alert">{refusal}</p>\n  </div>\n);\n', 3, /reason/],
  ['a // marker with an empty reason', "const a = {\n  // refusal-line:\n  role: 'alert',\n};\n", 2, /reason/],
  ['a marker two lines above the attribute', 'export const J = () => (\n  <div>\n    {/* refusal-line: not a refusal */}\n\n    <p role="alert">{refusal}</p>\n  </div>\n);\n', 5, /RefusalLine/],
  ['role={cond ? \'alert\' : \'status\'} (alert in a branch)', "export const J = () => (\n  <p role={c ? 'alert' : 'status'}>{x}</p>\n);\n", 2, /RefusalLine/],
  ['role={cond ? undefined : \'alert\'} (alert in the other branch)', "export const J = () => (\n  <p role={c ? undefined : 'alert'}>{x}</p>\n);\n", 2, /RefusalLine/],
  ['role={\'alert\' as const}', "export const J = () => (\n  <p role={'alert' as const}>{x}</p>\n);\n", 2, /RefusalLine/],
  ['role={(\'alert\')} in parentheses', "export const J = () => (\n  <p role={('alert')}>{x}</p>\n);\n", 2, /RefusalLine/],
  ['role={\'alert\'!} non-null', "export const J = () => (\n  <p role={'alert'!}>{x}</p>\n);\n", 2, /RefusalLine/],
  ['role={\'alert\' satisfies string}', "export const J = () => (\n  <p role={'alert' satisfies string}>{x}</p>\n);\n", 2, /RefusalLine/],
  ['a quoted-key property {\'role\': \'alert\'}', "const a = {\n  'role': 'alert',\n};\n", 2, /RefusalLine/],
  ['a double-quoted-key property {"role": "alert"}', 'const a = {\n  "role": "alert",\n};\n', 2, /RefusalLine/],
  ['a property { role: cond ? \'alert\' : undefined }', "const a = {\n  role: c ? 'alert' : undefined,\n};\n", 2, /RefusalLine/],
  ['a JSX-comment marker above the element start with role="alert" on a later attribute line', 'export const J = () => (\n  <div>\n    {/* refusal-line: not a refusal */}\n    <p\n      className="x"\n      role="alert"\n    >{x}</p>\n  </div>\n);\n', 6, /RefusalLine/],
  ['a marker on the same line as the site', 'export const J = () => (\n  <p role="alert">{x}</p> {/* refusal-line: same line */}\n);\n', 2, /RefusalLine/],
])) {
  const r = faultsOf(source);
  const hit = r.filter((f) => f.line === line && why.test(f.why));
  check(`${name} fires on line ${line}`, hit.length === 1 && r.every((f) => f.file === P), JSON.stringify(r));
}

/* ---- clean ---- */
check('a reasoned JSX marker on the line above passes', faultsOf('export const J = () => (\n  <div>\n    {/* refusal-line: a gift reveal, not a refusal */}\n    <p role="alert">{x}</p>\n  </div>\n);\n').length === 0);
check('a reasoned // marker on the line above a property passes', faultsOf("const a = {\n  // refusal-line: shows sentence() itself\n  role: 'alert',\n};\n").length === 0);
check('a // marker on its own line between attributes, directly above role="alert", passes', faultsOf('export const J = () => (\n  <p\n    className="x"\n    // refusal-line: a gift reveal, not a refusal\n    role="alert"\n  >{x}</p>\n);\n').length === 0);
check('role={cond ? \'status\' : undefined} passes', faultsOf("export const J = () => <p role={c ? 'status' : undefined}>{x}</p>;\n").length === 0);
check('role="alert" inside RefusalLine.tsx passes', faultsOf('export const R = () => <p role="alert">{x}</p>;\n', 'engine/ui/glass/RefusalLine.tsx').length === 0);
check('role="status" passes', faultsOf('export const J = () => <p role="status">{x}</p>;\n').length === 0);
check('role: \'status\' passes', faultsOf("const a = { role: 'status' };\n").length === 0);
check('the word alert in text passes', faultsOf('export const J = () => <p>role="alert" is how it reads</p>;\n').length === 0);
check('a marker with a reason and no site passes', faultsOf('// refusal-line: spare\nconst a = 1;\n').length === 0);

/* ---- which files are read ---- */
check('only .tsx under engine/ui and instances, minus tests and stories', refusalFiles([
  'engine/ui/a/A.tsx', 'engine/ui/a/A.test.tsx', 'engine/ui/a/A.stories.tsx', 'engine/ui/a/a.ts', 'engine/core/b.tsx',
  'instances/divided-world/ui/B.tsx', 'instances/divided-world/cards/c/C.tsx', 'web/src/main.tsx',
]).join() === 'engine/ui/a/A.tsx,instances/divided-world/ui/B.tsx,instances/divided-world/cards/c/C.tsx');

/* ---- the real tree ---- */
{
  const files = readTree();
  check('the real tree reads files (a guard reading nothing would pass)', Object.keys(files).length > 50, String(Object.keys(files).length));
}

console.log(`\n  refusal-lines: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.error('  FAILED: ' + f);
  console.error('  test-refusal-lines: FAILED');
  process.exit(1);
}
