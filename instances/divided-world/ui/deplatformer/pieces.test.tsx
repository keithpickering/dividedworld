/**
 * The builder's tests of the pieces of the post (pieces.ts) on a page laid out by hand (../cut-to-pieces/layout.test.helpers.ts): 10 px a character, 20 px a line. The acceptance tests hold a page with no layout.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createCovers, registerCovers } from '../../../../engine/ui/cards/obscure.ts';
import { layOut, rowWith, takeDown } from '../cut-to-pieces/layout.test.helpers.ts';
import { piecesOf } from './pieces.ts';

beforeEach(() => layOut());
afterEach(() => takeDown());

const line = (words: string, x = 0, y = 0, w = 600) => `<p data-box="${x} ${y} ${w} 20">${words}</p>`;
/** A row holding a words box of `box` with `inside` in it. */
const post = (inside: string, box = '0 0 600 300', row = '0 0 600 600') => rowWith(`<div data-kb-words-box data-box="${box}">${inside}</div>`, row);
const said = (row: HTMLElement) => piecesOf(row).map((p) => p.said);
/** What the pieces that say anything say, by piece. */
const some = (row: HTMLElement) => Object.fromEntries(said(row).flatMap((s, n) => (s ? [[n, s]] : [])));

describe('the grid', () => {
  test('is columns about 190 px wide, at least one, and rows 0.76 of a column tall, in reading order', () => {
    expect(piecesOf(post('', '0 0 600 300')).map((p) => [p.x, p.y, p.w, p.h])).toEqual([[0, 0, 200, 152], [200, 0, 200, 152], [400, 0, 200, 152], [0, 152, 200, 152], [200, 152, 200, 152], [400, 152, 200, 152]]);
    const cols = (w: number) => piecesOf(post('', `0 0 ${w} 1`)).length;
    expect([cols(50), cols(284), cols(285), cols(760)]).toEqual([1, 1, 2, 4]);
    expect([304, 305].map((h) => piecesOf(post('', `0 0 200 ${h}`)).length)).toEqual([2, 3]);
  });

  test('is measured in the row’s own px, from the words’ box', () => {
    const row = post(line('word', 1140, 2030, 200), '1100 2030 200 100', '1000 2000 600 600');
    expect(piecesOf(row)).toEqual([{ x: 100, y: 30, w: 200, h: 152, said: 'word' }]);
  });

  test('ends a row of pieces where the post’s row ends, so none runs out of its picture', () => {
    const row = post(line('word', 0, 160, 200), '0 10 200 200', '0 0 600 210');
    expect(piecesOf(row).map((p) => [p.y, p.h, p.said])).toEqual([[10, 152, ''], [162, 48, 'word']]);
  });

  test('is there for a post with no words, which has one row of pieces', () => {
    expect(piecesOf(post('', '0 0 600 0')).map((p) => [p.w, p.h, p.said])).toEqual([[200, 152, ''], [200, 152, ''], [200, 152, '']]);
  });

  test('is one piece that says nothing where the row is laid out and its words’ box is not, since nothing of it shows', () => {
    expect(piecesOf(post('<p>not shown</p>', '0 0 0 0'))).toEqual([{ x: 0, y: 0, w: 0, h: 0, said: '' }]);
  });

  test('is never less than nothing tall, where the words’ box runs past the row', () => {
    expect(piecesOf(post('', '0 0 200 400', '0 0 600 200')).map((p) => p.h)).toEqual([152, 48, 0]);
  });

  test('is of the post’s own words’ box, under its content area', () => {
    const row = rowWith(`<div data-kb-content-area data-box="0 0 600 300"><div data-kb-words-box data-box="0 0 600 100">${line('own')}</div></div><div data-box="0 100 600 20">name</div>`);
    expect(said(row)).toEqual(['own', '', '']);
  });

  test('of a row that is turned by a fold is read flat', () => {
    const row = post(line('word'));
    row.style.transform = 'rotateX(80deg)';
    const seen: string[] = [];
    const words = row.querySelector<HTMLElement>('[data-kb-words-box]')!;
    const measure = words.getBoundingClientRect.bind(words);
    words.getBoundingClientRect = () => { seen.push(row.style.transform); return measure(); };
    expect(said(row)[0]).toBe('word');
    expect(seen).not.toContain('rotateX(80deg)');
    expect(row.style.transform).toBe('rotateX(80deg)');
  });
});

describe('the words', () => {
  test('go whole to the piece their middle is in, in reading order, joined by single spaces', () => {
    /* Three columns of 200: "abcdef" from 170 has its middle at 200, in the second. */
    expect(some(post(line('alpha  beta') + line('gamma', 0, 40) + line('abcdef', 170, 160, 200) + line('abcdef', 169, 320, 200), '0 0 600 400'))).toEqual({ 0: 'alpha beta gamma', 4: 'abcdef', 6: 'abcdef' });
  });

  test('outside the words’ box are not read', () => {
    const row = rowWith(`<p data-box="0 0 600 20">name</p><div data-kb-words-box data-box="0 100 600 100">${line('mine', 0, 100)}</div>`);
    expect(said(row).filter(Boolean)).toEqual(['mine']);
  });

  test('are left out where half covered or more by another effect, and read where less', () => {
    const covered = (under: (x: number) => boolean) => {
      const row = post(line('abcdefgh') + line('clear', 300, 40));
      const covers = createCovers();
      covers.set('ink', { at: under, version: 0 });
      registerCovers(row.querySelector('[data-kb-words-box]')!, covers);
      return said(row).filter(Boolean);
    };
    expect(covered((x) => x < 39)).toEqual(['abcdefgh', 'clear']);
    expect(covered((x) => x < 41)).toEqual(['clear']);
  });

  test('are left out where the page marks them unread, hides them, clips them or shuts them in a spoiler, and under another shut cover', () => {
    const inside = '<p data-box="0 0 600 20"><span data-kb-unread data-box="0 0 600 20">unread</span></p>' + '<p data-css="visibility: hidden" data-box="0 20 600 20">hidden</p>' + '<div data-css="overflow-y: hidden" data-box="0 40 600 10"><p data-box="0 60 600 20">clipped</p></div>'
      + '<p data-css="clip-path: inset(50%)" data-box="0 80 600 20">offscreen</p>' + '<span aria-hidden="true" data-box="0 100 600 20">decor</span>' + '<details data-box="0 120 600 60"><summary data-box="0 120 600 20">title</summary><p data-box="0 140 600 20">shut</p></details>';
    expect(some(post(inside))).toEqual({ 0: 'title' });
    document.body.innerHTML = '';
    const under = rowWith(`<div class="kb-row-under"></div><div data-kb-words-box data-box="0 0 600 100">${line('beneath')}</div>`);
    expect(said(under)).toEqual(['', '', '']);
  });

  test('of a script written with no spaces go each to its own piece and are joined as written', () => {
    const words = '今日は良い天気ですね。明日も良い天気です。';
    const got = some(post(`<p data-box="0 140 150 40">${words}</p>`, '0 0 200 300'));
    expect(Object.keys(got)).toEqual(['0', '1']);
    expect(got[0]! + got[1]!).toBe(words);
  });
});

describe('a page that lays nothing out', () => {
  const bare = (inside: string) => post(inside, '0 0 0 0', '0 0 0 0');

  test('leaves out what is unread, shut or not displayed', () => {
    expect(said(bare('<p><span data-kb-unread>unread</span> here</p><details><summary>title</summary><p>shut</p></details><p data-css="display: none">gone</p><div class="kb-row-cover"><p>cover</p></div>'))).toEqual(['here title']);
  });

  test('parts a long run written with no spaces between its words, and counts characters as read', () => {
    const got = said(bare(`<p>${'天気'.repeat(60)}</p>`));
    expect(got).toEqual(['天気'.repeat(44), '天気'.repeat(16)]);
    document.body.innerHTML = '';
    expect(said(bare(`<p>${'😀'.repeat(44)} ${'😀'.repeat(43)}</p>`))).toHaveLength(1);
  });

  test('is a row with no width, or no height', () => {
    expect([said(post('<p>word</p>', '0 0 0 9', '0 0 0 9')), said(post('<p>word</p>', '0 0 9 0', '0 0 9 0'))]).toEqual([['word'], ['word']]);
  });

  test('is a row with a size whose words’ box cannot be measured, as where a range has no rects', () => {
    const row = post(line('word'));
    delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    expect(piecesOf(row)).toEqual([{ x: 0, y: 0, w: 0, h: 0, said: 'word' }]);
  });
});
