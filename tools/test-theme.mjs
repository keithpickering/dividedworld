/**
 * Tests for the guard in tools/check-theme.mjs.
 *
 *   node tools/test-theme.mjs
 *
 * The guard holds every instance's theme to the theme contract: a stylesheet of `--kb-*` custom
 * properties under the three selectors the engine's tokens use, and nothing else. A theme that
 * also writes `.kb-hud { display: none }` hides the HUD or a game effect from every player; one
 * that zeroes a size token makes the text vanish. Both look right in review of the colors and
 * change no test, so each is planted here and must fire, and the real tree runs last so a guard
 * gone quiet over nothing fails here.
 */
import { gamePieceFaults, themeFaults, themeHrefFaults, treeFiles } from './check-theme.mjs';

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

const THEME = 'instances/divided-world/ui/theme.css';
const fires = (text, file = THEME) => themeFaults({ [file]: text });
const GOOD = `/* a theme */
:root { --kb-fg: #000; --kb-size-body: 0.8125rem; --kb-line: 1.45; }
@media (prefers-color-scheme: dark) {
  :root:not([data-kb-mode="light"]) { --kb-fg: #fff; }
}
:root[data-kb-mode="dark"] { --kb-fg: #fff; }
:root[data-kb-mode="light"] { --kb-fg: #000; }
`;

/* ---- the plan's poisons ---- */
{
  const house = treeFiles()[THEME] ?? '';
  const r = fires(`${house}\n.kb-hud { display: none }\n`);
  check('.kb-hud { display: none } appended to the house theme fires', r.length >= 1 && /\.kb-hud/.test(r[0]?.why ?? ''), JSON.stringify(r));
  check('the house theme itself is read (the poison above is appended to real text)', house.includes(':root'));
}
{
  const r = fires(GOOD.replace('--kb-size-body: 0.8125rem', '--kb-size-body: 0'));
  check('--kb-size-body: 0 fires', r.length === 1 && /size-body/.test(r[0]?.why ?? ''), JSON.stringify(r));
}

{
  /* A later block over the real ones: the browser applies it, so the file no longer says what the page shows. */
  const house = treeFiles()[THEME] ?? '';
  const r = fires(`${house}
:root { --kb-fg: #fefefe; }
@media (prefers-color-scheme: dark) {
  :root:not([data-kb-mode="light"]) { --kb-fg: #000001; }
}
:root[data-kb-mode="dark"] { --kb-fg: #000001; }
`);
  check('a second :root, device-dark and chosen-dark block appended to the house theme each fire',
    r.length === 3 && r.every((f) => /a second block/.test(f.why)), JSON.stringify(r));
}

{
  /* The board's column width is a size too (the owner's 960px word): at 0 every board page is an empty column. */
  const r = fires(GOOD.replace('--kb-line: 1.45;', '--kb-line: 1.45; --kb-board-max: 0;'));
  check('--kb-board-max: 0 fires', r.length === 1 && /board-max/.test(r[0]?.why ?? ''), JSON.stringify(r));
  const calc = fires(GOOD.replace('--kb-line: 1.45;', '--kb-line: 1.45; --kb-board-max: calc(100% - 1px);'));
  check('--kb-board-max as a calc() fires', calc.length === 1 && /board-max/.test(calc[0]?.why ?? ''), JSON.stringify(calc));
  check('--kb-board-max: 960px is clean', fires(GOOD.replace('--kb-line: 1.45;', '--kb-line: 1.45; --kb-board-max: 960px;')).length === 0);
}

/* ---- an outside image can watch who reads a page ---- */
{
  const r = fires(GOOD.replace(':root { --kb-fg: #000;', ':root { --kb-banner-bg: url(https://example.com/x.gif); --kb-fg: #000;'));
  check('--kb-banner-bg: url(https://example.com/x.gif) fires', r.length === 1 && /url\(/.test(r[0]?.why ?? '') && /banner-bg/.test(r[0]?.why ?? ''), JSON.stringify(r));
  check('a url() hidden in a layer, in uppercase, or with a space is still refused',
    [`linear-gradient(#fff, #eee), url(x.png)`, `URL(x.png)`, `url (x.png)`, `image-set(url("x.png") 1x)`].every((v) => fires(`:root { --kb-head-bg: ${v}; }`).length === 1));
  check('a CSS escape in a function name is refused: browsers decode \\75rl( into url(',
  [String.raw`\75rl(x.png)`, String.raw`u\72l(x.png)`, String.raw`\55RL(x.png)`, String.raw`linear-gradient(#fff, #eee), \75 rl(x.png)`, String.raw`i\6d age-set("x.png" 1x)`, String.raw`#fff \
`].every((v) => fires(`:root { --kb-head-bg: ${v}; }`).length === 1),
  JSON.stringify([String.raw`\75rl(x.png)`, String.raw`u\72l(x.png)`, String.raw`\55RL(x.png)`].map((v) => fires(`:root { --kb-head-bg: ${v}; }`).length)));
check('a backslash inside a quoted string is not an escape in a function name and is let through',
  fires(`:root { --kb-font-x: "a\\"b"; }`).length === 0);
check('image(), cross-fade(), -webkit-cross-fade() and element() fetch or copy a picture and are refused',
  ['image(x.png)', 'IMAGE (x.png)', 'cross-fade(#fff, #000)', '-webkit-cross-fade(#fff, #000)', 'element(#a)', 'linear-gradient(#fff, #eee), image("x.png")'].every((v) => fires(`:root { --kb-head-bg: ${v}; }`).length === 1));
check('a trailing !important does not hide a fetch', fires(`:root { --kb-head-bg: url(x.png) !important; }`).length === 1);
check('in the dark blocks too', fires(`${GOOD}`.replace('--kb-fg: #fff; }\n}', '--kb-fg: #fff; --kb-nav-bg: url(//x.test/a.png); }\n}')).length === 1);
  check('a gradient is clean', fires(`:root { --kb-head-bg: linear-gradient(#fff, #2b2b2b); }`).length === 0);
}

/* ---- an SVG written into the theme fetches nothing, and is read for anything that would ---- */
{
  const svg = (inner, open = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' fill='none'>`) => `url("data:image/svg+xml,${open}${inner}</svg>")`;
  const ok = svg(`<path fill='%230a1448' d='M4 19C4 11 11 5 20 5Z'/>`);
  const one = (v) => fires(`:root { --kb-page-bg: ${v}; }`);
  check('an inline SVG in a token is clean, alone or as a layer with its own tile size',
    one(ok).length === 0 && one(`${ok} 0 0 / 40px 40px, #000`).length === 0 && one(svg(`<defs><path id='m' d='M0 0h1v1z'/></defs><use href='%23m'/>`)).length === 0,
    JSON.stringify([one(ok), one(`${ok} 0 0 / 40px 40px, #000`)]));
  const poisons = {
    'an <image> inside it': svg(`<image href='https://x.test/a.png'/>`),
    'an href out of the file': svg(`<use href='https://x.test/a.svg%23m'/>`),
    'an href spelled in percent-escapes': svg(`<use %68ref='https://x.test/a.svg'/>`),
    'a url() out of the file inside it': svg(`<path fill='url(https://x.test/a.svg)' d='M0 0'/>`),
    'a <script>': svg(`<script>fetch('//x.test')</script>`),
    'an event attribute': svg(`<path onload='x()' d='M0 0'/>`),
    'a <style> with an @import': svg(`<style>@import '//x.test/a.css';</style>`),
    'a backslash inside the URI, which CSS decodes': svg(`<use \\68ref='https://x.test/a.svg'/>`),
    'a base64 SVG, which this cannot read': `url("data:image/svg+xml;base64,PHN2Zy8+")`,
    'a raster data: image': `url("data:image/png,abc")`,
    'an unquoted data: URI': `url(data:image/svg+xml,<svg/>)`,
    'a percent-escape that does not decode': svg(`<path d='M0 0%'/>`),
    'a quoted outside url()': `url("https://x.test/a.png")`,
    'an outside url() in a later layer than a clean SVG': `${ok}, url(x.png)`,
  };
  for (const [what, v] of Object.entries(poisons)) check(`${what} fires`, one(v).length >= 1, JSON.stringify(one(v)));
}

/* ---- clean ---- */
check('a theme in the contract\'s shape is clean', fires(GOOD).length === 0, JSON.stringify(fires(GOOD)));
check('an empty theme is clean', fires('/* nothing yet */').length === 0);
check('a comment holding a rule is not a rule', fires(`/* .kb-hud { display: none } */\n${GOOD}`).length === 0);
check('a selector list formatted over lines, with extra spaces, is the same selector', fires(`:root   {\n --kb-fg: #000;\n}`).length === 0);
check('a value holding a semicolon in a string is one declaration', fires(`:root { --kb-x: "a;b"; --kb-fg: #000; }`).length === 0);

/* ---- selectors ---- */
check('a class rule fires', fires(`${GOOD}\n.kb-box { border: 0; }`).length === 1);
check('an element rule fires', fires(`${GOOD}\nbody { display: none; }`).length === 1);
check('a selector list that adds one fires', fires(`:root, .kb-hud { --kb-fg: #000; }`).length === 1);
check('a differently-attributed :root fires', fires(`:root[data-kb-mode="sepia"] { --kb-fg: #000; }`).length === 1);
check('html as a selector fires', fires(`html { --kb-fg: #000; }`).length === 1);
check('a :root with a descendant fires', fires(`:root .kb-hud { --kb-fg: #000; }`).length === 1);

/* ---- at-rules ---- */
check('@import fires', fires(`@import "../../../engine/ui/x.css";\n${GOOD}`).length === 1);
check('@font-face fires', fires(`@font-face { font-family: X; src: url(x.woff2); }\n${GOOD}`).length === 1);
check('@layer and @keyframes fire', fires(`@layer x { :root { --kb-fg: #000; } }\n@keyframes k { from { --kb-fg: #000; } }`).length === 2);
check('a media query other than the dark scheme fires', fires(`@media (max-width: 40em) { :root { --kb-fg: #000; } }`).length === 1);
check('a selector other than the not-light root inside the dark query fires', fires(`@media (prefers-color-scheme: dark) { .kb-hud { --kb-fg: #fff; } }`).length === 1);
check('the dark query holding a property that is not a --kb- one fires', fires(`@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { display: none; } }`).length === 1);
check('a repeated selector written with other spacing or quotes is still a repeat', fires(`${GOOD}\n:root[ data-kb-mode = 'dark' ]{--kb-fg:#fff}`).length === 1);
check('a second dark query holding the device-dark selector again fires', fires(`${GOOD}\n@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { --kb-fg: #fff; } }`).length === 1);
check('a repeat names the line of the first block', /line 2/.test(fires(`${GOOD}\n:root { --kb-fg: #111; }`)[0]?.why ?? ''), JSON.stringify(fires(`${GOOD}\n:root { --kb-fg: #111; }`)));
check('the dark query written with different spacing is the same query', fires(`@media (prefers-color-scheme:dark){:root:not([data-kb-mode="light"]){--kb-fg:#fff}}`).length === 0);

/* ---- declarations ---- */
check('a property that is not --kb-* fires', fires(`:root { display: none; }`).length === 1);
check('a custom property outside the --kb- family fires', fires(`:root { --other: 1; }`).length === 1);
check('a !important --kb- value is still a --kb- value', fires(`:root { --kb-fg: #000 !important; }`).length === 0);

/* ---- size tokens ---- */
check('--kb-line: 0 fires', fires(`:root { --kb-line: 0; }`).length === 1);
check('--kb-size-small: 0px fires', fires(`:root { --kb-size-small: 0px; }`).length === 1);
check('a negative size fires', fires(`:root { --kb-size-heading: -1rem; }`).length === 1);
check('a size of 0.0em fires', fires(`:root { --kb-size-logo: 0.0em; }`).length === 1);
check('a size written as calc() or var() fires, since it cannot be shown positive', fires(`:root { --kb-size-body: calc(1rem - 1rem); }`).length === 1);
check('a zero size in the dark block fires too', fires(`:root[data-kb-mode="dark"] { --kb-size-body: 0; }`).length === 1);
check('a zero in a token that is not a size (a border width, a shadow offset) is clean', fires(`:root { --kb-rule-width: 0; }`).length === 0);
check('a positive size with a unit, or a bare number, is clean', fires(`:root { --kb-size-body: 14px; --kb-size-small: .75em; --kb-line: 1.5; }`).length === 0);

/* ---- the whole file ---- */
check('an unclosed block fires', fires(`:root { --kb-fg: #000;`).length === 1);
check('a stray closing brace fires', fires(`:root { --kb-fg: #000; } }`).length === 1);
{
  const r = fires(`:root { --kb-fg: #000; }\n\n.kb-hud { display: none }\n`);
  check('a fault names the file and the line', r[0]?.file === THEME && r[0]?.line === 3, JSON.stringify(r));
}

/* ---- the instance's themes list names such a file ---- */
const INDEX = 'instances/divided-world/ui/index.ts';
const TREE = { [THEME]: GOOD, 'instances/divided-world/ui/other.css': GOOD, 'instances/divided-world/ui/x.css': '.a{}' };
const hrefs = (text, extra = {}) => themeHrefFaults({ [INDEX]: text, ...TREE, ...extra });
const IDX = (head, entry) => `${head}\nexport const instanceUi = { themes: [${entry}] };`;
check('a themes list whose href is an imported theme file is clean',
  hrefs(IDX(`import theme from './theme.css?url';`, `{ key: 'house', name: 'House', href: theme, modes: 'both' }`)).length === 0);
check('the shorthand { href } and a second theme file are clean',
  hrefs(IDX(`import href from './other.css?url';`, `{ key: 'o', name: 'O', href }`)).length === 0);
check('an href that is a string literal fires', hrefs(IDX('', `{ key: 'x', name: 'X', href: '/themes/x.css' }`)).length === 1);
check('an href imported from outside the instance\'s ui folder fires',
  hrefs(IDX(`import t from '../../../engine/ui/base.css?url';`, `{ key: 'x', name: 'X', href: t }`)).length === 1);
check('an href imported from a stylesheet that is not in the tree fires',
  hrefs(IDX(`import t from './gone.css?url';`, `{ key: 'x', name: 'X', href: t }`)).length === 1);
check('an href that is not an import (a call, a member) fires', hrefs(IDX(`import t from './theme.css?url';`, `{ key: 'x', name: 'X', href: pick(t) }`)).length === 1);
check('an href to a stylesheet that breaks the contract fires, through the same rules',
  themeFaults({ 'instances/divided-world/ui/x.css': `.kb-hud { display: none }` }).length === 1);
check('an instance with no themes list is clean (the engine has its own house theme)', hrefs(`export const instanceUi = {};`).length === 0);

/* ---- a theme in ui/themes/ is a theme ---- */
{
  const TH = 'instances/divided-world/ui/themes/hot-rod.css';
  check('a stylesheet under ui/themes/ is checked: .kb-hud { display: none } in it fires', themeFaults({ [TH]: `.kb-hud { display: none }` }).length === 1);
  check('a stylesheet under ui/themes/ is checked: a url() in a token fires', themeFaults({ [TH]: `:root { --kb-head-bg: url(x.png); }` }).length === 1);
  check('a stylesheet under ui/themes/ that keeps the contract is clean', themeFaults({ [TH]: GOOD }).length === 0);
  check('a stylesheet one folder deeper than ui/themes/ is not a theme', themeFaults({ 'instances/divided-world/ui/themes/x/y.css': `.kb-hud { display: none }` }).length === 0);
  const themed = { ...TREE, [TH]: GOOD };
  check('an href imported from a ui/themes/ stylesheet in the tree is clean',
    themeHrefFaults({ [INDEX]: IDX(`import t from './themes/hot-rod.css?url';`, `{ key: 'hot-rod', name: 'Hot Rod', href: t, modes: 'dark' }`), ...themed }).length === 0);
  check('an href imported from a ui/themes/ stylesheet the tree lacks fires',
    themeHrefFaults({ [INDEX]: IDX(`import t from './themes/gone.css?url';`, `{ key: 'x', name: 'X', href: t }`), ...TREE }).length === 1);
}

/* ---- the game's own pieces are the same in every theme ---- */
{
  const real = treeFiles();
  const HOUSE = 'instances/divided-world/ui/theme.css';
  const themes = Object.keys(real).filter((f) => /\/ui\/themes\/[^/]+\.css$/.test(f));
  const piece = (files) => gamePieceFaults(files);
  check('the real house theme and five tributes agree on the game pieces', themes.length === 5 && piece(real).length === 0, JSON.stringify(piece(real)));
  for (const t of themes) {
    const poisoned = { ...real, [t]: real[t].replaceAll('--kb-orb-3: #2ecc71', '--kb-orb-3: #2ecc72') };
    const r = piece(poisoned);
    check(`one orb changed in ${t.split('/').pop()} fires`, r.length >= 1 && r.every((f) => f.file === t && /--kb-orb-3/.test(f.why)), JSON.stringify(r));
  }
  const gone = { ...real, [themes[0]]: real[themes[0]].replaceAll(/^\s*--kb-gold:.*$/gm, '') };
  check('a theme that leaves a game piece out fires (the engine default would show gray)', piece(gone).some((f) => /--kb-gold/.test(f.why) && /does not set/.test(f.why)), JSON.stringify(piece(gone)));
  const sweet = { ...real, [HOUSE]: real[HOUSE].replaceAll('--kb-sweet: #e86fa8', '--kb-sweet: #e86fa9') };
  check('the house theme changing a piece fires in the tributes', piece(sweet).length >= 5, JSON.stringify(piece(sweet)));
}

/* ---- the period tokens: a scene's clear, the glyph and folder displays, the skew (docs/plans/2026-12-05-period-themes-design.md, section 3) ---- */
{
  const svg = (w = 200) => `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} 20' fill='none'><path fill='%23123456' d='M0 20L10 4L20 20Z'/></svg>")`;
  const scene = (layers, clear = '--kb-banner-scene-clear: 24px;') => `:root { --kb-banner-scene: ${layers}; ${clear} }`;
  const blocked = (text, re) => { const r = fires(text); return r.length >= 1 && r.some((f) => re.test(f.why)); };
  check('a scene of one SVG strip with a size no taller than its clear is clean', fires(scene(`${svg()} 0 100% / 200px 20px repeat-x`)).length === 0, JSON.stringify(fires(scene(`${svg()} 0 100% / 200px 20px repeat-x`))));
  check('a scene of two SVG layers, each within the clear, is clean', fires(scene(`${svg()} 100% 100% / 80px 24px no-repeat, ${svg()} 0 100% / 200px 12px repeat-x`)).length === 0);
  check('a scene with no clear fires', blocked(scene(`${svg()} 0 100% / 200px 20px`, ''), /--kb-banner-scene-clear/));
  check('a clear that is not a pixel length fires', blocked(scene(`${svg()} 0 100% / 200px 20px`, '--kb-banner-scene-clear: 2rem;'), /pixel length/));
  check('a scene layer taller than the clear fires', blocked(scene(`${svg()} 0 100% / 200px 40px`), /taller than/));
  check('a scene layer with no size fires', blocked(scene(`${svg()} 0 100%`), /size/));
  check('a scene layer with only a width fires', blocked(scene(`${svg()} 0 100% / 200px`), /size/));
  check('a scene layer that is a gradient fires', blocked(scene('linear-gradient(#000, #fff) 0 100% / 200px 20px'), /inline SVG/));
  check('a scene layer that is a flat color fires', blocked(scene('#123456'), /inline SVG/));
  check('a scene of none is clean without a clear', fires(':root { --kb-banner-scene: none; }').length === 0);
  /* The scene drawn while a theme's toy is on (docs/plans/2026-12-07-fan-site-banner-design.md, section 6) is held as the scene is. */
  check('an under-toy scene layer taller than the clear fires, naming its token', blocked(`:root { --kb-banner-scene-under-toy: ${svg()} 0 100% / 200px 40px repeat-x; --kb-banner-scene-clear: 24px; }`, /--kb-banner-scene-under-toy: layer 1 is 40px tall/));
  check('an under-toy scene within the clear is clean', fires(`:root { --kb-banner-scene-under-toy: ${svg()} 0 100% / 200px 20px repeat-x; --kb-banner-scene-clear: 24px; }`).length === 0);
  const dark = (decls) => `:root[data-kb-mode="dark"] { ${decls} }`;
  const L = `${svg()} 0 100% / 200px 20px repeat-x`;
  check('a dark block that sets a scene with no clear anywhere fires', blocked(dark(`--kb-banner-scene: ${L};`), /--kb-banner-scene-clear/));
  check('a dark scene that inherits the root\'s clear is clean (a clear applies in every mode)', fires(`${scene(L)}\n${dark(`--kb-banner-scene: ${svg()} 0 100% / 100px 12px repeat-x;`)}`).length === 0);
  check('a dark block that lowers the clear under the root scene fires', blocked(`${scene(L)}\n${dark('--kb-banner-scene-clear: 10px;')}`, /taller than.*in dark mode/));
  check('a light block that lowers the clear under the root scene fires', blocked(`${scene(L)}\n:root[data-kb-mode="light"] { --kb-banner-scene-clear: 10px; }`, /in light mode/));
  check('a dark-only scene taller than the root clear fires', blocked(`:root { --kb-banner-scene-clear: 24px; }\n${dark(`--kb-banner-scene: ${svg()} 0 100% / 200px 30px repeat-x;`)}`, /taller than.*in dark mode/));
  check('a device-dark scene taller than the root clear fires', blocked(`:root { --kb-banner-scene-clear: 24px; }\n@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { --kb-banner-scene: ${svg()} 0 100% / 200px 30px repeat-x; } }`, /taller than/));
  check('a device-dark block that sets a taller layer fires', blocked(`@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { --kb-banner-scene: ${svg()} 0 100% / 200px 40px repeat-x; --kb-banner-scene-clear: 24px; } }`, /taller than/));
  const DEVICE = (decls) => `@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) { ${decls} } }`;
  const ROOT24 = `:root { --kb-banner-scene: ${svg()} 0 100% / 200px 20px repeat-x; --kb-banner-scene-clear: 24px; }`;
  check('device-dark lowering the clear, then explicit dark raising it, fires for the device', blocked(`${ROOT24}\n${DEVICE('--kb-banner-scene-clear: 10px;')}\n${dark('--kb-banner-scene-clear: 40px;')}`, /taller than.*in dark mode/));
  check('explicit dark raising the clear, then device-dark lowering it, fires', blocked(`${ROOT24}\n${dark('--kb-banner-scene-clear: 40px;')}\n${DEVICE('--kb-banner-scene-clear: 10px;')}`, /taller than.*in dark mode/));
  check('both dark blocks setting the same adequate clear is clean', fires(`${ROOT24}\n${DEVICE('--kb-banner-scene-clear: 30px;')}\n${dark('--kb-banner-scene-clear: 30px;')}`).length === 0);
  check('a negative bottom offset (only pushes the strip down) is clean', fires(scene(`${svg()} 0 bottom -4px / 200px 20px repeat-x`)).length === 0);
  check('a content-box origin, which lifts the strip by the banner\'s foot padding, fires', fires(scene(`${svg()} 0 100% / 200px 20px repeat-x content-box`)).length > 0);
  check('a content-box origin before a border-box clip fires', fires(scene(`${svg()} 0 100% / 200px 20px repeat-x content-box border-box`)).length > 0);
  check('a box keyword before the repeat keyword fires', fires(scene(`${svg()} 0 100% / 200px 20px border-box repeat-x`)).length > 0);
  check('trailing box keywords after the repeat keyword are clean', fires(scene(`${svg()} 0 100% / 200px 20px repeat-x border-box padding-box`)).length === 0);
  check('a scene fault is reported at its own declaration\'s line', fires(`:root {\n  --kb-fg: #000;\n  --kb-banner-scene: ${svg()} 0 100% / 200px 40px repeat-x;\n  --kb-banner-scene-clear: 24px;\n}`).some((f) => f.line === 3));
  check('a period fault is reported at its own declaration\'s line', fires(':root {\n  --kb-fg: #000;\n  --kb-button-skew: 45deg;\n}').some((f) => f.line === 3 && /skew/.test(f.why)));
  check('a height that is not a plain pixel length gets a readable message', blocked(scene(`${svg()} 0 100% / 200px calc(10px + 10px) repeat-x`), /height calc\(10px \+ 10px\) is not a plain pixel length/));
  /* the vertical position and the repeat: a layer that is not at the foot, or that tiles up, stands behind the words */
  for (const ok of ['0 100%', '50% 100%', 'left bottom', 'right bottom', 'center bottom', 'bottom', 'bottom 0px', 'right 0px bottom 0px', 'left 10px bottom 0px'])
    check(`a layer at "${ok}" is clean`, fires(scene(`${svg()} ${ok} / 200px 20px repeat-x`)).length === 0, JSON.stringify(fires(scene(`${svg()} ${ok} / 200px 20px repeat-x`))));
  for (const bad of ['0 0', '0 50%', 'left top', 'center', '0', 'bottom 10px', 'left 0px top 0px', '0 99%'])
    check(`a layer at "${bad}" fires`, blocked(scene(`${svg()} ${bad} / 200px 20px repeat-x`), /not the banner's foot/));
  for (const ok of ['repeat-x', 'no-repeat', 'repeat no-repeat', 'space no-repeat'])
    check(`a layer ending "${ok}" is clean`, fires(scene(`${svg()} 0 100% / 200px 20px ${ok}`)).length === 0);
  for (const bad of ['', 'repeat', 'repeat-y', 'space', 'round', 'repeat-x extra', 'border-box'])
    check(`a layer ending "${bad}" fires`, blocked(scene(`${svg()} 0 100% / 200px 20px ${bad}`), /only a repeat keyword along the foot/));

  for (const name of ['--kb-button-glyph', '--kb-folder-art', '--kb-folder-own']) {
    /* The folder pair's clean values are held by the set below (a theme that sets one sets all six), so only the glyph is clean alone. */
    if (name === '--kb-button-glyph') for (const ok of ['none', 'inline-grid', 'inline-block']) check(`${name}: ${ok} is clean`, fires(`:root { ${name}: ${ok}; }`).length === 0);
    check(`${name}: block fires`, blocked(`:root { ${name}: block; }`, new RegExp(name)));
    check(`${name}: block in a dark block fires`, blocked(`:root[data-kb-mode="dark"] { ${name}: block; }`, new RegExp(name)));
  }
  /* the folder slot: a theme that draws any of the four states draws all four, and shows its drawings in place of the engine's folder, in every block */
  const ART = (id) => `--kb-folder-${id}: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>");`;
  const FOUR = ['old', 'new', 'hot', 'new-hot'].map(ART).join(' ');
  const SLOT = '--kb-folder-art: inline-block; --kb-folder-own: none;';
  const SIX = `${FOUR} ${SLOT}`;
  const folderFault = (text) => blocked(text, /--kb-folder/);
  check('a theme that sets all six folder tokens in :root is clean', fires(`:root { ${SIX} }`).length === 0, JSON.stringify(fires(`:root { ${SIX} }`)));
  check('a theme that sets all six in :root and in both dark blocks is clean', fires(`:root { ${SIX} }\n${DEVICE(SIX)}\n${dark(SIX)}`).length === 0, JSON.stringify(fires(`:root { ${SIX} }\n${DEVICE(SIX)}\n${dark(SIX)}`)));
  check('a theme that sets none of the six is clean', fires(':root { --kb-fg: #000; }').length === 0);
  check('a theme that sets three of the four drawings fires', folderFault(`:root { ${['old', 'new', 'hot'].map(ART).join(' ')} ${SLOT} }`));
  check('a theme that sets the drawings and leaves --kb-folder-own out fires', folderFault(`:root { ${FOUR} --kb-folder-art: inline-block; }`));
  check('a theme that sets the drawings and leaves --kb-folder-art out fires', folderFault(`:root { ${FOUR} --kb-folder-own: none; }`));
  check('a theme that sets only --kb-folder-own fires', folderFault(':root { --kb-folder-own: none; }'));
  check('a theme whose art is none fires', folderFault(`:root { ${FOUR} --kb-folder-art: none; --kb-folder-own: none; }`));
  check('a theme that keeps the engine\'s folder beside the art fires', folderFault(`:root { ${FOUR} --kb-folder-art: inline-block; --kb-folder-own: inline-block; }`));
  check('a theme whose dark block sets the six and whose :root does not fires', folderFault(`:root { --kb-fg: #000; }\n${dark(SIX)}`));
  check('a theme whose device-dark block sets the six and whose :root does not fires', folderFault(`:root { --kb-fg: #000; }\n${DEVICE(SIX)}`));
  check('a dark block that sets only some of the six under a full :root fires', folderFault(`:root { ${SIX} }\n${dark(ART('old'))}`));
  check('a light block that sets only some of the six under a full :root fires', folderFault(`:root { ${SIX} }\n:root[data-kb-mode="light"] { ${ART('hot')} }`));
  check('a folder fault is reported at its block\'s first folder declaration', fires(`:root {\n  --kb-fg: #000;\n  ${ART('old')}\n}`).some((f) => f.line === 3 && /--kb-folder/.test(f.why)));
  check('--kb-button-skew: -14deg and 20deg are clean', fires(':root { --kb-button-skew: -14deg; }').length === 0 && fires(':root { --kb-button-skew: 20deg; }').length === 0 && fires(':root { --kb-button-skew: 0deg; }').length === 0);
  check('--kb-button-skew: 45deg fires', blocked(':root { --kb-button-skew: 45deg; }', /--kb-button-skew/));
  check('--kb-button-skew: -21deg fires', blocked(':root { --kb-button-skew: -21deg; }', /--kb-button-skew/));
  check('--kb-button-skew: 0.05turn (not an angle in degrees) fires', blocked(':root { --kb-button-skew: 0.05turn; }', /--kb-button-skew/));
}

/* ---- the real tree ---- */
{
  const files = treeFiles();
  check('the real tree holds at least one theme and one ui index', Object.keys(files).some((f) => f.endsWith('.css')) && Object.keys(files).some((f) => f.endsWith('/ui/index.ts')));
  const r = [...themeFaults(files), ...themeHrefFaults(files), ...gamePieceFaults(files)];
  check('the real tree is clean', r.length === 0, JSON.stringify(r));
}

console.log(`\n  theme: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-theme: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
