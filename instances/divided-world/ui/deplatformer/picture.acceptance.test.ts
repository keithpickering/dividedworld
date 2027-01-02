/**
 * Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 5): the picture of the post. Node has no page, so a jsdom one is set up before the module
 * loads. It decodes no image, and nothing can be fetched from it.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

/* jsdom ships no types here, so it is required rather than imported. */
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string, options: Record<string, unknown>) => { window: Window & typeof globalThis } };
const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://forum.test/t/1', pretendToBeVisual: true });
for (const name of Object.getOwnPropertyNames(window)) {
  if (name in globalThis || name === 'window' || name === 'document') continue;
  Object.defineProperty(globalThis, name, { configurable: true, get: () => (window as unknown as Record<string, unknown>)[name] });
}
Object.assign(globalThis, { window, document: window.document });
globalThis.fetch = () => Promise.reject(new TypeError('no network in this test'));

const { markupOf, pictureOf } = await import('./picture.ts');

/** A row in a thread, holding `inside` beside the words' box. */
function rowOf(words: string, inside = ''): HTMLElement {
  document.body.innerHTML = `<div class="kb-thread" data-kb-look="house"><div class="kb-act-grid" data-kb-post-row="" data-x="1"><div data-kb-words-box="">${words}</div>${inside}</div></div>`;
  return document.querySelector<HTMLElement>('[data-kb-post-row]')!;
}

/** The markup parsed as XML; a document that did not parse fails here. */
function parsed(markup: string): Document {
  const doc = new window.DOMParser().parseFromString(markup, 'image/svg+xml');
  assert.equal(doc.getElementsByTagName('parsererror').length, 0, `not well-formed XML: ${doc.documentElement.textContent}`);
  return doc;
}
const all = (doc: Document) => [doc.documentElement, ...doc.getElementsByTagName('*')];
const named = (doc: Document, name: string) => all(doc).filter((e) => e.localName === name);

describe('markupOf', () => {
  test('is an svg with one foreignObject, holding the words of the row', async () => {
    const doc = parsed(await markupOf(rowOf('<p>OK here is the <b>castle</b></p><p>and its moat</p>')));
    assert.equal(doc.documentElement.localName, 'svg');
    assert.equal(named(doc, 'foreignObject').length, 1);
    const text = named(doc, 'foreignObject')[0]!.textContent ?? '';
    for (const word of ['OK here is the', 'castle', 'and its moat']) assert.ok(text.includes(word), `no "${word}"`);
  });

  test('has no id, no cover, no cue slot and nothing they held', async () => {
    const markup = await markupOf(rowOf('<p id="words-1">Stays <span id="inner">too</span></p>', '<div class="kb-row-cover"><p>COVERWORDS</p></div><div data-kb-cue-slot=""><span>CUEWORDS</span></div>'));
    const doc = parsed(markup);
    assert.ok((doc.documentElement.textContent ?? '').includes('Stays'));
    assert.deepEqual(all(doc).filter((e) => e.hasAttribute('id')).map((e) => e.localName), []);
    assert.deepEqual(all(doc).filter((e) => e.classList?.contains('kb-row-cover') || /(^|\s)kb-row-cover(\s|$)/.test(e.getAttribute('class') ?? '')), []);
    assert.deepEqual(all(doc).filter((e) => e.hasAttribute('data-kb-cue-slot')), []);
    assert.ok(!markup.includes('COVERWORDS') && !markup.includes('CUEWORDS'));
  });

  test('has no script, frame, video, audio, object or embed', async () => {
    const doc = parsed(await markupOf(rowOf(
      '<p>Kept words</p>',
      '<script>var SCRIPTWORDS = 1;</script><iframe src="https://elsewhere.test/f"></iframe><video src="https://elsewhere.test/v.mp4"></video><audio src="https://elsewhere.test/a.mp3"></audio><object data="https://elsewhere.test/o"></object><embed src="https://elsewhere.test/e">',
    )));
    assert.ok((doc.documentElement.textContent ?? '').includes('Kept words'));
    for (const name of ['script', 'iframe', 'video', 'audio', 'object', 'embed']) assert.equal(named(doc, name).length, 0, name);
    assert.ok(!(doc.documentElement.textContent ?? '').includes('SCRIPTWORDS'));
  });

  test('leaves out what matches `leave`, and keeps it without', async () => {
    const row = rowOf('<p>Kept words <span class="spoiler" data-hide="">LEFTOUT</span></p>');
    assert.ok((await markupOf(row)).includes('LEFTOUT'));
    const markup = await markupOf(row, { leave: '[data-hide]' });
    const doc = parsed(markup);
    assert.ok((doc.documentElement.textContent ?? '').includes('Kept words'));
    assert.ok(!markup.includes('LEFTOUT'));
  });

  test('points at nothing outside itself: every src, image href and url() is a data: URL or a # reference', async () => {
    const markup = await markupOf(rowOf(
      '<p style="background-image: url(https://elsewhere.test/bg.png)">Kept words</p>',
      '<style>.deco { background: url("https://elsewhere.test/deco.png") } .other { mask-image: url(/img/mask.svg) }</style><div class="deco">deco</div>'
      + '<img src="https://elsewhere.test/pic.png" alt="a"><img src="/img/avatar.png" srcset="/img/avatar2.png 2x" alt="b">'
      + '<svg viewBox="0 0 10 10"><image href="https://elsewhere.test/i.png" width="5" height="5"></image></svg>',
    ));
    const doc = parsed(markup);
    assert.ok((doc.documentElement.textContent ?? '').includes('Kept words'));
    const inside = (url: string) => url.startsWith('data:') || url.startsWith('#');
    for (const e of all(doc)) {
      for (const a of [...e.attributes]) {
        const image = e.localName === 'img' || e.localName === 'image' || e.localName === 'feImage';
        if (a.localName === 'src' || (image && a.localName === 'href')) assert.ok(inside(a.value), `${e.localName} ${a.name}="${a.value}"`);
        if (a.localName === 'srcset') for (const part of a.value.split(/,\s+/)) assert.ok(inside(part.trim()), `${e.localName} srcset="${a.value}"`);
      }
    }
    const urls = [...all(doc).flatMap((e) => [...e.attributes].map((a) => a.value)), doc.documentElement.textContent ?? '']
      .flatMap((s) => [...s.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)].map((m) => m[2]!));
    for (const url of urls) assert.ok(inside(url), `url(${url})`);
  });

  test('stays well formed with &, <, quotes, an emoji and characters XML does not allow', async () => {
    const row = rowOf('<p></p><p></p>');
    const [a, b] = [...row.querySelectorAll('p')];
    a!.textContent = 'Before & <not a tag> "double" \'single\' \u{1F525} after';
    b!.textContent = 'low\u0000nul\u0001one\u000Btab\u001Fus\uFFFEx\uFFFFy\uD800lone closing';
    b!.setAttribute('title', 'in\u0001an\u000Battribute & "quoted" <here>');
    const text = parsed(await markupOf(row)).documentElement.textContent ?? '';
    for (const word of ['Before', 'after', 'closing', 'double', 'single']) assert.ok(text.includes(word), `no "${word}"`);
  });

  test('leaves the row, its children and its attributes what they were', async () => {
    const row = rowOf('<p id="p1" style="color: red">Words <img src="/img/a.png" alt="a"></p>', '<div class="kb-row-cover"><p>under</p></div><div data-kb-cue-slot=""></div><video src="/v.mp4"></video>');
    const parent = row.parentElement!;
    const before = parent.outerHTML;
    const nodes = [...row.querySelectorAll('*')];
    await markupOf(row, { leave: 'img' });
    assert.equal(parent.outerHTML, before);
    const after = [...row.querySelectorAll('*')];
    assert.equal(after.length, nodes.length);
    after.forEach((n, i) => assert.ok(n === nodes[i], `node ${i} was replaced`));
  });
});

describe('pictureOf', () => {
  test('gives null, and does not reject, in a page that cannot decode an image', async () => {
    assert.equal(await pictureOf(rowOf('<p>Words <img src="/img/a.png" alt="a"></p>')), null);
    assert.equal(await pictureOf(rowOf('<p>Words</p>'), { leave: 'p' }), null);
  });
});
