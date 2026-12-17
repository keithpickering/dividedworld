/**
 * A screen's body swaps when the router's key changes within one screen (ScreenBody.tsx; docs/plans/2026-11-08-glass-in-page-swap-design.md, section 3).
 * The key is driven here through `ScreenKeyContext` directly. The direction is observed on the holder's `data-kb-dir`, which the body exposes for
 * exactly this: it is the `custom` the exit and the entrance are resolved by.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import * as enter from './enter.ts';
import { ScreenBody, ScreenKeyContext } from './ScreenBody.tsx';
import * as useCue from './useCue.ts';

vi.mock('./enter.ts', async (orig) => {
  const real = await orig<typeof import('./enter.ts')>();
  return { ...real, enterScreen: vi.fn(real.enterScreen) };
});

vi.mock('./useCue.ts', async (orig) => {
  const real = await orig<typeof import('./useCue.ts')>();
  return { ...real, useFill: vi.fn(real.useFill) };
});

/* A body at a place in the order, under a key the buttons change. `popped` is a checkbox's worth of state. */
function Harness({ axis = 'y' }: { readonly axis?: 'x' | 'y' }) {
  const [k, setK] = useState({ key: 'a', at: 0, popped: false });
  const go = (key: string, at: number, popped = false) => () => setK({ key, at, popped });
  return (
    <>
      <button onClick={go('b', 2)}>to 2</button>
      <button onClick={go('c', 1)}>to 1</button>
      <button onClick={go('d', 1)}>to 1 again</button>
      <button onClick={go('e', 3, true)}>pop to 3</button>
      <ScreenKeyContext.Provider value={{ key: k.key, popped: k.popped }}>
        <ScreenBody at={k.at} axis={axis} className="mine" data-testid="holder"><p data-body={k.key}>body {k.key}</p></ScreenBody>
      </ScreenKeyContext.Provider>
    </>
  );
}

const holder = () => screen.getByTestId('holder');
const press = (name: string) => act(() => { screen.getByRole('button', { name }).click(); });
const setMenu = (v: string | null) => {
  if (v === null) document.documentElement.style.removeProperty('--kb-glass-menu-height');
  else document.documentElement.style.setProperty('--kb-glass-menu-height', v);
};
/* The holder's top is `top`; the arriving body sits 40px lower, as its motion's starting offset would put it, so a measure of the body is caught. */
const topOf = (top: number) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
  const t = this.matches('.kb-screen-body') ? top : this.matches('.kb-screen-body > :not([data-kb-exiting])') ? top + 40 : 0;
  return { top: t, bottom: t + 10, left: 0, right: 0, width: 0, height: 10, x: 0, y: t, toJSON: () => ({}) };
});
const scrollBy = vi.fn();

beforeEach(() => {
  document.documentElement.setAttribute('data-kb-motion', 'full');
  scrollBy.mockReset();
  vi.stubGlobal('scrollBy', scrollBy);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setMenu(null);
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('a screen body\'s swap', () => {
  test('on a key change two bodies stand while the exit runs, the old one inert, and then only the new one', async () => {
    renderInWorld(<Harness />, { path: '/characters' });
    const first = screen.getByText('body a');
    press('to 2');
    expect(first.isConnected).toBe(true);
    expect(first.closest('[data-kb-exiting]')).toHaveAttribute('inert');
    expect(first.closest('[data-kb-exiting]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('body b').closest('[data-kb-exiting]')).toBeNull();
    expect(holder()).toHaveClass('kb-screen-body', 'mine');
    await waitFor(() => expect(first.isConnected).toBe(false), { timeout: 3000 });
  });
  test('under Off the body is replaced at once, with no entrance', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    renderInWorld(<Harness />, { path: '/characters' });
    const first = screen.getByText('body a');
    press('to 2');
    expect(first.isConnected).toBe(false);
    expect(document.querySelector('[data-kb-exiting]')).toBeNull();
    expect(screen.getByText('body b')).toBeInTheDocument();
    /* Called with a null feel, which plays nothing. */
    expect(vi.mocked(enter.enterScreen).mock.calls.at(-1)?.[0]).toBeNull();
  });
  test('the entrance runs on the body arriving only, and not on mount', () => {
    vi.mocked(enter.enterScreen).mockClear();
    renderInWorld(<Harness />, { path: '/characters' });
    expect(enter.enterScreen).not.toHaveBeenCalled();
    press('to 2');
    expect(enter.enterScreen).toHaveBeenCalledTimes(1);
    const el = vi.mocked(enter.enterScreen).mock.calls[0]![1];
    expect(el).toContainElement(screen.getByText('body b'));
    expect(el).not.toHaveAttribute('data-kb-exiting');
  });
  test('a full entrance asks for its fill ticks, through the fill the cue hook gives', async () => {
    const play = vi.fn();
    vi.mocked(useCue.useFill).mockReturnValue(play);
    const fill = { entrant: 0, at: 0, kind: 'text', level: 1, step: 0 } as const;
    vi.mocked(enter.enterScreen).mockImplementationOnce(() => ({ fills: [fill], stop: () => {}, ended: new Promise<void>(() => {}) }));
    renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    await waitFor(() => expect(play).toHaveBeenCalledWith(fill));
  });
});

describe('the kind of a body\'s entrance', () => {
  const kinds = () => vi.mocked(enter.enterScreen).mock.calls.map((c) => c[2]);
  beforeEach(() => vi.mocked(enter.enterScreen).mockClear());
  test('a first sight of a body is full and a return to it brief, by the keys of the visit', () => {
    renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    press('to 1');
    expect(kinds()).toEqual(['full', 'full']);
    /* 'a' was the key the body mounted under (the screen's entrance); it is the visit's, once the screen has seen it. */
    press('to 1 again');
    press('to 2');
    expect(kinds()).toEqual(['full', 'full', 'full', 'brief']);
  });
  test('the set is the page\'s where there is one: a body whose key the page has seen is brief on its first arrival, and a key it lost is full again', () => {
    const visited = new Set(['b']);
    function Given() {
      const [key, setKey] = useState('a');
      return (
        <>
          <button onClick={() => setKey('b')}>to b</button>
          <button onClick={() => { visited.clear(); setKey('c'); }}>to c</button>
          <button onClick={() => setKey('b')}>to b again</button>
          <ScreenKeyContext.Provider value={{ key, popped: false, visited }}><ScreenBody at={0} axis="y"><p>body {key}</p></ScreenBody></ScreenKeyContext.Provider>
        </>
      );
    }
    renderInWorld(<Given />, { path: '/characters' });
    press('to b');
    press('to c');
    press('to b again');
    expect(kinds()).toEqual(['brief', 'full', 'full']);
    expect([...visited].sort()).toEqual(['b', 'c']);
  });
  test('with no head among its entrants the body starts at 60ms', () => {
    const real = Element.prototype.animate;
    const delays: number[] = [];
    Element.prototype.animate = function (this: Element, _k: Keyframe[], o: KeyframeAnimationOptions) {
      /* Motion's own animations of the swap use this too; the entrance's are those on the pane and what it holds. */
      if (this.closest('.kb-glass-pane')) delays.push(Number(o.delay));
      return { finished: new Promise(() => {}), finish() {}, cancel() {} } as unknown as Animation;
    } as typeof Element.prototype.animate;
    try {
      function Pane() { return <section className="kb-glass-pane"><p>words</p></section>; }
      function Swap() {
        const [key, setKey] = useState('a');
        return <><button onClick={() => setKey('b')}>go</button><ScreenKeyContext.Provider value={{ key, popped: false }}><ScreenBody at={0} axis="y"><Pane /></ScreenBody></ScreenKeyContext.Provider></>;
      }
      renderInWorld(<Swap />, { path: '/characters' });
      press('go');
      expect(delays.length).toBeGreaterThan(0);
      expect(Math.min(...delays)).toBe(60);
    } finally { Element.prototype.animate = real; }
  });
});

describe('the direction of a swap', () => {
  test('is +1 moving to a later place, -1 to an earlier one, and an equal place keeps the last', () => {
    renderInWorld(<Harness />, { path: '/characters' });
    expect(holder()).toHaveAttribute('data-kb-dir', '1');
    press('to 2');
    expect(holder()).toHaveAttribute('data-kb-dir', '1');
    press('to 1');
    expect(holder()).toHaveAttribute('data-kb-dir', '-1');
    press('to 1 again');
    expect(holder()).toHaveAttribute('data-kb-dir', '-1');
  });
  test('works the same on the x axis', () => {
    renderInWorld(<Harness axis="x" />, { path: '/characters' });
    press('to 2');
    press('to 1');
    expect(holder()).toHaveAttribute('data-kb-dir', '-1');
  });
});

describe('focus', () => {
  test('stays on the button that was pressed', async () => {
    renderInWorld(<Harness />, { path: '/characters' });
    const b = screen.getByRole('button', { name: 'to 2' });
    await userEvent.click(b);
    expect(document.activeElement).toBe(b);
  });
});

describe('the scroll after a swap', () => {
  test('a body whose top is above the menu bar is brought to just under it', () => {
    setMenu('60px');
    topOf(-100);
    renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    expect(scrollBy).toHaveBeenCalledWith(0, -160);
  });
  test('a body whose top is in view is not scrolled to', () => {
    setMenu('60px');
    topOf(80);
    renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    expect(scrollBy).not.toHaveBeenCalled();
  });
  test('with no menu height the top of the window is the line', () => {
    topOf(-30);
    renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    expect(scrollBy).toHaveBeenCalledWith(0, -30);
  });
  test('back and forward keep their own scroll', () => {
    setMenu('60px');
    topOf(-100);
    renderInWorld(<Harness />, { path: '/characters' });
    press('pop to 3');
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

/* A part that lands while the body's entrance is open has its fills played from its landing, a chain of its own that the body's cleanup stops (fills.ts). */
describe('a late batch\'s fills', () => {
  type Fill = { entrant: number; at: number; kind: 'text' | 'set' | 'count'; level: number; step: number };
  const at = (ms: number, step: number): Fill => ({ entrant: 0, at: ms, kind: 'text', level: 1, step });
  let late: ((fills: readonly Fill[]) => void) | undefined;
  const open = () => {
    late = undefined;
    vi.mocked(enter.enterScreen).mockImplementationOnce(((_f: unknown, _s: unknown, _k: unknown, onLate: typeof late) => {
      late = onLate;
      return { fills: [], stop: () => {}, ended: new Promise<void>(() => {}) };
    }) as never);
  };
  const run = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('reach the body\'s fill player, from the batch\'s landing', async () => {
    const play = vi.fn();
    vi.mocked(useCue.useFill).mockReturnValue(play);
    open();
    renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    await run(500);
    expect(late, 'the body hands the entrance an onLate').toBeTypeOf('function');
    expect(play).not.toHaveBeenCalled();
    late!([at(0, 0), at(120, 1)]);
    await run(50);
    expect(play.mock.calls.map((c) => (c[0] as Fill).step)).toEqual([0]);
    await run(300);
    expect(play.mock.calls.map((c) => (c[0] as Fill).step)).toEqual([0, 1]);
  });
  test('stop with the body: nothing is played after the effect\'s cleanup', async () => {
    const play = vi.fn();
    vi.mocked(useCue.useFill).mockReturnValue(play);
    open();
    const { unmount } = renderInWorld(<Harness />, { path: '/characters' });
    press('to 2');
    await run(500);
    late!([at(200, 0)]);
    unmount();
    await run(1000);
    expect(play).not.toHaveBeenCalled();
  });
});
