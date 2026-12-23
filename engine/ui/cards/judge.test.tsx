/**
 * The engine's judging of a post's words (judge.ts), in jsdom, which has no layout: `Range.prototype.getClientRects` is stubbed to give each word a box of its own (a hundred pixels wide, by its place in the text), and the cover is a stub
 * over x. Note for the plan: DOM tests are `.test.tsx` (vitest's jsdom project); the plan named `judge.test.ts`, which runs under node with no DOM.
 */
import { afterEach, describe, expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecretGlyph } from '../emoji/SecretEmoji.tsx';
import { heldStretch, judgeWords, keepHeld, reachable, reselect, selectionTouches, unitCovered, wordCovered } from './judge.ts';

const WIDTH = 100;
let restore: (() => void) | null = null;

/** Gives every word a 100px-wide box at `index * 100` (words are numbered over the whole root, in order), one line high. */
function measure(root: HTMLElement): void {
  const words = [...root.querySelectorAll('[data-kb-at]')].flatMap((el) => [...(el.textContent ?? '').matchAll(/\S+/g)].map((m) => m[0]));
  const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value(this: Range) {
      const at = words.indexOf(this.toString());
      const box = { left: at * WIDTH, right: (at + 1) * WIDTH, top: 0, bottom: 10, width: WIDTH, height: 10, x: at * WIDTH, y: 0 };
      return [box];
    },
  });
  restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
}
afterEach(() => { restore?.(); restore = null; document.body.innerHTML = ''; });

const mount = (html: string): HTMLElement => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

/** Covered where x is under `edge`. */
const under = (edge: number) => (x: number) => x < edge;

/** A secret emoji's picture as the engine draws it (SecretEmoji.tsx), its tip and all. */
const GLYPH = renderToStaticMarkup(<SecretGlyph codeword=":example:" entry={{ hash: 'h', name: 'a face', art: 'data:,' }} />);

/**
 * Boxes for a post holding a picture: a range over the picture's `img` is at x 100 to 200, a range whose text is the tip's codeword at 300 to 400, and "hi" or "there" at 0 or 200. So a judgment made by a range over the
 * picture's whole unit (which holds the tip's text and nothing else) finds the tip's box, and one made by the picture's own finds the picture's.
 */
function measureGlyph(): void {
  const PLACE: Record<string, number> = { hi: 0, before: 0, there: 2, after: 2, ':example:': 3 };
  const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value(this: Range) {
      const one = this.startContainer === this.endContainer && this.endOffset === this.startOffset + 1 ? this.startContainer.childNodes[this.startOffset] : undefined;
      const at = one instanceof HTMLImageElement ? 1 : PLACE[this.toString().trim()];
      return at === undefined ? [] : [{ left: at * WIDTH, right: (at + 1) * WIDTH, top: 0, bottom: 10, width: WIDTH, height: 10, x: at * WIDTH, y: 0 }];
    },
  });
  restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
}

/** Says each picture under `root` has (or has not) loaded: jsdom fetches no picture, so it reports one it has not fetched as incomplete. */
function loaded(root: Element, complete: boolean): void {
  for (const img of Array.from(root.querySelectorAll('img'))) Object.defineProperty(img, 'complete', { configurable: true, get: () => complete });
}

describe('judgeWords', () => {
  test('a word half covered is covered, one less than half is not, and one more than half is', () => {
    const root = mount('<span data-kb-at="0">one two three</span>');
    measure(root);
    // "two" lies from x=100 to 200: x < 140 covers 20 of 51 samples, x < 160 covers 31.
    expect(judgeWords(root, 'data-kb-at', under(140))).toEqual([[0, 3]]);
    expect(judgeWords(root, 'data-kb-at', under(160))).toEqual([[0, 7]]);
  });

  test('a quarter of a word covered leaves it open', () => {
    const root = mount('<span data-kb-at="0">one two three</span>');
    measure(root);
    expect(judgeWords(root, 'data-kb-at', under(125))).toEqual([[0, 3]]);
  });

  test('covered words that meet are one range; an open word between keeps them apart', () => {
    const root = mount('<span data-kb-at="0">one two three four</span>');
    measure(root);
    const covered = (x: number) => x < 200 || x >= 300;
    expect(judgeWords(root, 'data-kb-at', covered)).toEqual([[0, 7], [14, 18]]);
  });

  test('offsets follow each piece\'s own attribute, across pieces', () => {
    const root = mount('<span data-kb-at="0">one </span><b><span data-kb-at="4">two</span></b><span data-kb-at="7"> three</span>');
    measure(root);
    expect(judgeWords(root, 'data-kb-at', (x) => x >= 100 && x < 200)).toEqual([[4, 7]]);
  });

  test('a piece that says where it ends (a replace stretch) is one unit, from its start to that end', () => {
    const root = mount('<span data-kb-at="0">one </span><span data-kb-at="4" data-kb-at-end="12"><mark>X</mark></span>');
    measure(root);
    // "X" is the second word here, at x 100 to 200.
    expect(judgeWords(root, 'data-kb-at', (x) => x >= 100 && x < 200)).toEqual([[4, 12]]);
  });

  test('a secret emoji\'s picture (render.tsx: a piece of its own that says where its codeword ends) is one unit over the codeword\'s offsets, judged by the picture\'s box and never by its tip\'s', () => {
    const root = mount(`<span data-kb-at="0">hi </span><span data-kb-at="3" data-kb-at-end="12">${GLYPH}</span><span data-kb-at="12"> there</span>`);
    measureGlyph();
    loaded(root, true);
    // "hi" at x 0 to 100, the picture at 100 to 200, "there" at 200 to 300, and the tip's codeword apart from them all, at 300 to 400 (a Chromium range over the unit's contents holds the tip's boxes too).
    expect(judgeWords(root, 'data-kb-at', (x) => x >= 100 && x < 200)).toEqual([[3, 12]]);
    expect(judgeWords(root, 'data-kb-at', (x) => x < 200)).toEqual([[0, 12]]);
    expect(judgeWords(root, 'data-kb-at', (x) => x >= 200)).toEqual([[13, 18]]);
    // Only the tip under the cover: the picture is open.
    expect(judgeWords(root, 'data-kb-at', (x) => x >= 300)).toEqual([]);
  });

  test('a secret emoji\'s picture that has not loaded is covered while a cover is registered, wherever the cover is: its box is not yet the picture\'s', () => {
    const root = mount(`<span data-kb-at="0">hi </span><span data-kb-at="3" data-kb-at-end="12">${GLYPH}</span><span data-kb-at="12"> there</span>`);
    measureGlyph();
    const img = root.querySelector('img')!;
    loaded(root, false);
    // The cover over the tip alone, or over nothing near the picture: the unit is covered all the same, failing closed as a browser that cannot measure does.
    expect(judgeWords(root, 'data-kb-at', (x) => x >= 300)).toEqual([[3, 12]]);
    expect(judgeWords(root, 'data-kb-at', () => false)).toEqual([[3, 12]]);
    expect(unitCovered(img.closest('[data-kb-at-end]')!, () => false)).toBe(true);
    // Loaded, it is judged by its box again.
    loaded(root, true);
    expect(judgeWords(root, 'data-kb-at', () => false)).toEqual([]);
  });

  test('a secret emoji\'s picture with no box of its own (loaded, but drawn zero wide) is covered while a cover is registered', () => {
    const root = mount(`<span data-kb-at="0">hi </span><span data-kb-at="3" data-kb-at-end="12">${GLYPH}</span><span data-kb-at="12"> there</span>`);
    loaded(root, true);
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) {
        const one = this.startContainer === this.endContainer && this.endOffset === this.startOffset + 1 ? this.startContainer.childNodes[this.startOffset] : undefined;
        const width = one instanceof HTMLImageElement ? 0 : WIDTH;
        return [{ left: 0, right: width, top: 0, bottom: 10, width, height: 10, x: 0, y: 0 }];
      },
    });
    restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
    expect(judgeWords(root, 'data-kb-at', () => false)).toEqual([[3, 12]]);
  });

  test('a browser that cannot measure a range finds every piece covered', () => {
    const root = mount('<span data-kb-at="0">one two</span><span data-kb-at="8">three</span>');
    expect(typeof Range.prototype.getClientRects).not.toBe('function');
    expect(judgeWords(root, 'data-kb-at', () => false)).toEqual([[0, 13]]);
  });

  test('a word with no box (hidden in a closed fold) is open', () => {
    const root = mount('<span data-kb-at="0">one two</span>');
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
    restore = () => { delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
    expect(judgeWords(root, 'data-kb-at', () => true)).toEqual([]);
  });

  test('a word with no box between two covered words is open: it keeps them apart', () => {
    const root = mount('<span data-kb-at="0">one two three</span>');
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) { return this.toString() === 'two' ? [] : [{ left: 0, right: 100, top: 0, bottom: 10, width: 100, height: 10 }]; },
    });
    restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
    expect(judgeWords(root, 'data-kb-at', () => true)).toEqual([[0, 3], [8, 13]]);
  });

  test('no pieces, no ranges', () => {
    expect(judgeWords(mount('<p>none</p>'), 'data-kb-at', () => true)).toEqual([]);
  });
});

describe('reachable', () => {
  const covered = '<span data-kb-at="0" data-kb-unread="" aria-hidden="true">covered words</span>';
  const open = '<span data-kb-at="20">open words</span>';

  test('a link whose words are all covered gets tabindex -1, and its own back once it is open', () => {
    const root = mount(`<a href="/x" id="l">${covered}</a>`);
    const link = root.querySelector('a')!;
    expect(reachable(root, () => false)).toEqual([link]);
    expect(link.getAttribute('tabindex')).toBe('-1');
    link.querySelector('[data-kb-unread]')!.removeAttribute('data-kb-unread');
    reachable(root, () => false);
    expect(link.hasAttribute('tabindex')).toBe(false);
  });

  test('Tab follows `reading`: a link whose words are covered only for a selection (data-kb-covered, not data-kb-unread) stays in the Tab order', () => {
    const root = mount('<a href="/x"><span data-kb-at="0" data-kb-covered="" data-kb-quotable="hidden">selection-covered words</span></a>');
    expect(reachable(root, () => false)).toEqual([]);
    expect(root.querySelector('a')!.hasAttribute('tabindex')).toBe(false);
  });

  test('a link with one open word keeps its tabindex', () => {
    const root = mount(`<a href="/x" tabindex="0">${covered}${open}</a>`);
    expect(reachable(root, () => false)).toEqual([]);
    expect(root.querySelector('a')!.getAttribute('tabindex')).toBe('0');
  });

  test('a link restores the tabindex it had, not only none', () => {
    const root = mount(`<a href="/x" tabindex="0">${covered}</a>`);
    const link = root.querySelector('a')!;
    reachable(root, () => false);
    expect(link.getAttribute('tabindex')).toBe('-1');
    link.querySelector('[data-kb-unread]')!.removeAttribute('data-kb-unread');
    reachable(root, () => false);
    expect(link.getAttribute('tabindex')).toBe('0');
  });

  test('a tabindex the page drew since is never clobbered on restore', () => {
    const root = mount(`<a href="/x" tabindex="0">${covered}</a>`);
    const link = root.querySelector('a')!;
    reachable(root, () => false);
    link.setAttribute('tabindex', '3');
    link.querySelector('[data-kb-unread]')!.removeAttribute('data-kb-unread');
    reachable(root, () => false);
    expect(link.getAttribute('tabindex')).toBe('3');
  });

  test('a mention\'s link, as the renderer draws it, is taken out of the Tab order when its name is covered and kept when clear of the cover', () => {
    const link = (id: string, at: number, covers: boolean) => `<strong class="kb-mention"><span class="kb-who"><a href="/c/${id}" class="kb-who-link"><span class="kb-mini" aria-hidden="true"></span><span class="kb-who-name"><span data-kb-at="${at}"${covers ? ' data-kb-unread="" aria-hidden="true"' : ''}>@Name</span></span></a></span></strong>`;
    const root = mount(`${link('a', 0, true)} ${link('b', 20, false)}`);
    const [a, b] = [...root.querySelectorAll('a')];
    expect(reachable(root, () => false)).toEqual([a]);
    expect(a!.getAttribute('tabindex')).toBe('-1');
    expect(b!.hasAttribute('tabindex')).toBe(false);
  });

  test('a button with no text is judged at the center of its box', () => {
    const root = mount('<button type="button">  </button>');
    const button = root.querySelector('button')!;
    button.getBoundingClientRect = () => ({ left: 10, top: 10, width: 20, height: 20, right: 30, bottom: 30, x: 10, y: 10, toJSON: () => ({}) });
    const seen: [number, number][] = [];
    expect(reachable(root, (x, y) => { seen.push([x, y]); return true; })).toEqual([button]);
    expect(seen).toEqual([[20, 20]]);
    expect(button.getAttribute('tabindex')).toBe('-1');
    reachable(root, () => false);
    expect(button.hasAttribute('tabindex')).toBe(false);
  });

  test('a focusable inside what a card lifted over its cover is never touched', () => {
    const root = mount(`<span data-kb-over-ink=""><a href="/x">${covered}</a><button type="button"></button></span>`);
    for (const b of root.querySelectorAll('button')) b.getBoundingClientRect = () => ({ left: 0, top: 0, width: 10, height: 10, right: 10, bottom: 10, x: 0, y: 0, toJSON: () => ({}) });
    expect(reachable(root, () => true)).toEqual([]);
    expect(root.querySelector('[tabindex]')).toBeNull();
  });

  test('a link that was already out of the tab order is left as it is, covered or not', () => {
    const root = mount(`<a href="/x" tabindex="-1">${covered}</a>`);
    const link = root.querySelector('a')!;
    expect(reachable(root, () => false)).toEqual([]);
    link.querySelector('[data-kb-unread]')!.removeAttribute('data-kb-unread');
    reachable(root, () => false);
    expect(link.getAttribute('tabindex')).toBe('-1');
  });
});

describe('reachable, words the renderer did not tag (a [url]\'s)', () => {
  /** Every word has the same box, so the cover stub decides alone. */
  const boxes = (except?: string) => {
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) { return this.toString() === except ? [] : [{ left: 0, right: 100, top: 0, bottom: 10, width: 100, height: 10 }]; },
    });
    restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
  };

  test('a link whose own words are covered is hidden from a screen reader and a quote too, and restored exactly when open', () => {
    boxes();
    const root = mount('<a href="/x" tabindex="0" aria-hidden="false">link words</a>');
    const link = root.querySelector('a')!;
    reachable(root, () => true);
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(link.getAttribute('aria-hidden')).toBe('true');
    expect(link.hasAttribute('data-kb-covered')).toBe(true);
    expect(link.getAttribute('data-kb-quotable')).toBe('hidden');
    reachable(root, () => false);
    expect(link.getAttribute('tabindex')).toBe('0');
    expect(link.getAttribute('aria-hidden')).toBe('false');
    expect(link.hasAttribute('data-kb-covered')).toBe(false);
    expect(link.hasAttribute('data-kb-quotable')).toBe(false);
  });

  test('an aria-hidden the page drew while the link was hidden is never clobbered on restore', () => {
    boxes();
    const root = mount('<a href="/x">link words</a>');
    const link = root.querySelector('a')!;
    reachable(root, () => true);
    link.setAttribute('aria-hidden', 'false');
    reachable(root, () => false);
    expect(link.getAttribute('aria-hidden')).toBe('false');
    expect(link.hasAttribute('data-kb-covered')).toBe(false);
  });

  test('a link the page took out of the Tab order still has its covered words hidden, and keeps its own tabindex', () => {
    boxes();
    const root = mount('<a href="/x" tabindex="-1">link words</a>');
    const link = root.querySelector('a')!;
    expect(reachable(root, () => true)).toEqual([]);
    expect(link.getAttribute('aria-hidden')).toBe('true');
    reachable(root, () => false);
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(link.hasAttribute('aria-hidden')).toBe(false);
  });

  test('a link with one open untagged word is left alone, and one the cover marked is not held shut by its own mark', () => {
    boxes();
    const root = mount('<a href="/x">one <span data-kb-at="0">two</span></a>');
    const link = root.querySelector('a')!;
    reachable(root, (x) => x < 0);
    expect(link.hasAttribute('aria-hidden')).toBe(false);
    expect(link.hasAttribute('data-kb-covered')).toBe(false);
  });

  test('a link with an untagged word that has no box is open (a word with no box is never covered)', () => {
    boxes('two');
    const root = mount('<a href="/x">one two three</a>');
    expect(reachable(root, () => true)).toEqual([]);
    expect(root.querySelector('a')!.hasAttribute('aria-hidden')).toBe(false);
  });

  test('what a card lifted over its cover is never marked', () => {
    boxes();
    const root = mount('<span data-kb-over-ink=""><a href="/x">link words</a></span>');
    reachable(root, () => true);
    expect(root.querySelector('a')!.hasAttribute('aria-hidden')).toBe(false);
  });
});

describe('reachable, a link by two judgments (Tab and a screen reader by `isCovered`, a selection by `selecting`)', () => {
  const boxes = () => {
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value() { return [{ left: 0, right: 100, top: 0, bottom: 10, width: 100, height: 10 }]; } });
    restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
  };
  const yes = () => true;
  const no = () => false;

  test('a link wholly unread but open by `at` is out of Tab and aria-hidden, yet selectable and quotable', () => {
    boxes();
    const root = mount('<a href="/x">link words</a>');
    const link = root.querySelector('a')!;
    expect(reachable(root, yes, no)).toEqual([link]);
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(link.getAttribute('aria-hidden')).toBe('true');
    expect(link.hasAttribute('data-kb-unread')).toBe(true);
    expect(link.hasAttribute('data-kb-covered')).toBe(false);
    expect(link.getAttribute('data-kb-quotable')).toBe('shown');
  });

  test('a link wholly covered by both is hidden in every way', () => {
    boxes();
    const root = mount('<a href="/x">link words</a>');
    const link = root.querySelector('a')!;
    reachable(root, yes, yes);
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(link.getAttribute('aria-hidden')).toBe('true');
    expect(link.hasAttribute('data-kb-unread')).toBe(true);
    expect(link.hasAttribute('data-kb-covered')).toBe(true);
    expect(link.getAttribute('data-kb-quotable')).toBe('hidden');
  });

  test('with no second judge the two are one, as before', () => {
    boxes();
    const root = mount('<a href="/x">link words</a>');
    reachable(root, yes);
    expect(root.querySelector('a')!.hasAttribute('data-kb-covered')).toBe(true);
  });

  test('everything written is restored when the link opens, and an attribute the page drew since is left', () => {
    boxes();
    const root = mount('<a href="/x" data-kb-quotable="gap">link words</a>');
    const link = root.querySelector('a')!;
    reachable(root, yes, no);
    reachable(root, no, no);
    expect(link.hasAttribute('tabindex')).toBe(false);
    for (const a of ['aria-hidden', 'data-kb-unread', 'data-kb-covered']) expect(link.hasAttribute(a), a).toBe(false);
    expect(link.getAttribute('data-kb-quotable')).toBe('gap');
    reachable(root, yes, no);
    link.setAttribute('data-kb-quotable', 'hidden');
    reachable(root, no, no);
    expect(link.getAttribute('data-kb-quotable')).toBe('hidden');
  });

  test('the selection side moves with the second judge while the link stays unread', () => {
    boxes();
    const root = mount('<a href="/x">link words</a>');
    const link = root.querySelector('a')!;
    reachable(root, yes, no);
    reachable(root, yes, yes);
    expect(link.hasAttribute('data-kb-covered')).toBe(true);
    expect(link.getAttribute('data-kb-quotable')).toBe('hidden');
    reachable(root, yes, no);
    expect(link.hasAttribute('data-kb-covered')).toBe(false);
    expect(link.getAttribute('data-kb-quotable')).toBe('shown');
    expect(link.getAttribute('aria-hidden')).toBe('true');
  });

  test('the selection side is held only for the links `holdSelection` names; the rest are written, and Tab is written for all', () => {
    boxes();
    const root = mount('<a href="/x">link words</a><a href="/y">other</a>');
    const [a, b] = [...root.querySelectorAll('a')];
    reachable(root, yes, no);
    reachable(root, yes, yes, (el) => el === a);
    expect(a!.hasAttribute('data-kb-covered')).toBe(false);
    expect(a!.getAttribute('data-kb-quotable')).toBe('shown');
    expect(b!.hasAttribute('data-kb-covered')).toBe(true);
    expect(a!.getAttribute('tabindex')).toBe('-1');
    reachable(root, yes, yes, () => false);
    expect(a!.hasAttribute('data-kb-covered')).toBe(true);
  });

  test('`reselect` leaves the links `holdSelection` names as they are', () => {
    boxes();
    const root = mount('<a href="/x">link words</a><a href="/y">other</a>');
    const [a, b] = [...root.querySelectorAll('a')];
    reachable(root, yes, no);
    reselect(root, yes, (el) => el === a);
    expect(a!.hasAttribute('data-kb-covered')).toBe(false);
    expect(b!.hasAttribute('data-kb-covered')).toBe(true);
  });

  test('`reselect` leaves alone a link that is open, a control hidden with no words of its own to hide, and one the page has since put over the ink', () => {
    boxes();
    const root = mount('<a href="/x">link words</a><button type="button" aria-label="Look"><img alt=""></button><span><a href="/y">other</a></span>');
    const [hidden, over] = [...root.querySelectorAll('a')];
    const button = root.querySelector('button')!;
    button.getBoundingClientRect = () => new DOMRect(0, 0, 20, 20);
    reachable(root, yes, no);
    expect(button.getAttribute('tabindex')).toBe('-1');
    over!.parentElement!.setAttribute('data-kb-over-ink', '');
    root.insertAdjacentHTML('beforeend', '<a href="/z">open words</a>');
    const open = root.lastElementChild!;
    const before = [button, over!, open].map((el) => el.outerHTML);
    reselect(root, yes);
    expect(hidden!.hasAttribute('data-kb-covered')).toBe(true);
    expect([button, over!, open].map((el) => el.outerHTML)).toEqual(before);
  });

  test('`reselect` judges only the selection side again, on links already hidden', () => {
    boxes();
    const root = mount('<a href="/x">link words</a><a href="/y">other</a>');
    const [a, b] = [...root.querySelectorAll('a')];
    reachable(root, yes, no);
    reselect(root, yes);
    expect(a!.hasAttribute('data-kb-covered')).toBe(true);
    expect(b!.hasAttribute('data-kb-covered')).toBe(true);
    reselect(root, no);
    expect(a!.hasAttribute('data-kb-covered')).toBe(false);
    expect(a!.getAttribute('data-kb-quotable')).toBe('shown');
  });
});

describe('wordCovered', () => {
  const range = (root: HTMLElement): Range => { const r = document.createRange(); r.selectNodeContents(root); return r; };

  test('a browser that cannot measure a range finds it covered, as judgeWords does', () => {
    const root = mount('<span>one</span>');
    expect(typeof Range.prototype.getClientRects).not.toBe('function');
    expect(wordCovered(range(root), () => false)).toBe(true);
  });

  test('a range with no box is open, and a measured one is covered at half or more', () => {
    const root = mount('<span data-kb-at="0">one</span>');
    measure(root);
    expect(wordCovered(range(root), under(40))).toBe(false);
    expect(wordCovered(range(root), under(60))).toBe(true);
  });
});

/* The partial hold (Effects.tsx, issue #1949): which stretch of the words a selection lies on, and the ranges drawn with that stretch kept as it was. */
describe('holding only what a selection lies on', () => {
  const ranges = (...r: [number, number][]) => r;

  test('the drawn ranges are kept inside the held stretch and the latest are used outside it', () => {
    expect(keepHeld(ranges([6, 10]), ranges([0, 5], [17, 22]), [0, 6])).toEqual([[17, 22]]);
    expect(keepHeld(ranges([6, 10]), ranges([0, 5], [17, 22]), [6, 10])).toEqual([[0, 5], [6, 10], [17, 22]]);
  });

  test('a latest range across the held stretch is split at both of its edges, so both cuts exist', () => {
    expect(keepHeld([], ranges([0, 30]), [10, 20])).toEqual([[0, 10], [20, 30]]);
    expect(keepHeld(ranges([0, 30]), [], [10, 20])).toEqual([[10, 20]]);
    expect(keepHeld(ranges([5, 15]), ranges([12, 25]), [10, 20])).toEqual([[10, 15], [20, 25]]);
  });

  test('ranges that meet at an edge stay in order and do not overlap', () => {
    expect(keepHeld(ranges([10, 15]), ranges([0, 10]), [10, 20])).toEqual([[0, 10], [10, 15]]);
    expect(keepHeld(ranges([15, 20]), ranges([20, 30]), [10, 20])).toEqual([[15, 20], [20, 30]]);
  });

  test('a stretch held to the end keeps everything drawn from its start', () => {
    expect(keepHeld(ranges([0, 5], [12, 14]), ranges([3, 8], [20, 22]), [10, Infinity])).toEqual([[3, 8], [12, 14]]);
    expect(keepHeld(ranges([0, 5]), ranges([3, 8]), [0, Infinity])).toEqual([[0, 5]]);
  });

  /* "alpha " at 0, "beta" at 6, " gamma" at 10 to 16, and a picture standing for a codeword from 16 to 30. */
  const pieces = () => {
    const before = document.createElement('p');
    before.textContent = 'before';
    document.body.append(before);
    const root = mount('<span data-kb-at="0">alpha </span><span data-kb-at="6">beta</span><span data-kb-at="10"> gamma</span><span data-kb-at="16" data-kb-at-end="30"><img alt=""></span>');
    const after = document.createElement('p');
    after.textContent = 'after';
    document.body.append(after);
    const text = (at: number) => root.querySelector(`[data-kb-at="${at}"]`)!.firstChild!;
    return { root, before: before.firstChild!, after: after.firstChild!, text };
  };
  const select = (a: Node, ao: number, b: Node, bo: number): Selection => { const s = window.getSelection()!; s.setBaseAndExtent(a, ao, b, bo); return s; };
  afterEach(() => { window.getSelection()?.removeAllRanges(); });

  test('no selection, or one outside the words, holds nothing', () => {
    const { root, before } = pieces();
    window.getSelection()!.removeAllRanges();
    expect(heldStretch(root, window.getSelection(), true)).toBeNull();
    expect(heldStretch(root, null, true)).toBeNull();
    expect(heldStretch(root, select(before, 0, before, 3), true)).toBeNull();
  });

  test('a selection holds the pieces it lies on, from the first one\'s start to the last one\'s end', () => {
    const { root, text } = pieces();
    expect(heldStretch(root, select(text(0), 1, text(0), 3), false)).toEqual([0, 6]);
    expect(heldStretch(root, select(text(6), 1, text(10), 2), false)).toEqual([6, 16]);
    expect(heldStretch(root, select(text(10), 1, root, 4), false)).toEqual([10, 30]);
  });

  test('one that starts before the words holds from 0, and one that ends after them holds to the end', () => {
    const { root, text, before, after } = pieces();
    expect(heldStretch(root, select(before, 1, text(6), 2), false)).toEqual([0, 10]);
    expect(heldStretch(root, select(text(6), 2, after, 1), false)).toEqual([6, Infinity]);
    expect(heldStretch(root, select(before, 1, after, 1), false)).toEqual([0, Infinity]);
  });

  test('a caret holds its piece only when asked to (a press is down)', () => {
    const { root, text } = pieces();
    expect(heldStretch(root, select(text(6), 2, text(6), 2), false)).toBeNull();
    expect(heldStretch(root, select(text(6), 2, text(6), 2), true)).toEqual([6, 10]);
  });

  test('whether a selection lies on an element: a caret counts only when asked to', () => {
    const { root, text } = pieces();
    const piece = root.querySelector('[data-kb-at="6"]')!;
    expect(selectionTouches(piece, select(text(0), 1, text(6), 1), false)).toBe(true);
    expect(selectionTouches(piece, select(text(0), 1, text(0), 3), false)).toBe(false);
    expect(selectionTouches(piece, select(text(6), 1, text(6), 1), false)).toBe(false);
    expect(selectionTouches(piece, select(text(6), 1, text(6), 1), true)).toBe(true);
    window.getSelection()!.removeAllRanges();
    expect(selectionTouches(piece, window.getSelection(), true)).toBe(false);
    expect(selectionTouches(piece, null, true)).toBe(false);
  });
});

/*
 * A fold turns a post's row as it swings open (thread/fold.tsx), and that is when the post first has a size, so it is judged then and not again at the swing's end (#2437). Here a word's box is where the row's turn puts it: at its
 * place with the row laid flat, and all of them at x 0 while it is turned. The cover reads its own place the same way, as a card's does.
 */
describe('a row a fold is turning', () => {
  const TURN = 'rotateX(-86deg)';
  const inRow = (html: string) => {
    const row = mount(`<div data-kb-post-row style="transform: ${TURN}"><div id="words">${html}</div></div>`).querySelector<HTMLElement>('[data-kb-post-row]')!;
    const root = row.querySelector<HTMLElement>('#words')!;
    const words = (root.textContent ?? '').trim().split(/\s+/);
    const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    const flat = () => row.style.transform === 'none';
    const box = (at: number) => { const left = flat() ? at * WIDTH : 0; return { left, right: left + WIDTH, top: 0, bottom: 10, width: WIDTH, height: 10, x: left, y: 0, toJSON: () => ({}) }; };
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value(this: Range) { return [box(words.indexOf(this.toString()))]; } });
    restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
    /* Over the second word: x 100 to 200 with the row flat, and somewhere else while it is turned. */
    const second = (x: number) => { const from = flat() ? WIDTH : -WIDTH; return x >= from && x < from + WIDTH; };
    return { row, root, box, second };
  };

  test('the words are judged where they lie with the row flat, by the cover as it lies then, and the row keeps its turn', () => {
    const { row, root, second } = inRow('<span data-kb-at="0">one two three</span>');
    expect(judgeWords(root, 'data-kb-at', second)).toEqual([[4, 7]]);
    expect(row.style.transform).toBe(TURN);
  });

  test('a link and a button are in or out of the Tab order as they lie with the row flat', () => {
    const { row, root, box, second } = inRow('<a href="#a">one</a> <a href="#b">two</a> <button></button>');
    const [open, shut] = [...root.querySelectorAll('a')];
    root.querySelector('button')!.getBoundingClientRect = () => box(1) as DOMRect;
    expect(reachable(root, second)).toEqual([shut, root.querySelector('button')]);
    expect(open!.hasAttribute('tabindex')).toBe(false);
    expect(row.style.transform).toBe(TURN);
  });

  test('a hidden link\'s side of a selection is judged again as it lies with the row flat', () => {
    const { row, root, second } = inRow('<a href="#a">one</a> <a href="#b">two</a>');
    reachable(root, () => true, () => false);
    reselect(root, second);
    expect([...root.querySelectorAll('a')].map((a) => a.hasAttribute('data-kb-covered'))).toEqual([false, true]);
    expect(row.style.transform).toBe(TURN);
  });
});
