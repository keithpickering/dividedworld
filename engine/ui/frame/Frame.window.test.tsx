/** The window toy's tests: the title bar the frame wears, and the window it opens, minimizes, closes and brings back (#2055 keeps them in their own file). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { useTipsStore } from '../tips/Tips.tsx';
import type { TipsStore } from '../tips/store.ts';
import { Leaving } from '../glass/Held.tsx';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Link, useNavigationGuard } from '../router.tsx';
import { PageTitle } from '../title.ts';
import { drawn, here, hud, pub, resetFrame, restoreFrame, setup, width } from './test-frame.tsx';

beforeEach(resetFrame);
afterEach(restoreFrame);

describe('the title bar: the frame wears it', () => {
  const group = () => screen.getByRole('group', { name: 'Window' });

  test('is drawn first, with the document\'s title in it', () => {
    setup(true, undefined, <PageTitle page="General" />);
    const bar = document.querySelector('.kb-titlebar')!;
    expect(bar).toBe(drawn()[0]);
    expect(bar).toHaveTextContent('General - Divided World');
    expect(document.title).toBe('General - Divided World');
  });

  test('signed in, Close is drawn and does not open My characters: the Menu does', async () => {
    window.history.replaceState(null, '', '/b/general?page=2');
    setup();
    await hud();
    await userEvent.click(await within(group()).findByRole('button', { name: 'Close' }));
    expect(here()).toBe('/');
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
  });

  test('signed out, Close is drawn too (and there is still no Menu), and it closes the window at the Index', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(false);
    await hud();
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed'));
    expect(here()).toBe('/');
  });

  test('draws Minimize enabled: it takes the window to the taskbar and the status line says so', async () => {
    setup();
    const min = within(group()).getByRole('button', { name: 'Minimize' });
    expect(min).not.toHaveAttribute('aria-disabled');
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('');
    await userEvent.click(min);
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('Window minimized.');
    expect(document.querySelector('.kb-window-status')).toHaveAttribute('role', 'status');
    const item = await waitFor(() => { const i = document.querySelector<HTMLElement>('button.kb-taskbar-item'); expect(i).not.toBeNull(); return i!; });
    expect(item).toHaveAccessibleName(document.title || 'Divided World');
    await waitFor(() => expect(document.activeElement).toBe(item));
    await userEvent.click(item);
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('');
    await waitFor(() => expect(document.activeElement).toBe(within(group()).getByRole('button', { name: 'Minimize' })));
  });

  describe('the caption travels (Task 5)', () => {
    /* A browser that animates: each animation waits until the test finishes it. */
    let runs: { done: () => void; frames: Keyframe[] }[];
    /* Where each part stands: the title bar, the item, the icon's picture, and the window's own left and width (the probe). */
    let boxes: Record<string, [number, number, number, number]>;
    beforeEach(() => {
      runs = [];
      boxes = { 'kb-titlebar': [10, 0, 800, 18], 'kb-taskbar-item': [100, 700, 150, 30], 'kb-desktop-icon-img': [20, 50, 32, 32], 'kb-zoom-probe': [6, 0, 808, 0] };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const key = Object.keys(boxes).find((k) => (k === 'kb-desktop-icon-img' ? this.matches('.kb-desktop-icon img') : this.classList.contains(k)));
        const [left, top, width, height] = key ? boxes[key]! : [0, 0, 0, 0];
        return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
      });
      document.documentElement.setAttribute('data-kb-motion', 'full');
      (Element.prototype as { animate?: unknown }).animate = function (frames: Keyframe[]) {
        let done!: () => void;
        const finished = new Promise<void>((r) => { done = r; });
        runs.push({ done, frames });
        return { finished, cancel: () => done() };
      };
    });
    afterEach(() => { delete (Element.prototype as { animate?: unknown }).animate; });
    const item = () => document.querySelector<HTMLElement>('button.kb-taskbar-item')!;
    const away = () => document.documentElement.getAttribute('data-kb-window');

    test('Minimize takes the window away at once and the item stays unseen until the zoom ends', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(away()).toBe('minimized');
      expect(runs).toHaveLength(1);
      expect(item().style.opacity).toBe('0');
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await waitFor(() => expect(document.activeElement).toBe(item()));
    });

    test('the item brings the window back only when its zoom resolves, and a press during the zoom is ignored', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs).toHaveLength(2);
      expect(away(), 'still away while it travels').toBe('minimized');
      await userEvent.click(item());
      expect(runs, 'the press during the zoom starts nothing').toHaveLength(2);
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(within(group()).getByRole('button', { name: 'Minimize' })));
    });

    test('a press on the item while Minimize\'s own zoom still runs is not lost: the window comes back when that zoom ends and its own has run', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await userEvent.click(item());
      expect(runs, 'the restore waits for the minimize zoom').toHaveLength(1);
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(runs).toHaveLength(2));
      expect(away()).toBe('minimized');
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
    });

    test('a press that waits on Minimize\'s zoom and is overtaken by a move starts nothing: no zoom flies over the open window', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await userEvent.click(item());
      expect(runs, 'the press waits on the minimize zoom').toHaveLength(1);
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      await act(async () => { await Promise.resolve(); });
      expect(runs, 'the waiting press starts no zoom once the window is back by the move').toHaveLength(1);
      expect(away()).toBeNull();
    });

    test('two presses on the item while Minimize\'s zoom runs bring one zoom back, not two', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await userEvent.click(item());
      await userEvent.click(item());
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(runs).toHaveLength(2));
      await act(async () => { await Promise.resolve(); });
      expect(runs, 'the second waiting press finds the zoom back running').toHaveLength(2);
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
    });

    test('a move that brings the window back during the zoom back ends that zoom: no caption flies over the open window', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs).toHaveLength(2);
      expect(document.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming')).toBe(true);
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      expect(document.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming'), 'the caption is gone the moment the window is back').toBe(false);
    });

    const px = (b: [number, number, number, number]): Keyframe => ({ left: `${b[0]}px`, top: `${b[1]}px`, width: `${b[2]}px`, height: `${b[3]}px` });

    test('the caption goes from the bar\'s box to the item\'s, and back from the item\'s box to the bar\'s, moved by a resize of the window', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(runs[0]!.frames).toEqual([px(boxes['kb-titlebar']!), px(boxes['kb-taskbar-item']!)]);
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      boxes['kb-zoom-probe'] = [0, 0, 908, 0];
      await userEvent.click(item());
      expect(runs[1]!.frames).toEqual([px(boxes['kb-taskbar-item']!), px([4, 0, 900, 18])]);
    });

    test('the icon\'s picture is where the zoom back starts', async () => {
      window.history.replaceState(null, '', '/');
      document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/icon.png">');
      setup();
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      fireEvent.doubleClick(document.querySelector('button.kb-desktop-icon')!);
      document.head.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
      expect(runs[0]!.frames).toEqual([px(boxes['kb-desktop-icon-img']!), px(boxes['kb-titlebar']!)]);
    });

    test('a zoom whose animation never ends is ended by the timer: the item is shown and the window comes back', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(item().style.opacity).toBe('0');
      await waitFor(() => expect(item().style.opacity).toBe(''), { timeout: 2000 });
      await userEvent.click(item());
      await waitFor(() => expect(away()).toBeNull(), { timeout: 2000 });
    });

    test('a zoom back that a move outlived does not reopen the window over a later Minimize', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs).toHaveLength(2);
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(away()).toBe('minimized');
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(runs.length).toBeGreaterThan(2));
      expect(away(), 'the old zoom\'s end did not open the window').toBe('minimized');
      expect(item().style.opacity, 'and did not show the item early').toBe('0');
      await act(async () => { runs[2]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      expect(away()).toBe('minimized');
    });

    test('a move that opens the window while Minimize\'s zoom runs drops it: nothing stays hidden, running or reopens', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs.length, 'the press starts the zoom back').toBe(3);
    });

    test('the icon brings the window back after its picture\'s zoom, and Close does not zoom', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      expect(away()).toBe('closed');
      expect(runs).toHaveLength(0);
      const icon = document.querySelector<HTMLElement>('button.kb-desktop-icon')!;
      fireEvent.doubleClick(icon);
      expect(runs).toHaveLength(1);
      expect(away()).toBe('closed');
      fireEvent.doubleClick(icon);
      expect(runs).toHaveLength(1);
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
    });

    test('a resize while the window is open reads the bar again, so the icon\'s zoom after Close lands where the bar now is', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      boxes['kb-titlebar'] = [40, 0, 700, 18];
      act(() => { window.dispatchEvent(new Event('resize')); });
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      fireEvent.doubleClick(document.querySelector<HTMLElement>('button.kb-desktop-icon')!);
      expect(runs[0]!.frames[1]).toEqual(px([40, 0, 700, 18]));
    });

    test('a resize while the window is away does not read the bar, which is not laid out then', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      /* Not laid out, the bar measures nothing. */
      boxes['kb-titlebar'] = [0, 0, 0, 0];
      act(() => { window.dispatchEvent(new Event('resize')); });
      fireEvent.doubleClick(document.querySelector<HTMLElement>('button.kb-desktop-icon')!);
      expect(runs[0]!.frames[1], 'the bar\'s place is the box read while open').toEqual(px([10, 0, 800, 18]));
    });

    test('reduced motion: nothing travels and the states change at once', async () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(item().style.opacity).toBe('');
      await userEvent.click(item());
      expect(away()).toBeNull();
      expect(runs).toHaveLength(0);
    });
  });

  test('Close on the Index closes at once, and the icon (focused, selected) brings the window back to the Index', async () => {
    window.history.replaceState(null, '', '/');
    setup();
    await hud();
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('Window closed.');
    expect(document.querySelector('.kb-taskbar-item')).toBeNull();
    const icon = document.querySelector<HTMLElement>('button.kb-desktop-icon')!;
    await waitFor(() => expect(document.activeElement).toBe(icon));
    expect(icon).toHaveAttribute('data-kb-selected');
    fireEvent.doubleClick(icon);
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    expect(here()).toBe('/');
  });

  test('the root\'s attribute is removed when the frame unmounts while the window is away', async () => {
    const { unmount } = setup();
    await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    unmount();
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  describe('Close goes through the router\'s guard', () => {
    let proceed: (() => void) | null = null;
    function Hold() {
      useNavigationGuard((p) => { proceed = p; return true; });
      return <p>holding</p>;
    }
    /* Mounted a render late, so its guard registers after the frame's own play guard (the router keeps one), as a screen's does once it has opened. */
    function Holding() {
      const [on, setOn] = useState(false);
      useEffect(() => setOn(true), []);
      return on ? <Hold /> : null;
    }
    beforeEach(() => { proceed = null; });

    test('a move the guard holds closes nothing until it proceeds', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Holding />);
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      expect(proceed).not.toBeNull();
      expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
      expect(here()).toBe('/b/general');
      act(() => proceed!());
      await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed'));
      expect(here()).toBe('/');
    });

    test('a guard that never proceeds leaves the window open and the address unchanged', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Holding />);
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      await new Promise((r) => setTimeout(r, 50));
      expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
      expect(here()).toBe('/b/general');
    });
  });

  test('a popped return to the entry Close made opens the window and does not close it', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
    await hud();
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed'));
    expect((window.history.state as { state: unknown }).state).toEqual({ closes: true });
    fireEvent.doubleClick(document.querySelector('button.kb-desktop-icon')!);
    await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
    await waitFor(() => expect(here()).toBe('/b/other'));
    act(() => window.history.back());
    await waitFor(() => expect(here()).toBe('/'));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('a move that lands while the window is away opens it', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
    await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    fireEvent.click(screen.getByRole('link', { name: 'elsewhere', hidden: true }));
    await waitFor(() => expect(here()).toBe('/b/other'));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('a frame held for the glass\'s exit and then present again shows the window open (the other way back from the glass)', async () => {
    /* The board is held under the glass until the glass has opened (web/src/App.tsx); a Back in that time brings back the same element, not a fresh frame. */
    let show: (on: boolean) => void = () => {};
    const Harness = ({ frame }: { readonly frame: ReactNode }) => {
      const [on, setOn] = useState(true);
      show = setOn;
      return <AnimatePresence initial={false}>{on && <Leaving key="board" holdUntil={() => () => {}}>{frame}</Leaving>}</AnimatePresence>;
    };
    setup(true, undefined, <p>page</p>, 'invite', 240, (id) => pub(id, id), 600, null, (frame) => <Harness frame={frame} />);
    await hud();
    await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    act(() => show(false));
    expect(document.querySelector('.kb-frame')).not.toBeNull();
    act(() => show(true));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  describe('the window\'s return and the scroll and focus it owes (the Task 3 quality review)', () => {
    /* The document's scroll, as the page would have it, and every scrollTo with whether the window was still away when it was called. */
    let y = 0;
    let calls: { y: number; away: boolean }[] = [];
    beforeEach(() => {
      y = 0;
      calls = [];
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
      vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, to: number) => { calls.push({ y: to, away: document.documentElement.hasAttribute('data-kb-window') }); y = to; }) as typeof window.scrollTo);
    });
    afterEach(() => { delete (window as { scrollY?: number }).scrollY; });
    const min = () => within(group()).getByRole('button', { name: 'Minimize' });
    const closeBtn = () => within(group()).getByRole('button', { name: 'Close' });
    const taskbar = () => document.querySelector<HTMLElement>('button.kb-taskbar-item')!;

    /** The board at y 300, a move to /b/other, and the window then minimized or closed there. */
    async function awayAtOther(how: 'minimize' | 'close') {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      y = 300;
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      calls = [];
      y = 40;
      if (how === 'minimize') await userEvent.click(min());
      else { await userEvent.click(closeBtn()); await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed')); }
    }

    test('a Back that lands while minimized finds the window open when the router restores the board\'s scroll', async () => {
      await awayAtOther('minimize');
      expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
      act(() => window.history.back());
      await waitFor(() => expect(here()).toBe('/b/general'));
      const restore = calls.find((c) => c.y === 300);
      expect(restore).toBeDefined();
      expect(restore!.away).toBe(false);
      expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    });

    test('a Back that lands while closed finds the window open when the router restores the scroll', async () => {
      await awayAtOther('close');
      /* Close left /b/other (kept at its scroll of 40) for the Index; Back returns to it. */
      act(() => window.history.back());
      await waitFor(() => expect(here()).toBe('/b/other'));
      const restore = calls.find((c) => c.y === 40);
      expect(restore).toBeDefined();
      expect(restore!.away).toBe(false);
    });

    test('a move that lands while away leaves focus on the page, as after any move', async () => {
      await awayAtOther('minimize');
      act(() => window.history.back());
      await waitFor(() => expect(here()).toBe('/b/general'));
      await waitFor(() => expect(document.activeElement).toBe(document.querySelector('main.kb-page')));
    });

    test('the away rule keeps the toasts\' live region and the toasts in the page, and names no catch-all class', async () => {
      setup();
      await hud();
      const frame = document.querySelector('.kb-frame')!;
      expect(frame.querySelector(':scope > .kb-toasts-live')).not.toBeNull();
      const css = readFileSync(join(process.cwd(), 'engine/ui/frame/frame.css'), 'utf8');
      const rule = /:root\[data-kb-window\] \.kb-frame > :not\(([^)]*)\)/u.exec(css)![1]!;
      expect(rule).toContain('.kb-toasts-live');
      expect(rule).toContain('.kb-toasts');
      expect(rule).not.toContain('.kb-visually-hidden');
    });

    test('the tips are held while the window is away, so no spotlight starts over a page that is not laid out, and let go when it is back', async () => {
      let tips: TipsStore | null = null;
      function Probe() { tips = useTipsStore(); return <p>page</p>; }
      setup(true, undefined, <Probe />);
      await screen.findByRole('region', { name: 'Game HUD' });
      expect(tips!.holding()).toBe(false);
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(tips!.holding()).toBe(true);
      await userEvent.click(await waitFor(() => { const i = document.querySelector<HTMLElement>('button.kb-taskbar-item'); expect(i).not.toBeNull(); return i!; }));
      expect(tips!.holding()).toBe(false);
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      expect(tips!.holding()).toBe(true);
    });

    test('the layers that follow a post are not drawn while the window is away (base.css, whoops.css)', () => {
      const rules = (f: string) => readFileSync(join(process.cwd(), f), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
      const base = rules('engine/ui/base.css');
      expect(base).toMatch(/:root\[data-kb-window\] canvas\.kb-shine-cling[^{}]*\{[^}]*display:\s*none/u);
      expect(base).toMatch(/:root\[data-kb-window\] canvas\[data-kb-landing\][^{}]*\{[^}]*display:\s*none/u);
      expect(base).toMatch(/:root\[data-kb-window\] \.kb-float[^{}]*\{[^}]*display:\s*none/u);
      expect(base).toMatch(/:root\[data-kb-window\] \.kb-tooltip-wrap[^{}]*\{[^}]*display:\s*none/u);
      /* The quote offer is placed once against the selection it read, which is in the hidden page. */
      expect(base).toMatch(/:root\[data-kb-window\] \.kb-selection-quote[^{}]*\{[^}]*display:\s*none/u);
      const whoops = rules('instances/divided-world/cards/whoops/whoops.css');
      expect(whoops).toMatch(/:root\[data-kb-window\] \.kb-whoops-cursor[^{}]*\{[^}]*display:\s*none/u);
      /* Confetti and drips read their post once and fly free: left alone. */
      expect(whoops).not.toMatch(/data-kb-window\][^{}]*kb-whoops-drips/u);
    });

    test('Minimize then the item puts the kept scroll back before paint, and focus on Minimize without scrolling', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup();
      await hud();
      y = 420;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      await userEvent.click(min());
      y = 0;
      calls = [];
      await userEvent.click(taskbar());
      expect(calls).toEqual([{ y: 420, away: false }]);
      await waitFor(() => expect(document.activeElement).toBe(min()));
      expect(focus.mock.calls.some(([o], i) => (focus.mock.contexts[i] as HTMLElement) === min() && (o as FocusOptions | undefined)?.preventScroll === true)).toBe(true);
    });

    test('Minimize, then a move to another page, and the kept scroll is not put back', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      y = 500;
      await userEvent.click(min());
      calls = [];
      fireEvent.click(screen.getByRole('link', { name: 'elsewhere', hidden: true }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      expect(calls.some((c) => c.y === 500)).toBe(false);
    });

    test('no scroll is restored after Close, and focus returns to Close after the icon without scrolling', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      y = 250;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      await userEvent.click(closeBtn());
      calls = [];
      fireEvent.doubleClick(document.querySelector('button.kb-desktop-icon')!);
      expect(calls.some((c) => c.y === 250)).toBe(false);
      await waitFor(() => expect(document.activeElement).toBe(closeBtn()));
      expect(focus.mock.calls.some(([o], i) => (focus.mock.contexts[i] as HTMLElement) === closeBtn() && (o as FocusOptions | undefined)?.preventScroll === true)).toBe(true);
    });
  });

  test('the toolbar has no Full Screen button, wherever full screen is supported', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
    setup();
    expect(within(screen.getByRole('toolbar', { name: 'Browser' })).queryByRole('button', { name: /Full Screen/u })).toBeNull();
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
  });

  describe('Maximize', () => {
    let element: Element | null = null;
    const request = vi.fn(async () => {});
    const exit = vi.fn(async () => {});
    const change = (to: Element | null) => act(() => { element = to; document.dispatchEvent(new Event('fullscreenchange')); });
    beforeEach(() => {
      element = null;
      request.mockClear(); exit.mockClear();
      Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
      Object.defineProperty(document, 'fullscreenElement', { get: () => element, configurable: true });
      Object.defineProperty(document.documentElement, 'requestFullscreen', { value: request, configurable: true });
      Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true });
    });
    afterEach(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }); });

    test('is drawn, disabled and doing nothing, where full screen is unsupported', () => {
      Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
      setup();
      const max = within(group()).getByRole('button', { name: 'Maximize' });
      expect(max).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(max);
      expect(request).not.toHaveBeenCalled();
    });

    test('sits between Minimize and Close, requests full screen, and becomes Restore, which exits', async () => {
      setup();
      await hud();
      await within(group()).findByRole('button', { name: 'Close' });
      const names = Array.from(group().querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
      expect(names).toEqual(['Minimize', 'Maximize', 'Close']);
      fireEvent.click(within(group()).getByRole('button', { name: 'Maximize' }));
      await act(async () => { await Promise.resolve(); });
      expect(request).toHaveBeenCalledTimes(1);
      change(document.documentElement);
      fireEvent.click(within(group()).getByRole('button', { name: 'Restore' }));
      await act(async () => { await Promise.resolve(); });
      expect(exit).toHaveBeenCalledTimes(1);
      change(null);
      expect(within(group()).getByRole('button', { name: 'Maximize' })).toBeInTheDocument();
    });
  });

  test('is drawn in the inactive gray while the window has no focus', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    setup();
    const bar = document.querySelector('.kb-titlebar')!;
    expect(bar).toHaveAttribute('data-kb-active', 'true');
    act(() => { vi.spyOn(document, 'hasFocus').mockReturnValue(false); window.dispatchEvent(new Event('blur')); });
    expect(bar).toHaveAttribute('data-kb-active', 'false');
  });
});
