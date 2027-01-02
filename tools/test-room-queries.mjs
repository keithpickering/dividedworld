/**
 * Tests for the guard in tools/check-room-queries.mjs.
 *
 *   node tools/test-room-queries.mjs
 *
 * The guard holds "no stylesheet asks the window whether the page is narrow": the narrow layout hangs on the root's
 * `data-kb-room` (engine/ui/room.ts), so a rule under a 40em width query is right until a rail stands beside the page and
 * then, with nothing failing, draws the wide layout in a narrow room. Only a planted query proves the guard sees it, in each
 * way one can be written. What looks like it without being it (a comment, a width that is not a query, another width, a
 * container query) stays clean, and the last cases run the guard over the real tree so a guard gone quiet over nothing
 * fails here.
 */
import { roomQueryFaults, treeFiles } from './check-room-queries.mjs';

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

const SHEET = 'engine/ui/thread/thread.css';
const fires = (css, file = SHEET) => roomQueryFaults({ [file]: css });

{
  const r = fires(`.kb-x { color: red; }\n/* two\n   lines */\n@media (max-width: 40em) {\n  .kb-y { x: 1; }\n}`);
  check('the phone\'s query fires, with its file and line', r.length === 1 && r[0].file === SHEET && r[0].line === 4, JSON.stringify(r));
}

for (const [name, query] of [
  ['its inverse', '(min-width: 40.0625em)'],
  ['min-width at 40em', '(min-width: 40em)'],
  ['max-width at 40.0625em', '(max-width: 40.0625em)'],
  ['a negation', 'not all and (max-width: 40em)'],
  ['range syntax', '(width <= 40em)'],
  ['range syntax the other way round', '(40em >= width)'],
  ['a range with two ends', '(20em < width <= 40em)'],
  ['joined with another condition', 'screen and (max-width: 40em) and (pointer: coarse)'],
  ['in a list of queries', 'print, (max-width: 40em)'],
  ['other case and spacing', 'SCREEN AND ( Max-Width :40EM )'],
  ['no space at all', '(max-width:40em)'],
  ['over two lines', '(max-width:\n  40em)'],
  ['in rem, which is the same line in a query', '(max-width: 40rem)'],
  ['with a trailing zero', '(max-width: 40.0em)'],
  ['640px, the same line in px', '(max-width: 640px)'],
  ['its inverse in px', '(min-width: 641px)'],
  ['its inverse to the hundredth in px', '(min-width: 640.02px)'],
]) check(`${name} fires`, fires(`@media ${query} { .a { x: 1; } }`).length === 1, query);

check('nested in another at-rule fires', fires(`@supports (display: grid) {\n  @media (max-width: 40em) { .a { x: 1; } }\n}`).length === 1);
check('nested in a rule fires', fires(`.a {\n  @media (max-width: 40em) { x: 1; }\n}`).length === 1);
check('no space after @media fires', fires(`@media(max-width: 40em) { .a { x: 1; } }`).length === 1);
check('an @import\'s width condition fires', fires(`@import "./a.css" screen and (max-width: 40em);`).length === 1);
check('two queries fire twice', fires(`@media (max-width: 40em) { .a { x: 1; } }\n@media (min-width: 40.0625em) { .b { x: 1; } }`).length === 2);
check('an instance\'s sheet is read', fires(`@media (max-width: 40em) { .a { x: 1; } }`, 'instances/divided-world/ui/theme.css').length === 1);

for (const [name, css] of [
  ['a comment naming the query', `/* was @media (max-width: 40em) */\n.a { x: 1; }`],
  ['a width that is not a query', `.a { width: min(100%, 40em); }`],
  ['64em', `@media (max-width: 64em) { .a { x: 1; } }`],
  ['140em', `@media (max-width: 140em) { .a { x: 1; } }`],
  ['40.5em', `@media (max-width: 40.5em) { .a { x: 1; } }`],
  ['another px width', `@media (max-width: 560px) { .a { x: 1; } }`],
  ['a height of 640px', `@media (min-width: 64em) and (max-height: 640px) { .a { x: 1; } }`],
  ['a height at 40em', `@media (min-width: 64em) and (max-height: 40em) { .a { x: 1; } }`],
  ['a container query', `@container (max-width: 40em) { .a { x: 1; } }`],
  ['a container query inside a media query', `@media print { @container card (width <= 40em) { .a { x: 1; } } }`],
  ['a rule under the root\'s mark', `:where(:root[data-kb-room='narrow']) .a { x: 1; }`],
]) check(`${name} is let through`, fires(css).length === 0, css);

check('a file that is not a stylesheet is not read', fires(`@media (max-width: 40em) {}`, 'engine/ui/media.ts').length === 0);
check('a stylesheet outside engine/ui and instances is not read', fires(`@media (max-width: 40em) {}`, 'web/x.css').length === 0);

{
  const files = treeFiles();
  check('the real tree is read: its stylesheets are in it', 'engine/ui/base.css' in files && 'engine/ui/thread/thread.css' in files && Object.keys(files).length > 20);
  check('the real tree is read: an instance\'s stylesheets are in it', Object.keys(files).some((f) => f.startsWith('instances/')));
  const faults = roomQueryFaults(files);
  check('the real tree asks the window for the narrow layout nowhere', faults.length === 0, faults.map((f) => `${f.file}:${f.line}`).join(' '));
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('  FAIL  ' + f);
  process.exit(1);
}
