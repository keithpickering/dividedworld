/**
 * Tests for the guard in tools/check-smoke-hides.mjs.
 *
 *   node tools/test-smoke-hides.mjs
 *
 * The poison is the defect itself: high contrast's rule hiding the still layers and not the loop's canvas (#1528), planted here and, over the real stylesheet, by
 * taking `.kb-smoke-motion` out of contrast.css's rule.
 */
import fs from 'node:fs';
import { hideFaults, stylesheets } from './check-smoke-hides.mjs';

let pass = 0;
const failures = [];
function check(name, condition, detail = '') {
  if (condition) { pass++; console.log('  PASS  ' + name); }
  else { failures.push(name + (detail ? '  <- ' + detail : '')); console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : '')); }
}
const faults = (css) => hideFaults({ 'engine/ui/x.css': css });

/* ---- the poison ---- */
{
  const r = faults(`:root[data-kb-contrast='high'] .kb-smoke-layers {\n  display: none;\n}`);
  check('a rule that hides the layers and not the canvas fires', r.length === 1, JSON.stringify(r));
  check('and it names the file and the selector', r[0]?.file === 'engine/ui/x.css' && r[0]?.selector === ":root[data-kb-contrast='high'] .kb-smoke-layers", JSON.stringify(r));
}
check('visibility: hidden hides too', faults(`.a .kb-smoke-layers { visibility: hidden; }`).length === 1);
check('a rule in a media query is read', faults(`@media (min-width: 1px) {\n  .a .kb-smoke-layers { display: none; }\n}`).length === 1);

/* ---- what is clean ---- */
check('a rule that names the canvas too is clean', faults(`.a .kb-smoke-layers,\n.a .kb-smoke-motion { display: none; }`).length === 0);
check('a rule that shows the layers is not a hide', faults(`.a .kb-smoke-layers { display: block; }`).length === 0);
check('a rule that styles the layers without hiding them is clean', faults(`.kb-smoke-layers { position: absolute; }`).length === 0);
check('a rule about something else that hides is clean', faults(`.kb-other { display: none; }`).length === 0);
check('a stated exception just before the rule is clean', faults(`/* smoke-layers-only: the canvas hides itself by its own mark. */\n.a .kb-smoke-layers { visibility: hidden; }`).length === 0);
check('an exception with no reason is not one', faults(`/* smoke-layers-only: */\n.a .kb-smoke-layers { visibility: hidden; }`).length === 1);
check('an exception before another rule does not carry over', faults(`/* smoke-layers-only: x */\n.b { color: red; }\n.a .kb-smoke-layers { visibility: hidden; }`).length === 1);
check('the canvas named only in a comment is not named', faults(`/* .kb-smoke-motion */\n.a .kb-smoke-layers { display: none; }`).length === 1);

/* ---- the real tree ---- */
{
  const files = stylesheets();
  const contrast = Object.keys(files).find((f) => f.endsWith('glass/contrast.css'));
  check('the real tree reads the stylesheets', contrast !== undefined && Object.keys(files).length > 3);
  check('the real tree is clean', hideFaults(files).length === 0, JSON.stringify(hideFaults(files)));
  const poisoned = { ...files, [contrast]: files[contrast].replace(/,\s*:root\[data-kb-contrast='high'\] \.kb-smoke-motion \{\s*display: none;/, ' {\n  display: none;') };
  check('the poison (the canvas dropped from contrast.css\'s hide) is planted', poisoned[contrast] !== files[contrast]);
  check('and it fires over the real stylesheets', hideFaults(poisoned).length === 1, JSON.stringify(hideFaults(poisoned)));
}

console.log(`\n  smoke-hides: ${pass} passed, ${failures.length} failed`);
if (failures.length) { console.error('  test-smoke-hides: FAILED\n    ' + failures.join('\n    ')); process.exit(1); }
