/**
 * The page's room (engine/ui/room.ts): what wakes the root's `data-kb-room`, that it is written only when the answer changes, that two
 * starts are one watch, and `useNarrow` answering from the watch while one runs and from the media query while none does.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useNarrow } from './media.ts';
import { onRoom, readRoom, roomNarrow, watchRoom } from './room.ts';

const root = document.documentElement;
const mark = () => root.getAttribute('data-kb-room');
const stops: (() => void)[] = [];
const watch = () => { const stop = watchRoom(); stops.push(stop); return stop; };

/** A window whose media query answers `matches`, with its listeners counted; `set` turns the answer and says so. */
function window_(width: number, matches = false) {
  const listeners = new Set<() => void>();
  let now = matches;
  const reads = vi.fn();
  const query = {
    get matches() { reads(); return now; },
    media: '',
    addEventListener: (type: string, l: () => void) => { if (type === 'change') listeners.add(l); },
    removeEventListener: (type: string, l: () => void) => { if (type === 'change') listeners.delete(l); },
  };
  const asked: string[] = [];
  vi.stubGlobal('matchMedia', (media: string) => { asked.push(media); return query as unknown as MediaQueryList; });
  vi.stubGlobal('innerWidth', width);
  return {
    listeners,
    asked,
    reads,
    set: (answer: boolean) => { now = answer; for (const l of [...listeners]) l(); },
  };
}
const resize = (width: number) => { vi.stubGlobal('innerWidth', width); globalThis.dispatchEvent(new Event('resize')); };
/** The observers report in a microtask. */
const settle = () => act(async () => { await Promise.resolve(); });
const rail = (width: number) => { root.setAttribute('data-kb-hud', 'side'); root.style.setProperty('--kb-hud-side', `${width}px`); };

afterEach(async () => {
  /* The readers go before the watch, so that its stop asks nothing of them. */
  cleanup();
  for (const stop of stops.splice(0)) stop();
  root.removeAttribute('data-kb-hud');
  root.removeAttribute('data-kb-text-size');
  root.removeAttribute('style');
  await Promise.resolve();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('the rule holds its line at every text size', () => {
  for (const [textSize, line] of [[100, 640], [125, 800], [150, 960], [200, 1280]] as const) {
    expect(roomNarrow({ side: true, window: false, room: line, textSize })).toBe(true);
    expect(roomNarrow({ side: true, window: true, room: line + 1, textSize })).toBe(false);
  }
});

describe('what the watch wakes on', () => {
  test('the media query, which it asks as the stylesheets did', () => {
    const w = window_(900);
    watch();
    expect(mark()).toBe('wide');
    expect(w.asked).toEqual(['(max-width: 40em)']);
    w.set(true);
    expect(mark()).toBe('narrow');
    w.set(false);
    expect(mark()).toBe('wide');
  });

  test('printing: the page is laid out for the paper, which is wide, and the screen\'s answer comes back after it', () => {
    const w = window_(390, true);
    watch();
    expect(mark()).toBe('narrow');
    globalThis.dispatchEvent(new Event('beforeprint'));
    expect(mark()).toBe('wide');
    w.set(false);
    w.set(true);
    expect(mark(), 'the window turning while it prints').toBe('wide');
    globalThis.dispatchEvent(new Event('afterprint'));
    expect(mark()).toBe('narrow');
    w.set(false);
    globalThis.dispatchEvent(new Event('beforeprint'));
    globalThis.dispatchEvent(new Event('afterprint'));
    expect(mark(), 'a wide window prints wide and stays wide').toBe('wide');
  });

  test('a resize alone, beside the rail: 640 of room is narrow and 641 wide', () => {
    window_(900);
    rail(120);
    watch();
    expect(mark()).toBe('wide');
    resize(760);
    expect(mark()).toBe('narrow');
    resize(761);
    expect(mark()).toBe('wide');
  });

  test('the rail\'s width', async () => {
    window_(844);
    rail(120);
    watch();
    expect(mark()).toBe('wide');
    root.style.setProperty('--kb-hud-side', '220px');
    await settle();
    expect(mark()).toBe('narrow');
  });

  test('the text size', async () => {
    window_(844);
    rail(120);
    watch();
    root.setAttribute('data-kb-text-size', '125');
    await settle();
    expect(mark()).toBe('narrow');
    root.removeAttribute('data-kb-text-size');
    await settle();
    expect(mark()).toBe('wide');
  });

  test('the side HUD\'s mark, on and off', async () => {
    window_(600);
    watch();
    expect(mark()).toBe('wide');
    root.setAttribute('data-kb-hud', 'side');
    await settle();
    expect(mark()).toBe('narrow');
    root.removeAttribute('data-kb-hud');
    await settle();
    expect(mark()).toBe('wide');
  });

  test('a page with no HUD marked keeps the query\'s answer at any text size', async () => {
    const w = window_(700);
    root.setAttribute('data-kb-text-size', '200');
    watch();
    expect(mark()).toBe('wide');
    w.set(true);
    resize(2000);
    expect(mark()).toBe('narrow');
  });

  test('a screen with no matchMedia is wide', () => {
    vi.stubGlobal('matchMedia', undefined);
    watch();
    expect(mark()).toBe('wide');
  });
});

test('the mark is written only when the answer changes', async () => {
  const w = window_(900);
  const written = vi.spyOn(root, 'setAttribute');
  watch();
  resize(901);
  w.set(false);
  root.setAttribute('data-kb-text-size', '150');
  await settle();
  expect(written.mock.calls.filter(([name]) => name === 'data-kb-room')).toEqual([['data-kb-room', 'wide']]);
});

test('two starts are one watch, and the mark goes with the last stop, each stop counted once', async () => {
  const w = window_(900);
  const added = vi.spyOn(globalThis, 'addEventListener');
  const first = watch();
  const second = watch();
  expect(w.listeners.size).toBe(1);
  expect(added.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
  first();
  first();
  expect(mark()).toBe('wide');
  w.set(true);
  expect(mark()).toBe('narrow');
  second();
  expect(mark()).toBeNull();
  expect(w.listeners.size).toBe(0);
  rail(120);
  resize(500);
  await settle();
  expect(mark()).toBeNull();
  for (const type of ['beforeprint', 'afterprint']) {
    globalThis.dispatchEvent(new Event(type));
    expect(mark(), type).toBeNull();
  }
  /* Started afresh, it reads afresh. */
  watch();
  expect(mark()).toBe('narrow');
});

test('a listener hears each change of the answer until it stops', () => {
  const w = window_(900);
  const heard = vi.fn();
  const off = onRoom(heard);
  watch();
  w.set(true);
  expect(heard).toHaveBeenCalledTimes(2);
  off();
  w.set(false);
  expect(heard).toHaveBeenCalledTimes(2);
});

test('a listener that adds another as it hears does not have it called for the same change', () => {
  const w = window_(900);
  watch();
  const late = vi.fn();
  const offs = [onRoom(() => { offs.push(onRoom(late)); })];
  w.set(true);
  expect(late).not.toHaveBeenCalled();
  for (const off of offs) off();
});

describe('useNarrow', () => {
  let renders = 0;
  function Probe() {
    renders += 1;
    return <p>{useNarrow() ? 'narrow' : 'wide'}</p>;
  }
  const shown = () => screen.getByRole('paragraph').textContent;

  test('follows the watch while one runs, though the query says otherwise, and the query again once it stops', async () => {
    window_(844, true);
    rail(120);
    render(<Probe />);
    expect(shown()).toBe('narrow');
    let stop = () => {};
    act(() => { stop = watch(); });
    expect(shown()).toBe('wide');
    act(() => stop());
    expect(shown()).toBe('narrow');
  });

  test('renders again only when the answer changes', async () => {
    const w = window_(844);
    rail(120);
    watch();
    renders = 0;
    render(<Probe />);
    act(() => { w.set(true); });
    act(() => { resize(900); });
    expect(renders).toBe(1);
    act(() => { resize(700); });
    expect(shown()).toBe('narrow');
    expect(renders).toBe(2);
  });

  test('a reader that has gone is no longer asked', () => {
    const w = window_(900);
    const { unmount } = render(<Probe />);
    unmount();
    w.reads.mockClear();
    act(() => { w.set(true); });
    expect(w.reads).not.toHaveBeenCalled();
  });

  test('nor by a watch that stops after it has gone', () => {
    const w = window_(900);
    const stop = watch();
    const { unmount } = render(<Probe />);
    unmount();
    w.reads.mockClear();
    stop();
    expect(w.reads).not.toHaveBeenCalled();
  });

  test('drawn with no window it is wide', () => {
    window_(300, true);
    const Said = () => <i>{String(useNarrow())}</i>;
    expect(renderToString(<Said />)).toBe('<i>false</i>');
  });

  test('with no watch it follows the query', () => {
    const w = window_(900);
    render(<Probe />);
    expect(shown()).toBe('wide');
    act(() => { w.set(true); });
    expect(shown()).toBe('narrow');
  });
});

test('beside the rail, what a float beside the page takes comes off the room, read at once when asked', () => {
  window_(844);
  rail(120);
  watch();
  expect(mark()).toBe('wide');
  root.style.setProperty('--kb-float-right', '348px');
  readRoom();
  expect(mark()).toBe('narrow');
  root.style.removeProperty('--kb-float-right');
  readRoom();
  expect(mark()).toBe('wide');
});
