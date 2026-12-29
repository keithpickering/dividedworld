/**
 * Cut to Pieces, Task 4: the cover. The page lays nothing out and has no IntersectionObserver, so the picture is taken as 600 by 300, the post as near and on the screen, and there is
 * no cut; every piece's face is blank. A piece n belongs at spot n. Each case has a play of its own, since what a reader keeps is also held in the page's memory.
 */
import { act, cleanup, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CoverProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { CutToPiecesCover } from './Cover.tsx';
import { deal, drop, gridFor, heapOf, parseKept, type Count, type Kept } from './puzzle.ts';
import { opening, press, START, type Face, type Key, type Walk } from './words.ts';

const PICTURE = { w: 600, h: 300 };
const BLANK: Face = { reads: [], shows: [], covered: false, panel: false };
const DOM_KEY: Record<Key, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', go: 'Enter', back: 'Escape' };

let plays = 0;
const freshId = () => `cut-cover-${++plays}`;
const tick = (ms = 50) => { act(() => { vi.advanceTimersByTime(ms); }); };

interface Over { readonly id?: string; readonly config?: Record<string, unknown>; readonly released?: boolean; readonly moment?: boolean; readonly release?: NonNullable<CoverProps['release']> }
function mount(over: Over = {}) {
  const id = over.id ?? freshId();
  const play: CardPlay = { id, card: 'cut-to-pieces', layer: 1, caster: 'c1', message: '', config: over.config ?? { pieces: 12 }, playedAt: '2026-12-28T10:00:00.000Z', post: 'p1' };
  const cover = { shut: 1, total: 1, open: vi.fn(), encore: vi.fn() } satisfies RowCover;
  const release = vi.fn<NonNullable<CoverProps['release']>>(over.release ?? (async (p) => ({ ok: true as const, value: { play: p, releasedAt: '2026-12-28T10:01:00.000Z' } })));
  const settling = vi.fn<(busy: boolean) => void>();
  const view = renderInWorld(
    <div className="kb-act-grid" data-kb-post-row="">
      <p>The words of the post</p>
      <div className="kb-row-cover">
        <CutToPiecesCover plays={[play]} cover={cover} post="p1" released={new Set(over.released ? [id] : [])} release={release} settling={settling} {...(over.moment ? { moment: true } : {})} />
      </div>
    </div>,
  );
  tick();
  const host = view.container.querySelector<HTMLElement>('.kb-row-cover')!;
  return { ...view, id, cover, release, settling, host };
}
type Mounted = ReturnType<typeof mount>;

const keyOf = (id: string) => `kb-reader:${id}`;
const raw = (id: string) => localStorage.getItem(keyOf(id));
const stored = (id: string) => JSON.parse(raw(id) ?? 'null') as Kept | null;
const keep = (id: string, kept: unknown) => localStorage.setItem(keyOf(id), typeof kept === 'string' ? kept : JSON.stringify(kept));
/** A deal of the test's own for this count, with the given pieces already in place. */
function dealt(count: Count, inPlace: readonly number[] = []): Kept {
  let s = 7;
  const kept = deal(PICTURE, count, () => (s = (s * 16807) % 2147483647) / 2147483647);
  return { ...kept, at: kept.at.map((a, i) => (inPlace.includes(i) ? null : a)) };
}
const everyPiece = (count: number) => Array.from({ length: count }, (_, i) => i);

const app = (m: Mounted) => within(m.host).getByRole('application', { name: 'This post, in pieces' });
const said = (m: Mounted) => within(m.host).getByRole('status').textContent ?? '';
const button = (m: Mounted, name: string) => within(m.host).getByRole('button', { name });
const solveByWords = (m: Mounted) => button(m, 'Solve by words');
const group = (m: Mounted) => within(m.host).queryByRole('group', { name: 'Solve by words' });
const pieces = (m: Mounted) => [...m.host.querySelectorAll<HTMLElement>('[data-dw-piece]')];
const inPlace = (m: Mounted) => pieces(m).filter((p) => p.getAttribute('data-in') === 'true').map((p) => Number(p.getAttribute('data-dw-piece'))).sort((a, b) => a - b);
const counter = (m: Mounted, n: number, of: number) => expect(m.host.textContent).toMatch(new RegExp(`(?<!\\d)${n} of ${of} in place`));
const tap = (m: Mounted, key: string, init: Record<string, unknown> = {}) => {
  let free = true;
  act(() => { free = fireEvent.keyDown(app(m), { key, ...init }); });
  tick();
  return free;
};
/** Everything that changes in the status from here on: `count()` is how many changes so far. */
function watchStatus(m: Mounted) {
  const seen: MutationRecord[] = [];
  const watch = new MutationObserver((records) => { seen.push(...records); });
  watch.observe(within(m.host).getByRole('status'), { childList: true, characterData: true, subtree: true });
  return { count: () => { seen.push(...watch.takeRecords()); return seen.length; } };
}
const click = (m: Mounted, name: string) => { act(() => { fireEvent.click(button(m, name)); }); tick(); };

/** Plays the puzzle beside `press`: every key or button pressed must leave the status saying what `press` says. */
function walker(m: Mounted) {
  expect(stored(m.id), 'the deal is kept from the first draw').not.toBeNull();
  let kept = stored(m.id)!;
  let walk: Walk = START;
  const faces = kept.at.map(() => BLANK);
  const run = (key: Key, how: () => void) => {
    const r = press(kept, walk, key, faces);
    how();
    expect(said(m), `after ${key}`).toBe(r.said);
    kept = r.kept;
    walk = r.walk;
    return r;
  };
  const self = {
    get kept() { return kept; },
    get walk() { return walk; },
    same: run,
    key: (key: Key, dom = DOM_KEY[key]) => run(key, () => { tap(m, dom); }),
    button: (key: Key, name: string) => run(key, () => { click(m, name); }),
    /** Picks the piece the reader is on (or the heap's first) up, leaving it held. */
    lift() {
      if (walk.at === null || kept.at[walk.at] === null) self.key('right');
      const n = walk.at!;
      expect(self.key('go').did).toBe('lifted');
      return n;
    },
    carryTo(spot: number) {
      const { cols } = kept;
      while (walk.spot! % cols < spot % cols) self.key('right');
      while (walk.spot! % cols > spot % cols) self.key('left');
      while (Math.floor(walk.spot! / cols) < Math.floor(spot / cols)) self.key('down');
      while (Math.floor(walk.spot! / cols) > Math.floor(spot / cols)) self.key('up');
    },
    /** Puts one more piece in its place, by keys; gives the piece. */
    place() {
      const n = self.lift();
      self.carryTo(n);
      expect(['clicked', 'solved']).toContain(self.key('go').did);
      return n;
    },
    solve() {
      while (kept.at.some((a) => a !== null)) self.place();
    },
  };
  return self;
}

/** Solves by what the screen says alone, for a cover that keeps nothing: each piece is tried on each spot until it clicks in. */
function solveByEar(m: Mounted, count: Count, filled: Set<number>, stopWithLoose = 0) {
  const { cols } = gridFor(PICTURE, count);
  tap(m, 'ArrowRight');
  while (count - filled.size > stopWithLoose) {
    let clicked = false;
    for (let target = 0; target < count && !clicked; target++) {
      if (filled.has(target)) continue;
      tap(m, 'Enter');
      if (!said(m).startsWith('Picked up.')) tap(m, 'Enter');
      const where = /Row (\d+), column (\d+)\./.exec(said(m));
      expect(where, said(m)).not.toBeNull();
      let row = Number(where![1]) - 1, col = Number(where![2]) - 1;
      const [toRow, toCol] = [Math.floor(target / cols), target % cols];
      for (; col < toCol; col++) tap(m, 'ArrowRight');
      for (; col > toCol; col--) tap(m, 'ArrowLeft');
      for (; row < toRow; row++) tap(m, 'ArrowDown');
      for (; row > toRow; row--) tap(m, 'ArrowUp');
      tap(m, 'Enter');
      if (said(m).startsWith('It clicks in.')) { clicked = true; filled.add(target); }
      else expect(said(m)).toContain('It does not fit, and drops back in the heap.');
    }
    expect(clicked, 'the piece fits somewhere').toBe(true);
  }
}

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('what is on the screen', () => {
  for (const count of [12, 24, 48] as const) {
    test(`${count} pieces: an application with one element a piece, hidden from a screen reader, none in place, and the count in words`, () => {
      const m = mount({ config: { pieces: count } });
      const all = pieces(m);
      expect(all.map((p) => Number(p.getAttribute('data-dw-piece'))).sort((a, b) => a - b)).toEqual(everyPiece(count));
      for (const p of all) {
        expect(app(m).contains(p)).toBe(true);
        expect(p.getAttribute('data-in')).toBe('false');
        expect(p.closest('[aria-hidden="true"]')).not.toBeNull();
      }
      counter(m, 0, count);
      expect(within(m.host).getAllByRole('status')).toHaveLength(1);
    });
  }

  for (const [what, config] of [['no pieces', {}], ['13 pieces', { pieces: 13 }], ['100 pieces', { pieces: 100 }], ['the word 24', { pieces: '24' }], ['null', { pieces: null }]] as const) {
    test(`a play configured with ${what} is read as 12`, () => {
      const m = mount({ config });
      expect(pieces(m)).toHaveLength(12);
      counter(m, 0, 12);
      expect(parseKept(stored(m.id), 12)).not.toBeNull();
    });
  }

  test('the application takes focus', () => {
    const m = mount();
    act(() => { app(m).focus(); });
    expect(document.activeElement).toBe(app(m));
  });

  test('"Solve by words" opens a group of the seven buttons, and pressed again the group goes', () => {
    const m = mount();
    expect(solveByWords(m).getAttribute('aria-expanded')).toBe('false');
    expect(group(m)).toBeNull();
    click(m, 'Solve by words');
    expect(solveByWords(m).getAttribute('aria-expanded')).toBe('true');
    const g = group(m)!;
    expect(g).not.toBeNull();
    for (const name of ['Left', 'Up', 'Down', 'Right', 'Pick up', 'Put back', 'Say again']) expect(within(g).getByRole('button', { name })).toBeInTheDocument();
    click(m, 'Solve by words');
    expect(solveByWords(m).getAttribute('aria-expanded')).toBe('false');
    expect(group(m)).toBeNull();
  });

  for (const [name, key, dom] of [['ArrowLeft', 'left', 'ArrowLeft'], ['ArrowRight', 'right', 'ArrowRight'], ['ArrowUp', 'up', 'ArrowUp'], ['ArrowDown', 'down', 'ArrowDown'], ['Enter', 'go', 'Enter'], ['Space', 'go', ' ']] as const) {
    test(`${name} opens the group where it is shut, and does what it does besides`, () => {
      const m = mount();
      const w = walker(m);
      w.key(key, dom);
      expect(solveByWords(m).getAttribute('aria-expanded')).toBe('true');
      expect(group(m)).not.toBeNull();
      click(m, 'Solve by words');
      expect(group(m)).toBeNull();
      w.key(key, dom);
      expect(solveByWords(m).getAttribute('aria-expanded')).toBe('true');
      expect(group(m)).not.toBeNull();
      w.key(key, dom);
      expect(group(m), 'an open group stays open').not.toBeNull();
    });
  }
});

const focus = (m: Mounted) => { act(() => { app(m).focus(); }); tick(); };

describe('what is said before anything is said', () => {
  test('the status is empty until the application takes focus, and then holds the opening of what is kept', () => {
    const id = freshId();
    keep(id, dealt(24, [0, 3, 9]));
    const m = mount({ id, config: { pieces: 24 } });
    tick(5000);
    expect(said(m)).toBe('');
    focus(m);
    expect(said(m)).toBe(opening(stored(id)!));
    expect(said(m)).toContain('3 are in place.');
  });

  test('or until the group first opens', () => {
    const m = mount();
    expect(said(m)).toBe('');
    click(m, 'Solve by words');
    expect(said(m)).toBe(opening(stored(m.id)!));
  });

  test('the opening is said the first time only', () => {
    const m = mount();
    focus(m);
    expect(said(m)).toBe(opening(stored(m.id)!));
    tap(m, 'ArrowRight');
    const words = said(m);
    expect(words).toMatch(/^Piece 1 of 12\. /);
    act(() => { app(m).blur(); });
    focus(m);
    expect(said(m)).toBe(words);
    click(m, 'Solve by words');
    click(m, 'Solve by words');
    expect(said(m)).toBe(words);
  });

  for (const how of ['r', 'Say again'] as const) {
    test(`${how} says the opening again where nothing has been said since`, () => {
      const m = mount();
      focus(m);
      click(m, 'Solve by words');
      const words = opening(stored(m.id)!);
      expect(said(m)).toBe(words);
      const watch = watchStatus(m);
      act(() => { if (how === 'r') fireEvent.keyDown(app(m), { key: 'r' }); else fireEvent.click(button(m, 'Say again')); });
      tick(1000);
      expect(watch.count()).toBeGreaterThan(0);
      expect(said(m)).toBe(words);
    });
  }
});

describe('keys', () => {
  test('the arrows, with none held, walk the heap, and the status holds what press says', () => {
    const m = mount({ config: { pieces: 24 } });
    const w = walker(m);
    for (const key of ['right', 'right', 'left', 'left', 'left', 'down', 'down', 'down', 'up', 'right'] as const) w.key(key);
    expect(said(m)).toMatch(/^Piece \d+ of 24\. /);
  });

  test('Enter picks up, the arrows carry it to the border and no further, and Escape puts it back', () => {
    const m = mount();
    const w = walker(m);
    const before = stored(m.id);
    w.lift();
    for (let i = 0; i < 5; i++) w.key('left');
    expect(said(m)).toBe('That is the edge of the post.');
    for (let i = 0; i < 5; i++) w.key('up');
    expect(said(m)).toBe('That is the edge of the post.');
    for (let i = 0; i < 5; i++) w.key('right');
    for (let i = 0; i < 5; i++) w.key('down');
    expect(said(m)).toBe('That is the edge of the post.');
    w.key('back');
    expect(said(m)).toMatch(/^Put back\. /);
    expect(stored(m.id)).toEqual(before);
  });

  test('Space picks up and drops as Enter does', () => {
    const m = mount();
    const w = walker(m);
    w.key('right');
    const n = w.walk.at!;
    w.key('go', ' ');
    w.carryTo(n);
    expect(w.key('go', ' ').did).toBe('clicked');
    expect(inPlace(m)).toEqual([n]);
  });

  test('a piece dropped on any other spot goes back where it lay, and nothing is put in place', () => {
    const m = mount();
    const w = walker(m);
    const before = stored(m.id);
    const n = w.lift();
    w.carryTo((n + 1) % 12);
    expect(w.key('go').did).toBe('dropped');
    expect(said(m)).toMatch(/^It does not fit, and drops back in the heap\. /);
    expect(inPlace(m)).toEqual([]);
    counter(m, 0, 12);
    expect(stored(m.id)).toEqual(before);
  });

  test('r says the last words again: the status is emptied and filled', () => {
    const m = mount();
    tap(m, 'ArrowRight');
    const words = said(m);
    expect(words).toMatch(/^Piece 1 of 12\. /);
    const watch = watchStatus(m);
    act(() => { fireEvent.keyDown(app(m), { key: 'r' }); });
    tick(1000);
    expect(watch.count()).toBeGreaterThan(0);
    expect(said(m)).toBe(words);
  });

  test('a key that does something is prevented', () => {
    const m = mount();
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'r', 'Enter', 'ArrowRight', 'Escape', ' ']) expect(tap(m, key), `${key} is taken from the browser`).toBe(false);
    expect(said(m)).toMatch(/^Picked up\. /);
  });

  test('Shift changes nothing', () => {
    const m = mount();
    const w = walker(m);
    for (const [key, dom] of [['right', 'ArrowRight'], ['right', 'ArrowRight'], ['left', 'ArrowLeft'], ['down', 'ArrowDown'], ['up', 'ArrowUp'], ['go', 'Enter'], ['right', 'ArrowRight'], ['back', 'Escape'], ['go', ' ']] as const) {
      const r = press(w.kept, w.walk, key, w.kept.at.map(() => BLANK));
      let free = true;
      w.same(key, () => { free = tap(m, dom, { shiftKey: true }); });
      expect(free, `Shift and ${dom}`).toBe(false);
      expect(said(m)).toBe(r.said);
    }
    const words = said(m);
    const watch = watchStatus(m);
    expect(tap(m, 'R', { shiftKey: true })).toBe(false);
    tick(1000);
    expect(watch.count()).toBeGreaterThan(0);
    expect(said(m)).toBe(words);
  });

  for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
    test(`with ${modifier} no key does anything or is prevented`, () => {
      const m = mount();
      const w = walker(m);
      w.lift();
      const words = said(m);
      const kept = stored(m.id);
      const watch = watchStatus(m);
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Escape', 'r']) {
        expect(tap(m, key, { [modifier]: true }), `${modifier} ${key} left to the browser`).toBe(true);
        expect(said(m), `${modifier} ${key}`).toBe(words);
      }
      tick(1000);
      expect(watch.count()).toBe(0);
      expect(stored(m.id)).toEqual(kept);
      /* The piece is still held where it was: the next plain key acts from there. */
      w.key('right');
    });
  }
});

describe('the buttons do the same as the keys', () => {
  test('Left, Up, Down, Right, Pick up and Put back are press\'s keys, and Pick up is "Drop it" while a piece is held', () => {
    const m = mount();
    const w = walker(m);
    click(m, 'Solve by words');
    w.button('right', 'Right');
    w.button('down', 'Down');
    w.button('up', 'Up');
    w.button('left', 'Left');
    expect(within(m.host).queryByRole('button', { name: 'Drop it' })).toBeNull();
    w.button('go', 'Pick up');
    expect(button(m, 'Drop it')).toBeInTheDocument();
    expect(within(m.host).queryByRole('button', { name: 'Pick up' })).toBeNull();
    w.button('right', 'Right');
    w.button('down', 'Down');
    w.button('left', 'Left');
    w.button('up', 'Up');
    w.button('back', 'Put back');
    expect(button(m, 'Pick up')).toBeInTheDocument();
    expect(within(m.host).queryByRole('button', { name: 'Drop it' })).toBeNull();
  });

  test('"Drop it" over the piece\'s own spot puts it in place, and the button is "Pick up" again', () => {
    const m = mount();
    const w = walker(m);
    click(m, 'Solve by words');
    w.button('right', 'Right');
    const n = w.walk.at!;
    w.button('go', 'Pick up');
    w.carryTo(n);
    w.button('go', 'Drop it');
    expect(said(m)).toMatch(/^It clicks in\. /);
    expect(inPlace(m)).toEqual([n]);
    expect(button(m, 'Pick up')).toBeInTheDocument();
  });

  test('"Say again" says the last words again', () => {
    const m = mount();
    click(m, 'Solve by words');
    click(m, 'Right');
    const words = said(m);
    expect(words).toMatch(/^Piece 1 of 12\. /);
    const watch = watchStatus(m);
    act(() => { fireEvent.click(button(m, 'Say again')); });
    tick(1000);
    expect(watch.count()).toBeGreaterThan(0);
    expect(said(m)).toBe(words);
  });
});

describe('what a reader has done is kept', () => {
  for (const count of [12, 24, 48] as const) {
    test(`from the first draw, under the play, as a Kept of ${count} on the grid of a 600 by 300 picture`, () => {
      const m = mount({ config: { pieces: count } });
      const kept = stored(m.id)!;
      expect(kept).not.toBeNull();
      expect(parseKept(kept, count)).toEqual(kept);
      expect({ cols: kept.cols, rows: kept.rows }).toEqual(gridFor(PICTURE, count));
      expect(kept.at.every((a) => a !== null)).toBe(true);
    });
  }

  test('after every piece: the piece in place is null, the others lie where they lay, and the words and the elements keep up', () => {
    const m = mount({ config: { pieces: 24 } });
    const first = stored(m.id)!;
    const w = walker(m);
    const done: number[] = [];
    for (let k = 1; k <= 3; k++) {
      done.push(w.place());
      expect(stored(m.id)).toEqual({ ...first, at: first.at.map((a, i) => (done.includes(i) ? null : a)) });
      expect(inPlace(m)).toEqual([...done].sort((a, b) => a - b));
      expect(pieces(m)).toHaveLength(24);
      counter(m, k, 24);
    }
  });

  test('a cover mounted again for the same play has the same pieces in place, the rest lying where they lay', () => {
    const one = mount();
    const w = walker(one);
    const done = [w.place(), w.place(), w.place()].sort((a, b) => a - b);
    const kept = stored(one.id);
    one.unmount();
    const two = mount({ id: one.id });
    expect(inPlace(two)).toEqual(done);
    counter(two, 3, 12);
    expect(stored(two.id)).toEqual(kept);
  });

  test('a piece is picked up over the spot it was kept lying on', () => {
    const id = freshId();
    const kept = dealt(12);
    const n = heapOf(kept)[0]!;
    const spot = (n + 5) % 12;
    const at = kept.at.map((a, i) => (i === n ? ([(spot % kept.cols) / kept.cols, Math.floor(spot / kept.cols) / kept.rows] as const) : a));
    keep(id, { ...kept, at });
    const m = mount({ id });
    tap(m, 'ArrowRight');
    tap(m, 'Enter');
    expect(said(m)).toContain(`Picked up. Row ${Math.floor(spot / kept.cols) + 1}, column ${(spot % kept.cols) + 1}.`);
    expect(stored(id)).toEqual({ ...kept, at });
  });

  test('what was kept in place before the cover mounts stands in place', () => {
    const id = freshId();
    const kept = dealt(24, [0, 7, 11, 19, 23]);
    keep(id, kept);
    const m = mount({ id, config: { pieces: 24 } });
    expect(inPlace(m)).toEqual([0, 7, 11, 19, 23]);
    counter(m, 5, 24);
    expect(stored(id)).toEqual(kept);
    expect(m.release).not.toHaveBeenCalled();
    expect(m.cover.open).not.toHaveBeenCalled();
  });

  for (const [count, picture, cols] of [[12, { w: 390, h: 560 }, 3], [24, { w: 900, h: 240 }, 8]] as const) {
    test(`what is kept for ${count} in another grid, ${cols} across, is kept as it is`, () => {
      const id = freshId();
      let s = 3;
      const deal1 = deal(picture, count, () => (s = (s * 16807) % 2147483647) / 2147483647);
      expect(deal1.cols).toBe(cols);
      expect(gridFor(PICTURE, count).cols).not.toBe(cols);
      const kept: Kept = { ...deal1, at: deal1.at.map((a, i) => (i === 0 || i === 5 ? null : a)) };
      keep(id, kept);
      const m = mount({ id, config: { pieces: count } });
      expect(inPlace(m)).toEqual([0, 5]);
      counter(m, 2, count);
      expect(stored(id)).toEqual(kept);
      const w = walker(m);
      const n = w.place();
      expect(stored(id)).toEqual({ ...kept, at: kept.at.map((a, i) => (i === n ? null : a)) });
    });
  }

  test('what is kept for another count is dealt anew', () => {
    const id = freshId();
    keep(id, dealt(12, [0, 1, 2]));
    const m = mount({ id, config: { pieces: 24 } });
    expect(pieces(m)).toHaveLength(24);
    expect(inPlace(m)).toEqual([]);
    const now = stored(id)!;
    expect(parseKept(now, 24)).not.toBeNull();
    expect(now.at.every((a) => a !== null)).toBe(true);
  });

  const spoiled: readonly (readonly [string, () => unknown])[] = [
    ['is not JSON', () => 'not { json'],
    ['is null', () => 'null'],
    ['is another shape', () => ({ nonsense: true })],
    ['has too few entries', () => { const good = dealt(12, [0]); return { ...good, at: good.at.slice(1) }; }],
    ['has a place that is off the picture', () => { const good = dealt(12, [0]); return { ...good, at: good.at.map((a, i) => (i === 1 ? [5, 5] : a)) }; }],
  ];
  for (const [what, value] of spoiled) {
    test(`what is kept and ${what} is dealt anew`, () => {
      const id = freshId();
      keep(id, value());
      const m = mount({ id });
      expect(inPlace(m)).toEqual([]);
      counter(m, 0, 12);
      const now = stored(id)!;
      expect(parseKept(now, 12)).not.toBeNull();
      expect(now.at.every((a) => a !== null)).toBe(true);
    });
  }
});

/* jsdom has no PointerEvent and no pointer capture: a MouseEvent carrying the pointer's own fields, and captures that do nothing, stand in for them. */
class StandInPointer extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? 'mouse';
    this.isPrimary = init.isPrimary ?? true;
  }
}
function standInPointers() {
  vi.stubGlobal('PointerEvent', StandInPointer);
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto['setPointerCapture'] ??= () => {};
  proto['releasePointerCapture'] ??= () => {};
  proto['hasPointerCapture'] ??= () => false;
}

const hit = (m: Mounted, piece: number) => m.host.querySelector<HTMLElement>(`[data-dw-piece="${piece}"] [data-dw-hit]`)!;
type Phase = 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel';
/** One pointer report on a piece's hit, (dx, dy) px from where the press began. */
function report(m: Mounted, piece: number, type: Phase, dx = 0, dy = 0, pointerId = 1) {
  const el = hit(m, piece);
  expect(el, `piece ${piece} has a hit`).not.toBeNull();
  const at = { clientX: 300 + dx, clientY: 150 + dy, pointerId, isPrimary: pointerId === 1, pointerType: pointerId === 1 ? 'mouse' : 'touch', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1, bubbles: true, cancelable: true };
  act(() => { fireEvent(el, new StandInPointer(type, at)); });
}
function drag(m: Mounted, piece: number, dx: number, dy: number, between: readonly (readonly [number, number])[] = [[dx / 2, dy / 2], [dx, dy]]) {
  report(m, piece, 'pointerdown');
  for (const [x, y] of between) report(m, piece, 'pointermove', x, y);
  report(m, piece, 'pointerup', dx, dy);
  tick();
}
/** Where `drop` leaves things when the piece, lying where `kept` has it, is let go (dx, dy) px on. */
const dropped = (kept: Kept, piece: number, dx: number, dy: number) => drop(kept, piece, [kept.at[piece]![0] + dx / PICTURE.w, kept.at[piece]![1] + dy / PICTURE.h], PICTURE);
/** The px from where the piece lies to its own place. */
const home = (kept: Kept, piece: number) => [((piece % kept.cols) / kept.cols - kept.at[piece]![0]) * PICTURE.w, (Math.floor(piece / kept.cols) / kept.rows - kept.at[piece]![1]) * PICTURE.h] as const;
function sameKept(actual: Kept | null, expected: Kept) {
  expect(actual).not.toBeNull();
  expect({ cols: actual!.cols, rows: actual!.rows, seed: actual!.seed }).toEqual({ cols: expected.cols, rows: expected.rows, seed: expected.seed });
  expect(actual!.at).toHaveLength(expected.at.length);
  expected.at.forEach((a, i) => {
    if (a === null) expect(actual!.at[i], `piece ${i}`).toBeNull();
    else {
      expect(actual!.at[i], `piece ${i}`).not.toBeNull();
      expect(actual!.at[i]![0]).toBeCloseTo(a[0], 9);
      expect(actual!.at[i]![1]).toBeCloseTo(a[1], 9);
    }
  });
}
/** A kept of 12 (4 by 3, cells 150 by 100, so a piece clicks within 22 px) in which every loose piece lies at the middle of the picture, or where `lie` puts it, in px. */
function laid(inPlace: readonly number[] = [], lie: Readonly<Record<number, readonly [number, number]>> = {}): Kept {
  return { cols: 4, rows: 3, seed: 11, at: everyPiece(12).map((i) => (inPlace.includes(i) ? null : lie[i] ? ([lie[i]![0] / PICTURE.w, lie[i]![1] / PICTURE.h] as const) : ([0.4, 0.4] as const))) };
}
function mountLaid(kept: Kept, over: Over = {}) {
  const id = freshId();
  keep(id, kept);
  return mount({ ...over, id });
}

describe('by hand', () => {
  beforeEach(() => { standInPointers(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  for (const count of [12, 24, 48] as const) {
    test(`each of ${count} pieces has one hit to take the press`, () => {
      const m = mount({ config: { pieces: count } });
      expect(pieces(m)).toHaveLength(count);
      for (const p of pieces(m)) expect(p.querySelectorAll('[data-dw-hit]')).toHaveLength(1);
    });
  }

  for (const [what, dx, dy] of [['a little way', 40, 30], ['back and up', -90, -55], ['6 px', 6, 0], ['far off the picture', 2000, 900], ['far off the other way', -2000, -900]] as const) {
    test(`a piece dragged ${what} lies where drop leaves it, and is kept so`, () => {
      const kept = laid([], { 6: [200, 110] });
      const m = mountLaid(kept);
      drag(m, 6, dx, dy);
      const want = dropped(kept, 6, dx, dy);
      expect(want.at[6]).not.toBeNull();
      sameKept(stored(m.id), want);
      expect(inPlace(m)).toEqual([]);
    });
  }

  test('a drag with nothing reported between the down and the up moves the piece all the same', () => {
    const kept = laid([], { 6: [200, 110] });
    const m = mountLaid(kept);
    drag(m, 6, 70, 25, []);
    sameKept(stored(m.id), dropped(kept, 6, 70, 25));
  });

  test('where the pointer wandered between does not matter', () => {
    const kept = laid([], { 6: [200, 110] });
    const m = mountLaid(kept);
    drag(m, 6, 50, -20, [[300, 200], [-250, -90], [1, 1]]);
    sameKept(stored(m.id), dropped(kept, 6, 50, -20));
  });

  test('two drags of one piece go on from where the first left it', () => {
    const kept = laid([], { 6: [200, 110] });
    const m = mountLaid(kept);
    drag(m, 6, 40, 30);
    drag(m, 6, 35, -10);
    sameKept(stored(m.id), dropped(dropped(kept, 6, 40, 30), 6, 35, -10));
  });

  for (const off of [[0, 0], [12, -9]] as const) {
    test(`a piece let go ${off[0]}, ${off[1]} px from its place is in place`, () => {
      const kept = laid([], { 6: [200, 110] });
      const m = mountLaid(kept);
      const [hx, hy] = home(kept, 6);
      drag(m, 6, hx + off[0], hy + off[1]);
      expect(stored(m.id)!.at[6]).toBeNull();
      expect(inPlace(m)).toEqual([6]);
      counter(m, 1, 12);
    });
  }

  test('a pointer that went less than 5 px in all moves nothing, though a move would click the piece in', () => {
    /* Piece 6 belongs at (300, 100): it lies 24 px off, 2 px outside the reach of a drop. */
    const kept = laid([], { 6: [324, 100] });
    const m = mountLaid(kept);
    drag(m, 6, -4, 0, [[-2, 0], [-4, 0]]);
    sameKept(stored(m.id), kept);
    expect(inPlace(m)).toEqual([]);
    drag(m, 6, 0, 0, []);
    sameKept(stored(m.id), kept);
    drag(m, 6, -6, 0);
    expect(inPlace(m), 'and 6 px does move it').toEqual([6]);
  });

  test('a piece in place is not moved', () => {
    const kept = laid([6], {});
    const m = mountLaid(kept);
    drag(m, 6, 120, 80);
    sameKept(stored(m.id), kept);
    expect(inPlace(m)).toEqual([6]);
    drag(m, 5, 40, 30);
    sameKept(stored(m.id), dropped(kept, 5, 40, 30));
  });

  test('a second pointer, while the first is down, moves nothing', () => {
    const kept = laid([], { 6: [200, 110], 3: [40, 20] });
    const m = mountLaid(kept);
    report(m, 6, 'pointerdown');
    report(m, 6, 'pointermove', 30, 10);
    report(m, 3, 'pointerdown', 0, 0, 2);
    report(m, 3, 'pointermove', 80, 90, 2);
    report(m, 3, 'pointerup', 80, 90, 2);
    report(m, 6, 'pointermove', 45, 20);
    report(m, 6, 'pointerup', 45, 20);
    tick();
    sameKept(stored(m.id), dropped(kept, 6, 45, 20));
  });

  test('a pointer canceled lets the piece go where it was last moved to', () => {
    const kept = laid([], { 6: [200, 110] });
    const m = mountLaid(kept);
    report(m, 6, 'pointerdown');
    report(m, 6, 'pointermove', 20, 10);
    report(m, 6, 'pointermove', 65, 35);
    report(m, 6, 'pointercancel', -300, -150);
    tick();
    sameKept(stored(m.id), dropped(kept, 6, 65, 35));
    /* And the next press is a first pointer again. */
    drag(m, 6, 30, 0);
    sameKept(stored(m.id), dropped(dropped(kept, 6, 65, 35), 6, 30, 0));
  });

  for (const [what, other] of [['another piece', true], ['the held piece itself', false]] as const) {
    test(`a drag of ${what} while a piece is held by keys puts the held one back first`, () => {
      const kept = laid([], { 6: [200, 110], 3: [40, 20] });
      const m = mountLaid(kept);
      tap(m, 'ArrowRight');
      tap(m, 'Enter');
      expect(button(m, 'Drop it')).toBeInTheDocument();
      const held = heapOf(kept)[0]!;
      const dragged = other ? (held === 6 ? 3 : 6) : held;
      drag(m, dragged, 40, 30);
      expect(within(m.host).queryByRole('button', { name: 'Drop it' })).toBeNull();
      expect(button(m, 'Pick up')).toBeInTheDocument();
      sameKept(stored(m.id), dropped(kept, dragged, 40, 30));
    });
  }

  test('in a moment a drag keeps nothing', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const m = mount({ moment: true });
    drag(m, 6, 40, 30);
    expect(set.mock.calls.filter(([k]) => k === keyOf(m.id))).toEqual([]);
    expect(raw(m.id)).toBeNull();
  });

  test('the last piece by hand releases as it clicks, and opens the row once within two seconds', () => {
    const kept = laid(everyPiece(12).filter((i) => i !== 6), { 6: [200, 110] });
    const m = mountLaid(kept);
    tick(5000);
    expect(m.release).not.toHaveBeenCalled();
    expect(m.cover.open).not.toHaveBeenCalled();
    const [hx, hy] = home(kept, 6);
    report(m, 6, 'pointerdown');
    report(m, 6, 'pointermove', hx, hy);
    expect(m.release, 'not before the piece is let go').not.toHaveBeenCalled();
    report(m, 6, 'pointerup', hx, hy);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.release).toHaveBeenCalledWith(m.id);
    tick(2000);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    tick(10_000);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
  });
});

describe('the last piece', () => {
  for (const count of [12, 24, 48] as const) {
    test(`of ${count}, by keys, releases the reader and opens the row, once each, within two seconds, and never before`, () => {
      const m = mount({ config: { pieces: count } });
      const w = walker(m);
      for (let k = 0; k < count - 1; k++) w.place();
      tick(5000);
      expect(m.release).not.toHaveBeenCalled();
      expect(m.cover.open).not.toHaveBeenCalled();
      w.place();
      expect(said(m)).toBe('It clicks in. The post is back together.');
      tick(1950);
      expect(m.release).toHaveBeenCalledTimes(1);
      expect(m.release).toHaveBeenCalledWith(m.id);
      expect(m.cover.open).toHaveBeenCalledTimes(1);
      tick(10_000);
      expect(m.release).toHaveBeenCalledTimes(1);
      expect(m.cover.open).toHaveBeenCalledTimes(1);
    });
  }

  test('releases as the piece clicks, before anything of it is shown', () => {
    const shown: { inPlace: number; words: string; status: string }[] = [];
    let m!: Mounted;
    m = mount({ release: async (p) => {
      shown.push({ inPlace: inPlace(m).length, words: /\d+ of 12 in place/.exec(m.host.textContent ?? '')![0], status: said(m) });
      return { ok: true, value: { play: p, releasedAt: '2026-12-28T10:01:00.000Z' } };
    } });
    const w = walker(m);
    for (let k = 0; k < 11; k++) w.place();
    w.lift();
    w.carryTo(w.walk.at!);
    act(() => { fireEvent.keyDown(app(m), { key: 'Enter' }); });
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(shown[0]!.inPlace).toBe(11);
    expect(shown[0]!.words).toBe('11 of 12 in place');
    expect(shown[0]!.status).not.toMatch(/It clicks in/);
  });

  test('has released though the cover is taken away at once', () => {
    const m = mount();
    const w = walker(m);
    for (let k = 0; k < 11; k++) w.place();
    w.lift();
    w.carryTo(w.walk.at!);
    act(() => { fireEvent.keyDown(app(m), { key: 'Enter' }); });
    m.unmount();
    tick(10_000);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.release).toHaveBeenCalledWith(m.id);
    expect(m.cover.open.mock.calls.length).toBeLessThanOrEqual(1);
  });

  for (const [what, release] of [
    ['is refused', async () => ({ ok: false as const, error: 'no' })],
    ['rejects', async () => { throw new Error('the release failed'); }],
    ['throws', () => { throw new Error('the release failed'); }],
  ] as const) {
    test(`a release that ${what} changes nothing here: the post still opens`, async () => {
      const m = mount({ release: release as NonNullable<CoverProps['release']> });
      walker(m).solve();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(m.release).toHaveBeenCalledTimes(1);
      expect(m.cover.open).toHaveBeenCalledTimes(1);
      expect(inPlace(m)).toHaveLength(12);
    });
  }

  test('a puzzle kept with every piece in place releases and opens once each, with no press', () => {
    const id = freshId();
    keep(id, dealt(12, everyPiece(12)));
    const m = mount({ id });
    tick(2000);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.release).toHaveBeenCalledWith(id);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    tick(10_000);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
  });
});

describe('a play the reader is released from', () => {
  test('draws nothing of the puzzle, opens the row, releases nothing and keeps nothing', () => {
    const m = mount({ released: true });
    tick(2000);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    tick(10_000);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(within(m.host).queryByRole('application')).toBeNull();
    expect(within(m.host).queryByRole('button', { name: 'Solve by words' })).toBeNull();
    expect(pieces(m)).toHaveLength(0);
    expect(m.host.textContent).not.toMatch(/in place/);
    expect(m.release).not.toHaveBeenCalled();
    expect(raw(m.id)).toBeNull();
    if (m.settling.mock.calls.length > 0) expect(m.settling.mock.calls.at(-1)).toEqual([false]);
  });
});

describe('in a moment', () => {
  test('nothing is read from what the reader kept: the puzzle stands unsolved, and nothing is written or released', () => {
    const id = freshId();
    keep(id, dealt(12, everyPiece(12)));
    const was = raw(id);
    const get = vi.spyOn(Storage.prototype, 'getItem');
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const remove = vi.spyOn(Storage.prototype, 'removeItem');
    const m = mount({ id, moment: true });
    expect(pieces(m)).toHaveLength(12);
    expect(inPlace(m)).toEqual([]);
    tick(5000);
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
    for (const spy of [get, set, remove]) expect(spy.mock.calls.filter(([k]) => k === keyOf(id))).toEqual([]);
    get.mockRestore();
    expect(raw(id)).toBe(was);
  });

  test('the last piece still opens the row, with nothing read, written or released', () => {
    const id = freshId();
    const get = vi.spyOn(Storage.prototype, 'getItem');
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const m = mount({ id, moment: true });
    const filled = new Set<number>();
    solveByEar(m, 12, filled, 1);
    expect(inPlace(m)).toHaveLength(11);
    tick(5000);
    expect(m.cover.open).not.toHaveBeenCalled();
    solveByEar(m, 12, filled);
    tick(2000);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(m.release).not.toHaveBeenCalled();
    for (const spy of [get, set]) expect(spy.mock.calls.filter(([k]) => k === keyOf(id))).toEqual([]);
  });
});

describe('settling', () => {
  for (const [what, over] of [['a live post', {}], ['a moment', { moment: true }]] as const) {
    test(`on ${what} ends on false once the cover stands, and after it is taken away`, () => {
      const m = mount(over);
      tick(5000);
      expect(app(m)).toBeInTheDocument();
      expect(m.settling.mock.calls.at(-1)).toEqual([false]);
      m.unmount();
      tick(5000);
      expect(m.settling.mock.calls.at(-1)).toEqual([false]);
    });
  }
});

describe('taken away', () => {
  test('in the middle, with a piece held, nothing throws and the row is not opened after', () => {
    const m = mount();
    const w = walker(m);
    w.place();
    w.lift();
    expect(() => { m.unmount(); tick(10_000); }).not.toThrow();
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
  });

  test('solved and taken away at once, nothing throws and no timer opens the row after', () => {
    const m = mount();
    walker(m).solve();
    const opened = m.cover.open.mock.calls.length;
    expect(() => { m.unmount(); tick(10_000); }).not.toThrow();
    expect(m.cover.open.mock.calls.length).toBe(opened);
  });
});
