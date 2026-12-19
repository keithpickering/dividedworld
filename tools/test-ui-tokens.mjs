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
import fs from 'node:fs';
import * as ui from './check-ui-tokens.mjs';

const { boardNames, tokenFaults, treeFiles, worldFaults, worldSections } = ui;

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

const fires = (file, text) => tokenFaults({ [file]: text }).filter((f) => !f.world && !f.tier);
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
check('an @font-face names the face it declares: its family descriptor is not a use', fires('engine/ui/postbit/postbit.css', `@font-face {\n  font-family: "KayfaBB Bar";\n  src: url("./bar-face.otf") format("opentype");\n}`).length === 0);
check('a family beside an @font-face still fires in its own rule', fires('engine/ui/postbit/postbit.css', `@font-face { font-family: "KayfaBB Bar"; }\n.a { font-family: "KayfaBB Bar"; }`).length === 1);
check('a color inside an @font-face still fires', fires('engine/ui/postbit/postbit.css', `@font-face { font-family: "X"; color: #fff; }`).length === 1);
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
check('a test double (test-*, never in a player\'s build) is not held to it', fires('engine/ui/cards/test-play.tsx', `const ink = { color: '#ff2bd6' };`).length === 0);
check('a screen whose name only holds test- is held to it', fires('engine/ui/cards/contest-play.tsx', `const ink = { color: '#ff2bd6' };`).length === 1);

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
  check('a stylesheet that holds a literal is also read for its literals', tokenFaults({ 'engine/ui/tokens.css': BOARD_TOKENS, 'engine/ui/x/lit.css': `/* world: board */\n.a { color: #fff; }` }, { whole: false }).length === 1);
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

/* ---- the tiers (the plan's Task 4) ---- */
const g = (css) => `/* world: glass */\n${css}`;
/** The tier faults of one stylesheet's text (a glass section opens line 1, so a declaration written on the css's first line is line 2). */
const tier = (css, lists = { objects: {}, computed: [] }, file = 'engine/ui/x/tier.css') => tokenFaults({ [file]: g(css) }, lists).filter((f) => f.tier);
/** One planted literal: one fault, on line 2, naming its property, the literal and the nearest step. */
function poison(name, css, prop, literal, nearest) {
  const r = tier(css);
  check(`${name} fires once, naming ${prop}, the literal ${literal} and ${nearest}`,
    r.length === 1 && r[0].file === 'engine/ui/x/tier.css' && r[0].line === 2 && r[0].prop === prop && r[0].literal === literal && r[0].why.includes(`nearest: ${nearest}`),
    JSON.stringify(r));
}
poison('font-size: 22px', '.a { font-size: 22px; }', 'font-size', '22px', '--kb-glass-type-read-size');
poison('font-size: 1.375rem', '.a { font-size: 1.375rem; }', 'font-size', '1.375rem', '--kb-glass-type-read-size');
poison('font-size: 46px (the plan puts it at heading, not on the tie)', '.a { font-size: 46px; }', 'font-size', '46px', '--kb-glass-type-heading-size');
poison('font-size: 28px (the plan puts it at subhead)', '.a { font-size: 28px; }', 'font-size', '28px', '--kb-glass-type-subhead-size');
poison('font-size: 30px (the plan puts it at subhead, not on the tie)', '.a { font-size: 30px; }', 'font-size', '30px', '--kb-glass-type-subhead-size');
poison('font: 700 28px/1 var(--kb-glass-font-body)', '.a { font: 700 28px/1 var(--kb-glass-font-body); }', 'font', '700 28px/1 var(--kb-glass-font-body)', '--kb-glass-type-subhead');
poison('font: 700 30px/1 var(--kb-glass-font-body)', '.a { font: 700 30px/1 var(--kb-glass-font-body); }', 'font', '700 30px/1 var(--kb-glass-font-body)', '--kb-glass-type-subhead');
poison('a space step that tokens.css does not declare', '.a { padding: var(--kb-glass-space-bogus); }', 'padding', 'var(--kb-glass-space-bogus)', '--kb-glass-space-*');
poison('a role size that tokens.css does not declare', '.a { font-size: var(--kb-glass-type-bogus-size); }', 'font-size', 'var(--kb-glass-type-bogus-size)', '--kb-glass-type-<role>-size');
poison('a weight step that is not declared', '.a { font-weight: var(--kb-glass-weight-bogus); }', 'font-weight', 'var(--kb-glass-weight-bogus)', '--kb-glass-weight-*');
poison('a leading that is not declared', '.a { line-height: var(--kb-glass-leading-bogus); }', 'line-height', 'var(--kb-glass-leading-bogus)', '--kb-glass-leading-*');
poison('a tracking that is not declared', '.a { letter-spacing: var(--kb-glass-tracking-bogus); }', 'letter-spacing', 'var(--kb-glass-tracking-bogus)', '--kb-glass-tracking-*');
poison('a measure that is not declared', '.a { margin: var(--kb-glass-measure-bogus); }', 'margin', 'var(--kb-glass-measure-bogus)', '--kb-glass-space-*, --kb-glass-measure-* or --kb-glass-control-*');
poison('a chamfer that is not declared', '.a { --kb-cut: var(--kb-glass-chamfer-9); }', '--kb-cut', 'var(--kb-glass-chamfer-9)', '--kb-glass-chamfer-*');
poison('a role of the font shorthand that is not declared', '.a { font: var(--kb-glass-type-bogus); }', 'font', 'var(--kb-glass-type-bogus)', 'a role');
poison('a derived --kb-cut', '.a { --kb-cut: calc(var(--kb-glass-chamfer-2) * .5); }', '--kb-cut', 'calc(var(--kb-glass-chamfer-2) * .5)', '--kb-glass-chamfer-*');
poison('font-size: var(--kb-glass-size-display-l) (an old size)', '.a { font-size: var(--kb-glass-size-display-l); }', 'font-size', 'var(--kb-glass-size-display-l)', '--kb-glass-type-headline-size');
poison('a literal inside clamp()', '.a { font-size: clamp(16px, 4vw, var(--kb-glass-type-body-size)); }', 'font-size', '16px', '--kb-glass-type-label-size');
poison('font: 800 20px/1 var(--kb-glass-font-body)', '.a { font: 800 20px/1 var(--kb-glass-font-body); }', 'font', '800 20px/1 var(--kb-glass-font-body)', '--kb-glass-type-label');
poison('font-weight: 700', '.a { font-weight: 700; }', 'font-weight', '700', '--kb-glass-weight-strong');
poison('font-weight: bold', '.a { font-weight: bold; }', 'font-weight', 'bold', '--kb-glass-weight-strong');
poison('line-height: 1.3', '.a { line-height: 1.3; }', 'line-height', '1.3', '--kb-glass-leading-snug');
poison('letter-spacing: 2px beside a role\'s size', '.a { font-size: var(--kb-glass-type-label-size); letter-spacing: 2px; }', 'letter-spacing', '2px', '--kb-glass-tracking-label');
poison('letter-spacing: 0.1em', '.a { letter-spacing: 0.1em; }', 'letter-spacing', '0.1em', '--kb-glass-tracking-label');
/** One planted literal inside a function: one fault on line 2, naming its property and the literal (the nearest step is the one the plain literal names). */
function poisonIn(name, css, prop, literal) {
  const r = tier(css);
  check(`${name} fires once, naming ${prop} and the literal ${literal}`, r.length === 1 && r[0].line === 2 && r[0].prop === prop && r[0].literal === literal, JSON.stringify(r));
}
poisonIn('font-weight: calc(700) (a bare number inside a function)', '.a { font-weight: calc(700); }', 'font-weight', '700');
poisonIn('font-weight: max(700, a weight step)', '.a { font-weight: max(700, var(--kb-glass-weight-strong)); }', 'font-weight', '700');
poisonIn('line-height: calc(1.3)', '.a { line-height: calc(1.3); }', 'line-height', '1.3');
poisonIn('line-height: max(1.3, a leading step)', '.a { line-height: max(1.3, var(--kb-glass-leading-snug)); }', 'line-height', '1.3');
poisonIn('letter-spacing: a tracking step times 3', '.a { letter-spacing: calc(var(--kb-glass-tracking-open) * 3); }', 'letter-spacing', '3');
poisonIn('--kb-cut: a chamfer step times 1 (a bare number inside a function; already caught as a derived cut, kept so no later change lets it through)', '.a { --kb-cut: calc(var(--kb-glass-chamfer-2) * 1); }', '--kb-cut', 'calc(var(--kb-glass-chamfer-2) * 1)');
poisonIn('letter-spacing: a control height (only the control spacing is tracking)', '.a { letter-spacing: var(--kb-glass-control-m-height); }', 'letter-spacing', 'var(--kb-glass-control-m-height)');
poisonIn('font-size: a control height (only the control sizes are type)', '.a { font-size: var(--kb-glass-control-m-height); }', 'font-size', 'var(--kb-glass-control-m-height)');
poisonIn('font-size: a control gap', '.a { font-size: var(--kb-glass-control-gap); }', 'font-size', 'var(--kb-glass-control-gap)');
check('a negated tracking step is clean', tier('.a { letter-spacing: calc(var(--kb-glass-tracking-open) * -1); }').length === 0);
check('the control sizes are type and the control spacing is tracking', tier('.a { font-size: var(--kb-glass-control-m-size); letter-spacing: var(--kb-glass-control-spacing); }').length === 0);
{
  const r = tier('.a { letter-spacing: 2px; }');
  check('letter-spacing: 2px with no size to divide by says which list', r.length === 1 && r[0].prop === 'letter-spacing' && r[0].literal === '2px' && /--kb-glass-tracking-\*/.test(r[0].why), JSON.stringify(r));
}
{
  const r = tier('.a { padding: 6px 12px; }');
  check('padding: 6px 12px fires for each length, each with its step', r.length === 2 && r.every((f) => f.line === 2 && f.prop === 'padding')
    && r[0].literal === '6px' && r[0].why.includes('nearest: --kb-glass-space-xs') && r[1].literal === '12px' && r[1].why.includes('nearest: --kb-glass-space-s'), JSON.stringify(r));
}
poison('gap: 10px', '.a { gap: 10px; }', 'gap', '10px', '--kb-glass-space-s');
poison('margin-top: calc(var(--kb-glass-space-m) + 3px)', '.a { margin-top: calc(var(--kb-glass-space-m) + 3px); }', 'margin-top', '3px', '--kb-glass-space-2xs');
poison('padding-inline: 20px', '.a { padding-inline: 20px; }', 'padding-inline', '20px', '--kb-glass-space-l');
poison('row-gap: 0.5rem', '.a { row-gap: 0.5rem; }', 'row-gap', '0.5rem', '--kb-glass-space-xs');
poison('a literal beside the frame\'s cut', '.a { --kb-cut: var(--kb-glass-chamfer-0); padding: calc(var(--kb-cut) + 6px); }', 'padding', '6px', '--kb-glass-space-xs');
poison('a literal beside a line length', '.a { margin: calc(0.5lh - 4px) 0 0; }', 'margin', '4px', '--kb-glass-space-2xs');
/* A frame's measures are held where they are set (the review of 47ff4c9): each name to its own rule, wherever it is declared. */
{
  const why = (r, ...bits) => bits.every((b) => r[0]?.why.includes(b));
  const a = tier('.a { --kb-border: 9px; padding: var(--kb-border); }');
  check('a --kb-border of 9px that a padding reads fires once, naming where it is set', a.length === 1 && a[0].line === 2 && a[0].prop === 'padding' && a[0].literal === '9px' && why(a, '--kb-border', '1px, 1.5px or 2px'), JSON.stringify(a));
  const b = tier('.a { --kb-cut-in: 13px; padding-left: var(--kb-cut-in); }');
  check('a --kb-cut-in of 13px that a padding reads fires once, naming the calc it must be', b.length === 1 && b[0].line === 2 && b[0].prop === 'padding-left' && b[0].literal === '13px' && why(b, '--kb-cut-in', 'calc(var(--kb-cut) - var(--kb-border) * 0.5858)'), JSON.stringify(b));
  const c = tier('.a { padding: calc(var(--kb-border) * 7); }');
  check('a --kb-border times 7 in a padding fires once', c.length === 1 && c[0].prop === 'padding' && c[0].literal === 'calc(var(--kb-border) * 7)' && why(c, 'a multiple of --kb-border'), JSON.stringify(c));
  const d = tokenFaults({ 'engine/ui/x/tier.css': '/* world: board */\n.b { --kb-cut: 14px; }\n/* world: glass */\n.a { padding: var(--kb-cut); }' }, { objects: {}, computed: [] }).filter((f) => f.tier);
  check('a --kb-cut of 14px set in a board section that a glass padding reads fires once, on the board line, naming the chamfer step', d.length === 1 && d[0].line === 2 && d[0].prop === 'padding' && d[0].literal === '14px' && why(d, 'nearest: --kb-glass-chamfer-0', 'set by --kb-cut'), JSON.stringify(d));
}
poison('a negative margin', '.a { margin: -6px; }', 'margin', '-6px', 'calc(-1 * var(--kb-glass-space-xs))');
poison('--kb-cut: 14px', '.a { --kb-cut: 14px; }', '--kb-cut', '14px', '--kb-glass-chamfer-0');
poison('--kb-cut: 26px', '.a { --kb-cut: 26px; }', '--kb-cut', '26px', '--kb-glass-chamfer-3');
poison('transform: skewX(-14deg)', '.a { transform: skewX(-14deg); }', 'transform', '-14deg', '--kb-glass-skew-tag');
poison('a skew in a custom property', '.a { --kb-tab-shape: skewX(-10deg); }', '--kb-tab-shape', '-10deg', '--kb-glass-skew');
poison('a var() with a literal fallback', '.a { padding: var(--kb-glass-space-m, 12px); }', 'padding', '12px', '--kb-glass-space-s');
poison('a glass name that is not a step of the tier', '.a { padding: var(--kb-glass-foo); }', 'padding', 'var(--kb-glass-foo)', '--kb-glass-space-*');
poison('unset where the plan allows inherit only', '.a { font-weight: unset; }', 'font-weight', 'unset', '--kb-glass-weight-');
{
  const r = tier('.a { --kb-control-pad: 6px 12px; }\n.b { padding: 0 var(--kb-control-pad); }');
  check('a local property fed a literal and used as a padding fires at the property\'s own line',
    r.length === 2 && r.every((f) => f.line === 2 && f.prop === 'padding' && /--kb-control-pad/.test(f.why)) && r[0].literal === '6px' && r[1].literal === '12px', JSON.stringify(r));
  check('and the same property, never used as a spacing, is not read', tier('.a { --kb-control-pad: 6px 12px; }').length === 0);
  const deep = tier('.a { --kb-x: var(--kb-y); --kb-y: 9px; }\n.b { gap: var(--kb-x); }');
  check('a local property is followed through another, to its literal', deep.length === 1 && deep[0].line === 2 && deep[0].literal === '9px', JSON.stringify(deep));
  check('a local property set from steps is clean', tier('.a { --kb-control-pad: var(--kb-glass-space-xs) calc(var(--kb-glass-space-s) * 2); }\n.b { padding: var(--kb-control-pad); }').length === 0);
  check('a local property set nowhere in the file is left to where it is set', tier('.b { padding: var(--kb-hud-measured); }').length === 0);
  check('a loop of local properties ends', tier('.a { --kb-p: var(--kb-q); --kb-q: var(--kb-p); }\n.b { padding: var(--kb-p); }').length === 0);
}
{
  const r = tokenFaults({ 'engine/ui/x/pane.tsx': `export const S = { fontSize: 22, padding: '6px 12px', gap: 0 };` }, { objects: {}, computed: [] }).filter((f) => f.tier);
  check('a style object with fontSize: 22 fires, naming the key, the line, the literal and the role', r.length === 3 && r[0].line === 1 && r[0].prop === 'fontSize' && r[0].literal === '22' && r[0].why.includes('nearest: --kb-glass-type-read-size'), JSON.stringify(r));
  check('and a padding string in it fires for each length, while gap: 0 is clean', r[1].prop === 'padding' && r[1].literal === '6px' && r.every((f) => f.literal !== '0'), JSON.stringify(r));
  const f = (src) => tokenFaults({ 'engine/ui/x/o.tsx': src }, { objects: {}, computed: [] }).filter((x) => x.tier);
  check('a weight, a leading and a tracking given as numbers fire', f(`const s = { fontWeight: 700, lineHeight: 1.3, letterSpacing: 2 };`).length === 3);
  check('a negative number fires, and a ternary branch is read', f(`const s = { marginTop: -6, gap: on ? 10 : 'var(--kb-glass-space-m)' };`).length === 2);
  check('the allowed forms in a style object are clean', f(`const s = { fontSize: 'var(--kb-glass-type-body-size)', fontWeight: 'var(--kb-glass-weight-strong)', lineHeight: 'normal', letterSpacing: 0, padding: 0, paddingInline: 'var(--kb-glass-space-m)', margin: '0 auto', gap: 'var(--kb-glass-space-s)', rowGap: '1px' };`).length === 0);
  check('a skewX in a script string fires', f(`const s = { transform: 'skewX(-10deg)' };`).length === 1);
  check('a key that is no type or spacing key is not read', f(`const s = { width: 22, zIndex: 3, flex: 1, opacity: 0.5 };`).length === 0);
}
{
  const r = tokenFaults({ 'engine/ui/x/a.css': g('.a { top: 0; }') }, { objects: { 'engine/ui/x/gone.css': 'a drawn object' }, computed: [], whole: true }).filter((f) => f.tier);
  check('a path in OBJECTS that is no tracked file fails', r.length === 1 && r[0].file === 'engine/ui/x/gone.css' && /OBJECTS/.test(r[0].why) && /no tracked/.test(r[0].why), JSON.stringify(r));
  const obj = tokenFaults({ 'engine/ui/x/obj.css': g('.a { padding: 6px 12px; font: 800 20px/1 Arial; --kb-cut: 14px; transform: skewX(-14deg); letter-spacing: 3px; }') }, { objects: { 'engine/ui/x/obj.css': 'a drawn object' }, computed: [], whole: true }).filter((f) => f.tier);
  check('an OBJECTS file holding anything has no tier fault', obj.length === 0, JSON.stringify(obj));
  const board = tokenFaults({ 'engine/ui/x/board.css': `/* world: board */\n.a { padding: 6px; font-size: 22px; gap: 10px; --kb-cut: 14px; transform: skewX(-14deg); }` }, { objects: {}, computed: [] }).filter((f) => f.tier);
  check('a board section holding padding: 6px (and the rest) is not held to the tiers', board.length === 0, JSON.stringify(board));
  const mixed = tokenFaults({ 'engine/ui/x/mixed.css': `/* world: board */\n.a { padding: 6px; }\n/* world: glass */\n.b { padding: 6px; }\n/* world: board */\n.c { padding: 6px; }` }, { objects: {}, computed: [] }).filter((f) => f.tier);
  check('a file of three sections is held to the tiers in its glass section alone', mixed.length === 1 && mixed[0].line === 4, JSON.stringify(mixed));
  check('a comment is not a declaration', tier('/* padding: 6px; font-size: 22px */\n.a { top: 0; }').length === 0);
  check('the exported lists name a reason for each object, and the ten the owner chose (PackOpening.tsx joined with Task 9 of the glass screens plan)', Object.keys(ui.OBJECTS).sort().join() === [
    'engine/ui/cards/hand-board.css', 'engine/ui/cards/marks.css', 'engine/ui/cards/postcard.css', 'engine/ui/glass/ban-stamp.css',
    'engine/ui/orbs/orbs-board.css', 'engine/ui/orbs/orbs.css', 'engine/ui/reactions/reactions-board.css', 'engine/ui/vending/PackOpening.tsx', 'engine/ui/vending/opening.css', 'engine/ui/vending/pack.css',
  ].join() && Object.values(ui.OBJECTS).every((why) => typeof why === 'string' && why.length > 20), Object.keys(ui.OBJECTS ?? {}).join());
}
{
  /* COMPUTED: a declaration the owner named is exempt; an entry that matches nothing fails; the rest of its file is still read. */
  const F = 'engine/ui/x/computed.css';
  const entry = (selector, property) => ({ file: F, selector, property, why: 'worked out from what no step can say' });
  const run = (css, entries, file = F) => tokenFaults({ [file]: g(css) }, { objects: {}, computed: entries, whole: true }).filter((f) => f.tier);
  const none = run('.a { top: 0; }', [entry('.gone', 'padding')]);
  check('a COMPUTED entry that names no declaration fails, naming the selector and property', none.length === 1 && none[0].file === F && /COMPUTED/.test(none[0].why) && none[0].literal.includes('.gone') && none[0].prop === 'padding', JSON.stringify(none));
  const otherSel = run('.a { padding: 6px; }\n.b { padding: 6px; }', [entry('.b', 'padding')]);
  check('a declaration in a COMPUTED file but another selector is still checked', otherSel.length === 1 && otherSel[0].line === 2 && otherSel[0].literal === '6px', JSON.stringify(otherSel));
  const otherProp = run('.b { padding: 6px; margin: 6px; }', [entry('.b', 'padding')]);
  check('a declaration of the entry\'s selector but another property is still checked', otherProp.length === 1 && otherProp[0].prop === 'margin', JSON.stringify(otherProp));
  const ok = run('.b { padding: 6px 12px; }', [entry('.b', 'padding')]);
  check('the exempt declaration passes', ok.length === 0, JSON.stringify(ok));
  const nested = run('@media (max-width: 500px) {\n .x, .kb-c[data-k] > legend { padding-block: 7px; }\n}', [entry('.kb-c[data-k] > legend', 'padding-block')]);
  check('a selector in a list, in a media block, with its own spacing, matches', nested.length === 0, JSON.stringify(nested));
  const W = ":where(:root[data-s]:not([data-s='100'])) .kb-c > legend";
  const where = run(`${W} { padding-block: 7px; }`, [entry(W, 'padding-block')]);
  check('an entry names its selector as written, its :where() included, and exempts that rule', where.length === 0, JSON.stringify(where));
  const bare = run(`${W} { padding-block: 7px; }`, [entry('.kb-c > legend', 'padding-block')]);
  check('an entry without the rule\'s :where() is not that rule: the declaration fires and the entry fails', bare.length === 2, JSON.stringify(bare));
  const pair = run('.b { font-size: 10px; font-size: clamp(1px, 2px, 3px); }', [entry('.b', 'font-size')]);
  check('several declarations of the property in the one matched rule are exempt (a fallback pair)', pair.length === 0, JSON.stringify(pair));
  const twice = run('.b { padding: 6px; }\n.b { padding: 7px; }', [entry('.b', 'padding')]);
  check('a second rule with the same selector fails the entry, and nothing is exempt', twice.length >= 1 && twice.some((f) => /more than one rule/.test(f.why)) && twice.some((f) => f.literal === '6px'), JSON.stringify(twice));
  const media = run('.b { padding: 6px; }\n@media (min-width: 1px) { .b { padding: 7px; } }', [entry('.b', 'padding')]);
  check('the same selector again in an @media block is a second rule, and fails', media.some((f) => /more than one rule/.test(f.why)), JSON.stringify(media));
  const trailing = run('.b:where(.x) { padding: 6px; }', [entry('.b', 'padding')]);
  check('a trailing :where() makes another selector: it is checked and the entry fails', trailing.length === 2 && trailing.some((f) => f.literal === '6px') && trailing.some((f) => /does not declare/.test(f.why)), JSON.stringify(trailing));
  const ancestor = run(':where(.kb-turn) .b { padding: 6px; }', [entry('.b', 'padding')]);
  check('an ancestor :where() makes another selector: it is checked and the entry fails', ancestor.length === 2 && ancestor.some((f) => f.literal === '6px'), JSON.stringify(ancestor));
  const prefix = run('.b-x { padding: 6px; }', [entry('.b', 'padding')]);
  check('a selector that only starts with the entry\'s is not exempt', prefix.length === 2 && prefix.some((f) => f.literal === '6px'), JSON.stringify(prefix));
  const boardOnly = tokenFaults({ [F]: `/* world: board */\n.b { padding: 6px; }` }, { objects: {}, computed: [entry('.b', 'padding')], whole: true }).filter((f) => f.tier);
  check('an entry that matches only a declaration in a board section fails as unmatched', boardOnly.length === 1 && /does not declare/.test(boardOnly[0].why), JSON.stringify(boardOnly));
  const inObjects = tokenFaults({ [F]: g('.b { padding: 6px; }') }, { objects: { [F]: 'a drawn object, sized against its own box' }, computed: [entry('.b', 'padding')], whole: true }).filter((f) => f.tier);
  check('an entry naming a file in OBJECTS fails', inObjects.length === 1 && /OBJECTS/.test(inObjects[0].why) && /COMPUTED/.test(inObjects[0].why), JSON.stringify(inObjects));
  const script = tokenFaults({ 'engine/ui/x/s.tsx': 'export const a = 1;' }, { objects: {}, computed: [{ file: 'engine/ui/x/s.tsx', selector: '.b', property: 'padding', why: 'worked out from what no step can say' }], whole: true }).filter((f) => f.tier);
  check('an entry naming a script fails: COMPUTED is for stylesheets', script.length === 1 && /stylesheet/.test(script[0].why), JSON.stringify(script));
  const names = tokenFaults({ 'engine/ui/glass/tokens.css': ':root { --a: 1px; }' }, { objects: {}, computed: [{ file: 'engine/ui/glass/tokens.css', selector: ':root', property: '--a', why: 'worked out from what no step can say' }], whole: true }).filter((f) => f.tier);
  check('an entry naming a names file the check does not read fails', names.length === 1 && /stylesheet/.test(names[0].why), JSON.stringify(names));
  const elsewhere = run('.b { padding: 6px; }', [entry('.b', 'padding')], 'engine/ui/x/other.css');
  check('an entry for another file does not exempt this one (and fails where it is named)', elsewhere.length === 2 && elsewhere.some((f) => f.line === 2 && f.literal === '6px') && elsewhere.some((f) => /no tracked file/.test(f.why)), JSON.stringify(elsewhere));
  check('the exported COMPUTED names the three the owner named, each with a reason', Array.isArray(ui.COMPUTED) && ui.COMPUTED.map((e) => `${e.file.split('/').pop()} ${e.selector} ${e.property}`).sort().join('|') === [
    'characters.css .kb-class-name font-size', 'characters.css .kb-class-name line-height', "characters.css :where(:root[data-kb-text-size]:not([data-kb-text-size='100'])) .kb-class-cards[data-kb-overflow] > legend padding-block", 'wardrobe.css .kb-wardrobe-room padding',
  ].join('|') && ui.COMPUTED.every((e) => typeof e.why === 'string' && e.why.length > 20), JSON.stringify(ui.COMPUTED));
  check('there is no PENDING list: the tiers hold every stylesheet but those in OBJECTS', !('PENDING' in ui));
  const unlisted = tokenFaults({ 'engine/ui/x/todo.css': g('.a { padding: 6px; font-size: 22px; }') }, { objects: {}, computed: [] }).filter((f) => f.tier);
  check('a stylesheet in no list is held to the tiers: no list skips a file', unlisted.length === 2, JSON.stringify(unlisted));
}
{
  const allowed = [
    '.a { font: var(--kb-glass-type-body); }', '.a { font: inherit; }',
    '.a { font-size: var(--kb-glass-type-label-size); }', '.a { font-size: inherit; }', '.a { font-size: 0.8em; }', '.a { font-size: 90%; }',
    '.a { font-size: clamp(var(--kb-glass-type-body-size), 4vw, var(--kb-glass-type-headline-size)); }',
    '.a { font-size: min(var(--kb-glass-type-display-size), calc(10vw + 2cqi)); }',
    '.a { font-size: max(var(--kb-glass-type-lead-size), 3cqw); }', '.a { font-size: calc(var(--kb-glass-type-body-size) * 1.2); }',
    '.a { font-size: var(--kb-glass-control-m-size); }',
    '.a { font-weight: var(--kb-glass-weight-strong); }', '.a { font-weight: inherit; }',
    '.a { line-height: var(--kb-glass-leading-open); }', '.a { line-height: normal; }', '.a { line-height: inherit; }',
    '.a { letter-spacing: var(--kb-glass-tracking-wide); }', '.a { letter-spacing: var(--kb-glass-type-eyebrow-tracking); }', '.a { letter-spacing: var(--kb-glass-type-label-tracking); }',
    '.a { letter-spacing: normal; }', '.a { letter-spacing: 0; }', '.a { letter-spacing: var(--kb-glass-control-spacing); }',
    '.a { padding: var(--kb-glass-space-m) var(--kb-glass-measure-gutter); }', '.a { padding: 0; margin: 0 auto; }', '.a { margin: auto; }',
    '.a { padding-inline: 50%; margin-block: 2em; }', '.a { border-top: var(--kb-glass-line-edge) solid var(--kb-glass-text); padding-top: 1px; }',
    '.a { gap: var(--kb-glass-control-gap); }', '.a { gap: normal; }', '.a { row-gap: 1px; column-gap: var(--kb-glass-space-xs); }',
    '.a { margin-top: calc(var(--kb-glass-space-m) + 1px); }', '.a { margin-left: calc(-1 * var(--kb-glass-space-s)); }',
    '.a { padding: calc(100% - var(--kb-glass-space-l)) 0; }', '.a { padding: max(var(--kb-glass-space-s), env(safe-area-inset-bottom)); }',
    '.a { padding: var(--kb-glass-space-m, 0); }', '.a { margin-block-start: -1px; }',
    '.a { --kb-cut: var(--kb-glass-chamfer-2); }',
    /* A room that clears a frame's own cut, and a length of the line it stands beside, are measures, not literals. */
    '.a { --kb-cut: var(--kb-glass-chamfer-0); padding: var(--kb-glass-space-xs) calc(var(--kb-cut) + var(--kb-glass-space-xs)); }',
    '.a { --kb-cut: var(--kb-glass-chamfer-0); --kb-border: 1px; --kb-cut-in: calc(var(--kb-cut) - var(--kb-border) * 0.5858); padding-left: calc(var(--kb-cut-in) - var(--kb-border)); }',
    '.a { margin: calc(0.5lh - var(--kb-glass-space-xs) / 2) 0 0; }',
    '.a { --kb-border: 1.5px; --kb-cut: var(--kb-glass-chamfer-1); margin: calc(-1 * var(--kb-border)) calc(var(--kb-border) * -1) 0 var(--kb-border); }',
    '.a { transform: skewX(var(--kb-glass-skew-slam)); }', '.a { transform: skewX(var(--kb-glass-skew)); }', '.a { transform: skewX(var(--kb-glass-skew-tag)) translateY(2px); }',
    '.a { transform: skewX(calc(var(--kb-glass-skew) * -1)); }', '.a { transform: skewX(calc(-1 * var(--kb-glass-skew-tag))); }',
    '.a { width: 22px; height: 6px; top: 10px; border-radius: 3px; transform: rotate(-4deg); }',
  ];
  for (const css of allowed) {
    const r = tier(css);
    check(`the allowed form is clean: ${css.slice(5, -2)}`, r.length === 0, JSON.stringify(r));
  }
  check('a skew calc that does not negate fires', tier('.a { transform: skewX(calc(var(--kb-glass-skew) * 2)); }').length === 1);
}

/* ---- from the Task 4 quality review ---- */
{
  const gone = tokenFaults({ 'engine/ui/x/a.css': g('.a { top: 0; }') }, { objects: { 'engine/ui/x/gone.css': 'a drawn object' }, computed: [] }).filter((f) => f.tier);
  check('the existence of a listed path is checked unless the caller opts out: omitting `whole` still fails a path that is gone', gone.length === 1, JSON.stringify(gone));
  check('and a caller with a partial file set opts out with whole: false', tokenFaults({ 'engine/ui/x/a.css': g('.a { top: 0; }') }, { objects: { 'engine/ui/x/gone.css': 'r' }, computed: [], whole: false }).filter((f) => f.tier).length === 0);
  const f = (src, file = 'engine/ui/x/o.tsx') => tokenFaults({ [file]: src }, { objects: {}, computed: [], whole: false }).filter((x) => x.tier);
  check('a JSX attribute gap={8} is clean: the plan reads the keys of an object', f(`export const A = () => <Stack gap={8} padding="6px" fontSize={22} />;`).length === 0, JSON.stringify(f(`export const A = () => <Stack gap={8} />;`)));
  check('and the object { gap: 8 } fires', f(`const s = { gap: 8 };`).length === 1);
  check('a JSX style object is an object: <div style={{ gap: 8 }} /> fires', f(`export const A = () => <div style={{ gap: 8 }} />;`).length === 1);
  const k = f(`const s = { 'font-size': '22px', "padding-top": 5, 'line-height': 1.3 };`);
  check('kebab-case keys are read: a quoted font-size, padding-top and line-height each fire', k.length === 3 && k[0].prop === 'font-size' && k[0].literal === '22px' && k[1].prop === 'padding-top' && k[1].literal === '5' && k[2].literal === '1.3', JSON.stringify(k));
  const tpl = f('const s = { padding: `${n}px 4px` };');
  check('a template with substitutions and a literal part holding a digit fires', tpl.length === 1 && tpl[0].prop === 'padding' && /4px/.test(tpl[0].literal), JSON.stringify(tpl));
  check('a template that is a number with its unit fires', f('const s = { fontSize: `${n}px` };').length === 1);
  check('a template of substitutions and steps alone is clean', f('const s = { padding: `var(--kb-glass-space-m) ${x}`, gap: `${a}` };').length === 0);
  check('a template whose literal parts are only 0 and auto is clean', f('const s = { padding: `0 ${x}`, margin: `0 auto ${x}` };').length === 0, JSON.stringify(f('const s = { padding: `0 ${x}`, margin: `0 auto ${x}` };')));
  check('font-size: 0 fires: the plan\'s row does not list it', tier('.a { font-size: 0; }').length === 1);
}

/* ---- the display face carries its own weight (docs/plans/2026-12-03-glass-scales-plan.md, Weights) ---- */
{
  const face = (css, file = 'engine/ui/x/tier.css') => tokenFaults({ [file]: g(css) }, { objects: {}, computed: [], whole: false }).filter((f) => f.tier && f.face);
  const r1 = face('.a { font-family: var(--kb-glass-font-display); }');
  check('a rule naming the display face fires, on its line', r1.length === 1 && r1[0].literal === '--kb-glass-font-display' && /\.kb-glass-display/.test(r1[0].why), JSON.stringify(r1));
  const r2 = face('.a { font-weight: var(--kb-glass-weight-display); }');
  check('a rule naming the display weight fires', r2.length === 1 && r2[0].literal === '--kb-glass-weight-display', JSON.stringify(r2));
  const r3 = face('.a { --kb-title-face: var(--kb-glass-font-display); }\n.b { font-family: var(--kb-title-face); }');
  check('a custom property feeding the face fires where it names it', r3.length === 1 && r3[0].line > 1, JSON.stringify(r3));
  const r4 = face('.a { --kb-title-weight: var(--kb-glass-weight-display, 400); }\n.b { font-weight: var(--kb-title-weight); }');
  check('a custom property feeding the weight fires', r4.length === 1, JSON.stringify(r4));
  const r5 = face('.a { font: 400 22px/1 var(--kb-glass-font-display); }');
  check('the font shorthand with the face fires', r5.length === 1 && r5[0].prop === 'font', JSON.stringify(r5));
  check('a role is clean: font: var(--kb-glass-type-heading)', face('.a { font: var(--kb-glass-type-heading); }').length === 0);
  check('the body face and the glass weights are clean', face('.a { font-family: var(--kb-glass-font-body); font-weight: var(--kb-glass-weight-strong); }').length === 0);
  check('base.css, where .kb-glass-display lives, may name both', face('.kb-glass-display { font-family: var(--kb-glass-font-display); font-weight: var(--kb-glass-weight-display); }', 'engine/ui/glass/base.css').length === 0);
  check('a drawn object (OBJECTS) may name the face', tokenFaults({ 'engine/ui/x/o.css': g('.a { font-family: var(--kb-glass-font-display); }') }, { objects: { 'engine/ui/x/o.css': 'a drawn object' }, computed: [], whole: false }).filter((f) => f.face).length === 0);
  check('base.css may hold the face-only class beside .kb-glass-display', face('.kb-glass-display,\n.kb-glass-display-face { font-family: var(--kb-glass-font-display); font-weight: var(--kb-glass-weight-display); }', 'engine/ui/glass/base.css').length === 0);
  const copy = face('.kb-glass-display-face { font-family: var(--kb-glass-font-display); font-weight: var(--kb-glass-weight-display); }', 'engine/ui/x/copy.css');
  check('the face-only rule written in any other stylesheet fires on both properties', copy.length === 2 && copy[0].prop === 'font-family' && copy[1].prop === 'font-weight', JSON.stringify(copy));
  check('a role that carries the face is clean: font: var(--kb-glass-type-subhead)', face('.a { font: var(--kb-glass-type-subhead); letter-spacing: var(--kb-glass-tracking-open); }').length === 0);
  const rw = face('.a { font: var(--kb-glass-type-subhead); font-weight: var(--kb-glass-weight-strong); }');
  check('a block that sets a display role and then a weight fires', rw.length === 1 && rw[0].prop === 'font-weight' && /role/.test(rw[0].why), JSON.stringify(rw));
  const rf = face('.a { font: var(--kb-glass-type-heading); font-family: var(--kb-glass-font-body); }');
  check('a block that sets a display role and then a family fires', rf.length === 1 && rf[0].prop === 'font-family', JSON.stringify(rf));
  check('a body role with a weight of its own is clean', face('.a { font: var(--kb-glass-type-title); font-weight: var(--kb-glass-weight-quiet); }').length === 0);
  {
    /* The display roles are read from tokens.css, never listed: a glass whose title role is in the display face holds the title to the rule too. */
    const tokens = fs.readFileSync(new URL('../engine/ui/glass/tokens.css', import.meta.url), 'utf8').replace(/(--kb-glass-type-title:[^;]*)var\(--kb-glass-font-body\)/, '$1var(--kb-glass-font-display)');
    const moved = tokenFaults({ 'engine/ui/glass/tokens.css': tokens, 'engine/ui/x/tier.css': g('.a { font: var(--kb-glass-type-title); font-weight: var(--kb-glass-weight-quiet); }') }, { objects: {}, computed: [], whole: false }).filter((f) => f.tier && f.face);
    check('a role moved to the display face in tokens.css is held as a display role (the roles are read, not listed)', tokens.includes('--kb-glass-type-title:') && /--kb-glass-type-title:[^;]*--kb-glass-font-display/.test(tokens) && moved.length === 1 && moved[0].prop === 'font-weight', JSON.stringify(moved));
  }
  check('a display role with a size of its own is clean', face('.a { font: var(--kb-glass-type-heading); font-size: clamp(1px, 2cqi, var(--kb-glass-type-heading-size)); }').length === 0);
  const scr = (src) => tokenFaults({ 'engine/ui/x/o.tsx': src }, { objects: {}, computed: [], whole: false }).filter((f) => f.face);
  check('a comment in a script that names the face is clean', scr('// the display face is --kb-glass-font-display\n/* and --kb-glass-weight-display */\nconst a = 1;').length === 0, JSON.stringify(scr('// --kb-glass-font-display\nconst a = 1;')));
  check('a template string naming the weight fires, on its line', (() => { const r = scr('const a = 1;\nconst s = `var(--kb-glass-weight-display)`;'); return r.length === 1 && r[0].line === 2; })());
  const sc = tokenFaults({ 'engine/ui/x/o.tsx': 'const s = { fontFamily: "var(--kb-glass-font-display)" };' }, { objects: {}, computed: [], whole: false }).filter((f) => f.face);
  check('a style object naming the face fires', sc.length === 1, JSON.stringify(sc));
  check('apply.ts, which writes the weight, is not read for it', tokenFaults({ 'engine/ui/glass/apply.ts': "out['--kb-glass-weight-display'] = '400';" }, { objects: {}, computed: [], whole: false }).filter((f) => f.face).length === 0);
}

/* ---- the look's tiers (docs/plans/2026-12-03-glass-screens-plan.md, Task 2): the bloom, the edge's color and weight, a strength, the fills ---- */
{
  const F = 'engine/ui/x/look.css';
  const look = (css, file = F, extra = {}) => tokenFaults({ [file]: g(css) }, { objects: {}, computed: [], whole: false, ...extra }).filter((f) => f.look);
  const one = (name, css, kind, line, literal, use) => {
    const r = look(css).filter((f) => f.look === kind);
    check(name, r.length === 1 && r[0].look === kind && r[0].file === F && r[0].line === line && r[0].literal.includes(literal) && use.test(r[0].why), JSON.stringify(r));
  };
  /* One poison for each row of the plan's table (the world comment is line 1). */
  one('a box-shadow glow fires as a bloom, naming the file, the line and the value', '.a {\n  box-shadow: 0 0 18px var(--kb-glass-neon);\n}', 'bloom', 3, '18px', /bloom|glow/);
  one('a text-shadow glow fires as a bloom', '.a { text-shadow: 0 0 30px var(--kb-glass-neon); }', 'bloom', 2, '30px', /keyline|earned|delete/);
  one('a drop-shadow() in a filter fires as a bloom', '.a { filter: drop-shadow(0 0 8px var(--kb-glass-neon)); }', 'bloom', 2, 'drop-shadow', /keyline|earned|delete/);
  one('a blur() in a filter fires as a bloom', '.a { filter: blur(4px); }', 'bloom', 2, 'blur(4px)', /delete|earned|bloom/);
  one('a backdrop-filter fires as a bloom', '.a { backdrop-filter: blur(5px); }', 'bloom', 2, 'blur(5px)', /scrim|pane|backdrop/);
  one('a -webkit-backdrop-filter fires too', '.a { -webkit-backdrop-filter: blur(5px); }', 'bloom', 2, 'blur(5px)', /scrim|pane|backdrop/);
  one('a border colored by a color-mix fires as an edge color, naming the token to use', '.a { border: var(--kb-glass-line-edge) solid color-mix(in srgb, var(--kb-glass-text) var(--kb-glass-strength-soft), transparent); }', 'edge-color', 2, 'color-mix', /--kb-glass-edge-lo|--kb-glass-edge-hi/);
  one('the plan\'s own border poison: a 22% mix of the text color', '.a { border: var(--kb-glass-line-edge) solid color-mix(in srgb, var(--kb-glass-text) 22%, transparent); }', 'edge-color', 2, 'color-mix', /--kb-glass-edge-lo/);
  one('a border 1.5px wide fires as an edge weight, naming the nearest line', '.a { border: 1.5px solid var(--kb-glass-neon); }', 'edge-weight', 2, '1.5px', /--kb-glass-line-frame/);
  one('an outline of 3px restated fires as an edge weight, naming the focus ring', '.a { outline: 3px solid var(--kb-glass-text-hi); }', 'edge-weight', 2, '3px', /--kb-glass-focus/);
  one('a color-mix at a literal percentage fires as a strength, naming the nearest step', '.a { background: color-mix(in srgb, var(--kb-glass-neon) 14%, transparent); }', 'strength', 2, '14%', /--kb-glass-strength-soft/);
  one('a fill of the old strong panel fires, naming the pane fill', '.a { background: var(--kb-glass-panel-strong); }', 'fills', 2, 'panel-strong', /--kb-glass-pane-solid/);
  one('a fill of the old soft panel fires, naming the control fill or a Pane', '.a { background: var(--kb-glass-panel-soft); }', 'fills', 2, 'panel-soft', /--kb-glass-control|Pane/);
  one('a selector naming .kb-glass-cut-panel fires, naming Pane', '.kb-glass-cut-panel.kb-x { top: 0; }', 'fills', 2, 'kb-glass-cut-panel', /Pane/);
  one('a selector naming .kb-glass-cut-dialog fires', '.kb-x .kb-glass-cut-dialog::after { top: 0; }', 'fills', 2, 'kb-glass-cut-dialog', /Pane/);
  /* A screen's own property fed a literal and then used as a border is followed one step, and the fault lands on the property's line. */
  {
    const r = look('.a {\n  --kb-x-edge: color-mix(in srgb, var(--kb-glass-text) 22%, transparent);\n  border: var(--kb-glass-line-edge) solid var(--kb-x-edge);\n}').filter((f) => f.look === 'edge-color');
    check('a local property fed a literal mix and used as a border fires on the property\'s line', r.length === 1 && r[0].line === 3 && /--kb-x-edge/.test(r[0].why), JSON.stringify(r));
  }
  {
    const r = look('.a {\n  --kb-x-w: 1.5px;\n  border: var(--kb-x-w) solid var(--kb-glass-neon);\n}').filter((f) => f.look === 'edge-weight');
    check('a local width fed a literal and used as a border fires on the property\'s line', r.length === 1 && r[0].line === 3, JSON.stringify(r));
  }
  check('a local property set nowhere in the file is left (an inline style sets it)', look('.a { border: var(--kb-glass-line-edge) solid var(--kb-x-set-elsewhere); }').length === 0);
  /* The rest of each row's shapes. */
  check('border-color, border-left, column-rule and outline-color are read for a color-mix', [
    '.a { border-color: color-mix(in srgb, white 20%, transparent); }',
    '.a { border-left: var(--kb-glass-line-side) solid color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-mid), transparent); }',
    '.a { column-rule: var(--kb-glass-line-edge) solid color-mix(in srgb, white 20%, transparent); }',
    '.a { outline-color: color-mix(in srgb, white 20%, transparent); }',
  ].every((css) => look(css).some((f) => f.look === 'edge-color')));
  check('border-width, border-top-width, outline-width and border-left are read for a literal width', ['border-width: 2px', 'border-top-width: 3px', 'outline-width: 2px', 'border-left: 4px solid var(--kb-glass-neon)'].every((d) => look(`.a { ${d}; }`).some((f) => f.look === 'edge-weight')));
  check('a ring in a color-mix fires as an edge color, and a ring of a literal width as an edge weight', look('.a { box-shadow: 0 0 0 var(--kb-glass-line-edge) color-mix(in srgb, white 20%, transparent); }').some((f) => f.look === 'edge-color') && look('.a { box-shadow: 0 0 0 2px var(--kb-glass-neon); }').some((f) => f.look === 'edge-weight'));
  check('a box-shadow with a second, blurred layer fires on the blur alone', (() => { const r = look('.a { box-shadow: 0 0 0 var(--kb-glass-line-edge) var(--kb-glass-neon), 0 0 12px var(--kb-glass-neon); }'); return r.length === 1 && r[0].look === 'bloom'; })());
  check('a blur through a local property is followed one step', look('.a {\n  --kb-x-glow: 0 0 12px var(--kb-glass-neon);\n  box-shadow: var(--kb-x-glow);\n}').filter((f) => f.look === 'bloom').length === 1);
  check('a color-mix with no strength, and one with a percentage on the second color, fire', look('.a { background: color-mix(in srgb, var(--kb-glass-neon), transparent); }').some((f) => f.look === 'strength') && look('.a { background: color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-soft), transparent 20%); }').some((f) => f.look === 'strength'));
  check('a strength name that is not a step fires', look('.a { background: color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-bold), transparent); }').some((f) => f.look === 'strength'));
  check('a literal mix is read in a custom property, and a nested mix too', look('.a { --kb-x: color-mix(in srgb, var(--kb-glass-neon) 40%, transparent); }').length === 1 && look('.a { background: color-mix(in srgb, color-mix(in srgb, var(--kb-glass-neon) 40%, transparent) var(--kb-glass-strength-mid), transparent); }').length === 1);
  check('the nearest step is the stronger on a tie: 45% is -strong, 24% is -soft or -mid by distance', /strength-strong/.test(look('.a { background: color-mix(in srgb, var(--kb-glass-neon) 45%, transparent); }')[0]?.why ?? '') && /strength-mid/.test(look('.a { background: color-mix(in srgb, var(--kb-glass-neon) 25%, transparent); }')[0]?.why ?? ''));
  check('a strength worked out from a custom property\'s alpha (calc(var(--x) * 100%)) is clean, and a calc() with a literal in it is not', look('.a { background: color-mix(in srgb, var(--kb-x-ink, transparent) calc(var(--kb-x-alpha, 0) * 100%), transparent); }').length === 0 && look('.a { background: color-mix(in srgb, var(--kb-x-ink) calc(var(--kb-x-alpha, 0) * 100% + 20%), transparent); }').length === 1);
  /* The allowed forms are clean. */
  check('a ring at a line weight in a token\'s color is clean', look('.a { box-shadow: 0 0 0 var(--kb-glass-line-frame) var(--kb-glass-neon), inset 0 0 0 var(--kb-glass-line-edge) var(--kb-glass-edge-lo); }').length === 0);
  check('box-shadow, text-shadow, filter and backdrop-filter of none are clean', look('.a { box-shadow: none; text-shadow: none; filter: none; backdrop-filter: none; }').length === 0);
  check('an edge of tokens, currentColor and transparent is clean', look('.a { border: var(--kb-glass-line-edge) solid var(--kb-glass-edge-lo); border-top: 0; border-left-color: currentColor; border-bottom: var(--kb-glass-line-side) solid transparent; outline: var(--kb-glass-focus); outline-offset: 2px; }').length === 0);
  check('a calc() of line weights is clean, and so is outline: none and border: 0', look('.a { border-width: calc(var(--kb-glass-line-edge) * 2); outline: none; border: 0; border-style: solid; }').length === 0);
  /* A switch: a local strength set only to 0% or 100% draws exactly one of its two tokens wherever it rests, and a transition between them passes through blends of two guarded colors (the glass's solid stand-in, docs/plans/2026-12-17-glass-stand-in-design.md). Any other setting is a strength and fires. */
  check('a local strength set only to 0% and 100% (a switch) is clean, and one also set to 40% fires on that setting', look('.a { --kb-sw: 0%; background: color-mix(in srgb, var(--kb-glass-neon) var(--kb-sw), var(--kb-glass-text)); }\n.b .a { --kb-sw: 100% !important; }').length === 0 && look('.a { --kb-sw: 0%; background: color-mix(in srgb, var(--kb-glass-neon) var(--kb-sw), var(--kb-glass-text)); }\n.b .a { --kb-sw: 40%; }').filter((f) => f.look === 'strength' && f.line === 2).length === 1);
  check('a strength step on the second color is clean, and a literal percentage there fires', look('.a { background: color-mix(in srgb, var(--kb-glass-neon), var(--kb-glass-text) var(--kb-glass-strength-mid)); }').filter((f) => f.look === 'strength').length === 0 && look('.a { background: color-mix(in srgb, var(--kb-glass-neon), var(--kb-glass-text) 35%); }').some((f) => f.look === 'strength'));
  check('a color-mix at a strength step is clean, toward a token or transparent', look('.a { background: color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-soft), transparent); color: color-mix(in srgb, var(--kb-glass-text) var(--kb-glass-strength-strong), var(--kb-glass-ground)); }').length === 0);
  check('a local property used as a border, set from a token, is clean', look('.a {\n  --kb-x-edge: var(--kb-glass-edge-hi);\n  border: var(--kb-glass-line-edge) solid var(--kb-x-edge);\n}').length === 0);
  check('a system color on an edge is clean under forced-colors', look('@media (forced-colors: active) { .a { border-color: CanvasText; outline: var(--kb-glass-line-mark) solid Highlight; } }').length === 0);
  check('a shadow whose blur is a var() or a calc() is a bloom, read by position', ['0 0 var(--r) red', '0 0 var(--kb-glow) red', '0 0 calc(2px * 3) red', 'inset 0 0 var(--r) var(--kb-glass-neon)', 'red 0 0 var(--r)'].every((v) => look(`.a { box-shadow: ${v}; }`).filter((f) => f.look === 'bloom').length === 1), JSON.stringify(['0 0 var(--r) red', '0 0 calc(2px * 3) red'].map((v) => look(`.a { box-shadow: ${v}; }`))));
  check('a ring at a line weight, a hard offset and a lone token color are no bloom', ['0 0 0 var(--kb-glass-line-frame) var(--kb-glass-neon)', '2px 2px var(--kb-glass-neon)', '0 0 var(--kb-glass-neon)', '0 0 0 var(--kb-glass-neon)'].every((v) => look(`.a { box-shadow: ${v}; }`).filter((f) => f.look === 'bloom').length === 0));
  check('a hard-offset shadow with no blur is no bloom', look('.a { box-shadow: 2px 2px 0 var(--kb-glass-neon); text-shadow: 1px 1px 0 var(--kb-glass-neon); }').length === 0);
  check('a board section holding a blurred shadow is not read for the look', tokenFaults({ [F]: `/* world: board */\n.a { box-shadow: 0 0 18px var(--kb-x); border: 1.5px solid red; }` }, { objects: {}, computed: [], whole: false }).filter((f) => f.look).length === 0);
  check('an OBJECTS file holding anything is not read for the look', tokenFaults({ [F]: g('.a { box-shadow: 0 0 18px var(--kb-glass-neon); border: 1.5px solid color-mix(in srgb, white 20%, transparent); background: var(--kb-glass-panel); }') }, { objects: { [F]: 'a drawn object' }, computed: [], whole: false }).filter((f) => f.look).length === 0);
  {
    const css = '.a { backdrop-filter: blur(5px); box-shadow: 0 0 18px var(--kb-glass-bloom); filter: drop-shadow(0 0 2px var(--kb-glass-field)); text-shadow: 0 0 9px var(--kb-glass-bloom); }';
    const light = { 'engine/ui/glass/calm.css': 'the calm\'s feather' };
    const inLight = tokenFaults({ 'engine/ui/glass/calm.css': g(css) }, { objects: {}, computed: [], whole: false, light }).filter((f) => f.look);
    check('a LIGHT file holding a blur has no bloom fault', inLight.length === 0, JSON.stringify(inLight));
    check('the same blur in a file not in LIGHT fires four times', look(css, 'engine/ui/x/not-light.css', { light }).filter((f) => f.look === 'bloom').length === 4);
    check('a LIGHT file is still read for the other tiers', tokenFaults({ 'engine/ui/glass/calm.css': g('.a { border: 1.5px solid var(--kb-glass-neon); }') }, { objects: {}, computed: [], whole: false, light }).filter((f) => f.look === 'edge-weight').length === 1);
  }
  check('LIGHT is exported, names base.css and calm.css and a reason for each', Object.keys(ui.LIGHT ?? {}).sort().join() === 'engine/ui/glass/base.css,engine/ui/glass/calm.css' && Object.values(ui.LIGHT ?? {}).every((why) => typeof why === 'string' && why.length > 20), Object.keys(ui.LIGHT ?? {}).join());
  {
    const r = tokenFaults({ 'engine/ui/x/a.css': g('.a { top: 0; }') }, { objects: {}, computed: [], light: { 'engine/ui/x/gone.css': 'where the blur is drawn' }, whole: true }).filter((f) => f.tier);
    check('a path in LIGHT that is no tracked file fails', r.length === 1 && r[0].file === 'engine/ui/x/gone.css' && /LIGHT/.test(r[0].why) && /no tracked/.test(r[0].why), JSON.stringify(r));
  }
  /* In a script. */
  {
    const s = (src, file = 'engine/ui/x/o.tsx') => tokenFaults({ [file]: src }, { objects: {}, computed: [], whole: false }).filter((f) => f.look);
    const r = s(`const a = 1;\nconst st = { boxShadow: '0 0 12px red' };`);
    check('a style object with boxShadow: 0 0 12px red fires as a bloom, on its line', r.length === 1 && r[0].look === 'bloom' && r[0].line === 2 && /0 0 12px red/.test(r[0].literal), JSON.stringify(r));
    check('textShadow, filter and backdropFilter strings fire, and so do kebab-case keys', s(`const a = { textShadow: '0 0 4px var(--kb-glass-neon)' }; const b = { filter: 'blur(2px)' }; const c = { backdropFilter: 'blur(3px)' }; const d = { 'box-shadow': '0 0 5px x' };`).length === 4);
    check('a ternary branch is read', s(`const a = { boxShadow: on ? '0 0 8px var(--kb-glass-neon)' : 'none' };`).length === 1);
    check('none is clean, and so is an unrelated key', s(`const a = { boxShadow: 'none', filter: 'none', width: '0 0 12px', dropShadow: 1 };`).length === 0);
    check('an assignment to .style.boxShadow of a literal fires as a bloom, on its line', (() => { const r = s(`const a = 1;\nel.style.boxShadow = '0 0 9px red';`); return r.length === 1 && r[0].look === 'bloom' && r[0].line === 2 && r[0].prop === 'boxShadow'; })(), JSON.stringify(s(`el.style.boxShadow = '0 0 9px red';`)));
    check('textShadow, filter and backdropFilter assignments, by dot, bracket and template, fire', s("a.style.textShadow = '0 0 4px x'; b.style.filter = `blur(2px)`; c.style.backdropFilter = 'blur(3px)'; d.style['boxShadow'] = '0 0 5px x';").length === 4);
    check('a style assignment of none, of an unrelated key or of a non-literal is clean', s(`el.style.boxShadow = 'none'; el.style.width = '0 0 9px'; el.style.boxShadow = value; el.boxShadow = '0 0 9px red';`).length === 0);
    check('a template of substitutions alone, or of blank parts, is no fault with an empty literal', s('const a = { boxShadow: `${x}` }; el.style.filter = `${a} ${b}`;').length === 0, JSON.stringify(s('const a = { boxShadow: `${x}` };')));
    check('a template whose literal parts show a blur fires, naming the parts read', (() => { const r = s('const a = { boxShadow: `0 0 ${n}px red` }; const b = { filter: `blur(${n}px)` };'); return r.length === 2 && r.every((f) => f.look === 'bloom' && f.literal.trim() !== ''); })(), JSON.stringify(s('const a = { boxShadow: `0 0 ${n}px red` };')));
    check('a template whose literal parts show no blur is skipped', s('const a = { boxShadow: `0 0 0 ${w} var(--kb-glass-neon)` };').length === 0, JSON.stringify(s('const a = { boxShadow: `0 0 0 ${w} var(--kb-glass-neon)` };')));
    check('an OBJECTS script holding a shadow is not read', tokenFaults({ 'engine/ui/x/o.tsx': `const a = { boxShadow: '0 0 12px var(--kb-glass-neon)' };` }, { objects: { 'engine/ui/x/o.tsx': 'a drawn object' }, computed: [], whole: false }).filter((f) => f.look).length === 0);
  }
  /* The pointer's lit state: a :hover reaching a lit control or a glass button sits inside @media (hover: hover) (the Task 8 final review). */
  {
    const F2 = 'engine/ui/x/hover.css';
    const h = (css, file = F2, objects = {}) => tokenFaults({ [file]: g(css) }, { objects, computed: [], light: {}, whole: false }).filter((f) => f.hover);
    const poison = '.kb-hud-turn .kb-hud-class.kb-glass-lit:hover { background: none; }';
    check('a :hover on a lit control outside @media (hover: hover) fires, naming the selector and the line', (() => { const r = h(`\n${poison}`); return r.length === 1 && /kb-glass-lit:hover/.test(r[0].literal) && r[0].line >= 2 && /hover: hover/.test(r[0].why); })(), JSON.stringify(h(poison)));
    check('a :hover on a glass button, in a selector list, outside the media fires once for each selector that reaches it', h('.kb-glass-button:disabled:hover, .kb-glass-button[aria-disabled="true"]:hover, .a:hover { background: none; }').length === 2);
    check('the same rules inside @media (hover: hover) are clean, nested media or not', h(`@media (hover: hover) { ${poison} }`).length === 0 && h(`@media (hover: hover) { @media (min-width: 1px) { ${poison} } }`).length === 0);
    check('a :hover on something that is not a lit control or a glass button is clean, and a lit control under the keys is clean', h('.a:hover { color: red; } .kb-glass-lit:focus-visible { color: red; } .kb-glass-lit-host:hover { color: red; }').length === 0);
    check('a rule after a media block is read outside it', h(`@media (hover: hover) { .a { color: red; } } ${poison}`).length === 1);
    check('an OBJECTS stylesheet is not read', h(poison, F2, { [F2]: 'a drawn object' }).length === 0);
    check('a :hover on a glass tab outside the media fires (the light lights a tab too), and inside it is clean', h('.kb-glass-tab:hover { background: none; }').length === 1 && h('@media (hover: hover) { .kb-glass-tab:hover { background: none; } }').length === 0);
    check('@media not all and (hover: hover) is not hover media, so a lit :hover inside it fires', h(`@media not all and (hover: hover) { ${poison} }`).length === 1);
  }
  /* No list to add to (the glass screens plan, Task 11): a literal in any tier fails in any glass section, and nothing exempts a file. */
  {
    const P = 'engine/ui/x/screen.css';
    const run = (css, file = P, extra = {}) => tokenFaults({ [file]: g(css) }, { objects: {}, computed: [], light: {}, whole: true, ...extra });
    check('LOOK_PENDING is gone: it is no export, and a path given as one is read like any other', /** @type {Record<string, unknown>} */ (ui).LOOK_PENDING === undefined && run('.a { box-shadow: 0 0 18px var(--kb-glass-neon); }', P, { lookPending: [P] }).filter((f) => f.look === 'bloom').length === 1);
    check('a planted glow in a glass stylesheet fails with no list to hide in', run('.a { box-shadow: 0 0 18px var(--kb-glass-neon); }').filter((f) => f.look === 'bloom').length === 1);
    check('a planted var(--kb-glass-panel) fails with no list to hide in', run('.a { background: var(--kb-glass-panel); }').filter((f) => f.look === 'fills').length === 1);
    check('a planted .kb-glass-cut-panel selector fails with no list to hide in', run('.kb-glass-cut-panel { top: 0; }').filter((f) => f.look === 'fills').length === 1);
    check('the glass\'s own base.css has no exemption: its retired classes and fills fail there too', run('.kb-glass-cut-panel { top: 0; }\n.kb-glass-cut-dialog::after { background: var(--kb-glass-panel); }', 'engine/ui/glass/base.css').filter((f) => f.look === 'fills').length === 3);
    check('a literal in a tier fails in a glass stylesheet: a literal strength and a 1.5px edge', run('.a { background: color-mix(in srgb, var(--kb-glass-neon) 14%, transparent); border: 1.5px solid var(--kb-glass-neon); }').filter((f) => f.look === 'strength' || f.look === 'edge-weight').length === 2);
    const S = 'engine/ui/x/screen.tsx';
    check('a planted glow in a glass script fails with no list to hide in', tokenFaults({ [S]: `const a = { boxShadow: '0 0 12px x' };` }, { objects: {}, computed: [], light: {}, whole: true }).filter((f) => f.look === 'bloom').length === 1);
    check('a partial set of files names nothing missing', run('.a { top: 0; }', P, { whole: false }).filter((f) => f.tier).length === 0);
  }
  /* SCRIPT_SKIP: scriptFaults skips a script by exact name (issue #1545: a post's rendered BBCode is the board's world). */
  {
    const R = 'engine/ui/bbcode/render.tsx';
    const src = 'const a = { textShadow: `0 0 0.2em ${c}, 0 0 0.45em ${c}` };';
    const run = (file, extra = {}) => tokenFaults({ [file]: src }, { objects: {}, computed: [], light: {}, whole: false, ...extra });
    check('the BBCode renderer holding a text-shadow is clean, and is no pending file', run(R).filter((f) => f.look).length === 0, JSON.stringify(run(R)));
    check('the same text-shadow in a glass script still fires', run('engine/ui/glass/X.tsx').filter((f) => f.look === 'bloom').length === 1, JSON.stringify(run('engine/ui/glass/X.tsx')));
    check('a similarly named path still fires (render2, and a glass/bbcode/render)', run('engine/ui/bbcode/render2.tsx').filter((f) => f.look).length === 1 && run('engine/ui/glass/bbcode/render.tsx').filter((f) => f.look).length === 1);
    check('SCRIPT_SKIP is exported, names only the BBCode renderer and gives a reason', Object.keys(ui.SCRIPT_SKIP ?? {}).join() === R && Object.values(ui.SCRIPT_SKIP ?? {}).every((why) => typeof why === 'string' && why.length > 20), Object.keys(ui.SCRIPT_SKIP ?? {}).join());
    const gone = tokenFaults({ [R]: 'const a = 1;' }, { objects: {}, computed: [], light: {}, scriptSkip: { [R]: 'a reason that is long enough', 'engine/ui/x/gone.tsx': 'a reason that is long enough' }, whole: true }).filter((f) => f.tier);
    check('a path in SCRIPT_SKIP that is no tracked file fails', gone.length === 1 && gone[0].file === 'engine/ui/x/gone.tsx' && /SCRIPT_SKIP/.test(gone[0].why) && /no tracked/.test(gone[0].why), JSON.stringify(gone));
  }
}

/* ---- the real tree ---- */
{
  const files = treeFiles();
  const r = tokenFaults(files, { whole: true });
  check('the real tree is clean', r.length === 0, JSON.stringify(r));
}

console.log(`\n  ui-tokens: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-ui-tokens: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
