/** The `skipped` flag of `shownWords` (shown.ts): the spaces on both sides of a skipped element are one gap, and a line break next to it stays. */
import { afterEach, describe, expect, test } from 'vitest';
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
  /* Each word's box by its text: "before" at x 0 to 100, the codeword (a secret emoji's tip, the only text in its picture's unit) at 100 to 200, "after" at 200 to 300. */
  const PLACE: Record<string, number> = { before: 0, ':example:': 1, after: 2 };
  const stub = () => {
    had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(this: Range) { const at = PLACE[this.toString().trim()] ?? 9; return [{ left: at * 100, right: at * 100 + 100, top: 0, bottom: 10, width: 100, height: 10 }]; },
    });
  };
  const GLYPH = '<span data-kb-at="0">before </span><span data-kb-at="7" data-kb-at-end="16"><span class="kb-secret-emoji" tabindex="-1"><img alt="a face, :example:"><span class="kb-secret-tip" aria-hidden="true" data-kb-quotable="shown">:example:</span></span></span><span data-kb-at="16"> after</span>';
  const judged = (html: string, covered: (x: number) => boolean): string => {
    document.body.innerHTML = `<div class="kb-bb">${html}</div>`;
    const body = document.querySelector<HTMLElement>('.kb-bb')!;
    const r = document.createRange();
    r.setStart(body, 0);
    r.setEnd(body, body.childNodes.length);
    return shownWords(body, r, (x) => covered(x));
  };

  test('a secret emoji\'s picture (a unit that says where it ends) is judged whole, by its own box: covered, it is left out with one gap; open, its codeword is read once', () => {
    stub();
    expect(judged(GLYPH, (x) => x >= 100 && x < 200)).toBe('before after');
    expect(judged(GLYPH, (x) => x >= 200)).toBe('before :example:');
    expect(judged(GLYPH, () => false)).toBe('before :example: after');
  });
});
