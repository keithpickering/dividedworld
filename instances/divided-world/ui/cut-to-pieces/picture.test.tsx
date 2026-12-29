/** The builder's tests of the picture's making (picture.ts): made while near and let go when far, over several frames, again when the post changes, and the words read off it. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useChanges, usePicture } from './picture.ts';
import { mount, pointers, report, tick, watched } from './mount.test.helpers.tsx';

const spy = vi.hoisted(() => ({ still: vi.fn(), piece: vi.fn(), faces: vi.fn(), now: 0, broken: false, image: null as null | (() => HTMLElement) }));
vi.mock('./still.ts', () => ({
  stillOf: (row: HTMLElement, how: unknown) => {
    spy.still(row, how);
    if (spy.broken) throw new Error('no picture');
    return { piece: (n: number) => { spy.piece(n); const el = document.createElement('div'); el.setAttribute('data-dw-still', String(spy.still.mock.calls.length)); if (spy.image) el.append(spy.image()); return el; } };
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
  Object.assign(spy, { now: 0, broken: false, image: null });
  for (const each of [spy.still, spy.piece, spy.faces]) each.mockClear();
  const start = Date.now();
  vi.spyOn(performance, 'now').mockImplementation(() => spy.now + Date.now() - start);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const copies = (m: ReturnType<typeof mount>) => [...m.host.querySelectorAll('[data-dw-still]')];

/** A puzzle left in its heap before: come back to, it has no cut. */
const left = (pieces = 12) => { const m = mount({ pieces }); tick(2000); m.unmount(); spy.still.mockClear(); return m; };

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

  test('is made six copies a frame, laid out together, and the words in a frame of their own after', () => {
    const laid = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get');
    mount({ pieces: 48 });
    for (let n = 0; n < 20 && spy.piece.mock.calls.length === 0; n++) tick(16);
    const made = spy.piece.mock.calls.length;
    expect(made).toBeGreaterThan(0);
    expect(made).toBeLessThan(48 - 6);
    tick(16);
    expect(spy.piece.mock.calls.length - made).toBe(6);
    expect(spy.faces).not.toHaveBeenCalled();
    tick(2000);
    expect(spy.piece).toHaveBeenCalledTimes(48);
    expect(spy.faces).toHaveBeenCalledTimes(1);
    expect(laid.mock.contexts.filter((el) => (el as HTMLElement).closest('[data-dw-still]')), 'a copy measured as it goes in is laid out alone, and every rule of the page that asks what is in a row is asked again for it').toEqual([]);
  });

  test('taken away in the middle, no more is made', () => {
    const m = mount({ pieces: 48 });
    m.unmount();
    const made = spy.piece.mock.calls.length;
    tick(5000);
    expect(spy.piece.mock.calls.length).toBe(made);
  });

  test('a key pressed before the words are read reads them there and then', () => {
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
    const { id } = left();
    const view = watched();
    const m = mount({ id });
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
    tick(3300);
    expect(spy.still).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  test('waits for effects still drawing (ink shows flat circles until it is built), and is made as soon as they are done', () => {
    const m = mount({ pieces: 48, words: <p data-kb-content-area="" data-kb-settling="">words</p> });
    tick(700);
    expect(spy.still).not.toHaveBeenCalled();
    expect(m.settling.mock.calls.flat(), 'the cover marks the same area while it is busy, so it may not say so while it waits, or it would wait for itself').not.toContain(true);
    expect(m.host.querySelectorAll('[data-kb-loading]'), 'the board says that something is still to come').toHaveLength(1);
    act(() => { m.row.querySelector('p')!.removeAttribute('data-kb-settling'); });
    tick(500);
    expect(spy.still).toHaveBeenCalledTimes(1);
    expect(copies(m)).toHaveLength(48);
    expect(m.settling.mock.calls.flat()).toContain(true);
    expect(m.settling.mock.calls.at(-1)).toEqual([false]);
    m.unmount();
  });

  test('effects that never stop drawing are waited for three seconds at most', () => {
    const m = mount({ words: <p data-kb-content-area="" data-kb-settling="">words</p> });
    tick(2800);
    expect(spy.still).not.toHaveBeenCalled();
    tick(300);
    expect(spy.still).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  test('an effect that has just loaded has a moment to say that it is drawing', async () => {
    const m = mount({ words: <p data-kb-content-area="" data-kb-loading="">words</p> });
    const area = m.row.querySelector('p')!;
    tick(300);
    await act(async () => { area.removeAttribute('data-kb-loading'); });
    tick(16 * 4);
    await act(async () => { area.append(document.createElement('canvas')); });
    tick(16 * 4);
    await act(async () => { area.setAttribute('data-kb-settling', ''); });
    tick(300);
    expect(spy.still).not.toHaveBeenCalled();
    await act(async () => { area.removeAttribute('data-kb-settling'); });
    tick(250);
    expect(spy.still).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  test('the board says it is loading from the first copy to the last, and never once it is taken away, let go or cannot be made', () => {
    const { id } = left(48);
    const view = watched();
    const marked = (m: ReturnType<typeof mount>) => m.host.querySelectorAll('[data-kb-loading]').length;
    const m = mount({ id, pieces: 48 });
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

  test('a picture begun is finished though the post goes on changing, and the next comes two seconds after it', async () => {
    const m = mount({ pieces: 48 });
    const change = async () => { await act(async () => { m.row.querySelector('p')!.append('a'); }); };
    for (let n = 0; n < 20 && copies(m).length === 0; n++) tick(16);
    await change();
    tick(16);
    await change();
    expect(copies(m).length).toBeLessThan(48);
    expect(spy.still).toHaveBeenCalledTimes(1);
    tick(1200);
    expect(copies(m)).toHaveLength(48);
    expect(spy.still, 'a slow device has a rest between two').toHaveBeenCalledTimes(1);
    tick(2500);
    expect(spy.still).toHaveBeenCalledTimes(2);
  });

  test('however often the post changes, a slow picture is made and the post is cut', async () => {
    /* An effect that never says it has loaded, and a frame each tenth of a second: about 2.5 s a picture, longer than the rest between two. It is made twice, and the cut is 1.6 s. A reaction lands every second. */
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const view = watched();
    const m = mount({ pieces: 48, words: <p data-kb-content-area="" data-kb-loading="">words</p> });
    view.seen(1);
    for (let i = 0; i < 14; i++) { await act(async () => { m.row.querySelector('p')!.append('+1'); }); tick(1000); }
    expect(m.phase()).toBe('heap');
  });

  test('a change in the middle of the cut waits for the heap', async () => {
    const view = watched();
    const m = mount();
    view.seen(1);
    tick(900);
    expect(m.phase()).toBe('slice');
    const made = spy.still.mock.calls.length;
    await act(async () => { m.row.querySelector('p')!.append('a'); });
    spy.now += 5000;
    tick(1300);
    expect(m.phase()).toBe('burst');
    expect(spy.still).toHaveBeenCalledTimes(made);
    tick(1000);
    expect(m.phase()).toBe('heap');
    expect(spy.still).toHaveBeenCalledTimes(made + 1);
  });

  test('an image of the post that loads late is a change; one in a copy or another card\'s cover is not', () => {
    const m = mount({ words: <p data-kb-content-area="">words<img alt="" /></p> });
    tick(5000);
    expect(spy.still).toHaveBeenCalledTimes(1);
    const other = document.createElement('img');
    m.piece(0).querySelector('[data-dw-still]')!.append(other);
    act(() => { other.dispatchEvent(new Event('load')); });
    tick(500);
    expect(spy.still).toHaveBeenCalledTimes(1);
    act(() => { m.row.querySelector('p img')!.dispatchEvent(new Event('load')); });
    tick(500);
    expect(spy.still).toHaveBeenCalledTimes(2);
  });

  test('a frame that never comes is waited on for a tenth of a second', () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const m = mount({ pieces: 12 });
    tick(600);
    expect(copies(m)).toHaveLength(0);
    tick(400);
    expect(copies(m)).toHaveLength(12);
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
    let busy = true;
    const changed = vi.fn();
    renderHook(() => useChanges(() => el, () => busy, { current: -Infinity }, { current: -Infinity }, changed));
    await act(async () => { el.append('a'); });
    tick(5000);
    expect(changed).not.toHaveBeenCalled();
    busy = false;
    tick(200);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test('two changes passed on are two seconds apart, whether or not a picture came of the first', async () => {
    const el = document.createElement('div');
    const changed = vi.fn();
    renderHook(() => useChanges(() => el, () => false, { current: -Infinity }, { current: -Infinity }, changed));
    await act(async () => { el.append('a'); });
    tick(50);
    expect(changed).toHaveBeenCalledTimes(1);
    await act(async () => { el.append('b'); });
    tick(1800);
    expect(changed).toHaveBeenCalledTimes(1);
    tick(200);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  test('a picture called off is no longer being made, so a change in the post is not held for it', () => {
    const el = document.createElement('div');
    const board = document.createElement('div');
    const how = { wide: 600, tall: 300, cols: 8, rows: 6 };
    const hook = renderHook(({ near }) => usePicture({ row: () => el, board: { current: board }, how, near, gen: 0, busy: { current: false }, stage: { current: 'heap' } }), { initialProps: { near: true } });
    expect(hook.result.current.making.current).toBe(true);
    hook.rerender({ near: false });
    expect(hook.result.current.making.current).toBe(false);
  });

  test('what was put in the post just before the cut is in the picture the cut is made from, so no other is made in the heap for it; what comes after is', async () => {
    const view = watched();
    const m = mount();
    const put = async () => { await act(async () => { m.row.querySelector('p')!.append(document.createElement('canvas')); }); spy.now += 1; };
    view.near(true);
    tick(1000);
    await put();
    tick(300);
    await put(); /* waits out the rest after the first, and is still waiting as the cut starts */
    view.seen(1);
    expect(m.phase()).toBe('glimpse');
    tick(8000);
    expect(m.phase()).toBe('heap');
    expect(spy.still).toHaveBeenCalledTimes(1);
    await put();
    tick(3000);
    expect(spy.still).toHaveBeenCalledTimes(2);
  });

  test('what was put in it after the cut began, though before its picture was taken, is one the room was not read with, so another is made', async () => {
    const view = watched();
    const m = mount();
    view.near(true);
    tick(1000);
    m.row.querySelector('p')!.setAttribute('data-kb-loading', '');
    view.seen(1);
    spy.now += 1;
    await act(async () => { m.row.querySelector('p')!.append(document.createElement('canvas')); });
    expect(spy.still).not.toHaveBeenCalled();
    m.row.querySelector('p')!.removeAttribute('data-kb-loading');
    tick(8000);
    expect(m.phase()).toBe('heap');
    expect(spy.still).toHaveBeenCalledTimes(2);
  });

  describe('where no cut is played, the pieces wait on the table, unseen, until every one has its copy', () => {
    const waits = (m: ReturnType<typeof mount>) => m.host.querySelector('.dw-cut')!.hasAttribute('data-waits');

    test('come back to', () => {
      const { id } = left(48);
      const m = mount({ id, pieces: 48 });
      expect([m.phase(), waits(m)]).toEqual(['heap', true]);
      for (let n = 0; n < 100 && copies(m).length < 48; n++) { expect(waits(m), `${copies(m).length} of 48 copies in`).toBe(true); act(() => { vi.advanceTimersByTime(8); }); }
      tick(100);
      expect([copies(m).length, waits(m)]).toEqual([48, false]);
    });

    test('and one made again for a change in the post is not taken off the table meanwhile', async () => {
      const m = mount({ pieces: 48 });
      tick(3000);
      expect(waits(m)).toBe(false);
      await act(async () => { m.row.querySelector('p')!.append(document.createElement('canvas')); });
      for (let n = 0; n < 400; n++) { act(() => { vi.advanceTimersByTime(8); }); expect(waits(m)).toBe(false); }
      expect(spy.still).toHaveBeenCalledTimes(2);
    });

    test('scrolled far and back, they wait again', () => {
      const { id } = left();
      const view = watched();
      const m = mount({ id });
      view.near(true);
      tick(1000);
      expect(waits(m)).toBe(false);
      view.near(false);
      tick(1000);
      act(() => { view.near(true); });
      expect(waits(m) || copies(m).length === 12).toBe(true);
      tick(1000);
      expect([copies(m).length, waits(m)]).toEqual([12, false]);
    });

    test('and where the picture cannot be made, they are there blank', () => {
      spy.broken = true;
      const m = mount();
      tick(1000);
      expect(waits(m)).toBe(false);
    });
  });

  test('a copy is in once its images can be painted, or a second is up', async () => {
    let ready = () => {};
    vi.stubGlobal('Image', class { src = ''; decode() { return Promise.resolve(); } });
    const { id } = left();
    spy.image = () => Object.assign(document.createElement('img'), { decode: () => new Promise<void>((r) => { ready = r; }) });
    const m = mount({ id });
    tick(500);
    expect(copies(m)).toHaveLength(12);
    expect(m.host.querySelector('.dw-cut')!.hasAttribute('data-waits')).toBe(true);
    ready();
    tick(500);
    await act(async () => {});
    expect(m.host.querySelector('.dw-cut')!.hasAttribute('data-waits'), 'the other eleven are not ready').toBe(true);
    tick(500);
    expect(m.host.querySelector('.dw-cut')!.hasAttribute('data-waits')).toBe(false);
  });

  test('come back to before its cut, it waits again for the effects to draw, whatever was drawn when it was last near', () => {
    const view = watched();
    const m = mount();
    view.near(true);
    tick(1000);
    view.near(false);
    m.row.querySelector('p')!.setAttribute('data-kb-settling', '');
    view.seen(1);
    tick(500);
    expect(m.phase()).toBe('whole');
    m.row.querySelector('p')!.removeAttribute('data-kb-settling');
    tick(500);
    expect(m.phase()).toBe('glimpse');
  });

  test('come back to, it does not wait for the mark its own cover puts on the post while the copies go in', () => {
    const { id } = left();
    const view = watched();
    const m = mount({ id });
    m.settling.mockImplementation((on: boolean) => { m.row.querySelector('p')!.toggleAttribute('data-kb-settling', on); });
    view.near(true);
    tick(1000);
    expect(copies(m)).toHaveLength(12);
    view.near(false);
    tick(1000);
    expect(copies(m)).toHaveLength(0);
    view.near(true);
    tick(1000);
    expect(copies(m)).toHaveLength(12);
  });

  test('another card\'s cover that comes in the glimpse, before the copies are in, does not hold the cut there', () => {
    const view = watched();
    const m = mount();
    view.near(true);
    tick(1000);
    m.row.querySelector('p')!.setAttribute('data-kb-loading', '');
    view.seen(1);
    expect(m.phase()).toBe('glimpse');
    m.rerenderWith({ covered: true });
    tick(8000);
    expect(m.phase()).toBe('heap');
    expect(copies(m)).toHaveLength(12);
  });

  test('where there is a cut to come it is made once, in the glimpse, and the slicing waits for every piece', () => {
    const view = watched();
    const m = mount({ pieces: 48 });
    view.near(true);
    tick(2000);
    expect(spy.still, 'one made now would be thrown away').not.toHaveBeenCalled();
    expect(m.host.querySelectorAll('[data-kb-loading]'), 'nothing is on its way until it is seen').toHaveLength(0);
    view.seen(1);
    expect(spy.still).toHaveBeenCalledTimes(1);
    tick(700);
    expect(m.phase()).toBe('glimpse');
    tick(400);
    expect(m.phase()).toBe('slice');
  });
});
