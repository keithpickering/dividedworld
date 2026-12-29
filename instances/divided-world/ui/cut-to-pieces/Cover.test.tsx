/** The builder's tests of the cover (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): the cut's start conditions one by one, and every way a reader leaves in the middle. */
import { act, cleanup, fireEvent, render, renderHook, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { heapOf } from './puzzle.ts';
import { keyOf, useCount, useMoved } from './status.ts';
import { mount, pointers, report, tick, watched } from './mount.test.helpers.tsx';

const sound = vi.hoisted(() => ({ play: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => ({ ...(await original<typeof import('../../../../engine/ui/audio/sound.ts')>()), useSound: () => ({ play: sound.play }) }));
const played = () => sound.play.mock.calls.map((call) => (call as unknown as [string])[0].replace('cutToPieces.', ''));

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); sound.play.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

const hidden = (is: boolean) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(is ? 'hidden' : 'visible');
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
};

describe('the cut', () => {
  test('a quarter of the picture showing starts it: whole, then cut, then burst, then the heap, with the blade and the burst', () => {
    const view = watched();
    const m = mount();
    view.near(true);
    expect(m.phase()).toBe('whole');
    expect(m.stored()).toBeNull();
    view.seen(0.2, 60);
    expect(m.phase()).toBe('whole');
    view.seen(0.25, 75);
    expect(m.phase()).toBe('glimpse');
    expect(m.stored(), 'the deal is kept as the glimpse starts').not.toBeNull();
    tick(700);
    expect(m.phase()).toBe('glimpse');
    tick(150);
    expect(m.phase()).toBe('slice');
    expect(played()).toEqual(['blade']);
    tick(800);
    expect(m.phase()).toBe('burst');
    expect(played()).toEqual(['blade', 'burst']);
    tick(800);
    expect(m.phase()).toBe('heap');
  });

  test('a quarter of the window showing starts it, though that is less than a quarter of the picture', () => {
    const view = watched();
    const m = mount();
    view.seen(0.1, 150, 600);
    expect(m.phase()).toBe('glimpse');
  });

  test('nothing is pressed until it has settled', () => {
    const view = watched();
    const m = mount();
    view.seen(1);
    m.tap('ArrowRight');
    expect(m.said()).toBe('');
    expect(m.pieces().some((p) => p.hasAttribute('data-at'))).toBe(false);
    tick(3000);
    m.tap('ArrowRight');
    expect(m.said()).toMatch(/^Piece 1 of 12\./);
  });

  test('it waits under another card\'s cover', () => {
    const view = watched();
    const m = mount({ covered: true });
    view.seen(1);
    tick(5000);
    expect(m.phase()).toBe('whole');
    expect(played()).toEqual([]);
  });

  test('scrolled far away in the glimpse, it goes on without the copies', () => {
    const view = watched();
    const m = mount({ pieces: 48 });
    view.seen(1);
    expect(m.phase()).toBe('glimpse');
    view.near(false);
    expect(m.host.querySelector('[data-dw-still]')).toBeNull();
    tick(3000);
    expect(m.phase()).toBe('heap');
  });

  test('asked for by words, from the foot with the picture out of sight, it is cut; the opening is said when the arrows can be pressed, and they work', () => {
    const view = watched();
    const m = mount();
    view.near(true);
    tick(1000);
    expect(m.phase()).toBe('whole');
    act(() => { fireEvent.click(within(m.host).getByRole('button', { name: 'Solve by words' })); });
    tick();
    expect(m.phase()).toBe('glimpse');
    expect(m.said(), 'no arrow does anything yet').toBe('Still being cut up. One moment.');
    tick(3000);
    expect(m.phase()).toBe('heap');
    expect(m.said()).toMatch(/Press an arrow to go through them\.$/);
    act(() => { fireEvent.click(within(m.host).getByRole('button', { name: 'Right' })); });
    expect(m.said()).toMatch(/^Piece 1 of 12\./);
  });

  test('focused before the cut, it is cut, and the opening is said if the focus is still there', () => {
    const view = watched();
    for (const leaves of [false, true]) {
      const m = mount();
      view.near(true);
      tick(1000);
      act(() => { m.app().focus(); });
      tick();
      expect(m.phase()).toBe('glimpse');
      expect(m.said()).toBe('Still being cut up. One moment.');
      if (leaves) act(() => { m.app().blur(); });
      for (let n = 0; n < 40 && m.phase() !== 'slice'; n++) tick();
      expect([m.phase(), m.said()], 'it stands until the heap').toEqual(['slice', 'Still being cut up. One moment.']);
      tick(3000);
      expect(m.phase()).toBe('heap');
      expect(m.said() === '').toBe(leaves);
      m.unmount();
    }
  });

  test('that it is still being cut is said once, however often the reader comes back to it while they wait; asked to say it again, it does', async () => {
    const view = watched();
    const m = mount({ words: <p data-kb-content-area="" data-kb-loading="">words</p> });
    view.near(true);
    const heard: string[] = [];
    const watch = new MutationObserver(() => { heard.push(m.said()); });
    watch.observe(within(m.host).getByRole('status'), { childList: true, characterData: true, subtree: true });
    const press = async (name: string) => { await act(async () => { fireEvent.click(within(m.host).getByRole('button', { name })); }); tick(100); await act(async () => {}); };
    await press('Solve by words');
    expect(m.phase()).toBe('whole');
    await press('Solve by words');
    await press('Solve by words');
    await act(async () => { m.app().focus(); });
    tick(100);
    await act(async () => {});
    expect(heard).toEqual(['Still being cut up. One moment.']);
    await press('Say again');
    expect(heard.slice(1)).toEqual(['', 'Still being cut up. One moment.']);
    watch.disconnect();
  });

  test('it waits until the post\'s effects have loaded and drawn, so the glimpse shows them', () => {
    const view = watched();
    const m = mount({ words: <p data-kb-content-area="" data-kb-loading="">The words of the post</p> });
    view.seen(1);
    expect(m.phase()).toBe('whole');
    act(() => { m.row.querySelector('p')!.removeAttribute('data-kb-loading'); });
    tick(300);
    expect(m.phase()).toBe('glimpse');
  });

  test('it waits while the page is hidden, and starts when it shows', () => {
    const view = watched();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const m = mount();
    view.seen(1);
    expect(m.phase()).toBe('whole');
    hidden(false);
    tick();
    expect(m.phase()).toBe('glimpse');
  });

  test('reduced motion: the heap is there', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    watched();
    const m = mount();
    expect(m.phase()).toBe('heap');
    expect(m.stored()).not.toBeNull();
  });

  test('no IntersectionObserver: no cut', () => {
    expect(mount().phase()).toBe('heap');
  });

  test('kept progress: the heap with no cut', () => {
    const one = mount();
    one.unmount();
    watched();
    expect(mount({ id: one.id }).phase()).toBe('heap');
  });

  test('a moment plays it each time and keeps nothing', () => {
    const view = watched();
    for (const id of ['cut-moment', 'cut-moment']) {
      const m = mount({ id, moment: true });
      view.seen(1);
      expect(m.phase()).toBe('glimpse');
      tick(3000);
      expect(m.stored()).toBeNull();
      expect(m.release).not.toHaveBeenCalled();
      m.unmount();
    }
  });

  test('left in the middle and come back to: the heap, settled', () => {
    const view = watched();
    const one = mount();
    view.seen(1);
    tick(900);
    one.unmount();
    expect(mount({ id: one.id }).phase()).toBe('heap');
    expect(one.settling.mock.calls.at(-1)).toEqual([false]);
  });

  test('the page hidden in the middle ends it', () => {
    const view = watched();
    const m = mount();
    view.seen(1);
    tick(900);
    hidden(true);
    expect(m.phase()).toBe('heap');
  });

  test('it ends by itself though covered in the middle, and then makes no sound', () => {
    const view = watched();
    const m = mount();
    view.seen(1);
    tick(100);
    m.rerenderWith({ covered: true });
    tick(4000);
    expect(m.phase()).toBe('heap');
    expect(played()).toEqual([]);
  });

  test('the cover is busy while cutting and not while it waits to be seen', () => {
    const view = watched();
    const m = mount();
    view.near(true);
    tick(500);
    expect(m.settling.mock.calls.at(-1)).toEqual([false]);
    view.seen(1);
    expect(m.settling.mock.calls.at(-1)).toEqual([true]);
    tick(4000);
    expect(m.settling.mock.calls.at(-1)).toEqual([false]);
  });
});

describe('a reader who leaves in the middle', () => {
  test('released elsewhere mid-way: the row opens, and nothing is released from here', () => {
    const m = mount();
    m.tap('ArrowRight');
    m.rerenderWith({ released: true });
    tick();
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(m.release).not.toHaveBeenCalled();
  });

  test('taken away with a piece dragged: nothing throws, and the next visit has it where it lay', () => {
    pointers();
    const m = mount();
    const was = m.stored();
    const hit = m.piece(0).querySelector('[data-dw-hit]')!;
    report(hit, 'pointerdown');
    report(hit, 'pointermove', 40, 40);
    expect(() => { m.unmount(); tick(5000); }).not.toThrow();
    expect(mount({ id: m.id }).stored()).toEqual(was);
  });

  test('taken away in the end\'s fade: released once, and no timer opens the row after', () => {
    const at = Array.from({ length: 12 }, (_, i) => (i === 0 ? [0.4, 0.4] : null));
    localStorage.setItem('kb-reader:cut-end', JSON.stringify({ cols: 4, rows: 3, seed: 11, at }));
    const m = mount({ id: 'cut-end' });
    m.tap('ArrowRight');
    m.tap('Enter');
    m.tap('ArrowLeft'); m.tap('ArrowLeft'); m.tap('ArrowUp');
    m.tap('Enter');
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(played()).toEqual(['finish']);
    expect(m.phase()).toBe('ending');
    m.unmount();
    tick(5000);
    expect(m.cover.open).not.toHaveBeenCalled();
  });

  test('storage refused: the progress lasts as long as the page', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    const one = mount({ id: 'cut-refused' });
    one.tap('ArrowRight');
    expect(one.said()).toMatch(/^Piece 1 of 12\./);
    pointers();
    const hit = one.piece(0).querySelector('[data-dw-hit]')!;
    report(hit, 'pointerdown');
    report(hit, 'pointerup', 90, 60);
    const style = one.piece(0).style.transform;
    one.unmount();
    expect(mount({ id: 'cut-refused' }).piece(0).style.transform).toBe(style);
  });
});

describe('under another card\'s cover', () => {
  const SOLVED = JSON.stringify({ cols: 4, rows: 3, seed: 11, at: Array.from({ length: 12 }, () => null) });

  test('a puzzle kept solved waits, and releases and opens when that cover is gone', () => {
    localStorage.setItem('kb-reader:cut-under-kept', SOLVED);
    const m = mount({ id: 'cut-under-kept', covered: true });
    tick(3000);
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
    m.rerenderWith({ covered: false });
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
  });

  test('a play released already waits, and opens when that cover is gone', () => {
    const m = mount({ covered: true, released: true });
    tick(3000);
    expect(m.cover.open).not.toHaveBeenCalled();
    m.rerenderWith({ covered: false, released: true });
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(m.release).not.toHaveBeenCalled();
  });

  test('it is not busy as it waits', () => {
    const view = watched();
    const m = mount({ covered: true });
    view.seen(1);
    tick(5000);
    expect(m.settling.mock.calls.at(-1)).toEqual([false]);
  });
});

/* The engine gives a cover a rewind brought back as a moment's (thread/cover.tsx, `hostOf`), over a live row. */
test('a cover a rewind brought back shows none of the reader\'s live progress, keeps none, and does not end the live cue', () => {
  const live = mount({ id: 'cut-rewound' });
  live.unmount();
  const at = live.stored()!.at.map((lies, n) => (n === 5 ? null : lies));
  const kept = JSON.stringify({ ...live.stored(), at });
  localStorage.setItem('kb-reader:cut-rewound', kept);
  const followed = vi.fn();
  function Live() { useMoved('cut-rewound', followed); return null; }
  render(<Live />);
  const m = mount({ id: 'cut-rewound', moment: true });
  expect(m.pieces().map((p) => p.getAttribute('data-in'))).toEqual(Array.from({ length: 12 }, () => 'false'));
  m.tap('ArrowRight');
  m.tap('Enter');
  expect(m.said()).toMatch(/^Picked up\./);
  expect(followed).not.toHaveBeenCalled();
  expect(localStorage.getItem('kb-reader:cut-rewound')).toBe(kept);
});

test('a moment of a play says nothing of the live puzzle\'s count, and takes none of it away as it closes', () => {
  const live = mount({ id: 'cut-two' });
  const count = renderHook(() => useCount('cut-two'));
  expect(count.result.current).toEqual({ placed: 0, of: 12 });
  const m = mount({ id: 'cut-two', moment: true, pieces: 24 });
  expect(count.result.current).toEqual({ placed: 0, of: 12 });
  expect(renderHook(() => useCount(keyOf('cut-two', true))).result.current).toEqual({ placed: 0, of: 24 });
  m.unmount();
  expect(count.result.current).toEqual({ placed: 0, of: 12 });
  live.unmount();
});

describe('on the board', () => {
  test('the piece held by words shows where it is carried, and the spot under it is marked', () => {
    const m = mount();
    expect(m.host.querySelector('.dw-cut-spot')).toBeNull();
    m.tap('ArrowRight');
    const n = heapOf(m.stored()!)[0]!;
    expect(m.piece(n).hasAttribute('data-at')).toBe(true);
    const lay = m.piece(n).style.transform;
    m.tap('Enter');
    expect(m.piece(n).hasAttribute('data-carried')).toBe(true);
    const spot = m.host.querySelector<HTMLElement>('.dw-cut-spot')!;
    const where = /Row (\d+), column (\d+)/.exec(m.said())!;
    expect(spot.style.left).toBe(`${(Number(where[2]) - 1) * 150}px`);
    expect(spot.style.top).toBe(`${(Number(where[1]) - 1) * 100}px`);
    expect(m.piece(n).style.transform).not.toBe(lay);
    m.tap('Escape');
    expect(m.piece(n).style.transform).toBe(lay);
    expect(m.host.querySelector('.dw-cut-spot')).toBeNull();
  });

  test('the row carries data-dw-cut while the cover stands, with its height, and neither after', () => {
    const m = mount();
    expect(m.row.hasAttribute('data-dw-cut')).toBe(true);
    expect(m.row.style.getPropertyValue('--dw-cut-tall')).toBe('300px');
    m.unmount();
    expect(m.row.hasAttribute('data-dw-cut')).toBe(false);
    expect(m.row.style.getPropertyValue('--dw-cut-tall')).toBe('');
  });

  test('under another cover no sound is made', () => {
    const m = mount({ covered: true });
    m.tap('ArrowRight'); m.tap('Enter'); m.tap('Enter');
    expect(played()).toEqual([]);
  });

  test('the page follows the piece and the spot as they stand after the key, and a drag does not move it', () => {
    const seen: string[] = [];
    const finish = vi.fn();
    /* A piece on its way back glides, and would be followed to where it set off from. */
    Element.prototype.getAnimations = () => [{ finish } as unknown as Animation];
    Element.prototype.scrollIntoView = function (this: HTMLElement) { seen.push(!finish.mock.calls.length ? 'gliding' : this.className === 'dw-cut-spot' ? `spot ${this.style.left} ${this.style.top}` : `piece ${this.dataset['dwPiece']} ${this.style.transform}`); finish.mockClear(); };
    try {
      const m = mount();
      m.tap('ArrowRight');
      const n = heapOf(m.stored()!)[0]!;
      const lay = `piece ${n} ${m.piece(n).style.transform}`;
      m.tap('Enter');
      const spot = m.host.querySelector<HTMLElement>('.dw-cut-spot')!;
      const lifted = `spot ${spot.style.left} ${spot.style.top}`;
      m.tap('Escape');
      expect(seen).toEqual([lay, lifted, lay]);
      m.tap('Enter');
      for (let i = 0; i < 5; i++) m.tap('ArrowDown');
      expect(m.said()).toBe('That is the edge of the post.');
      pointers();
      const hit = m.piece((n + 1) % 12).querySelector('[data-dw-hit]')!;
      seen.length = 0;
      report(hit, 'pointerdown');
      report(hit, 'pointermove', 40, 40);
      report(hit, 'pointerup', 40, 40);
      expect(seen).toEqual([]);
    } finally { delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView; delete (Element.prototype as { getAnimations?: unknown }).getAnimations; }
  });

  test('a wrong drop by words drops, and a right one clicks', () => {
    const m = mount();
    m.tap('ArrowRight');
    const n = heapOf(m.stored()!)[0]!;
    const carry = (to: number) => {
      const at = () => /Row (\d+), column (\d+)/.exec(m.said())!.slice(1).map((v) => Number(v) - 1) as [number, number];
      while (at()[1] !== to % 4) m.tap(at()[1] < to % 4 ? 'ArrowRight' : 'ArrowLeft');
      while (at()[0] !== Math.floor(to / 4)) m.tap(at()[0] < Math.floor(to / 4) ? 'ArrowDown' : 'ArrowUp');
    };
    m.tap('Enter');
    carry((n + 1) % 12);
    m.tap('Enter');
    expect(m.said()).toMatch(/^It does not fit/);
    expect(played()).toEqual(['drop']);
    m.tap('Enter');
    carry(n);
    m.tap('Enter');
    expect(m.said()).toMatch(/^It clicks in/);
    expect(played()).toEqual(['drop', 'click']);
  });

  test('focus goes to the post once it is no longer inert, however late that is', () => {
    const at = Array.from({ length: 12 }, (_, i) => (i === 0 ? [0.4, 0.4] : null));
    localStorage.setItem('kb-reader:cut-focus', JSON.stringify({ cols: 4, rows: 3, seed: 11, at }));
    const m = mount({ id: 'cut-focus' });
    const area = m.row.querySelector<HTMLElement>('[data-kb-content-area]')!;
    area.setAttribute('inert', '');
    const focus = vi.spyOn(area, 'focus');
    act(() => { m.app().focus(); });
    m.tap('ArrowRight'); m.tap('Enter'); m.tap('ArrowLeft'); m.tap('ArrowLeft'); m.tap('ArrowUp'); m.tap('Enter');
    tick(1100);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(focus).not.toHaveBeenCalled();
    area.removeAttribute('inert');
    tick(100);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(area.tabIndex).toBe(-1);
  });

  test('the words say again what was said, emptying first', () => {
    const m = mount();
    fireEvent.click(within(m.host).getByRole('button', { name: 'Solve by words' }));
    const words = m.said();
    act(() => { fireEvent.click(within(m.host).getByRole('button', { name: 'Say again' })); });
    expect(m.said()).toBe('');
    tick();
    expect(m.said()).toBe(words);
  });
});
