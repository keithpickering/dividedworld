/**
 * The builder's tests of the words of a row (row-words.ts) on a page laid out by hand (cut-to-pieces/layout.test.helpers.ts): 10 px a character, 20 px a line. What Cut to Pieces makes of them is held by its
 * faces.test.tsx, and what Deplatformer does by its pieces.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCovers, registerCovers } from '../../../engine/ui/cards/obscure.ts';
import { layOut, rowWith, takeDown } from './cut-to-pieces/layout.test.helpers.ts';
import { linesOf, sightOf, unplacedWords, wordsIn, writtenWords } from './row-words.ts';

beforeEach(() => layOut());
afterEach(() => takeDown());

const AREA = { left: 0, top: 0, wide: 600, tall: 300 };
const line = (words: string, x = 0, y = 0, w = 600) => `<p data-box="${x} ${y} ${w} 20">${words}</p>`;
const words = (row: HTMLElement, area = AREA) => wordsIn(row, area, sightOf(row));
const texts = (row: HTMLElement, area = AREA) => words(row, area).map((w) => w.text);

describe('wordsIn', () => {
  test('gives each word’s middle from the area’s top left, and its line’s height, of those inside the area only', () => {
    const row = rowWith(line('ab cd', 100, 50) + line('left', 40, 50) + line('right', 700, 50) + line('above', 100, 0) + line('below', 100, 350));
    expect(words(row, { left: 100, top: 40, wide: 500, tall: 300 }).map(({ text, x, y, h }) => [text, x, y, h])).toEqual([['ab', 10, 20, 20], ['cd', 40, 20, 20]]);
  });

  test('leaves out what is not drawn and what an ancestor clips away', () => {
    const row = rowWith('<p data-css="visibility: hidden" data-box="0 0 600 20">a</p><div data-css="opacity: 0" data-box="0 20 600 20"><p data-box="0 20 600 20">b</p></div><p data-css="clip-path: inset(50%)" data-box="0 40 600 20">c</p>'
      + '<p data-css="clip: rect(0px, 0px, 0px, 0px)" data-box="0 60 600 20">d</p><h2 data-css="overflow-x: hidden" data-box="0 80 1 1">e</h2><div data-css="overflow-y: hidden" data-box="0 100 600 10"><p data-box="0 130 600 20">f</p></div>'
      + '<div data-css="overflow-x: hidden" data-box="0 160 5 20"><p data-box="0 160 600 20">gggg</p></div>' + line('shown', 0, 200));
    expect(texts(row)).toEqual(['shown']);
  });

  test('leaves out a word in a box of a pixel that hides what runs past it, though its middle is in the box', () => {
    const row = rowWith('<p data-css="overflow-x: hidden" data-box="0 0 1 1"><span data-box="-5 -10 20 20">a</span></p>' + line('b', 0, 40));
    expect(texts(row)).toEqual(['b']);
  });

  test('says of a word whether any of it is covered, and reads none of it from half', () => {
    const row = rowWith(`<div data-kb-words-box>${line('abcdefgh')}${line('<b data-box="0 20 20 20">ij</b><i data-kb-unread data-box="20 20 580 20">k</i>', 0, 20)}${line('<span data-kb-unread data-box="0 40 600 20">lm</span>', 0, 40)}</div>`);
    const covers = createCovers();
    covers.set('ink', { at: (x, y) => y < 20 && x < 41, version: 0 });
    registerCovers(row.querySelector('[data-kb-words-box]')!, covers);
    expect(words(row).map((w) => [w.text, w.covered])).toEqual([['', true], ['ij', true], ['', true]]);
  });

  test('judges a cover by `reading`, and a stretch drawn as one as a whole', () => {
    const row = rowWith(`<div data-kb-words-box><p data-box="0 0 600 20"><span data-kb-at="0" data-kb-at-end="9" data-box="0 0 600 20">abcde fghi</span></p></div>`);
    const covers = createCovers();
    covers.set('ink', { at: () => false, reading: (x) => x < 60, version: 0 });
    registerCovers(row.querySelector('[data-kb-words-box]')!, covers);
    expect(texts(row)).toEqual(['', '']);
  });

  test('has everything behind under another shut cover, but the cover’s own', () => {
    const row = rowWith(`<div class="kb-row-under" data-box="0 0 600 20"><p data-box="0 100 600 20">its</p></div>${line('beneath')}`);
    expect(words(row).map((w) => [w.text, w.covered])).toEqual([['its', false], ['', true]]);
  });
});

describe('writtenWords', () => {
  const written = (inside: string, how?: Parameters<typeof writtenWords>[2]) => {
    const got: string[] = [];
    writtenWords(rowWith(inside), (parts) => got.push(parts.map((p) => p.node.data.slice(p.start, p.end)).join('')), how);
    return got;
  };

  test('goes across inline boxes and is parted by a space, a break, a picture and a block', () => {
    expect(written('<p>a<b>b</b> c<br>d<img>e</p><div>f</div>g<span data-css="display: contents">h</span>')).toEqual(['ab', 'c', 'd', 'e', 'f', 'gh']);
  });

  test('passes by what is over the row, what is skipped, what is not displayed and a shut spoiler’s inside', () => {
    expect(written('<p class="no">a</p><svg><text>b</text></svg><div class="kb-row-cover">c</div><p data-css="display: none">d</p><details><summary>e</summary>f<p>g</p></details><span data-kb-measure="skip">h</span> i', { skip: '.no' })).toEqual(['e', 'i']);
  });

  test('takes nothing that starts at or under `below`, and measures nothing without it', () => {
    const inside = line('over') + line('under', 0, 100) + '<div data-box="0 100 600 20"><p data-box="0 0 600 20">inside</p></div>';
    expect(written(inside, { below: 100 })).toEqual(['over']);
    document.body.innerHTML = '';
    const measured = vi.spyOn(Range.prototype, 'getClientRects' as never);
    expect(written(inside)).toEqual(['over', 'under', 'inside']);
    expect(measured).not.toHaveBeenCalled();
  });
});

describe('linesOf', () => {
  const word = (text: string, y: number, run = {}) => ({ x: 0, y, h: 20, text, covered: false, run });

  test('puts words within half a line of each other on one line, down the page, and joins a run with no space', () => {
    const run = {};
    expect(linesOf([word('c', 40), word('a', 0), word('b', 10), word('', 90), word('d', 51, run), word('e', 51, run), word('f', 51)])).toEqual(['a b', 'c', 'de f']);
  });
});

describe('unplacedWords', () => {
  test('keeps a word of any other script whole, whatever a dictionary parts it at', () => {
    expect(unplacedWords(rowWith('<p>well-known, 3.5km/h</p>'), '.no').map((w) => w.text)).toEqual(['well-known,', '3.5km/h']);
  });

  test('gives the words a run each, and the words of a script written with no spaces one', () => {
    const got = unplacedWords(rowWith('<p>ab cd 天気東京 <span class="no">no</span></p>'), '.no');
    expect(got.map((w) => w.text)).toEqual(['ab', 'cd', '天気', '東京']);
    expect([got[0]!.run === got[1]!.run, got[2]!.run === got[3]!.run, got[1]!.run === got[2]!.run]).toEqual([false, true, false]);
  });
});
