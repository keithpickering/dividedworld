/**
 * Tests for the guard in tools/check-story-moves.mjs.
 *
 *   node tools/test-story-moves.mjs
 *
 * The guard holds "a board story's scripted moves go through engine/ui/story-moves.ts": a timer anywhere in a board story, and a
 * press or a scroll outside the helpers, a story's play and the functions only they use, leave the harness's busy mark clear while
 * the story's move is still to come. Each planted here must fire with its file and line; each way of making a move through the
 * helpers must stay clean. The last case runs the guard over the real tree, so a guard that has gone quiet over nothing fails here.
 */
import { storyMoveFaults, treeFiles } from './check-story-moves.mjs';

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

const STORY = 'engine/ui/cards/Thing.board.stories.tsx';
const faultsOf = (text, path = STORY) => storyMoveFaults([{ path, text }]);
/** A planted move must produce exactly one fault, naming the file, the line and the helpers' module. */
const names = (text, line, path = STORY) => {
  const r = faultsOf(text, path);
  const ok = r.length === 1 && r[0].path === path && r[0].line === line && r[0].message.includes(`${path}:${line}`) && r[0].message.includes('engine/ui/story-moves.ts');
  return { ok, detail: JSON.stringify(r) };
};
/** A line of padding first, so a fault on line 2 shows the line is read and not assumed. */
const at2 = (code) => `import { useEffect } from 'react';\n${code}\n`;

/* ---- timers, which must fire wherever they are ---- */
for (const [label, code] of [
  ['the polling press this guard exists for', "function Act() { useEffect(() => { const t = setInterval(() => { document.querySelector('b')?.click(); }, 150); return () => clearInterval(t); }, []); return null; }"],
  ['a setTimeout', 'useEffect(() => { setTimeout(() => go(), 800); }, []);'],
  ['a window.setTimeout', 'window.setTimeout(go, 50);'],
  ['a globalThis.setInterval', 'globalThis.setInterval(go, 50);'],
  ['a requestAnimationFrame loop', 'const look = () => { if (!found()) requestAnimationFrame(look); };'],
  ['a self.requestAnimationFrame', 'self.requestAnimationFrame(go);'],
  ['a pause in an async seed', 'void storyWork((async () => { await new Promise((r) => setTimeout(r, 25)); })());'],
  ['a timer even inside a helper', 'useStoryMove(() => { setTimeout(go, 50); return true; }, []);'],
  ['a timer even inside a play', 'export const S = { play: async () => { await new Promise((r) => setTimeout(r, 50)); } };'],
]) {
  /* The polling press fires twice: its timer and its click (a click in a raw timer is outside the helpers). */
  const r = label.startsWith('the polling press') ? faultsOf(at2(code)) : null;
  if (r) {
    check(`${label} fires, for its timer and its press`, r.length === 2 && r.every((f) => f.line === 2) && /setInterval/.test(r[0].what) && /\.click\(\)/.test(r[1].what), JSON.stringify(r));
    continue;
  }
  const n = names(at2(code), 2);
  check(`${label} fires, naming file and line`, n.ok, n.detail);
}

/* ---- moves outside the helpers ---- */
for (const [label, code] of [
  ['a .click() in an effect', "useEffect(() => { document.querySelector<HTMLElement>('.kb-mark')?.click(); }, []);"],
  ['a .dispatchEvent in an effect', "useEffect(() => { el.dispatchEvent(new PointerEvent('pointerdown')); }, []);"],
  ['a .scrollIntoView in an effect', 'useEffect(() => { el.scrollIntoView({ block: "center" }); }, []);'],
  ['a window.scrollBy in an effect', 'useEffect(() => { window.scrollBy(0, 40); }, []);'],
  ['a bare scrollTo', 'useEffect(() => { scrollTo(0, 0); }, []);'],
  ['an optional .scrollIntoView?.()', 'useEffect(() => { el.scrollIntoView?.({ block: "center" }); }, []);'],
  ['a press in a named function used by a helper and also by an effect', 'const press = () => { el.click(); return true; };\nuseStoryMove(press, []);\nuseEffect(() => { press(); }, []);'],
  ['a press inside a plain callback (not a helper)', 'useEffect(() => { later(() => el.click()); }, []);'],
]) {
  const n = names(at2(code), 2);
  check(`${label} fires, naming file and line`, n.ok, n.detail);
}

/* ---- async seeds outside storyWork: what they change lands after the story's first commit, with the mark already clear ---- */
for (const [label, code] of [
  ["a world's async seed the harness does not wait for (Board's markRead and presence)", 'const world = (fake) => { void (async () => { await fake.markRead(t, 46, null); await fake.here(at, me); })().catch(() => {}); };'],
  ["a world's bare call to the fake, its promise dropped", "const world = (fake) => { void fake.requestCode('player@example.test', null, null); };"],
  ['a seed in an effect that sets what the story draws', 'useEffect(() => { void (async () => { setId(await api.boards()); })(); }, []);'],
  ['an async seed run as a bare statement', 'useEffect(() => { (async () => { setId(await api.boards()); })(); }, []);'],
  ['a promise chain on the fake', 'const world = (fake) => { fake.board(g).then((b) => fake.here(b, me)); };'],
]) {
  const n = names(at2(code), 2);
  check(`${label} fires, naming file and line`, n.ok, n.detail);
}
{
  /* A press after an await in a seed that is not through storyWork fires twice: the seed and the press. */
  const r = faultsOf(at2('useEffect(() => { void (async () => { await seed(); button.click(); })(); }, []);'));
  check('a .click() after an await in a seed fires, for the seed and its press', r.length === 2 && r.every((f) => f.line === 2) && r.some((f) => /seed/.test(f.what)) && r.some((f) => /\.click\(\)/.test(f.what)), JSON.stringify(r));
}
check('a seed through storyWork is clean, with its chain', faultsOf(at2("const world = (fake) => { void storyWork((async () => { await fake.markRead(t, 46, null); })()).catch(() => {});\nvoid storyWork(fake.requestCode('a', null, null));\nstoryWork(fake.board(g)).then((b) => b); };")).length === 0);
check('a dropped promise inside a helper or a play is clean', faultsOf(at2('useStoryMove(() => { void fake.post(a, b, "x", null); return true; }, []);\nexport const S = { play: async () => { void fake.post(a, b, "x", null); } };')).length === 0);
check('a void that drops no call, and a call to the fake that is not dropped, are clean', faultsOf(at2('void 0;\nvoid ready;\nfake.seed.post(t, c, "Hi");\nconst p = fake.board(g);')).length === 0);

/* ---- which files are read ---- */
{
  const n = names(at2('setTimeout(go, 1);'), 2, 'instances/divided-world/ui/whoops/Lens.board.stories.tsx');
  check("an instance's board story is read", n.ok, n.detail);
}
check('a story that is not a board story is not read (the route never serves it)', faultsOf(at2('setTimeout(go, 1);'), 'engine/ui/cards/PlayForm.stories.tsx').length === 0);
check('a test or a component is not read', faultsOf(at2('setTimeout(go, 1);'), 'engine/ui/cards/Thing.test.tsx').length === 0
  && faultsOf(at2('setTimeout(go, 1);'), 'engine/ui/cards/Thing.tsx').length === 0);
check('a board story outside engine/ and instances/ is not read', faultsOf(at2('setTimeout(go, 1);'), 'web/src/Thing.board.stories.tsx').length === 0);

/* ---- moves through the helpers, and what only looks like a timer or a move ---- */
check('a press inside useStoryMove is clean', faultsOf(at2("useStoryMove(() => { const m = document.querySelector<HTMLElement>('.kb-mark'); if (!m) return false; m.scrollIntoView?.({ block: 'center' }); m.click(); return true; }, [], 100);")).length === 0);
check('a press inside useStoryLift is clean, as inside useStoryMove, and is a press outside it a fault', faultsOf(at2("useStoryLift(() => { el.click(); return true; }, [], 100);")).length === 0 && faultsOf(at2('el.click();')).length === 1);
check('a press inside storyPoll and storyLater is clean', faultsOf(at2('storyPoll(() => { el.click(); return true; });\nstoryLater(() => el.dispatchEvent(new Event("x")), 30);')).length === 0);
check('a press in a function a helper takes by name is clean', faultsOf(at2('const step = () => { area.dispatchEvent(new PointerEvent("pointermove")); };\nconst stop = storyLoop(step, 40);\nstoryLater(() => { step(); }, 300);')).length === 0);
check('a press in storyWork\'s seed is clean', faultsOf(at2('void storyWork((async () => { await seed(); button.click(); })());')).length === 0);
check("a press in a story's play is clean", faultsOf(at2('export const S = { play: async ({ canvasElement }) => { canvasElement.querySelector("b").click(); } };')).length === 0);
check('a press in a top-level function only plays call, and in one only it calls, is clean',
  faultsOf(at2('async function near(c) { c.scrollIntoView(); window.scrollBy(0, 1); }\nasync function heard(c) { await near(c); c.click(); }\nexport const A = { play: async ({ canvasElement }) => { await heard(canvasElement); } };\nexport const B = { play: async ({ canvasElement }) => { await near(canvasElement); } };')).length === 0);
check('a play typed as a const, handed to stories by name, is clean', faultsOf(at2("const holdPick: Story['play'] = async () => { piece.dispatchEvent(new PointerEvent('pointerdown')); };\nexport const P = { play: holdPick };")).length === 0);
check('an assignment to requestAnimationFrame is not a call', faultsOf(at2('window.requestAnimationFrame = () => 0;')).length === 0);
check('a clearInterval, a cancelAnimationFrame and an unrelated .click property are not timers or moves',
  faultsOf(at2('clearInterval(t);\ncancelAnimationFrame(h);\nconst onClick = props.click;\nuserEvent.type(box, "x");')).length === 0);
check('a timer or a press in a comment or a string is not one', faultsOf(at2('// setTimeout(go, 1); el.click();\nexport const doc = "setInterval(f, 1) and b.click()";')).length === 0);

/* ---- the real tree ---- */
{
  const files = treeFiles();
  check('the guard reads board stories under engine/ and instances/, which cannot be none',
    files.some((f) => f.path.startsWith('engine/')) && files.some((f) => f.path.startsWith('instances/')));
  const r = storyMoveFaults(files);
  check('the real tree is clean', r.length === 0, r.map((f) => `${f.path}:${f.line}`).join(' '));
}

console.log(`\n  story-moves: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-story-moves: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
