import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/**
 * A theme may set the board's headings in a face of its own (minimal-green plan, Task 1). The engine's own stylesheets alone (no
 * instance's files) are loaded in a real browser with a small markup of each heading piece, and `font-family` is read. Unset, every
 * heading piece is the monospace (the 2003 board), as `.kb-bb-code` is. Only the family is read: each selector changed one
 * word of a `font:` shorthand, so size and weight are untouched. An instance's own head bands are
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
 * `overflow: hidden`, so a focus ring at an edge is whole). The row's corners are also properties of the row now (`--kb-row-corner-tl` and its three
 * siblings, thread.css), which the layers over it are cut to; the cases below still read the grid's computed `border-radius`. What a post's words draw (the spun thread's ORIGIN box, a BBCode quote,
 * a code block) stays square: a fill effect (CLAUDE.md, "An effect fills the post, border to border") would paint square corners
 * past a rounded one. Soft expects, so a red run names every piece. A guard that has been red: before the CSS reads the token, the
 * "set" case fails on every rounded piece.
 */
const SHAPE = `
<div class="kb-banner" id="banner">Banner</div><nav class="kb-nav" id="nav">Nav</nav>
<table class="kb-table" id="table"><thead><tr><th id="th-first">A</th><th id="th-last">B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td id="td-first">3</td><td id="td-last">4</td></tr></tbody></table>
<table class="kb-table" id="ctable"><caption>Boards</caption><thead><tr><th id="cth-first">A</th><th id="cth-last">B</th></tr></thead><tbody><tr><td id="ctd-first">1</td><td id="ctd-last">2</td></tr></tbody></table>
<div class="kb-acts" id="acts"><div class="kb-acts-head" id="acts-head"><span id="head-first">Author</span><span id="head-last">Message</span></div>
<article class="kb-act"><div class="kb-act-grid" data-kb-post-row=""><div class="kb-postbit">P</div><div class="kb-act-meta">m</div><div class="kb-act-main">main</div><div class="kb-act-foot">f</div></div></article></div>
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
  ['captioned table head first cell', '#cth-first', 'borderTopLeftRadius', I],
  ['captioned table head last cell', '#cth-last', 'borderTopRightRadius', I],
  ['captioned table last row first cell', '#ctd-first', 'borderBottomLeftRadius', I],
  ['captioned table last row last cell', '#ctd-last', 'borderBottomRightRadius', I],
  ['thread frame top-left', '#acts', 'borderTopLeftRadius', T],
  ['thread frame bottom-right', '#acts', 'borderBottomRightRadius', T],
  ['thread head first end', '#head-first', 'borderTopLeftRadius', I],
  ['thread head last end', '#head-last', 'borderTopRightRadius', I],
  ['thread head row top-left', '#acts-head', 'borderTopLeftRadius', I],
  ['thread head row top-right', '#acts-head', 'borderTopRightRadius', I],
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

/**
 * A theme may square its avatars while its boxes stay rounded, with `--kb-avatar-radius` (the owner's review of the Minimal Green sample
 * build, PR #1348). Unset, an avatar takes `--kb-radius`, as the "set" case above reads; set, the slot and its image take it, and no
 * other piece moves.
 */
test('set: --kb-avatar-radius squares the avatar and its image, and leaves every other piece rounded', async ({ page }) => {
  const got = await shape(page, ':root{--kb-radius:8px;--kb-avatar-radius:0px}');
  for (const [what, , , want] of ROUND) expect.soft(got.corners[what], what).toBe(what.startsWith('avatar') ? '0px' : want);
});

/**
 * The thread frame's corners, whichever row meets them (minimal-green plan, Task 2, fix round). The frame is rounded and nothing clips, so
 * the cell at each corner takes it, one pixel inside the 1px edge (7px at 8px): a post's postbit, line, actions or panels by layout (side
 * by side, stacked, a line of the game's, a phone's one column), a folded post's bar, a card line, a nested reply (whose left is indented
 * past the frame's, so square). Each case is read with the token set, and again unset where every corner is square.
 */
const post = (id: string, o: { kind?: string; layout?: string; panels?: boolean; fold?: 'folded' | 'open'; under?: boolean; system?: boolean } = {}) =>
  `<article class="kb-act" id="${id}" data-kb-kind="${o.kind ?? 'post'}" data-kb-postbit="${o.layout ?? 'side'}"${o.fold ? ` data-kb-fold="${o.fold}"` : ''}${o.under ? ' data-kb-under=""' : ''}>` +
  (o.fold ? `<div class="kb-fold-bar" id="${id}-bar">bar</div>` : '') +
  `<div class="kb-act-grid" data-kb-post-row="" id="${id}-grid"${o.fold === 'folded' ? ' hidden' : ''}>` +
  (o.kind === 'unmask' ? '' : `<div class="${o.system ? 'kb-postbit-system' : 'kb-postbit'}" id="${id}-bit">P</div>`) +
  `<header class="kb-act-meta" id="${id}-meta">m</header><div class="kb-act-main">w</div><div class="kb-act-foot" id="${id}-foot">f</div>` +
  `<div class="kb-act-panels" id="${id}-panels">${o.panels ? '<p>open</p>' : ''}</div></div></article>`;
const HEAD = '<div class="kb-acts-head" aria-hidden="true"><span>Author</span><span>Message</span></div>';
/** The same sheets with fold.css ahead of thread.css: where a tie in specificity between the two would be lost by the fold's rule. */
const foldFirst = sheet.replace(read('thread/fold.css').replace(/@import[^;]*;/gu, ''), '').replace(read('thread/thread.css').replace(/@import[^;]*;/gu, ''), `${read('thread/fold.css').replace(/@import[^;]*;/gu, '')}\n${read('thread/thread.css').replace(/@import[^;]*;/gu, '')}`);
/** The root's room, which the sheets' narrow and wide rules hang on (engine/ui/room.ts marks it in the app): the window's own here, with no rail. */
const room = (width: number) => `<html data-kb-room="${width <= 640 ? 'narrow' : 'wide'}">`;
const frame = (...rows: string[]) => `<div class="kb-acts">${rows.join('')}</div>`;
/** The thread's frame on a phone: the column head is still there, and hidden by the stylesheet. */
const phoneFrame = (...rows: string[]) => `<div class="kb-acts">${HEAD}${rows.join('')}</div>`;
const card = (id: string) => `<div class="kb-act-boardcard" id="${id}"><p>played</p></div>`;
const C = { tl: 'borderTopLeftRadius', tr: 'borderTopRightRadius', bl: 'borderBottomLeftRadius', br: 'borderBottomRightRadius' } as const;
type Corner = keyof typeof C;
/** [selector, corner, the radius when set] */
type Want = [string, Corner, string];
const FRAME_CASES: { name: string; width?: number; markup: string; want: Want[] }[] = [
  { name: 'stacked on a desktop: the first postbit and the last actions row take both corners', markup: frame(post('a', { layout: 'stacked' }), post('b', { layout: 'stacked' })),
    want: [['#a-bit', 'tl', I], ['#a-bit', 'tr', I], ['#a-meta', 'tr', '0px'], ['#b-foot', 'bl', I], ['#b-foot', 'br', I], ['#b-bit', 'bl', '0px']] },
  { name: 'an unmask line: its line is the top, its actions the bottom', markup: frame(post('a', { kind: 'unmask' }), post('b', { kind: 'unmask' })),
    want: [['#a-meta', 'tl', I], ['#a-meta', 'tr', I], ['#b-foot', 'bl', I], ['#b-foot', 'br', I]] },
  { name: 'side by side: the postbit and the line at the top, the postbit and the actions at the bottom', markup: frame(post('a'), post('b')),
    want: [['#a-bit', 'tl', I], ['#a-meta', 'tr', I], ['#a-meta', 'tl', '0px'], ['#b-bit', 'bl', I], ['#b-foot', 'br', I], ['#b-foot', 'bl', '0px'], ['#a-grid', 'tl', I], ['#b-grid', 'br', I]] },
  { name: 'a phone, side-by-side posts: one column, the first postbit and the last actions row span the corners', width: 390, markup: phoneFrame(post('a'), post('b')),
    want: [['#a-bit', 'tl', I], ['#a-bit', 'tr', I], ['#a-meta', 'tr', '0px'], ['#b-foot', 'bl', I], ['#b-foot', 'br', I], ['#b-bit', 'bl', '0px']] },
  { name: 'a phone, an unmask line: the line takes the top corners', width: 390, markup: phoneFrame(post('a', { kind: 'unmask' }), post('b', { kind: 'unmask' })),
    want: [['#a-meta', 'tl', I], ['#a-meta', 'tr', I]] },
  { name: 'the last post with panels open, on a desktop: the panels take the bottom right and the actions give up theirs', markup: frame(post('a'), post('b', { panels: true })),
    want: [['#b-panels', 'br', I], ['#b-foot', 'br', '0px'], ['#b-foot', 'bl', '0px'], ['#b-bit', 'bl', I]] },
  { name: 'the last post with panels open, on a phone: the panels span the bottom and the actions give up both corners', width: 390, markup: frame(post('a'), post('b', { panels: true })),
    want: [['#b-panels', 'bl', I], ['#b-panels', 'br', I], ['#b-foot', 'bl', '0px'], ['#b-foot', 'br', '0px']] },
  { name: 'a folded first post: its bar takes the top corners', markup: frame(post('a', { fold: 'folded' }), post('b')),
    want: [['#a-bar', 'tl', I], ['#a-bar', 'tr', I]] },
  { name: 'an open first post: the bar takes the top corners and the grid under it is square', markup: frame(post('a', { fold: 'open' }), post('b')),
    want: [['#a-bar', 'tl', I], ['#a-bar', 'tr', I], ['#a-grid', 'tl', '0px'], ['#a-bit', 'tl', '0px'], ['#a-meta', 'tr', '0px']] },
  { name: 'a stacked first post with an open fold: the bar wins over the stacked postbit\'s corners', markup: frame(post('a', { layout: 'stacked', fold: 'open' }), post('b', { layout: 'stacked' })),
    want: [['#a-bar', 'tl', I], ['#a-bar', 'tr', I], ['#a-bit', 'tl', '0px'], ['#a-bit', 'tr', '0px'], ['#a-grid', 'tl', '0px']] },
  { name: 'a phone, an open fold on the first post, the head still there: the bar takes the top corners', width: 390, markup: phoneFrame(post('a', { fold: 'open' }), post('b')),
    want: [['#a-bar', 'tl', I], ['#a-bar', 'tr', I], ['#a-bit', 'tl', '0px'], ['#a-bit', 'tr', '0px'], ['#a-grid', 'tl', '0px']] },
  { name: 'a phone, the first post with the head still there: the postbit and the grid take the top corners', width: 390, markup: phoneFrame(post('a'), post('b')),
    want: [['#a-grid', 'tl', I], ['#a-grid', 'tr', I]] },
  { name: 'side by side: the last post\'s grid takes the bottom left', markup: frame(post('a'), post('b')),
    want: [['#b-grid', 'bl', I], ['#b-grid', 'br', I]] },
  { name: 'side by side on a desktop: the first post\'s grid takes the top right', markup: frame(post('a'), post('b')),
    want: [['#a-grid', 'tr', I], ['#a-grid', 'tl', I]] },
  { name: 'a stacked last post with panels open: the panels span the bottom and the actions give up both corners', markup: frame(post('a', { layout: 'stacked' }), post('b', { layout: 'stacked', panels: true })),
    want: [['#b-panels', 'bl', I], ['#b-panels', 'br', I], ['#b-foot', 'bl', '0px'], ['#b-foot', 'br', '0px']] },
  { name: 'an unmask last post with panels open: the panels span the bottom and the actions give up both corners', markup: frame(post('a', { kind: 'unmask' }), post('b', { kind: 'unmask', panels: true })),
    want: [['#b-panels', 'bl', I], ['#b-panels', 'br', I], ['#b-foot', 'bl', '0px'], ['#b-foot', 'br', '0px']] },
  { name: 'a system line as the postbit, side by side: it takes the top left and the bottom left', markup: frame(post('a', { system: true }), post('b', { system: true })),
    want: [['#a-bit', 'tl', I], ['#b-bit', 'bl', I]] },
  { name: 'a system line as the postbit, stacked: it spans the top', markup: frame(post('a', { layout: 'stacked', system: true }), post('b', { layout: 'stacked', system: true })),
    want: [['#a-bit', 'tl', I], ['#a-bit', 'tr', I], ['#b-bit', 'bl', '0px']] },
  { name: 'a folded (closed) first post on a phone, the head still there: the bar takes the top corners', width: 390, markup: phoneFrame(post('a', { fold: 'folded' }), post('b')),
    want: [['#a-bar', 'tl', I], ['#a-bar', 'tr', I]] },
  { name: 'a folded last post: its bar takes the bottom corners', markup: frame(post('a'), post('b', { fold: 'folded' })),
    want: [['#b-bar', 'bl', I], ['#b-bar', 'br', I]] },
  { name: 'a card line last: it takes the bottom corners and the post above it none', markup: frame(post('a'), card('c')),
    want: [['#c', 'bl', I], ['#c', 'br', I], ['#a-grid', 'bl', '0px'], ['#a-foot', 'br', '0px'], ['#a-bit', 'bl', '0px']] },
  { name: 'a card line first: it takes the top corners', width: 390, markup: frame(card('c'), post('a')),
    want: [['#c', 'tl', I], ['#c', 'tr', I], ['#a-bit', 'tl', '0px']] },
  { name: 'a nested reply last: its right is the frame\'s, its left is indented and square', markup: frame(post('a'), post('b', { under: true })),
    want: [['#b-grid', 'br', I], ['#b-grid', 'bl', '0px'], ['#b-bit', 'bl', '0px']] },
];

for (const c of FRAME_CASES) {
  test(`frame corners, ${c.name}: set rounds them`, async ({ page }) => {
    await page.setViewportSize({ width: c.width ?? 1280, height: 900 });
    await page.setContent(`<!doctype html>${room(c.width ?? 1280)}<style>${foldFirst}:root{--kb-radius:8px}</style><body>${c.markup}</body>`);
    const got = await page.evaluate((w) => w.map(([s, k]) => getComputedStyle(document.querySelector(s!)!)[k as 'borderTopLeftRadius']), c.want.map(([s, k]) => [s, C[k]]));
    c.want.forEach(([s, k, v], i) => expect.soft(got[i], `${s} ${k}`).toBe(v));
  });
  test(`frame corners, ${c.name}: unset is square`, async ({ page }) => {
    await page.setViewportSize({ width: c.width ?? 1280, height: 900 });
    await page.setContent(`<!doctype html>${room(c.width ?? 1280)}<style>${foldFirst}</style><body>${c.markup}</body>`);
    const got = await page.evaluate((w) => w.map(([s, k]) => getComputedStyle(document.querySelector(s!)!)[k as 'borderTopLeftRadius']), c.want.map(([s, k]) => [s, C[k]]));
    c.want.forEach(([s, k], i) => expect.soft(got[i], `${s} ${k}`).toBe('0px'));
  });
}

/**
 * A band (`data-kb-event`) at either end of the frame is square, and so is what it publishes for the layers over it: its four corner
 * properties are 0px, so its `--kb-row-clip` cuts nothing that its own square edge does not (thread.css, the band's rule).
 */
test('frame corners, a band first and last: the row and its clip are square', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const band = (id: string) => post(id).replace('data-kb-kind="post"', 'data-kb-kind="post" data-kb-event=""');
  await page.setContent(`<!doctype html><style>${foldFirst}:root{--kb-radius:8px}</style><body>${frame(band('a'), post('m'), band('b'))}</body>`);
  const got = await page.evaluate(() => ['#a-grid', '#b-grid'].map((s) => {
    const cs = getComputedStyle(document.querySelector(s)!);
    return { radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].join(' '), corners: ['tl', 'tr', 'br', 'bl'].map((k) => cs.getPropertyValue(`--kb-row-corner-${k}`).trim()).join(' ') };
  }));
  for (const g of got) {
    expect.soft(g.radius).toBe('0px 0px 0px 0px');
    expect.soft(g.corners).toBe('0px 0px 0px 0px');
  }
});

for (const open of [false, true]) {
  test(`a phone's banner with the nav ${open ? 'open' : 'closed'}: ${open ? 'the nav takes the bottom' : 'the banner stands alone, all four corners'}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const markup = `<div class="kb-banner" id="banner">B</div><nav class="kb-nav"${open ? ' data-kb-open=""' : ''} id="nav">N</nav>`;
    for (const radius of ['', ':root{--kb-radius:8px}']) {
      await page.setContent(`<!doctype html>${room(390)}<style>${sheet}${radius}</style><body>${markup}</body>`);
      const r = await page.evaluate(() => { const s = getComputedStyle(document.getElementById('banner')!); return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius]; });
      const bottom = radius === '' || open ? '0px' : T;
      expect.soft(r, radius === '' ? 'unset' : 'set').toEqual([radius === '' ? '0px' : T, radius === '' ? '0px' : T, bottom, bottom]);
    }
  });
}

test('the meter\'s fill follows the meter\'s rounded corners', async ({ page }) => {
  await page.setContent(`<!doctype html><style>${sheet}:root{--kb-radius:8px}</style><body><div class="kb-meter"><span class="kb-meter-fill" id="fill"></span></div></body>`);
  expect.soft(await page.evaluate(() => getComputedStyle(document.getElementById('fill')!).borderTopLeftRadius)).toBe(I);
  await page.setContent(`<!doctype html><style>${sheet}</style><body><div class="kb-meter"><span class="kb-meter-fill" id="fill"></span></div></body>`);
  expect.soft(await page.evaluate(() => getComputedStyle(document.getElementById('fill')!).borderTopLeftRadius)).toBe('0px');
});

/**
 * The inner radius is a token of its own (`--kb-radius-inner`, one pixel less than `--kb-radius`, floored at 0), and `--kb-radius`'s default is a
 * length with a unit: `calc(0 - 1px)` is not valid, and a declaration that reads it is dropped. Probed through `line-height`, where a dropped
 * declaration shows as `normal` and a length as pixels.
 */
const PROBE = '<i id="inner" style="line-height:var(--kb-radius-inner)"></i><i id="outer" style="line-height:var(--kb-radius)"></i><div class="kb-acts"><i id="corner" style="line-height:var(--kb-acts-corner)"></i></div>';
for (const [label, extra, outer, inner] of [['default', '', '0px', '0px'], ['set', ':root{--kb-radius:8px}', '8px', '7px'], ['smaller than a pixel', ':root{--kb-radius:0.5px}', '0.5px', '0px']] as const) {
  test(`the inner radius token resolves, ${label}`, async ({ page }) => {
    await page.setContent(`<!doctype html><style>${sheet}${extra}</style><body>${PROBE}</body>`);
    const lh = (id: string) => page.evaluate((i) => getComputedStyle(document.getElementById(i)!).lineHeight, id);
    expect.soft(await lh('outer'), '--kb-radius').toBe(outer);
    expect.soft(await lh('inner'), '--kb-radius-inner').toBe(inner);
    expect.soft(await lh('corner'), '--kb-acts-corner').toBe(inner);
  });
}
