/**
 * Tests for the guard in tools/check-overlay-parts.mjs.
 *
 *   node tools/test-overlay-parts.mjs
 *
 * The guard holds "no stylesheet aims at an overlay's bar or body as a child of its box": an Overlay's bar and body stand in the
 * frame's part that scrolls (engine/ui/glass/Frame.tsx's `FRAME_SCROLL`), so such a rule matches nothing and the page still works,
 * only without what the rule was for. Only a planted rule proves the guard sees it: the two that 88d9b1a left matching nothing
 * (the Turn's and the play form's), a `:has(> …)`, a compound with an attribute or a state, and an instance's sheet. What looks like
 * it without being it (the part that scrolls between them, a descendant, a float's box, a longer class, a comment) stays clean, and
 * the last cases run the guard over the real tree so a guard gone quiet over nothing fails here.
 */
import { overlayClasses, overlayPartFaults, treeFiles } from './check-overlay-parts.mjs';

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

/* ---- which classes name an Overlay's box ---- */

{
  const c = overlayClasses({
    'engine/ui/characters/TurnDialog.tsx': `export const T = () => (\n  <Overlay\n    title="Turn" onClose={() => x()}\n    className="kb-turn-dialog"\n  >\n    <div className="kb-turn" />\n  </Overlay>\n);`,
    'engine/ui/vending/Vending.tsx': `const a = <Overlay title={t} className={face ? 'kb-about kb-about--card' : 'kb-about'} onClose={c}>x</Overlay>;`,
    'engine/ui/x/Tpl.tsx': 'const a = <Overlay title="t" className={`kb-tpl ${x}`} />;',
    'engine/ui/cards/Lens.tsx': `const a = <Float label="l" className="kb-lens">x</Float>;`,
    'engine/ui/x/X.test.tsx': `const a = <Overlay title="t" className="kb-in-a-test" />;`,
  });
  check('a multi-line <Overlay> with an arrow prop gives its className', c.has('kb-turn-dialog'), [...c].join(' '));
  check('a conditional className gives every class in it', c.has('kb-about') && c.has('kb-about--card'), [...c].join(' '));
  check('a template className gives its literal class', c.has('kb-tpl'), [...c].join(' '));
  check('a class on a child of the Overlay is not the box', !c.has('kb-turn'), [...c].join(' '));
  check('a Float\'s className is not an overlay box', !c.has('kb-lens'), [...c].join(' '));
  check('a test file is not read', !c.has('kb-in-a-test'), [...c].join(' '));
}

/* ---- which selectors aim at a part as the box's child ---- */

const CLASSES = new Set(['kb-turn-dialog', 'kb-play-dialog', 'kb-hold-view']);
const SHEET = 'engine/ui/characters/characters.css';
const fires = (css, file = SHEET) => overlayPartFaults({ [file]: css }, CLASSES);

{
  const r = fires(`.kb-x { color: red; }\n\n.kb-turn-dialog > .kb-glass-dialog-body {\n  flex: 1;\n}`);
  check('the Turn\'s dead rule (characters.css) fires, with its line', r.length === 1 && r[0].file === SHEET && r[0].line === 3, JSON.stringify(r));
}
check('the play form\'s dead rule (play.css) fires', fires(`.kb-play-dialog > .kb-glass-dialog-body { flex: 1; }`, 'engine/ui/cards/play.css').length === 1);
check('the bar as the box\'s child fires', fires(`.kb-turn-dialog > .kb-glass-dialog-bar { gap: 0; }`).length === 1);
check('no space around the combinator still fires', fires(`.kb-turn-dialog>.kb-glass-dialog-body{flex:1}`).length === 1);
check('a compound with the dialog class before it fires', fires(`.kb-glass-dialog.kb-hold-view > .kb-glass-dialog-body { x: 1; }`).length === 1);
check('a compound with an attribute fires', fires(`.kb-turn-dialog[data-kb-x='y'] > .kb-glass-dialog-body { x: 1; }`).length === 1);
check('a compound with a state fires', fires(`.kb-turn-dialog:focus-within > .kb-glass-dialog-body { x: 1; }`).length === 1);
check(':has(> the body) on the box fires', fires(`.kb-turn-dialog:has(> .kb-glass-dialog-body) { x: 1; }`).length === 1);
check('one inside a media query fires', fires(`@media (width < 600px) {\n  .kb-turn-dialog > .kb-glass-dialog-body { x: 1; }\n}`).length === 1);
check('one in a selector list fires once per aim', fires(`.kb-a, .kb-turn-dialog > .kb-glass-dialog-body, .kb-b { x: 1; }`).length === 1);
check('one in an instance\'s sheet fires', fires(`.kb-hold-view > .kb-glass-dialog-body { x: 1; }`, 'instances/divided-world/ui/stick-around/hold.css').length === 1);

check('through the part that scrolls is let through', fires(`.kb-turn-dialog > .kb-glass-dialog-scroll > .kb-glass-dialog-body { x: 1; }`).length === 0);
check('the part that scrolls itself is let through', fires(`.kb-turn-dialog > .kb-glass-dialog-scroll { x: 1; }`).length === 0);
check('a descendant is let through', fires(`.kb-turn-dialog .kb-glass-dialog-body { x: 1; }`).length === 0);
check('a float\'s box keeps its bar as a child', fires(`.kb-float-box > .kb-glass-dialog-bar { x: 1; }\n.kb-lens > .kb-glass-dialog-bar::before { x: 1; }`).length === 0);
check('a longer class is another class', fires(`.kb-turn-dialog-x > .kb-glass-dialog-body { x: 1; }`).length === 0);
check('a longer part is another part', fires(`.kb-turn-dialog > .kb-glass-dialog-body-x { x: 1; }`).length === 0);
check('the overlay around the box is let through', fires(`.kb-glass-overlay:has(> .kb-turn-dialog) { x: 1; }`).length === 0);
check('a comment is let through', fires(`/* .kb-turn-dialog > .kb-glass-dialog-body was the rule */\n.kb-y { x: 1; }`).length === 0);
check('a file that is not a stylesheet is not read', fires(`.kb-turn-dialog > .kb-glass-dialog-body { x: 1; }`, 'engine/ui/x.ts').length === 0);

{
  const files = treeFiles();
  const classes = overlayClasses(files);
  check('the real tree is read: the Turn and the play form are overlays', classes.has('kb-turn-dialog') && classes.has('kb-play-dialog'), [...classes].join(' '));
  check('the real tree is read: its stylesheets are in it', 'engine/ui/glass/shell.css' in files && Object.keys(files).filter((f) => f.endsWith('.css')).length > 20);
  const faults = overlayPartFaults(files, classes);
  check('the real tree aims at no overlay part as the box\'s child', faults.length === 0, faults.map((f) => `${f.file}:${f.line}`).join(' '));
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('  FAIL  ' + f);
  process.exit(1);
}
