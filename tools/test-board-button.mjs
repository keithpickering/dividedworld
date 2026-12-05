/**
 * Tests for the guard in tools/check-board-button.mjs.
 *
 *   node tools/test-board-button.mjs
 *
 * The guard holds "the class kb-button is written by BoardButton alone". A hand-written button still works, so only a planted
 * one proves the guard sees it: in a screen, in a template string beside a second class, in an instance's file. What looks
 * like the class without being it (`kb-button-row`, a custom property, a selector, a comment) must stay clean, and the last
 * case runs the guard over the real tree so a guard gone quiet over nothing fails here.
 */
import { boardButtonFaults, OWNER, treeFiles } from './check-board-button.mjs';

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

const SCREEN = 'engine/ui/thread/Post.tsx';
const fires = (text, file = SCREEN) => boardButtonFaults({ [file]: text });

{
  const r = fires(`export const A = () => (\n  <button type="button" className="kb-button">Go</button>\n);`);
  check('className="kb-button" in a screen fires, with its line', r.length === 1 && r[0].file === SCREEN && r[0].line === 2, JSON.stringify(r));
}
check('a second class after it still fires', fires(`const a = <b className="kb-button kb-x" />;`).length === 1);
check('a second class before it still fires', fires(`const a = <b className="kb-x kb-button" />;`).length === 1);
check('a template string with a second class fires', fires('const a = <b className={`kb-button ${on ? "kb-on" : ""}`} />;').length === 1);
check('a template tail holding it fires', fires('const a = `${x} kb-button`;').length === 1);
check('a plain expression string fires', fires(`const a = <b className={cond ? 'kb-button' : ''} />;`).length === 1);
check('a clsx object key fires', fires(`const a = clsx({ 'kb-button': on });`).length === 1);
check('a clsx array element fires', fires(`const a = clsx(['kb-button', x]);`).length === 1);
check('a class= attribute fires', fires(`const a = <b class="kb-button" />;`).length === 1);
check('one in an instance\'s file fires', fires(`const a = <b className="kb-button" />;`, 'instances/divided-world/ui/x/X.tsx').length === 1);
check('one in an instance story fires', fires(`const a = <b className="kb-button" />;`, 'instances/divided-world/ui/x/X.board.stories.tsx').length === 1);
check('BoardButton.tsx itself is let through', fires(`const a = 'kb-button';`, OWNER).length === 0);

check('a test asserting the class is let through', fires(`expect(b).toHaveClass('kb-button');`, 'engine/ui/thread/Follow.test.tsx').length === 0);
check('kb-button-row is let through', fires(`const a = <div className="kb-button-row" />;`).length === 0);
check('kb-button-glyph and kb-button-label are let through', fires(`const a = <i className="kb-button-glyph kb-button-label" />;`).length === 0);
check('a custom property is let through', fires(`const a = { '--kb-button-bg': 'red' };`).length === 0);
check('a selector is let through', fires(`const a = document.querySelector('.kb-button');`).length === 0);
check('a comment is let through', fires(`// the board's kb-button\nconst a = 1;`).length === 0);
check('a file outside engine/ui and instances is not read', fires(`const a = <b className="kb-button" />;`, 'web/x.tsx').length === 0);
check('a stylesheet is not read', fires(`.kb-button { color: red; }`, 'engine/ui/x.css').length === 0);

{
  const files = treeFiles();
  check('the real tree is read: BoardButton is in it', OWNER in files && Object.keys(files).length > 50);
  const faults = boardButtonFaults(files);
  check('the real tree holds no hand-written kb-button', faults.length === 0, faults.map((f) => `${f.file}:${f.line}`).join(' '));
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log('  FAIL  ' + f);
  process.exit(1);
}
