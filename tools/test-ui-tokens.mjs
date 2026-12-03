/**
 * Tests for the guard in tools/check-ui-tokens.mjs.
 *
 *   node tools/test-ui-tokens.mjs
 *
 * The guard holds the engine's screens to their tokens: a color, a font family or a border color
 * written as a literal anywhere in engine/ui/ but tokens.css is a piece of one instance's look
 * baked into the engine, and a theme (a CSS file of overrides) can no longer reach it. So each
 * place a literal can hide (a stylesheet's declaration, a shorthand, a style object, an SVG
 * attribute) is planted here and must fire, and each thing that only looks like one (a token, a
 * keyword, a comment, a class name) must stay clean. The last case runs the guard over the real
 * tree, so a guard that has gone quiet over nothing fails here.
 *
 * The world labels have their own block: `fires` leaves a world fault out, so the literal cases above
 * stay about literals, and `world` reads only the world faults.
 */
import { boardNames, tokenFaults, treeFiles, worldFaults, worldSections } from './check-ui-tokens.mjs';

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

const fires = (file, text) => tokenFaults({ [file]: text }).filter((f) => !f.world);
const world = (file, text, tokens = BOARD_TOKENS) => tokenFaults({ 'engine/ui/tokens.css': tokens, [file]: text }).filter((f) => f.world);

/* A stand-in for engine/ui/tokens.css: the board's names are read from it, so the poisons plant their own. */
const BOARD_TOKENS = ':root { --kb-fg: #000; --kb-size-small: 0.86rem; --kb-font-body: Verdana, sans-serif; }';

/* ---- the plan's poisons ---- */
{
  const r = fires('engine/ui/frame/Frame.tsx', `export const Frame = () => <div style={{ background: '#fff' }} />;`);
  check('a #fff in an engine/ui component\'s style fires', r.length === 1, JSON.stringify(r));
  check('and it names the file, the line and the literal', r[0]?.file === 'engine/ui/frame/Frame.tsx' && r[0]?.line === 1 && r[0]?.literal === '#fff', JSON.stringify(r));
}
{
  const r = fires('engine/ui/base.css', `.kb-frame {\n  font-family: Arial;\n}`);
  check('a font-family: Arial in base.css fires', r.length === 1 && r[0]?.line === 2, JSON.stringify(r));
}

/* ---- colors in stylesheets ---- */
check('a hex color in a declaration fires', fires('engine/ui/base.css', `.a { color: #000000; }`).length === 1);
check('an rgb() color fires', fires('engine/ui/base.css', `.a { background: rgb(0 0 0 / 50%); }`).length === 1);
check('an hsl() color fires', fires('engine/ui/base.css', `.a { color: hsla(0, 0%, 0%, 1); }`).length === 1);
check('an oklch() color fires', fires('engine/ui/base.css', `.a { color: oklch(70% 0.1 200); }`).length === 1);
check('a named color fires', fires('engine/ui/base.css', `.a { color: white; }`).length === 1);
check('a border color literal in a shorthand fires', fires('engine/ui/base.css', `.a { border: 1px solid black; }`).length === 1);
check('a border-top-color literal fires', fires('engine/ui/base.css', `.a { border-top-color: GRAY; }`).length === 1);
check('a shadow color literal fires', fires('engine/ui/base.css', `.a { box-shadow: 0 1px 2px #0004; }`).length === 1);
check('a color inside a gradient fires', fires('engine/ui/base.css', `.a { background: linear-gradient(red, var(--kb-bg)); }`).length === 1);
check('a fallback inside var() still fires: it is a literal a theme cannot reach', fires('engine/ui/base.css', `.a { color: var(--kb-fg, #000); }`).length === 1);

/* ---- fonts in stylesheets ---- */
check('a quoted family fires', fires('engine/ui/base.css', `.a { font-family: "Courier New", monospace; }`).length === 1);
check('a generic family alone fires: it is still a family', fires('engine/ui/base.css', `.a { font-family: monospace; }`).length === 1);
check('a family in the font shorthand fires', fires('engine/ui/base.css', `.a { font: bold 12px Verdana, sans-serif; }`).length === 1);

/* ---- colors and fonts in components ---- */
check('a hex in a style object fires', fires('engine/ui/x.tsx', `const s = { borderColor: '#123456' };`).length === 1);
check('a named color in a style object fires', fires('engine/ui/x.tsx', `const s = { color: 'white' };`).length === 1);
check('a fontFamily literal fires', fires('engine/ui/x.tsx', `const s = { fontFamily: 'Verdana' };`).length === 1);
check('an SVG fill attribute literal fires', fires('engine/ui/orbs/Orb.tsx', `export const O = () => <circle fill="#e74c3c" r={4} />;`).length === 1);
check('an SVG stroke named color fires', fires('engine/ui/orbs/Orb.tsx', `export const O = () => <circle stroke="black" r={4} />;`).length === 1);
check('a color in a template literal fires', fires('engine/ui/x.ts', 'const css = `color: rgb(1, 2, 3)`;').length === 1);
check('a .ts file is read too', fires('engine/ui/x.ts', `export const c = '#abc';`).length === 1);

/* ---- from the Task 1 quality review: where a literal hid ---- */
check('a custom property set to a literal outside tokens.css fires', fires('engine/ui/base.css', `:root { --kb-local: #fff; }\n.a { color: var(--kb-local); }`).length === 1);
check('a hex in a property the color list does not name fires', fires('engine/ui/base.css', `.a { -webkit-text-fill-color: #fff; }`).length === 1);
check('a gradient in a mask or border-image fires', fires('engine/ui/base.css', `.a { mask-image: linear-gradient(#000, transparent); border-image: linear-gradient(red, blue) 1; }`).length === 2);
check('a hex inside a longer style value in a script fires', fires('engine/ui/x.tsx', `const s = { textDecoration: 'underline #000', filter: 'drop-shadow(0 0 2px #000)' };`).length === 2);
check('a named color in a ternary under a color key fires', fires('engine/ui/x.tsx', `const s = { color: on ? 'red' : 'var(--kb-fg)' };`).length === 1);
check('a named color in a JSX expression attribute fires', fires('engine/ui/x.tsx', `export const O = () => <circle fill={'black'} />;`).length === 1);
check('a named color in a JSX ternary attribute fires', fires('engine/ui/x.tsx', `export const O = () => <circle fill={on ? 'black' : 'none'} />;`).length === 1);
check('a computed color key fires', fires('engine/ui/x.tsx', `const s = { ['color']: 'white' };`).length === 1);
check('a declaration string inside a script fires', fires('engine/ui/x.ts', `const css = 'border: 1px solid black;';`).length === 1);
check('a template with substitutions fires', fires('engine/ui/x.ts', 'const css = `color: ${x}; border-color: #000`;').length === 1);
check('a family in a script\'s font shorthand fires', fires('engine/ui/x.tsx', `const s = { font: 'bold 12px Verdana' };`).length === 1);
check('a token in a script\'s font shorthand is clean', fires('engine/ui/x.tsx', `const s = { font: 'bold 12px var(--kb-font-mono)' };`).length === 0);
check('a custom property set to a token or a length outside tokens.css is clean', fires('engine/ui/base.css', `.a { --kb-hud-height: 3.2em; --kb-local: var(--kb-fg); }`).length === 0);

/* ---- what only looks like a literal ---- */
check('a token is clean', fires('engine/ui/base.css', `.a { color: var(--kb-fg); border: 1px solid var(--kb-rule); font: bold 12px/1.4 var(--kb-font-mono); }`).length === 0);
check('the keywords are clean', fires('engine/ui/base.css', `.a { color: inherit; background: transparent; border-color: currentColor; outline: none; fill: currentcolor; }`).length === 0);
check('color-mix of tokens is clean', fires('engine/ui/base.css', `.a { background: color-mix(in srgb, var(--kb-fg) 20%, transparent); }`).length === 0);
check('a comment is not a literal', fires('engine/ui/base.css', `/* color: #fff; font-family: Arial */\n.a { color: var(--kb-fg); }`).length === 0);
check('a selector or class name that is a color word is clean', fires('engine/ui/base.css', `.kb-red .white > a:hover { color: var(--kb-fg); }`).length === 0);
check('an id selector that looks like hex is clean', fires('engine/ui/base.css', `#fade { color: var(--kb-fg); }`).length === 0);
check('a url() is not read for colors', fires('engine/ui/base.css', `.a { background: url(./black.svg) no-repeat; }`).length === 0);
check('a JS comment is not a literal', fires('engine/ui/x.tsx', `// color: '#fff'\nexport const a = 1;`).length === 0);
check('a permalink fragment is not a color', fires('engine/ui/x.tsx', `const href = '#post-142'; const id = '#abc-def';`).length === 0);
check('a class name string is clean', fires('engine/ui/x.tsx', `const c = 'kb-orb kb-orb--red white';`).length === 0);
check('a font weight and size in the shorthand are clean', fires('engine/ui/base.css', `.a { font: italic bold 11px/1.2 var(--kb-font-body); }`).length === 0);
check('tokens.css may hold the values', fires('engine/ui/tokens.css', `:root { --kb-fg: #000; --kb-font-body: Verdana, sans-serif; }`).length === 0);
check('the glass tokens.css may hold the values', fires('engine/ui/glass/tokens.css', `:root { --kb-glass-neon: #9ef4ff; --kb-glass-font-display: Anton, sans-serif; }`).length === 0);
check('a glass component holding #ff2bd6 fires', fires('engine/ui/glass/Smoke.tsx', `export const S = () => <rect fill="#ff2bd6" />;`).length === 1);
check('the glass base.css holding #ff2bd6 fires', fires('engine/ui/glass/base.css', `.a { color: #ff2bd6; }`).length === 1);
check('the glass calm.css reading a token is clean', fires('engine/ui/glass/calm.css', `.a::before { background: var(--kb-glass-ground); }`).length === 0);
check('a board story is held to it as any other source is', fires('engine/ui/account/X.board.stories.tsx', `const t = { page: '#e5e5e5' };`).length === 1);
check('any other story is held to it', fires('engine/ui/account/X.stories.tsx', `const t = { color: '#e5e5e5' };`).length === 1);
check('a tokens.css anywhere else under engine/ui/ is held to it', fires('engine/ui/glass/sub/tokens.css', `:root { --kb-x: #fff; }`).length === 1);
check('a file outside engine/ui is not held to it (an instance holds the values)', fires('instances/divided-world/ui/theme.css', `:root { --kb-fg: #000; }`).length === 0);
check('a test file is not held to it (it may assert a computed color)', fires('engine/ui/x.test.tsx', `expect(c).toBe('#000');`).length === 0);

/* ---- the world labels ---- */
{
  const r = world('engine/ui/x/plain.css', `/* header */\n.a { color: var(--kb-glass-text); }`);
  check('a stylesheet with no world comment fires', r.length === 1 && r[0].literal === 'no world comment', JSON.stringify(r));
  check('and it names the file and the line of the first rule', r[0]?.file === 'engine/ui/x/plain.css' && r[0]?.line === 2, JSON.stringify(r));
}
{
  const r = world('engine/ui/x/late.css', `.a { color: var(--kb-glass-text); }\n/* world: glass */\n.b { color: var(--kb-glass-text); }`);
  check('a rule above the first world comment fires', r.length === 1 && r[0].literal === 'a rule above the first world comment' && r[0].line === 1, JSON.stringify(r));
}
{
  const r = world('engine/ui/x/arena.css', `/* header */\n/* world: arena */\n.a { color: var(--kb-glass-text); }`);
  check('a world comment with any other word fires', r.length === 1 && r[0].line === 2 && /arena/.test(r[0].literal), JSON.stringify(r));
  const spelled = world('engine/ui/x/a.css', `/* world:glass */\n.a { top: 0; }`);
  check('a world comment in another spelling fires too', spelled.length === 1 && spelled[0].line === 1 && /exactly \/\* world: glass \*\/ or/.test(spelled[0].why) && spelled[0].literal === '/* world: glass */', JSON.stringify(spelled));
  const wordy = world('engine/ui/x/a.css', `/* world: glass, mostly */\n.a { top: 0; }`);
  check('a world comment with more words in it fires', wordy.length === 1 && wordy[0].line === 1 && /exactly \/\* world: glass \*\/ or/.test(wordy[0].why) && wordy[0].literal === '/* world: glass, mostly */', JSON.stringify(wordy));
}
{
  const r = world('engine/ui/x/board-reads-glass.css', `/* world: board */\n.a {\n  color: var(--kb-glass-text);\n}`);
  check('a board section reading var(--kb-glass-text) fires', r.length === 1 && r[0].line === 3 && r[0].literal === '--kb-glass-text', JSON.stringify(r));
  check('a glass token behind a fallback in a board section fires', world('engine/ui/x/a.css', `/* world: board */\n.a { color: var(--kb-fg, var(--kb-glass-text)); }`).length === 1);
}
{
  const r = world('engine/ui/x/glass-reads-board.css', `/* world: glass */\n.a {\n  font-size: var(--kb-size-small);\n}`);
  check('a glass section reading var(--kb-size-small) fires', r.length === 1 && r[0].line === 3 && r[0].literal === '--kb-size-small', JSON.stringify(r));
  check('a name the board file declares is a board name, not a name from a list in the check', world('engine/ui/x/a.css', `/* world: glass */\n.a { color: var(--kb-fg); }`).length === 1
    && world('engine/ui/x/a.css', `/* world: glass */\n.a { color: var(--kb-fg); }`, ':root { --kb-other: 1; }').length === 0);
}
{
  const two = `/* header */\n/* world: glass */\n.a { color: var(--kb-glass-text); }\n/* world: board */\n.b { color: var(--kb-fg); font-size: var(--kb-size-small); }\n/* world: glass */\n.c { color: var(--kb-glass-text); }`;
  check('a file with two sections each reading its own tokens is clean', world('engine/ui/x/two.css', two).length === 0, JSON.stringify(world('engine/ui/x/two.css', two)));
  check('a world comment under a header comment, then its rules, is clean', world('engine/ui/x/one.css', `/*\n * header\n */\n/* world: board */\n.a { color: var(--kb-fg); }`).length === 0);
  check('a world comment quoted inside a header comment opens nothing', worldSections(`/*\n/* world: glass */\n*/\n/* world: board */\n.a { top: 0; }`).length === 1);
  const s = worldSections(two);
  check('worldSections gives each section its world, its line and its last line', s.length === 3 && s[0].world === 'glass' && s[0].line === 2 && s[0].end === 3 && s[1].world === 'board' && s[1].end === 5 && s[2].end === 7, JSON.stringify(s));
  check('a stylesheet that holds a literal is also read for its literals', tokenFaults({ 'engine/ui/tokens.css': BOARD_TOKENS, 'engine/ui/x/lit.css': `/* world: board */\n.a { color: #fff; }` }).length === 1);
  check('the names files are not read for a world', world('engine/ui/glass/tokens.css', `:root { --kb-glass-x: 1; }`).length === 0);
  check('boardNames reads what tokens.css declares and not the glass names', [...boardNames(':root { --kb-fg: 1; --kb-glass-x: 2; }\n/* --kb-ghost: 3 */')].join() === '--kb-fg');
  check('worldFaults is pure: the same text gives the same faults', JSON.stringify(worldFaults('a.css', two, boardNames(BOARD_TOKENS))) === '[]');
}

/* ---- a world comment stands between rules ---- */
{
  const inList = world('engine/ui/x/list.css', `/* world: glass */\n.a,\n.b,\n/* world: board */\n\n.c { color: var(--kb-fg); }`);
  check('a world comment inside a selector list fires', inList.length >= 1 && inList.some((f) => f.line === 4 && /selector list/.test(f.why)), JSON.stringify(inList));
  const inBlock = world('engine/ui/x/block.css', `/* world: glass */\n.a {\n  top: 0;\n/* world: board */\n  left: 0;\n}`);
  check('a world comment inside a declaration block fires', inBlock.some((f) => f.line === 4 && /inside a block/.test(f.why)), JSON.stringify(inBlock));
  check('a world comment after an @import or a closed rule is clean', world('engine/ui/x/ok.css', `/* world: board */\n@import "./a.css";\n/* world: glass */\n.a { top: 0; }\n/* world: board */\n@media (min-width: 1px) { .b { top: 0; } }\n/* world: glass */\n.c { top: 0; }`).length === 0);
}

/* ---- from the Task 3 quality review ---- */
{
  const str = world('engine/ui/x/str.css', `/* world: glass */\n.a{content:"{"}\n.b{content:'{{'}\n/* world: board */\n.c{top:0}`);
  check('a brace inside a string is not a block: the next world comment is clean', str.length === 0, JSON.stringify(str));
  const url = world('engine/ui/x/url.css', `/* world: glass */\n.a{background:url(data:image/svg+xml,%3Csvg{)}\n.b{background:url("x{.svg")}\n/* world: board */\n.c{top:0}`);
  check('a brace inside a url() is not a block either', url.length === 0, JSON.stringify(url));
  const wrapped = world('engine/ui/x/wrap.css', `/* world: glass */\n.a {\n  color: var(\n    --kb-fg\n  );\n}`);
  check('a var( with its name on the next line is still read, and reported on the name\'s line', wrapped.length === 1 && wrapped[0].line === 4 && wrapped[0].literal === '--kb-fg', JSON.stringify(wrapped));
  const media = world('engine/ui/x/media.css', `/* world: glass */\n@media (min-width: 1px) {\n  .a { top: 0; }\n/* world: board */\n  .b { top: 0; }\n}`);
  check('a world comment inside an @media block fires', media.length === 1 && media[0].line === 4 && /inside a block/.test(media[0].why), JSON.stringify(media));
  const inline = world('engine/ui/x/inline.css', `/* world: glass */\n.a { top: 0; } /* world: board */ .b { top: 0; }`);
  check('a world comment on the same line as a rule fires as not on a line of its own', inline.length === 1 && inline[0].line === 2 && /stands on a line of its own/.test(inline[0].why), JSON.stringify(inline));
  const alone = world('engine/ui/x/inline-only.css', `.a { top: 0; } /* world: glass */ .b { top: 0; }`);
  check('and with no label before it, it is that fault as well as the missing label', alone.some((f) => f.line === 1 && /stands on a line of its own/.test(f.why)) && alone.some((f) => f.literal === 'no world comment'), JSON.stringify(alone));
}

/* ---- the real tree ---- */
{
  const files = treeFiles();
  const r = tokenFaults(files);
  check('the real tree is clean', r.length === 0, JSON.stringify(r));
}

console.log(`\n  ui-tokens: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-ui-tokens: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
