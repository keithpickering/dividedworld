/**
 * The builder's tests of the picture of a post (picture.ts). The acceptance tests (picture.acceptance.test.ts) hold what the source never carries; these hold what it does carry and how it is drawn, on a jsdom page
 * whose sheets, sizes, fetch and canvas are stood in for: jsdom lays nothing out, loads nothing, and drops much of an @font-face. The real browser is e2e/deplatformer-picture.spec.ts.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, test } from 'node:test';

/* jsdom ships no types here, so it is required rather than imported. */
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string, options: Record<string, unknown>) => { window: Window & typeof globalThis } };
const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://forum.test/t/1', pretendToBeVisual: true });
for (const name of Object.getOwnPropertyNames(window)) {
  if (name in globalThis || name === 'window' || name === 'document') continue;
  Object.defineProperty(globalThis, name, { configurable: true, get: () => (window as unknown as Record<string, unknown>)[name] });
}
Object.assign(globalThis, { window, document: window.document });

const { allowed, markupOf, pictureOf, TIMEOUT } = await import('./picture.ts');
const { stillRules } = await import('../row-copy.ts');
const { installGlassFonts } = await import('../../../../engine/ui/glass/apply.ts');
const { CSP } = await import('../../../../web/headers.ts');

/* Sheets: rules as a browser gives them, duck-typed as picture.ts reads them. */
const style = (selector: string, body: string, nested: unknown[] = []) => ({ selectorText: selector, style: { cssText: body }, cssRules: nested, cssText: `${selector} { ${body} }` });
const group = (head: string, rules: unknown[], more: Record<string, unknown> = {}) => ({ cssText: `${head} { }`, cssRules: rules, ...more });
const media = (query: string, rules: unknown[]) => group(`@media ${query}`, rules, { media: { mediaText: query } });
const face = (family: string, over: Record<string, string> = {}) => {
  const values: Record<string, string> = { 'font-family': family, 'font-weight': '400', 'font-style': 'normal', src: `url("/fonts/${family}.woff2") format("woff2")`, ...over };
  return { cssText: `@font-face { }`, style: { cssText: Object.entries(values).map(([k, v]) => `${k}: ${v};`).join(' '), getPropertyValue: (n: string) => values[n] ?? '' } };
};
let sheets: unknown[] = [];
Object.defineProperty(window.document, 'styleSheets', { configurable: true, get: () => sheets });
Object.defineProperty(window.document, 'adoptedStyleSheets', { configurable: true, writable: true, value: [] });
const sheet = (rules: unknown[], more: Record<string, unknown> = {}) => ({ cssRules: rules, href: null, disabled: false, media: { mediaText: '' }, ...more });

const matching = new Set<string>();
(window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({ matches: matching.has(query) });
Object.defineProperty(globalThis, 'matchMedia', { configurable: true, get: () => (window as unknown as { matchMedia: unknown }).matchMedia });

const asked: string[] = [];
let answers: Record<string, string | 'fail' | 'never'> = {};
globalThis.fetch = ((url: string, init?: RequestInit) => {
  asked.push(url);
  const answer = answers[new URL(url).pathname] ?? 'fail';
  if (answer === 'fail') return Promise.reject(new TypeError('offline'));
  if (answer === 'never') return new Promise((_, refuse) => init?.signal?.addEventListener('abort', () => refuse(new Error('aborted'))));
  return Promise.resolve(new Response(answer, { headers: { 'content-type': 'image/png' } }));
}) as typeof fetch;
const b64 = (s: string) => Buffer.from(s).toString('base64');

function rowOf(words: string, over: { place?: string; row?: string } = {}): HTMLElement {
  document.body.innerHTML = `<div ${over.place ?? 'class="kb-thread" data-kb-look="house"'}><div class="kb-act-grid" data-kb-post-row="" ${over.row ?? ''}><div data-kb-words-box="">${words}</div></div></div>`;
  return document.querySelector<HTMLElement>('[data-kb-post-row]')!;
}
const parsed = (markup: string) => new window.DOMParser().parseFromString(markup, 'image/svg+xml');
const cssOf = async (row: HTMLElement) => parsed(await markupOf(row)).getElementsByTagName('style')[0]!.textContent!;

beforeEach(() => { sheets = []; matching.clear(); asked.length = 0; answers = {}; document.documentElement.removeAttribute('data-kb-mode'); document.documentElement.removeAttribute('style'); (window.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []; });

describe('the sheets the copy carries', () => {
  test('are the rules that match the row, in it or above it, and no others', async () => {
    sheets = [sheet([style('.kb-act-grid p', 'color: red'), style('.kb-thread .kb-act-grid', 'margin: 0'), style('.elsewhere', 'color: blue'), style('.kb-act-grid p::before', 'content: "x"'), style('::after', 'content: "y"')])];
    const css = await cssOf(rowOf('<p>words</p>'));
    for (const kept of ['.kb-act-grid p {', '.kb-thread .kb-act-grid {', '.kb-act-grid p::before {', '::after {']) assert.ok(css.includes(kept), kept);
    assert.ok(!css.includes('.elsewhere'));
  });

  test('ask about a pseudo-element’s rule without it, so one of an element the row has not is left out', async () => {
    sheets = [sheet([style('.kb-act-grid em::before', 'content: "x"'), style('[data-kb-words-box] > ::after', 'content: "y"'), style('.kb-act-grid em > ::after', 'content: "z"')])];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.deepEqual(['"x"', '"y"', '"z"'].map((kept) => css.includes(kept)), [false, true, false]);
  });

  test('take adopted sheets, and skip one that cannot be read or is off', async () => {
    const cannot = { get cssRules(): never { throw new Error('cross-origin'); }, media: { mediaText: '' } };
    sheets = [cannot, sheet([style('p', 'color: red')], { disabled: true })];
    (window.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = [sheet([style('p', 'color: green')])];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.ok(css.includes('color: green') && !css.includes('color: red'));
  });

  test('have each media query decided as it is now, nested ones too, and a sheet’s own', async () => {
    matching.add('(min-width: 5px)');
    sheets = [
      sheet([media('(min-width: 5px)', [style('p', 'color: red')]), media('(max-width: 1px)', [style('p', 'color: blue')]), style('p', 'margin: 0', [media('(max-width: 1px)', [{ style: { cssText: 'color: pink;' }, cssText: 'color: pink;' }])])]),
      sheet([style('p', 'color: olive')], { media: { mediaText: '(max-width: 1px)' } }),
    ];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.ok(css.includes('color: red') && !css.includes('@media'));
    for (const not of ['blue', 'pink', 'olive']) assert.ok(!css.includes(not), not);
  });

  test('keep layers in their order, and supports and container rules', async () => {
    sheets = [sheet([{ cssText: '@layer base, over;' }, group('@layer over', [style('.gone', 'color: red')]), group('@layer base', [style('p', 'color: red')]), group('@supports (display: grid)', [style('p', 'gap: 0')]), group('@container (width < 3em)', [style('p', 'gap: 1px')])])];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.ok(css.indexOf('@layer base, over;') < css.indexOf('@layer over') && css.indexOf('@layer over') < css.indexOf('@layer base {'));
    assert.ok(css.includes('@supports (display: grid)') && css.includes('@container (width < 3em)'));
  });

  test('keep nesting, follow an @import, and take an @property and only the keyframes that are named', async () => {
    sheets = [sheet([
      { cssText: '@import url(a.css);', media: { mediaText: '' }, styleSheet: sheet([style('p', 'animation-name: slide')]) },
      style('p', 'color: red', [style('& b', 'color: blue')]),
      { cssText: '@keyframes slide { from { top: 0 } }', name: 'slide' },
      { cssText: '@keyframes unused { from { top: 0 } }', name: 'unused' },
      { cssText: '@property --p { syntax: "<length>"; inherits: false; initial-value: 0px; }' },
    ])];
    const css = await cssOf(rowOf('<p>words <b>bold</b></p>'));
    assert.ok(/p \{[^}]*color: red[^}]*& b \{[^}]*color: blue/s.test(css), css);
    assert.ok(css.includes('@keyframes slide') && !css.includes('unused') && css.includes('@property --p'));
  });

  test('ask about a rule by more than its plain classes: a class it says is not there, one written with an escape, and a selector this page cannot read', async () => {
    sheets = [sheet([style('p:not(.gone)', 'color: red'), style('.w-1\\/2', 'color: blue'), style('p:unheard-of(x)', 'color: green'), style('p.gone', 'color: gray')])];
    const css = await cssOf(rowOf('<p class="w-1/2">words</p>'));
    assert.deepEqual(['red', 'blue', 'green', 'gray'].map((color) => css.includes(`color: ${color}`)), [true, true, true, false]);
  });

  test('keep an imported sheet’s layer, a scope’s rules unasked, and read a url against the sheet it is in', async () => {
    answers = { '/css/bg.png': 'BG' };
    sheets = [sheet([
      { cssText: '@import url("a.css") layer(base);', media: { mediaText: '' }, layerName: 'base', styleSheet: sheet([style('p', 'color: red')]) },
      group('@scope (.kb-thread)', [style(':scope > .far', 'color: blue')]),
      style('p', 'background-image: url("bg.png")'),
    ], { href: 'https://forum.test/css/main.css' })];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.match(css, /@layer base \{\s*p \{ color: red/);
    assert.match(css, /@scope \(.kb-thread\) \{\s*:scope > .far/);
    assert.ok(css.includes(`base64,${b64('BG')}`), css);
  });

  test('stand in shells with the class and data of html, body and the ancestors, with :root rewritten to the html shell', async () => {
    document.documentElement.setAttribute('data-kb-mode', 'dark');
    document.body.className = 'kb-body';
    sheets = [sheet([style(':root', '--a: 1'), style('html[data-kb-mode="dark"] .kb-act-grid p', 'color: red'), style('body.kb-body', 'color: blue')])];
    const doc = parsed(await markupOf(rowOf('<p>words</p>')));
    const html = doc.getElementsByTagName('html')[0]!;
    assert.equal(html.getAttribute('data-kb-mode'), 'dark');
    assert.equal(html.hasAttribute('data-dw-root'), true);
    assert.equal(doc.getElementsByTagName('body')[0]!.getAttribute('class'), 'kb-body');
    assert.ok(doc.getElementsByTagName('body')[0]!.querySelector('.kb-thread > .kb-act-grid'));
    const css = doc.getElementsByTagName('style')[0]!.textContent!;
    assert.ok(css.includes('[data-dw-root] { --a: 1') && !css.includes(':root'));
    for (const shell of [html, doc.getElementsByTagName('body')[0]!, doc.querySelector('.kb-thread')!]) assert.match(shell.getAttribute('style') ?? '', /display: contents !important/);
    document.body.className = '';
  });

  test('carry the custom properties of html, and the inherited values the row gets', async () => {
    document.documentElement.style.setProperty('--kb-ink', '#123456');
    const row = rowOf('<p>words</p>', { place: 'class="kb-thread" style="color: rgb(1, 2, 3)"' });
    const doc = parsed(await markupOf(row));
    assert.match(doc.getElementsByTagName('html')[0]!.getAttribute('style')!, /--kb-ink: #123456/);
    assert.match(doc.querySelector('.kb-thread')!.getAttribute('style')!, /color: rgb\(1, 2, 3\)/);
  });

  test('give a shell its language, its direction and that it is open, and a container its width to be asked about', async () => {
    const row = rowOf('<p>words</p>', { place: 'class="kb-thread" lang="ja" dir="rtl" open="" style="container-type: inline-size; container-name: thread"' });
    Object.defineProperty(row.parentElement, 'offsetWidth', { value: 640 });
    const real = window.getComputedStyle;
    Object.defineProperty(globalThis, 'getComputedStyle', { configurable: true, value: (el: Element, pseudo?: string) => {
      const read = real.call(window, el, pseudo);
      const of: Record<string, string> = el === row.parentElement ? { 'container-type': 'inline-size', 'container-name': 'thread', 'line-height': '24px', 'font-size': '16px', color: 'red', '-webkit-text-fill-color': 'blue', '-webkit-text-stroke-width': '2px', '-webkit-text-stroke': '2px blue' } : {};
      return new Proxy(read, { get: (it, name) => (name === 'getPropertyValue' ? (n: string) => of[n] ?? it.getPropertyValue(n) : Reflect.get(it, name, it)) });
    } });
    try {
      const shell = parsed(await markupOf(row)).querySelector('.kb-thread')!;
      assert.deepEqual(['lang', 'dir', 'open'].map((name) => shell.getAttribute(name)), ['ja', 'rtl', '']);
      const own = shell.getAttribute('style')!;
      assert.match(own, /display: block !important; width: 640px !important/);
      assert.match(own, /line-height: 1.5 !important/);
      assert.match(own, /-webkit-text-fill-color: blue !important/);
    } finally { Object.defineProperty(globalThis, 'getComputedStyle', { configurable: true, value: real.bind(window) }); }
  });

  test('give a post row that is no thread’s grid the ground its frame gave it', async () => {
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.match(css, /\[data-kb-post-row\]:not\(\.kb-act-grid\) \{ background: var\(--kb-post-bg\)/);
  });

  test('stop everything that moves, by the same rules as the still copy', async () => {
    assert.ok((await cssOf(rowOf('<p>words</p>'))).includes(stillRules('[data-dw-still]')));
    const sheetText = readFileSync(new URL('../cut-to-pieces/still.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const line of stillRules('[data-dw-still]').split('\n')) assert.ok(sheetText.replace(/\s+/g, ' ').includes(line.replace(/\s+/g, ' ')), line);
  });

  test('fill what the CSSOM left as holes from the computed value, on an element and on its pseudo-element', async () => {
    sheets = [sheet([style('p, p::before', 'padding: var(--p); border-top-style: ; border-top-width: ; --x: ;')])];
    const row = rowOf('<p style="border-top-style: solid; border-top-width: 3px">words</p>');
    const doc = parsed(await markupOf(row));
    const p = doc.getElementsByTagName('p')[0]!;
    assert.match(p.getAttribute('style')!, /border-top-style: solid; border-top-width: 3px/);
    assert.equal(p.getAttribute('data-dw-holed'), '0');
    assert.match(doc.getElementsByTagName('style')[0]!.textContent!, /\[data-dw-holed="0"\]::before \{ /);
  });

  test('turn viewport units into px of this window', async () => {
    Object.assign(window, { innerWidth: 1000, innerHeight: 500 });
    sheets = [sheet([style('p', 'width: 10vw; height: 50vh; margin: 2vmin; padding: 1dvh 1vmax; --x: a1vw')])];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.match(css, /width: 100px; height: 250px; margin: 10px; padding: 5px 10px; --x: a1vw/);
  });
});

describe('what it points at', () => {
  test('is fetched into data: URLs where the policy would let it, and asked for nowhere else', async () => {
    answers = { '/a.png': 'AAA', '/bg.png': 'BBB' };
    sheets = [sheet([style('p', 'background-image: url("/bg.png"); mask-image: url(https://elsewhere.test/m.svg)')])];
    const doc = parsed(await markupOf(rowOf('<p>words</p><img src="/a.png" alt="a"><img src="https://elsewhere.test/b.png" alt="b"><svg><image href="/a.png"></image></svg>')));
    const css = doc.getElementsByTagName('style')[0]!.textContent!;
    assert.ok(css.includes(`url("data:image/png;base64,${b64('BBB')}")`) && css.includes('mask-image: linear-gradient(#0000,#0000)'), css);
    assert.equal(doc.getElementsByTagName('img')[0]!.getAttribute('src'), `data:image/png;base64,${b64('AAA')}`);
    /* The picture that cannot be read is a box of its size, with no image to break. */
    assert.equal(doc.getElementsByTagName('img').length, 1);
    assert.equal(doc.getElementsByTagName('image')[0]!.getAttribute('href'), `data:image/png;base64,${b64('AAA')}`);
    assert.ok(asked.every((url) => new URL(url).origin === 'https://forum.test'), asked.join(' '));
  });

  test('keeps the size of a picture, read or not', async () => {
    const row = rowOf('<img src="https://elsewhere.test/b.png" alt="b" data-sized="">');
    const img = row.querySelector('img')!;
    Object.defineProperties(img, { offsetWidth: { value: 40 }, offsetHeight: { value: 30 } });
    const doc = parsed(await markupOf(row));
    const stand = doc.querySelector('[data-sized]')!;
    assert.match(stand.getAttribute('style')!, /width: 40px !important; height: 30px !important/);
  });

  test('asks for nothing where a picture has no source, which is the page’s own address, and stands an empty box of its size', async () => {
    const row = rowOf('<img data-sized="" alt="none"><img src="" data-sized="" alt="empty"><img src="  " data-sized="" alt="blank"><svg><image></image><image href=""></image></svg>');
    for (const img of row.querySelectorAll('img')) Object.defineProperties(img, { offsetWidth: { value: 40 }, offsetHeight: { value: 30 } });
    sheets = [sheet([style('p', 'background-image: url("")')])];
    const doc = parsed(await markupOf(row));
    assert.deepEqual(asked, []);
    assert.equal(doc.getElementsByTagName('img').length, 0);
    const boxes = [...doc.getElementsByTagName('div')].filter((div) => div.hasAttribute('data-sized'));
    assert.deepEqual(boxes.map((box) => [box.hasAttribute('src'), box.hasAttribute('alt'), /width: 40px/.test(box.getAttribute('style')!), /height: 30px/.test(box.getAttribute('style')!)]), Array(3).fill([false, false, true, true]));
    assert.deepEqual([...doc.getElementsByTagName('image')].map((image) => image.getAttribute('href')), [null, null]);
  });

  test('asks for a file once, and asks again only for one that failed', async () => {
    answers = { '/once.png': 'A' };
    const row = rowOf('<img src="/once.png" alt="a"><img src="/once.png" alt="a"><img src="/flaky.png" alt="b">');
    await markupOf(row);
    await markupOf(row);
    assert.deepEqual(asked.map((u) => new URL(u).pathname).sort(), ['/flaky.png', '/flaky.png', '/once.png']);
  });

  test('keeps what is a data: URL already, and follows an older xlink:href', async () => {
    const doc = parsed(await markupOf(rowOf('<img src="data:image/png;base64,QQ==" alt="a"><svg style="display: none"><symbol id="star"><path class="ray" d="M0 0h1"></path></symbol></svg><svg class="one"><use xlink:href="#star"></use></svg>')));
    assert.equal(doc.getElementsByTagName('img')[0]?.getAttribute('src'), 'data:image/png;base64,QQ==');
    assert.equal(doc.querySelectorAll('.one .ray').length, 1);
  });

  test('keeps the last 64 files and no more, and counts those still on their way as none of them', async () => {
    const many = (name: string, n: number) => rowOf(Array.from({ length: n }, (_, i) => `<img src="/${name}-${i}.png" alt="">`).join(''));
    for (let i = 0; i < 130; i++) answers[`/few-${i}.png`] = 'x';
    await markupOf(many('few', 70));
    asked.length = 0;
    await markupOf(rowOf('<img src="/few-69.png" alt=""><img src="/few-0.png" alt="">'));
    assert.deepEqual(asked.map((u) => new URL(u).pathname), ['/few-0.png']);
    /* More at once than are kept, and more in all than is kept: once they are in, a small file is still kept. */
    for (let i = 0; i < 130; i++) answers[`/big-${i}.png`] = 'x'.repeat(300_000);
    await markupOf(many('big', 130));
    answers['/small.png'] = 's';
    asked.length = 0;
    await markupOf(rowOf('<img src="/small.png" alt="">'));
    await markupOf(rowOf('<img src="/small.png" alt="">'));
    assert.equal(asked.length, 1);
  });

  test('takes no answer that is an error for the file', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = (() => Promise.resolve(new Response('not found', { status: 404 }))) as typeof fetch;
    try { assert.equal(parsed(await markupOf(rowOf('<img src="/missing.png" alt="a">'))).getElementsByTagName('img').length, 0); } finally { globalThis.fetch = real; }
  });

  test('gives up on a file whose bytes never come', async (t) => {
    const real = globalThis.fetch;
    globalThis.fetch = (() => Promise.resolve({ ok: true, headers: new Headers(), arrayBuffer: () => new Promise(() => {}) })) as unknown as typeof fetch;
    try {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const made = markupOf(rowOf('<img src="/stalls.png" alt="a">'));
      await new Promise((r) => setImmediate(r));
      t.mock.timers.tick(TIMEOUT + 1);
      assert.equal(parsed(await made).getElementsByTagName('img').length, 0);
    } finally { globalThis.fetch = real; }
  });

  test('keeps a data: URL that holds quotes as one', async () => {
    const written = 'url("data:image/svg+xml;utf8,<svg xmlns=\\"x\\"/>")';
    sheets = [sheet([style('p', `background-image: ${written}`)])];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.ok(css.includes(written), css);
  });

  test('reads a url that is written with a CSS escape by its code', async () => {
    answers = { '/a b.png': 'no', '/a%20b.png': 'AB' };
    sheets = [sheet([style('p', 'background-image: url("/a\\20 b.png"); mask-image: url("data:image/svg+xml,<svg\\a width=\\"1\\"/>")')])];
    const css = await cssOf(rowOf('<p>words</p>'));
    assert.ok(css.includes(`base64,${b64('AB')}`), css);
    assert.ok(css.includes('url("data:image/svg+xml,<svg\\a width=\\"1\\"/>")'), css);
  });

  test('fetches for a custom property only where something asks for it', async () => {
    answers = { '/asked.png': 'A', '/unasked.png': 'U', '/own-unasked.png': 'O' };
    sheets = [sheet([style('.kb-thread', '--asked: url("/asked.png"); --unasked: url("/unasked.png");'), style('p', 'background: var(--asked)')])];
    await markupOf(rowOf('<p style="--own: url(/own-unasked.png)">words</p>'));
    assert.deepEqual(asked.map((u) => new URL(u).pathname), ['/asked.png']);
  });

  test('gives up on a fetch that never answers', async (t) => {
    answers = { '/hang.png': 'never' };
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const made = markupOf(rowOf('<img src="/hang.png" alt="a">'));
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(TIMEOUT + 1);
    assert.equal(parsed(await made).getElementsByTagName('img').length, 0);
  });

  test('puts in only the faces of the families the row is set in, each with its text’s range', async () => {
    answers = { '/fonts/Used.woff2': 'U', '/fonts/Range.woff2': 'R', '/fonts/Other.woff2': 'O', '/fonts/Bold.woff2': 'B' };
    sheets = [sheet([
      face('Used'), face('Used', { 'font-weight': '700', src: 'url("/fonts/Bold.woff2")' }), face('Range', { 'unicode-range': 'U+4E00-9FFF' }), face('Other'),
    ])];
    const row = rowOf('<p style="font-family: Used, Range, serif">words</p>');
    const css = await cssOf(row);
    assert.ok(css.includes(`data:image/png;base64,${b64('U')}`), css);
    for (const not of ['R', 'O', 'B']) assert.ok(!css.includes(`base64,${b64(not)}`), not);
    assert.deepEqual(asked.map((u) => new URL(u).pathname), ['/fonts/Used.woff2']);
  });

  test('puts in the face of the weight and style the words are set in, and one whose range only a form’s words are in', async () => {
    answers = { '/fonts/plain.woff2': 'plain', '/fonts/bold.woff2': 'bold', '/fonts/slant.woff2': 'slant', '/fonts/han.woff2': 'han' };
    const file = (name: string) => ({ src: `url("/fonts/${name}.woff2")` });
    sheets = [sheet([face('Used', file('plain')), face('Used', { 'font-weight': '700', ...file('bold') }), face('Used', { 'font-style': 'italic', ...file('slant') }), face('Used', { 'unicode-range': 'U+4E00-9FFF', ...file('han') })])];
    const inside = async (words: string, typed = '') => {
      asked.length = 0;
      const row = rowOf(`<div style="font-family: Used">${words}<textarea></textarea></div>`);
      row.querySelector('textarea')!.value = typed;
      const css = await cssOf(row);
      return ['plain', 'bold', 'slant', 'han'].filter((name) => css.includes(`base64,${b64(name)}`));
    };
    assert.deepEqual(await inside('a'), ['plain']);
    assert.deepEqual(await inside('<b style="font-weight: 700">a</b>'), ['plain', 'bold']);
    assert.deepEqual(await inside('<i style="font-style: italic">a</i>'), ['plain', 'slant']);
    assert.deepEqual(await inside('a', '天'), ['plain', 'han']);
  });

  test('puts in a face the glass added, which no sheet names', async () => {
    answers = { '/fonts/Glass.woff2': 'G' };
    const FakeFace = class {};
    Object.defineProperties(window, { FontFace: { configurable: true, value: FakeFace } });
    Object.defineProperty(window.document, 'fonts', { configurable: true, value: { add: () => {} } });
    installGlassFonts(window.document, { fonts: [{ family: 'Glass Face', file: '/fonts/Glass.woff2', weight: 500, style: 'normal', ink: 1 }] } as never);
    const css = await cssOf(rowOf('<p style="font-family: \'Glass Face\'">words</p>'));
    assert.ok(css.includes(`data:image/png;base64,${b64('G')}`), css);
  });

  test('names nothing outside by a style on an element either, and drops a # reference that has nothing to point at', async () => {
    const row = rowOf('<p style="filter: url(#bend); background: url(https://elsewhere.test/x.png)">words</p><svg><rect fill="url(#g)" filter="url(#f)" width="1" height="1"></rect></svg>');
    const doc = parsed(await markupOf(row));
    const p = doc.getElementsByTagName('p')[0]!;
    assert.ok(!/url\(/.test(p.getAttribute('style')!), p.getAttribute('style')!);
    const rect = doc.getElementsByTagName('rect')[0]!;
    assert.deepEqual([rect.getAttribute('fill'), rect.getAttribute('filter')], ['none', null]);
  });

  test('drops a # reference on every element that has one, and any other address an attribute holds', async () => {
    const doc = parsed(await markupOf(rowOf('<svg><rect filter="url(#aaaaaaaaaaaaaaaaaaaaaaaa)"></rect><rect clip-path="url(#b)"></rect><linearGradient href="https://elsewhere.test/g.svg#g"></linearGradient></svg><input type="image" src="https://elsewhere.test/b.png"><iframe srcdoc="x"></iframe><table background="/t.png"><tbody></tbody></table>')));
    for (const rect of doc.getElementsByTagName('rect')) assert.deepEqual([...rect.attributes].map((a) => a.name), []);
    assert.deepEqual([...doc.getElementsByTagName('*')].flatMap((e) => ['src', 'href', 'background', 'srcdoc'].filter((n) => e.hasAttribute(n))), []);
  });

  test('names nothing outside by the style of a picture that cannot be had, its own or the page’s', async () => {
    const markup = await markupOf(rowOf('<p>words <img src="https://elsewhere.test/p.png" style="background-image: url(https://elsewhere.test/bg.png)"><img src="/gone.png" style="background: url(/gone-too.png)"></p>'));
    assert.ok(!/elsewhere|gone/.test(markup), markup);
  });

  test('names nothing outside by an attribute an svg paints by, by a custom property, or by a URL in capitals', async () => {
    const markup = await markupOf(rowOf('<p style="--a: URL(https://elsewhere.test/u.png); background: var(--a)">words</p><svg><rect class="r" fill="url(https://elsewhere.test/a.svg#g)" filter="url(https://elsewhere.test/f.svg#x)" mask="url(/elsewhere.svg#m)"></rect></svg>'));
    assert.ok(!/elsewhere/.test(markup), markup);
    const rect = parsed(markup).getElementsByTagName('rect')[0]!;
    assert.deepEqual([rect.getAttribute('fill'), rect.hasAttribute('filter'), rect.hasAttribute('mask')], ['none', false, false]);
  });

  test('keeps the row where `leave` matches the row itself, since it names what is in it', async () => {
    const markup = await markupOf(rowOf('<p>kept <b data-x="">gone</b></p>', { row: 'data-x=""' }), { leave: '[data-x]' });
    assert.ok(markup.includes('kept') && !markup.includes('gone'), markup);
  });

  test('puts what a <use> points at in its place, since no id is carried', async () => {
    const doc = parsed(await markupOf(rowOf('<svg><defs><symbol id="star" viewBox="0 0 2 2"><path d="M0 0h1"></path></symbol></defs><use href="#star" x="3" width="4" height="4"></use></svg>')));
    assert.equal(doc.getElementsByTagName('use').length, 0);
    const inner = doc.getElementsByTagName('svg')[2]!;
    assert.deepEqual([inner.getAttribute('viewBox'), inner.getAttribute('x'), inner.getAttribute('width'), inner.getElementsByTagName('path').length], ['0 0 2 2', '3', '4', 1]);
  });

  test('fetches only where connect-src allows', () => {
    const sources = CSP.split(';').find((d) => d.trim().startsWith('connect-src'))!.trim().split(' ').slice(1);
    assert.deepEqual(sources.filter((s) => s.startsWith('https:')), ['https://*.supabase.co']);
    for (const yes of ['https://forum.test/a.png', 'https://abc.supabase.co/storage/a.png']) assert.equal(allowed(yes), true, yes);
    for (const no of ['https://elsewhere.test/a.png', 'http://abc.supabase.co/a.png', 'https://supabase.co.evil.test/a.png', 'ftp://forum.test/a', 'http://[']) assert.equal(allowed(no), false, no);
  });
});

describe('state a clone loses', () => {
  const context = (drawn: unknown[][]) => () => ({ drawImage: (...args: unknown[]) => drawn.push(args), getImageData: () => ({ data: new Uint8ClampedArray([1, 1, 1, 1]) }) });
  const proto = window.HTMLCanvasElement.prototype as unknown as { getContext: unknown; toDataURL: unknown };

  test('a canvas is its picture, and a video its frame', async () => {
    const drawn: unknown[][] = [];
    const [getContext, toDataURL] = [proto.getContext, proto.toDataURL];
    proto.getContext = context(drawn); proto.toDataURL = () => 'data:image/png;base64,Q0FOVkFT';
    try {
      const row = rowOf('<canvas width="8" height="4" class="ink"></canvas><video class="v"></video>');
      const video = row.querySelector('video')!;
      Object.defineProperties(video, { readyState: { value: 2 }, videoWidth: { value: 6 }, videoHeight: { value: 3 } });
      const doc = parsed(await markupOf(row));
      const imgs = [...doc.getElementsByTagName('img')];
      assert.deepEqual(imgs.map((i) => [i.getAttribute('class'), i.getAttribute('src')]), [['ink', 'data:image/png;base64,Q0FOVkFT'], ['v', 'data:image/png;base64,Q0FOVkFT']]);
      assert.equal(drawn.length, 2);
    } finally { proto.getContext = getContext; proto.toDataURL = toDataURL; }
  });

  test('a picture’s chosen source, a form’s values and a scroll', async () => {
    answers = { '/two.png': '2' };
    const row = rowOf('<img src="/one.png" srcset="/two.png 2x" sizes="1px" alt="a"><picture><source srcset="/three.png"><img src="/two.png" alt="b"></picture><input value="old"><input type="checkbox"><input type="password" value="secret"><textarea>old</textarea><select><option>a</option><option>b</option></select><div class="scrolled"><span>in</span></div>');
    const [img] = row.querySelectorAll('img');
    Object.defineProperty(img, 'currentSrc', { value: 'https://forum.test/two.png' });
    const [text, box, password] = row.querySelectorAll('input');
    text!.value = 'typed'; box!.checked = true; password!.value = 'secret';
    row.querySelector('textarea')!.value = 'written';
    row.querySelector('select')!.selectedIndex = 1;
    Object.defineProperty(row.querySelector('.scrolled'), 'scrollTop', { value: 20 });
    const doc = parsed(await markupOf(row));
    const all = [...doc.getElementsByTagName('img')];
    assert.deepEqual(all.map((i) => [i.getAttribute('src'), i.hasAttribute('srcset'), i.hasAttribute('sizes')]), [[`data:image/png;base64,${b64('2')}`, false, false], [`data:image/png;base64,${b64('2')}`, false, false]]);
    assert.equal(doc.getElementsByTagName('source').length, 0);
    const inputs = [...doc.getElementsByTagName('input')];
    assert.deepEqual(inputs.map((i) => [i.getAttribute('value'), i.hasAttribute('checked')]), [['typed', false], ['on', true], [null, false]]);
    assert.equal(doc.getElementsByTagName('textarea')[0]!.textContent, 'written');
    assert.deepEqual([...doc.getElementsByTagName('option')].map((o) => o.hasAttribute('selected')), [false, true]);
    assert.match(doc.querySelector('.scrolled > span')!.getAttribute('style')!, /top: -20px/);
  });

  test('a picture of a canvas is at most twice the size it stands at, and a box scrolled across shows where it was scrolled to', async () => {
    const row = rowOf('<canvas width="400" height="200"></canvas><div class="across"><span>in</span></div><iframe class="none" src="/f"></iframe><p inert="">still words</p>');
    const canvas = row.querySelector('canvas')!;
    Object.defineProperties(canvas, { offsetWidth: { value: 50 }, offsetHeight: { value: 25 } });
    Object.defineProperty(row.querySelector('.across'), 'scrollLeft', { value: 15 });
    const drawn: number[][] = [];
    const proto = window.HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
    const { getContext, toDataURL } = proto;
    Object.assign(proto, { getContext: () => ({ drawImage: (...a: unknown[]) => drawn.push(a.slice(3) as number[]) }), toDataURL: () => 'data:image/png;base64,AA' });
    try {
      const doc = parsed(await markupOf(row));
      assert.deepEqual(drawn, [[100, 50]]);
      assert.match(doc.querySelector('.across > span')!.getAttribute('style')!, /left: -15px/);
      assert.match(doc.querySelector('.none')!.getAttribute('style')!, /display: none/);
      assert.equal(doc.querySelectorAll('[inert]').length, 0);
    } finally { Object.assign(proto, { getContext, toDataURL }); }
  });

  test('a running animation is stilled at its value now', async () => {
    const row = rowOf('<p class="m">words</p>');
    const p = row.querySelector('p')!;
    p.style.color = 'rgb(9, 9, 9)';
    row.getAnimations = () => [{ effect: { target: p, getKeyframes: () => [{ color: 'red', offset: 0 }] } } as unknown as Animation];
    const doc = parsed(await markupOf(row));
    assert.match(doc.querySelector('p.m')!.getAttribute('style')!, /color: rgb\(9, 9, 9\) !important; animation: none !important/);
  });
});

describe('the well-formed source', () => {
  test('drops the names XML refuses, and the characters it does not allow in a sheet', async () => {
    const row = rowOf('<p>words</p>');
    const p = row.querySelector('p')!;
    p.innerHTML = '<span @click="a" 1x="b" data-ok="c" xmlns="urn:no" a:b="d">x</span>';
    sheets = [sheet([style('p', 'content: "a\u0001b"')])];
    const doc = parsed(await markupOf(row));
    assert.equal(doc.getElementsByTagName('parsererror').length, 0);
    assert.deepEqual([...doc.getElementsByTagName('span')[0]!.attributes].map((a) => a.name), ['data-ok']);
    assert.match(doc.getElementsByTagName('style')[0]!.textContent!, /content: "ab"/);
  });

  test('lays the row out at its own size, unturned, in an svg of that size with the page’s font size', async () => {
    const row = rowOf('<p>words</p>', { row: 'style="transform: rotate(3deg); margin-top: 9px"' });
    Object.defineProperties(row, { offsetWidth: { value: 300 }, offsetHeight: { value: 120 } });
    document.documentElement.style.fontSize = '18px';
    const doc = parsed(await markupOf(row));
    const svg = doc.documentElement;
    assert.deepEqual([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('style')], ['300', '120', 'font-size: 18px;']);
    assert.match(doc.querySelector('[data-kb-post-row]')!.getAttribute('style')!, /transform: none !important.*margin: 0px !important.*width: 300px !important.*height: 120px !important/);
    assert.equal(row.style.transform, 'rotate(3deg)');
  });
});

describe('pictureOf', () => {
  const proto = window.HTMLCanvasElement.prototype as unknown as { getContext: unknown };
  /** A page that decodes, with a canvas whose passes read `reads` in turn. */
  async function drawn(w: number, h: number, reads: number[], decode: () => Promise<void> = () => Promise.resolve()) {
    const row = rowOf('<p>words</p>');
    Object.defineProperties(row, { offsetWidth: { value: w }, offsetHeight: { value: h } });
    const calls: unknown[][] = [];
    const real = proto.getContext;
    const RealImage = window.Image;
    let src = '';
    Object.defineProperty(globalThis, 'Image', { configurable: true, value: class { set src(v: string) { src = v; } decode = decode; } });
    proto.getContext = () => ({ clearRect: () => {}, drawImage: (...a: unknown[]) => calls.push(a), getImageData: () => { const v = reads.length > 1 ? reads.shift()! : reads[0]!; return { data: new Uint8ClampedArray([v, 0, 0, 0]) }; } });
    try { return { picture: await pictureOf(row), calls, src }; } finally { proto.getContext = real; Object.defineProperty(globalThis, 'Image', { configurable: true, value: RealImage }); }
  }

  test('is drawn from a data: URL at up to twice the row, within 2048 by 4096', async () => {
    for (const [w, h, scale] of [[300, 100, 2], [2048, 100, 1], [300, 8192, 0.5], [1500, 100, 2048 / 1500]] as const) {
      const { picture, src } = await drawn(w, h, [7]);
      assert.ok(src.startsWith('data:image/svg+xml;charset=utf-8,'));
      assert.deepEqual([picture!.w, picture!.h, picture!.scale, picture!.canvas.width, picture!.canvas.height], [w, h, scale, Math.round(w * scale), Math.round(h * scale)]);
    }
  });

  test('is drawn again until two passes agree, and no more than six times', async () => {
    assert.equal((await drawn(10, 10, [5, 5])).calls.length, 2);
    assert.equal((await drawn(10, 10, [0, 3, 5, 5])).calls.length, 4);
    const never = await drawn(10, 10, [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(never.calls.length, 6);
    assert.ok(never.picture);
  });

  test('is null where it comes out blank, where it has no size, and where the image never decodes', async (t) => {
    assert.equal((await drawn(10, 10, [0])).picture, null);
    assert.equal((await drawn(0, 0, [1])).picture, null);
    assert.equal((await drawn(10, 0, [1])).picture, null);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const hung = drawn(10, 10, [1], () => new Promise(() => {}));
    for (let i = 0; i < 20; i++) { await new Promise((r) => setImmediate(r)); t.mock.timers.tick(TIMEOUT); }
    assert.equal((await hung).picture, null);
  });
});
