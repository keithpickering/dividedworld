/** What the Draw tile's rule reads from the page (lines.ts; the rule itself is tile.test.ts's). jsdom has no layout, so each element's box is given. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { partsOf, readBody } from './lines.ts';
import type { Edges } from './tile.ts';

const rect = (top: number, bottom: number, left = 0, right = 300) => ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON() {} }) as DOMRect;
const edges = (r: Edges): Edges => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
const e = (top: number, bottom: number, left = 0, right = 300): Edges => ({ left, top, right, bottom });

beforeEach(() => {
  /* An element's box is its `data-at` ("top bottom left right"), and a text's lines are its parent's `data-lines`. */
  const read = (v: string | null | undefined) => { const [t = 0, b = 0, l, r] = (v ?? '').split(' ').filter(Boolean).map(Number); return rect(t, b, l, r); };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return read(this.getAttribute('data-at')); });
  Range.prototype.getClientRects = function (this: Range) { return [read(this.startContainer.parentElement?.getAttribute('data-lines'))] as unknown as DOMRectList; };
});
afterEach(() => { vi.restoreAllMocks(); delete (Range.prototype as { getClientRects?: unknown }).getClientRects; document.body.innerHTML = ''; });

/** A body 0 to 200 with 10px of padding: words, a "Last edited" line with a 5px margin, a row, a signature and an effect's layer. `line` is the height of the tile's own line, which the words' box ends with. */
function body(o: { line?: number; edited?: number; row?: string; under?: string } = {}) {
  const line = o.line ?? 0, edited = o.edited ?? 100;
  document.body.innerHTML = `<div id="cell" style="padding-bottom:10px">
    <div data-at="10 90"><p data-lines="10 90">words</p><div id="foot" data-at="${90 - line} 90"></div></div>
    <p data-at="${edited} ${edited + 20}" data-lines="${edited} ${edited + 20} 0 80" style="margin-bottom:5px">Last edited<span class="kb-visually-hidden" data-lines="0 200">hidden</span></p>
    ${o.row ?? '<div class="kb-reactions" data-at="150 180"><ul><li data-at="150 180 0 40">1</li></ul><button data-at="150 180 50 90">+ React</button><span class="kb-visually-hidden" data-at="0 200">said</span></div>'}
    ${o.under ?? ''}
    <div data-kb-band="surface" data-at="0 200">layer</div></div>`;
  const cell = document.getElementById('cell')!;
  return { cell, read: () => { const b = readBody(cell, e(0, 200), document.getElementById('foot')!); return { area: edges(b.area), row: b.row.map(edges), rest: b.rest.map(edges) }; } };
}

describe('partsOf', () => {
  test("is the area's own row and flow, never an effect's layer or a row deeper in", () => {
    const { cell } = body({ under: '<div class="kb-signature"><div class="kb-reactions"></div></div>' });
    const { row, over, under } = partsOf(cell);
    expect(row?.parentElement).toBe(cell);
    expect([over.map((el) => el.tagName), under.map((el) => el.className)]).toEqual([['DIV', 'P'], ['kb-signature']]);
    row!.remove();
    expect(partsOf(cell)).toMatchObject({ row: null, over: { length: 3 }, under: [] });
  });
});

describe('readBody', () => {
  test('sees through an effect whose element has no box of its own, however deep, to the words in it', () => {
    const b = body();
    const plain = b.read();
    const words = b.cell.firstElementChild!;
    for (let i = 0; i < 2; i++) { const wrap = document.createElement('div'); wrap.style.display = 'contents'; words.replaceWith(wrap); wrap.append(words); }
    expect(b.read()).toEqual(plain);
  });

  test('with no line of the tile\'s: the words whole, the lines beside them, and the row\'s own tiles, with what only a screen reader is told left out', () => {
    expect(body().read()).toEqual({ area: e(0, 200), row: [e(150, 180, 0, 40), e(150, 180, 50, 90)], rest: [e(10, 90), e(100, 120, 0, 80)] });
  });

  test('what is lifted over the ink is one box, and a picture or a control is a box of its own', () => {
    const { rest } = body({ under: '<div data-kb-over-ink="" data-at="182 190 0 200"><button data-at="183 189">x</button></div><div data-at="190 198"><img data-at="191 197 0 60"></div>' }).read();
    expect(rest.slice(2)).toEqual([e(182, 190, 0, 200), e(191, 197, 0, 60)]);
  });

  test('with the line and room to spare over the row: what is over the row is read higher by the line, and the row where it is', () => {
    expect(body({ line: 20, under: '<div data-at="182 190"><i data-lines="182 190 0 50">sig</i></div>' }).read()).toEqual({
      area: e(0, 200), row: [e(150, 180, 0, 40), e(150, 180, 50, 90)], rest: [e(10, 70), e(80, 100, 0, 80), e(182, 190, 0, 50)],
    });
  });

  test('with the line and none to spare: the row, what is under it and the body\'s end are read higher by the line too', () => {
    /* "Last edited" ends at 145 and its margin at 150, where the row begins. */
    expect(body({ line: 20, edited: 125, under: '<div data-at="182 190"><i data-lines="182 190 0 50">sig</i></div>' }).read()).toEqual({
      area: e(0, 180), row: [e(130, 160, 0, 40), e(130, 160, 50, 90)], rest: [e(10, 70), e(105, 125, 0, 80), e(162, 170, 0, 50)],
    });
  });

  test("with no row the foot is the body's end inside its padding, and there is no reaction to stand level with", () => {
    expect(body({ row: '' }).read().row).toEqual([]);
    expect(body({ line: 20, row: '', edited: 160 }).read().area, 'its last line ends at 180, its margin at 185: 5px to spare').toEqual(e(0, 200));
    expect(body({ line: 20, row: '', edited: 165 }).read().area, 'at 190, where the padding begins').toEqual(e(0, 180));
  });
});
