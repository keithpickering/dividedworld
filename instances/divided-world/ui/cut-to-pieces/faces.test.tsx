/**
 * The builder's tests of what each piece shows (faces.ts), on a page laid out by hand (layout.test.helpers.ts): 10 px a character, 20 px a line.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCovers, registerCovers } from '../../../../engine/ui/cards/obscure.ts';
import { facesOf } from './faces.ts';
import { layOut, rectOf, rowWith, takeDown } from './layout.test.helpers.ts';

/** 4 by 3 over 600 by 300: a cell is 150 by 100. */
const HOW = { wide: 600, tall: 300, cols: 4, rows: 3 } as const;
beforeEach(() => layOut());
afterEach(() => takeDown());

const faces = (row: HTMLElement) => facesOf(row, HOW);
const reads = (row: HTMLElement) => faces(row).map((f) => f.reads.join('/'));
/** The reads of the pieces that read anything, by piece. */
const said = (row: HTMLElement) => Object.fromEntries(faces(row).flatMap((f, n) => (f.reads.length ? [[n, f.reads.join(' / ')]] : [])));
const shows = (row: HTMLElement) => Object.fromEntries(faces(row).flatMap((f, n) => (f.shows.length ? [[n, f.shows.join(' | ')]] : [])));
const coveredPieces = (row: HTMLElement) => faces(row).flatMap((f, n) => (f.covered ? [n] : []));
const line = (words: string, x = 0, y = 0, w = 600) => `<p data-box="${x} ${y} ${w} 20">${words}</p>`;
/** A words box, with a cover over every point `under` says. */
function covered(inside: string, under: (x: number, y: number) => boolean, reading?: (x: number, y: number) => boolean): HTMLElement {
  const row = rowWith(`<div data-kb-content-area data-box="0 0 600 300"><div data-kb-words-box data-box="0 0 600 300">${inside}</div></div>`);
  const covers = createCovers();
  covers.set('ink', { at: under, version: 0, ...(reading ? { reading } : {}) });
  registerCovers(row.querySelector('[data-kb-words-box]')!, covers);
  return row;
}

describe('the words', () => {
  test('go whole to the piece their middle is in, in the order they are read, a line at a time', () => {
    /* "alpha" spans 0 to 50, "beta" 60 to 100, "gamma" 110 to 160 (middle 135). */
    expect(said(rowWith(line('alpha beta gamma') + line('delta', 0, 40)))).toEqual({ 0: 'alpha beta gamma / delta' });
    /* A word straddling a cut goes to the side its middle is on: 120 to 180 has its middle at 150, in the second piece. */
    expect(said(rowWith(line('abcdef', 120)))).toEqual({ 1: 'abcdef' });
    expect(said(rowWith(line('abcdef', 119)))).toEqual({ 0: 'abcdef' });
    expect(said(rowWith(line('abcdef', 0, 90)))).toEqual({ 4: 'abcdef' });
  });

  test('outside the picture are on no piece', () => {
    expect(said(rowWith(line('left', -40) + line('right', 580) + line('above', 0, -20) + line('below', 0, 290) + line('edge', 0, 280)))).toEqual({ 8: 'edge' });
  });

  test('are measured from the row’s own box', () => {
    expect(said(rowWith(line('word', 1150, 2000), '1000 2000 600 300'))).toEqual({ 1: 'word' });
  });

  test('are joined across inline boxes, and ended by space, a break and a block', () => {
    const b = (t: string, x: number) => `<b data-box="${x} 0 100 20">${t}</b>`;
    expect(said(rowWith(`<p data-box="0 0 600 20">wor${b('d', 30)} <b data-box="50 0 100 20">two </b><span data-box="90 0 100 20">three</span></p>`))).toEqual({ 0: 'word two three' });
    expect(reads(rowWith(`<p data-box="0 0 600 40">ab<br>cd</p>`))[0]).toBe('ab cd');
    expect(reads(rowWith(`<div data-box="0 0 600 40"><p data-box="0 0 600 20">ab</p><p data-box="0 20 600 20">cd</p></div>`))[0]).toBe('ab/cd');
    expect(reads(rowWith(`<p data-box="0 0 600 20">ab<img alt="" data-box="300 0 2 2">cd</p>`))[0]).toBe('ab cd');
  });

  test('broken over two lines are on the piece of their widest part', () => {
    /* Five characters a line: "abcde" is "ab" at the end of the first and "cde" at the start of the second, and goes where "cde" is. */
    expect(said(rowWith('<p data-box="120 80 50 100">zz abcde</p>'))).toEqual({ 0: 'zz', 4: 'abcde' });
  });

  test('of one line are within half a line of each other’s middle', () => {
    expect(reads(rowWith(line('b', 0, 10) + line('a', 50, 0)))[0]).toBe('b a');
    expect(reads(rowWith(line('b', 0, 11) + line('a', 50, 0)))[0]).toBe('a/b');
  });

  test('are not read where they are not drawn', () => {
    const hidden = [
      '<p data-css="visibility: hidden" data-box="0 0 600 20">novisibility</p>',
      '<div data-css="opacity: 0" data-box="0 0 600 20"><p data-box="0 0 600 20">noopacity</p></div>',
      '<p data-css="clip-path: inset(50%)" data-box="0 0 600 20">noclippath</p>',
      '<p data-css="clip: rect(0px, 0px, 0px, 0px)" data-box="0 0 600 20">noclip</p>',
      '<h2 data-css="overflow-x: hidden; overflow-y: hidden" data-box="0 0 1 1">nosmall</h2>',
      '<div data-css="overflow-y: hidden" data-box="0 0 600 30"><p data-box="0 40 600 20">noclippedy</p></div>',
      '<div data-css="overflow-x: clip" data-box="0 0 30 20"><p data-box="0 0 600 20">noclippedx</p></div>',
      '<div aria-hidden="true"><p data-box="0 0 600 20">noaria</p></div>',
      '<p data-box="0 0 600 20" data-css="display: none">nodisplay</p>',
      '<p>noboxes</p>',
      '<svg data-box="0 0 600 20"><text data-box="0 0 600 20">nosvg</text></svg>',
      '<style data-box="0 0 600 20">nostyle</style>',
      '<div class="kb-row-cover"><p data-box="0 0 600 20">nocover</p></div>',
      '<div data-kb-cue-slot><p data-box="0 0 600 20">nocue</p></div>',
      '<p data-box="0 0 600 20"><span data-kb-measure="skip" data-box="0 0 600 20">notip</span></p>',
    ].join('');
    expect(said(rowWith(`${hidden}<div data-css="overflow-y: hidden" data-box="0 0 600 60"><p data-box="0 40 600 20">shown</p></div>`))).toEqual({ 0: 'shown' });
  });

  test('shut in a spoiler are not read, nor its pictures shown, though a browser still gives them boxes; its title is, and all of it once it is open', () => {
    const spoiler = (open: string) => rowWith(`<details ${open} data-box="0 0 600 300"><summary data-box="0 0 600 20">title</summary>bare<p data-box="0 100 600 20">ending</p><div data-box="0 200 600 100"><img alt="a map" data-box="0 200 100 90"></div></details>`);
    const shut = spoiler('');
    expect([said(shut), shows(shut), coveredPieces(shut)]).toEqual([{ 0: 'title' }, {}, []]);
    document.body.innerHTML = '';
    const open = spoiler('open');
    expect([said(open), shows(open)]).toEqual([{ 0: 'title bare', 4: 'ending' }, { 8: 'the middle of a map' }]);
  });

  test('of a script written with no spaces go each to its own piece, joined as they are written, and other words stay whole', () => {
    /* 15 characters to a line of 150 px, on the lines at 80 and 100: the paragraph's words run over the cut between two pieces. */
    const words = '今日は良い天気ですね。明日も良い天気です。';
    const got = said(rowWith(`<p data-box="0 80 150 40">${words}</p>`));
    expect(Object.keys(got)).toEqual(['0', '4']);
    expect(got[0]! + got[4]!).toBe(words);
    document.body.innerHTML = '';
    /* A word of it written over two inline boxes is still one paragraph's. */
    expect(said(rowWith('<p data-box="0 0 600 20">see 東京<b data-box="60 0 600 20">です</b> now</p>'))[0]).toContain('東京です');
    document.body.innerHTML = '';
    expect(said(rowWith(line('well-known.com/a-b', 50)))).toEqual({ 0: 'well-known.com/a-b' });
  });

  test('of such a script are not run into what another column says on their line', () => {
    /* A panel's word stands on the paragraph's second line, and is read before it. */
    expect(said(rowWith(`<p data-box="0 20 50 20">Posts</p><p data-box="60 0 80 40">${'天気'.repeat(6)}</p>`))).toEqual({ 0: `${'天気'.repeat(4)} / Posts ${'天気'.repeat(2)}` });
  });

  test('of such a script past the cut are neither read nor measured to the end', () => {
    const row = rowWith(`<p data-box="0 280 600 9000">${'天気'.repeat(5000)}</p>`);
    const set = vi.spyOn(Range.prototype, 'setStart');
    expect(faces(row)[8]!.reads).toEqual(['天気'.repeat(7)]);
    expect(set.mock.calls.length).toBeLessThan(200);
  });

  test('the row’s own clipping hides nothing', () => {
    const row = rowWith(line('shown', 0, 100));
    row.setAttribute('data-css', 'overflow-y: hidden');
    row.setAttribute('data-box', '0 0 600 50');
    expect(said(row)).toEqual({ 4: 'shown' });
  });

  test('broken over two lines go to the piece of the wider part, whichever comes first', () => {
    /* 10 characters to a line: 14 characters are 10 above the line between two pieces and 4 below it. */
    expect(said(rowWith(`<p data-box="0 80 100 40">${'w'.repeat(14)}</p>`))).toEqual({ 0: 'w'.repeat(14) });
  });

  test('with no width are not read', () => {
    const row = rowWith(line('word'));
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([rectOf(20, 0, 0, 20)] as unknown as DOMRectList);
    expect(said(row)).toEqual({});
  });

  test('whose middle is on the very edge an ancestor clips at are read', () => {
    expect(said(rowWith('<div data-css="overflow-y: hidden" data-box="0 0 600 10"><p data-box="0 0 600 20">edge</p></div>'))).toEqual({ 0: 'edge' });
  });

  test('of the texts after one past the cut are not measured at all', () => {
    const words = 'word '.repeat(50);
    const row = rowWith(`<p data-box="0 280 600 1000">${words}<br>${words}<br>${words}</p>`);
    const seen = vi.spyOn(Range.prototype, 'getClientRects' as never);
    expect(faces(row)[8]!.reads).toEqual(['word word word']);
    /* The first text's 12 words above the cut are each found and then placed, and its 13th is found past it; of the two texts after it, none is. */
    expect(seen).toHaveBeenCalledTimes(25);
  });

  test('past the cut are not measured', () => {
    const row = rowWith(`<p data-box="0 0 600 8000">${'x '.repeat(12000)}</p><div data-box="0 300 600 20"><p data-box="0 300 600 20">late</p></div>`);
    const set = vi.spyOn(Range.prototype, 'setStart');
    faces(row);
    expect(set.mock.calls.length).toBeLessThan(1000);
  });

  test('of a row that is turned by a fold are read flat', () => {
    const row = rowWith(line('word'));
    row.style.transform = 'rotateX(80deg)';
    const seen: string[] = [];
    row.querySelector('p')!.getClientRects = () => { seen.push(row.style.transform); return [{ }] as unknown as DOMRectList; };
    faces(row);
    expect(seen).toContain('none');
    expect(row.style.transform).toBe('rotateX(80deg)');
  });
});

describe('what an effect covers', () => {
  test('a word half covered or more is left out and marks its piece, and one less than half is read', () => {
    /* "abcdefgh" is 0 to 80; its 51 samples: under 39 covers 25 of them (less than half), under 41 covers 26. */
    const open = covered(line('abcdefgh'), (x) => x < 39);
    expect([said(open), coveredPieces(open)]).toEqual([{ 0: 'abcdefgh' }, []]);
    document.body.innerHTML = '';
    const shut = covered(line('abcdefgh') + line('clear', 300, 120), (x) => x < 41);
    expect([said(shut), coveredPieces(shut)]).toEqual([{ 6: 'clear' }, [0]]);
  });

  test('is judged as a screen reader judges it: by `reading` where a cover has one', () => {
    const row = covered(line('word'), () => false, () => true);
    expect([said(row), coveredPieces(row)]).toEqual([{}, [0]]);
  });

  test('the words the renderer marked covered count as covered, though it hides them from a screen reader too', () => {
    const row = rowWith(`<p data-box="0 0 600 20"><span data-kb-at="0" data-kb-unread aria-hidden="true" data-box="0 0 600 20">secret</span></p><p data-box="0 100 600 20"><span aria-hidden="true" data-box="0 100 600 20">decor</span></p>`);
    expect([said(row), coveredPieces(row)]).toEqual([{}, [0]]);
  });

  test('the words an effect hides from a screen reader and a quote both, as tape does, count as covered, and what is only hidden from one of them does not', () => {
    const row = rowWith('<p data-box="0 0 600 20"><span aria-hidden="true" data-kb-quotable="hidden" data-box="0 0 600 20">mario</span></p><p data-box="0 100 600 20"><span aria-hidden="true" data-box="0 100 600 20">decor</span></p><p data-box="0 200 600 20"><span data-kb-quotable="hidden" data-box="0 200 600 20">note</span></p>');
    expect([said(row), coveredPieces(row)]).toEqual([{ 8: 'note' }, [0]]);
  });

  test('tape on one word of a stretch with no spaces covers that word alone, and what stands on either side of it is not run together', () => {
    const tape = (x: number) => `<span aria-hidden="true" data-kb-quotable="hidden" data-box="${x} 0 600 20">天気</span>`;
    const first = rowWith(`<p data-box="20 0 580 20">${tape(0)}東京</p>`);
    expect([said(first), coveredPieces(first)]).toEqual([{ 0: '東京' }, [0]]);
    document.body.innerHTML = '';
    const between = rowWith(`<p data-box="0 0 600 20">東京${tape(20)}<b data-box="40 0 560 20">大阪</b></p>`);
    expect([said(between), coveredPieces(between)]).toEqual([{ 0: '東京 大阪' }, [0]]);
  });

  test('a word is left out where a part of it in formatting of its own is covered and is half of it, first or last, and the words beside it are read', () => {
    const unread = 'data-kb-unread aria-hidden="true"';
    for (const [a, b] of [['', unread], [unread, '']]) {
      const row = rowWith(`<p data-box="0 0 600 20"><i ${a} data-box="0 0 600 20">wo</i><b ${b} data-box="20 0 580 20">rd</b> next</p>`);
      expect([said(row), coveredPieces(row)]).toEqual([{ 0: 'next' }, [0]]);
      document.body.innerHTML = '';
    }
    const row = rowWith(`<p data-box="0 0 600 20">今日は東<b ${unread} data-box="40 0 560 20">京</b><i data-box="50 0 550 20">です</i></p>`);
    expect([said(row), coveredPieces(row)]).toEqual([{ 0: '今日は です' }, [0]]);
  });

  test('a word less than half of which is covered is read without that part, and its piece marked', () => {
    const row = covered('<p data-box="0 0 600 20">a <b data-box="20 0 580 20">secret</b><i data-box="80 0 520 20">.</i> now</p>', (x) => x >= 80 && x < 90);
    expect([said(row), coveredPieces(row)]).toEqual([{ 0: 'a secret now' }, [0]]);
  });

  test('what stands on either side of a word’s covered part is not run together, and a part covered at its start or end leaves no space', () => {
    const cost = '<p data-box="0 0 600 20">cost 10<b data-box="70 0 530 20">.</b><i data-box="80 0 520 20">50</i> now</p>';
    expect(said(covered(cost, (x) => x >= 70 && x < 80))).toEqual({ 0: 'cost 10 50 now' });
    document.body.innerHTML = '';
    /* One gap for one covered part, however many parts are clear after it. */
    expect(said(covered('<p data-box="0 0 600 20">cost 10<b data-box="70 0 530 20">.</b><i data-box="80 0 520 20">5</i><u data-box="90 0 510 20">0</u> now</p>', (x) => x >= 70 && x < 80))).toEqual({ 0: 'cost 10 50 now' });
    document.body.innerHTML = '';
    expect(faces(covered('<p data-box="0 0 600 20"><b data-box="0 0 600 20">(</b><i data-box="10 0 590 20">word</i><b data-box="50 0 550 20">)</b></p>', (x) => x < 10 || x >= 50))[0]!.reads).toEqual(['word']);
  });

  test('nor is a word whose start or end is covered run into the one beside it with no space', () => {
    const b = (t: string, x: number) => `<b data-box="${x} 0 200 20">${t}</b>`;
    const row = (one: string, two: string, three: string, from: number) => covered(`<p data-box="0 0 600 20">${one}${b(two, one.length * 10)}<i data-box="${(one + two).length * 10} 0 200 20">${three}</i></p>`, (x) => x >= from && x < from + 10);
    expect(said(row('今日', '図', '書館へ', 20))).toEqual({ 0: '今日 書館へ' });
    document.body.innerHTML = '';
    expect(said(row('今日図書', '館', 'へ', 40))).toEqual({ 0: '今日図書 へ' });
  });

  test('a stretch with no spaces is judged by the whole of its text, and once', () => {
    /* Everything but the first word is covered: 80 px of 100. */
    const under = vi.fn((x: number) => x >= 20);
    const row = covered(line('今日は良い天気ですね'), under);
    expect([said(row), coveredPieces(row)]).toEqual([{}, [0]]);
    under.mockClear();
    faces(row);
    expect(under).toHaveBeenCalledTimes(51);
  });

  test('a cover is asked of each part of a word in its own formatting, as the engine asks it, so clear words in a stretch with no spaces are read', () => {
    /* The first text is 0 to 70 and all of it covered; the second, 70 to 90, is clear. */
    const row = covered('<p data-box="0 0 600 20">今日は東京です<b data-box="70 0 530 20">大阪</b></p>', (x) => x < 70);
    expect([said(row), coveredPieces(row)]).toEqual([{ 0: '大阪' }, [0]]);
  });

  test('a part of a word that is only decoration is not read with it, and what stands on either side of a decoration is not run together', () => {
    const star = (t: string, x: number) => `<span aria-hidden="true" data-box="${x} 0 100 20">${t}</span>`;
    expect(said(rowWith(`<p data-box="0 0 600 20">word${star('*', 40)}</p>`))).toEqual({ 0: 'word' });
    document.body.innerHTML = '';
    expect(said(rowWith(`<p data-box="0 0 600 20">東京${star('天気', 20)}<b data-box="40 0 560 20">大阪</b></p>`))).toEqual({ 0: '東京 大阪' });
  });

  test('a stretch the renderer drew as one is judged by itself where words follow it with no space', () => {
    const row = covered('<p data-box="0 0 600 20"><span data-kb-at="0" data-kb-at-end="2" data-box="0 0 600 20">天気</span><b data-box="20 0 580 20">東京大阪</b></p>', (x) => x < 20);
    expect([said(row), coveredPieces(row)]).toEqual([{ 0: '東京大阪' }, [0]]);
  });

  test('a paragraph with no spaces is judged whole, as the engine judges it, and marks every piece it is on', () => {
    const row = covered(`<p data-box="0 80 150 40">${'天気'.repeat(15)}</p>`, (_x, y) => y < 100);
    expect([said(row), coveredPieces(row)]).toEqual([{}, [0, 4]]);
  });

  test('a stretch the renderer drew as one is judged whole', () => {
    /* The unit is 0 to 100: under 60 covers more than half of it, though not of its second word (60 to 100). */
    const unit = '<p data-box="0 0 600 20"><span data-kb-at="0" data-kb-at-end="9" data-box="0 0 600 20">abcde fghi</span></p>';
    const row = covered(unit, (x) => x < 60);
    expect([said(row), coveredPieces(row)]).toEqual([{}, [0]]);
    document.body.innerHTML = '';
    expect(said(covered(unit, (x) => x < 40))).toEqual({ 0: 'abcde fghi' });
  });

  test('a cover shut under this one hides the whole row but its own', () => {
    const row = rowWith(`<div class="kb-row-under" data-box="0 0 600 300"></div>${line('beneath')}<img alt="a cat" data-box="300 100 100 100">`);
    expect([said(row), shows(row), coveredPieces(row)]).toEqual([{}, {}, [0, 6]]);
  });
});

describe('the pictures', () => {
  test('are said by name with the part of them each piece shows, in the bench’s words', () => {
    /* 300 by 300 over pieces of 150 by 100: thirds of 100 each way. */
    expect(shows(rowWith('<img alt="a map" data-box="0 0 300 300">'))).toEqual({
      0: 'the top left of a map', 1: 'the top right of a map', 4: 'the middle left of a map', 5: 'the middle right of a map', 8: 'the bottom left of a map', 9: 'the bottom right of a map',
    });
    document.body.innerHTML = '';
    expect(shows(rowWith('<img alt="a map" data-box="0 0 150 100">'))).toEqual({ 0: 'the middle of a map' });
    document.body.innerHTML = '';
    expect(shows(rowWith('<img alt="a map" data-box="0 0 450 100">'))).toEqual({ 0: 'the middle left of a map', 1: 'the middle of a map', 2: 'the middle right of a map' });
    document.body.innerHTML = '';
    expect(shows(rowWith('<img alt="a map" data-box="0 0 100 300">'))).toEqual({ 0: 'the top middle of a map', 4: 'the middle of a map', 8: 'the bottom middle of a map' });
  });

  test('need 8 px both ways in a piece, above the cut and inside the picture', () => {
    expect(Object.keys(shows(rowWith('<img alt="a" data-box="142 92 100 100">')))).toEqual(['0', '1', '4', '5']);
    document.body.innerHTML = '';
    expect(Object.keys(shows(rowWith('<img alt="a" data-box="143 93 100 100">')))).toEqual(['5']);
    document.body.innerHTML = '';
    expect(shows(rowWith('<img alt="a" data-box="0 293 100 100"><img alt="b" data-box="593 0 100 100"><img alt="c" data-box="-93 0 100 100">'))).toEqual({});
    document.body.innerHTML = '';
    expect(shows(rowWith('<img alt="a" data-box="0 292 100 100">'))).toEqual({ 8: 'the top middle of a' });
  });

  test('are named by their alt or label, and else are a picture', () => {
    const row = rowWith('<img data-box="0 0 100 80"><span role="img" aria-label="a star" data-box="150 0 100 80"></span><video data-box="300 0 100 80" aria-label="a clip"></video><video data-box="450 0 100 80"></video>');
    expect(shows(row)).toEqual({ 0: 'the middle of a picture', 1: 'the middle of a star', 2: 'the middle of a clip', 3: 'the middle of a picture' });
  });

  test('are not said where hidden from a screen reader, not drawn, or in a layer over the set', () => {
    const row = rowWith('<span aria-hidden="true"><img alt="a" data-box="0 0 100 80"></span><img alt="b" data-css="visibility: hidden" data-box="0 0 100 80"><div data-css="opacity: 0"><img alt="c" data-box="0 0 100 80"></div><img alt="d"><div class="kb-row-cover"><img alt="e" data-box="0 0 100 80"></div>');
    expect(shows(row)).toEqual({});
  });

  test('are cut to what an ancestor’s overflow lets show', () => {
    expect(shows(rowWith('<div data-css="overflow-x: hidden; overflow-y: hidden" data-box="0 0 100 80"><img alt="a" data-box="0 0 600 300"></div>'))).toEqual({ 0: 'the top left of a' });
  });

  test('a panel’s avatar is the author’s avatar, picture or initial, though the panel hides it from a screen reader', () => {
    for (const inside of ['<img src="/a.png" alt="" data-box="10 10 100 80">', 'P']) {
      document.body.innerHTML = '';
      const row = rowWith(`<div class="kb-postbit" data-box="0 0 120 300"><span class="kb-postbit-avatar" aria-hidden="true" data-box="10 10 100 80">${inside}</span></div>`);
      expect(shows(row)).toEqual({ 0: 'the middle of the author’s avatar' });
    }
  });

  test('the ORIGIN box’s byline avatar is the author’s, and a mention’s is no picture', () => {
    const row = rowWith('<p class="kb-origin-byline"><span class="kb-mini" aria-hidden="true" data-box="0 0 100 80"><img alt=""></span></p><span class="kb-mini" aria-hidden="true" data-box="150 0 100 80"><img alt="" data-box="150 0 100 80"></span>');
    expect(shows(row)).toEqual({ 0: 'the middle of the author’s avatar' });
  });

  test('covered for half of a part or more is left out and marks the piece', () => {
    /* A 6 by 6 grid over 120 by 60 samples x at 10, 30, 50, 70, 90, 110. */
    const at = (edge: number) => covered('<img alt="a" data-box="0 0 120 60">', (x) => x < edge);
    expect([Object.keys(shows(at(50))), coveredPieces(document.body.querySelector('[data-kb-post-row]')!)]).toEqual([['0'], []]);
    document.body.innerHTML = '';
    const half = at(51);
    expect([shows(half), coveredPieces(half)]).toEqual([{}, [0]]);
  });
});

describe('the panel', () => {
  test('is the pieces whose cell’s middle is over the postbit', () => {
    for (const klass of ['kb-postbit', 'kb-postbit-system', 'kb-act-postbit']) {
      document.body.innerHTML = '';
      const row = rowWith(`<div class="${klass}" data-box="0 0 76 150"></div>`);
      expect(faces(row).flatMap((f, n) => (f.panel ? [n] : [])), klass).toEqual([0]);
    }
    document.body.innerHTML = '';
    expect(faces(rowWith('<div class="kb-postbit" data-box="0 0 75 151"></div>')).some((f) => f.panel)).toBe(false);
    document.body.innerHTML = '';
    expect(faces(rowWith('<div><div class="kb-postbit" data-box="0 0 600 300"></div></div>')).some((f) => f.panel)).toBe(false);
  });
});

describe('no layout', () => {
  const blank = Array.from({ length: 12 }, () => ({ reads: [], shows: [], covered: false, panel: false }));
  test('a row of no size is blank, and each face its own', () => {
    const got = faces(rowWith(line('word'), '0 0 0 0'));
    expect(got).toEqual(blank);
    expect(got[0]!.reads).not.toBe(got[1]!.reads);
  });
  test('where a range cannot be measured every face is blank', () => {
    const row = rowWith(line('word'));
    delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    expect(faces(row)).toEqual(blank);
  });
});
