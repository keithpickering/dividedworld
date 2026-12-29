/** The builder's tests of the picture's making (picture.ts): made while near and let go when far, over several frames, again when the post changes, and the words read off it. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useChanges } from './picture.ts';
import { mount, pointers, report, tick, watched } from './mount.test.helpers.tsx';

const spy = vi.hoisted(() => ({ still: vi.fn(), piece: vi.fn(), faces: vi.fn(), now: 0, cost: 0, broken: false }));
vi.mock('./still.ts', () => ({
  stillOf: (row: HTMLElement, how: unknown) => {
    spy.still(row, how);
    if (spy.broken) throw new Error('no picture');
    return { piece: (n: number) => { spy.piece(n); spy.now += spy.cost; const el = document.createElement('div'); el.setAttribute('data-dw-still', String(spy.still.mock.calls.length)); return el; } };
  },
}));
vi.mock('./faces.ts', () => ({
  facesOf: (_row: HTMLElement, how: { cols: number; rows: number }) => {
    spy.faces();
    if (spy.broken) throw new Error('no words');
    return Array.from({ length: how.cols * how.rows }, () => ({ reads: ['castle'], shows: [], covered: false, panel: false }));
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  Object.assign(spy, { now: 0, cost: 0, broken: false });
  for (const each of [spy.still, spy.piece, spy.faces]) each.mockClear();
  vi.spyOn(performance, 'now').mockImplementation(() => spy.now);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const copies = (m: ReturnType<typeof mount>) => [...m.host.querySelectorAll('[data-dw-still]')];

describe('the picture', () => {
  test('one still, at the row\'s size and grid with the tab\'s reach for its pad, and a copy in each piece', () => {
    const m = mount({ pieces: 12 });
    tick(1000);
    expect(spy.still).toHaveBeenCalledTimes(1);
    expect(spy.still.mock.calls[0]![0]).toBe(m.row);
    expect(spy.still.mock.calls[0]![1]).toEqual({ wide: 600, tall: 300, cols: 4, rows: 3, pad: 27 });
    for (const p of m.pieces()) expect(p.querySelectorAll('[data-dw-still]')).toHaveLength(1);
    expect(spy.piece.mock.calls.map(([n]) => n), 'each piece asked for once, and none past the last').toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  test('no work is done on it under another card\'s cover until that is gone, and one already made is not let go under it', () => {
    const m = mount({ covered: true });
    tick(3000);
    expect(spy.still).not.toHaveBeenCalled();
    m.rerenderWith({ covered: false });
    tick(1000);
    expect(copies(m)).toHaveLength(12);
    m.rerenderWith({ covered: true });
    tick(1000);
    expect(copies(m)).toHaveLength(12);
  });

  test('is made over several frames, about 8 ms in each, and the words in a frame of their own after', () => {
    spy.cost = 3;
    mount({ pieces: 48 });
    const made = spy.piece.mock.calls.length;
    expect(made).toBeLessThan(24);
    tick(16);
    expect(spy.piece.mock.calls.length - made).toBe(3);
    expect(spy.faces).not.toHaveBeenCalled();
    tick(2000);
    expect(spy.piece).toHaveBeenCalledTimes(48);
    expect(spy.faces).toHaveBeenCalledTimes(1);
  });

  test('one piece a frame at least, however long it takes', () => {
    spy.cost = 500;
    mount({ pieces: 12 });
    tick(1000);
    expect(spy.piece).toHaveBeenCalledTimes(12);
  });

  test('taken away in the middle, no more is made', () => {
    spy.cost = 8;
    const m = mount({ pieces: 48 });
    m.unmount();
    const made = spy.piece.mock.calls.length;
    tick(5000);
    expect(spy.piece.mock.calls.length).toBe(made);
  });

  test('a key pressed before the words are read reads them there and then', () => {
    spy.cost = 8;
    const m = mount({ pieces: 48 });
    expect(spy.faces).not.toHaveBeenCalled();
    m.tap('ArrowRight');
    expect(m.said()).toContain('castle');
    expect(spy.faces).toHaveBeenCalledTimes(1);
  });

  test('where it cannot be made the pieces still lie and are solved, blank', () => {
    spy.broken = true;
    const m = mount();
    tick(1000);
    expect(copies(m)).toHaveLength(0);
    m.tap('ArrowRight');
    expect(m.said()).toMatch(/^Piece 1 of 12\. .* Blank\.$/);
    expect(m.settling.mock.calls.at(-1)).toEqual([false]);
  });

  test('is made only within a screen of the window, and let go farther', () => {
    const view = watched();
    const m = mount({ moment: true });
    tick(2000);
    expect(spy.still).not.toHaveBeenCalled();
    view.near(true);
    tick(1000);
    expect(copies(m)).toHaveLength(12);
    view.near(false);
    expect(copies(m)).toHaveLength(0);
    view.near(true);
    tick(1000);
    expect(copies(m)).toHaveLength(12);
  });

  test('waits for effects still loading, at most 1.5 s', () => {
    const m = mount({ words: <p data-kb-content-area="" data-kb-loading="">words</p> });
    tick(1400);
    expect(spy.still).not.toHaveBeenCalled();
    tick(300);
    expect(spy.still).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  test('the board says it is loading from the first copy to the last, and never once it is taken away, let go or cannot be made', () => {
    const view = watched();
    const marked = (m: ReturnType<typeof mount>) => m.host.querySelectorAll('[data-kb-loading]').length;
    spy.cost = 8;
    const m = mount({ pieces: 48, moment: true });
    expect(marked(m), 'far from the window nothing is being made').toBe(0);
    view.near(true);
    expect(copies(m).length).toBeLessThan(48);
    expect(marked(m)).toBe(1);
    view.near(false);
    expect(marked(m)).toBe(0);
    view.near(true);
    expect(marked(m)).toBe(1);
    tick(3000);
    expect(copies(m)).toHaveLength(48);
    expect(marked(m)).toBe(0);
    m.unmount();

    spy.broken = true;
    const other = mount({ moment: true });
    view.near(true);
    tick(1000);
    expect(marked(other)).toBe(0);
  });

  test('its own mark is not one it waits for: a change while the copies go in starts the next picture at once', async () => {
    spy.cost = 8;
    const m = mount({ pieces: 48 });
    expect(m.host.querySelector('[data-kb-loading]')).not.toBeNull();
    await act(async () => { m.row.querySelector('p')!.append('a'); });
    tick(300);
    expect(spy.still).toHaveBeenCalledTimes(2);
  });

  test('made again when the post\'s words change, at most once in two seconds, with the placed pieces where they were', async () => {
    const m = mount();
    tick(5000);
    const kept = m.stored();
    const edit = async (word: string) => { await act(async () => { m.row.querySelector('p')!.append(word); }); tick(200); };
    await edit('a');
    expect(spy.still).toHaveBeenCalledTimes(2);
    expect(copies(m)).toHaveLength(12);
    expect(copies(m)[0]!.getAttribute('data-dw-still')).toBe('2');
    await edit('b');
    await edit('c');
    expect(spy.still).toHaveBeenCalledTimes(2);
    tick(2000);
    expect(spy.still).toHaveBeenCalledTimes(3);
    expect(m.stored()).toEqual(kept);
  });

  test('an attribute changed, or what stands over the row, makes no new picture', async () => {
    const m = mount();
    tick(5000);
    await act(async () => {
      m.row.querySelector('p')!.setAttribute('style', 'opacity: 0.5');
      const cue = document.createElement('div');
      cue.setAttribute('data-kb-cue-slot', '');
      m.row.append(cue);
      cue.append('Put it back together!');
      m.host.append(document.createElement('span'));
    });
    tick(5000);
    expect(spy.still).toHaveBeenCalledTimes(1);
  });

  test('never during a drag: made after it', async () => {
    pointers();
    const m = mount();
    tick(5000);
    const hit = m.piece(0).querySelector('[data-dw-hit]')!;
    report(hit, 'pointerdown');
    report(hit, 'pointermove', 40, 40);
    await act(async () => { m.row.querySelector('p')!.append('a'); });
    tick(5000);
    expect(spy.still).toHaveBeenCalledTimes(1);
    report(hit, 'pointerup', 40, 40);
    tick(500);
    expect(spy.still).toHaveBeenCalledTimes(2);
  });

  test('the watcher itself holds its call until the drag is over', async () => {
    const el = document.createElement('div');
    const busy = { current: true };
    const changed = vi.fn();
    renderHook(() => useChanges(() => el, busy, changed));
    await act(async () => { el.append('a'); });
    tick(5000);
    expect(changed).not.toHaveBeenCalled();
    busy.current = false;
    tick(200);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test('made again just before the cut, and the slicing waits for every piece', () => {
    const view = watched();
    spy.cost = 40;
    const m = mount({ pieces: 48 });
    view.near(true);
    tick(2000);
    expect(spy.still).toHaveBeenCalledTimes(1);
    view.seen(1);
    expect(spy.still).toHaveBeenCalledTimes(2);
    tick(700);
    expect(m.phase()).toBe('glimpse');
    tick(400);
    expect(m.phase()).toBe('slice');
  });
});
