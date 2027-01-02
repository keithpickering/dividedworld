/**
 * The float beside a HUD at the side (Float.tsx, page-cover.ts), with stubbed rects: where `sideLens` puts it, the room it takes, what it scrolls,
 * and what of the page is inert while it covers the room. The window is 844 by 390 with a 120px rail, as a phone held sideways.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { testGlass } from '../test-world.tsx';
import { watchRoom } from '../room.ts';
import { Float, placeFloat } from './Float.tsx';
import { coverPage } from './page-cover.ts';

const root = document.documentElement;
const rectOf = (r: { top: number; left: number; right: number; bottom: number }) => () => ({ ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, toJSON: () => r }) as DOMRect;
const kayfa = { api: {}, instance: {}, ui: { glass: testGlass }, settings: {} } as unknown as Kayfa;
const frame = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
let holder: HTMLElement;
let scroll: ReturnType<typeof vi.fn<(x: number, y: number) => void>>;

function windowOf(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

beforeEach(() => {
  windowOf(844, 390);
  root.setAttribute('data-kb-hud', 'side');
  root.style.setProperty('--kb-hud-side', '120px');
  scroll = vi.fn<(x: number, y: number) => void>();
  window.scrollBy = scroll as unknown as typeof window.scrollBy;
  holder = document.createElement('div');
  document.body.append(holder);
});
afterEach(() => {
  cleanup();
  holder.remove();
  root.removeAttribute('data-kb-hud');
  root.removeAttribute('data-kb-text-size');
  root.removeAttribute('style');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stage(over: { anchor?: { top: number; bottom: number }; post?: { top: number; bottom: number } } = {}) {
  const anchor = document.createElement('button');
  const a = over.anchor ?? { top: 100, bottom: 130 };
  anchor.getBoundingClientRect = rectOf({ left: 200, right: 230, ...a });
  const post = document.createElement('article');
  post.getBoundingClientRect = rectOf({ left: 130, right: 480, ...(over.post ?? { top: 80, bottom: 300 }) });
  const wrap = document.createElement('div');
  const box = document.createElement('div');
  wrap.append(box);
  holder.append(anchor, post, wrap);
  return { anchor, post, wrap, box };
}
const px = (s: ReturnType<typeof stage>) => [s.wrap.style.left, s.wrap.style.top, s.wrap.style.width, s.box.style.height];

function note(top: number) {
  const hud = document.createElement('div');
  hud.className = 'kb-hud';
  hud.innerHTML = '<div class="kb-hud-late"></div>';
  hud.querySelector('div')!.getBoundingClientRect = rectOf({ top, left: 120, right: 844, bottom: top + 40 });
  holder.append(hud);
}

describe('where it stands', () => {
  test('beside, whatever `sheet` says: 340 wide, 8 from the right, top and foot, taking its width and 8 from the page', () => {
    for (const sheet of [false, true]) {
      const s = stage();
      const out = placeFloat(s.wrap, s.box, s.anchor, sheet);
      expect(out.at).toBe('beside');
      expect(px(s)).toEqual(['496px', '8px', '340px', '374px']);
      expect(s.wrap.style.maxWidth).toBe('none');
      expect(out.room).toEqual({ right: 348, bottom: 0 });
      expect(out.window).toBeNull();
    }
  });

  test('at 200% text it is over the room, taking nothing and scrolling nothing', () => {
    root.setAttribute('data-kb-text-size', '200');
    root.style.setProperty('--kb-hud-side', '168px');
    const s = stage({ anchor: { top: 900, bottom: 930 } });
    const out = placeFloat(s.wrap, s.box, s.anchor, false, s.post);
    expect(out.at).toBe('over');
    expect(px(s)).toEqual(['184px', '8px', '652px', '374px']);
    expect([out.room, out.over, out.sheetHeight]).toEqual([{ right: 0, bottom: 0 }, 0, null]);
  });

  test('held low it is a strip at the foot, which the page ends above, and the moment is brought above it', () => {
    root.setAttribute('data-kb-text-size', '200');
    root.style.setProperty('--kb-hud-side', '168px');
    const s = stage({ post: { top: 200, bottom: 300 } });
    const out = placeFloat(s.wrap, s.box, s.anchor, false, s.post, true);
    expect(out.at).toBe('low');
    expect(px(s)).toEqual(['184px', '273px', '652px', '109px']);
    expect(out.room).toEqual({ right: 0, bottom: 390 - 273 });
    expect(out.sheetHeight).toBe(390 - 273);
    expect(out.over).toBe(300 - (273 - 8));
  });

  test('a low strip scrolls back for what stands above the window, and puts the top of a moment too tall for the room under the bars', () => {
    root.setAttribute('data-kb-text-size', '200');
    root.style.setProperty('--kb-toolbar-height', '48px');
    const above = stage({ post: { top: -100, bottom: 0 } });
    expect(placeFloat(above.wrap, above.box, above.anchor, false, above.post, true).over).toBe(-100 - (48 + 8));
    const tall = stage({ anchor: { top: 270, bottom: 300 }, post: { top: 260, bottom: 900 } });
    expect(placeFloat(tall.wrap, tall.box, tall.anchor, false, tall.post, true).over).toBe(260 - (48 + 8));
    /* With nothing to keep, the anchor is kept. */
    expect(placeFloat(tall.wrap, tall.box, tall.anchor, false, null, true).over).toBe(300 - (273 - 8));
    const clear = stage({ post: { top: 100, bottom: 200 } });
    expect(placeFloat(clear.wrap, clear.box, clear.anchor, false, clear.post, true).over).toBe(0);
  });

  test('the room starts and ends where a keyboard leaves it', () => {
    root.style.setProperty('--kb-room-top', '20px');
    root.style.setProperty('--kb-room-foot', '190px');
    const s = stage();
    placeFloat(s.wrap, s.box, s.anchor, false);
    expect([s.wrap.style.top, s.box.style.height]).toEqual(['28px', '164px']);
  });

  test('a late note ends the room, and the keyboard under it is not taken off twice', () => {
    root.style.setProperty('--kb-room-foot', '100px');
    note(250);
    const s = stage();
    placeFloat(s.wrap, s.box, s.anchor, false);
    expect(s.box.style.height).toBe(`${250 - 16}px`);
  });

  test('hosted in a takeover\'s view, which covers the HUD: the whole window, beside at any text size, the note no foot of it', () => {
    root.setAttribute('data-kb-text-size', '200');
    note(250);
    const s = stage();
    const out = placeFloat(s.wrap, s.box, s.anchor, false, null, true, true);
    expect(out.at).toBe('beside');
    expect(px(s)).toEqual(['476px', '8px', '360px', '374px']);
    expect(out.room.right).toBe(368);
  });

  test('with no side mark the sheet is as it was', () => {
    root.removeAttribute('data-kb-hud');
    const s = stage();
    expect(placeFloat(s.wrap, s.box, s.anchor, true).at).toBe('sheet');
  });
});

/** The frame as Frame.tsx draws it, in part. */
function page() {
  const board = document.createElement('div');
  board.className = 'kb-frame';
  board.innerHTML = '<div class="kb-titlebar"></div><main class="kb-page"><a href="/x">a</a></main><div class="kb-glass-host"></div><div class="kb-hud"><button>h</button></div><div class="kb-hand-drawer"></div><div class="kb-toasts-live"></div><div class="kb-window-status"></div><footer class="kb-footer" inert></footer>';
  holder.append(board);
  return board;
}
const inert = (board: HTMLElement) => [...board.children].filter((c) => c.hasAttribute('inert')).map((c) => c.className);
const settle = () => act(async () => { await Promise.resolve(); });

describe('what is inert while it covers the room', () => {
  test('the page\'s parts and no other, one that comes later too, and what was inert stays so after', async () => {
    const board = page();
    const float = document.createElement('div');
    float.tabIndex = -1;
    holder.append(float);
    const release = coverPage(float);
    expect(inert(board)).toEqual(['kb-titlebar', 'kb-page', 'kb-glass-host', 'kb-footer']);
    const later = document.createElement('div');
    later.className = 'kb-banner';
    board.append(later);
    const quote = document.createElement('div');
    quote.className = 'kb-selection-quote';
    document.body.append(quote);
    await settle();
    expect(later.getAttribute('inert')).toBe('');
    expect(quote.hasAttribute('inert')).toBe(true);
    release();
    expect(inert(board)).toEqual(['kb-footer']);
    expect(quote.hasAttribute('inert')).toBe(false);
    quote.remove();
    board.append(document.createElement('div'));
    await settle();
    expect(inert(board), 'nothing is marked once released').toEqual(['kb-footer']);
  });

  test('focus in a part goes into the float; focus in the HUD stays', () => {
    const board = page();
    const float = document.createElement('div');
    float.tabIndex = -1;
    holder.append(float);
    board.querySelector('a')!.focus();
    const focus = vi.spyOn(float, 'focus');
    coverPage(float)();
    expect(document.activeElement).toBe(float);
    expect(focus, 'and the page does not scroll for it').toHaveBeenCalledWith({ preventScroll: true });
    const hud = board.querySelector('button')!;
    hud.focus();
    coverPage(float)();
    expect(document.activeElement).toBe(hud);
  });
});

const refs = new WeakMap<Element, { current: HTMLElement }>();
function shown(s: ReturnType<typeof stage>, props: { sheet?: boolean; low?: boolean; host?: HTMLElement; keep?: HTMLElement } = {}) {
  const ref = refs.get(s.anchor) ?? { current: s.anchor };
  refs.set(s.anchor, ref);
  const keep = props.keep;
  return (
    <KayfaProvider value={kayfa}>
      <Float label="Lens" surface="effect" anchor={ref} keep={keep ? () => keep : undefined} sheet={props.sheet ?? false} low={props.low ?? false} host={props.host} onClose={() => {}}>
        <button type="button">x</button>
      </Float>
    </KayfaProvider>
  );
}
const float = () => root.getAttribute('data-kb-float');

describe('the float in the side layout', () => {
  test('says where it is on the root, and covering the room makes the page inert until it closes', () => {
    root.setAttribute('data-kb-text-size', '200');
    const board = page();
    const view = render(shown(stage()));
    expect(float()).toBe('over');
    expect(inert(board)).toContain('kb-page');
    view.unmount();
    expect(inert(board)).toEqual(['kb-footer']);
    expect(float()).toBeNull();
  });

  test('covering the room, Esc is still its own, unless the page it is on is leaving', () => {
    root.setAttribute('data-kb-text-size', '200');
    const world = document.createElement('div');
    world.innerHTML = '<div class="kb-frame"><main class="kb-page"></main></div>';
    holder.append(world);
    const s = stage();
    world.querySelector('main')!.append(s.anchor);
    const onClose = vi.fn<() => void>();
    render(<KayfaProvider value={kayfa}><Float label="Lens" surface="effect" anchor={{ current: s.anchor }} sheet onClose={onClose}>x</Float></KayfaProvider>);
    expect(s.anchor.closest('[inert]')).not.toBeNull();
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    world.setAttribute('inert', '');
    esc();
    expect(onClose).not.toHaveBeenCalled();
    world.removeAttribute('inert');
    esc();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('under the open hand, Esc is the hand\'s, and its own again once the hand is going', () => {
    const hand = document.createElement('div');
    hand.className = 'kb-hand-drawer';
    holder.append(hand);
    const s = stage();
    const onClose = vi.fn<() => void>();
    const of = (host?: HTMLElement) => <KayfaProvider value={kayfa}><Float label="Lens" surface="effect" anchor={{ current: s.anchor }} sheet host={host} onClose={onClose}>x</Float></KayfaProvider>;
    const view = render(of());
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    esc();
    expect(onClose).not.toHaveBeenCalled();
    hand.setAttribute('data-kb-exiting', '');
    esc();
    expect(onClose).toHaveBeenCalledTimes(1);
    hand.removeAttribute('data-kb-exiting');
    hand.hidden = true;
    esc();
    expect(onClose).toHaveBeenCalledTimes(2);
    hand.hidden = false;
    /* With the HUD at the foot the float stands over the hand, and in a takeover's view it always does. */
    root.removeAttribute('data-kb-hud');
    esc();
    expect(onClose).toHaveBeenCalledTimes(3);
    root.setAttribute('data-kb-hud', 'side');
    view.rerender(of(holder));
    esc();
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  test('under the open account menu, Esc is the menu\'s', () => {
    const pop = document.createElement('div');
    pop.className = 'kb-account-pop';
    holder.append(pop);
    const s = stage();
    const onClose = vi.fn<() => void>();
    render(<KayfaProvider value={kayfa}><Float label="Lens" surface="effect" anchor={{ current: s.anchor }} sheet onClose={onClose}>x</Float></KayfaProvider>);
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    esc();
    expect(onClose).not.toHaveBeenCalled();
    pop.remove();
    esc();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('dropped low, or turned beside by the text size, it gives the page back', async () => {
    root.setAttribute('data-kb-text-size', '200');
    const board = page();
    const s = stage();
    const view = render(shown(s));
    view.rerender(shown(s, { low: true }));
    expect(float()).toBe('low');
    expect(inert(board)).toEqual(['kb-footer']);
    view.rerender(shown(s));
    expect(inert(board)).toContain('kb-page');
    root.removeAttribute('data-kb-text-size');
    await frame();
    expect(float()).toBe('beside');
    expect(inert(board)).toEqual(['kb-footer']);
  });

  test('hosted, it makes nothing inert and scrolls nothing', () => {
    root.setAttribute('data-kb-text-size', '200');
    const board = page();
    const host = document.createElement('div');
    holder.append(host);
    const s = stage({ post: { top: 500, bottom: 700 } });
    render(shown(s, { host, keep: s.post }));
    expect(float()).toBe('beside');
    expect(inert(board)).toEqual(['kb-footer']);
    expect(scroll).not.toHaveBeenCalled();
  });

  test('beside brings the post back on open and once the next frame, and leaves a reader\'s scroll alone after', async () => {
    const s = stage({ post: { top: 300, bottom: 500 } });
    render(shown(s, { keep: s.post }));
    /* The room's foot is 390 less 8, the line under the bars 8: the post, 200 tall, is brought up by what is past the foot. */
    expect(scroll).toHaveBeenLastCalledWith(0, 500 - 382);
    expect(scroll).toHaveBeenCalledTimes(1);
    await frame();
    expect(scroll).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  test('turned upright, the room it had beside is given back before the sheet measures how far to scroll', async () => {
    const s = stage();
    /* Narrowed by that room, the page would draw the post much lower. */
    s.post.getBoundingClientRect = () => rectOf(root.style.getPropertyValue('--kb-float-right') === '348px'
      ? { left: 130, right: 480, top: 1900, bottom: 2100 } : { left: 130, right: 480, top: 900, bottom: 1100 })();
    render(shown(s, { sheet: true, keep: s.post }));
    await frame();
    expect(float()).toBe('beside');
    scroll.mockClear();
    windowOf(390, 844);
    act(() => { root.removeAttribute('data-kb-hud'); });
    await frame();
    expect(float()).toBe('sheet');
    /* The sheet is empty here and stands on the window's foot: the post's foot is brought 8 above it. */
    expect(scroll.mock.calls).toEqual([[0, 1100 - (844 - 8)]]);
  });

  test('turned upright with its mark left above the window, the sheet brings the page back too; one that was no dock beside does not', async () => {
    const s = stage({ anchor: { top: -130, bottom: -100 }, post: { top: -300, bottom: -90 } });
    const upright = () => act(() => { windowOf(390, 844); root.removeAttribute('data-kb-hud'); });
    render(shown(s, { sheet: true, keep: s.post }));
    await frame();
    scroll.mockClear();
    upright();
    await frame();
    expect(float()).toBe('sheet');
    expect(scroll.mock.calls).toEqual([[0, -90 - (844 - 8)]]);
    cleanup();
    scroll.mockClear();
    render(shown(s, { sheet: true, keep: s.post }));
    windowOf(390, 800);
    const gone = vi.spyOn(root, 'removeAttribute');
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(float()).toBe('sheet');
    expect(scroll).not.toHaveBeenCalled();
    expect(gone).not.toHaveBeenCalledWith('data-kb-float');
  });

  test('turned upright with its mark still in view above the sheet, the page is left where the turn put it', async () => {
    const s = stage({ anchor: { top: 0, bottom: 30 } });
    render(shown(s, { sheet: true, keep: s.post }));
    await frame();
    scroll.mockClear();
    act(() => { windowOf(390, 844); root.removeAttribute('data-kb-hud'); });
    await frame();
    expect(float()).toBe('sheet');
    expect(scroll).not.toHaveBeenCalled();
  });

  test('a `sheet` that turns with the room changes nothing here', async () => {
    const s = stage({ post: { top: 300, bottom: 500 } });
    const view = render(shown(s, { keep: s.post }));
    await frame();
    const calls = scroll.mock.calls.length;
    view.rerender(shown(s, { keep: s.post, sheet: true }));
    await frame();
    expect(scroll).toHaveBeenCalledTimes(calls);
    expect(float()).toBe('beside');
  });

  test('beside with nothing to keep, or a post with no height, it is the mark that is brought back', () => {
    const s = stage({ anchor: { top: 400, bottom: 430 }, post: { top: 900, bottom: 900 } });
    render(shown(s));
    expect(scroll).toHaveBeenLastCalledWith(0, 430 - 382);
    cleanup();
    scroll.mockClear();
    /* A `keep` that finds no post (a Lens whose post has gone) is the mark too. */
    const gone = stage({ anchor: { top: 400, bottom: 430 } });
    const ref = { current: gone.anchor };
    render(<KayfaProvider value={kayfa}><Float label="Lens" surface="effect" anchor={ref} keep={() => null} sheet={false} onClose={() => {}}>words</Float></KayfaProvider>);
    expect(scroll).toHaveBeenLastCalledWith(0, 430 - 382);
    cleanup();
    scroll.mockClear();
    const hidden = stage({ post: { top: 900, bottom: 900 } });
    render(shown(hidden, { keep: hidden.post }));
    expect(scroll).not.toHaveBeenCalled();
  });

  test('closed before the next frame, it scrolls no more', async () => {
    const s = stage({ post: { top: 300, bottom: 500 } });
    render(shown(s, { keep: s.post })).unmount();
    await frame();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  test('without the side mark a `sheet` that turns places it at once', () => {
    root.removeAttribute('data-kb-hud');
    const s = stage();
    const view = render(shown(s));
    view.rerender(shown(s, { sheet: true }));
    expect(float()).toBe('sheet');
  });

  test('held low, it scrolls the page on open, back as well as on, and not again for a scroll', async () => {
    root.setAttribute('data-kb-text-size', '200');
    const s = stage({ post: { top: -100, bottom: 0 } });
    render(shown(s, { low: true, keep: s.post }));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.calls[0]![1]).toBeLessThan(0);
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  test('is placed again when the keyboard moves the visual viewport', async () => {
    const view = Object.assign(new EventTarget(), { scale: 1 });
    vi.stubGlobal('visualViewport', view);
    render(shown(stage()));
    const box = document.querySelector<HTMLElement>('.kb-float-box')!;
    expect(box.style.height).toBe('374px');
    for (const type of ['resize', 'scroll']) {
      root.style.setProperty('--kb-room-foot', type === 'resize' ? '190px' : '90px');
      view.dispatchEvent(new Event(type));
      await frame();
      expect(box.style.height, type).toBe(type === 'resize' ? '184px' : '284px');
    }
  });

  test('with the HUD at the foot, neither the visual viewport nor the text size places it', async () => {
    root.removeAttribute('data-kb-hud');
    const view = Object.assign(new EventTarget(), { scale: 1 });
    vi.stubGlobal('visualViewport', view);
    const s = stage();
    render(shown(s));
    await frame();
    const read = vi.spyOn(s.anchor, 'getBoundingClientRect');
    view.dispatchEvent(new Event('resize'));
    view.dispatchEvent(new Event('scroll'));
    root.setAttribute('data-kb-text-size', '200');
    await frame();
    expect(read).not.toHaveBeenCalled();
  });

  test('is placed again when the rail or the room\'s top changes', async () => {
    render(shown(stage()));
    const wrap = document.querySelector<HTMLElement>('.kb-float')!;
    root.style.setProperty('--kb-room-top', '30px');
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(wrap.style.top).toBe('38px');
    root.style.setProperty('--kb-hud-side', '400px');
    window.dispatchEvent(new Event('resize'));
    await frame();
    expect(float()).toBe('over');
    root.removeAttribute('data-kb-hud');
    await frame();
    expect(float()).toBe('dock');
  });

  test('the room is narrow as soon as it stands beside the page, and wide as soon as it leaves', () => {
    const stop = watchRoom();
    expect(root.getAttribute('data-kb-room')).toBe('wide');
    const view = render(shown(stage()));
    expect(root.getAttribute('data-kb-room')).toBe('narrow');
    view.unmount();
    expect(root.getAttribute('data-kb-room')).toBe('wide');
    stop();
  });
});
