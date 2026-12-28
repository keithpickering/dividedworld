/** The `skipped` flag of `shownWords` (shown.ts): the spaces on both sides of a skipped element are one gap, and a line break next to it stays. */
import { afterEach, describe, expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecretGlyph } from '../emoji/SecretEmoji.tsx';
import { shownWords } from './shown.ts';

afterEach(() => { document.body.innerHTML = ''; });

function wholeOf(html: string): string {
  document.body.innerHTML = `<div class="kb-bb">${html}</div>`;
  const body = document.querySelector<HTMLElement>('.kb-bb')!;
  const r = document.createRange();
  r.setStart(body, 0);
  r.setEnd(body, body.childNodes.length);
  return shownWords(body, r);
}

describe('shownWords and what it skips', () => {
  test('a covered aria-hidden span between two spaces leaves one space', () => {
    expect(wholeOf('before <span aria-hidden="true">gone</span> after')).toBe('before after');
  });

  test('a <br> next to a skipped span keeps its line break', () => {
    /* The space typed before the skipped span stays as typed; the break after it is kept. */
    expect(wholeOf('before <span aria-hidden="true">gone</span><br>after')).toBe('before \nafter');
    expect(wholeOf('before<br><span aria-hidden="true">gone</span> after')).toBe('before\n after');
  });
});

describe('shownWords judged against a cover', () => {
  let had: PropertyDescriptor | undefined;
  afterEach(() => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; });
  /*
   * Each word's box by its text: "before" at x 0 to 100, the picture's `img` (a range over it alone) at 100 to 200, "after" at 200 to 300, and the codeword (a secret emoji's tip, the only text in its picture's unit) apart
   * from them all at 300 to 400, as a Chromium range over the unit's contents finds it. A replace stretch's two words, "ab" and "cd", are at 0 to 100 and 100 to 200, and the two together are both boxes.
   */
  const PLACE: Record<string, number> = { before: 0, after: 2, ':example:': 3, ab: 0, cd: 1 };
  const stub = () => {
    had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) {
        const one = this.startContainer === this.endContainer && this.endOffset === this.startOffset + 1 ? this.startContainer.childNodes[this.startOffset] : undefined;
        const box = (at: number) => ({ left: at * 100, right: at * 100 + 100, top: 0, bottom: 10, width: 100, height: 10 });
        const text = this.toString().trim();
        if (text === 'ab cd') return [box(0), box(1)];
        const at = one instanceof HTMLImageElement ? 1 : PLACE[text];
        return at === undefined ? [] : [box(at)];
      },
    });
  };
  const PICTURE = renderToStaticMarkup(<SecretGlyph codeword=":example:" entry={{ hash: 'h', name: 'a face', art: 'data:,' }} />);
  const GLYPH = `<span data-kb-at="0">before </span><span data-kb-at="7" data-kb-at-end="16">${PICTURE}</span><span data-kb-at="16"> after</span>`;
  const judged = (html: string, covered: (x: number) => boolean, pending = false): string => {
    document.body.innerHTML = `<div class="kb-bb">${html}</div>`;
    const body = document.querySelector<HTMLElement>('.kb-bb')!;
    /* Jsdom fetches no picture, so it reports each as incomplete; a picture is loaded here unless `pending`. */
    for (const img of Array.from(body.querySelectorAll('img'))) Object.defineProperty(img, 'complete', { configurable: true, get: () => !pending });
    const r = document.createRange();
    r.setStart(body, 0);
    r.setEnd(body, body.childNodes.length);
    return shownWords(body, r, (x) => covered(x));
  };

  test('a secret emoji\'s picture (a unit that says where it ends) is judged whole, by the picture\'s own box and never its tip\'s: covered, it is left out with one gap; open, its codeword is read once', () => {
    stub();
    expect(judged(GLYPH, (x) => x >= 100 && x < 200)).toBe('before after');
    expect(judged(GLYPH, (x) => x >= 200 && x < 300)).toBe('before :example:');
    expect(judged(GLYPH, () => false)).toBe('before :example: after');
    // Only the tip's box under the cover: the picture is open, so its codeword is read.
    expect(judged(GLYPH, (x) => x >= 300)).toBe('before :example: after');
  });

  test('a secret emoji\'s picture that has not loaded is left out of a quote and a copy while a cover is registered, wherever the cover is, as judgeWords holds it covered', () => {
    stub();
    expect(judged(GLYPH, (x) => x >= 300, true)).toBe('before after');
    expect(judged(GLYPH, () => false, true)).toBe('before after');
    expect(judged(GLYPH, () => false)).toBe('before :example: after');
  });

  test('a replace stretch (a unit that says where it ends) is judged whole, by its words\' boxes together: just over half of it covered leaves all of it out, the open word too', () => {
    stub();
    const STRETCH = '<span data-kb-at="0" data-kb-at-end="12"><mark>ab cd</mark></span>';
    expect(judged(STRETCH, (x) => x < 110)).toBe('');
    expect(judged(STRETCH, (x) => x < 90)).toBe('ab cd');
  });
});

/* A copy made while a fold is swinging the post open is of the words clear of the cover with the row laid flat, as the words are judged (judge.ts, #2437). */
test('a copy from a row a fold is turning is judged with the row laid flat', () => {
  document.body.innerHTML = '<div data-kb-post-row style="transform: rotateX(-86deg)"><div class="kb-bb">open shut</div></div>';
  const row = document.querySelector<HTMLElement>('[data-kb-post-row]')!, body = document.querySelector<HTMLElement>('.kb-bb')!;
  const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value(this: Range) { const left = row.style.transform === 'none' && this.toString() === 'shut' ? 100 : 0; return [{ left, right: left + 100, top: 0, bottom: 10, width: 100, height: 10 }]; } });
  try {
    const range = document.createRange();
    range.selectNodeContents(body);
    expect(shownWords(body, range, (x) => x >= 100, 'copy')).toBe('open');
    expect(row.style.transform).toBe('rotateX(-86deg)');
  } finally { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; }
});
