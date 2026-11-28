import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/**
 * A theme may set the board's headings in a face of its own (minimal-green plan, Task 1). The engine's own stylesheets alone (no
 * instance's files) are loaded in a real browser with a small markup of each heading piece, and `font-family` is read. Unset, every
 * heading piece is the monospace (the 2003 board), as `.kb-bb-code` is. Only the family is read: each selector changed one
 * word of a `font:` shorthand, so size and weight are untouched. An instance's own head bands (Divided World's `.dw-fold-bar`) are
 * the instance's to test, not this engine spec's. With `--kb-font-heading` set, each heading piece takes it while
 * `.kb-bb-code`, `.kb-mono` and `.kb-origin-head` (inside a post) keep the monospace. A guard that has been red: before the selectors
 * read the token, the "set" case fails on every piece.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'ui');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const sheet = ['tokens.css', 'base.css', 'frame/frame.css', 'thread/thread.css', 'thread/fold.css', 'composer/composer.css', 'search/board-search.css', 'cards/hand-board.css', 'bbcode/bbcode.css', 'spin/spin.css', 'postbit/postbit.css']
  .map((f) => read(f).replace(/@import[^;]*;/gu, ''))
  .join('\n');

const HEADINGS: Record<string, string> = {
  h1: '<h1>Title</h1>',
  h2: '<h2>Section</h2>',
  h3: '<h3>Part</h3>',
  'table head': '<table class="kb-table"><thead><tr><th>Board</th></tr></thead><tbody><tr><td class="kb-bar">Online</td></tr></tbody></table>',
  'section bar': '<table class="kb-table"><tbody><tr><td class="kb-bar" id="bar">Who is online</td></tr></tbody></table>',
  'box head': '<div class="kb-box"><div class="kb-box-head">Box</div></div>',
  'modal head': '<div class="kb-modal"><div class="kb-modal-head">Modal</div></div>',
  logo: '<div class="kb-logo">Logo</div>',
  'composer head': '<form class="kb-form"><div class="kb-box-head">Reply</div></form>',
  'acts head': '<div class="kb-acts-head"><span>Author</span></div>',
  'fold bar': '<div class="kb-fold-bar">Fold</div>',
  'search head': '<div class="kb-search-head">Search</div>',
  'hand board bar': '<div class="kb-hand-board-post-bar">Bar</div>',
};
const SELECTORS: Record<string, string> = {
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  'table head': '.kb-table th',
  'section bar': '.kb-table td.kb-bar#bar',
  'box head': '.kb-box > .kb-box-head',
  'modal head': '.kb-modal-head',
  logo: '.kb-logo',
  'composer head': '.kb-form > .kb-box-head',
  'acts head': '.kb-acts-head > span',
  'fold bar': '.kb-fold-bar',
  'search head': '.kb-search-head',
  'hand board bar': '.kb-hand-board-post-bar',
};
const KEPT = '<pre class="kb-bb-code">code</pre><span class="kb-mono">mono</span><div class="kb-origin"><div class="kb-origin-head">Origin</div></div>';

async function families(page: import('@playwright/test').Page, extra: string): Promise<Record<string, string>> {
  const body = Object.values(HEADINGS).join('') + KEPT;
  await page.setContent(`<!doctype html><style>${sheet}${extra}</style><body>${body}</body>`);
  return page.evaluate((sel) => {
    const out: Record<string, string> = {};
    const fam = (s: string) => {
      const el = document.querySelector(s);
      if (!el) throw new Error(`no element for ${s}`);
      return getComputedStyle(el).fontFamily;
    };
    for (const [name, s] of Object.entries(sel)) out[name] = fam(s);
    out['.kb-bb-code'] = fam('.kb-bb-code');
    out['.kb-mono'] = fam('.kb-mono');
    out['.kb-origin-head'] = fam('.kb-origin-head');
    return out;
  }, SELECTORS);
}

test('unset: every heading piece is the monospace, as .kb-bb-code is', async ({ page }) => {
  const f = await families(page, '');
  for (const name of Object.keys(HEADINGS)) expect.soft(f[name], name).toBe(f['.kb-bb-code']);
});

test('set: every heading piece takes the heading face; code, .kb-mono and the origin head keep the monospace', async ({ page }) => {
  const f = await families(page, ':root{--kb-font-heading:serif}');
  const mono = (await families(page, ''))['.kb-bb-code'];
  for (const name of Object.keys(HEADINGS)) expect.soft(f[name], name).toBe('serif');
  for (const name of ['.kb-bb-code', '.kb-mono', '.kb-origin-head']) expect.soft(f[name], name).toBe(mono);
});

/**
 * A theme may round the page's own boxes with one token, `--kb-radius` (minimal-green plan, Task 2; design section 1.7). Unset, every
 * piece is square, as the board has always drawn. Set, the banner's top corners, the nav's bottom corners, the table and its four
 * corner cells, the thread's frame and its head's ends, `.kb-box`, the modal, the three fields and the avatar are rounded, the
 * children that paint their own ground at a corner by one pixel less (they sit inside a 1px edge), and nothing clips (no
 * `overflow: hidden`, so a focus ring at an edge is whole). What a post's words draw (the spun thread's ORIGIN box, a BBCode quote,
 * a code block) stays square: a fill effect (CLAUDE.md, "An effect fills the post, border to border") would paint square corners
 * past a rounded one. Soft expects, so a red run names every piece. A guard that has been red: before the CSS reads the token, the
 * "set" case fails on every rounded piece.
 */
const SHAPE = `
<div class="kb-banner" id="banner">Banner</div><nav class="kb-nav" id="nav">Nav</nav>
<table class="kb-table" id="table"><thead><tr><th id="th-first">A</th><th id="th-last">B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td id="td-first">3</td><td id="td-last">4</td></tr></tbody></table>
<div class="kb-acts" id="acts"><div class="kb-acts-head" id="acts-head"><span id="head-first">Author</span><span id="head-last">Message</span></div>
<article class="kb-act"><div class="kb-act-grid"><div class="kb-postbit">P</div><div class="kb-act-meta">m</div><div class="kb-act-main">main</div><div class="kb-act-foot">f</div></div></article></div>
<div class="kb-box" id="box"><div class="kb-box-head" id="box-head">Box</div>x</div>
<div class="kb-modal" id="modal"><div class="kb-modal-head">Modal</div></div>
<input class="kb-input" id="input"><select class="kb-select" id="select"><option>a</option></select><textarea class="kb-textarea" id="textarea"></textarea>
<div class="kb-postbit-avatar" id="avatar"><img id="avatar-img" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="></div>
<div class="kb-meter" id="meter"><span class="kb-meter-fill"></span></div>
<div class="kb-origin" id="origin"><div class="kb-origin-head">Origin</div></div><div class="kb-bb-quote" id="quote">q</div><pre class="kb-bb-code" id="code">c</pre>`;

/** [what, selector, corner property, the radius when set (the token, or one pixel less inside a 1px edge)] */
const T = '8px';
const I = '7px';
const ROUND: [string, string, string, string][] = [
  ['banner top-left', '#banner', 'borderTopLeftRadius', T],
  ['banner top-right', '#banner', 'borderTopRightRadius', T],
  ['banner bottom-left', '#banner', 'borderBottomLeftRadius', '0px'],
  ['nav bottom-left', '#nav', 'borderBottomLeftRadius', T],
  ['nav bottom-right', '#nav', 'borderBottomRightRadius', T],
  ['nav top-left', '#nav', 'borderTopLeftRadius', '0px'],
  ['table top-left', '#table', 'borderTopLeftRadius', T],
  ['table bottom-right', '#table', 'borderBottomRightRadius', T],
  ['table head first cell', '#th-first', 'borderTopLeftRadius', I],
  ['table head last cell', '#th-last', 'borderTopRightRadius', I],
  ['table last row first cell', '#td-first', 'borderBottomLeftRadius', I],
  ['table last row last cell', '#td-last', 'borderBottomRightRadius', I],
  ['thread frame top-left', '#acts', 'borderTopLeftRadius', T],
  ['thread frame bottom-right', '#acts', 'borderBottomRightRadius', T],
  ['thread head first end', '#head-first', 'borderTopLeftRadius', I],
  ['thread head last end', '#head-last', 'borderTopRightRadius', I],
  ['box top-left', '#box', 'borderTopLeftRadius', T],
  ['box bottom-right', '#box', 'borderBottomRightRadius', T],
  ['box head top-left', '#box-head', 'borderTopLeftRadius', I],
  ['box head top-right', '#box-head', 'borderTopRightRadius', I],
  ['modal', '#modal', 'borderTopLeftRadius', T],
  ['input', '#input', 'borderTopLeftRadius', T],
  ['select', '#select', 'borderTopLeftRadius', T],
  ['textarea', '#textarea', 'borderTopLeftRadius', T],
  ['avatar', '#avatar', 'borderTopLeftRadius', T],
  ['avatar image', '#avatar-img', 'borderTopLeftRadius', T],
  ['meter', '#meter', 'borderTopLeftRadius', T],
];
const SQUARE: [string, string][] = [
  ['origin', '#origin'],
  ['origin head', '#origin .kb-origin-head'],
  ['BBCode quote', '#quote'],
  ['code block', '#code'],
];
const CLIPLESS = ['#table', '#acts', '#box', '#banner', '#nav', '#meter'];

async function shape(page: import('@playwright/test').Page, extra: string) {
  await page.setContent(`<!doctype html><style>${sheet}${extra}</style><body>${SHAPE}</body>`);
  return page.evaluate(({ round, square, clipless }) => {
    const css = (s: string) => {
      const el = document.querySelector(s);
      if (!el) throw new Error(`no element for ${s}`);
      return getComputedStyle(el);
    };
    const corners: Record<string, string> = {};
    for (const [what, s, prop] of round) corners[what!] = (css(s!) as unknown as Record<string, string>)[prop!]!;
    const squares: Record<string, string[]> = {};
    for (const [what, s] of square) {
      const c = css(s);
      squares[what] = [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomLeftRadius, c.borderBottomRightRadius];
    }
    const overflow: Record<string, string> = {};
    for (const s of clipless) overflow[s] = `${css(s).overflowX} ${css(s).overflowY}`;
    return { corners, squares, overflow };
  }, { round: ROUND.map(([w, s, p]) => [w, s, p]), square: SQUARE, clipless: CLIPLESS });
}

test('unset: every piece the radius reaches is square', async ({ page }) => {
  const got = await shape(page, '');
  for (const [what] of ROUND) expect.soft(got.corners[what], what).toBe('0px');
});

test('set: the page\'s own boxes are rounded, an inner child by one pixel less, and nothing clips', async ({ page }) => {
  const got = await shape(page, ':root{--kb-radius:8px}');
  for (const [what, , , want] of ROUND) expect.soft(got.corners[what], what).toBe(want);
  for (const [what] of SQUARE) expect.soft(got.squares[what], what).toEqual(['0px', '0px', '0px', '0px']);
  for (const s of CLIPLESS) expect.soft(got.overflow[s], `${s} overflow`).toBe('visible visible');
});
