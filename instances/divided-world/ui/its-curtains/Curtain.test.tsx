/**
 * The curtain itself (docs/plans/2026-11-23-its-curtains-plan.md, Task 6; the owner's approved bench, 2026-11-25): its button and label, the press that opens
 * it and the presses that do not (a drag, a scroll, a selection), reduced motion, the drumroll's rules (a moved mouse, or the reader's line on a touch
 * screen), and the three sounds of an opening, in order. `useSound` is faked so a test sees what plays and what loops; jsdom has no layout, so a test that
 * needs the curtain on the line gives it a box there.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { CoveredCtx } from '../../../../engine/ui/thread/cover.tsx';
import { __stopConfetti, throwConfetti } from '../confetti/canvas.ts';
import { colorsOf, confettiThrow, seedOf, type From } from '../confetti/paper.ts';
import { FABRICS } from '../../cards/its-curtains.ts';
import { drapeSections, pleatSlice, swagArt } from './drawing.ts';
import { Curtain, __resetPointer, type CurtainProps } from './Curtain.tsx';
import { TUNING } from './tuning.ts';

const hub = vi.hoisted(() => ({
  handle: { setGain: vi.fn(), stop: vi.fn() },
  play: vi.fn(async (_key: string, _opts?: unknown) => null),
  loop: vi.fn(),
}));
vi.mock('../confetti/canvas.ts', async (original) => {
  const actual = await original<typeof import('../confetti/canvas.ts')>();
  return { ...actual, throwConfetti: vi.fn(actual.throwConfetti) };
});
vi.mock('./drawing.ts', async (original) => {
  const actual = await original<typeof import('./drawing.ts')>();
  return { ...actual, swagArt: vi.fn(actual.swagArt) };
});
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: hub.play, loop: hub.loop, caption: vi.fn() }) };
});

const label = (name = 'Open the curtain') => screen.getByRole('button', { name });
const mount = (over: Partial<CurtainProps> = {}, world: Parameters<typeof renderInWorld>[1] = {}) => {
  const onOpened = vi.fn();
  const view = renderInWorld(<Curtain fabric="red" seed="play-1" n={1} total={1} onOpened={onOpened} {...over} />, world);
  return { onOpened, ...view };
};
const reduce = () => document.documentElement.setAttribute('data-kb-motion', 'reduce');
const BOX = (top: number, bottom: number) => ({ x: 0, y: top, left: 0, top, right: 400, bottom, width: 400, height: bottom - top, toJSON: () => ({}) });
const canvases = () => document.querySelectorAll('canvas');
/** A frame queue the test flushes: `requestAnimationFrame` asks for nothing until it is. */
function frames() {
  const queue = new Map<number, FrameRequestCallback>();
  let next = 0;
  const raf = vi.fn((cb: FrameRequestCallback) => { queue.set(++next, cb); return next; });
  const caf = vi.fn((id: number) => { queue.delete(id); });
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', caf);
  return { raf, caf, pending: () => queue.size, flush: () => { const run = [...queue.values()]; queue.clear(); for (const cb of run) cb(performance.now()); } };
}
const touchPage = () => { window.matchMedia = vi.fn((q: string) => ({ matches: q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} })) as never; };
const sizeBoxes = (w: number, h: number) => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { get: () => w, configurable: true });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { get: () => h, configurable: true });
};
const scrollListeners = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter((c) => c[0] === 'scroll' || c[0] === 'resize');

beforeEach(() => {
  vi.mocked(swagArt).mockClear();
  vi.mocked(throwConfetti).mockClear();
  hub.loop.mockReset().mockImplementation(() => hub.handle);
  hub.play.mockClear();
  hub.handle.setGain.mockClear();
  hub.handle.stop.mockClear();
  __resetPointer();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ setTransform() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1 })) as never;
});
afterEach(() => {
  cleanup();
  __stopConfetti();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
  delete (HTMLElement.prototype as { clientHeight?: unknown }).clientHeight;
  window.getSelection()?.removeAllRanges();
  document.getElementById('elsewhere')?.remove();
  document.documentElement.removeAttribute('data-kb-motion');
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  delete (window as { matchMedia?: unknown }).matchMedia;
});

const selectElsewhere = (): void => {
  const p = document.getElementById('elsewhere') ?? document.body.appendChild(Object.assign(document.createElement('p'), { id: 'elsewhere', textContent: 'Words the reader marked' }));
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.selectAllChildren(p);
};

describe('the button', () => {
  test('is one button labeled "Open the curtain", with the engine\'s over-ink mark', () => {
    mount();
    expect(label()).toHaveAttribute('data-kb-over-ink');
  });

  test('says which of a stack it is, counting from the outermost', () => {
    mount({ n: 2, total: 3 });
    expect(label('Open the curtain, 2 of 3')).toBeInTheDocument();
  });

  test('draws the curtain under it, in its fabric, when there is one', () => {
    const { container } = mount({ fabric: 'red', under: 'royal-blue' });
    expect(container.querySelector('[data-dw-under][data-dw-fabric="royal-blue"]')).not.toBeNull();
    expect(container.querySelector('button[data-dw-fabric="red"]')).not.toBeNull();
  });
});

describe('opening', () => {
  test('a click opens it after the halves are out, never before', () => {
    vi.useFakeTimers();
    const { onOpened } = mount();
    fireEvent.click(label(), { detail: 1 });
    act(() => { vi.advanceTimersByTime(TUNING.openMs - 1); });
    expect(onOpened).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(TUNING.settleMs + 1); });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('a second press while it opens opens nothing more', () => {
    vi.useFakeTimers();
    const { onOpened } = mount();
    fireEvent.click(label(), { detail: 1 });
    fireEvent.click(label(), { detail: 1 });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('Enter opens it', async () => {
    reduce();
    const user = userEvent.setup();
    const { onOpened } = mount();
    await user.tab();
    expect(label()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('Space opens it', async () => {
    reduce();
    const user = userEvent.setup();
    const { onOpened } = mount();
    await user.tab();
    await user.keyboard(' ');
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('a click that ends a 12 px drag opens nothing, and one that moved 3 px does', () => {
    reduce();
    const { onOpened } = mount();
    fireEvent.pointerDown(label(), { clientX: 0, clientY: 0, pointerType: 'mouse' });
    fireEvent.click(label(), { clientX: 12, clientY: 0, detail: 1 });
    expect(onOpened).not.toHaveBeenCalled();
    fireEvent.pointerDown(label(), { clientX: 0, clientY: 0, pointerType: 'mouse' });
    fireEvent.click(label(), { clientX: 3, clientY: 0, detail: 1 });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('a click after the page scrolled since the press went down opens nothing (a tap that only stopped a fling)', () => {
    reduce();
    const { onOpened } = mount();
    fireEvent.pointerDown(label(), { clientX: 0, clientY: 0, pointerType: 'touch' });
    Object.defineProperty(window, 'scrollY', { value: 40, configurable: true });
    fireEvent.click(label(), { clientX: 0, clientY: 0, detail: 1 });
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a click that ends a text selection opens nothing', () => {
    reduce();
    const { onOpened } = mount();
    fireEvent.pointerDown(label(), { clientX: 0, clientY: 0, pointerType: 'mouse' });
    selectElsewhere();
    fireEvent.click(label(), { detail: 1 });
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a selection the reader already had elsewhere on the page does not swallow the press', () => {
    reduce();
    const { onOpened } = mount();
    selectElsewhere();
    fireEvent.pointerDown(label(), { clientX: 0, clientY: 0, pointerType: 'mouse' });
    fireEvent.click(label(), { detail: 1 });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('a keyboard press opens it though the page has a selection', () => {
    reduce();
    const { onOpened } = mount();
    selectElsewhere();
    fireEvent.click(label(), { detail: 0 });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('under reduced motion it opens at once, with no confetti canvas, and still plays all three sounds in order', () => {
    reduce();
    const { onOpened } = mount();
    fireEvent.click(label(), { detail: 1 });
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(canvases()).toHaveLength(0);
    expect(hub.play.mock.calls.map((c) => c[0])).toEqual(['its-curtains.crash', 'its-curtains.whoosh', 'its-curtains.tada']);
  });
});

describe('a swipe outward from the gap', () => {
  /* The curtain is 400 px wide, so its gap is at x = 200 and the swipe starts within TUNING.swipe.seamPercent of the width either side of it. */
  const boxed = () => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX(0, 300) as DOMRect);
  const far = TUNING.swipe.minPx + 2;
  const swipe = (from: number, dx: number, dy = 0, pointerType = 'touch') => {
    fireEvent.pointerDown(label(), { clientX: from, clientY: 100, pointerType, buttons: 1 });
    fireEvent.pointerMove(label(), { clientX: from + dx, clientY: 100 + dy, pointerType, buttons: 1 });
  };

  test('a touch swipe from the gap to the right opens it, as a press does, before any click', () => {
    vi.useFakeTimers();
    boxed();
    const { onOpened } = mount();
    swipe(205, far);
    expect(hub.play.mock.calls.map((c) => c[0])).toContain('its-curtains.crash');
    act(() => { vi.advanceTimersByTime(TUNING.openMs + TUNING.settleMs + 1); });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('a swipe from the gap to the left opens it, and so does a mouse drag', () => {
    reduce();
    boxed();
    const a = mount();
    swipe(195, -far);
    expect(a.onOpened).toHaveBeenCalledTimes(1);
    cleanup();
    const b = mount();
    swipe(200, far, 0, 'mouse');
    expect(b.onOpened).toHaveBeenCalledTimes(1);
  });

  test('the click that ends the swipe opens nothing more', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    swipe(200, far);
    fireEvent.click(label(), { clientX: 200 + far, clientY: 100, detail: 1 });
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('a swipe that starts on a half, away from the gap, opens nothing, nor does the click that ends it', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    swipe(60, far);
    fireEvent.click(label(), { clientX: 60 + far, clientY: 100, detail: 1 });
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a swipe shorter than the least distance opens nothing yet', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    swipe(200, TUNING.swipe.minPx - 2);
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a move that is mostly up or down (a scroll) opens nothing', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    swipe(200, far, far);
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a swipe after the page scrolled since the finger went down opens nothing', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    fireEvent.pointerDown(label(), { clientX: 200, clientY: 100, pointerType: 'touch', buttons: 1 });
    Object.defineProperty(window, 'scrollY', { value: 40, configurable: true });
    fireEvent.pointerMove(label(), { clientX: 200 + far, clientY: 100, pointerType: 'touch', buttons: 1 });
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a swipe the browser cancelled (it took the gesture) opens nothing on a later move', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    fireEvent.pointerDown(label(), { clientX: 200, clientY: 100, pointerType: 'touch', buttons: 1 });
    fireEvent.pointerCancel(label(), { pointerType: 'touch' });
    fireEvent.pointerMove(label(), { clientX: 200 + far, clientY: 100, pointerType: 'touch', buttons: 1 });
    expect(onOpened).not.toHaveBeenCalled();
  });

  test('a mouse that only moves over the gap, with no button down, opens nothing, even after a press that was let go off the curtain', () => {
    reduce();
    boxed();
    const { onOpened } = mount();
    fireEvent.pointerDown(label(), { clientX: 200, clientY: 100, pointerType: 'mouse', buttons: 1 });
    fireEvent.pointerMove(label(), { clientX: 200, clientY: 100, pointerType: 'mouse' });
    fireEvent.pointerMove(label(), { clientX: 200 + far, clientY: 100, pointerType: 'mouse' });
    expect(onOpened).not.toHaveBeenCalled();
  });
});

describe('the sounds', () => {
  const GROUP = { group: 'its-curtains', voices: 3 };

  test('crash at once, whoosh as the halves start, tada before they are fully out, and the confetti thrown at 40% of the open', () => {
    vi.useFakeTimers();
    mount();
    fireEvent.click(label(), { detail: 1 });
    expect(hub.play.mock.calls).toEqual([['its-curtains.crash', GROUP]]);
    act(() => { vi.advanceTimersByTime(TUNING.whooshAfterMs); });
    expect(hub.play.mock.calls.map((c) => c[0])).toEqual(['its-curtains.crash', 'its-curtains.whoosh']);
    expect(canvases()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(Math.round((TUNING.openMs * TUNING.confetti.startPercent) / 100)); });
    expect(canvases()).toHaveLength(1);
    expect(hub.play).toHaveBeenCalledTimes(2);
    act(() => { vi.advanceTimersByTime(TUNING.openMs - TUNING.tadaBeforeEndMs - Math.round((TUNING.openMs * TUNING.confetti.startPercent) / 100)); });
    expect(hub.play.mock.calls).toEqual([['its-curtains.crash', GROUP], ['its-curtains.whoosh', GROUP], ['its-curtains.tada', GROUP]]);
  });

  test('the curtain throws confettiThrow(seedOf(id), its content area\'s size, colorsOf([the fabric\'s light shade]), from both corners), at its own root', () => {
    vi.useFakeTimers();
    sizeBoxes(400, 300);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX(0, 300) as DOMRect);
    const { container } = mount({ fabric: 'red', seed: 'play-1' });
    fireEvent.click(label(), { detail: 1 });
    expect(throwConfetti).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(Math.round((TUNING.openMs * TUNING.confetti.startPercent) / 100)); });
    expect(throwConfetti).toHaveBeenCalledTimes(1);
    const [at, thrown] = vi.mocked(throwConfetti).mock.calls[0]!;
    expect(at).toBe(container.querySelector('.dw-curtain'));
    const expected = (fabric: keyof typeof FABRICS, id: string, from: From) => {
      const t = confettiThrow(seedOf(id), { w: 400, h: 300 }, colorsOf([FABRICS[fabric].light]), from);
      t.advance(0.5);
      return t;
    };
    thrown.advance(0.5);
    const same = expected('red', 'play-1', { kind: 'corners' });
    expect(thrown.sheets()).toEqual(same.sheets());
    expect(thrown.ribbons()).toEqual(same.ribbons());
    /* Each part of the throw is told apart by the others: a swapped fabric, source or seed is a different throw. */
    for (const other of [expected('gold', 'play-1', { kind: 'corners' }), expected('red', 'play-1', { kind: 'mouth', x: 200, y: 240 }), expected('red', 'play-2', { kind: 'corners' })]) {
      expect(thrown.sheets()).not.toEqual(other.sheets());
    }
  });

  test('the drumroll stops when it opens', () => {
    vi.useFakeTimers();
    mount();
    fireEvent.pointerEnter(label(), { clientX: 5, clientY: 5, pointerType: 'mouse' });
    fireEvent.pointerMove(label(), { clientX: 6, clientY: 6, pointerType: 'mouse' });
    expect(hub.loop).toHaveBeenCalledTimes(1);
    fireEvent.click(label(), { detail: 1 });
    expect(hub.handle.stop).toHaveBeenCalledWith(TUNING.drumFadeOnOpenMs);
  });
});

describe('the drumroll', () => {
  test('with a mouse it starts on a moved pointer, not on an enter at the last-known position, and fades out on leave', () => {
    mount({ seed: 'play-9' });
    fireEvent.pointerEnter(label(), { clientX: 5, clientY: 5, pointerType: 'mouse' });
    expect(hub.loop).not.toHaveBeenCalled();
    fireEvent.pointerMove(label(), { clientX: 5, clientY: 5, pointerType: 'mouse' });
    expect(hub.loop).not.toHaveBeenCalled();
    fireEvent.pointerMove(label(), { clientX: 8, clientY: 5, pointerType: 'mouse' });
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(hub.loop).toHaveBeenCalledWith('its-curtains.drumroll', { group: 'its-curtains', id: 'play-9' });
    expect(hub.handle.setGain).toHaveBeenCalledWith(1);
    fireEvent.pointerLeave(label(), { pointerType: 'mouse' });
    expect(hub.handle.stop).toHaveBeenCalledWith(TUNING.drumFadeMs);
  });

  test('a finger moving over it is no mouse, and starts nothing', () => {
    mount();
    fireEvent.pointerEnter(label(), { clientX: 5, clientY: 5, pointerType: 'touch' });
    fireEvent.pointerMove(label(), { clientX: 8, clientY: 5, pointerType: 'touch' });
    expect(hub.loop).not.toHaveBeenCalled();
  });

  test('on a touch-only page it plays while the curtain crosses the reader\'s line, and stops when it leaves', () => {
    touchPage();
    const f = frames();
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    let rect = BOX(100, 500);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => rect as DOMRect);
    mount();
    /* the line is half way down the 800 px window, 400 px, and the curtain is across it */
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(hub.handle.setGain).toHaveBeenCalledWith(1);
    rect = BOX(450, 900);
    act(() => { window.dispatchEvent(new Event('scroll')); f.flush(); });
    expect(hub.handle.stop).toHaveBeenCalledWith(TUNING.drumFadeMs);
    rect = BOX(100, 500);
    act(() => { window.dispatchEvent(new Event('scroll')); f.flush(); });
    expect(hub.loop).toHaveBeenCalledTimes(2);
  });

  test('the line is the instance\'s Laugh Track line where it sets one', () => {
    window.matchMedia = vi.fn((q: string) => ({ matches: q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => BOX(100, 300) as DOMRect);
    mount({}, { settings: { cardSettings: { 'laughTrack.line': 30 } } });
    /* 30% of 800 is 240: inside 100 to 300 */
    expect(hub.loop).toHaveBeenCalledTimes(1);
  });

  test('a mouse page does not read the line: a desktop curtain across the line plays nothing until the mouse moves', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => BOX(100, 500) as DOMRect);
    mount();
    expect(hub.loop).not.toHaveBeenCalled();
  });

  test('it stops when the curtain goes', () => {
    const { unmount } = mount();
    fireEvent.pointerMove(label(), { clientX: 1, clientY: 1, pointerType: 'mouse' });
    fireEvent.pointerMove(label(), { clientX: 2, clientY: 1, pointerType: 'mouse' });
    expect(hub.loop).toHaveBeenCalledTimes(1);
    unmount();
    expect(hub.handle.stop).toHaveBeenCalled();
  });
});

describe('forced colors and the focus ring', () => {
  test('the button is the drawn panel, with the label in it for a reader the pictures do not reach', () => {
    mount({ n: 1, total: 2 });
    expect(label('Open the curtain, 1 of 2').querySelector('.dw-curtain-label')).toHaveTextContent('Open the curtain, 1 of 2');
  });
});

describe('the page\'s one scroll listener', () => {
  test('a mouse page adds none, however many curtains', () => {
    const add = vi.spyOn(window, 'addEventListener');
    for (let i = 0; i < 4; i++) mount();
    expect(scrollListeners(add)).toEqual([]);
  });

  test('a touch page has one scroll and one resize listener for all its curtains, coalesced to one frame, and none once they are gone', () => {
    touchPage();
    const f = frames();
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const all = Array.from({ length: 6 }, () => mount({ seed: 'p' }));
    expect(scrollListeners(add).map((c) => c[0])).toEqual(['scroll', 'resize']);
    expect(scrollListeners(add).every((c) => (c[2] as AddEventListenerOptions).passive === true)).toBe(true);
    const rects = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    act(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('scroll')); });
    expect(f.pending()).toBe(1);
    rects.mockClear();
    act(() => { f.flush(); });
    expect(rects).toHaveBeenCalledTimes(6);
    for (const m of all) m.unmount();
    expect(scrollListeners(remove).map((c) => c[0]).sort()).toEqual(['resize', 'scroll']);
  });

  test('a mouse that has moved ends a touch curtain\'s claim on it', () => {
    touchPage();
    const f = frames();
    const remove = vi.spyOn(window, 'removeEventListener');
    mount();
    act(() => { document.dispatchEvent(new PointerEvent('pointermove', { clientX: 4, clientY: 4, pointerType: 'mouse' } as PointerEventInit)); });
    expect(scrollListeners(remove)).toEqual([]);
    act(() => { window.dispatchEvent(new Event('scroll')); f.flush(); });
    expect(scrollListeners(remove).map((c) => c[0]).sort()).toEqual(['resize', 'scroll']);
  });
});

describe('a cover taller than the window', () => {
  let observed: { cb: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }[];
  const spotMove = () => document.querySelector<HTMLElement>('.dw-curtain-spot')!.style.transform;
  beforeEach(() => {
    observed = [];
    vi.stubGlobal('IntersectionObserver', class {
      disconnect = vi.fn();
      constructor(public cb: IntersectionObserverCallback) { observed.push(this); }
      observe() {}
      unobserve() {}
    });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  });
  const see = (i: boolean) => act(() => { observed.at(-1)!.cb([{ isIntersecting: i } as IntersectionObserverEntry], {} as IntersectionObserver); });

  test('keeps its resting spotlights on the visible part as the page scrolls, only while it is in view', () => {
    const f = frames();
    sizeBoxes(400, 3000);
    let rect = BOX(0, 3000);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => rect as DOMRect);
    const add = vi.spyOn(window, 'addEventListener');
    mount();
    expect(scrollListeners(add)).toEqual([]);
    see(true);
    expect(scrollListeners(add).map((c) => c[0])).toEqual(['scroll', 'resize']);
    const first = spotMove();
    rect = BOX(-2000, 1000);
    act(() => { window.dispatchEvent(new Event('scroll')); f.flush(); });
    const second = spotMove();
    expect(second).not.toBe(first);
    see(false);
    rect = BOX(-500, 2500);
    act(() => { window.dispatchEvent(new Event('scroll')); f.flush(); });
    expect(spotMove()).toBe(second);
  });

  test('draws once as it comes into view, and a short cover is not watched at all', () => {
    sizeBoxes(400, 3000);
    let rect = BOX(0, 3000);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => rect as DOMRect);
    mount();
    const before = spotMove();
    rect = BOX(-2000, 1000);
    see(true);
    expect(spotMove()).not.toBe(before);
    cleanup();
    observed.length = 0;
    sizeBoxes(400, 300);
    mount();
    expect(observed).toHaveLength(0);
  });
});

describe('reduced motion', () => {
  test('throws no confetti, not even at the moment the throw would be', () => {
    vi.useFakeTimers();
    reduce();
    const { onOpened } = mount();
    fireEvent.click(label(), { detail: 1 });
    expect(onOpened).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(Math.round((TUNING.openMs * TUNING.confetti.startPercent) / 100) + TUNING.openMs + TUNING.settleMs); });
    expect(throwConfetti).not.toHaveBeenCalled();
    expect(canvases()).toHaveLength(0);
  });

  test('runs no spotlight frame loop: the spots are drawn once on a hot change', () => {
    reduce();
    const f = frames();
    mount();
    const spot = document.querySelector<HTMLElement>('.dw-curtain-spot')!;
    const dim = spot.style.getPropertyValue('--dw-spot-a');
    fireEvent.pointerMove(label(), { clientX: 1, clientY: 1, pointerType: 'mouse' });
    fireEvent.pointerMove(label(), { clientX: 9, clientY: 1, pointerType: 'mouse' });
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(f.raf).not.toHaveBeenCalled();
    expect(spot.style.getPropertyValue('--dw-spot-a')).not.toBe(dim);
    fireEvent.pointerLeave(label(), { pointerType: 'mouse' });
    expect(spot.style.getPropertyValue('--dw-spot-a')).toBe(dim);
  });
});

describe('the swags', () => {
  test('are worked out once per curtain, though the one under it is drawn too', () => {
    sizeBoxes(400, 300);
    mount({ under: 'gold' });
    expect(swagArt).toHaveBeenCalledTimes(1);
  });
});

describe('the pictures', () => {
  const pleatsOf = (half: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(`.dw-curtain-button .dw-curtain-${half} .dw-curtain-pleat`)];

  test('each pleat is set to its own part of the pictures, and the root to the heading and hem heights', () => {
    sizeBoxes(400, 300);
    const { container } = mount();
    const n = TUNING.shape.pleatsPerHalf;
    pleatsOf('left').forEach((el, i) => expect(el.style.getPropertyValue('--dw-slice')).toBe(`${pleatSlice(i, false, n)}%`));
    pleatsOf('right').forEach((el, i) => expect(el.style.getPropertyValue('--dw-slice')).toBe(`${pleatSlice(i, true, n)}%`));
    expect(pleatsOf('left')).toHaveLength(n);
    const sections = drapeSections(300);
    const rootEl = container.querySelector<HTMLElement>('.dw-curtain')!;
    expect(rootEl.style.getPropertyValue('--dw-drape-top')).toBe(`${sections.top}px`);
    expect(rootEl.style.getPropertyValue('--dw-drape-hem')).toBe(`${sections.hem}px`);
    expect(rootEl.style.getPropertyValue('--dw-drape-run')).toBe(`${300 - sections.top - sections.hem}px`);
  });

  test('on a short box the heading and the hem take their shares of its height', () => {
    sizeBoxes(400, 100);
    const { container } = mount();
    const rootEl = container.querySelector<HTMLElement>('.dw-curtain')!;
    expect(rootEl.style.getPropertyValue('--dw-drape-top')).toBe('44px');
    expect(rootEl.style.getPropertyValue('--dw-drape-hem')).toBe('34px');
    expect(rootEl.style.getPropertyValue('--dw-drape-run')).toBe('22px');
  });

  test('the heading, the run and the hem are whole pixels laid from the top that add up to the box rounded up, from the fractional height the observer reports', () => {
    let measure: ((entries: { contentRect: { height: number } }[]) => void) | null = null;
    vi.stubGlobal('ResizeObserver', class { constructor(cb: typeof measure) { measure = cb; } observe(): void {} disconnect(): void {} });
    sizeBoxes(400, 300);
    const { container } = mount();
    const rootEl = container.querySelector<HTMLElement>('.dw-curtain')!;
    act(() => { measure!([{ contentRect: { height: 300.4 } }]); });
    const sections = drapeSections(301);
    expect(rootEl.style.getPropertyValue('--dw-drape-top')).toBe(`${sections.top}px`);
    expect(rootEl.style.getPropertyValue('--dw-drape-hem')).toBe(`${sections.hem}px`);
    expect(rootEl.style.getPropertyValue('--dw-drape-run')).toBe(`${301 - sections.top - sections.hem}px`);
    act(() => { measure!([{ contentRect: { height: 413.6 } }]); });
    expect(rootEl.style.getPropertyValue('--dw-drape-run')).toBe(`${414 - drapeSections(414).top - drapeSections(414).hem}px`);
  });

  test('the heading and the hem follow the box when it is measured again', () => {
    let measure: ((entries: { contentRect: { height: number } }[]) => void) | null = null;
    vi.stubGlobal('ResizeObserver', class { constructor(cb: typeof measure) { measure = cb; } observe(): void {} disconnect(): void {} });
    sizeBoxes(400, 300);
    const { container } = mount();
    const rootEl = container.querySelector<HTMLElement>('.dw-curtain')!;
    expect(rootEl.style.getPropertyValue('--dw-drape-top')).toBe(`${drapeSections(300).top}px`);
    sizeBoxes(400, 100);
    act(() => { measure!([{ contentRect: { height: 100 } }]); });
    expect(rootEl.style.getPropertyValue('--dw-drape-top')).toBe('44px');
    expect(rootEl.style.getPropertyValue('--dw-drape-hem')).toBe('34px');
  });

  test('the swags carry n + 1 tassel pictures, each with no alt text, not draggable and decoded off the main thread', () => {
    sizeBoxes(400, 300);
    mount();
    const swags = document.querySelector('.dw-curtain-button .dw-curtain-swags')!;
    const imgs = [...swags.querySelectorAll('img')];
    expect(imgs).toHaveLength(TUNING.shape.swags + 1);
    expect(swags.querySelector('.dw-curtain-swag-cloth')).not.toBeNull();
    expect(swags.querySelector('.dw-curtain-swag-trim')).not.toBeNull();
    const art = swagArt(400, TUNING.shape.swags, TUNING.shape.swagHeightPx);
    imgs.forEach((img, i) => {
      const t = art.tassels[i]!;
      expect([img.style.left, img.style.top, img.style.width, img.style.height]).toEqual([`${t.x}px`, `${t.y}px`, `${t.w}px`, `${t.h}px`]);
    });
    for (const img of imgs) {
      expect(img.getAttribute('alt')).toBe('');
      expect(img.getAttribute('draggable')).toBe('false');
      expect(img.getAttribute('decoding')).toBe('async');
      expect(img.getAttribute('src')).toMatch(/tassel/u);
    }
  });

  test('the swags are as tall as the art', () => {
    sizeBoxes(400, 300);
    mount();
    const art = swagArt(400, TUNING.shape.swags, TUNING.shape.swagHeightPx);
    expect((document.querySelector('.dw-curtain-button .dw-curtain-swags') as HTMLElement).style.height).toBe(`${art.height}px`);
  });

  test('the glint strokes the trim and fills the specks, with no beads and no shape', () => {
    sizeBoxes(400, 300);
    mount();
    const art = swagArt(400, TUNING.shape.swags, TUNING.shape.swagHeightPx);
    const glint = document.querySelector('.dw-curtain-button .dw-curtain-swags-glint')!;
    const trim = glint.querySelector('defs path')!;
    expect(trim.getAttribute('d')).toBe(art.trim);
    expect(glint.querySelectorAll('defs circle')).toHaveLength(art.specks.length);
    expect(document.querySelectorAll('.dw-curtain-swags svg path')).toHaveLength(1);
    expect(document.querySelector('.dw-curtain-swags-main')).toBeNull();
    expect(glint.querySelector('use[stroke]')).not.toBeNull();
  });

  describe('the glint, wired up', () => {
    const glintOf = () => document.querySelector('.dw-curtain-button .dw-curtain-swags-glint')!;
    const groups = () => [...glintOf().querySelectorAll(':scope > g')];
    const gradients = () => [...glintOf().querySelectorAll('defs radialGradient')];
    const idOfUrl = (v: string | null) => /^url\(#(.+)\)$/u.exec(v ?? '')![1]!;
    const idOfHref = (v: string | null) => v!.replace(/^#/u, '');

    test('has two gradients and two groups; each group strokes the art\'s trim and fills its specks with its own gradient', () => {
      sizeBoxes(400, 300);
      mount();
      const art = swagArt(400, TUNING.shape.swags, TUNING.shape.swagHeightPx);
      const glint = glintOf();
      expect(gradients()).toHaveLength(2);
      expect(groups()).toHaveLength(2);
      const ids = gradients().map((g) => g.getAttribute('id')!);
      expect(new Set(ids).size).toBe(2);
      const sw = Math.round(art.trimWidth * 0.7 * 100) / 100;
      const dy = Math.round(-art.trimWidth * 0.15 * 100) / 100;
      groups().forEach((g, i) => {
        const uses = [...g.querySelectorAll('use')];
        expect(uses).toHaveLength(2);
        const stroke = uses[0]!; const fill = uses[1]!;
        const path = document.getElementById(idOfHref(stroke.getAttribute('href')))!;
        expect(path.tagName.toLowerCase()).toBe('path');
        expect(path.getAttribute('d')).toBe(art.trim);
        expect(glint.contains(path)).toBe(true);
        expect(idOfUrl(stroke.getAttribute('stroke'))).toBe(ids[i]);
        expect(document.getElementById(ids[i]!)).toBe(gradients()[i]);
        expect(stroke.getAttribute('fill')).toBe('none');
        expect(stroke.getAttribute('stroke-width')).toBe(String(sw));
        expect(stroke.getAttribute('transform')).toBe(`translate(0 ${dy})`);
        const specks = document.getElementById(idOfHref(fill.getAttribute('href')))!;
        expect(specks.tagName.toLowerCase()).toBe('g');
        expect(specks.querySelectorAll('circle')).toHaveLength(art.specks.length);
        art.specks.forEach((b, k) => {
          const c = specks.querySelectorAll('circle')[k]!;
          expect([c.getAttribute('cx'), c.getAttribute('cy'), c.getAttribute('r')]).toEqual([String(b.x), String(b.y), String(b.r)]);
        });
        expect(idOfUrl(fill.getAttribute('fill'))).toBe(ids[i]);
      });
    });

    test('the spotlights move the gradients and light the groups', () => {
      reduce();
      sizeBoxes(400, 300);
      mount();
      const read = () => ({
        grads: gradients().map((g) => g.getAttribute('gradientTransform') ?? ''),
        ops: groups().map((g) => g.getAttribute('opacity')),
      });
      const dim = read();
      fireEvent.pointerMove(label(), { clientX: 1, clientY: 1, pointerType: 'mouse' });
      fireEvent.pointerMove(label(), { clientX: 9, clientY: 1, pointerType: 'mouse' });
      const lit = read();
      lit.grads.forEach((t, i) => {
        expect(t).toMatch(/^translate\(-?[\d.]+ -?[\d.]+\) scale\([\d.]+ [\d.]+\)$/u);
        expect(t).not.toBe(dim.grads[i]);
      });
      lit.ops.forEach((o, i) => {
        expect(o).toMatch(/^\d\.\d{3}$/u);
        expect(Number(o)).toBeGreaterThan(Number(dim.ops[i]));
        expect(Number(o)).toBeLessThanOrEqual(1);
      });
      fireEvent.pointerLeave(label(), { pointerType: 'mouse' });
      read().ops.forEach((o, i) => expect(Number(o)).toBeLessThan(Number(lit.ops[i])));
    });
  });

  test('the curtain under it is the same drawing in its own fabric, with no glint', () => {
    sizeBoxes(400, 300);
    mount({ under: 'gold' });
    const under = document.querySelector('.dw-curtain-under')!;
    expect(under.querySelectorAll('.dw-curtain-pleat')).toHaveLength(2 * TUNING.shape.pleatsPerHalf);
    expect(under.querySelectorAll('img')).toHaveLength(TUNING.shape.swags + 1);
    expect(under.querySelector('.dw-curtain-swags-glint')).toBeNull();
    expect(under.querySelector('svg')).toBeNull();
  });
});

describe('a cover that unmounts mid-open', () => {
  test('calls nothing back, throws no confetti, plays no sound, and leaves no frame or drumroll running', () => {
    vi.useFakeTimers();
    const f = frames();
    const { onOpened, unmount } = mount();
    fireEvent.pointerMove(label(), { clientX: 1, clientY: 1, pointerType: 'mouse' });
    fireEvent.pointerMove(label(), { clientX: 9, clientY: 1, pointerType: 'mouse' });
    fireEvent.click(label(), { detail: 1 });
    act(() => { vi.advanceTimersByTime(TUNING.whooshAfterMs + 1); });
    const played = hub.play.mock.calls.length;
    unmount();
    expect(hub.handle.stop).toHaveBeenCalled();
    expect(f.caf).toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(TUNING.openMs + TUNING.settleMs + 5000); f.flush(); });
    expect(onOpened).not.toHaveBeenCalled();
    expect(canvases()).toHaveLength(0);
    expect(hub.play).toHaveBeenCalledTimes(played);
    expect(f.pending()).toBe(0);
  });
});

describe('a stack', () => {
  function Stack() {
    const [i, setI] = useState(1);
    return <Curtain key={i} fabric="red" seed={`p${i}`} n={i} total={3} onOpened={() => setI((x) => x + 1)} />;
  }

  test('hands the keyboard\'s focus on to the next curtain when one opens', async () => {
    reduce();
    const user = userEvent.setup();
    renderInWorld(<Stack />);
    await user.tab();
    await user.keyboard('{Enter}');
    const next = label('Open the curtain, 2 of 3');
    expect(next).toHaveFocus();
  });

  test('hands nothing on when the focus was somewhere else', () => {
    reduce();
    renderInWorld(<Stack />);
    fireEvent.click(label('Open the curtain, 1 of 3'), { detail: 1 });
    expect(label('Open the curtain, 2 of 3')).not.toHaveFocus();
  });
});

describe('a curtain under another card\'s shut cover (#2396)', () => {
  test('on a touch screen it plays no drumroll while it is covered, on the reader\'s line or not, and starts as it is uncovered', () => {
    touchPage();
    vi.stubGlobal('innerHeight', 800);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(BOX(0, 800) as DOMRect);
    let uncover = (): void => {};
    function Under() {
      const [covered, setCovered] = useState(true);
      uncover = () => setCovered(false);
      return <CoveredCtx.Provider value={covered}><Curtain fabric="red" seed="play-1" n={1} total={1} onOpened={() => {}} /></CoveredCtx.Provider>;
    }
    renderInWorld(<Under />);
    act(() => { window.dispatchEvent(new Event('scroll')); });
    expect(hub.loop).not.toHaveBeenCalled();
    const button = label();
    act(() => uncover());
    expect(hub.loop).toHaveBeenCalledTimes(1);
    expect(label(), 'and it is the same curtain, not one drawn anew').toBe(button);
  });
});
