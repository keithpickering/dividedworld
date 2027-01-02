/**
 * The root's mark and scale, as useBoard keeps them (engine/ui/glass/useBoard.ts): shared by every
 * caller, so one caller's unmount leaves them for the rest; read from the room the page has; and
 * worked out again at most once a frame however many resizes a frame brings.
 */
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { testGlass } from '../test-world.tsx';
import { useBoard } from './useBoard.ts';

const kayfa = { ui: { glass: testGlass } } as unknown as Kayfa;

function Probe() {
  const { board, scale } = useBoard();
  return <p>{board} {scale}</p>;
}
const mount = () => render(<KayfaProvider value={kayfa}><Probe /></KayfaProvider>);

/** Turns the window to `width` by `height` and says so. */
function turn(width: number, height: number) {
  act(() => {
    window_(width);
    vi.stubGlobal('innerHeight', height);
    globalThis.dispatchEvent(new Event('resize'));
  });
}

/** A window `outer` wide, as matchMedia and innerWidth answer it, whose page has `room` of it (less a classic scrollbar). */
function window_(outer: number, room = outer) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const m = /\(min-width:\s*([\d.]+)px\)/.exec(q);
    return { matches: m ? outer >= Number(m[1]) : false, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
  vi.stubGlobal('innerWidth', outer);
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, get: () => room });
}

/* Frames run only when the test says so. */
function frames() {
  const queued = new Map<number, FrameRequestCallback>();
  let next = 1;
  const cancelled: number[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.set(next, cb); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { cancelled.push(id); queued.delete(id); });
  return {
    queued,
    cancelled,
    run() { const now = [...queued.values()]; queued.clear(); act(() => { for (const cb of now) cb(0); }); },
  };
}

const root = document.documentElement;
const scale = () => root.style.getPropertyValue('--kb-board-scale');

afterEach(() => {
  vi.unstubAllGlobals();
  root.removeAttribute('data-kb-text-size');
  delete (root as { clientWidth?: number }).clientWidth;
});

describe('useBoard', () => {
  test('one caller\'s unmount leaves the mark and the scale for the others; the last one\'s takes them off', () => {
    window_(1300);
    const first = mount();
    const second = mount();
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    expect(Number(scale())).toBeCloseTo(1300 / 1440, 9);
    first.unmount();
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    expect(Number(scale())).toBeCloseTo(1300 / 1440, 9);
    second.unmount();
    expect(root).not.toHaveAttribute('data-kb-layout');
    expect(scale()).toBe('');
  });

  test('the scale is read from the room the page has, without a classic scrollbar, not the window\'s outer width', () => {
    window_(1300, 1285);
    const view = mount();
    expect(Number(scale())).toBeCloseTo(1285 / 1440, 9);
    view.unmount();
  });

  test('where the window passes the switch but the page\'s room does not, it is the Phone board\'s', () => {
    /* testGlass's switch is 1152px: a 1160px window less a 15px scrollbar leaves 1145px. */
    window_(1160, 1145);
    const view = mount();
    expect(root).toHaveAttribute('data-kb-layout', 'phone');
    expect(scale()).toBe('1');
    view.unmount();
  });

  test('from 150% text up it is the Phone board\'s however wide the window, and it follows the text size as it changes', async () => {
    window_(1440);
    root.setAttribute('data-kb-text-size', '200');
    const view = mount();
    expect(root).toHaveAttribute('data-kb-layout', 'phone');
    expect(scale()).toBe('1');
    await act(async () => { root.setAttribute('data-kb-text-size', '125'); await Promise.resolve(); });
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    await act(async () => { root.setAttribute('data-kb-text-size', '150'); await Promise.resolve(); });
    expect(root).toHaveAttribute('data-kb-layout', 'phone');
    await act(async () => { root.setAttribute('data-kb-text-size', '125'); await Promise.resolve(); });
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    await act(async () => { root.removeAttribute('data-kb-text-size'); await Promise.resolve(); });
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    view.unmount();
  });

  test('resizes are worked out once a frame, and a frame still waiting is cancelled on unmount', () => {
    const f = frames();
    window_(1300);
    const view = mount();
    f.run();
    window_(1250);
    for (let i = 0; i < 3; i += 1) globalThis.dispatchEvent(new Event('resize'));
    expect(f.queued.size).toBe(1);
    expect(Number(scale())).toBeCloseTo(1300 / 1440, 9);
    f.run();
    expect(Number(scale())).toBeCloseTo(1250 / 1440, 9);
    globalThis.dispatchEvent(new Event('resize'));
    const waiting = [...f.queued.keys()];
    expect(waiting).toHaveLength(1);
    view.unmount();
    expect(f.cancelled).toContain(waiting[0]);
  });

  test('a phone held sideways marks the root for the side HUD, and turning it upright takes the mark off', () => {
    turn(844, 390);
    const view = mount();
    expect(root).toHaveAttribute('data-kb-hud', 'side');
    turn(390, 844);
    expect(root).not.toHaveAttribute('data-kb-hud');
    turn(844, 390);
    expect(root).toHaveAttribute('data-kb-hud', 'side');
    view.unmount();
  });

  test('the side HUD\'s mark stays for the other callers, and only the last unmount takes it off', () => {
    turn(844, 390);
    const first = mount();
    const second = mount();
    first.unmount();
    expect(root).toHaveAttribute('data-kb-hud', 'side');
    second.unmount();
    expect(root).not.toHaveAttribute('data-kb-hud');
  });

  test('where the side HUD is on it is the Phone board\'s at scale 1, however wide, as one object from render to render', () => {
    turn(1280, 450);
    const seen: unknown[] = [];
    function Keep() {
      seen.push(useBoard());
      return null;
    }
    const tree = () => <KayfaProvider value={kayfa}><Probe /><Keep /></KayfaProvider>;
    const view = render(tree());
    view.rerender(tree());
    expect(root).toHaveAttribute('data-kb-layout', 'phone');
    expect(root).toHaveAttribute('data-kb-hud', 'side');
    expect(scale()).toBe('1');
    expect(view.container.textContent).toBe('phone 1');
    expect(seen.at(-1)).toBe(seen.at(-2));
    view.unmount();
  });

  test('a desktop window has no side HUD mark', () => {
    turn(1280, 800);
    const view = mount();
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    expect(root).not.toHaveAttribute('data-kb-hud');
    view.unmount();
  });
});

describe('useBoard and a turn', () => {
  /* A post 60 below the window's top, drawn where the test says; each jump is counted. */
  function reading() {
    let top = 60;
    const post = document.body.appendChild(document.createElement('article'));
    post.id = 'post-42';
    post.getBoundingClientRect = () => ({ top, bottom: top + 300, height: 300 }) as DOMRect;
    const jumps: number[] = [];
    vi.stubGlobal('scrollBy', (o: ScrollToOptions) => { jumps.push(o.top!); top -= o.top!; });
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 500 });
    return { post, jumps, move: (to: number) => { top = to; } };
  }
  afterEach(() => {
    delete (window as { scrollY?: number }).scrollY;
    document.body.innerHTML = '';
  });

  test('several callers answer a turn with one jump, and one back with one more', () => {
    frames();
    turn(844, 390);
    const page = reading();
    const first = mount();
    const second = mount();
    expect(page.jumps).toEqual([]);
    page.move(400);
    turn(390, 844);
    expect(page.jumps).toEqual([340]);
    page.move(100);
    turn(844, 390);
    expect(page.jumps).toEqual([340, 40]);
    first.unmount();
    second.unmount();
    expect(page.jumps).toEqual([340, 40]);
  });

  for (const [name, from, to] of [['beside a rail', [844, 390], [700, 390]], ['upright', [390, 844], [390, 800]]] as const) {
    test(`a caller mounting ${name}, after a resize that left the mark as it was, moves nothing`, () => {
      frames();
      turn(from[0], from[1]);
      const page = reading();
      const first = mount();
      turn(to[0], to[1]);
      page.move(400);
      const second = mount();
      expect(page.jumps).toEqual([]);
      first.unmount();
      second.unmount();
    });
  }

  test('the first mount beside a rail and the last unmount move nothing', () => {
    frames();
    turn(844, 390);
    const page = reading();
    const view = mount();
    page.move(400);
    view.unmount();
    expect(page.jumps).toEqual([]);
  });
});
