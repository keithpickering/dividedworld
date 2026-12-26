/**
 * Graffiti's wall on a post (plan Task 9; design sections 4, 5, 7 and 8), as a reader and the post's author meet it. jsdom has no layout and
 * no canvas, so the body's box is stubbed (the cell's client size; rects sit at 0, 0), `paintWall` is watched where it is called (the painter's
 * own pixels are spray.test.tsx's), and what the component keeps (how many strokes this screen has scrubbed, whether draw mode is open) is read
 * from the attributes it publishes. The hit test is the real one.
 */
import { readFileSync } from 'node:fs';
import { act, configure, fireEvent, screen } from '@testing-library/react';
import { useMemo, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createClaims } from '../../../../engine/ui/cards/claims.ts';
import { bandSlot } from '../../../../engine/ui/cards/effect-bands.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import type { Act, Answer, Settled, SurfaceAct, Unanswered } from '../../../../engine/ui/data/api.ts';
import { LOST_ANSWER } from '../../../../engine/ui/data/api.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { BbCode } from '../../../../engine/ui/bbcode/render.tsx';
import { Effect as WhoopsEffect } from '../whoops/Effect.tsx';
import { LayerInk } from '../whoops/scrub.ts';
import { DESIGN, makeSplat } from '../whoops/splat.ts';
import { FRESH_MS, SPRAY_MS } from './arrival.ts';
import { Effect, MAX_SAVE_RETRIES, RETRY_AFTER_MS, WASH_AFTER_MS } from './Effect.tsx';
import * as spray from './spray.ts';
import * as suds from '../whoops/suds.ts';
import { cursor } from '../whoops/cursor.ts';
import { IDLE_MS } from '../sponge/useSponge.ts';
import { COATS } from '../graffiti.ts';
import { HOLD_MS } from '../wiping.ts';

vi.mock('../whoops/suds.ts', () => ({ register: vi.fn(), unregister: vi.fn(), wash: vi.fn(), puff: vi.fn() }));
vi.mock('../whoops/cursor.ts', () => ({ cursor: { over: vi.fn(), press: vi.fn(), leave: vi.fn(), warm: vi.fn() }, canShow: () => true }));
/* The sounds are the sponge hook's and the sound stack's (useSponge.test.tsx): the world these tests mount has no instance sounds, so here the effect is seen to ask for them. */
const sounds = vi.hoisted(() => ({
  now: { play: vi.fn(async (_key: string, _opts?: unknown) => null), loop: vi.fn((_key: string, _o: unknown) => ({ setGain: vi.fn(), setRate: vi.fn(), setTone: vi.fn(), stop: vi.fn() })), caption: vi.fn(), holdCaption: vi.fn(), releaseCaption: vi.fn() },
}));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => ({ ...(await original<typeof import('../../../../engine/ui/audio/sound.ts')>()), useSound: () => sounds.now, useWarmSounds: () => undefined }));
vi.mock('./spray.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./spray.ts')>();
  return { ...real, paintWall: vi.fn(), hitAt: vi.fn(real.hitAt) };
});

/** The player the effect reads (the engine's own provider is real; only who is signed in is fixed here). */
const player = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../../../../engine/ui/player.tsx', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../../engine/ui/player.tsx')>()), usePlayer: () => player.value }));
const signedIn = () => { player.value = { session: { signedIn: true, account: 'acct-1' }, hudCharacter: { id: 'c1' }, actingCharacters: [{ id: 'c1' }] }; };

const BOX = { w: 600, h: 400 };
/** The ORIGIN box's content area, a smaller box than the post body the thread tests use. */
const AREA = { w: 480, h: 260 };
const POST = { id: 'post-1', character: 'someone', kind: 'post', thread: 't', payload: {}, currentPayload: {}, targetActId: null, seq: 41, createdAt: '2026-10-29T21:14:00.000Z', editedAt: null, shownEditedAt: null } as unknown as Act;
const PLAY: CardPlay = { id: 'play-g', card: 'graffiti', layer: 1, caster: 'caster-1', message: '', config: {}, playedAt: '2026-10-29T21:05:00.000Z', post: POST.id };

beforeEach(() => {
  vi.clearAllMocks();
  signedIn();
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get(this: HTMLElement) { return this.classList?.contains('kb-act-main') ? BOX.w : this.classList?.contains('kb-origin-area') ? AREA.w : 0; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get(this: HTMLElement) { return this.classList?.contains('kb-act-main') ? BOX.h : this.classList?.contains('kb-origin-area') ? AREA.h : 0; } });
  Range.prototype.getClientRects = function (this: Range) {
    const top = Math.floor(this.startOffset / 24) * 22.5;
    return [{ top, bottom: top + 22.5, left: 0, right: 1, width: 1, height: 22.5, x: 0, y: top }] as unknown as DOMRectList;
  };
  HTMLCanvasElement.prototype.getContext = (() => ({})) as unknown as HTMLCanvasElement['getContext'];
  try { localStorage.clear(); } catch { /* none here */ }
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
  delete (HTMLElement.prototype as { clientHeight?: unknown }).clientHeight;
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
});

const draw = (id: string, ...rows: number[]): SurfaceAct => ({
  id, kind: 'draw', character: 'drawer', createdAt: '2026-10-29T21:06:00.000Z',
  payload: { strokes: rows.map((y) => ({ can: 'red', cap: 'fat', aspect: BOX.w / BOX.h, points: [[0.02, y], [0.98, y]] })) },
} as unknown as SurfaceAct);
/** A wall with one broad stripe across the middle of the body. */
const MIDDLE = [draw('a1', 0.5)];

const answered = (id = 'w1') => async () => ({ ok: true as const, value: { id, kind: 'wash' } as unknown as SurfaceAct });

function surfaceOf(acts: readonly SurfaceAct[] | null, over: Partial<NonNullable<EffectProps['surface']>> = {}): NonNullable<EffectProps['surface']> {
  return { covered: 3100, most: 4000, acts, near: vi.fn(), draw: vi.fn(answered('d')), wash: vi.fn(answered()), ...over } as NonNullable<EffectProps['surface']>;
}

function propsOf(o: { readonly surface?: EffectProps['surface']; readonly author?: boolean; readonly ink?: EffectProps['ink']; readonly children?: ReactNode; readonly followed?: EffectProps['followed']; readonly moment?: { readonly at: number } } = {}): EffectProps {
  return {
    covered: false,
    post: POST, plays: [PLAY], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: o.author ?? false, caster: false }, place: 'thread', reach: 'post', still: false, moment: o.moment ?? null,
    save: async () => ({ ok: false, error: 'no' }), release: async (play) => ({ ok: true, value: { play, releasedAt: '' } }), show: () => {}, settling: () => {}, obscure: () => {}, followed: o.followed ?? (() => {}), holdScreen: () => {}, holdLandings: () => {}, marks: null,
    nameOf: () => 'A character', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
    ink: o.ink ?? createClaims().at('post:graffiti', 0), ...(o.surface ? { surface: o.surface } : {}),
    children: o.children ?? <p>The post&apos;s words.</p>,
  };
}

function mount(o: { readonly children?: ReactNode; readonly acts?: readonly SurfaceAct[] | null; readonly author?: boolean; readonly surface?: NonNullable<EffectProps['surface']>; readonly place?: 'thread' | 'origin'; readonly followed?: EffectProps['followed']; readonly moment?: { readonly at: number } } = {}) {
  const surface = o.surface ?? surfaceOf(o.acts === undefined ? MIDDLE : o.acts);
  const shown: CardView[] = [];
  const props = { ...propsOf({ surface, author: o.author ?? false, ...(o.followed ? { followed: o.followed } : {}), ...(o.moment ? { moment: o.moment } : {}), ...(o.children ? { children: o.children } : {}) }), show: (v: CardView | null) => { if (v) shown.push(v); } };
  const effect = <Effect {...props} place={o.place ?? 'thread'} />;
  /* The ORIGIN box as the engine draws it: the opening post's body, the box (lifted over its ink) and the box's own area. */
  const world = renderInWorld(o.place === 'origin'
    ? <div className="kb-act-main" data-kb-content-area><div className="kb-origin" data-kb-over-ink><div className="kb-origin-area" data-kb-content-area>{effect}</div></div></div>
    : <div className="kb-act-main" data-kb-content-area>{effect}</div>);
  const root = world.container.querySelector('.kb-graffiti') as HTMLElement;
  return { ...world, area: world.container.querySelector('.kb-origin-area') as HTMLElement, surface, shown, root, frame: world.container.querySelector('.kb-graffiti-frame') as HTMLElement, cell: world.container.querySelector('.kb-act-main') as HTMLElement };
}

const wallOf = (call: readonly unknown[]) => call[3] as spray.Wall;
const px = (x: number, y: number): [number, number] => [x * BOX.w, y * BOX.h];
const scrubbed = (root: HTMLElement) => Number(root.dataset.kbScrubbed);

function drag(el: HTMLElement, points: readonly (readonly [number, number])[]) {
  const [first, ...rest] = points.map(([x, y]) => px(x, y));
  act(() => { fireEvent.pointerDown(el, { clientX: first![0], clientY: first![1], pointerId: 1, button: 0, pointerType: 'mouse' }); });
  for (const [x, y] of rest) act(() => { fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', buttons: 1 }); });
  const [lx, ly] = rest[rest.length - 1] ?? first!;
  act(() => { fireEvent.pointerUp(el, { clientX: lx, clientY: ly, pointerId: 1, pointerType: 'mouse' }); });
}

const watchers: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
function stubViewport() {
  watchers.length = 0;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(watch: (entries: { isIntersecting: boolean }[]) => void) { watchers.push(watch); }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  return (isIntersecting: boolean) => act(() => { watchers.forEach((w) => w([{ isIntersecting }])); });
}

describe('the ink layer', () => {
  test('the canvas is drawn only while the post is near the viewport, and asks for the wall\'s strokes then', () => {
    const see = stubViewport();
    const { cell, surface } = mount();
    expect(cell.querySelector('canvas[data-kb-effect-ink]')).toBeNull();
    expect(spray.paintWall).not.toHaveBeenCalled();
    expect(surface.near).not.toHaveBeenCalled();
    see(true);
    const canvas = cell.querySelector('canvas[data-kb-effect-ink]') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();
    expect([canvas.width, canvas.height]).toEqual([BOX.w, BOX.h]);
    expect(surface.near).toHaveBeenCalled();
    expect(spray.paintWall).toHaveBeenCalled();
    expect(wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!).groups).toHaveLength(1);
    see(false);
    expect(cell.querySelector('canvas[data-kb-effect-ink]')).toBeNull();
  });

  test('the suds canvas, which is in the slot and so comes after the first render, is registered with the suds once the post comes near', () => {
    const see = stubViewport();
    mount();
    expect(suds.register).not.toHaveBeenCalled();
    see(true);
    const canvas = vi.mocked(suds.register).mock.calls.at(-1)?.[1];
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect((canvas as HTMLCanvasElement).classList.contains('kb-graffiti-suds')).toBe(true);
  });

  test('the wall is a piece in the surface band, in a slot that is first in the layer however early another piece in the band was played', () => {
    const see = stubViewport();
    const { cell } = mount();
    see(true);
    const layer = cell.querySelector(':scope > [data-kb-band="surface"]')!;
    const mine = layer.querySelector(':scope > [data-kb-band-slot][data-kb-play="play-g"]')!;
    expect(mine.querySelector('canvas.kb-graffiti-ink')).not.toBeNull();
    expect(mine.querySelector('canvas.kb-graffiti-suds')).not.toBeNull();
    expect(cell.querySelector(':scope > .kb-graffiti canvas')).toBeNull();
    /* A piece played before the wall (a sign, an old splat) lies over it all the same. */
    const other = bandSlot(cell, 'surface', { play: 'a-0', at: '2000-01-01T00:00:00.000Z' });
    expect([...layer.children]).toEqual([mine, other]);
  });

  test('the post\'s words stay drawn, and a wall not yet read draws no strokes', () => {
    const { root } = mount({ acts: null });
    expect(root).toHaveTextContent('The post\'s words.');
    expect(vi.mocked(spray.paintWall).mock.calls.every((c) => wallOf(c).groups.length === 0)).toBe(true);
  });
});

describe('a reader\'s scrub, heard', () => {
  test('a scrub of the wall starts the drag loop, and asks for no goop loop', () => {
    vi.useFakeTimers();
    const { frame } = mount();
    const at = { x: 100, y: 0.5 * BOX.h };
    act(() => { fireEvent.pointerDown(frame, { clientX: at.x, clientY: at.y, pointerId: 1, button: 0, pointerType: 'mouse' }); });
    for (let stroke = 0; stroke < 6; stroke++) {
      for (let i = 0; i < 10; i++) {
        at.x += stroke % 2 === 0 ? 6 : -6;
        act(() => { fireEvent.pointerMove(frame, { clientX: at.x, clientY: at.y, pointerId: 1, pointerType: 'mouse', buttons: 1 }); });
        act(() => { vi.advanceTimersByTime(16); });
      }
    }
    act(() => { fireEvent.pointerUp(frame, { clientX: at.x, clientY: at.y, pointerId: 1, pointerType: 'mouse' }); });
    act(() => { vi.advanceTimersByTime(200); });
    expect(sounds.now.loop.mock.calls.filter(([k]) => k === 'sponge.drag').length).toBeGreaterThan(0);
    expect(sounds.now.loop.mock.calls.filter(([k]) => k.startsWith('whoops.goop'))).toHaveLength(0);
  });

  /** The drips loops asked for so far, with the handles the mock gave them. */
  const drips = () => sounds.now.loop.mock.calls.flatMap(([k], i) => (k === 'sponge.drips' ? [sounds.now.loop.mock.results[i]!.value as { setGain: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }] : []));
  const frames = (ms: number) => { for (let t = 0; t < ms; t += 16) act(() => { vi.advanceTimersByTime(16); }); };
  const over = (frame: HTMLElement, type: 'pointerMove' | 'pointerLeave') => act(() => { fireEvent[type](frame, { clientX: 300, clientY: 0.5 * BOX.h, pointerId: 1, pointerType: 'mouse' }); });

  test('the sponge hovering over the wall starts the drips loop, and leaving ends it', () => {
    vi.useFakeTimers();
    const { frame } = mount();
    over(frame, 'pointerMove');
    frames(200);
    expect(drips(), 'hovering over ink drips').toHaveLength(1);
    expect(drips()[0]!.stop).not.toHaveBeenCalled();
    over(frame, 'pointerLeave');
    frames(IDLE_MS + 2000);
    expect(drips()[0]!.stop, 'the drips stop once the pointer leaves').toHaveBeenCalled();
  });

  test.each(['blur', 'lostpointercapture'] as const)('a stroke lost by %s ends it and stops the hover, so the drips stop', (how) => {
    vi.useFakeTimers();
    const { frame, root } = mount();
    act(() => { fireEvent.pointerDown(frame, { clientX: 300, clientY: 0.5 * BOX.h, pointerId: 1, button: 0, pointerType: 'mouse' }); });
    over(frame, 'pointerMove');
    frames(200);
    expect(drips()).toHaveLength(1);
    vi.mocked(cursor.leave).mockClear();
    act(() => { if (how === 'blur') fireEvent.blur(window); else fireEvent(frame, new PointerEvent('lostpointercapture', { pointerId: 1, pointerType: 'mouse' })); });
    frames(IDLE_MS + 2000);
    expect(drips()[0]!.stop, 'the lost stroke leaves nothing sounding').toHaveBeenCalled();
    expect(vi.mocked(cursor.leave)).toHaveBeenCalled();
    expect(vi.mocked(cursor.press)).toHaveBeenLastCalledWith(false);
    expect(root.dataset.kbScrubbed, 'the stroke counted once').toBe('1');
  });

  test('a window blur with no stroke live still stops the hover, so the drips stop', () => {
    vi.useFakeTimers();
    const { frame } = mount();
    over(frame, 'pointerMove');
    frames(200);
    expect(drips()).toHaveLength(1);
    act(() => { fireEvent.blur(window); });
    frames(IDLE_MS + 2000);
    expect(drips()[0]!.stop, 'a hovering pointer left behind by an alt-tab leaves nothing sounding').toHaveBeenCalled();
  });

  test('the capture the browser drops after an ordinary pointerup leaves the cursor shown and the drips going', () => {
    vi.useFakeTimers();
    const { frame } = mount();
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]]);
    frames(200);
    expect(drips(), 'the pointer rests over the ink').toHaveLength(1);
    vi.mocked(cursor.leave).mockClear();
    act(() => { fireEvent(frame, new PointerEvent('lostpointercapture', { pointerId: 1, pointerType: 'mouse' })); });
    frames(IDLE_MS + 2000);
    expect(vi.mocked(cursor.leave), 'the cursor is not taken away after the up').not.toHaveBeenCalled();
    expect(drips()[0]!.stop, 'the hover goes on while the pointer rests').not.toHaveBeenCalled();
  });

  describe('a window hidden mid-stroke', () => {
    const hide = (hidden: boolean) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    };
    afterEach(() => { delete (document as { hidden?: unknown }).hidden; });

    test('ends a live stroke and the hover', () => {
      vi.useFakeTimers();
      const { frame } = mount();
      act(() => { fireEvent.pointerDown(frame, { clientX: 300, clientY: 0.5 * BOX.h, pointerId: 1, button: 0, pointerType: 'mouse' }); });
      over(frame, 'pointerMove');
      frames(200);
      expect(drips()).toHaveLength(1);
      vi.mocked(cursor.leave).mockClear();
      hide(true);
      frames(IDLE_MS + 2000);
      expect(drips()[0]!.stop, 'a hidden window leaves nothing sounding').toHaveBeenCalled();
      expect(vi.mocked(cursor.leave)).toHaveBeenCalled();
      expect(vi.mocked(cursor.press)).toHaveBeenLastCalledWith(false);
    });

    test('shown again changes nothing', () => {
      vi.useFakeTimers();
      const { frame } = mount();
      act(() => { fireEvent.pointerDown(frame, { clientX: 300, clientY: 0.5 * BOX.h, pointerId: 1, button: 0, pointerType: 'mouse' }); });
      over(frame, 'pointerMove');
      frames(200);
      expect(drips()).toHaveLength(1);
      vi.mocked(cursor.leave).mockClear();
      hide(false);
      frames(IDLE_MS + 2000);
      expect(drips()[0]!.stop).not.toHaveBeenCalled();
      expect(vi.mocked(cursor.leave)).not.toHaveBeenCalled();
    });
  });

  test('under reduced motion a scrub of the wall still starts the drag loop', () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    try {
      const { frame } = mount();
      const at = { x: 100, y: 0.5 * BOX.h };
      act(() => { fireEvent.pointerDown(frame, { clientX: at.x, clientY: at.y, pointerId: 1, button: 0, pointerType: 'mouse' }); });
      for (let stroke = 0; stroke < 6; stroke++) {
        for (let i = 0; i < 10; i++) {
          at.x += stroke % 2 === 0 ? 6 : -6;
          act(() => { fireEvent.pointerMove(frame, { clientX: at.x, clientY: at.y, pointerId: 1, pointerType: 'mouse', buttons: 1 }); });
          act(() => { vi.advanceTimersByTime(16); });
        }
      }
      expect(vi.mocked(suds.wash)).not.toHaveBeenCalled();
      expect(sounds.now.loop.mock.calls.some(([k]) => k === 'sponge.drag')).toBe(true);
    } finally { document.documentElement.removeAttribute('data-kb-motion'); }
  });

  test('opening draw mode while the pointer rests over the wall stops the hover', () => {
    vi.useFakeTimers();
    const { frame } = mount();
    over(frame, 'pointerMove');
    frames(200);
    expect(drips()).toHaveLength(1);
    act(() => { fireEvent.click(screen.getByRole('button', { name: /draw/i })); });
    frames(IDLE_MS + 2000);
    expect(drips()[0]!.stop, 'draw mode ends the hover').toHaveBeenCalled();
  });
});

describe('a reader\'s scrub', () => {
  test('scrubs on their own screen and sends nothing, however long they wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, root, surface } = mount();
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]]);
    expect(scrubbed(root)).toBe(1);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(surface.wash).not.toHaveBeenCalled();
    await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
    /* The scrub thins the wall's own paint, on this screen. */
    const field = wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!).groups[0]!;
    expect(field.coatsAt(0.4 * BOX.w, 0.5 * BOX.h)).toBeLessThan(COATS.line);
  });

  test('a press where there is no ink is left to the page: it is not caught and scrubs nothing', () => {
    const { frame, root } = mount();
    const prevented = vi.fn();
    const watch = (e: Event) => { if (e.defaultPrevented) prevented(); };
    document.addEventListener('pointerdown', watch);
    drag(frame, [[0.3, 0.1], [0.4, 0.1]]);
    document.removeEventListener('pointerdown', watch);
    expect(scrubbed(root)).toBe(0);
    expect(prevented).not.toHaveBeenCalled();
  });

  test('is gone with the page: a new visit draws the wall as it is', () => {
    const first = mount();
    drag(first.frame, [[0.3, 0.5], [0.5, 0.5]]);
    expect(scrubbed(first.root)).toBe(1);
    first.unmount();
    expect(scrubbed(mount().root)).toBe(0);
  });
});

describe('the author\'s wash', () => {
  test('is sent once, as one wash, after 1.5 seconds without a stroke', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, surface } = mount({ author: true });
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS - 200); });
    drag(frame, [[0.7, 0.5], [0.8, 0.5], [0.9, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS - 1); });
    expect(surface.wash).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(surface.wash).toHaveBeenCalledTimes(1);
    const [play, input] = vi.mocked(surface.wash).mock.calls[0]!;
    expect(play).toBe(PLAY.id);
    const cuts = (input as { cuts: { draw: string; group: number; presses: [number, number][] }[] }).cuts;
    expect(Object.keys(input as object)).toEqual(['cuts']);
    /* Both drags are the one draw's one group: one cut, its presses in the group's units (a draw from before groups is in shares of the box). */
    expect(cuts).toHaveLength(1);
    expect(Object.keys(cuts[0]!).sort()).toEqual(['draw', 'group', 'presses']);
    expect([cuts[0]!.draw, cuts[0]!.group]).toEqual(['a1', 0]);
    expect(cuts[0]!.presses.length).toBeGreaterThanOrEqual(4);
    for (const [u, v] of cuts[0]!.presses) { expect(u).toBeGreaterThan(0.25); expect(u).toBeLessThan(0.95); expect(v).toBeCloseTo(0.5, 1); }
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(surface.wash).toHaveBeenCalledTimes(1);
  });

  test('a stroke lost by blur keeps what was washed, and is saved once as its own pointerup would have', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, surface } = mount({ author: true });
    const [first, ...rest] = ([[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]] as const).map(([x, y]) => px(x, y));
    const [x0, y0] = first!;
    act(() => { fireEvent.pointerDown(frame, { clientX: x0, clientY: y0, pointerId: 1, button: 0, pointerType: 'mouse' }); });
    for (const [x, y] of rest) act(() => { fireEvent.pointerMove(frame, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', buttons: 1 }); });
    act(() => { fireEvent.blur(window); });
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 100); });
    expect(surface.wash).toHaveBeenCalledTimes(1);
    const cuts = (vi.mocked(surface.wash).mock.calls[0]![1] as { cuts: { draw: string; presses: [number, number][] }[] }).cuts;
    expect(cuts).toHaveLength(1);
    expect(cuts[0]!.draw).toBe('a1');
    expect(cuts[0]!.presses.length).toBeGreaterThanOrEqual(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(surface.wash).toHaveBeenCalledTimes(1);
  });

  test('is sent as the post is left, without waiting out the pause', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, surface, unmount } = mount({ author: true });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    expect(surface.wash).not.toHaveBeenCalled();
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(surface.wash).toHaveBeenCalledTimes(1);
  });

  test('a refusal is shown in the view and not sent again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const wash = vi.fn(async () => ({ ok: false as const, error: 'This post is not yours to wash.' }));
    const { frame, shown } = mount({ author: true, surface: surfaceOf(MIDDLE, { wash }) });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 100); });
    expect(shown.at(-1)?.report).toBe('This post is not yours to wash.');
    await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * 2 ** MAX_SAVE_RETRIES); });
    expect(wash).toHaveBeenCalledTimes(1);
  });

  test('an answer that never came is sent again, a little later each time, and given up on after a few', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const wash = vi.fn(async () => ({ ok: false as const, error: LOST_ANSWER, uncertain: true as const }));
    const { frame } = mount({ author: true, surface: surfaceOf(MIDDLE, { wash }) });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS); });
    expect(wash).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS - 1); });
    expect(wash).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(wash).toHaveBeenCalledTimes(2);
    /* The next wait is twice as long, and the one after twice that. */
    for (const [times, tries] of [[2, 3], [4, 4]] as const) {
      await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * times - 1); });
      expect(wash).toHaveBeenCalledTimes(tries - 1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(wash).toHaveBeenCalledTimes(tries);
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * 2 ** (MAX_SAVE_RETRIES + 2)); });
    expect(wash).toHaveBeenCalledTimes(1 + MAX_SAVE_RETRIES);
  });

  test('is sent again after the post has left when the answer to the send on leaving never came', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const wash = vi.fn(async () => ({ ok: false as const, error: LOST_ANSWER, uncertain: true as const }));
    const { frame, unmount } = mount({ author: true, surface: surfaceOf(MIDDLE, { wash }) });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(wash).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * 2 ** (MAX_SAVE_RETRIES + 2)); });
    expect(wash).toHaveBeenCalledTimes(1 + MAX_SAVE_RETRIES);
  });

  test.each([['on the post', false], ['once the post has left', true]])('a stroke made while a wash is out is sent though that wash is refused, %s', async (_where, leaves) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let refuse: () => void = () => {};
    const wash = vi.fn(async (_play: string, _input: unknown) => answered()()).mockImplementationOnce(() => new Promise((done) => { refuse = () => done({ ok: false, error: 'no' } as never); }));
    const { frame, unmount } = mount({ author: true, surface: surfaceOf(MIDDLE, { wash }) });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS); });
    drag(frame, [[0.7, 0.5], [0.9, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS); });
    if (leaves) unmount();
    expect(wash).toHaveBeenCalledTimes(1);
    await act(async () => { refuse(); await vi.advanceTimersByTimeAsync(WASH_AFTER_MS); });
    expect(wash).toHaveBeenCalledTimes(2);
    /* The refused presses are not sent again. */
    for (const cut of (wash.mock.calls[1]![1] as { cuts: { presses: [number, number][] }[] }).cuts) for (const [u] of cut.presses) expect(u).toBeGreaterThan(0.6);
  });

  /* A wash the page gave up on carries the press to ask after (#2632): the card asks what became of it before it sends anything again. */
  const press = (n: number) => ({ request: `r${n}`, action: 'wash', at: 0 });
  const lostWash = (n: number) => ({ ok: false as const, error: LOST_ANSWER, uncertain: true as const, unanswered: press(n) });
  const pressesOf = (input: unknown) => (input as { cuts: { presses: [number, number][] }[] }).cuts.flatMap((c) => c.presses);
  /** The author's wall, its wash answered by `replies` in turn (then as `w-last`), one stroke made and its wash sent. */
  async function lostOnce(settle: (p: Unanswered) => Promise<Answer<Settled>>, ...replies: Answer<SurfaceAct>[]) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const wash = vi.fn(async (_play: string, _input: unknown): Promise<Answer<SurfaceAct>> => replies.shift() ?? answered('w-last')());
    const m = mount({ author: true, surface: surfaceOf(MIDDLE, { wash }) });
    const asked = vi.fn(settle);
    m.fake.settle = asked;
    drag(m.frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS); });
    expect(wash).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
    return { ...m, wash, asked };
  }
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const landed = (id = 'w1') => async () => ({ ok: true as const, value: { did: 'landed' as const, value: { id, kind: 'wash' } } });
  const nothing = async () => ({ ok: true as const, value: { did: 'nothing' as const } });
  const noAnswer = async () => ({ ok: false as const, error: LOST_ANSWER, uncertain: true as const });
  const LONG = RETRY_AFTER_MS * 2 ** (MAX_SAVE_RETRIES + 2);

  test('a wash with no answer that had landed is asked after and never sent again', async () => {
    const { wash, asked, shown } = await lostOnce(landed(), lostWash(1));
    expect(shown.at(-1)?.report).toBe(LOST_ANSWER);
    await pass(RETRY_AFTER_MS - 1);
    expect(asked).not.toHaveBeenCalled();
    await pass(1);
    expect(asked.mock.calls).toEqual([[press(1)]]);
    expect(shown.at(-1)?.report).toBeUndefined();
    await pass(LONG);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(1);
  });

  test('a press asked after is done with: the next stroke is sent with nothing asked', async () => {
    const { wash, asked, frame } = await lostOnce(landed(), lostWash(1));
    await pass(RETRY_AFTER_MS);
    expect(asked).toHaveBeenCalledTimes(1);
    drag(frame, [[0.7, 0.5], [0.9, 0.5]]);
    await pass(WASH_AFTER_MS);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(2);
  });

  test('a stroke made while the press is being asked after waits for the answer, and asks nothing itself', async () => {
    let answer: (a: Answer<Settled>) => void = () => {};
    const { wash, asked, frame } = await lostOnce(() => new Promise((done) => { answer = done; }), lostWash(1));
    await pass(RETRY_AFTER_MS);
    drag(frame, [[0.7, 0.5], [0.9, 0.5]]);
    await pass(WASH_AFTER_MS);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(1);
    await act(async () => { answer(await landed()()); await vi.advanceTimersByTimeAsync(0); });
    expect(wash).toHaveBeenCalledTimes(2);
    for (const [u] of pressesOf(wash.mock.calls[1]![1])) expect(u).toBeGreaterThan(0.6);
    await pass(LONG);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(2);
  });

  test('a wash with no answer that had not landed is sent again, once, whole', async () => {
    const { wash, asked, shown } = await lostOnce(nothing, lostWash(1));
    await pass(RETRY_AFTER_MS);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(2);
    expect(wash.mock.calls[1]).toEqual(wash.mock.calls[0]);
    expect(shown.at(-1)?.report).toBeUndefined();
    await pass(LONG);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(2);
  });

  test('each wash with no answer is asked after by its own press', async () => {
    const { wash, asked } = await lostOnce(nothing, lostWash(1), lostWash(2));
    await pass(LONG);
    expect(asked.mock.calls).toEqual([[press(1)], [press(2)]]);
    expect(wash).toHaveBeenCalledTimes(3);
  });

  test.each([
    ['no answer', noAnswer],
    ['a refusal', async () => ({ ok: false as const, error: 'sign in to act' })],
    ['a throw', async () => { throw new Error('gone'); }],
  ])('while asking gets %s nothing is sent, and it is given up on after a few; the next stroke asks again first', async (_what, reply) => {
    const { wash, asked, frame } = await lostOnce(reply, lostWash(1));
    await pass(LONG);
    expect(wash).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledTimes(MAX_SAVE_RETRIES);
    asked.mockImplementation(landed());
    drag(frame, [[0.7, 0.5], [0.9, 0.5]]);
    await pass(WASH_AFTER_MS);
    expect(asked).toHaveBeenCalledTimes(MAX_SAVE_RETRIES + 1);
    await pass(LONG);
    expect(wash).toHaveBeenCalledTimes(2);
    /* The first stroke had landed: only the new one goes. */
    for (const [u] of pressesOf(wash.mock.calls[1]![1])) expect(u).toBeGreaterThan(0.6);
  });

  test('a stroke made while a wash is unanswered goes with it where it had not landed', async () => {
    const { wash, frame } = await lostOnce(nothing, lostWash(1));
    drag(frame, [[0.7, 0.5], [0.9, 0.5]]);
    await pass(LONG);
    expect(wash).toHaveBeenCalledTimes(2);
    const [first, both] = wash.mock.calls.map((c) => pressesOf(c[1]));
    expect(both!.slice(0, first!.length)).toEqual(first);
    expect(both!.length).toBeGreaterThan(first!.length);
  });

  test('a wash that had landed is asked after once the post has left, and nothing is sent again', async () => {
    const { wash, asked, unmount } = await lostOnce(landed(), lostWash(1));
    unmount();
    await pass(LONG);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(wash).toHaveBeenCalledTimes(1);
  });

  test('a wash that never left the device is kept and sent again, with nothing to ask after', async () => {
    const { wash, asked, shown } = await lostOnce(nothing, { ok: false, error: 'You are offline.', notSent: true });
    expect(shown.at(-1)?.report).toBe('You are offline.');
    await pass(LONG);
    expect(asked).not.toHaveBeenCalled();
    expect(wash).toHaveBeenCalledTimes(2);
    expect(wash.mock.calls[1]).toEqual(wash.mock.calls[0]);
  });

  test('a refusal is announced once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const words = 'This post is not yours to wash.';
    const wash = vi.fn(async () => ({ ok: false as const, error: words }));
    const { frame } = mount({ author: true, surface: surfaceOf(MIDDLE, { wash }) });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 100); });
    expect(screen.getAllByRole('status').filter((n) => n.textContent === words)).toHaveLength(1);
  });

  test('a reader\'s Lens has Hold to scrub alone, and the author\'s also has Wash', () => {
    const reader = mount();
    expect(reader.shown.at(-1)?.controls.map((c) => c.label)).toEqual(['Hold to scrub']);
    reader.unmount();
    const author = mount({ author: true });
    expect(author.shown.at(-1)?.controls.map((c) => c.label)).toEqual(['Hold to scrub', 'Wash']);
  });
});

describe('the view', () => {
  test('says how much of the wall is covered, and how it ends', () => {
    const { shown } = mount();
    const view = shown.at(-1)!;
    expect(view.state).toBe('31% of the wall');
    expect(view.ends).toBe('Ends on your screen when you scrub it off.');
  });
});

describe('a wall under a splat', () => {
  const SEED = 21;
  const splatInk = () => new LayerInk(makeSplat(SEED), [], BOX);
  function both() {
    const claims = createClaims();
    const wall = surfaceOf([draw('a1', 0.5, 0.97)]);
    const whoopsPlay: CardPlay = { id: 'play-w', card: 'whoops', layer: 1, caster: 'c', message: '', config: { color: '#ff2bd6', seed: SEED }, playedAt: '2026-10-29T21:07:00.000Z', post: POST.id };
    const base = propsOf({ surface: wall, ink: claims.at('post:graffiti', 0) });
    const outer = { ...base, plays: [whoopsPlay], ink: claims.at('post:whoops', 1), surface: undefined, save: async () => ({ ok: true as const, value: { play: 'play-w', savedAt: '' } }) };
    const world = renderInWorld(
      <div className="kb-act-main" data-kb-content-area><WhoopsEffect {...outer}><Effect {...base} /></WhoopsEffect></div>,
    );
    return { ...world, wall, whoops: world.container.querySelector('[data-kb-whoops]') as HTMLElement, root: world.container.querySelector('.kb-graffiti') as HTMLElement, cell: world.container.querySelector('.kb-act-main') as HTMLElement };
  }
  const spot = (): [number, number] => {
    const ink = splatInk();
    const { cx, cy } = ink.splat.placement;
    const x = cx / DESIGN.w;
    return ink.has(x, cy) ? [x, cy] : [x, cy + 0.05];
  };

  test('a press on the splat\'s ink over the wall scrubs the splat and not the wall', () => {
    const { cell, root, whoops } = both();
    const [x, y] = spot();
    /* The wall has a stripe where the splat is: put one through the spot's row too. */
    expect(spray.hitAt([draw('t', y)], BOX, x * BOX.w, y * BOX.h)).toBe(true);
    /* A wash takes some of the splat's ink each pass (docs/plans/2026-11-12-whoops-ink-field-design.md, section 2), so
       its core opens only after several. Press until the first hole opens and no further: each of those presses starts
       on the splat's ink, so none reaches the wall (a press that starts where the splat is washed away would). */
    const washed = () => Number(whoops.dataset.kbWashed!.split(' ')[0]);
    for (let pass = 0; pass < 14 && washed() === 0; pass++) drag(cell, [[x, y], [x + 0.05, y], [x + 0.1, y]]);
    expect(Number(whoops.dataset.kbWashed!.split(' ')[0])).toBeGreaterThan(0);
    expect(scrubbed(root)).toBe(0);
  });

  test('in draw mode a press on the splat\'s ink draws, under it, and scrubs neither the splat nor the wall', () => {
    const { root, whoops } = both();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
    const surface = root.querySelector('[data-kb-draw-surface]') as HTMLElement;
    const [x, y] = spot();
    drag(surface, [[x, y], [x + 0.05, y], [x + 0.1, y]]);
    expect(Number(surface.dataset.kbStrokes)).toBe(1);
    expect(Number(whoops.dataset.kbWashed!.split(' ')[0])).toBe(0);
    expect(scrubbed(root)).toBe(0);
  });

  test('a press beside the splat\'s ink, on the wall, scrubs the wall', () => {
    const { cell, root, whoops } = both();
    const ink = splatInk();
    expect(ink.has(0.3, 0.97)).toBe(false);
    drag(cell, [[0.3, 0.97], [0.4, 0.97], [0.5, 0.97]]);
    expect(scrubbed(root)).toBe(1);
    expect(Number(whoops.dataset.kbWashed!.split(' ')[0])).toBe(0);
  });
});

describe('in the ORIGIN box', () => {
  /** The frame sits 12px right and 8px down in the area. */
  const realRect = Element.prototype.getBoundingClientRect;
  afterEach(() => { Element.prototype.getBoundingClientRect = realRect; });
  const frameAt = () => {
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const at = this.classList.contains('kb-graffiti-frame') ? { left: 12, top: 8 } : { left: 0, top: 0 };
      return { ...at, right: at.left, bottom: at.top, width: 0, height: 0, x: at.left, y: at.top, toJSON() {} } as DOMRect;
    };
  };

  test("the wall is the content area's size and the Draw tile stands in the corner of the area's foot", () => {
    frameAt();
    const see = stubViewport();
    const { area } = mount({ place: 'origin' });
    see(true);
    const canvas = area.querySelector('canvas[data-kb-effect-ink]') as HTMLCanvasElement;
    expect(canvas, 'the wall is drawn, the area measuring something').not.toBeNull();
    expect([canvas.width, canvas.height], "the area's box").toEqual([AREA.w, AREA.h]);
    expect([canvas.style.left, canvas.style.top], "in the area's slot, from the area's corner").toEqual(['0px', '0px']);
    expect(vi.mocked(spray.paintWall).mock.calls.at(-1)![1], "painted at the area's box").toEqual(AREA);
    const tile = screen.getByRole('button', { name: 'Draw' });
    expect([tile.style.left, tile.style.top], "8px inside the area's bottom right, from the frame's corner (12, 8)").toEqual([`${AREA.w - 8 - 12}px`, `${AREA.h - 8 - 8}px`]);
  });

  test('a press at a share of the body in the thread and at the same share of the area is the same point of the wall: the hit test is asked for the same share of each measured box, and both scrub', () => {
    /* What is drawn is paintWall's (spray.test.tsx owns its pixels); what a mount decides is the box it measures and the share a press is read at. */
    const asked = (place: 'thread' | 'origin', share: readonly [number, number]) => {
      const { area, cell, root, unmount } = mount({ place });
      const [target, box] = place === 'origin' ? [area, AREA] : [cell, BOX];
      vi.mocked(spray.hitAt).mockClear();
      const at = [share[0] * box.w, share[1] * box.h] as const;
      act(() => { fireEvent.pointerDown(target, { clientX: at[0], clientY: at[1], pointerId: 1, button: 0, pointerType: 'mouse' }); });
      act(() => { fireEvent.pointerMove(target, { clientX: at[0] + 20, clientY: at[1], pointerId: 1, pointerType: 'mouse', buttons: 1 }); });
      act(() => { fireEvent.pointerUp(target, { clientX: at[0] + 20, clientY: at[1], pointerId: 1, pointerType: 'mouse' }); });
      const call = vi.mocked(spray.hitAt).mock.calls[0]!;
      const result = { box: call[1], share: [call[2] / call[1].w, call[3] / call[1].h], scrubbed: scrubbed(root) };
      unmount();
      return result;
    };
    const inThread = asked('thread', [0.5, 0.5]);
    const inArea = asked('origin', [0.5, 0.5]);
    expect(inThread.box, 'the thread measures the body').toEqual(BOX);
    expect(inArea.box, "the origin box measures the area, not the post's body").toEqual(AREA);
    expect(inArea.share, 'the same share of each box is asked').toEqual(inThread.share);
    expect(inThread.share[0]).toBeCloseTo(0.5, 5);
    expect(inThread.share[1]).toBeCloseTo(0.5, 5);
    expect([inThread.scrubbed, inArea.scrubbed], 'a press on the middle stripe scrubs in both').toEqual([1, 1]);
    const offStripe = [asked('thread', [0.5, 0.1]), asked('origin', [0.5, 0.1])];
    expect(offStripe.map((r) => r.scrubbed), 'and a press off the stripe, at the same share, scrubs in neither').toEqual([0, 0]);
  });

  test('opens draw mode, as an addition to the wall', () => {
    const { root } = mount();
    expect(root.dataset.kbDrawing).toBeUndefined();
    const tile = screen.getByRole('button', { name: 'Draw' });
    expect(tile.closest('[data-kb-over-ink]')).not.toBeNull();
    act(() => { fireEvent.click(tile); });
    expect(root.dataset.kbDrawing).toBe('true');
  });

  test('is drawn in the can the reader picked last, kept for their account', () => {
    localStorage.setItem('kb-graffiti-can:acct-1', 'teal');
    const { root } = mount();
    expect((root.querySelector('[data-kb-can]') as HTMLElement).dataset.kbCan).toBe('teal');
  });

  test('where storage throws the tile is drawn in the default can', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      const { root } = mount();
      expect((root.querySelector('[data-kb-can]') as HTMLElement).dataset.kbCan).toBe('cyan');
    } finally { get.mockRestore(); }
  });

  test('a signed-out reader, or one with no character, sees no tile', () => {
    player.value = { session: { signedIn: false, account: null }, hudCharacter: null, actingCharacters: [] };
    expect(mount().root.querySelector('[data-kb-over-ink]')).toBeNull();
    player.value = { session: { signedIn: true, account: 'acct-1' }, hudCharacter: null, actingCharacters: [] };
    expect(mount().root.querySelector('[data-kb-over-ink]')).toBeNull();
  });

  test('a press on the tile starts no stroke, where the same press on the wall would', () => {
    const { root, frame } = mount();
    const tile = screen.getByRole('button', { name: 'Draw' });
    const [x, y] = px(0.5, 0.5);
    expect(spray.hitAt(MIDDLE, BOX, x, y)).toBe(true);
    act(() => { fireEvent.pointerDown(tile, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse' }); });
    expect(scrubbed(root)).toBe(0);
    drag(frame, [[0.5, 0.5], [0.55, 0.5]]);
    expect(scrubbed(root)).toBe(1);
  });
});

describe('the Draw tile keeps its place as the body changes', () => {
  /** Boxes by class: the body 600 by 400, the words down to its row, the row's first tile at its left and any after it as wide as the row, and the tile. */
  const AT: Record<string, readonly [number, number, number, number]> = { 'kb-act-main': [0, 0, 600, 400], 'kb-graffiti': [0, 0, 600, 345], 'kb-graffiti-draw': [0, 0, 100, 46], 'at-left': [6, 354, 60, 36], 'at-all': [6, 354, 588, 36] };
  const frames = () => act(async () => { await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))); });
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const [left, top, width, height] = AT[this.classList[0] ?? ''] ?? [0, 0, 0, 0];
      return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const foot = (cell: HTMLElement) => cell.querySelector<HTMLElement>('.kb-graffiti-foot')!;
  const row = () => { const el = document.createElement('div'); el.className = 'kb-reactions'; el.innerHTML = '<ul><li class="at-left">1</li></ul>'; return el; };

  test("a row that arrives has the tile beside it, one that fills sends it to a line of its own at the tile's height, and one that empties takes it back", async () => {
    const { cell } = mount();
    const r = row();
    cell.append(r);
    await frames();
    const level = { left: '592px', top: '349px' };
    expect(foot(cell).dataset.kbOwnLine).toBeUndefined();
    expect(foot(cell).style.minHeight, 'it takes no room there').toBe('');
    expect(screen.getByRole('button', { name: 'Draw' }).style).toMatchObject(level);
    const more = document.createElement('li');
    more.className = 'at-all';
    r.querySelector('ul')!.append(more);
    await frames();
    expect(foot(cell).dataset.kbOwnLine).toBe('');
    expect(foot(cell).style.minHeight).toBe('46px');
    expect(screen.getByRole('button', { name: 'Draw' }).style.left).toBe('');
    more.remove();
    await frames();
    expect(foot(cell).dataset.kbOwnLine).toBeUndefined();
    /* What stands under the row is read again as its words change, though its size does not. */
    const under = document.createElement('p');
    under.textContent = 'short';
    cell.append(under);
    await frames();
    vi.mocked(Element.prototype.getBoundingClientRect).mockClear();
    under.firstChild!.nodeValue = 'a longer line';
    await frames();
    expect(vi.mocked(Element.prototype.getBoundingClientRect), 'measured again').toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Draw' }).style).toMatchObject(level);
  });

  test('the tile, the row and what stands with them are watched for their size, once each, and let go when they leave', async () => {
    const watched: Element[] = [], dropped: Element[] = [];
    vi.stubGlobal('ResizeObserver', class { observe(el: Element) { watched.push(el); } unobserve(el: Element) { dropped.push(el); } disconnect() {} });
    const { cell, root } = mount();
    const r = row();
    watched.length = 0;
    cell.append(r);
    await frames();
    expect(watched).toEqual([screen.getByRole('button', { name: 'Draw' }), r, root]);
    watched.length = 0; dropped.length = 0;
    r.querySelector('li')!.textContent = '2';
    await frames();
    expect([watched, dropped], 'the same parts are not watched again').toEqual([[], []]);
    r.remove();
    await frames();
    expect(dropped).toContain(r);
    expect(watched).not.toContain(r);
  });
});

describe('leaving draw mode', () => {
  const leave = (visible: boolean) => {
    const { root } = mount();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
    expect(root.querySelector('.kb-graffiti-foot'), 'the foot is kept while there is no tile').not.toBeNull();
    const matches = Element.prototype.matches;
    const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, sel: string) { return sel === ':focus-visible' ? visible : matches.call(this, sel); });
    const rect = Element.prototype.getBoundingClientRect;
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return this.classList.contains('kb-graffiti-draw') ? { left: 0, right: 100, top: 5000, bottom: 5044, width: 100, height: 44, x: 0, y: 5000, toJSON() {} } as DOMRect : rect.call(this); });
    const scrolled: Element[] = [];
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    spy.mockRestore(); rects.mockRestore();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    const tile = screen.getByRole('button', { name: 'Draw' });
    expect(tile).toHaveFocus();
    expect(focus, 'the focus itself moves no page').toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockRestore();
    return scrolled.includes(tile);
  };
  test('a keyboard is shown the tile its focus goes back to, out of the window at the foot of a tall post', () => { expect(leave(true)).toBe(true); });
  test("a pointer's page stays on what was drawn", () => { expect(leave(false)).toBe(false); });
});

describe('opening draw mode brings the post clear of the dock', () => {
  const frameOf = () => act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
  const box = (el: HTMLElement, top: number, height: number) => { el.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 600, width: 600, height, x: 0, y: top, toJSON: () => ({}) }); };
  beforeEach(() => {
    vi.stubGlobal('innerHeight', 800);
    document.documentElement.style.scrollPaddingTop = '60px';
    document.documentElement.style.scrollPaddingBottom = '400px';
  });
  afterEach(() => {
    document.documentElement.style.removeProperty('scroll-padding-top');
    document.documentElement.style.removeProperty('scroll-padding-bottom');
  });

  test('a post behind where the dock lands is scrolled to the top of the clear area, after the dock has mounted', async () => {
    const { cell } = mount();
    const scroll = vi.fn();
    cell.scrollIntoView = scroll;
    box(cell, 300, 400);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
    await frameOf();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
  });

  test('a post wholly in the clear area is not scrolled, and nothing scrolls before draw mode opens', async () => {
    const { cell } = mount();
    const scroll = vi.fn();
    cell.scrollIntoView = scroll;
    box(cell, 100, 200);
    await frameOf();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
    await frameOf();
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe('draw mode on a wall that is there', () => {
  const open = () => { act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); }); };
  const frameOf = () => act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
  const surfaceOf2 = (root: HTMLElement) => root.querySelector('[data-kb-draw-surface]') as HTMLElement;
  const strokesOf = (root: HTMLElement) => Number(surfaceOf2(root).dataset.kbStrokes);

  test('opens the toolbar and a surface over the post body, and the tile steps aside', () => {
    const { root } = mount();
    open();
    expect(screen.getByRole('group', { name: 'Graffiti tools' })).toBeInTheDocument();
    expect(surfaceOf2(root)).not.toBeNull();
    expect(surfaceOf2(root).hasAttribute('data-kb-over-ink')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Draw' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Spray' })).toHaveFocus();
  });

  test('the meter starts at the wall as its Acts leave it, of the limit the surface gives', () => {
    mount({ surface: surfaceOf(MIDDLE, { covered: 3100, most: 4000 }) });
    open();
    expect(screen.getByText(/^Wall \d+% of 40%$/)).toBeInTheDocument();
    expect(screen.getByText('Draw something first')).toBeInTheDocument();
  });

  test('a press draws and never scrubs the wall, even on its ink', () => {
    const { root } = mount();
    open();
    drag(surfaceOf2(root), [[0.3, 0.5], [0.5, 0.5], [0.7, 0.5]]);
    expect(strokesOf(root)).toBe(1);
    expect(scrubbed(root)).toBe(0);
  });

  test('what is drawn is painted into the wall\'s own layer after the wall\'s Acts, before it is tagged', async () => {
    const { root } = mount();
    open();
    drag(surfaceOf2(root), [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    await frameOf();
    const last = vi.mocked(spray.paintWall).mock.calls.at(-1)!;
    expect(wallOf(last).groups).toHaveLength(1);
    const draft = last[4] as spray.WallAct;
    expect(draft.kind).toBe('draw');
    expect((draft.payload as { groups: { strokes: unknown[] }[] }).groups[0]!.strokes).toHaveLength(1);
  });

  test('a hit on the wall is not made by a drawing not yet tagged: only the wall\'s Acts are its ink', () => {
    const { frame, root } = mount();
    open();
    drag(surfaceOf2(root), [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    drag(frame, [[0.4, 0.2], [0.6, 0.2]]);
    expect(scrubbed(root)).toBe(0);
  });

  test('Tag it sends the draw as the reader\'s character on this play and closes draw mode, keeping the can for the tile', async () => {
    const { root, surface } = mount();
    open();
    act(() => { fireEvent.click(screen.getByRole('radio', { name: 'Pink' })); });
    drag(surfaceOf2(root), [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tag it' })); });
    expect(surface.draw).toHaveBeenCalledTimes(1);
    const [play, as, input, says] = vi.mocked(surface.draw).mock.calls[0]!;
    expect(says).toMatchObject({ kind: expect.any(String) });
    expect([play, as]).toEqual(['play-g', 'c1']);
    expect(input).toMatchObject({ box: { w: BOX.w / 16, h: BOX.h / 16 }, groups: [{ at: [0.5, 0.2], unit: 'em', strokes: [{ can: 'pink', cap: 'stock', points: [[-7.5, 0], [0, 0], [7.5, 0]] }] }] });
    expect((input as { groups: unknown[] }).groups).toHaveLength(1);
    expect(root.dataset.kbDrawing).toBeUndefined();
    expect(screen.queryByRole('group', { name: 'Graffiti tools' })).toBeNull();
    expect(root.querySelector('[data-kb-can]')).toHaveAttribute('data-kb-can', 'pink');
    expect(screen.getByRole('button', { name: 'Draw' })).toHaveFocus();
  });

  test('a refusal stays in the toolbar and the drawing is kept, with draw mode open', async () => {
    const surface = surfaceOf(MIDDLE, { draw: vi.fn(async () => ({ ok: false as const, error: 'This tag would take the wall to 46%; its limit is 40%.' })) });
    const { root } = mount({ surface });
    open();
    drag(surfaceOf2(root), [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tag it' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('This tag would take the wall to 46%; its limit is 40%.');
    expect(root.dataset.kbDrawing).toBe('true');
    expect(strokesOf(root)).toBe(1);
  });

  test('Cancel with nothing drawn closes at once; with strokes it asks first, and Leave drops the drawing and clears it from the wall\'s layer', async () => {
    const { root } = mount();
    open();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(root.dataset.kbDrawing).toBeUndefined();
    open();
    drag(surfaceOf2(root), [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(root.dataset.kbDrawing).toBe('true');
    expect(screen.getByText('Leave without tagging? Your drawing isn\'t saved.')).toBeInTheDocument();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Leave' })); });
    expect(root.dataset.kbDrawing).toBeUndefined();
    await frameOf();
    expect(vi.mocked(spray.paintWall).mock.calls.at(-1)![4]).toBeNull();
  });
});

describe('a finger', () => {
  interface Finger { readonly id: number; readonly at: readonly [number, number] }
  function touch(target: HTMLElement, type: 'touchstart' | 'touchmove' | 'touchend', down: readonly Finger[], changed: readonly Finger[]): boolean {
    const list = (fingers: readonly Finger[]) => fingers.map((f) => ({ identifier: f.id, clientX: f.at[0], clientY: f.at[1], target }));
    const event = new TouchEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: list(down) }, targetTouches: { value: list(down) }, changedTouches: { value: list(changed) } });
    act(() => { target.dispatchEvent(event); });
    return event.defaultPrevented;
  }

  test('a quick vertical swipe scrolls the page and draws nothing', () => {
    const { cell, root } = mount();
    const [x, y] = px(0.5, 0.5);
    touch(cell, 'touchstart', [{ id: 1, at: [x, y] }], [{ id: 1, at: [x, y] }]);
    const prevented = touch(cell, 'touchmove', [{ id: 1, at: [x, y + 30] }], [{ id: 1, at: [x, y + 30] }]);
    touch(cell, 'touchend', [], [{ id: 1, at: [x, y + 30] }]);
    expect(prevented).toBe(false);
    expect(scrubbed(root)).toBe(0);
  });

  test('a sideways swipe wipes, and the page\'s scroll is refused for it', () => {
    const { cell, root } = mount();
    const [x, y] = px(0.3, 0.5);
    touch(cell, 'touchstart', [{ id: 1, at: [x, y] }], [{ id: 1, at: [x, y] }]);
    const prevented = touch(cell, 'touchmove', [{ id: 1, at: [x + 30, y] }], [{ id: 1, at: [x + 30, y] }]);
    touch(cell, 'touchend', [], [{ id: 1, at: [x + 30, y] }]);
    expect(prevented).toBe(true);
    expect(scrubbed(root)).toBe(1);
  });
});

describe('a hold, and the order of a scrub', () => {
  function touch(target: HTMLElement, type: 'touchstart' | 'touchend', at: readonly [number, number]) {
    const list = [{ identifier: 1, clientX: at[0], clientY: at[1], target }];
    const event = new TouchEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: type === 'touchend' ? [] : list }, targetTouches: { value: list }, changedTouches: { value: list } });
    act(() => { target.dispatchEvent(event); });
  }

  test('a finger held 180ms on the paint grabs it with no movement, and not before', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { cell, root } = mount();
    touch(cell, 'touchstart', px(0.5, 0.5));
    act(() => { vi.advanceTimersByTime(HOLD_MS - 1); });
    expect(scrubbed(root)).toBe(0);
    act(() => { vi.advanceTimersByTime(1); });
    expect(scrubbed(root)).toBe(1);
  });

  let latest: NonNullable<EffectProps['surface']> | null = null;
  const lastSurface = () => latest;
  function hosted(o: { author?: boolean; wash?: NonNullable<EffectProps['surface']>['wash'] } = {}) {
    const ink = createClaims().at('post:graffiti', 0);
    let set: (acts: readonly SurfaceAct[]) => void = () => {};
    let bump: () => void = () => {};
    const wash = vi.fn(o.wash ?? answered('w1'));
    function Host() {
      const [acts, setActs] = useState<readonly SurfaceAct[]>(MIDDLE);
      const [n, setN] = useState(0);
      set = setActs;
      bump = () => setN((v) => v + 1);
      const surface = useMemo(() => { latest = surfaceOf(acts, { wash }); return latest; }, [acts]);
      return <div className="kb-act-main" data-kb-content-area><Effect {...propsOf({ surface, ink, ...(o.author ? { author: true } : {}) })}><p data-n={n}>The post&apos;s words.</p></Effect></div>;
    }
    const world = renderInWorld(<Host />);
    return { ...world, setActs: (a: readonly SurfaceAct[]) => act(() => set(a)), bump: () => act(() => bump()), frame: world.container.querySelector('.kb-graffiti-frame') as HTMLElement };
  }
  const lastWall = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!);

  test('a scrub is kept for the visit: a new tag arriving rebuilds the wall and the thinned paint stays thinned, and the tag is whole', () => {
    const { frame, setActs } = hosted();
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    const thinned = lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h);
    expect(thinned).toBeLessThan(COATS.line);
    /* The reader's own tag, which is there at once; another's is sprayed on (below). */
    setActs([...MIDDLE, { ...draw('a2', 0.2), character: 'c1' } as SurfaceAct]);
    const wall = lastWall();
    expect(wall.groups).toHaveLength(2);
    expect(wall.groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h)).toBeCloseTo(thinned, 1);
    expect(wall.groups[1]!.coatsAt(0.4 * BOX.w, 0.2 * BOX.h)).toBe(COATS.line);
  });

  test('a scrub is not made twice once the wall holds the wash that saved it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, setActs } = hosted({ author: true });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 10); });
    const cuts = (vi.mocked(lastSurface()!.wash).mock.calls[0]![1] as { cuts: unknown[] }).cuts;
    const saved: SurfaceAct = { id: 'w1', kind: 'wash', character: 'c', createdAt: '2026-10-29T21:09:00.000Z', payload: { cuts } } as unknown as SurfaceAct;
    const before = lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h);
    setActs([...MIDDLE, saved]);
    expect(lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h)).toBeCloseTo(before, 1);
  });

  test('a wash answered without an id keeps its presses until the acts hold a wash newer than they were sent, not at any change of the acts', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const noId = async () => ({ ok: true as const, value: { kind: 'wash' } as unknown as SurfaceAct });
    const { frame, setActs } = hosted({ author: true, wash: noId });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 10); });
    const cuts = (vi.mocked(lastSurface()!.wash).mock.calls[0]![1] as { cuts: unknown[] }).cuts;
    const at = () => lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h);
    const thinned = at();
    expect(thinned).toBeLessThan(COATS.line);
    /* Another act arrives: it is not the wash that was sent, so the paint does not come back. */
    setActs([...MIDDLE, draw('other', 0.8)]);
    expect(at()).toBeCloseTo(thinned, 1);
    /* It was saved, so nothing sends it again. */
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(vi.mocked(lastSurface()!.wash)).toHaveBeenCalledTimes(1);
    /* The wash arrives: the presses are replayed from it, and the wall is the same. */
    const saved: SurfaceAct = { id: 'w9', kind: 'wash', character: 'c', createdAt: '2026-10-29T21:09:00.000Z', payload: { cuts } } as unknown as SurfaceAct;
    setActs([...MIDDLE, draw('other', 0.8), saved]);
    expect(at()).toBeCloseTo(thinned, 1);
  });

  test('a wash that lands in the acts before an answer with no id is the wash that was sent, and its presses are not made twice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let land: (cuts: unknown[]) => void = () => {};
    const landsFirst = async (_id: string, body: unknown) => {
      land((body as { cuts: unknown[] }).cuts);
      /* The wall is painted from the acts that hold the wash, with the answer still on its way. */
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      return { ok: true as const, value: { kind: 'wash' } as unknown as SurfaceAct };
    };
    const { frame, setActs } = hosted({ author: true, wash: landsFirst as never });
    land = (cuts) => setActs([...MIDDLE, { id: 'w9', kind: 'wash', character: 'c', createdAt: '2026-10-29T21:09:00.000Z', payload: { cuts } } as unknown as SurfaceAct]);
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    const at = () => lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h);
    await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
    const thinned = at(), made = lastWall().groups[0]!.log.length;
    expect(thinned).toBeLessThan(COATS.line);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 10); });
    expect(vi.mocked(lastSurface()!.wash)).toHaveBeenCalledTimes(1);
    /* Once the answer is in, the wall is the saved wash alone, as thin as the press made it and no thinner. */
    await act(async () => { await vi.mocked(lastSurface()!.wash).mock.results[0]!.value; });
    await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
    expect(at()).toBeCloseTo(thinned, 1);
    expect(lastWall().groups[0]!.log.length, 'the presses replayed once, from the saved wash').toBe(made);
  });

  test('a wash answered with its id keeps its presses until the acts hold that very wash, not another newer one', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, setActs } = hosted({ author: true });
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 10); });
    const at = () => lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h);
    const thinned = at();
    expect(thinned).toBeLessThan(COATS.line);
    setActs([...MIDDLE, { id: 'w0', kind: 'wash', character: 'c', createdAt: '2026-10-29T21:09:00.000Z', payload: { cuts: [] } } as unknown as SurfaceAct]);
    expect(at()).toBeCloseTo(thinned, 1);
  });

  test('a wash with no answer that is on the wall before it is asked after, and whose settled answer names no id, is not made twice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const lost = async () => ({ ok: false as const, error: LOST_ANSWER, uncertain: true as const, unanswered: { request: 'r1', action: 'wash', at: 0 } });
    const { fake, frame, setActs } = hosted({ author: true, wash: lost as never });
    fake.settle = vi.fn(async () => ({ ok: true as const, value: { did: 'landed' as const, value: null } }));
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 10); });
    const made = lastWall().groups[0]!.log.length;
    const cuts = (vi.mocked(lastSurface()!.wash).mock.calls[0]![1] as { cuts: unknown[] }).cuts;
    setActs([...MIDDLE, { id: 'w9', kind: 'wash', character: 'c', createdAt: '2026-10-29T21:09:00.000Z', payload: { cuts } } as unknown as SurfaceAct]);
    await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS); });
    await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
    expect(fake.settle).toHaveBeenCalledTimes(1);
    expect(lastWall().groups[0]!.log.length, 'the presses replayed once, from the saved wash').toBe(made);
  });

  test('a wash leaves the acts and a new one arrives: the answer had no id, and the new wash is not the old one', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const noId = async () => ({ ok: true as const, value: { kind: 'wash' } as unknown as SurfaceAct });
    const wash = (id: string, cuts: unknown[]): SurfaceAct => ({ id, kind: 'wash', character: 'c', createdAt: '2026-10-29T21:09:00.000Z', payload: { cuts } } as unknown as SurfaceAct);
    const { frame: body, setActs } = hosted({ author: true, wash: noId });
    /* One wash is already in the acts as the scrub is sent. */
    setActs([...MIDDLE, wash('w0', [])]);
    drag(body, [[0.3, 0.5], [0.5, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS + 10); });
    const cuts = (vi.mocked(lastSurface()!.wash).mock.calls[0]![1] as { cuts: unknown[] }).cuts;
    const at = () => lastWall().groups[0]!.coatsAt(0.4 * BOX.w, 0.5 * BOX.h);
    const thinned = at();
    expect(thinned).toBeLessThan(COATS.line);
    /* The old wash goes, which is no news of the one that was sent. */
    setActs([...MIDDLE]);
    expect(at()).toBeCloseTo(thinned, 1);
    /* A new wash arrives, the one that was sent: the presses are replayed from it once, not on top of the kept ones. */
    setActs([...MIDDLE, wash('w9', cuts)]);
    expect(at()).toBeCloseTo(thinned, 1);
  });
});

describe('draw mode and the wall it is drawn on', () => {
  function hosted() {
    const ink = createClaims().at('post:graffiti', 0);
    let setActs: (acts: readonly SurfaceAct[]) => void = () => {};
    let setHas: (has: boolean) => void = () => {};
    function Host() {
      const [acts, sa] = useState<readonly SurfaceAct[]>(MIDDLE);
      const [has, sh] = useState(true);
      setActs = sa;
      setHas = sh;
      const surface = useMemo(() => surfaceOf(acts), [acts]);
      return <div className="kb-act-main" data-kb-content-area><Effect {...propsOf({ surface, ink })} plays={has ? [PLAY] : []} /></div>;
    }
    const world = renderInWorld(<Host />);
    return { ...world, root: world.container.querySelector('.kb-graffiti') as HTMLElement, setActs: (a: readonly SurfaceAct[]) => act(() => setActs(a)), setHas: (h: boolean) => act(() => setHas(h)) };
  }
  const open = () => { act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); }); };
  const lastCall = () => vi.mocked(spray.paintWall).mock.calls.at(-1)!;

  test('where draw mode can no longer be drawn (the play is gone) it closes, and the tile is there when it can again', () => {
    const { root, setHas } = hosted();
    open();
    expect(root.dataset.kbDrawing).toBe('true');
    setHas(false);
    expect(root.dataset.kbDrawing).toBeUndefined();
    setHas(true);
    expect(screen.getByRole('button', { name: 'Draw' })).toBeInTheDocument();
  });

  test('after Tag it the drawing stays painted until the wall holds the new draw, then is dropped', async () => {
    const { root, setActs } = hosted();
    open();
    drag(root.querySelector('[data-kb-draw-surface]') as HTMLElement, [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tag it' })); });
    expect(root.dataset.kbDrawing).toBeUndefined();
    await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
    expect(wallOf(lastCall()).groups).toHaveLength(1);
    expect((lastCall()[4] as spray.WallAct).kind).toBe('draw');
    const tagged = { ...draw('d', 0.2), character: 'c1' } as SurfaceAct;
    setActs([...MIDDLE, tagged]);
    expect(wallOf(lastCall()).groups).toHaveLength(2);
    expect(lastCall()[4]).toBeNull();
  });

  test('a wall that changes some other way drops the held drawing too', async () => {
    const { root, setActs } = hosted();
    open();
    drag(root.querySelector('[data-kb-draw-surface]') as HTMLElement, [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tag it' })); });
    setActs([...MIDDLE, draw('other', 0.8)]);
    /* Another's drawing is only starting to go on: none of it is on the wall yet. */
    expect(wallOf(lastCall()).groups).toHaveLength(1);
    expect(lastCall()[4]).toBeNull();
  });
});

describe('the words under the paint', () => {
  const words = <p data-testid="plain"><a href="#under" data-testid="link">a link</a> and plain words under the paint.</p>;

  test('the body is never made inert, and no second copy of the words is read out', () => {
    const { root } = mount({ children: words });
    expect(root.querySelector('[data-kb-graffiti-layout]')!.hasAttribute('inert')).toBe(false);
    expect(root.querySelector('[data-kb-readout]')).toBeNull();
  });

  test('a link under the ink is focusable and a press on it goes to it and starts no scrub', () => {
    const { root } = mount({ children: words });
    const link = screen.getByTestId('link');
    link.focus();
    expect(link).toHaveFocus();
    const [x, y] = px(0.5, 0.5);
    act(() => { fireEvent.pointerDown(link, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse' }); });
    act(() => { fireEvent.pointerUp(link, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse' }); });
    expect(scrubbed(root)).toBe(0);
  });

  test('a press on plain text under the ink still scrubs it', () => {
    const { root } = mount({ children: words });
    drag(screen.getByTestId('plain'), [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]]);
    expect(scrubbed(root)).toBe(1);
  });

  test('the ink canvases do not take the pointer', () => {
    const css = readFileSync('instances/divided-world/cards/graffiti/graffiti.css', 'utf8');
    expect(/\.kb-graffiti-ink,\s*\.kb-graffiti-suds\s*\{[^}]*pointer-events:\s*none/u.test(css)).toBe(true);
  });

  test('the Draw tile\'s can is the upright cell of the sheet in the color held, hidden from a reader', () => {
    mount({ children: 'words' });
    const art = screen.getByRole('button', { name: 'Draw' }).querySelector<HTMLElement>('.kb-graffiti-canart')!;
    expect(art.getAttribute('aria-hidden')).toBe('true');
    expect(art.style.getPropertyValue('--kb-can-color')).not.toBe('');
    expect(art.style.getPropertyValue('--kb-can-pos')).toBe('50% 100%');
  });

  /* The ORIGIN box breaks its words anywhere (spin.css), and the tile, absolute at the area's right edge, shrinks to its narrowest: a letter a row. */
  test('the Draw tile keeps its word on one line wherever it is drawn', () => {
    const css = readFileSync('instances/divided-world/cards/graffiti/graffiti.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const rule = /\.kb-graffiti-draw\.kb-graffiti-draw\s*\{([^}]*)\}/u.exec(css)?.[1] ?? '';
    expect(rule, 'the tile does not wrap').toMatch(/white-space:\s*nowrap/u);
    expect(rule, "the tile does not take the box's break-anywhere").toMatch(/overflow-wrap:\s*normal/u);
  });
});

/** A draw in the groups' shape: one group of one stroke, a box attachment at the middle unless told. */
const grouped = (id: string, points: [number, number][], over: Record<string, unknown> = {}): SurfaceAct => ({
  id, kind: 'draw', character: 'drawer', createdAt: '2026-10-29T21:06:00.000Z',
  payload: { box: { w: 37.5, h: 25 }, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [{ can: 'red', cap: 'stock', points }], ...over }] },
} as unknown as SurfaceAct);
const EM_PX = 16;

describe('the wash is sent in the groups\' own units', () => {
  test('a group scaled to half sends its presses as far apart in its own ems as at its full size, keyed by draw and group', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const wide = grouped('wide', [[-40, 0], [40, 0]]);
    const { frame, surface } = mount({ author: true, acts: [wide] });
    const field = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!).groups[0]!;
    const scale = field().scale;
    expect(scale).toBeGreaterThan(0.4);
    expect(scale).toBeLessThan(0.5);
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5], [0.6, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS); });
    expect(surface.wash).toHaveBeenCalledTimes(1);
    const { cuts } = vi.mocked(surface.wash).mock.calls[0]![1] as { cuts: { draw: string; group: number; presses: [number, number][] }[] };
    expect(cuts).toHaveLength(1);
    expect([cuts[0]!.draw, cuts[0]!.group]).toEqual(['wide', 0]);
    const presses = cuts[0]!.presses;
    expect(presses.length).toBeGreaterThan(10);
    /* A press every third of the sponge's radius, which is 2 of the group's own ems at any scale (issue #2639). */
    const du = presses[1]![0] - presses[0]![0];
    expect(du).toBeCloseTo(2 / 3, 1);
    expect(presses[0]![0]).toBeCloseTo((0.3 * BOX.w - 0.5 * BOX.w) / (EM_PX * scale), 1);
    expect(presses[0]![1]).toBeCloseTo(0, 1);
  });

  test('a reader\'s scrub sends nothing, and still thins the group on their screen', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { frame, surface } = mount({ acts: [grouped('wide', [[-10, 0], [10, 0]])] });
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5], [0.6, 0.5]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(surface.wash).not.toHaveBeenCalled();
    expect(wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!).groups[0]!.coatsAt(0.5 * BOX.w, 0.5 * BOX.h)).toBeLessThan(COATS.line);
  });
});

describe('Hold to scrub', () => {
  test('goes round only the bands that still have paint and stops once the fields are clean', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const { shown, root } = mount({ acts: [grouped('wide', [[-10, 0], [10, 0]])] });
    const hold = shown.at(-1)!.controls.find((c) => c.label === 'Hold to scrub')!;
    expect(hold.kind).toBe('hold');
    const wall = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!);
    expect(wall().anyPaint()).toBe(true);
    act(() => { (hold as { start: () => void }).start(); });
    for (let i = 0; i < 60 * 40 && wall().anyPaint(); i++) act(() => { vi.advanceTimersByTime(16); });
    expect(wall().anyPaint()).toBe(false);
    /* It has gone idle by itself: nothing more is scrubbed, however long the button is held. */
    const strokes = scrubbed(root);
    for (let i = 0; i < 120; i++) act(() => { vi.advanceTimersByTime(16); });
    expect(scrubbed(root)).toBe(strokes);
    act(() => { (hold as { stop: () => void }).stop(); });
    /* A band with no paint was passed over: the stripe is one band's width, so a sweep of a 400 px box began and ended on it. */
    expect(strokes).toBeLessThanOrEqual(6);
  });
});

describe('Hold to scrub: its pace and its bands', () => {
  const fakeFrames = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });

  test('goes at Whoops!\'s pace, 400 px a second on any box, not a share of the wall\'s width', () => {
    fakeFrames();
    const { shown } = mount({ acts: [grouped('wide', [[-10, 0], [10, 0]])] });
    const hold = shown.at(-1)!.controls.find((c) => c.label === 'Hold to scrub')! as { start: () => void; stop: () => void };
    act(() => { hold.start(); });
    for (let i = 0; i < 30; i++) act(() => { vi.advanceTimersByTime(16); });
    act(() => { hold.stop(); });
    const steps = vi.mocked(suds.wash).mock.calls
      .map((c) => [c[1], c[2]] as unknown as [{ x: number; y: number }, { x: number; y: number }])
      .filter(([a, b]) => a.y === b.y && b.x > a.x)
      .map(([a, b]) => b.x - a.x);
    expect(steps.length).toBeGreaterThan(5);
    const sorted = [...steps].sort((x, y) => x - y);
    const middle = sorted[Math.floor(sorted.length / 2)]!;
    expect(middle / 0.016, 'px a second').toBeGreaterThan(380);
    expect(middle / 0.016).toBeLessThan(420);
  });

  /* A strip narrower than a frame's travel (issue #2649): the sweep turns round within it and stands at the same point every frame. A slow machine's frame travels 20 px, so it meets more of them. */
  test.each([
    ['one line across a phone, 60 frames a second', { w: 360, h: 220 }, 16, 60, 'fat'],
    ['one line across a phone, 20 frames a second', { w: 360, h: 220 }, 50, 60, 'fat'],
    ['one thin line across a wide post, 20 frames a second', { w: 960, h: 300 }, 50, 60, 'skinny'],
    ['one thin line across a wide post, 60 frames a second', { w: 960, h: 300 }, 16, 60, 'skinny'],
    ['a dot, 20 frames a second', { w: 960, h: 300 }, 50, 0.2, 'stock'],
  ] as const)('one hold washes the wall clean, down to its last strip: %s', (_name, box, frame, wide, cap) => {
    fakeFrames();
    const was = { ...BOX };
    Object.assign(BOX, box);
    try {
      const points = Array.from({ length: 25 }, (_, i): [number, number] => [(i / 24 - 0.5) * wide, wide < 1 ? 0 : -4 + 1.6 * Math.sin((i / 24) * Math.PI * 2)]);
      const { shown, root } = mount({ acts: [grouped('tag', points, { strokes: [{ can: 'red', cap, points }] })] });
      const hold = shown.at(-1)!.controls.find((c) => c.label === 'Hold to scrub')! as { start: () => void; stop: () => void };
      const wall = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!);
      expect(wall().anyPaint()).toBe(true);
      act(() => { hold.start(); });
      for (let t = 0; t < 30_000 && wall().anyPaint(); t += frame) act(() => { vi.advanceTimersByTime(frame); });
      expect(wall().anyPaint(), 'paint left after 30 seconds of holding').toBe(false);
      const n = scrubbed(root);
      for (let i = 0; i < 60; i++) act(() => { vi.advanceTimersByTime(16); });
      expect(scrubbed(root), 'and the hold has gone idle').toBe(n);
      act(() => { hold.stop(); });
    } finally {
      Object.assign(BOX, was);
    }
  });

  test('ends on a legacy draw in a 340 px box where a scrap lies 10.75 px from the row centers, past the old press radius', () => {
    fakeFrames();
    const was = BOX.w;
    BOX.w = 340;
    try {
      /* One skinny dot at a cell's center, between the first two bands (centers 11.25 and 33.75 px down): inside both bands, beyond 0.03 of the box's width from both. */
      const dot: SurfaceAct = { id: 'dot', kind: 'draw', character: 'd', createdAt: '2026-10-29T21:06:00.000Z', payload: { strokes: [{ can: 'red', cap: 'skinny', aspect: BOX.w / BOX.h, points: [[171 / 340, 23 / 400], [171 / 340, 23 / 400]] }] } } as unknown as SurfaceAct;
      const { shown, root } = mount({ acts: [dot] });
      const hold = shown.at(-1)!.controls.find((c) => c.label === 'Hold to scrub')! as { start: () => void; stop: () => void };
      const wall = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!);
      expect(wall().anyPaint()).toBe(true);
      expect(wall().spanOf(0, 22.5), 'the first band reports the scrap').not.toBeNull();
      act(() => { hold.start(); });
      for (let i = 0; i < 60 * 30 && wall().anyPaint(); i++) act(() => { vi.advanceTimersByTime(16); });
      expect(wall().anyPaint(), 'the scrap is washed').toBe(false);
      const n = scrubbed(root);
      for (let i = 0; i < 60; i++) act(() => { vi.advanceTimersByTime(16); });
      expect(scrubbed(root), 'and the hold has gone idle').toBe(n);
      act(() => { hold.stop(); });
    } finally {
      BOX.w = was;
    }
  });
});

describe('where a text group is after a resize', () => {
  test('is at its mark\'s new position, found again when the body resizes', async () => {
    const marks = { left: 100, top: 60 };
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.hasAttribute('data-kb-graffiti-mark')) return { left: marks.left, top: marks.top, right: marks.left, bottom: marks.top + 18, width: 0, height: 18, x: marks.left, y: marks.top, toJSON: () => ({}) } as DOMRect;
      return real.call(this);
    };
    const watchers: (() => void)[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { watchers.push(cb); } observe() {} unobserve() {} disconnect() {} });
    try {
      const anchor = { kind: 'text', version: 'v', at: 4, len: 4, dx: 2, dy: 1 };
      const act1 = grouped('t', [[0, 0], [4, 0]], { at: [0.9, 0.9], anchor });
      const { surface } = mount({ acts: [act1], children: <p><BbCode text="The post words go here." /></p> });
      void surface;
      const field = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!).groups[0]!;
      expect([field().ox, field().oy]).toEqual([100 + 2 * EM_PX, 60 + EM_PX]);
      marks.left = 30; marks.top = 140;
      act(() => { watchers.forEach((w) => w()); });
      await frame();
      expect([field().ox, field().oy]).toEqual([30 + 2 * EM_PX, 140 + EM_PX]);
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
  });

  /** A measuring that follows `marks` (by the mark's key), counting how often each is read. */
  function marked(marks: Record<string, { left: number; top: number }>) {
    const real = Element.prototype.getBoundingClientRect;
    const reads: Record<string, number> = {};
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const key = this.getAttribute('data-kb-graffiti-mark');
      if (key !== null) {
        reads[key] = (reads[key] ?? 0) + 1;
        const m = marks[key]!;
        return { left: m.left, top: m.top, right: m.left, bottom: m.top + 18, width: 0, height: 18, x: m.left, y: m.top, toJSON: () => ({}) } as DOMRect;
      }
      return real.call(this);
    };
    const watchers: (() => void)[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { watchers.push(cb); } observe() {} unobserve() {} disconnect() {} });
    return { reads, fire: () => act(() => { watchers.forEach((w) => w()); }), restore: () => { Element.prototype.getBoundingClientRect = real; } };
  }
  const text = (at: number) => ({ kind: 'text', version: 'v', at, len: 4, dx: 0, dy: 0 });
  const two = () => [grouped('t1', [[0, 0], [4, 0]], { at: [0.9, 0.9], anchor: text(4) }), grouped('t2', [[0, 0], [4, 0]], { at: [0.9, 0.9], anchor: text(14) })];
  const words = <p><BbCode text="The post words go here and then some more words follow." /></p>;

  test('a layout change that moves one group rebuilds only that group', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const marks = { '0.0': { left: 100, top: 60 }, '1.0': { left: 300, top: 200 } };
    const m = marked(marks);
    try {
      mount({ acts: two(), children: words });
      const fields = () => wallOf(vi.mocked(spray.paintWall).mock.calls.at(-1)!).groups;
      const before = [...fields()];
      expect(before).toHaveLength(2);
      const moved = (f: spray.Field) => [f.ox, f.oy];
      expect(moved(before[1]!)).toEqual([300, 200]);
      marks['1.0'] = { left: 330, top: 260 };
      m.fire();
      await frame();
      const after = fields();
      expect(after[0], 'the group that did not move is the same field').toBe(before[0]);
      expect(after[1], 'the group that moved is built again').not.toBe(before[1]);
      expect(moved(after[1]!)).toEqual([330, 260]);
    } finally {
      m.restore();
    }
  });

  test('the observers ask for a measure at most once a frame', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const m = marked({ '0.0': { left: 100, top: 60 }, '1.0': { left: 300, top: 200 } });
    try {
      mount({ acts: two(), children: words });
      const before = m.reads['0.0']!;
      for (let i = 0; i < 5; i++) m.fire();
      expect(m.reads['0.0'], 'nothing is measured inside the frame the observers fired in').toBe(before);
      await frame();
      expect(m.reads['0.0'], 'five calls, one measure').toBe(before + 1);
    } finally {
      m.restore();
    }
  });
});

/** One animation frame, with the fake timers of the test or the real ones. */
const frame = async () => { await act(async () => { if (vi.isFakeTimers()) vi.advanceTimersByTime(20); else await new Promise((done) => requestAnimationFrame(() => done(null))); }); };

describe('followed', () => {
  test('a scrub follows the cue once, and mounting, or a press where there is no ink, follows nothing', () => {
    const followed = vi.fn();
    const { frame } = mount({ followed });
    expect(followed).not.toHaveBeenCalled();
    drag(frame, [[0.3, 0.1], [0.4, 0.1]]);
    expect(followed).not.toHaveBeenCalled();
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]]);
    expect(followed).toHaveBeenCalledTimes(1);
    drag(frame, [[0.3, 0.5], [0.5, 0.5]]);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a tag that lands follows the cue once; opening draw mode, drawing and a refusal do not', async () => {
    const followed = vi.fn();
    const refusing = surfaceOf(MIDDLE, { draw: vi.fn(async () => ({ ok: false as const, error: 'No room.' })) });
    const first = mount({ surface: refusing, followed });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
    drag(first.root.querySelector('[data-kb-draw-surface]') as HTMLElement, [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tag it' })); });
    expect(followed).not.toHaveBeenCalled();
    first.unmount();
    const { root } = mount({ followed });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
    drag(root.querySelector('[data-kb-draw-surface]') as HTMLElement, [[0.3, 0.2], [0.5, 0.2], [0.7, 0.2]]);
    expect(followed).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tag it' })); });
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('the held sweep follows the cue', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const followed = vi.fn();
    const { shown } = mount({ acts: [grouped('wide', [[-10, 0], [10, 0]])], followed });
    const hold = shown.at(-1)!.controls.find((c) => c.label === 'Hold to scrub')!;
    expect(followed).not.toHaveBeenCalled();
    act(() => { (hold as { start: () => void }).start(); });
    for (let i = 0; i < 10; i++) act(() => { vi.advanceTimersByTime(16); });
    expect(followed).toHaveBeenCalledTimes(1);
    act(() => { (hold as { stop: () => void }).stop(); });
  });

  test('a moment follows nothing', () => {
    const followed = vi.fn();
    const { frame } = mount({ followed, moment: { at: 1 } });
    drag(frame, [[0.3, 0.5], [0.4, 0.5], [0.5, 0.5]]);
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('under a rewind\'s picture or in a moment', () => {
  test('the author has no Draw tile and no Wash, and a scrub changes their own screen and is never sent, after every timer has passed', () => {
    vi.useFakeTimers();
    const { surface, shown, frame, root, unmount } = mount({ author: true, moment: { at: 1 } });
    expect(screen.queryByRole('button', { name: 'Draw' })).toBeNull();
    expect(shown.at(-1)).toMatchObject({ yours: false });
    expect(shown.at(-1)!.controls.map((c) => ('label' in c ? c.label : ''))).toEqual(['Hold to scrub']);
    const painted = vi.mocked(spray.paintWall).mock.calls.length;
    drag(frame, [[0.1, 0.5], [0.9, 0.5]]);
    act(() => { vi.advanceTimersByTime(20); });
    expect(scrubbed(root)).toBe(1);
    expect(vi.mocked(spray.paintWall).mock.calls.length).toBeGreaterThan(painted);
    act(() => { vi.advanceTimersByTime(WASH_AFTER_MS * 100); });
    unmount();
    act(() => { vi.advanceTimersByTime(WASH_AFTER_MS * 100); });
    expect(surface.wash).not.toHaveBeenCalled();
  });
});

/*
 * A drawing that arrives is sprayed on (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1): what the plan's tests (Effect.arrival.acceptance.test.tsx) do not say of a page that
 * remounts, reads slowly or is scrubbed while it goes on. Frames and the clock are run by hand.
 */
describe('a drawing that arrives', () => {
  const FRAME = 16;
  const ONE = Math.ceil(SPRAY_MS / FRAME) + 4;
  let clock = 1000;
  let next = 1;
  let queued = new Map<number, FrameRequestCallback>();
  let reduced = false;

  beforeEach(() => {
    clock = 1000; next = 1; queued = new Map(); reduced = false;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = next++; queued.set(id, cb); return id; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { queued.delete(id); });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  });
  afterEach(() => { vi.mocked(performance.now).mockRestore(); });

  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      act(() => {
        clock += FRAME;
        vi.advanceTimersByTime(FRAME);
        const run = [...queued.values()];
        queued.clear();
        for (const cb of run) cb(clock);
      });
    }
  };

  const other = (id: string, y: number) => draw(id, y);
  const BASE = [other('a1', 0.2)];
  const SLOTS = [{ key: 'graffiti.spray', src: 'spray.mp3', bus: 'game' as const, caption: 'A can sprays', captionKind: 'incidental' as const, ink: '', gain: 1 }];

  interface Given { acts: readonly SurfaceAct[] | null; covered: boolean; landing: 'covered' | 'opened' | null; moment: boolean; key: number }
  function stage(o: Partial<Given> & { readonly author?: boolean } = {}) {
    const holdLandings = vi.fn();
    const surface = surfaceOf(null);
    let give: (change: Partial<Given>) => void = () => {};
    function Page() {
      const [g, set] = useState<Given>({ acts: o.acts === undefined ? BASE : o.acts, covered: o.covered ?? false, landing: o.landing ?? null, moment: o.moment ?? false, key: 0 });
      give = (change) => set((was) => ({ ...was, ...change }));
      const landing = useMemo(() => (g.landing ? { play: PLAY.id, phase: g.landing } : undefined), [g.landing]);
      const face = useMemo(() => ({ ...surface, acts: g.acts }), [g.acts]);
      const moment = useMemo(() => (g.moment ? { at: 1 } : null), [g.moment]);
      return (
        <div className="kb-act-main" data-kb-content-area>
          <Effect key={g.key} {...propsOf({ surface: face, author: o.author ?? false })} moment={moment} covered={g.covered} holdLandings={holdLandings} {...(landing ? { landing } : {})} />
        </div>
      );
    }
    const world = renderInWorld(<Page />, { sounds: { slots: SLOTS } });
    const root = () => world.container.querySelector('[data-kb-graffiti]') as HTMLElement;
    const change = (c: Partial<Given>) => { act(() => { give(c); }); };
    frames(3);
    /** Every id the root names, in order, over `n` frames. */
    const seen = (n = 2 * ONE) => {
      const ids: string[] = [];
      for (let i = 0; i <= n; i++) {
        const id = root().getAttribute('data-kb-spraying');
        if (id !== null && ids.at(-1) !== id) ids.push(id);
        frames(1);
      }
      return ids;
    };
    return { ...world, root, change, seen, holdLandings, surface, cell: world.container.querySelector('.kb-act-main') as HTMLElement, spraying: () => root().getAttribute('data-kb-spraying') };
  }

  const sprays = () => sounds.now.play.mock.calls.filter(([key]) => key === 'graffiti.spray').length;
  const lastWall = () => wallOf(vi.mocked(spray.paintWall).mock.lastCall!);
  const inkAt = (wall: spray.Wall, x: number, y: number) => wall.hitAt(...px(x, y));

  test('is never painted whole before it starts: the first paint that holds its Act has none of its ink', () => {
    const w = stage();
    vi.mocked(spray.paintWall).mockClear();
    w.change({ acts: [...BASE, other('b', 0.6)] });
    const painted = vi.mocked(spray.paintWall).mock.calls;
    expect(painted.length).toBeGreaterThan(0);
    for (const call of painted) expect(inkAt(wallOf(call), 0.5, 0.6)).toBe(false);
    frames(ONE);
    expect(inkAt(lastWall(), 0.5, 0.6)).toBe(true);
  });

  /* "What it costs": a group that takes more than 6 ms to lay is laid every other frame. */
  test.each([['every frame where it is quick to lay', 0, 10], ['every other frame where it is slow to lay', 7, 5]])('is laid %s', (_name, takes, paints) => {
    const w = stage();
    const of = spray.Wall.of.bind(spray.Wall);
    const lay = vi.spyOn(spray.Wall, 'of').mockImplementation((...args) => { clock += takes; return of(...args); });
    w.change({ acts: [...BASE, other('b', 0.6)] });
    frames(1);
    vi.mocked(spray.paintWall).mockClear();
    frames(10);
    expect(vi.mocked(spray.paintWall).mock.calls.length).toBe(paints);
    lay.mockRestore();
  });

  test('builds each frame on the same layout, so the wall is not read and placed again for a frame', () => {
    const w = stage();
    const of = vi.spyOn(spray.Wall, 'of');
    w.change({ acts: [...BASE, other('b', 0.6)] });
    frames(6);
    expect(of.mock.calls.length).toBeGreaterThan(3);
    expect(new Set(of.mock.calls.map((c) => c[1])).size).toBe(1);
    of.mockRestore();
  });

  test('sounds once as each starts, and three in a row are all heard', () => {
    const w = stage();
    w.change({ acts: [...BASE, other('b', 0.4), other('c', 0.6), other('d', 0.8)] });
    expect(w.seen(4 * ONE)).toEqual(['b', 'c', 'd']);
    expect(sprays()).toBe(3);
    expect(sounds.now.play).toHaveBeenCalledWith('graffiti.spray', expect.objectContaining({ group: 'graffiti.spray', voices: 3 }));
  });

  test('a wall not yet read, or read as null again, is no empty wall: what is going on goes on', () => {
    const w = stage();
    const acts = [...BASE, other('b', 0.6)];
    w.change({ acts });
    frames(5);
    w.change({ acts: null });
    frames(2);
    expect(w.spraying()).toBe('b');
    w.change({ acts: [...acts] });
    frames(2);
    expect(w.spraying()).toBe('b');
    expect(sprays()).toBe(1);
  });

  test('in a moment, its wall read first as null and then whole, nothing is sprayed, and a later read queues nothing', () => {
    const w = stage({ acts: null, moment: true });
    w.change({ acts: BASE });
    expect(w.seen(ONE)).toEqual([]);
    w.change({ acts: [...BASE, other('b', 0.6)] });
    expect(w.seen(ONE)).toEqual([]);
    expect(sprays()).toBe(0);
    expect(inkAt(lastWall(), 0.5, 0.6)).toBe(true);
  });

  test('a wall put back and given back (a rewind, then the live wall) sprays nothing, the draws this screen never saw among them', () => {
    const w = stage();
    w.change({ acts: null, moment: true, key: 1 });
    w.change({ acts: [...BASE, other('pruned', 0.4)] });
    w.change({ acts: null, moment: false, key: 2 });
    w.change({ acts: [...BASE, other('meanwhile', 0.7)] });
    expect(w.seen(ONE)).toEqual([]);
    expect(sprays()).toBe(0);
  });

  test('a remount while the landing still says opened does not spray again what had begun, and does what had not', () => {
    const acts = [other('b', 0.4), other('c', 0.6)];
    const w = stage({ acts, landing: 'opened' });
    frames(5);
    expect(w.spraying()).toBe('b');
    w.change({ key: 1 });
    expect(w.seen()).toEqual(['c']);
    /* A beat owed, or given again after it all went on: nothing. */
    w.change({ key: 2 });
    expect(w.seen(ONE)).toEqual([]);
  });

  test('the landing is held from the commit that says opened, and an empty wall lets it go', () => {
    const w = stage({ acts: null, landing: 'covered' });
    w.holdLandings.mockClear();
    w.change({ landing: 'opened' });
    expect(w.holdLandings.mock.calls).toEqual([[true]]);
    w.change({ acts: [] });
    expect(w.holdLandings.mock.lastCall).toEqual([false]);
  });

  test('a wall that is not read by FRESH_MS lets the landings go, with nothing else happening', () => {
    const w = stage({ acts: null, landing: 'opened' });
    expect(w.holdLandings.mock.lastCall).toEqual([true]);
    act(() => { vi.advanceTimersByTime(FRESH_MS); });
    expect(w.holdLandings.mock.lastCall).toEqual([false]);
  });

  test('an owed landing under a shut cover: the drawing is up, and the beat given once it is open holds nothing', () => {
    const w = stage({ acts: null, landing: 'covered', covered: true });
    w.change({ acts: BASE });
    w.change({ landing: null });
    w.change({ covered: false });
    w.change({ landing: 'opened' });
    expect(w.seen(ONE)).toEqual([]);
    expect(w.holdLandings.mock.lastCall).toEqual([false]);
    expect(inkAt(lastWall(), 0.5, 0.2)).toBe(true);
  });

  test('a landing that ends with no opened puts up what it held off the wall, and sprays none of it', () => {
    const w = stage();
    w.change({ landing: 'covered', acts: [...BASE, other('b', 0.6)] });
    expect(inkAt(lastWall(), 0.5, 0.6)).toBe(false);
    w.change({ landing: null });
    expect(inkAt(lastWall(), 0.5, 0.6)).toBe(true);
    expect(w.seen(ONE)).toEqual([]);
  });

  test('under reduced motion a drawing held off the wall by its landing is painted when that opens, with no change of the Acts', () => {
    reduced = true;
    const w = stage({ landing: 'covered' });
    expect(inkAt(lastWall(), 0.5, 0.2)).toBe(false);
    w.change({ landing: 'opened' });
    expect(inkAt(lastWall(), 0.5, 0.2)).toBe(true);
  });

  test('whose drawing is the reader\'s own follows the characters they act as now', () => {
    const w = stage();
    player.value = { session: { signedIn: true, account: 'acct-1' }, hudCharacter: { id: 'c9' }, actingCharacters: [{ id: 'c9' }] };
    w.change({ acts: [...BASE, { ...other('b', 0.4), character: 'c9' }] });
    expect(w.seen(ONE)).toEqual([]);
    w.change({ acts: [...BASE, { ...other('b', 0.4), character: 'c9' }, { ...other('d', 0.6), character: 'c1' }] });
    expect(w.seen(ONE)).toEqual(['d']);
  });

  test('the can is in the band in front of the wall', () => {
    const w = stage();
    w.change({ acts: [...BASE, other('b', 0.4)] });
    frames(3);
    expect(document.querySelector('[data-kb-spray-can]')?.closest('[data-kb-band]')?.getAttribute('data-kb-band')).toBe('air');
  });

  test('a press on the wall while a drawing goes on over it is kept to the end, and the paint that comes after is on top', () => {
    const w = stage();
    /* The arriving drawing crosses the middle of the body where the press is not: the press takes from the older stripe alone. */
    w.change({ acts: [...BASE, other('b', 0.6)] });
    frames(5);
    drag(w.cell, [[0.3, 0.2], [0.4, 0.2], [0.5, 0.2], [0.6, 0.2], [0.3, 0.2], [0.6, 0.2], [0.3, 0.2], [0.6, 0.2]]);
    expect(scrubbed(w.root())).toBe(1);
    frames(ONE);
    expect(inkAt(lastWall(), 0.45, 0.2)).toBe(false);
    expect(inkAt(lastWall(), 0.45, 0.6)).toBe(true);
    /* A later drawing over the scrubbed patch is on top of it. */
    w.change({ acts: [...BASE, other('b', 0.6), other('c', 0.2)] });
    frames(ONE);
    expect(inkAt(lastWall(), 0.45, 0.2)).toBe(true);
  });

  test('the author\'s press on a drawing part way on is saved once', async () => {
    const w = stage({ author: true });
    w.change({ acts: [...BASE, other('b', 0.6)] });
    frames(Math.floor(SPRAY_MS / 2 / FRAME));
    drag(w.cell, [[0.05, 0.6], [0.1, 0.6]]);
    frames(ONE);
    await act(async () => { await vi.advanceTimersByTimeAsync(WASH_AFTER_MS * 2); });
    expect(w.surface.wash).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['taken off the wall', [] as SurfaceAct[]],
    ['washed off', [{ ...draw('b', 0.4), share: 0 } as SurfaceAct]],
  ])('a drawing %s while it goes on takes its can, and the next starts', (_how, left) => {
    const w = stage();
    const c = other('c', 0.6);
    w.change({ acts: [...BASE, other('b', 0.4), c] });
    frames(5);
    expect(w.spraying()).toBe('b');
    w.change({ acts: [...BASE, ...left, c] });
    frames(2);
    expect(w.spraying()).toBe('c');
    frames(ONE);
    expect(w.spraying()).toBeNull();
    expect(document.querySelector('[data-kb-spray-can]')).toBeNull();
  });

  test('reduced motion turned on while a drawing goes on puts it up', () => {
    const w = stage();
    w.change({ acts: [...BASE, other('b', 0.6)] });
    frames(5);
    reduced = true;
    frames(2);
    expect(w.spraying()).toBeNull();
    expect(inkAt(lastWall(), 0.5, 0.6)).toBe(true);
  });

  test('under reduced motion a read that brings others\' drawings sounds once, and the reader\'s own and a first read not at all', () => {
    reduced = true;
    const w = stage();
    expect(sprays()).toBe(0);
    const acts = [...BASE, other('b', 0.4), other('c', 0.6)];
    w.change({ acts });
    expect(sprays()).toBe(1);
    w.change({ acts: [...acts, { ...draw('mine', 0.8), character: 'c1' } as SurfaceAct] });
    expect(sprays()).toBe(1);
    w.change({ covered: true });
    w.change({ acts: [...acts, other('d', 0.9)] });
    expect(sprays()).toBe(1);
  });

  test('under reduced motion a card\'s first drawing sounds as its landing ends, and a moment\'s later read does not', () => {
    reduced = true;
    stage({ landing: 'opened' });
    expect(sprays()).toBe(1);
    const w = stage({ moment: true });
    w.change({ acts: [...BASE, other('b', 0.4)] });
    expect(sprays()).toBe(1);
  });

  const can = () => document.querySelector<HTMLElement>('[data-kb-spray-can]');
  /** What the can's element says when `run` returns, before React renders anything it asked for: what is on the screen with that frame's paint. */
  const canAfter = (run: () => void) => {
    let at = { there: false, visible: false, transform: '' };
    act(() => {
      run();
      const el = can();
      if (el) at = { there: true, visible: el.style.visibility === 'visible', transform: el.style.transform };
    });
    return at;
  };
  const oneFrame = () => {
    clock += FRAME;
    vi.advanceTimersByTime(FRAME);
    const run = [...queued.values()];
    queued.clear();
    for (const cb of run) cb(clock);
  };

  test('the can goes out of sight with the paint of the frame that makes a drawing whole, and is not left at it for the next one', () => {
    const w = stage();
    w.change({ acts: [...BASE, other('b', 0.4), other('c', 0.6)] });
    frames(5);
    expect(can()?.style.visibility).toBe('visible');
    let handoff: ReturnType<typeof canAfter> | null = null;
    let before = '';
    for (let i = 0; i < 2 * ONE && !handoff; i++) {
      before = can()!.style.transform;
      const at = canAfter(oneFrame);
      if (w.spraying() === 'c') handoff = at;
    }
    frames(5);
    let last: ReturnType<typeof canAfter> | null = null;
    for (let i = 0; i < 2 * ONE && !last; i++) {
      const at = canAfter(oneFrame);
      if (w.spraying() === null) last = at;
    }
    expect({ 'at the old nib on the handoff': handoff!.visible && handoff!.transform === before, 'seen on the whole wall': last!.visible })
      .toEqual({ 'at the old nib on the handoff': false, 'seen on the whole wall': false });
  });

  test('a tab hidden while a drawing goes on takes the can with the same paint', () => {
    const w = stage();
    w.change({ acts: [...BASE, other('b', 0.6)] });
    frames(5);
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const at = canAfter(() => { document.dispatchEvent(new Event('visibilitychange')); });
    hidden.mockRestore();
    expect(at.visible).toBe(false);
    expect(inkAt(lastWall(), 0.5, 0.6)).toBe(true);
  });

  /* A wash names a group and its presses and nothing of when (spray.ts), so the press takes from all of the group, the paint that comes after it too. */
  test('a press on the arriving drawing\'s own paint keeps that patch clear when it is whole, and after the wall is built again', () => {
    const w = stage();
    w.change({ acts: [...BASE, other('b', 0.6)] });
    for (let i = 0; i < ONE && !inkAt(lastWall(), 0.2, 0.6); i++) frames(1);
    expect(w.spraying()).toBe('b');
    drag(w.cell, [[0.1, 0.6], [0.2, 0.6], [0.1, 0.6], [0.2, 0.6], [0.1, 0.6], [0.2, 0.6], [0.1, 0.6], [0.2, 0.6]]);
    expect(scrubbed(w.root())).toBe(1);
    frames(ONE);
    expect(w.spraying()).toBeNull();
    expect(inkAt(lastWall(), 0.15, 0.6)).toBe(false);
    expect(inkAt(lastWall(), 0.8, 0.6)).toBe(true);
    w.change({ acts: [...BASE, other('b', 0.6), other('c', 0.9)] });
    frames(ONE);
    expect(inkAt(lastWall(), 0.15, 0.6)).toBe(false);
  });

  test('mounted twice by StrictMode, a drawing still goes on once, and a landing is held for it and then let go', () => {
    /* At the root, where React mounts, unmounts and mounts again. */
    configure({ reactStrictMode: true });
    const w = stage({ acts: [other('b', 0.6)], landing: 'opened' });
    configure({ reactStrictMode: false });
    frames(5);
    expect(w.spraying()).toBe('b');
    expect(w.holdLandings.mock.lastCall).toEqual([true]);
    expect(inkAt(lastWall(), 0.8, 0.6)).toBe(false);
    frames(ONE);
    expect(w.spraying()).toBeNull();
    expect(inkAt(lastWall(), 0.8, 0.6)).toBe(true);
    expect(w.holdLandings.mock.lastCall).toEqual([false]);
    expect(sprays()).toBe(1);
  });
});

test('the Draw tile\'s draw mode shows what the engine says of a drawing with no answer on this wall', () => {
  stubViewport();
  mount({ surface: surfaceOf(MIDDLE, { line: 'No answer came back. Trying again is safe: it won\'t go through twice.' }) });
  act(() => { fireEvent.click(screen.getByRole('button', { name: 'Draw' })); });
  expect(screen.getByText(/Trying again is safe/)).toBeInTheDocument();
});
