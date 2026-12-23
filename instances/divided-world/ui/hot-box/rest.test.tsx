/**
 * Where Hot Box's released sweep rests (rest.ts), read directly: the character offsets a line's words are kept as when the line is made of several text nodes, the range read back from those
 * offsets at the ends of a node, the fallback to the px at the release when a part's text is no longer the length it was, and how far from the clearing a word is looked for (`NEAR_PX`).
 *
 * jsdom lays nothing out, so a range's boxes are stubbed: each text node a range reaches gives one box, the box of the nearest element with `data-top` (its `data-left` and `data-width` too, 0 and
 * 100 by default), 20 px tall, in the page's px. The smoke's box stands at (0, 100) of the page, so a box's px are the page's less 100 down.
 */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { NEAR_PX, bandsOf, lineOn, marksOn, pointFrom, pointOf, pointOn, rectsOf, wordsIn, wordsOn, type RestLine } from './rest.ts';

const real = Range.prototype.getClientRects;
let box: HTMLElement;
let root: HTMLElement;

/** The box of the element a text node is in, as the stub lays it out. */
function boxOf(n: Text): DOMRect | null {
  const el = n.parentElement?.closest('[data-top]');
  if (!el) return null;
  const top = Number(el.getAttribute('data-top')), left = Number(el.getAttribute('data-left') ?? 0), width = Number(el.getAttribute('data-width') ?? 100);
  return { left, top, width, height: 20, right: left + width, bottom: top + 20, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

beforeEach(() => {
  Range.prototype.getClientRects = function (this: Range) {
    const out: DOMRect[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      if (this.collapsed || !this.intersectsNode(n) || (n === this.endContainer && this.endOffset === 0) || (n === this.startContainer && this.startOffset >= n.data.length)) continue;
      const r = boxOf(n);
      if (r) out.push(r);
    }
    return out as unknown as DOMRectList;
  } as typeof real;
  box = document.createElement('div');
  box.getBoundingClientRect = () => ({ left: 0, top: 100, width: 800, height: 600, right: 800, bottom: 700, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect;
  root = document.createElement('div');
  box.append(root);
  document.body.append(box);
});

afterEach(() => {
  Range.prototype.getClientRects = real;
  box.remove();
});

describe('a line of several text nodes', () => {
  test('is kept as offsets into the part\'s whole text, from its first word\'s start to its last one\'s end', () => {
    /* Text nodes: "Up here. " (9), "alpha beta" (10), " gamma " (7), "delta" (5), " Down there." (12): the line is the middle three. */
    root.innerHTML = '<span data-top="150">Up here. </span><span data-top="200"><b>alpha beta</b> gamma <i>delta</i></span><span data-top="250"> Down there.</span>';
    const words = wordsOn([root], box, { top: 95, bottom: 125 });
    expect(words).toEqual([{ root: 0, start: 9, end: 31, len: 43 }]);
    expect(root.textContent!.slice(9, 31)).toBe('alpha beta gamma delta');
    /* Read back, the line is the middle span's box alone, in the box's px. */
    expect(bandsOf({ px: { top: 0, bottom: 1 }, words }, [root], box)).toEqual([{ top: 100, bottom: 120 }]);
  });

  test('gives one set of words for each part that has any on the line, and none for one that has not', () => {
    const other = document.createElement('div');
    other.innerHTML = '<span data-top="400">Elsewhere.</span>';
    box.append(other);
    root.innerHTML = '<span data-top="200">On the line.</span>';
    expect(wordsOn([other, root], box, { top: 95, bottom: 125 })).toEqual([{ root: 1, start: 0, end: 12, len: 12 }]);
  });

  test('a word is on the line by the middle of its box: one reaching into the band from above is not', () => {
    root.innerHTML = '<span data-top="185">Above.</span><span data-top="200">Here.</span>';
    /* The first word's box is 85 to 105 of the box, its middle at 95, just outside a band from 96. */
    expect(wordsIn(marksOn([root], box, 96, 125), { top: 96, bottom: 125 })).toEqual([{ root: 0, start: 6, end: 11, len: 11 }]);
  });

  test('what a held sweep takes of a line is its words and the words near it, with their boxes', () => {
    root.innerHTML = '<span data-top="200">Here.</span><span data-top="300">Near.</span><span data-top="500">Far.</span>';
    const got = lineOn([root], box, { top: 95, bottom: 125 });
    expect(got.words).toEqual([{ root: 0, start: 0, end: 5, len: 14 }]);
    expect(got.near.map((m) => [m.start, m.top])).toEqual([[0, 100], [5, 200]]);
  });
});

describe('the range read back from offsets (rectsOf)', () => {
  test('words that end at the end of a text node take nothing of the next node', () => {
    root.innerHTML = '<span data-top="200">alpha</span><span data-top="300">beta</span>';
    const r = rectsOf(root, { root: 0, start: 0, end: 5, len: 9 })!;
    expect(r.map((b) => b.top)).toEqual([200]);
  });

  test('words that start at the start of a text node take nothing of the node before', () => {
    root.innerHTML = '<span data-top="200">alpha</span><span data-top="300">beta</span>';
    const r = rectsOf(root, { root: 0, start: 5, end: 9, len: 9 })!;
    expect(r.map((b) => b.top)).toEqual([300]);
  });

  test('words that run to the end of the part\'s text reach its last node', () => {
    root.innerHTML = '<span data-top="200">alpha </span><span data-top="300">beta</span>';
    const r = rectsOf(root, { root: 0, start: 0, end: 10, len: 10 })!;
    expect(r.map((b) => b.top)).toEqual([200, 300]);
  });

  test('a line visually hidden (the way line) is not counted in the offsets', () => {
    root.innerHTML = '<p class="kb-visually-hidden">The way.</p><span data-top="200">alpha</span>';
    expect(wordsOn([root], box, { top: 95, bottom: 125 })).toEqual([{ root: 0, start: 0, end: 5, len: 5 }]);
  });
});

describe('a part whose text has changed', () => {
  test('keeps the band at its px at the release, and the clearing at its px', () => {
    root.innerHTML = '<span data-top="200">alpha beta</span>';
    const line: RestLine = { px: { top: 90, bottom: 130 }, words: wordsOn([root], box, { top: 95, bottom: 125 }) };
    const point = pointOn([root], box, { x: 50, y: 110 });
    expect(point.word).not.toBeNull();
    root.innerHTML = '<span data-top="400">alpha beta gamma</span>';
    expect(rectsOf(root, line.words[0]!)).toBeNull();
    expect(bandsOf(line, [root], box)).toEqual([{ top: 90, bottom: 130 }]);
    expect(pointOf(point, [root], box)).toEqual({ x: 50, y: 110 });
  });

  test('the same text redrawn as other nodes is found again where it stands now', () => {
    root.innerHTML = '<span data-top="200">alpha beta</span>';
    const line: RestLine = { px: { top: 90, bottom: 130 }, words: wordsOn([root], box, { top: 95, bottom: 125 }) };
    root.innerHTML = '<span data-top="400">alpha </span><span data-top="420">beta</span>';
    expect(bandsOf(line, [root], box)).toEqual([{ top: 300, bottom: 340 }]);
  });
});

describe('the word the clearing is held by', () => {
  test('is the nearest within NEAR_PX, and none farther', () => {
    /* A word's box from x 0 to 100: a point NEAR_PX to its right finds it, one px farther finds none. */
    root.innerHTML = '<span data-top="200" data-width="100">alpha</span>';
    expect(pointOn([root], box, { x: 100 + NEAR_PX, y: 110 }).word).toEqual({ root: 0, start: 0, end: 5, len: 5, dx: 100 + NEAR_PX, dy: 10 });
    expect(pointOn([root], box, { x: 101 + NEAR_PX, y: 110 }).word).toBeNull();
    /* Below it too: its box ends at 120 of the box. */
    expect(pointOn([root], box, { x: 50, y: 120 + NEAR_PX }).word).not.toBeNull();
    expect(pointOn([root], box, { x: 50, y: 121 + NEAR_PX }).word).toBeNull();
  });

  test('is the nearer of two, and the clearing keeps its offset from it when it moves', () => {
    root.innerHTML = '<span data-top="200" data-width="100">alpha </span><span data-top="200" data-left="300" data-width="100">beta</span>';
    const p = pointOn([root], box, { x: 280, y: 110 });
    expect(p.word).toMatchObject({ start: 6, end: 10, dx: -20, dy: 10 });
    root.innerHTML = '<span data-top="200" data-width="100">alpha </span><span data-top="400" data-left="300" data-width="100">beta</span>';
    expect(pointOf(p, [root], box)).toEqual({ x: 280, y: 310 });
  });

  test('is read from boxes taken earlier, with no measuring now (pointFrom)', () => {
    const marks = [{ root: 0, start: 0, end: 5, len: 9, left: 0, top: 100, right: 100, bottom: 120 }, { root: 0, start: 6, end: 9, len: 9, left: 300, top: 100, right: 400, bottom: 120 }];
    expect(pointFrom(marks, { x: 120, y: 110 }).word).toMatchObject({ start: 0, dx: 120, dy: 10 });
    expect(pointFrom(marks, { x: 100, y: 110 + 20 + NEAR_PX + 1 }).word).toBeNull();
  });
});

/* A post opened from a fold is first measured while the fold swings its row, nearly edge on (thread/fold.tsx): the words are read with the row laid flat, as the smoke's box is (#2437). */
test('in a row a fold is turning, a line and the clearing are taken and found again where they stand at rest', () => {
  root.innerHTML = '<span data-top="150">Up here. </span><span data-top="300">The resting line</span>';
  const row = document.createElement('div');
  row.setAttribute('data-kb-post-row', '');
  row.append(box);
  document.body.append(row);
  const rest = lineOn([root], box, { top: 195, bottom: 225 });
  const at = pointFrom(rest.near, { x: 50, y: 210 });
  const flat = Range.prototype.getClientRects;
  Range.prototype.getClientRects = function (this: Range) {
    const high = row.style.transform === 'none' ? 1 : 0.05;
    return Array.from(flat.call(this), (r) => ({ ...r, left: r.left, right: r.right, width: r.width, top: 100 + (r.top - 100) * high, bottom: 100 + (r.bottom - 100) * high, height: r.height * high })) as unknown as DOMRectList;
  };
  row.style.transform = 'rotateX(-87deg)';
  try {
    expect(lineOn([root], box, { top: 195, bottom: 225 })).toEqual(rest);
    expect(bandsOf({ px: { top: 0, bottom: 1 }, words: rest.words }, [root], box)).toEqual([{ top: 200, bottom: 220 }]);
    expect(pointOf(at, [root], box)).toEqual({ x: 50, y: 210 });
    expect(row.style.transform).toBe('rotateX(-87deg)');
  } finally { row.remove(); }
});

test('a browser that measures no range finds no words on a line, and keeps the line where it was', () => {
  root.innerHTML = '<span data-top="300">The resting line</span>';
  (Range.prototype as { getClientRects?: unknown }).getClientRects = undefined;
  expect(marksOn([root], box, 0, 600)).toEqual([]);
  expect(bandsOf({ px: { top: 200, bottom: 220 }, words: [{ root: 0, start: 0, end: 16, len: 16 }] }, [root], box)).toEqual([{ top: 200, bottom: 220 }]);
});
