/**
 * The builder's tests of the still picture (still.ts), on a page laid out by hand (layout.test.helpers.ts). The acceptance tests (still.acceptance.test.tsx) hold what every piece
 * holds on a page with no layout; these hold what is cut, how large each canvas is and what is drawn into it, and what is made still.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { DENT_SCALE } from '../steel-chair/dent.ts';
import { layOut, rowWith, takeDown } from './layout.test.helpers.ts';
import { MOST_PX, stillOf } from './still.ts';

/** 4 by 3 over 600 by 300: a cell is 150 by 100, and a piece 190 by 140. */
const HOW = { wide: 600, tall: 300, cols: 4, rows: 3, pad: 20 } as const;
let drawn: { canvas: HTMLCanvasElement; args: unknown[] }[] = [];
let throws = false;
const realContext = HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
  layOut();
  drawn = []; throws = false;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    return { drawImage: (...args: unknown[]) => { if (throws) throw new Error('unreadable'); drawn.push({ canvas: this, args }); } };
  } as unknown as typeof realContext;
});
afterEach(() => { HTMLCanvasElement.prototype.getContext = realContext; takeDown(); });

const still = (row: HTMLElement, how: Partial<Record<keyof typeof HOW, number>> = {}) => stillOf(row, { ...HOW, ...how });
const q = <T extends Element = HTMLElement>(el: Element, sel: string) => el.querySelector(sel) as T & HTMLElement;
/** The drawings into one canvas: what each was given. */
const into = (canvas: Element) => drawn.filter((d) => d.canvas === canvas).map((d) => d.args);
const pads = (el: HTMLElement) => [el.style.paddingTop, el.style.paddingRight, el.style.paddingBottom, el.style.paddingLeft];
const size = (c: HTMLCanvasElement) => [c.width, c.height];

describe('a piece', () => {
  test('is a root a cell and pad large, clipping a holder placed to show its part, with a shell that has no box and the row at the picture’s size', () => {
    const piece = still(rowWith('<p data-box="0 0 600 20">words</p>')).piece(6);
    expect([piece.getAttribute('data-dw-still'), piece.style.width, piece.style.height, piece.style.position, piece.style.overflow]).toEqual(['', '190px', '140px', 'relative', 'hidden']);
    const holder = piece.firstElementChild as HTMLElement;
    expect([holder.style.position, holder.style.left, holder.style.top, holder.style.width]).toEqual(['absolute', '-280px', '-80px', '600px']);
    const shell = holder.firstElementChild as HTMLElement;
    expect([shell.className, shell.getAttribute('data-kb-seq'), shell.style.getPropertyValue('display'), shell.style.getPropertyPriority('display')]).toEqual(['kb-act', '3', 'contents', 'important']);
    const row = shell.firstElementChild as HTMLElement;
    expect([row.hasAttribute('data-kb-post-row'), row.style.width, row.style.boxSizing, row.style.minHeight]).toEqual([true, '100%', 'border-box', '300px']);
  });

  test('takes what the row is held by off the copy, and the names off its controls, so a radio that is on stays on in the page', () => {
    const row = rowWith('<div data-dw-cut data-dw-tune-set inert><input type="radio" name="vote" checked><select name="s"></select><textarea name="t"></textarea><button name="b">go</button></div><picture><source srcset="/a.webp"></picture>');
    row.setAttribute('data-dw-cut', '');
    row.setAttribute('inert', '');
    const piece = still(row).piece(0);
    for (const sel of ['[data-dw-cut]', '[data-dw-tune-set]', '[name]', 'source', '[data-kb-post-row][inert]', '[data-kb-post-row] [inert]']) expect(piece.querySelector(sel), sel).toBeNull();
    expect((row.querySelector('input') as HTMLInputElement).checked).toBe(true);
  });

  test('takes ids and the engine’s marks off an svg’s own parts too, and keeps what it draws', () => {
    const piece = still(rowWith('<svg id="s" data-box="0 0 10 10"><linearGradient id="g" data-kb-settling=""></linearGradient><rect id="r"></rect></svg><svg class="past" data-box="0 400 10 10"><circle></circle></svg>')).piece(0);
    expect(piece.querySelectorAll('svg')).toHaveLength(1);
    expect(piece.querySelector('rect')).not.toBeNull();
    expect(piece.querySelector('[id], [data-kb-settling]')).toBeNull();
  });
});

describe('a box the reader has scrolled', () => {
  const scrolled = (inside: string, x: number, y: number) => {
    const row = rowWith(`<div class="box" data-box="0 0 100 40">${inside}</div>`);
    const box = row.querySelector('.box')!;
    Object.defineProperties(box, { scrollLeft: { value: x }, scrollTop: { value: y } });
    return q(still(row).piece(0), '.box');
  };

  test('shows what it showed: a copy has no scroll of its own, so all in it is moved by as much', () => {
    const box = scrolled('bare<code data-box="0 0 900 20">code</code><i data-css="position: relative; left: 5px; top: 7px" data-box="0 0 10 10">placed</i>', 120, 30);
    const [bare, code, placed] = [...box.children] as HTMLElement[];
    expect(box.textContent).toBe('barecodeplaced');
    expect([bare!.localName, bare!.style.position, bare!.style.left, bare!.style.top]).toEqual(['span', 'relative', '-120px', '-30px']);
    expect([code!.localName, code!.style.position, code!.style.left, code!.style.top]).toEqual(['code', 'relative', '-120px', '-30px']);
    expect([placed!.style.position, placed!.style.left, placed!.style.top]).toEqual(['', '-115px', '-23px']);
  });

  test('either way alone, and one not scrolled is left as it is', () => {
    expect((scrolled('<code>a</code>', 12, 0).firstElementChild as HTMLElement).style.left).toBe('-12px');
    document.body.innerHTML = '';
    expect((scrolled('<code>a</code>', 0, 9).firstElementChild as HTMLElement).style.top).toBe('-9px');
    document.body.innerHTML = '';
    expect(scrolled('bare<code>a</code>', 0, 0).innerHTML).toMatch(/^bare<code[^>]*>a<\/code>$/);
  });
});

describe('below the cut', () => {
  test('an element whose box starts at the cut or past it goes, and one that starts a pixel above stays', () => {
    const piece = still(rowWith('<div data-box="0 0 600 299"><p data-box="0 299 600 20">stays</p></div><p data-box="0 300 600 20">at</p><p data-box="0 400 600 20">past</p>')).piece(0);
    expect(piece.textContent).toBe('stays');
    expect(piece.querySelectorAll('p')).toHaveLength(1);
  });

  test('is measured from the row’s top, not the window’s', () => {
    const piece = still(rowWith('<p data-box="0 1299 600 20">stays</p><p data-box="0 1300 600 20">goes</p>', '0 1000 600 400')).piece(0);
    expect(piece.textContent).toBe('stays');
  });

  test('an element with something of its own above the cut stays, and one with no box is not judged by where it is', () => {
    const piece = still(rowWith('<div class="low" data-box="0 320 600 0"><b data-box="0 10 10 10">host</b></div><div class="none"><i>kept</i></div>')).piece(0);
    expect(piece.querySelector('.low')).not.toBeNull();
    expect(piece.querySelector('.none')!.textContent).toBe('kept');
  });

  test('a later sibling that stays keeps the gone one’s room as an empty shell of its size, and a last one leaves none', () => {
    const row = rowWith('<div class="a" data-box="0 320 600 40"><i id="x">gone words</i></div><img class="pic" src="/x.png" data-box="0 330 50 60"><span class="s" data-box="0 340 30 10">s</span><div class="host" data-box="0 0 600 0">h</div><p class="last" data-box="0 500 600 20">last</p>\n');
    const copy = q(still(row).piece(0), '[data-kb-post-row]');
    expect([...copy.children].map((c) => c.tagName + '.' + c.className)).toEqual(['DIV.a', 'DIV.pic', 'SPAN.s', 'DIV.host']);
    const a = q(copy, '.a'), span = q(copy, '.s'), pic = q(copy, '.pic');
    expect([a.childNodes.length, a.style.width, a.style.height, a.style.boxSizing, a.style.minHeight, a.style.maxHeight, a.style.minWidth, a.style.maxWidth]).toEqual([0, '600px', '40px', 'border-box', '0px', 'none', '0px', 'none']);
    expect([span.style.display, a.style.display]).toEqual(['inline-block', '']);
    expect([pic.style.height, pic.getAttribute('src')]).toEqual(['60px', null]);
  });

  test('a line break left out before something that stays still breaks the line', () => {
    const piece = still(rowWith('<p data-box="0 280 600 60">a<br data-box="0 300 0 20">b<b data-box="0 0 10 10">host</b></p>')).piece(0);
    const br = piece.querySelector('br')!;
    expect([br.style.cssText, br.nextSibling!.textContent]).toEqual(['', 'b']);
  });

  test('a block something was removed from keeps its measured height, and one reached only through inline boxes does', () => {
    const piece = still(rowWith('<div class="block" data-box="0 200 600 180"><span class="inline" data-box="0 200 100 180"><b data-box="0 310 10 10">gone</b></span></div><div class="whole" data-box="0 0 600 50"></div>')).piece(0);
    const block = q(piece, '.block');
    expect([block.style.height, block.style.minHeight, block.style.maxHeight, block.style.boxSizing]).toEqual(['180px', '0px', 'none', 'border-box']);
    expect(q(piece, '.inline').style.height).toBe('');
    expect(q(piece, '.whole').style.height).toBe('');
    expect(q(piece, '[data-kb-post-row]').style.height).toBe('');
  });

  test('a layout height is taken over the box’s, which a turn or a scale changes', () => {
    const row = rowWith('<div class="block" data-box="0 200 600 180"><p data-box="0 310 10 10">gone</p></div>');
    Object.defineProperty(row.querySelector('.block')!, 'offsetHeight', { value: 170 });
    expect(q(still(row).piece(0), '.block').style.height).toBe('170px');
  });

  test('a long text is cut four lines past the cut, with a spacer for the rest only where something stays after it', () => {
    /* 60 columns of 10 px: line n of the text is at 20n, so the cut at 300 and four lines of 20 make the limit 380, line 19. */
    const words = 'abcdefghi '.repeat(300);
    const row = rowWith(`<p class="alone" data-box="0 0 600 1000">${words}</p><p class="followed" data-box="0 0 600 1000">${words}<b data-box="0 1000 0 20"><i data-box="0 0 10 10">host</i></b></p><p class="short" data-box="0 0 600 400">${'x'.repeat(19 * 60)}</p>`);
    const piece = still(row).piece(0);
    const alone = q(piece, '.alone');
    expect(alone.textContent).toBe(words.slice(0, 19 * 60));
    expect(alone.children).toHaveLength(0);
    expect(alone.style.height).toBe('1000px');
    const followed = q(piece, '.followed');
    expect(followed.firstChild!.textContent).toBe(words.slice(0, 19 * 60));
    const spacer = followed.children[0] as HTMLElement;
    expect([spacer.tagName, spacer.style.display, spacer.style.height, followed.children[1]!.textContent]).toEqual(['SPAN', 'block', '620px', 'host']);
    expect(q(piece, '.short').textContent).toHaveLength(19 * 60);
  });

  test('what stays after a long text stands where it stood, past one spacer for everything left out before it', () => {
    /* The text runs 1000 px down, its left-out part from 380. Then an inline bit and more words, all past the cut, and an effect's host at 1040, drawing above the cut. */
    const row = rowWith(`<p data-box="0 0 600 1000">${'x'.repeat(3000)}<em data-box="0 1000 40 20">gone</em>${'y'.repeat(3000)}<b class="host" data-css="line-height: 26px" data-box="0 1043 0 20"><i data-box="0 10 10 10"></i></b></p>`);
    const p = still(row).piece(0).querySelector('p')!;
    const spacer = p.children[0] as HTMLElement;
    expect([...p.children].map((el) => el.className || el.localName)).toEqual(['span', 'host']);
    /* The host is an inline box of 20 in a line of 26, so its line starts 3 above it. */
    expect(spacer.style.height).toBe('660px');
  });

  test('a block that stays after a long text is held to its place under its margin, and one with no box asks for no spacer', () => {
    const words = 'x'.repeat(3000);
    const block = still(rowWith(`<div data-box="0 0 600 1000">${words}<div class="host" data-css="margin-top: 15px" data-box="0 1015 600 20"><i data-box="0 10 10 10"></i></div></div>`)).piece(0);
    expect((block.querySelector('.host')!.previousElementSibling as HTMLElement).style.height).toBe('620px');
    document.body.innerHTML = '';
    const none = still(rowWith(`<div data-box="0 0 600 1000">${words}<div class="host">no box</div></div>`)).piece(0);
    expect(none.querySelector('.host')!.previousElementSibling).toBeNull();
  });

  test('a text wholly past the cut is measured once, and those after it not at all until something stays between', () => {
    const words = 'x'.repeat(3000);
    const row = rowWith(`<p data-box="0 400 600 1000">${words}<br>${words}<b data-box="0 1500 40 20"></b>${words}<b data-box="0 0 10 10">host</b>${words}</p>`);
    const seen = vi.spyOn(Range.prototype, 'getClientRects' as never);
    still(row);
    expect(seen).toHaveBeenCalledTimes(2);
  });

  test('the margin goes by the line height the style says', () => {
    const words = 'x'.repeat(3000);
    const piece = still(rowWith(`<p data-css="line-height: 40px" data-box="0 0 600 1000">${words}</p>`)).piece(0);
    /* 300 + 4 × 40 = 460: line 23. */
    expect(piece.querySelector('p')!.textContent).toHaveLength(23 * 60);
  });

  test('a cut never splits a surrogate pair', () => {
    const words = 'x'.repeat(19 * 60 - 1) + '😀'.repeat(200);
    const piece = still(rowWith(`<p data-box="0 0 600 1000">${words}</p>`)).piece(0);
    expect(piece.querySelector('p')!.textContent).toBe('x'.repeat(19 * 60 - 1));
  });

  test('with no way to measure a range, no words are cut', () => {
    const row = rowWith(`<p data-box="0 0 600 1000">${'x'.repeat(3000)}</p>`);
    delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    expect(still(row).piece(0).querySelector('p')!.textContent).toHaveLength(3000);
  });
});

describe('a canvas', () => {
  /** A canvas of the given box, whose own pixels are `w` by `h`. */
  const canvas = (box: string, w: number, h: number, css = '') => `<canvas class="c" width="${w}" height="${h}" data-box="${box}" data-css="${css}"></canvas>`;

  test('covers its piece’s box inside its content box, by padding, with the outer box kept', () => {
    vi.stubGlobal('devicePixelRatio', 1);
    const row = rowWith(canvas('100 50 400 200', 400, 200, 'border-top-width: 2px; border-left-width: 3px; border-right-width: 1px; border-bottom-width: 4px; padding-top: 5px; padding-left: 7px; padding-right: 2px; padding-bottom: 1px'));
    const picture = still(row);
    /* The content box: x from 110 to 497, y from 57 to 245. Piece 5 covers x 130 to 320 and y 80 to 220. */
    const c = q<HTMLCanvasElement>(picture.piece(5), '.c');
    expect(pads(c)).toEqual(['28px', '179px', '26px', '27px']);
    expect([c.style.width, c.style.height, c.style.boxSizing, c.style.minWidth, c.style.minHeight, c.style.maxWidth, c.style.maxHeight, c.style.aspectRatio, c.style.objectFit]).toEqual(['400px', '200px', 'border-box', '0px', '0px', 'none', 'none', 'auto', 'fill']);
    expect(c.style.getPropertyPriority('padding-left')).toBe('important');
    expect(size(c)).toEqual([190, 140]);
  });

  test('is drawn from a snapshot of the source as it was, the piece’s part of it', () => {
    vi.stubGlobal('devicePixelRatio', 1);
    const row = rowWith(canvas('100 50 400 200', 400, 200));
    const source = row.querySelector('canvas')!;
    const picture = still(row);
    const snap = into(drawn[0]!.canvas);
    expect(snap).toEqual([[source, 0, 0, 400, 200]]);
    const snapshot = drawn[0]!.canvas;
    expect(size(snapshot)).toEqual([400, 200]);
    /* Piece 5: x 130 to 320 and y 80 to 220, all inside the canvas's box. */
    expect(into(q(picture.piece(5), '.c'))).toEqual([[snapshot, 30, 30, 190, 140, 0, 0, 190, 140]]);
    /* Piece 0: x -20 to 170 and y -20 to 120 meets it from 100 to 170 and 50 to 120. */
    const corner = q<HTMLCanvasElement>(picture.piece(0), '.c');
    expect(size(corner)).toEqual([70, 70]);
    expect(into(corner)).toEqual([[snapshot, 0, 0, 70, 70, 0, 0, 70, 70]]);
  });

  test('that its piece does not meet is 1 by 1 with no content box, and nothing is drawn into it', () => {
    const c = q<HTMLCanvasElement>(still(rowWith(canvas('0 0 100 80', 100, 80))).piece(3), '.c');
    expect(size(c)).toEqual([1, 1]);
    expect(pads(c)).toEqual(['80px', '0px', '0px', '100px']);
    expect(into(c)).toEqual([]);
  });

  test('that shows nothing in a piece is not painted there: one not met, and one whose part is clear', () => {
    let alpha = 0;
    HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: () => {}, getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, alpha]) }) })) as unknown as typeof realContext;
    const row = rowWith('<div data-box="0 0 600 300"><canvas data-box="0 0 150 100" width="150" height="100"></canvas></div>', '0 0 600 300');
    const shown = (n: number) => q<HTMLCanvasElement>(still(row).piece(n), 'canvas').style.visibility;
    expect(shown(11), 'not met').toBe('hidden');
    expect(shown(0), 'met, and clear').toBe('hidden');
    alpha = 1;
    expect(shown(0)).toBe('');
  });

  test('that stands for a picture is painted though the picture is clear: a post\'s picture may have a ground or a border of its own', () => {
    HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) })) as unknown as typeof realContext;
    const row = rowWith('<div data-box="0 0 600 300"><img alt="a" data-box="0 0 150 100"></div>', '0 0 600 300');
    expect(q<HTMLCanvasElement>(still(row).piece(0), 'canvas').style.visibility).toBe('visible');
    expect(q<HTMLCanvasElement>(still(row).piece(11), 'canvas').style.visibility).toBe('visible');
  });

  test('that only touches its piece’s box is not met', () => {
    /* Piece 1's box starts at x 130: a canvas ending there does not meet it. */
    expect(size(q<HTMLCanvasElement>(still(rowWith(canvas('0 0 130 80', 130, 80))).piece(1), '.c'))).toEqual([1, 1]);
  });

  test('is cut along the source’s own pixels, so nothing is resampled where a piece’s box or the cut falls between two', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const row = rowWith(canvas('100.25 50.25 400 400', 800, 800));
    const picture = still(row, { tall: 301 });
    const snapshot = drawn[0]!.canvas;
    /* Above the cut: 250.75 of its 400 px, 501.5 of its own px, held as 502. */
    expect([size(snapshot), into(snapshot)[0]!.slice(1)]).toEqual([[800, 502], [0, 0, 800, 800]]);
    /* Piece 5: x 130 to 320, 29.75 into the canvas, which is 59.5 of its own px; y 80.33 to 220.67, which is 60.17 to 340.83. */
    const c = q<HTMLCanvasElement>(picture.piece(5), '.c');
    expect(into(c)).toEqual([[snapshot, 59, 60, 381, 281, 0, 0, 381, 281]]);
    expect(size(c)).toEqual([381, 281]);
    expect(pads(c)).toEqual(['30px', '180px', '229.5px', '29.5px']);
  });

  test('keeps the fraction of a pixel its box has, which a layout size rounds off', () => {
    const row = rowWith(canvas('0 0 100.4 80.4', 100, 80));
    Object.defineProperties(row.querySelector('canvas')!, { offsetWidth: { value: 100 }, offsetHeight: { value: 80 } });
    const c = q<HTMLCanvasElement>(still(row).piece(0), '.c');
    expect([c.style.width, c.style.height]).toEqual(['100.4px', '80.4px']);
  });

  test('is drawn at the screen’s density and never finer than its own pixels', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const fine = q<HTMLCanvasElement>(still(rowWith(canvas('0 0 100 80', 200, 160))).piece(0), '.c');
    expect(size(fine)).toEqual([200, 160]);
    const coarse = q<HTMLCanvasElement>(still(rowWith(canvas('0 0 100 80', 1000, 800))).piece(0), '.c');
    expect(size(coarse)).toEqual([300, 240]);
    vi.stubGlobal('devicePixelRatio', 0);
    expect(size(q<HTMLCanvasElement>(still(rowWith(canvas('0 0 100 80', 1000, 800))).piece(0), '.c'))).toEqual([100, 80]);
  });

  test('holds nothing below the cut, in the snapshot or in a piece', () => {
    const picture = still(rowWith(canvas('0 0 100 600', 100, 600)));
    expect(size(drawn[0]!.canvas)).toEqual([100, 300]);
    expect(into(drawn[0]!.canvas)[0]!.slice(1)).toEqual([0, 0, 100, 600]);
    expect(size(q<HTMLCanvasElement>(picture.piece(8), '.c'))).toEqual([100, 120]);
  });

  test('past MOST_PX is drawn at one lower scale in every piece and in the snapshot', () => {
    vi.stubGlobal('devicePixelRatio', 20);
    const picture = still(rowWith(canvas('0 0 600 300', 12000, 6000)));
    let total = 0;
    for (let n = 0; n < 12; n++) total += size(q<HTMLCanvasElement>(picture.piece(n), '.c')).reduce((a, b) => a * b);
    expect(total).toBeLessThanOrEqual(MOST_PX);
    expect(total).toBeGreaterThan(MOST_PX * 0.99);
    const inner = q<HTMLCanvasElement>(picture.piece(5), '.c');
    /* Piece 5 is whole, 190 by 140 CSS px, so its bitmap keeps that shape. */
    expect(inner.width / inner.height).toBeCloseTo(190 / 140, 2);
    const snapshot = drawn[0]!.canvas;
    expect(snapshot.width / 600).toBeCloseTo(inner.width / 190, 2);
  });

  test('never goes over the cap by the 1 by 1s that rounding cannot shrink', () => {
    vi.stubGlobal('devicePixelRatio', 20);
    const picture = still(rowWith(canvas('0 0 600 300', 12000, 6000) + canvas('0 0 1 1', 20, 20).repeat(40)), { cols: 8, rows: 6 });
    let total = 0;
    for (let n = 0; n < 48; n++) for (const c of picture.piece(n).querySelectorAll('canvas')) total += c.width * c.height;
    expect(total).toBeLessThanOrEqual(MOST_PX);
  });

  test('whose drawing throws, or has no context, is left blank and nothing throws', () => {
    throws = true;
    const picture = still(rowWith(canvas('0 0 100 80', 100, 80)));
    expect(size(q<HTMLCanvasElement>(picture.piece(0), '.c'))).toEqual([100, 80]);
    HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof realContext;
    expect(() => still(rowWith(canvas('0 0 100 80', 100, 80))).piece(0)).not.toThrow();
  });

  test('that is turned is drawn whole into each piece its box meets, and 1 by 1 in the others', () => {
    vi.stubGlobal('devicePixelRatio', 1);
    for (const turn of ['transform: matrix(0.9, 0.1, -0.1, 0.9, 0, 0)', 'transform: matrix3d(1, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)', 'rotate: 10deg', 'scale: 2']) {
      drawn = [];
      const row = rowWith(`<div data-css="${turn}" data-box="0 0 120 90">${canvas('0 0 120 90', 100, 80)}</div>`);
      const c0 = row.querySelector('canvas')!;
      Object.defineProperty(c0, 'offsetWidth', { value: 100 });
      Object.defineProperty(c0, 'offsetHeight', { value: 80 });
      const picture = still(row);
      const c = q<HTMLCanvasElement>(picture.piece(0), '.c');
      expect([size(c), pads(c), c.style.width, c.style.height], turn).toEqual([[100, 80], ['0px', '0px', '0px', '0px'], '100px', '80px']);
      expect(into(c)[0]!.slice(1)).toEqual([0, 0, 100, 80, 0, 0, 100, 80]);
      expect(size(q<HTMLCanvasElement>(picture.piece(11), '.c'))).toEqual([1, 1]);
    }
  });

  test('that is only moved is still cut by where it is', () => {
    for (const move of ['transform: matrix(1, 0, 0, 1, 5, 5)', 'transform: matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 5, 0, 1)', 'transform: none', 'rotate: none; scale: none']) {
      const c = q<HTMLCanvasElement>(still(rowWith(`<div data-css="${move}" data-box="0 0 600 300">${canvas('0 0 600 300', 600, 300)}</div>`)).piece(0), '.c');
      expect(pads(c), move).toEqual(['0px', '430px', '180px', '0px']);
    }
  });

  test('under a url() filter takes as much round the piece’s box as a dent moves a pixel', () => {
    const slack = DENT_SCALE / 2;
    const c = q<HTMLCanvasElement>(still(rowWith(`<div data-css="filter: url(&quot;#bend&quot;)" data-box="0 0 600 300">${canvas('0 0 600 300', 600, 300)}</div>`)).piece(0), '.c');
    expect(pads(c)).toEqual(['0px', `${430 - slack}px`, `${180 - slack}px`, '0px']);
  });

  test('keeps its rounding, unless it has a clip of its own', () => {
    const round = q(still(rowWith(canvas('0 0 100 80', 100, 80, 'border-radius: 8px'))).piece(0), '.c');
    expect(round.style.clipPath).toBe('inset(0 round 8px)');
    const own = q(still(rowWith(canvas('0 0 100 80', 100, 80, 'border-radius: 8px; clip-path: circle(4px)'))).piece(0), '.c');
    expect(own.style.clipPath).toBe('');
    expect(q(still(rowWith(canvas('0 0 100 80', 100, 80, 'border-radius: 0px'))).piece(0), '.c').style.clipPath).toBe('');
  });
});

describe('a picture, a video and what loads or plays', () => {
  const ready = (el: Element, values: Record<string, unknown>) => { for (const [name, value] of Object.entries(values)) Object.defineProperty(el, name, { configurable: true, value }); };
  /** The one snapshot's drawing: the source, and where it was put. */
  const snapArgs = () => drawn[0]!.args;

  test('a picture is a canvas dressed as it was, drawn with its fit and position', () => {
    vi.stubGlobal('devicePixelRatio', 1);
    const row = rowWith('<img class="p" id="p" src="/a.png" alt="A" loading="lazy" title="t" data-x="1" style="margin: 3px" data-box="0 0 100 100" data-css="object-fit: contain; object-position: 50% 100%; display: block; float: left; mix-blend-mode: multiply; transform: none">');
    const img = row.querySelector('img')!;
    ready(img, { complete: true, naturalWidth: 200, naturalHeight: 100 });
    const c = q<HTMLCanvasElement>(still(row).piece(0), '.p');
    expect(c.tagName).toBe('CANVAS');
    expect([c.getAttribute('title'), c.getAttribute('data-x'), c.getAttribute('src'), c.getAttribute('alt'), c.getAttribute('loading'), c.id]).toEqual(['t', '1', null, null, null, '']);
    expect([c.style.margin, c.style.display, c.style.cssFloat, c.style.getPropertyValue('mix-blend-mode')]).toEqual(['3px', 'block', 'left', 'multiply']);
    /* Contained in 100 by 100: 100 by 50 at the bottom, at 2 px of its own a CSS px, held to the screen's 1. */
    expect(snapArgs()).toEqual([img, 0, 50, 100, 50]);
  });

  for (const [fit, position, want] of [
    ['', '', [0, 0, 100, 100]],
    ['cover', '50% 50%', [-50, 0, 200, 100]],
    ['cover', '0% 0%', [0, 0, 200, 100]],
    ['none', '10px 20px', [10, 20, 200, 100]],
    ['scale-down', '50% 50%', [0, 25, 100, 50]],
  ] as const) {
    test(`object-fit "${fit}" at "${position}" draws at ${want.join(' ')}`, () => {
      const row = rowWith(`<img src="/a.png" data-box="0 0 100 100" data-css="object-fit: ${fit}; object-position: ${position}">`);
      ready(row.querySelector('img')!, { complete: true, naturalWidth: 200, naturalHeight: 100 });
      still(row);
      expect(snapArgs().slice(1)).toEqual(want);
    });
  }

  test('scale-down leaves a small picture at its own size', () => {
    const row = rowWith('<img src="/a.png" data-box="0 0 100 100" data-css="object-fit: scale-down">');
    ready(row.querySelector('img')!, { complete: true, naturalWidth: 20, naturalHeight: 10 });
    still(row);
    expect(snapArgs().slice(1)).toEqual([40, 45, 20, 10]);
  });

  test('a video is its frame, contained, once it has one', () => {
    const row = rowWith('<video src="/v.webm" data-box="0 0 100 100"></video>');
    const video = row.querySelector('video')!;
    ready(video, { readyState: 2, videoWidth: 200, videoHeight: 100 });
    const piece = still(row).piece(0);
    expect([piece.querySelector('video'), piece.querySelectorAll('canvas').length]).toEqual([null, 1]);
    expect(snapArgs()).toEqual([video, 0, 25, 100, 50]);
  });

  test('a video with no frame is its poster where that is already had, and blank where not', () => {
    const row = () => rowWith('<video poster="/poster.png" data-box="0 0 100 100"></video>');
    const made = row();
    ready(made.querySelector('video')!, { readyState: 1, videoWidth: 200, videoHeight: 100 });
    still(made);
    expect(drawn).toEqual([]);
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(50);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
    still(row());
    expect((snapArgs()[0] as HTMLImageElement).getAttribute('src')).toMatch(/\/poster\.png$/);
    expect(snapArgs().slice(1)).toEqual([25, 0, 50, 100]);
  });

  test('a video that has not played yet shows its poster, though it has a frame', () => {
    const drawnOf = (over: Record<string, unknown>) => {
      document.body.innerHTML = ''; drawn = [];
      const row = rowWith('<video poster="/poster.png" data-box="0 0 100 100"></video>');
      const video = row.querySelector('video')!;
      ready(video, { readyState: 4, videoWidth: 200, videoHeight: 100, paused: true, currentTime: 0, ...over });
      vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
      vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(50);
      vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
      still(row);
      return (snapArgs()[0] as Element).localName;
    };
    expect([drawnOf({}), drawnOf({ paused: false }), drawnOf({ currentTime: 3 })]).toEqual(['img', 'video', 'video']);
  });

  test('a picture not loaded is a blank canvas in every piece that meets it', () => {
    const row = rowWith('<img src="/a.png" data-box="0 0 100 80">');
    ready(row.querySelector('img')!, { complete: false, naturalWidth: 200, naturalHeight: 100 });
    expect(size(q<HTMLCanvasElement>(still(row).piece(0), 'canvas'))).toEqual([100, 80]);
    expect(drawn).toEqual([]);
  });

  test('a frame, a sound, an object and an embed are empty boxes of their size and place, and one with no box is not shown', () => {
    const row = rowWith('<iframe class="f" src="/f" data-box="0 0 300 150" data-css="margin-top: 4px; vertical-align: top"></iframe><audio class="a" src="/a.mp3"></audio><object class="o" data="/o" data-box="0 0 10 10"></object><embed class="e" src="/e" data-box="0 0 10 10">');
    const piece = still(row).piece(0);
    for (const sel of ['iframe', 'audio', 'object', 'embed']) expect(piece.querySelector(sel)).toBeNull();
    const f = q(piece, '.f');
    expect([f.tagName, f.childNodes.length, f.getAttribute('src'), f.style.width, f.style.height, f.style.boxSizing, f.style.marginTop, f.style.verticalAlign]).toEqual(['DIV', 0, null, '300px', '150px', 'border-box', '4px', 'top']);
    expect(q(piece, '.a').style.display).toBe('none');
    expect(f.style.display).not.toBe('none');
    expect([q(piece, '.o').tagName, q(piece, '.e').tagName]).toEqual(['DIV', 'DIV']);
  });
});

describe('what moves', () => {
  /** An animation as `getAnimations` lists one: of an element or its pseudo-element, naming these properties, this far in. */
  const animation = (target: Element, over: { pseudo?: string; frames?: Record<string, unknown>[]; at?: number | null; delay?: number; name?: string }) => ({
    animationName: over.name,
    currentTime: over.at === undefined ? 0 : over.at,
    effect: { target, pseudoElement: over.pseudo ?? null, getKeyframes: () => over.frames ?? [], getTiming: () => ({ delay: over.delay ?? 0 }) },
  });
  const moving = (row: HTMLElement, list: unknown[]) => { (row as unknown as { getAnimations: () => unknown[] }).getAnimations = () => list; };

  test('an animated element has its running values written on the copy, and its animation set to none', () => {
    const row = rowWith('<b class="m" data-box="0 0 10 10" data-css="opacity: 0.4; margin-left: 7px; --glow: red; float: right; offset: none">m</b>');
    const m = row.querySelector('.m')!;
    moving(row, [
      animation(m, { frames: [{ offset: 0, computedOffset: 0, easing: 'linear', composite: 'auto', opacity: '0', marginLeft: '0' }, { offset: 1, '--glow': 'blue', cssFloat: 'left' }] }),
      animation(document.body, { frames: [{ opacity: '1' }] }),
    ]);
    const copy = q(still(row).piece(0), '.m');
    expect([copy.style.opacity, copy.style.marginLeft, copy.style.getPropertyValue('--glow'), copy.style.cssFloat, copy.style.getPropertyValue('animation')]).toEqual(['0.4', '7px', 'red', 'right', 'none']);
    expect(['opacity', 'animation'].map((n) => copy.style.getPropertyPriority(n))).toEqual(['important', 'important']);
    expect(copy.style.getPropertyValue('easing')).toBe('');
  });

  test('a part of an svg that moves stands where it was too', () => {
    const row = rowWith('<svg data-box="0 0 10 10"><g><circle class="m" data-css="opacity: 0.4"></circle></g></svg>');
    const m = row.querySelector('.m')!;
    moving(row, [animation(m, { frames: [{ opacity: '0' }, { opacity: '1' }] })]);
    const copy = still(row).piece(0).querySelector<SVGElement>('.m')!;
    expect([copy.style.opacity, copy.style.getPropertyValue('animation'), m.getAttribute('style')]).toEqual(['0.4', 'none', null]);
  });

  test('an animated pseudo-element is held paused where it stands, each delay in the order of the names', () => {
    const row = rowWith('<b class="m" data-box="0 0 10 10" data-before="animation-name: one, two" data-after="animation-name: three">m</b>');
    const m = row.querySelector('.m')!;
    moving(row, [
      animation(m, { pseudo: '::before', name: 'two', at: 250 }),
      animation(m, { pseudo: '::before', name: 'one', at: 1000, delay: 400 }),
      animation(m, { pseudo: '::after', name: 'three', at: null }),
    ]);
    const copy = q(still(row).piece(0), '.m');
    expect([copy.getAttribute('data-dw-still-before'), copy.getAttribute('data-dw-still-after')]).toEqual(['', '']);
    expect([copy.style.getPropertyValue('--dw-still-before'), copy.style.getPropertyValue('--dw-still-after')]).toEqual(['-600ms, -250ms', '0ms']);
    expect(copy.style.getPropertyValue('animation')).toBe('');
  });

  test('with no animations, and where the browser cannot list them, nothing is written', () => {
    const copy = q(still(rowWith('<b class="m" data-box="0 0 10 10">m</b>')).piece(0), '.m');
    expect(copy.getAttribute('style')).toBeNull();
  });

  test('the stylesheet holds every copy still: no transition, and no animation but a paused one', () => {
    const css = readFileSync('instances/divided-world/ui/cut-to-pieces/still.css', 'utf8');
    expect(css).toMatch(/\[data-dw-still\] \*::after[^{]*\{ transition: none !important; \}/);
    expect(css).toContain('[data-dw-still] *:not([data-dw-still-before])::before');
    expect(css).toContain('animation-delay: var(--dw-still-before) !important');
    expect(css).toContain('animation-delay: var(--dw-still-after) !important');
  });
});

test('a row turned by a fold is read flat, and left as it was', () => {
  const row = rowWith('<p data-box="0 0 600 20">words</p>');
  row.style.transform = 'rotateX(80deg)';
  const read: string[] = [];
  const p = row.querySelector('p')!;
  p.getClientRects = () => { read.push(row.style.transform); return [] as unknown as DOMRectList; };
  const piece = still(row).piece(0);
  expect(read).toContain('none');
  expect(row.style.transform).toBe('rotateX(80deg)');
  expect(q(piece, '[data-kb-post-row]').style.transform).not.toContain('rotateX');
});
