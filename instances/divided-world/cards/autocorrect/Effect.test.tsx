/**
 * Autocorrect's effect (docs/plans/2026-11-11-autocorrect-tape-plan.md, Task 6): the tape laid over every occurrence of each play's
 * phrase. The words stay in the line under it, with an anchor at each taped strip's start and the room after it; a layer over the
 * post draws the pieces. jsdom has no layout, so a stand-in lays every segment, room and Range out on one line at ten pixels a
 * letter and eight a break-space, a canvas ruler reads half an em a letter, and a size tag's class doubles the size it reads.
 * The hands (Task 7) are driven here by a held key on the anchor and by pointer events on a piece, with fake timers: the animation
 * frame loop ticks the state machine with the frame's time, so a hold is as long as the time that passes.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { autocorrect } from '../autocorrect.ts';
import type { Act, EffectState } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { BbCode } from '../../../../engine/ui/bbcode/render.tsx';
import { TextLayer, useTextLayers, type TextRun } from '../../../../engine/ui/bbcode/layers.tsx';
import * as loop from '../../../../engine/ui/shine/loop.ts';
import { probe } from '../../../../engine/ui/shine/loop.ts';
import css from './autocorrect.css?raw';
import { piecesOf } from './tape.ts';
import { FOLD_PAD, makeFaces, paintFlap, paintFold, paintTail, releaseFaces } from './foldpaint.ts';
import { CURL, curlAt, foldEnd, KEEP, pickTake } from './fold.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { AutocorrectEffect, LENS } from './Effect.tsx';
import { GLOSS_ALPHA, GLOSS_RADIUS, glossAt, RESIDUE_TINT, residueInk } from './residue.ts';
import { readRange } from '../../../../engine/ui/thread/SelectionQuote.tsx';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';

/* The sound stack: one-shots and loops are spies, every loop's handle kept by its key and id. */
const sounds = vi.hoisted(() => {
  const handles: { key: string; id: string; group: string | undefined; setGain: ReturnType<typeof import('vitest').vi.fn>; stop: ReturnType<typeof import('vitest').vi.fn> }[] = [];
  const fresh = () => ({
    play: vi.fn(async (_key: string, _opts?: unknown) => null),
    loop: vi.fn((key: string, o: { id: string; group?: string }) => {
      const h = { key, id: o.id, group: o.group, setGain: vi.fn(), stop: vi.fn() };
      handles.push(h);
      return h;
    }),
    caption: vi.fn(),
  });
  return { handles, fresh, now: fresh() };
});
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => ({ ...(await original<typeof import('../../../../engine/ui/audio/sound.ts')>()), useSound: () => sounds.now }));

/* The board's tokens are not in jsdom: the residue's band is a light board's. */
const boardOf = vi.hoisted(() => ({ now: 'light' as 'light' | 'dark' }));
vi.mock('../../../../engine/ui/shine/band.ts', async (original) => ({
  ...(await original<typeof import('../../../../engine/ui/shine/band.ts')>()),
  bandFor: () => ({ lo: 0.55, hi: 1, board: boardOf.now, bright: false }),
}));

/* The shine loop as it is, with its registrations counted: a peel in hand must not register the residue host again. */
vi.mock('../../../../engine/ui/shine/loop.ts', async (original) => {
  const real = await original<typeof import('../../../../engine/ui/shine/loop.ts')>();
  return { ...real, register: vi.fn(real.register), unregister: vi.fn(real.unregister) };
});
const registrations = { register: vi.mocked(loop.register), unregister: vi.mocked(loop.unregister) };

/* The tape's model as it is, with the strip-wide work counted: a peel in hand must not redo it for every strip on the post. */
vi.mock('./tape.ts', async (original) => {
  const real = await original<typeof import('./tape.ts')>();
  return { ...real, piecesOf: vi.fn(real.piecesOf) };
});
const pieceWork = vi.mocked(piecesOf);
/* The fold's painters, run as they are and watched: what a tail is painted with is the fold's own curl. */
vi.mock('./foldpaint.ts', async (original) => {
  const real = await original<typeof import('./foldpaint.ts')>();
  return { ...real, paintTail: vi.fn(real.paintTail), paintFold: vi.fn(real.paintFold), paintFlap: vi.fn(real.paintFlap), makeFaces: vi.fn(real.makeFaces), releaseFaces: vi.fn(real.releaseFaces) };
});
const tails = vi.mocked(paintTail);
const folds = vi.mocked(paintFold);
const flaps = vi.mocked(paintFlap);
const made = vi.mocked(makeFaces);
const released = vi.mocked(releaseFaces);

const QUOTE_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const QUOTE = `[quote=${QUOTE_ID}]Mario in a quote[/quote]`;
const postOf = (body: string, forged?: readonly string[]) => ({ id: 'post-1', character: 'author', kind: 'post', thread: 't', payload: { body, ...(forged ? { forged } : {}) }, currentPayload: { body, ...(forged ? { forged } : {}) }, targetActId: null, seq: 3, createdAt: '2026-11-03T10:00:00.000Z', editedAt: null, shownEditedAt: null }) as unknown as Act;
const playOf = (n: number, phrase: string, replacement: string): CardPlay => ({ id: `k${n}`, card: 'autocorrect', layer: n, caster: `c${n}`, message: '', config: { phrase, replacement }, playedAt: `2026-11-03T10:0${n}:00.000Z`, post: 'post-1' });
const ok = async (play: string) => ({ ok: true as const, value: { play, savedAt: '2026-11-03T11:00:00.000Z' } });
const savedOf = (state: unknown): EffectState => ({ state, savedAt: '2026-11-03T10:30:00.000Z', savedBy: 'author' }) as unknown as EffectState;

interface Options { readonly body?: string; readonly plays?: CardPlay[]; readonly states?: Record<string, EffectState>; readonly author?: boolean; readonly save?: EffectProps['save']; readonly moment?: { readonly at: number }; readonly around?: readonly TextRun[]; readonly forged?: readonly string[]; readonly redrawn?: true; readonly runs?: { now: readonly TextRun[] }; readonly settling?: EffectProps['settling']; readonly followed?: EffectProps['followed'] }

/** Records the runs laid over the words at this point, for a test that reads what a redrawing card would be given. */
function Spy({ into }: { readonly into: { now: readonly TextRun[] } }) {
  into.now = useTextLayers();
  return null;
}

function mount(o: Options = {}) {
  const save = vi.fn(o.save ?? (ok as unknown as EffectProps['save']));
  const views: (CardView | null)[] = [];
  let setBody: (b: string) => void = () => {};
  let setStates: (s: Record<string, EffectState>) => void = () => {};
  let bump: () => void = () => {};
  let setRedrawn: (b: boolean) => void = () => {};
  function Host() {
    const [body, set] = useState(o.body ?? 'Mario and mario, MARIO! ' + QUOTE);
    const [redrawn, setR] = useState(o.redrawn === true);
    setRedrawn = setR;
    const [held, setHeld] = useState(o.states ?? {});
    const [, setN] = useState(0);
    setBody = set;
    setStates = setHeld;
    bump = () => setN((n) => n + 1);
    const effect = (
      <AutocorrectEffect
        covered={false} obscure={() => {}} settling={o.settling ?? (() => {})}
        post={postOf(body, o.forged)} plays={o.plays ?? [playOf(1, 'mario', 'Luigi')]} states={held} released={new Set()} written={new Map()} tally={null} reader={{ author: o.author ?? false, caster: false }}
        place="thread" reach="post" still={false} moment={o.moment ?? null} {...(redrawn ? { redrawn: true as const } : null)} save={save} release={async (play) => ({ ok: true, value: { play, releasedAt: '' } })} show={(v) => { views.push(v); }} followed={o.followed ?? (() => {})}
        ink={NO_INK} holdScreen={() => {}} holdLandings={() => {}} marks={null} nameOf={() => 'Spritey'} give={async () => ({ ok: false, error: 'no' })} moreGifts={async () => {}} wallet={null}
      >
        {o.runs ? <Spy into={o.runs} /> : null}
        <BbCode text={body} forged={o.forged} />
      </AutocorrectEffect>
    );
    return o.around ? <TextLayer runs={o.around}>{effect}</TextLayer> : effect;
  }
  const world = renderInWorld(<Host />, { settings: { economy: { 'whoops.price': 100, 'autocorrect.holdHours': 24 } } as never });
  return { ...world, save, views, edit: (b: string) => act(() => setBody(b)), setStates: (st: Record<string, EffectState>) => act(() => setStates(st)), rerender: () => act(() => bump()), redraw: (on: boolean) => act(() => setRedrawn(on)) };
}
const anchors = () => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-anchor]')];
const buttons = () => anchors().filter((a) => a.tagName === 'BUTTON');
const rooms = () => [...document.querySelectorAll<HTMLElement>('.dw-ac-room')];
const pieces = () => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')];
/* The card's defaults (the test world sets none): the pick, then the pace. */
const PICK = 1000;
const PACE = 90;
const wide = (el: HTMLElement) => Number.parseFloat(el.style.width);
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
/** A key goes down on an anchor and is held for `ms`; it stays down until `letGo`. */
/* Shift with Enter is the author's peel; for a reader, or an author in the hold, it peeks as Enter does. `lift` is Enter alone. */
const hold = async (el: HTMLElement, ms: number, shiftKey = true) => { fireEvent.keyDown(el, { key: 'Enter', shiftKey }); await pass(ms); };
const lift = (el: HTMLElement, ms: number) => hold(el, ms, false);
const letGo = (el: HTMLElement | undefined) => { if (el) fireEvent.keyUp(el, { key: 'Enter' }); };
/** How long it takes the key to peel a piece `w` pixels wide: the pick, then the pace, and a few frames' grace. */
const through = (w: number) => PICK + (w / PACE) * 1000 + 80;
const stuckOnPage = () => pieces().map((p) => p.getAttribute('data-kb-ac-stuck'));
const MOMENT = { at: Date.parse('2026-11-03T10:30:00.000Z') };
const last = (m: ReturnType<typeof mount>) => m.views.filter(Boolean).at(-1)!;

/* The stand-in layout: every segment, room and Range on one line. */
const rectOf = (el: Element) => {
  const host = el.closest('.dw-ac')!;
  let left = 0;
  for (const e of host.querySelectorAll('[data-kb-ac-seg], .dw-ac-room')) {
    const width = (e.textContent ?? '').length * (e.classList.contains('dw-ac-room') ? 8 : 10) * grow;
    if (e === el) return { left, right: left + width, top: 0, bottom: 20, width, height: 20, x: left, y: 0, toJSON: () => ({}) };
    left += width;
  }
  return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
};
const sizeOf = (el: Element) => { for (let e: Element | null = el; e; e = e.parentElement) { const n = /kb-bb-size-(\d)/u.exec(e.className)?.[1]; if (n) return 16 * 2; } return 16; };
/* A phone's narrow column: when set, every room breaks onto a second line. */
let phone: number | null = null;
/* How much wider every segment is than its text says: a resize that changes a piece's width without changing the line. */
let grow = 1;
/* How much narrower a segment's rects read while it wraps (a wrapped run loses the collapsed space at its break) than laid unbroken. */
let wrapLoss = 0;
let measures: ReturnType<typeof vi.spyOn>;
let laid: number[] = [];
let resizes: { cb: () => void; watching: Set<Element> }[] = [];
class FakeResize {
  readonly entry = { cb: undefined as unknown as () => void, watching: new Set<Element>() };
  constructor(cb: () => void) { this.entry.cb = cb; resizes.push(this.entry); }
  observe(el: Element) { this.entry.watching.add(el); }
  unobserve(el: Element) { this.entry.watching.delete(el); }
  disconnect() { this.entry.watching.clear(); }
}
/* A fold's paint that fails after it has cleared its canvas, and every clear and failure in order. */
let paintFails = false;
const clears: string[] = [];
/* Every call a canvas context is given, and the points its paths are laid through. */
const drawn = { calls: 0, points: [] as [number, number][], by: new Map<HTMLCanvasElement, [number, number][]>() };
const radials: { args: number[]; stops: [number, string][] }[] = [];
const resize = () => act(() => { for (const r of resizes) r.cb(); });

beforeEach(() => {
  sounds.handles.length = 0;
  sounds.now = sounds.fresh();
  pieceWork.mockClear();
  registrations.register.mockClear();
  registrations.unregister.mockClear();
  phone = null;
  grow = 1;
  wrapLoss = 0;
  laid = [];
  radials.length = 0;
  paintFails = false;
  boardOf.now = 'light';
  clears.length = 0;
  drawn.calls = 0;
  drawn.points.length = 0;
  drawn.by.clear();
  document.documentElement.removeAttribute('data-kb-motion');
  resizes = [];
  vi.stubGlobal('ResizeObserver', FakeResize);
  const ctx: Record<string | symbol, unknown> = {
    font: '',
    measureText(text: string) { return { width: text.length * 0.5 * Number(/(\d+(?:\.\d+)?)px/u.exec(String(ctx.font))?.[1] ?? 16) }; },
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: (...a: number[]) => { const g = { args: a, stops: [] as [number, string][], addColorStop(o: number, c: string) { g.stops.push([o, c]); } }; radials.push(g); return g; },
    /* A piece laid on the residue's canvas (five arguments) is told with the alpha it was drawn at; a film copied to the scratch is not. */
    drawImage: (...a: unknown[]) => { if (a.length === 5) laid.push(Number(ctx.globalAlpha)); if (a.length === 3 && paintFails) { clears.push('threw'); throw new Error('no canvas'); } },
    clearRect: () => { clears.push('clear'); },
    moveTo: (x: number, y: number) => { drawn.points.push([x, y]); },
    lineTo: (x: number, y: number) => { drawn.points.push([x, y]); },
  };
  const canvas = new Proxy(ctx, {
    get: (t, k) => {
      const v = k in t ? t[k] : () => {};
      return typeof v === 'function' ? (...a: unknown[]) => { drawn.calls++; return (v as (...b: unknown[]) => unknown).apply(t, a); } : v;
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  /* Each canvas gets its own view of the shared context, which also records the points laid on that canvas alone. */
  const views = new Map<HTMLCanvasElement, unknown>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((function (this: HTMLCanvasElement) {
    if (!views.has(this)) {
      const mine: [number, number][] = [];
      drawn.by.set(this, mine);
      views.set(this, new Proxy(canvas, {
        get: (t, k) => (k === 'moveTo' || k === 'lineTo' ? (x: number, y: number) => { mine.push([x, y]); return (Reflect.get(t, k) as (...a: unknown[]) => unknown).call(t, x, y); } : Reflect.get(t, k)),
        set: (t, k, v) => Reflect.set(t, k, v),
      }));
    }
    return views.get(this);
  }) as never);
  measures = vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    if (!this.hasAttribute('data-kb-ac-seg')) return [] as unknown as DOMRectList;
    const r = rectOf(this);
    const unbroken = this.style.whiteSpace === 'pre' || this.hasAttribute('data-kb-ac-whole');
    return [unbroken || !wrapLoss ? r : { ...r, right: r.right - wrapLoss, width: r.width - wrapLoss }] as unknown as DOMRectList;
  });
  (Range.prototype as unknown as { getClientRects: () => unknown[] }).getClientRects = function (this: Range) {
    return [...document.querySelectorAll('[data-kb-ac-seg], .dw-ac-room')].filter((e) => this.intersectsNode(e)).map((e) => {
      const r = rectOf(e);
      return phone !== null && e.classList.contains('dw-ac-room') ? { ...r, left: 0, right: r.width, top: 20, bottom: 40, y: 20 } : r;
    });
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: 300, bottom: 60, width: 300, height: 60, toJSON: () => ({}) }));
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation(((el: Element, pseudo?: string | null) => {
    const s = real(el, pseudo);
    return { fontSize: `${sizeOf(el)}px`, fontStyle: 'normal', fontWeight: '400', fontFamily: 'serif', getPropertyValue: (k: string) => s.getPropertyValue(k) };
  }) as never);
});
afterEach(() => {
  vi.useRealTimers();
  probe.reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Range.prototype as unknown as { getClientRects?: unknown }).getClientRects;
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('Autocorrect: the anchors', () => {
  test('a phrase inside a doctored quote (a counterfeit by the verdict) is taped like the poster\'s own words, and inside an honest quote it is not', () => {
    mount({ forged: [QUOTE_ID] });
    expect(buttons()).toHaveLength(4);
    expect(document.querySelector('blockquote[data-kb-counterfeit] [data-kb-ac-anchor]')).not.toBeNull();
    expect(document.querySelector('blockquote[data-kb-counterfeit]')).toHaveTextContent(/Luigi/u);
    cleanup();
    mount();
    expect(buttons()).toHaveLength(3);
    expect(document.querySelector('blockquote [data-kb-ac-anchor]')).toBeNull();
  });

  test('every occurrence gets one anchor, named for the role, and none is inside a quote', () => {
    mount();
    expect(buttons()).toHaveLength(3);
    for (const a of buttons()) {
      expect(a).toHaveAccessibleName('Autocorrected text: “Luigi”. Hold Enter or Space to lift it and read under it');
      expect(a).toHaveAttribute('data-kb-quotable', 'shown');
      expect(a.closest('blockquote')).toBeNull();
    }
    expect(document.querySelector('blockquote')).toHaveTextContent('Mario in a quote');
    expect(document.querySelector('blockquote [data-kb-ac-anchor], blockquote [data-kb-ac-seg]')).toBeNull();
    /* The words under the tape are hidden from a screen reader as from the eye. */
    for (const w of document.querySelectorAll('[data-kb-ac-seg]')) {
      expect(w).toHaveAttribute('aria-hidden', 'true');
      expect(w).toHaveAttribute('data-kb-quotable', 'hidden');
    }
  });

  test('the author\'s anchor says how to lift, peel and press back down, in the design\'s words', () => {
    mount({ author: true });
    expect(buttons()[0]).toHaveAccessibleName('Autocorrected text: “Luigi”. Hold Enter or Space to lift it and read under it. Hold Shift with Enter or Space to peel it off for good. Hold Backspace to press a started peel back down.');
  });

  test('where two plays overlap, only the top strip\'s anchor is in the tab order, and the next once the top is peeled', () => {
    const body = 'The big cats at the zoo are the best cats. I love cats, and big cats most of all.';
    const plays = [playOf(1, 'big cats', 'tiny dogs'), playOf(2, 'cats', 'kittens')];
    const first = () => anchors().filter((a) => a.getAttribute('aria-label')?.includes('“tiny dogs”') || a.getAttribute('aria-label')?.includes('“kittens”'));
    const m = mount({ body, plays });
    const tabs = (name: string) => buttons().filter((a) => a.getAttribute('aria-label')?.includes(`“${name}”`)).map((a) => a.tabIndex);
    expect(first()).toHaveLength(6);
    expect(tabs('kittens')).toEqual([0, 0, 0, 0]);
    expect(tabs('tiny dogs')).toEqual([-1, -1]);
    m.unmount();
    mount({ body, plays, states: { k2: savedOf({ peeled: [0] }) } });
    /* The first "cats" (inside the first "big cats") is peeled: that big cats strip is exposed now. */
    expect(buttons().filter((a) => a.getAttribute('aria-label')?.includes('“tiny dogs”')).map((a) => a.tabIndex)).toEqual([0, -1]);
  });

  test('the author holding Enter for the pick and the pull peels a strip; held for half of that, one stretch is saved with a peel line at the right share and kind 1', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    const w = wide(pieces()[0]!);
    expect(w).toBeGreaterThan(50);
    await hold(buttons()[0]!, through(w));
    expect(buttons()).toHaveLength(0);
    expect(pieces()).toHaveLength(0);
    await pass(500);
    expect(m.save).toHaveBeenCalledWith('k1', { peeled: [0], clean: true });
    m.unmount();

    const half = mount({ author: true, body: 'Mario' });
    await hold(buttons()[0]!, PICK + (w / 2 / PACE) * 1000);
    letGo(buttons()[0]!);
    await pass(500);
    expect(half.save).toHaveBeenCalledTimes(1);
    const [, state] = half.save.mock.calls[0]! as unknown as [string, { peeled: number[]; stuck: Record<string, [number, number, number][]> }];
    expect(state.peeled).toEqual([]);
    expect(state.stuck['0']).toHaveLength(1);
    const [from, to, edges] = state.stuck['0']![0]!;
    /* Half the pull at pace, and the corner the pick took before it (about 16 to 25px). */
    expect(from).toBeGreaterThan(0.5);
    expect(from).toBeLessThan((w / 2 + 30) / w);
    expect([to, edges]).toEqual([1, 3]);
    /* The roll waits at the peel line, and what is peeled shows its residue. */
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
    expect(document.querySelector('.dw-ac-residue')).not.toBeNull();
  });

  test('a key let go before the pick is up keeps the strip; the pick is the same cost as a hand\'s', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    await hold(buttons()[0]!, PICK - 100);
    letGo(buttons()[0]!);
    await pass(2000);
    expect(buttons()).toHaveLength(1);
    expect(stuckOnPage()).toEqual([`0.0-${wide(pieces()[0]!).toFixed(1)}`]);
    expect(m.save).not.toHaveBeenCalled();
  });

  test('a reader\'s held key peeks and lays down, and saves nothing', async () => {
    vi.useFakeTimers();
    const m = mount({ body: 'Mario' });
    await lift(buttons()[0]!, 300);
    expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
    letGo(buttons()[0]!);
    await pass(5000);
    expect(document.querySelector('.dw-ac-flap')).toBeNull();
    expect(buttons()).toHaveLength(1);
    expect(m.save).not.toHaveBeenCalled();
  });

  test('Shift with Space held peels as Shift with Enter does', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    fireEvent.keyDown(buttons()[0]!, { key: ' ', shiftKey: true });
    await pass(through(wide(pieces()[0]!)));
    expect(buttons()).toHaveLength(0);
    await pass(500);
    expect(m.save).toHaveBeenCalledTimes(1);
  });

  test('the author\'s Enter alone peeks: the strip lifts and lays back, and nothing is saved', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    await lift(buttons()[0]!, through(wide(pieces()[0]!)));
    expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
    letGo(buttons()[0]!);
    await pass(5000);
    expect(buttons()).toHaveLength(1);
    expect(pieces()).toHaveLength(1);
    expect(m.save).not.toHaveBeenCalled();
  });

  describe('Backspace', () => {
    const waiting = async () => {
      const m = mount({ author: true, body: 'Mario' });
      const w = wide(pieces()[0]!);
      await hold(buttons()[0]!, PICK + (w / 2 / PACE) * 1000);
      letGo(buttons()[0]!);
      await pass(500);
      m.save.mockClear();
      return m;
    };

    test('the author\'s held Backspace presses a waiting roll back down and saves it', async () => {
      vi.useFakeTimers();
      const m = await waiting();
      expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
      const a = buttons()[0]!;
      const down = fireEvent.keyDown(a, { key: 'Backspace' });
      expect(down).toBe(false);
      await pass(200);
      fireEvent.keyUp(a, { key: 'Backspace' });
      await pass(500);
      /* A part of the roll goes back down: the tape is stuck again by the share it covered, and that is saved. */
      expect(m.save).toHaveBeenCalledTimes(1);
      const [, state] = m.save.mock.calls[0]! as unknown as [string, { stuck: Record<string, [number, number, number][]> }];
      expect(state.stuck['0']![0]![0]).toBeLessThan(0.5);
    });

    test('a refused unroll says so in the status region', async () => {
      vi.useFakeTimers();
      const m = mount({ author: true, body: 'Mario' });
      fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
      await pass(100);
      expect(document.querySelector('[data-kb-report]')!.textContent?.trim()).toBe('Nothing to press back down.');
      expect(m.save).not.toHaveBeenCalled();
    });

    test('an unroll key while a pointer hand holds the strip does not say there is nothing to press down', async () => {
      vi.useFakeTimers();
      await waiting();
      const w = wide(pieces()[0]!);
      fireEvent.pointerDown(pieces()[0]!, { clientX: w / 2, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
      const before = document.querySelector('[data-kb-report]')!.textContent;
      fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
      await pass(100);
      expect(document.querySelector('[data-kb-report]')!.textContent).toBe(before);
    });

    test('a whole result after a half peel whose save has not come back still saves { peeled: [] }', async () => {
      vi.useFakeTimers();
      const answers: Array<(a: Awaited<ReturnType<EffectProps['save']>>) => void> = [];
      const save = vi.fn(() => new Promise<Awaited<ReturnType<EffectProps['save']>>>((r) => { answers.push(r); }));
      mount({ author: true, body: 'Mario', save: save as unknown as EffectProps['save'] });
      const w = wide(pieces()[0]!);
      await hold(buttons()[0]!, PICK + (w / 2 / PACE) * 1000);
      letGo(buttons()[0]!);
      await pass(500);
      expect(save).toHaveBeenCalledTimes(1);
      /* The roll goes all the way back down while the first save is still out. */
      fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
      await pass(5000);
      fireEvent.keyUp(buttons()[0]!, { key: 'Backspace' });
      await pass(500);
      await act(async () => { answers[0]!({ ok: true } as never); });
      await pass(500);
      expect(save).toHaveBeenCalledTimes(2);
      expect(save).toHaveBeenLastCalledWith('k1', { peeled: [] });
    });

    test('a refused half-peel save is not owed an undo: a half peel unrolled whole before its own save sends nothing', async () => {
      vi.useFakeTimers();
      const save = vi.fn(async () => ({ ok: false, error: 'No.' }));
      mount({ author: true, body: 'Mario', save: save as unknown as EffectProps['save'] });
      const w = wide(pieces()[0]!);
      const half = PICK + (w / 2 / PACE) * 1000;
      await hold(buttons()[0]!, half);
      letGo(buttons()[0]!);
      await pass(500);
      expect(save).toHaveBeenCalledTimes(1);
      /* The server refused it, so it holds no peel: the tape is whole again. Peel half and press it back before that is sent. */
      await hold(buttons()[0]!, half);
      letGo(buttons()[0]!);
      await pass(100);
      fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
      await pass(((w / 2 + 30) / PACE) * 1000 + 200);
      fireEvent.keyUp(buttons()[0]!, { key: 'Backspace' });
      await pass(1000);
      expect(save).toHaveBeenCalledTimes(1);
    });

    test('a refused key\'s key-up ends nothing: Backspace let go in the middle of a Shift+Enter peel leaves the peel going', async () => {
      vi.useFakeTimers();
      mount({ author: true, body: 'Mario' });
      const w = wide(pieces()[0]!);
      const a = buttons()[0]!;
      await hold(a, 300);
      fireEvent.keyDown(a, { key: 'Backspace' });
      fireEvent.keyUp(a, { key: 'Backspace' });
      await pass(through(w) - 300);
      expect(buttons()).toHaveLength(0);
    });

    test('auto-repeat neither restarts a hold nor begins one', async () => {
      vi.useFakeTimers();
      const m = await waiting();
      const a = buttons()[0]!;
      fireEvent.keyDown(a, { key: 'Backspace', repeat: true });
      await pass(3000);
      expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
      expect(m.save).not.toHaveBeenCalled();
      fireEvent.keyDown(a, { key: 'Enter', repeat: true });
      await pass(300);
      expect(document.querySelector('.dw-ac-flap')).toBeNull();
    });

    test('focus leaving mid-unroll ends it', async () => {
      vi.useFakeTimers();
      const m = await waiting();
      const a = buttons()[0]!;
      fireEvent.keyDown(a, { key: 'Backspace' });
      await pass(100);
      fireEvent.blur(a);
      await pass(5000);
      await pass(500);
      expect(m.save).toHaveBeenCalledTimes(1);
      const [, state] = m.save.mock.calls[0]! as unknown as [string, { stuck: Record<string, [number, number, number][]> }];
      expect(state.stuck['0']![0]![0]).toBeGreaterThan(0.01);
      /* Half the piece and the pick's corner (under 30px) were peeled, and a tenth of a second of unroll took some back. */
      const w = wide(pieces()[0]!);
      expect(state.stuck['0']![0]![0]).toBeLessThan((w / 2 + 30) / w);
    });

    test('a reader\'s Backspace does nothing, and the key is not prevented', async () => {
      vi.useFakeTimers();
      const m = mount({ body: 'Mario' });
      const ok = fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
      await pass(100);
      expect(ok).toBe(true);
      expect(document.querySelector('[data-kb-report]')!.textContent?.trim()).toBe('');
      expect(m.save).not.toHaveBeenCalled();
      expect(document.querySelector('.dw-ac-flap')).toBeNull();
    });
  });

  test('a reader\'s Shift with Enter peeks and never peels', async () => {
    vi.useFakeTimers();
    const m = mount({ body: 'Mario' });
    await hold(buttons()[0]!, through(wide(pieces()[0]!)), true);
    expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
    letGo(buttons()[0]!);
    await pass(5000);
    expect(buttons()).toHaveLength(1);
    expect(pieces()).toHaveLength(1);
    expect(m.save).not.toHaveBeenCalled();
  });

  test('the Lens words for the author are the design\'s', () => {
    expect(LENS.authorEnds).toBe('Drag a strip by one end to read under it; it lays back down. To peel it off for good, hold one end still until the corner lifts, then pull slowly. Pull too fast and it tears. Push a roll back to stick the tape down again.');
    expect(LENS.authorHeld('5h 12m')).toBe('Stuck on for 5h 12m. Until then, drag a strip by one end to read under it. After that you can peel strips off for good: hold one end still until the corner lifts, then pull slowly.');
  });

  test('letting go of another key does not end a hold', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const w = wide(pieces()[0]!);
    fireEvent.keyDown(buttons()[0]!, { key: 'Enter', shiftKey: true });
    await pass(300);
    fireEvent.keyUp(buttons()[0]!, { key: 'Shift' });
    await pass(through(w) - 300);
    expect(buttons()).toHaveLength(0);
  });

  test('strips follow the phrase through an edit: one edited away goes, one added comes', () => {
    const m = mount({ body: 'Mario and Mario' });
    expect(buttons()).toHaveLength(2);
    m.edit('Mario and Luigi');
    expect(buttons()).toHaveLength(1);
    m.edit('Mario, Mario and Mario');
    expect(buttons()).toHaveLength(3);
  });
});

describe('Autocorrect: the room', () => {
  test('a replacement wider than its words puts break-spaces right after the words, inside their formatting; a narrower one puts none', () => {
    mount({ body: '[b]Mar[/b]io', plays: [playOf(1, 'mario', 'Luigi')] });
    /* "Mario" is 50px; "Luigi" at 21.2px is 53px, with 5.6px of padding each side: 14px more, two spaces of 8px. */
    expect(rooms()).toHaveLength(1);
    expect(rooms()[0]!.textContent).toBe('  ');
    expect(rooms()[0]!.previousElementSibling).toHaveTextContent('io');
    expect(rooms()[0]!.parentElement?.tagName).toBe('DIV');
    document.body.innerHTML = '';
    mount({ body: 'Mario', plays: [playOf(1, 'mario', 'Wo')] });
    expect(rooms()).toHaveLength(0);
  });

  test('the room sits inside the formatting that ends the strip', () => {
    mount({ body: '[b]Mario[/b] ok', plays: [playOf(1, 'mario', 'Luigi')] });
    expect(rooms()[0]!.parentElement?.tagName).toBe('STRONG');
  });

  test('a break-space is measured in the size of the formatting the room sits in', () => {
    mount({ body: 'Mario and [size=5]Mario[/size]', plays: [playOf(1, 'mario', 'Luigi')] });
    /* The big Mario's space is twice as wide: one of 16px where the plain one needs two of 8px. */
    expect(rooms().map((r) => r.textContent!.length)).toEqual([2, 1]);
  });

  test('the next load: with strip 0 saved as peeled it has no room and no anchor, and its words are quotable', () => {
    mount({ body: 'Mario and Mario', states: { k1: savedOf({ peeled: [0] }) } });
    expect(rooms()).toHaveLength(1);
    expect(buttons()).toHaveLength(1);
    const seg = document.querySelector('[data-kb-ac-seg]')!;
    expect(seg).toHaveTextContent('Mario');
    expect(seg).not.toHaveAttribute('aria-hidden');
    expect(seg).not.toHaveAttribute('data-kb-quotable');
  });
});

describe('Autocorrect: a whole stack', () => {
  /* Design docs/plans/2026-11-27-autocorrect-whole-strip-design.md: a stack whose footprint fits its line is laid as one unbreakable unit. */
  const parts = () => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-seg], .dw-ac-room')];
  const strips = () => parts().filter((e) => e.classList.contains('dw-ac-room') || e.getAttribute('data-kb-ac-seg') === '0-5' || e.getAttribute('data-kb-ac-seg') === '10-15');

  test('a stack whose footprint fits the line has every segment and room whole', () => {
    /* "Mario" is 50px and its room two 8px spaces: 66px of a 300px line. */
    mount({ body: 'Mario and mario', plays: [playOf(1, 'mario', 'Luigi')] });
    expect(rooms()).toHaveLength(2);
    expect(strips()).toHaveLength(4);
    for (const e of strips()) expect(e).toHaveAttribute('data-kb-ac-whole');
    for (const e of parts().filter((x) => !strips().includes(x))) expect(e).not.toHaveAttribute('data-kb-ac-whole');
  });

  test('a stack wider than its line is not whole', () => {
    /* Forty letters is 400px of a 300px line. */
    const phrase = 'abcdefghij abcdefghij abcdefghij abcdefg';
    mount({ body: `see ${phrase} now`, plays: [playOf(1, phrase, 'Luigi')] });
    expect(document.querySelectorAll('[data-kb-ac-seg]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-kb-ac-whole]')).toHaveLength(0);
  });

  test('a stack whose words span a newline is not whole, though its footprint fits the line', () => {
    /* "Mario\nMario" is 100px of a 300px line, but a newline breaks the line, so it cannot lie on one. */
    mount({ body: 'see Mario\nMario now', plays: [playOf(1, 'Mario\nMario', 'Luigi')] });
    expect(document.querySelectorAll('[data-kb-ac-seg]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-kb-ac-whole]')).toHaveLength(0);
  });

  test('a stack whose only strip was peeled before this load is not whole', () => {
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [0] }) } });
    expect(document.querySelectorAll('[data-kb-ac-seg]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-kb-ac-whole]')).toHaveLength(0);
  });

  test('a whole stack takes no extra: the room after a resize that fits is the one roomOf sets', () => {
    const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const lineOf = (w: number) => bounds.mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: w, bottom: 60, width: w, height: 60, toJSON: () => ({}) }));
    /* A 55px line: the 66px footprint is wider, and with the room on a second line the last piece lacks, so the room grows. */
    lineOf(55);
    phone = 40;
    mount({ body: 'Mario', plays: [playOf(1, 'mario', 'a Luigi')] });
    expect(rooms()[0]!.textContent!.length).toBeGreaterThan(5);
    expect(document.querySelectorAll('[data-kb-ac-whole]')).toHaveLength(0);
    lineOf(300);
    resize();
    expect(document.querySelectorAll('[data-kb-ac-whole]').length).toBeGreaterThan(0);
    expect(rooms()[0]!.textContent).toBe(' '.repeat(5));
  });
});

describe('Autocorrect: a stack at its line\'s threshold', () => {
  test('a stack that is wider unbroken than its line settles not whole, and stays so, whatever its wrapped read says', () => {
    /* "Mario" is 50px laid unbroken and 49px while it wraps (the break's collapsed space is lost), with a room of two 8px spaces either way:
       65px wrapped, 66px unbroken, on a 65px line. */
    const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    bounds.mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: 65, bottom: 60, width: 65, height: 60, toJSON: () => ({}) }));
    wrapLoss = 1;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    mount({ body: 'Mario', plays: [playOf(1, 'mario', 'Luigi')] });
    /* Each layout pass reads the one segment once: the stack settles in at most two passes, and a re-layout adds one and changes nothing. */
    const passes = () => measures.mock.calls.length;
    expect(passes()).toBeLessThanOrEqual(2);
    expect(document.querySelectorAll('[data-kb-ac-whole]')).toHaveLength(0);
    const shown = document.body.innerHTML;
    const before = passes();
    resize();
    expect(passes() - before).toBe(1);
    resize();
    expect(document.querySelectorAll('[data-kb-ac-whole]')).toHaveLength(0);
    expect(document.body.innerHTML).toBe(shown);
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/Maximum update depth/u);
    /* The same stack on a line that holds the unbroken width is whole. */
    bounds.mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: 80, bottom: 60, width: 80, height: 60, toJSON: () => ({}) }));
    resize();
    expect(document.querySelectorAll('[data-kb-ac-whole]').length).toBeGreaterThan(0);
  });
});

/* Below the Fold over the post (#2435): the row has no size while it is shut, and its first size comes while it is turned nearly edge on. */
describe('Autocorrect: under a fold', () => {
  const pieces = () => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')];
  const sized = (width: number, height: number) => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) });

  test('the tape is kept as it lay while the post has no size, and the same pieces are there when it has one again', () => {
    const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    mount();
    const before = pieces();
    const html = document.body.innerHTML;
    expect(before.length).toBeGreaterThan(0);
    bounds.mockImplementation(() => sized(0, 0));
    const ranges = vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(() => [] as unknown as DOMRectList);
    measures.mockImplementation(() => [] as unknown as DOMRectList);
    resize();
    expect(document.body.innerHTML).toBe(html);
    expect(pieces()).toEqual(before);
    ranges.mockRestore();
  });

  test('the measuring reads the boxes of a row a fold is turning with the row laid flat, and leaves it turned', () => {
    mount();
    const row = document.querySelector('.dw-ac')!.parentElement!;
    row.setAttribute('data-kb-post-row', '');
    row.style.transform = 'rotateX(-86deg)';
    const read: string[] = [];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => { read.push(row.style.transform); return sized(300, 60); });
    resize();
    expect(read.length).toBeGreaterThan(0);
    expect(new Set(read)).toEqual(new Set(['none']));
    expect(row.style.transform).toBe('rotateX(-86deg)');
  });
});

describe('Autocorrect: the author\'s hold', () => {
  const NOW = new Date('2026-11-16T12:00:00.000Z');
  const hourAgo = (): CardPlay => ({ ...playOf(1, 'mario', 'Luigi'), playedAt: new Date(NOW.getTime() - 3_600_000).toISOString() });

  test('the author on a play landed an hour ago peeks: nothing is saved, the Lens and the anchor say how long it is stuck on, a reader hears nothing of it', async () => {
    vi.useFakeTimers({ now: NOW });
    const m = mount({ author: true, body: 'Mario', plays: [hourAgo()] });
    const w = wide(pieces()[0]!);
    expect(last(m).ends).toBe(LENS.authorHeld('23h 0m'));
    expect(last(m).ends).toMatch(/^Stuck on for 23h 0m\. Until then, drag a strip by one end.*After that you can peel/u);
    expect(buttons()[0]!.getAttribute('aria-label')).toBe('Autocorrected text: “Luigi”. Stuck on for 23h 0m. Hold Enter or Space to lift it and read under it');
    await hold(buttons()[0]!, through(w));
    letGo(buttons()[0]!);
    await pass(2000);
    expect(m.save).not.toHaveBeenCalled();
    expect(pieces()).toHaveLength(1);
    m.unmount();

    const reader = mount({ author: false, body: 'Mario', plays: [hourAgo()] });
    expect(last(reader).ends).toBe(LENS.readerEnds);
    expect(buttons()[0]!.getAttribute('aria-label')).not.toContain('Stuck on');
  });

  test('an author in the hold pressing Backspace is not prevented', () => {
    vi.useFakeTimers({ now: NOW });
    mount({ author: true, body: 'Mario', plays: [hourAgo()] });
    expect(fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' })).toBe(true);
  });

  test('when the hold passes the clock moves on by itself: the words change and the author\'s drag peels and saves', async () => {
    vi.useFakeTimers({ now: NOW });
    const m = mount({ author: true, body: 'Mario', plays: [hourAgo()] });
    for (let i = 0; i < 22 * 60 + 59; i++) await pass(60_000);
    expect(last(m).ends).toBe(LENS.authorHeld('1m'));
    await pass(60_000);
    expect(last(m).ends).toBe(LENS.authorEnds);
    expect(buttons()[0]!.getAttribute('aria-label')).toContain('peel it off for good');
    const w = wide(pieces()[0]!);
    await hold(buttons()[0]!, through(w));
    await pass(500);
    expect(m.save).toHaveBeenCalledWith('k1', { peeled: [0], clean: true });
  });

  test('left rounds up to the minute, and an old play has no hold and sets no timer', async () => {
    vi.useFakeTimers({ now: NOW });
    const old = mount({ author: true, body: 'Mario' });
    expect(last(old).ends).toBe(LENS.authorEnds);
    const timers = vi.getTimerCount();
    old.unmount();
    expect(vi.getTimerCount()).toBeLessThanOrEqual(timers);
    const p = { ...playOf(1, 'mario', 'Luigi'), playedAt: new Date(NOW.getTime() - 24 * 3_600_000 + 12 * 60_000 - 1000).toISOString() };
    const m2 = mount({ author: true, body: 'Mario', plays: [p] });
    expect(last(m2).ends).toBe(LENS.authorHeld('12m'));
  });
});

describe('Autocorrect: the layout at a busy post\'s scale', () => {
  /* The work of one layout pass, counted where a per-strip pass over all strips shows: attribute reads on elements, elements returned by
   * the host's queries, ids split by the segment map's walk, and the boxes asked for. Linear work quadruples from 40 to 160, quadratic work sixteen-folds. */
  const workOf = (n: number) => {
    document.body.innerHTML = '';
    mount({ body: 'mario '.repeat(n), plays: [playOf(1, 'mario', 'Luigi')] });
    expect(document.querySelectorAll('[data-kb-ac-anchor]').length).toBeGreaterThanOrEqual(n);
    let work = 0;
    const dataset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'dataset')!;
    Object.defineProperty(HTMLElement.prototype, 'dataset', { configurable: true, get(this: HTMLElement) { work++; return dataset.get!.call(this); } });
    const realAll = Element.prototype.querySelectorAll;
    const realOne = Element.prototype.querySelector;
    const all = vi.spyOn(Element.prototype, 'querySelectorAll').mockImplementation(function (this: Element, sel: string) {
      const found = realAll.call(this, sel);
      /* The stand-in layout's own scan (rectOf) is not the card's. */
      if (sel !== '[data-kb-ac-seg], .dw-ac-room') work += found.length + 1;
      return found;
    });
    const one = vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (this: Element, sel: string) { work += 1; return realOne.call(this, sel); });
    const realSplit = String.prototype.split;
    String.prototype.split = function (this: string, sep: never, lim?: number) { if (sep === '-') work++; return realSplit.call(this, sep, lim); } as never;
    try { resize(); } finally {
      String.prototype.split = realSplit;
      Object.defineProperty(HTMLElement.prototype, 'dataset', dataset);
      all.mockRestore();
      one.mockRestore();
    }
    return { work };
  };

  test('one layout pass does linear work in the strips: 160 occurrences cost under six times what 40 do', () => {
    const small = workOf(40);
    const big = workOf(160);
    expect(small.work).toBeGreaterThan(0);
    expect(big.work / small.work).toBeLessThan(6);
  }, 60_000);
});

describe('Autocorrect: it says when it has settled', () => {
  /* An IntersectionObserver the test drives: nothing is reported until `see` says so. */
  const watching = () => {
    const watched: { cb: IntersectionObserverCallback; seen: Set<Element> }[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      readonly e = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>() };
      constructor(cb: IntersectionObserverCallback) { this.e.cb = cb; watched.push(this.e); }
      observe(el: Element) { this.e.seen.add(el); }
      unobserve(el: Element) { this.e.seen.delete(el); }
      disconnect() { this.e.seen.clear(); }
      takeRecords() { return []; }
    });
    return (el: Element, isIntersecting: boolean) => act(() => { for (const o of watched) if (o.seen.has(el)) o.cb([{ target: el, isIntersecting } as IntersectionObserverEntry], o as unknown as IntersectionObserver); });
  };
  const last = (say: ReturnType<typeof vi.fn>) => say.mock.calls.at(-1)?.[0];

  test('is busy until the first piece has drawn, and not busy once it has', () => {
    const see = watching();
    const say = vi.fn();
    mount({ body: 'Mario', settling: say });
    expect(last(say)).toBe(true);
    expect(pieces()[0]).not.toHaveAttribute('data-dw-ac-drawn');
    see(pieces()[0]!.querySelector('canvas')!, true);
    expect(pieces()[0]).toHaveAttribute('data-dw-ac-drawn');
    expect(last(say)).toBe(false);
  });

  test('a piece far from the view has nothing to draw yet, and is not waited on', () => {
    const see = watching();
    const say = vi.fn();
    mount({ body: 'Mario', settling: say });
    see(pieces()[0]!.querySelector('canvas')!, false);
    expect(pieces()[0]).not.toHaveAttribute('data-dw-ac-drawn');
    expect(last(say)).toBe(false);
  });

  test('says it is done when the canvas cannot be drawn on', () => {
    const say = vi.fn();
    const get = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try { mount({ body: 'Mario', settling: say }); } finally { get.mockRestore(); }
    expect(last(say)).toBe(false);
  });

  test('says it is done when the piece goes while it waits', () => {
    watching();
    const say = vi.fn();
    const m = mount({ body: 'Mario', settling: say });
    expect(last(say)).toBe(true);
    m.unmount();
    expect(last(say)).toBe(false);
  });

  test('the measuring is a busy time of its own: a resize that changes nothing and an edit that moves the tape both end not busy', async () => {
    const say = vi.fn();
    const m = mount({ body: 'Mario', settling: say });
    expect(say.mock.calls.some(([b]) => b === true)).toBe(true);
    expect(last(say)).toBe(false);
    say.mockClear();
    resize();
    expect(say.mock.calls.map(([b]) => b)).toEqual([true, false]);
    say.mockClear();
    m.edit('Mario and Mario and Mario');
    expect(say.mock.calls.some(([b]) => b === true)).toBe(true);
    expect(last(say)).toBe(false);
  });

  test('waits for every piece, and a moment says the same', () => {
    const see = watching();
    const say = vi.fn();
    mount({ body: 'Mario and Mario', moment: MOMENT, settling: say });
    const cvs = pieces().map((p) => p.querySelector('canvas')!);
    expect(cvs.length).toBeGreaterThan(1);
    see(cvs[0]!, true);
    expect(last(say)).toBe(true);
    for (const cv of cvs.slice(1)) see(cv, true);
    expect(last(say)).toBe(false);
  });
});

describe('Autocorrect: the tape', () => {
  test('each live strip is drawn as a piece over the post, with its paper drawn and the writing on it', () => {
    mount({ body: 'Mario', plays: [playOf(1, 'mario', 'Luigi')] });
    expect(pieces()).toHaveLength(1);
    const piece = pieces()[0]!;
    expect(piece.closest('.dw-ac-tape')).toHaveAttribute('aria-hidden', 'true');
    expect(piece.querySelector('canvas')).not.toBeNull();
    expect(piece.querySelector('.dw-ac-ink')).toHaveTextContent('Luigi');
    expect(piece).toHaveAttribute('data-dw-ac-drawn');
    expect(Number(piece.style.zIndex)).toBe(1);
  });

  test('a peeled strip has no piece, and the residue canvas is there under the others', () => {
    mount({ body: 'Mario and Mario', states: { k1: savedOf({ peeled: [0] }) } });
    expect(pieces()).toHaveLength(1);
    expect(document.querySelector('.dw-ac-residue')).not.toBeNull();
  });

  test('a half-peeled strip keeps its tape only where it is stuck, and residue where it was peeled', () => {
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.5, 1, 3]] } }) } });
    expect(pieces()).toHaveLength(1);
    const body = pieces()[0]!.querySelector<HTMLElement>('.dw-ac-body')!;
    expect(body.style.maskImage || body.getAttribute('style')).toMatch(/linear-gradient/u);
    /* The roll waits at the saved peel line, and it is not inside the masked body. */
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')?.closest('.dw-ac-body')).toBeNull();
    expect(document.querySelector('.dw-ac-residue')).not.toBeNull();
  });

  test('the anchor\'s focus draws the ring around its pieces', () => {
    mount({ body: 'Mario' });
    expect(pieces()[0]).not.toHaveAttribute('data-kb-focus');
    act(() => { buttons()[0]!.focus(); });
    expect(pieces()[0]).toHaveAttribute('data-kb-focus', 'true');
    act(() => { buttons()[0]!.blur(); });
    expect(pieces()[0]).not.toHaveAttribute('data-kb-focus');
  });

  test('in a play\'s moment the pieces are drawn, the anchors are buttons, the size observer is bound, and nothing is saved', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, moment: MOMENT });
    expect(pieces()).toHaveLength(3);
    expect(screen.queryAllByRole('button')).toHaveLength(3);
    expect(buttons()).toHaveLength(3);
    for (const a of anchors()) { expect(a).toHaveAttribute('data-kb-quotable', 'shown'); expect(a).toHaveAttribute('tabindex', '0'); }
    expect(resizes.some((r) => r.watching.size > 0)).toBe(true);
    await pass(2000);
    expect(m.save).not.toHaveBeenCalled();
  });

  test('in a moment a strip the author had peeled starts peeled', () => {
    mount({ moment: MOMENT, states: { k1: savedOf({ peeled: [0] }) } });
    expect(pieces()).toHaveLength(2);
    expect(buttons()).toHaveLength(2);
    expect(document.querySelector('.dw-ac-residue')).not.toBeNull();
  });

  test('in a moment a reader\'s held Enter on a stuck strip lifts it, it lays back, and save is never called', async () => {
    vi.useFakeTimers();
    const m = mount({ moment: MOMENT, body: 'Mario' });
    await lift(buttons()[0]!, 300);
    expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
    letGo(buttons()[0]!);
    await pass(5000);
    expect(document.querySelector('.dw-ac-flap')).toBeNull();
    expect(buttons()).toHaveLength(1);
    expect(pieces()).toHaveLength(1);
    expect(m.save).not.toHaveBeenCalled();
  });

  test('in a moment with reader.author forced true a peel still lays back and nothing is saved', async () => {
    vi.useFakeTimers();
    const m = mount({ moment: MOMENT, author: true, body: 'Mario' });
    const w = wide(pieces()[0]!);
    expect(buttons()[0]!.getAttribute('aria-label')).toContain('lift it and read under it');
    await hold(buttons()[0]!, through(w));
    letGo(buttons()[0]!);
    await pass(5000);
    expect(buttons()).toHaveLength(1);
    expect(pieces()).toHaveLength(1);
    expect(stuckOnPage()).toEqual([`0.0-${wide(pieces()[0]!).toFixed(1)}`]);
    expect(m.save).not.toHaveBeenCalled();
    m.unmount();
    expect(m.save).not.toHaveBeenCalled();
  });

  test('in a moment no "Stuck on for" hold is shown, even for a forced author on a fresh play', () => {
    vi.useFakeTimers({ now: new Date('2026-11-16T12:00:00.000Z') });
    const fresh = { ...playOf(1, 'mario', 'Luigi'), playedAt: new Date(Date.now() - 3_600_000).toISOString() };
    const m = mount({ moment: MOMENT, author: true, body: 'Mario', plays: [fresh] });
    expect(last(m).ends).toBe(LENS.readerEnds);
    expect(last(m).ends).not.toContain('Stuck on');
    expect(buttons()[0]!.getAttribute('aria-label')).not.toContain('Stuck on');
  });

  test('measuring runs on mount and on a resize of the post, and never on a pointer move', () => {
    mount({ body: 'Mario and Mario' });
    const onMount = measures.mock.calls.length;
    expect(onMount).toBeGreaterThan(0);
    const post = document.querySelector('.dw-ac')!;
    fireEvent.pointerMove(post, { clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.pointerDown(post, { clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.pointerUp(post, { clientX: 50, clientY: 5, pointerId: 1 });
    expect(measures.mock.calls.length).toBe(onMount);
    resize();
    expect(measures.mock.calls.length).toBeGreaterThan(onMount);
  });

  test('the Lens\'s residue rides the loop as one quiet host: nothing is registered with no residue', () => {
    mount({ body: 'Mario' });
    expect(document.querySelector('.dw-ac-residue')).toBeNull();
    expect(probe.running()).toBe(false);
  });
});

describe('Autocorrect: saving the author\'s peel', () => {
  test('the author\'s peel is saved by place, and the last one says clean', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, states: { k1: savedOf({ peeled: [0, 2] }) } });
    expect(buttons()).toHaveLength(1);
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    await pass(500);
    expect(m.save).toHaveBeenCalledWith('k1', { peeled: [0, 1, 2], clean: true });
  });

  test('a saved stuck stretch of a strip still half peeled is sent back as it was', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, states: { k1: savedOf({ peeled: [0], stuck: { 1: [[0.5, 1, 3]] } }) } });
    const two = buttons().find((b) => b.getAttribute('data-kb-ac-anchor') === 'k1:2')!;
    await hold(two, through(wide(pieces().find((p) => p.getAttribute('data-kb-ac-piece') === 'k1:2')!)));
    await pass(500);
    expect(m.save).toHaveBeenCalledWith('k1', { peeled: [0, 2], stuck: { 1: [[0.5, 1, 3]] } });
  });

  test('the author\'s changes go in one save, one at a time, each later one after the last is answered', async () => {
    vi.useFakeTimers();
    let answer: (v: Awaited<ReturnType<EffectProps['save']>>) => void = () => {};
    const save = vi.fn(() => new Promise<Awaited<ReturnType<EffectProps['save']>>>((r) => { answer = r; }));
    mount({ author: true, save: save as unknown as EffectProps['save'] });
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    await pass(500);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenLastCalledWith('k1', { peeled: [0] });
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    await pass(500);
    expect(save).toHaveBeenCalledTimes(1);
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    await act(async () => { answer({ ok: true, value: { play: 'k1', savedAt: '' } }); });
    await pass(500);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('k1', { peeled: [0, 1, 2], clean: true });
  });

  test('a half peel is saved too, and the next change after it carries both', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario and Mario' });
    await hold(buttons()[0]!, PICK + 500);
    letGo(buttons()[0]!);
    await pass(500);
    expect(m.save).toHaveBeenCalledTimes(1);
    const first = m.save.mock.calls[0]![1] as { peeled: number[]; stuck: Record<string, unknown> };
    expect(first.peeled).toEqual([]);
    expect(Object.keys(first.stuck)).toEqual(['0']);
    await hold(buttons()[1]!, through(wide(pieces()[1]!)));
    letGo(buttons()[1]!);
    await pass(500);
    const second = m.save.mock.calls[1]![1] as { peeled: number[]; stuck: Record<string, unknown> };
    expect(second.peeled).toEqual([1]);
    expect(second.stuck['0']).toEqual(first.stuck['0']);
  });

  test('an author\'s peel made just before leaving the post is still saved', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    expect(m.save).not.toHaveBeenCalled();
    m.unmount();
    expect(m.save).toHaveBeenCalledWith('k1', { peeled: [0], clean: true });
  });

  test('peeling the focused strip keeps the reader\'s place: focus goes to the next exposed strip, or to the post, and the peel is said', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario and Mario', author: true });
    buttons()[0]!.focus();
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    letGo(buttons()[0]!);
    expect(document.activeElement).toBe(buttons()[0]);
    expect(buttons()[0]).toHaveAttribute('data-kb-ac-anchor', 'k1:1');
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('Peeled. Under it: “Mario”.');
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    expect(buttons()).toHaveLength(0);
    expect(document.activeElement).toBe(document.querySelector('[data-kb-autocorrect]'));
  });

  test('a strip peeled off a stack says what shows now: the strip still under it, then the words once none is left', async () => {
    vi.useFakeTimers();
    mount({ body: 'real busy', author: true, plays: [playOf(1, 'busy', 'Faithful'), playOf(2, 'busy', 'Beautiful'), playOf(3, 'real busy', 'Asleep')] });
    const said = () => screen.getAllByRole('status').at(-1)!.textContent!.trim();
    const peelTop = async (key: string) => {
      const top = buttons().find((b) => b.dataset.kbAcAnchor === key)!;
      expect(top.tabIndex).toBe(0);
      const piece = document.querySelector<HTMLElement>(`[data-kb-ac-piece="${key}"]`)!;
      await hold(top, through(wide(piece)));
      letGo(top);
      expect(buttons().some((b) => b.dataset.kbAcAnchor === key)).toBe(false);
    };
    await peelTop('k3:0');
    expect(said()).toBe('Peeled. Under it: “real Beautiful”.');
    await peelTop('k2:0');
    expect(said()).toBe('Peeled. Under it: “Faithful”.');
    await peelTop('k1:0');
    expect(said()).toBe('Peeled. Under it: “busy”.');
  });

  test('a save that got no answer is sent again, later; one the card refuses is said, and only the change it carried comes back', async () => {
    vi.useFakeTimers();
    const answers = [{ ok: false, error: 'lost', uncertain: true }, { ok: true, value: { play: 'k1', savedAt: '' } }];
    const save = vi.fn(async () => answers.shift()!);
    mount({ author: true, body: 'Mario', save: save as unknown as EffectProps['save'] });
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    await pass(500);
    expect(save).toHaveBeenCalledTimes(1);
    await pass(2000);
    expect(save).toHaveBeenCalledTimes(2);

    const refused = vi.fn(async () => ({ ok: false as const, error: 'a share is from 0 to 1' }));
    document.body.innerHTML = '';
    mount({ author: true, save: refused as unknown as EffectProps['save'] });
    const only = buttons()[0]!;
    await hold(only, through(wide(pieces()[0]!)));
    letGo(only);
    expect(buttons()).toHaveLength(2);
    await pass(500);
    expect(refused).toHaveBeenCalledTimes(1);
    expect(buttons()).toHaveLength(3);
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('a share is from 0 to 1');
  });

  test('a refusal puts back only what it carried: a strip changed since keeps its own change for the next save', async () => {
    vi.useFakeTimers();
    let answer: (v: Awaited<ReturnType<EffectProps['save']>>) => void = () => {};
    const save = vi.fn(() => new Promise<Awaited<ReturnType<EffectProps['save']>>>((r) => { answer = r; }));
    mount({ author: true, body: 'Mario and Mario', save: save as unknown as EffectProps['save'] });
    const first = buttons()[0]!;
    await hold(first, through(wide(pieces()[0]!)));
    letGo(first);
    await pass(500);
    expect(save).toHaveBeenCalledTimes(1);
    const second = buttons()[0]!;
    await hold(second, through(wide(pieces()[0]!)));
    letGo(second);
    expect(buttons()).toHaveLength(0);
    await act(async () => { answer({ ok: false, error: 'refused' }); });
    expect(buttons()).toHaveLength(1);
    expect(buttons()[0]).toHaveAttribute('data-kb-ac-anchor', 'k1:0');
  });
});

describe('Autocorrect: the hands on a piece', () => {
  const down = (el: Element, x: number, id = 1) => fireEvent.pointerDown(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse', button: 0, isPrimary: true });
  const move = (el: Element, x: number, id = 1) => fireEvent.pointerMove(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse' });
  const up = (el: Element, id = 1) => fireEvent.pointerUp(el, { pointerId: id, pointerType: 'mouse' });

  test('a reader\'s peek folds a flap in perspective from the end, lays down after its stay, and saves nothing', async () => {
    vi.useFakeTimers();
    const m = mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    move(piece, 40);
    await pass(40);
    const flap = document.querySelector<HTMLElement>('.dw-ac-flap')!;
    expect(flap).not.toBeNull();
    expect(flap.style.transform).toMatch(/^perspective\(\d+px\) rotateY\(-?[\d.]+deg\)$/u);
    expect(flap.style.transformOrigin).toBe('right center');
    expect(Number.parseFloat(flap.style.width)).toBeGreaterThan(30);
    /* The words under the lifted part show: it is no longer stuck. */
    expect(stuckOnPage()[0]).toMatch(/^0\.0-/u);
    up(piece);
    await pass(200);
    expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
    await pass(2000);
    expect(document.querySelector('.dw-ac-flap')).toBeNull();
    expect(m.save).not.toHaveBeenCalled();
    await pass(2000);
    expect(m.save).not.toHaveBeenCalled();
  });

  describe('the peek\'s flap is the tape\'s own sticky side', () => {
    const outlineOf = (side: 'a' | 'b', at: number, edges: number) => {
      const piece = pieces()[0]!;
      return foldEnd(side, at, edges, wide(piece), Number.parseFloat(piece.style.height), `${piece.getAttribute('data-kb-ac-piece')}:${piece.getAttribute('data-kb-ac-line')}`);
    };
    const flapPoints = () => [...document.querySelectorAll<HTMLCanvasElement>('.dw-ac-flap-face, .dw-ac-flap-shape')].flatMap((cv) => drawn.by.get(cv) ?? []);
    /* Only what was laid on the flap's own canvases counts: the body piece paints the same jag at the same coordinates. */
    const hasAll = (pts: readonly (readonly number[])[]) => { const own = flapPoints(); return pts.every(([x, y]) => own.some(([a, b]) => a === x && b === y)); };

    test('the flap holds a painted canvas of the sticky side, with a silhouette for its shade, and no gloss or plain gradient', async () => {
      vi.useFakeTimers();
      mount({ body: 'Mario' });
      const piece = pieces()[0]!;
      down(piece, 2);
      move(piece, 40);
      await pass(40);
      const flap = document.querySelector<HTMLElement>('.dw-ac-flap')!;
      expect(flap.querySelectorAll('canvas')).toHaveLength(2);
      expect(flap.querySelector('canvas.dw-ac-flap-face')).not.toBeNull();
      expect(flap.querySelector('.dw-ac-flap-shade canvas')).not.toBeNull();
      /* Each canvas is the piece's size at the device's pixel ratio, and something was drawn on it as the peek mounted. */
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const [w, h] = [wide(piece), Number.parseFloat(piece.style.height)];
      for (const cv of flap.querySelectorAll('canvas')) {
        expect(cv.width).toBe(Math.ceil(w * dpr));
        expect(cv.height).toBe(Math.ceil(h * dpr));
        expect(drawn.by.get(cv)!.length).toBeGreaterThan(4);
      }
      expect(flap.hasAttribute('data-kb-ac-flap')).toBe(true);
      expect(css).not.toMatch(/\.dw-ac-flap::after/u);
      expect(css).not.toMatch(/\.dw-ac-flap\s*\{[^}]*(?:linear-gradient|box-shadow)/u);
      expect(css).not.toMatch(/rgb\(255 255 255 \/ 0\.55\)/u);
    });

    test('a frame of lift repaints nothing: the flap\'s width and transform change and no canvas is drawn on', async () => {
      vi.useFakeTimers();
      mount({ body: 'Mario' });
      const piece = pieces()[0]!;
      down(piece, 2);
      move(piece, 30);
      await pass(40);
      const flap = document.querySelector<HTMLElement>('.dw-ac-flap')!;
      const [w0, t0] = [flap.style.width, flap.style.transform];
      drawn.calls = 0;
      move(piece, 38);
      await pass(40);
      move(piece, 44);
      await pass(40);
      expect(document.querySelector('.dw-ac-flap')).toBe(flap);
      expect(flap.style.width).not.toBe(w0);
      expect(flap.style.transform).not.toBe(t0);
      expect(drawn.calls).toBe(0);
    });

    test('a change of the device\'s pixel ratio repaints the flap at the new resolution', async () => {
      vi.useFakeTimers();
      const was = window.devicePixelRatio;
      try {
        const m = mount({ body: 'Mario' });
        const piece = pieces()[0]!;
        down(piece, 2);
        move(piece, 40);
        await pass(40);
        const face = document.querySelector<HTMLCanvasElement>('canvas.dw-ac-flap-face')!;
        const before = face.width;
        drawn.calls = 0;
        Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
        m.rerender();
        await pass(40);
        expect(drawn.calls).toBeGreaterThan(0);
        expect(face.width).toBe(Math.ceil(before / Math.max(1, was || 1) * 2));
      } finally {
        Object.defineProperty(window, 'devicePixelRatio', { value: was, configurable: true });
      }
    });

    test('a strip\'s end lifted is the flap\'s free end: the painted outline is that end\'s jag, on either side', async () => {
      vi.useFakeTimers();
      mount({ body: 'Mario' });
      const piece = pieces()[0]!;
      const w = wide(piece);
      const left = outlineOf('a', 0, 0);
      drawn.points.length = 0;
      down(piece, 2);
      move(piece, 40);
      await pass(40);
      expect(left.length).toBeGreaterThan(4);
      expect(hasAll(left)).toBe(true);
      up(piece);
      await pass(3000);
      cleanup();
      mount({ body: 'Mario' });
      const p2 = pieces()[0]!;
      const right = outlineOf('b', w, 0);
      drawn.points.length = 0;
      down(p2, w - 2);
      move(p2, w - 40);
      await pass(40);
      expect(document.querySelector('.dw-ac-flap')).toHaveAttribute('data-kb-ac-flap', 'b');
      expect(hasAll(right)).toBe(true);
    });

    test('a tear lifted is the flap\'s free end: the painted outline is the ragged cut, not the strip\'s own jag', async () => {
      vi.useFakeTimers();
      mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.2, 1, 6]] } }) } });
      const piece = pieces()[0]!;
      const w = wide(piece);
      const at = 0.2 * w;
      const tear = outlineOf('a', at, 6);
      drawn.points.length = 0;
      down(piece, at + 2);
      move(piece, at + 14);
      await pass(40);
      expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
      expect(hasAll(tear)).toBe(true);
      expect(hasAll(outlineOf('a', 0, 0))).toBe(false);
    });
  });

  test('a reader pressing a piece again before it is down picks the peek up where it is', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    move(piece, 30);
    await pass(40);
    up(piece);
    await pass(320);
    const before = Number.parseFloat(document.querySelector<HTMLElement>('.dw-ac-flap')!.style.width);
    expect(before).toBeLessThan(28);
    expect(before).toBeGreaterThan(15);
    down(piece, 5, 2);
    move(piece, 25, 2);
    await pass(40);
    expect(Number.parseFloat(document.querySelector<HTMLElement>('.dw-ac-flap')!.style.width)).toBeCloseTo(before + 20, 0);
  });

  test('the author picks an end with the pointer and pulls the tape off at the pace, the roll waiting where it is let go', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    const w = wide(piece);
    down(piece, 3);
    await pass(PICK - 100);
    expect(document.querySelector('[data-kb-ac-fold]')).not.toBeNull();
    expect(document.querySelector('.dw-ac-corner')).toBeNull();
    expect(stuckOnPage()).toEqual([`0.0-${w.toFixed(1)}`]);
    await pass(200);
    expect(document.querySelector('[data-kb-ac-fold]')).toBeNull();
    /* A hand a little ahead of the line takes the tape at the pace: about 90px in a second would be the whole piece, so go half a second. */
    for (let i = 0; i < 30; i++) { move(piece, Math.min(w - 3, Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12)); await pass(16); }
    up(piece);
    const lo = Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!);
    /* The pick's corner (about 16 to 25px) and half a second at the pace. */
    expect(lo).toBeGreaterThan(40);
    expect(lo).toBeLessThan(75);
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
    await pass(500);
    expect(m.save).toHaveBeenCalledTimes(1);
    expect((m.save.mock.calls[0]![1] as { stuck: Record<string, [number, number, number][]> }).stuck['0']![0]![2]).toBe(3);
  });

  test('a pick let go is saved, the roll pressed back down is saved once more after it settles, and nothing in between', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    const w = wide(piece);
    down(piece, 3);
    await pass(PICK + 200);
    up(piece);
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
    await pass(500);
    expect(m.save).toHaveBeenCalledTimes(1);
    expect((m.save.mock.calls[0]![1] as { stuck: Record<string, [number, number, number][]> }).stuck['0']![0]![0]).toBeGreaterThan(0);
    /* Held long enough to press the whole tape back down. */
    fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
    await pass(((w + 30) / PACE) * 1000);
    fireEvent.keyUp(buttons()[0]!, { key: 'Backspace' });
    await pass(1000);
    expect(m.save).toHaveBeenCalledTimes(2);
    expect(m.save).toHaveBeenLastCalledWith('k1', { peeled: [] });
  });

  test('a pick followed at once by a pull, let go, is saved once, as a pull alone is', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    const w = wide(piece);
    down(piece, 3);
    await pass(PICK + 100);
    for (let i = 0; i < 30; i++) { move(piece, Math.min(w - 3, Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12)); await pass(16); }
    expect(m.save).not.toHaveBeenCalled();
    up(piece);
    await pass(1000);
    expect(m.save).toHaveBeenCalledTimes(1);
  });

  test('a press away from an end does nothing', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')] });
    const piece = pieces()[0]!;
    const w = wide(piece);
    expect(w).toBeGreaterThan(80);
    down(piece, w / 2);
    await pass(2000);
    expect(document.querySelector('[data-kb-ac-fold]')).toBeNull();
    expect(stuckOnPage()).toEqual([`0.0-${w.toFixed(1)}`]);
    expect(m.save).not.toHaveBeenCalled();
  });

  test('pressing a covered strip says another strip is over it, and moves nothing', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario Kart', plays: [playOf(1, 'mario kart', 'Wii Sports'), playOf(2, 'mario', 'Luigi')] });
    const under = pieces().find((p) => p.getAttribute('data-kb-ac-piece') === 'k1:0')!;
    const before = stuckOnPage();
    down(under, 3);
    await pass(2000);
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('Another strip is stuck over this one. That one comes off first.');
    expect(stuckOnPage()).toEqual(before);
    expect(document.querySelector('[data-kb-ac-fold]')).toBeNull();
    expect(m.save).not.toHaveBeenCalled();
    up(under);
  });

  test('a reader\'s peek on a stack lifts the strip beneath on the same pull', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario Kart', plays: [playOf(1, 'mario kart', 'Wii Sports'), playOf(2, 'mario', 'Luigi')] });
    const top = pieces().find((p) => p.getAttribute('data-kb-ac-piece') === 'k2:0')!;
    down(top, 2);
    move(top, wide(top) + 40);
    await pass(40);
    const lifted = pieces().filter((p) => p.querySelector('.dw-ac-flap'));
    expect(lifted.map((p) => p.getAttribute('data-kb-ac-piece')).sort()).toEqual(['k1:0', 'k2:0']);
    up(top);
  });

  test('a strip torn by a hand too far ahead needs a new pick at the torn end', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')] });
    const piece = pieces()[0]!;
    const w = wide(piece);
    down(piece, 3);
    await pass(PICK + 20);
    move(piece, w - 4);
    await pass(100);
    expect(piece.querySelector('.dw-ac-body')).toHaveAttribute('data-tension');
    await pass(3000);
    const torn = Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!);
    expect(torn).toBeGreaterThan(0);
    expect(document.querySelector('[data-kb-ac-roll]')).toBeNull();
    expect(piece.querySelector<HTMLElement>('.dw-ac-body')!.style.clipPath).toMatch(/^path\(/u);
    up(piece);
    await pass(500);
    expect((m.save.mock.calls[0]![1] as { stuck: Record<string, [number, number, number][]> }).stuck['0']![0]![2]).toBe(6);
    /* The same hold again, with no new pick, goes nowhere; a new pick carries on. */
    const after = stuckOnPage()[0];
    down(piece, torn + 3, 2);
    await pass(200);
    move(piece, torn + 20, 2);
    await pass(200);
    expect(stuckOnPage()[0]).toBe(after);
    up(piece, 2);
    await pass(500);
    /* A new pick: the hand holds still at the torn end until the pick is up (moving past the slop first would be a peek), then pulls. */
    down(piece, torn + 3, 2);
    await pass(PICK + 20);
    for (let i = 0; i < 10; i++) { move(piece, Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12, 2); await pass(16); }
    expect(Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!)).toBeGreaterThan(torn + 5);
    up(piece, 2);
  });

  test('a saved state with drops reaches the pieces: an unroll back from a waiting roll stops at the drop, not at the strip\'s end', async () => {
    vi.useFakeTimers();
    const body = { author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')] };
    for (const [drops, from] of [[{ '0': [0.2] }, 0.2], [undefined, 0]] as const) {
      document.body.innerHTML = '';
      mount({ ...body, states: { k1: savedOf({ peeled: [], stuck: { '0': [[0.6, 1, 3]] }, ...(drops ? { drops } : {}) }) } });
      const piece = pieces()[0]!;
      const w = wide(piece);
      expect(w).toBeGreaterThan(50);
      down(piece, 0.6 * w + 3);
      await pass(50);
      move(piece, 0);
      await pass(4000);
      const start = Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!);
      expect(start / w).toBeCloseTo(from, 1);
      up(piece);
    }
  });

  test('a tear\'s save carries the drop where the roll fell, keyed by its place, and the card accepts it', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')] });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(PICK + 20);
    move(piece, wide(piece) - 4);
    await pass(3000);
    up(piece);
    await pass(500);
    const state = m.save.mock.calls[0]![1] as { stuck: Record<string, unknown>; drops?: Record<string, number[]> };
    expect(state.drops?.['0']?.length).toBeGreaterThan(0);
    expect(Object.keys(state.drops!).every((k) => k in state.stuck)).toBe(true);
    expect(autocorrect.validateState!(state).ok).toBe(true);
  });

  test('a half-peeled strip unrolled back whole saves an empty state, which the card accepts: it is the play as it landed', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')], states: { k1: savedOf({ peeled: [], stuck: { '0': [[0.5, 1, 3]] } }) } });
    const piece = pieces()[0]!;
    down(piece, 0.5 * wide(piece) + 3);
    await pass(50);
    move(piece, 0);
    await pass(4000);
    up(piece);
    await pass(500);
    expect(m.save).toHaveBeenCalledTimes(1);
    const state = m.save.mock.calls[0]![1];
    expect(state).toEqual({ peeled: [] });
    expect(autocorrect.validateState!(state).ok).toBe(true);
  });

  const rafSteps = () => vi.spyOn(globalThis, 'requestAnimationFrame');
  const stepsOf = (spy: ReturnType<typeof rafSteps>) => spy.mock.calls.filter(([cb]) => (cb as { name?: string }).name === 'step').length;

  test('a finished piece unmounts under a held pointer: the hand lets go, the next press works, and the loop stops', async () => {
    vi.useFakeTimers();
    phone = 40;
    mount({ author: true, body: 'Mario' });
    expect(pieces()).toHaveLength(2);
    const first = pieces()[0]!;
    down(first, 3);
    await pass(PICK + 20);
    for (let i = 0; i < 60; i++) { move(first, Math.min(49, 12 + i * 1.44)); await pass(16); }
    expect(pieces()).toHaveLength(1);
    const spy = rafSteps();
    await pass(600);
    expect(stepsOf(spy)).toBe(0);
    /* The line break left a peel line, where no pick is needed: the press is taken at once (not prevented-not, i.e. prevented). */
    expect(down(pieces()[0]!, 3, 2)).toBe(false);
    await pass(200);
    expect(stepsOf(spy)).toBeGreaterThan(0);
  });

  test('while the fold shows the body\'s paper is hidden, and letting go or a resize that lays the line out again brings it back', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    const body = () => piece.querySelector<HTMLElement>('.dw-ac-body')!;
    expect(body().style.visibility).toBe('');
    down(piece, 3);
    await pass(200);
    expect(piece.querySelector('[data-kb-ac-fold]')).not.toBeNull();
    expect(body().style.visibility).toBe('hidden');
    fireEvent.pointerUp(window, { pointerId: 1 });
    await pass(50);
    expect(piece.querySelector('[data-kb-ac-fold]')).toBeNull();
    expect(body().style.visibility).toBe('');
    down(piece, 3, 2);
    await pass(200);
    expect(body().style.visibility).toBe('hidden');
    const widthOf = () => Number(/-(\d+(?:\.\d+)?)$/u.exec(pieces()[0]!.getAttribute('data-kb-ac-stuck') ?? '')?.[1]);
    /* A resize mid-pick lays the line out again at its new width, and the pick in hand is let go: the fold goes and the paper is back, at the new width. */
    grow = 2;
    resize();
    await pass(50);
    expect(widthOf()).toBe(100);
    expect(document.querySelector('[data-kb-ac-fold]')).toBeNull();
    expect(body().style.visibility).toBe('');
    fireEvent.pointerUp(window, { pointerId: 2 });
    await pass(50);
    expect(body().style.visibility).toBe('');
  });

  test('a fold whose paint fails leaves the paper showing and its canvas cleared', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    const body = () => piece.querySelector<HTMLElement>('.dw-ac-body')!;
    paintFails = true;
    clears.length = 0;
    down(piece, 3);
    await pass(200);
    expect(clears).toContain('threw');
    expect(body().style.visibility).toBe('');
    /* The last thing done to the fold's canvas is the clear, after the failure. */
    expect(clears.at(-1)).toBe('clear');
    expect(clears.lastIndexOf('clear')).toBeGreaterThan(clears.lastIndexOf('threw'));
  });

  test('a pointerup or pointercancel anywhere in the window lets a held hand go', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(200);
    expect(document.querySelector('[data-kb-ac-fold]')).not.toBeNull();
    expect(document.querySelector('.dw-ac-corner')).toBeNull();
    fireEvent.pointerUp(window, { pointerId: 1 });
    await pass(50);
    expect(document.querySelector('[data-kb-ac-fold]')).toBeNull();
    down(piece, 3, 2);
    await pass(200);
    expect(document.querySelector('[data-kb-ac-fold]')).not.toBeNull();
    expect(document.querySelector('.dw-ac-corner')).toBeNull();
    fireEvent.pointerCancel(window, { pointerId: 2 });
    await pass(50);
    expect(document.querySelector('[data-kb-ac-fold]')).toBeNull();
  });

  test('the window stops listening once the held hand is let go', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    down(pieces()[0]!, 3);
    await pass(200);
    const ups = added.mock.calls.filter(([t]) => t === 'pointerup').length;
    expect(ups).toBe(1);
    fireEvent.pointerUp(window, { pointerId: 1 });
    await pass(50);
    expect(removed.mock.calls.filter(([t]) => t === 'pointerup' || t === 'pointercancel').length).toBe(2);
  });

  test('a peek held still lets the loop rest, and a move wakes it', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    move(piece, 30);
    await pass(100);
    const spy = rafSteps();
    await pass(500);
    expect(stepsOf(spy)).toBe(0);
    move(piece, 40);
    await pass(40);
    expect(stepsOf(spy)).toBeGreaterThan(0);
    expect(Number.parseFloat(document.querySelector<HTMLElement>('.dw-ac-flap')!.style.width)).toBeCloseTo(40, 0);
  });

  test('pointer events land only on the tape still stuck and the grip at its ends: the peeled part leaves the post\'s link alone', () => {
    mount({ body: 'Mario [url=https://x.example]a link[/url] now', plays: [playOf(1, 'mario', 'Luigi')], states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.5, 1, 3]] } }) } });
    const piece = pieces()[0]!;
    const w = wide(piece);
    expect(css).not.toMatch(/\.dw-ac-piece\[data-kb-ac-hand\]\s*\{[^}]*pointer-events:\s*auto/u);
    expect(css).toMatch(/\.dw-ac-hit\s*\{[^}]*pointer-events:\s*auto/u);
    const hits = [...piece.querySelectorAll<HTMLElement>('.dw-ac-hit')];
    expect(hits).toHaveLength(1);
    const left = Number.parseFloat(hits[0]!.style.left), right = left + Number.parseFloat(hits[0]!.style.width);
    expect(left).toBeGreaterThan(5);
    expect(left).toBeLessThanOrEqual(w / 2);
    expect(left).toBeGreaterThanOrEqual(w / 2 - 20);
    expect(right).toBeCloseTo(w, 0);
    const link = document.querySelector('a')!;
    expect(fireEvent.click(link)).toBe(true);
  });

  test('a press that is not taken (covered, or a second pointer) is not prevented, a covered one still says its line, and an author\'s press away from an end peeks', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario Kart', plays: [playOf(1, 'mario kart', 'Wii Sports'), playOf(2, 'mario', 'Luigi')] });
    const under = pieces().find((p) => p.getAttribute('data-kb-ac-piece') === 'k1:0')!;
    expect(down(under, 3)).toBe(true);
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('Another strip is stuck over this one. That one comes off first.');
    up(under);
    document.body.innerHTML = '';
    mount({ author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')] });
    const wideOne = pieces()[0]!;
    /* An author's press away from an end on an open piece peeks, so it is taken (prevented); a second pointer while one is in hand is not. */
    expect(down(wideOne, wide(wideOne) / 2, 2)).toBe(false);
    expect(down(wideOne, 3, 3)).toBe(true);
  });

  test('a peel in hand redoes only the strip in hand, not every strip on the post, and the Lens is not told every frame', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: Array.from({ length: 50 }, () => 'Mario').join(' ') });
    expect(pieces()).toHaveLength(50);
    const told = m.views.length;
    pieceWork.mockClear();
    const spy = rafSteps();
    await hold(buttons()[0]!, PICK + 900);
    const frames = stepsOf(spy);
    expect(frames).toBeGreaterThan(40);
    expect(pieceWork.mock.calls.length / frames).toBeLessThan(3);
    expect(m.views.length - told).toBeLessThan(5);
    letGo(buttons()[0]!);
    await pass(100);
    expect(last(m).progress).toBeGreaterThan(0);
  });

  test('a saved stuck state from a desktop width loads at a phone width with the same shares stuck', () => {
    const body = 'Mario';
    const states = { k1: savedOf({ peeled: [], stuck: { 0: [[0.25, 0.9, 4]] } }) };
    const share = () => {
      const widths = pieces().map(wide);
      const stuck = pieces().flatMap((p) => (p.getAttribute('data-kb-ac-stuck') ?? '').split(',').filter(Boolean).map((r) => r.split('-').map(Number) as [number, number]));
      return { total: widths.reduce((a, b) => a + b, 0), stuck: stuck.reduce((a, [lo, hi]) => a + hi - lo, 0), lines: widths.length };
    };
    const desk = mount({ body, states });
    const d = share();
    desk.unmount();
    document.body.innerHTML = '';
    phone = 40;
    try {
      mount({ body, states });
      const p = share();
      expect(d.lines).toBe(1);
      expect(p.lines).toBe(2);
      expect(d.stuck / d.total).toBeCloseTo(0.65, 2);
      expect(p.stuck / p.total).toBeCloseTo(0.65, 2);
    } finally {
      phone = null;
    }
  });

  test('the pieces take no selection, no long-press menu, and leave the vertical pan to the page', () => {
    expect(css).toMatch(/\.dw-ac-hit\s*\{[^}]*touch-action:\s*pan-y/u);
    expect(css).toMatch(/\.dw-ac-hit\s*\{[^}]*user-select:\s*none/u);
    expect(css).toMatch(/\.dw-ac-hit\s*\{[^}]*-webkit-touch-callout:\s*none/u);
  });

  test('a peel in hand redraws only its own pieces: the residue host is registered once and no film is built again', async () => {
    vi.useFakeTimers();
    /* A film is a canvas made in `buildFilm`; the stack says which. */
    let built = 0;
    const real = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) => { if (tag === 'canvas' && /buildFilm/u.test(new Error().stack ?? '')) built++; return real(tag, o); }) as never);
    mount({ author: true, body: 'Mario and Mario', states: { k1: savedOf({ peeled: [0] }) } });
    const registered = registrations.register.mock.calls.length;
    const left = registrations.unregister.mock.calls.length;
    expect(registered).toBeGreaterThan(0);
    const base = built;
    await hold(buttons()[0]!, PICK + 400);
    letGo(buttons()[0]!);
    await pass(1000);
    const mid = built;
    expect(mid).toBeGreaterThan(base);
    /* The roll waits at the peel line, so the same strip peels again with no pick: more of it is peeled, and nothing is made again. */
    const before = stuckOnPage()[0];
    await hold(buttons()[0]!, 500);
    await pass(500);
    expect(stuckOnPage()[0]).not.toBe(before);
    expect(registrations.register.mock.calls.length).toBe(registered);
    expect(registrations.unregister.mock.calls.length).toBe(left);
    /* The films of both strips were built once each: no more however many frames went by. */
    expect(built).toBe(mid);
    letGo(buttons()[0]!);
  });
});

describe('Autocorrect: the Lens', () => {
  test('for a reader it says how many strips are peeled, with the reader\'s ends and no edge', () => {
    const m = mount({ states: { k1: savedOf({ peeled: [1] }) } });
    const view = last(m);
    expect(view.state).toBe('3 strips, 1 peeled');
    expect(view.ends).toBe(LENS.readerEnds);
    expect(view.ends).toBe('Lift a strip by one end to read under it; it lays back down. Only the post\'s author can peel strips off for good.');
    expect(view.progress).toBeNull();
    expect(view.yours).toBe(true);
    expect(view.notes.k1).toBe('“mario” → “Luigi”, 3 places');
    expect(viewProblems(view, { holds: false, covers: false })).toEqual([]);
  });

  test('for the author with a half peel saved it says so, with the author\'s ends and the share peeled', () => {
    const m = mount({ author: true, states: { k1: savedOf({ peeled: [1], stuck: { 0: [[0.5, 1, 1]] } }) } });
    const view = last(m);
    expect(view.state).toBe('3 strips, 1 peeled, 1 started');
    expect(view.ends).toBe(LENS.authorEnds);
    expect(view.progress).toBeCloseTo((1 + 0.5 + 0) / 3);
    expect(viewProblems(view, { holds: false, covers: false })).toEqual([]);
  });

  test('a stacked play adds its layer to its note, and a post without the phrase says so', () => {
    const m = mount({ body: 'a big cats day', plays: [playOf(1, 'big cats', 'tiny dogs'), playOf(2, 'cats', 'kittens')] });
    expect(last(m).notes).toEqual({ k1: '“big cats” → “tiny dogs”, 1 place, layer 1 of 2', k2: '“cats” → “kittens”, 1 place, layer 2 of 2' });
    const none = mount({ body: 'nothing here' });
    expect(last(none).state).toBe('Phrase not in this version');
  });
});

describe('Autocorrect: review fixes', () => {
  test('plays on disjoint phrases get no layer note', () => {
    const m = mount({ body: 'Mario met Zelda', plays: [playOf(1, 'mario', 'Luigi'), playOf(2, 'zelda', 'Link')] });
    expect(last(m).notes.k1).not.toMatch(/layer/u);
    expect(last(m).notes.k2).not.toMatch(/layer/u);
  });

  test('the author\'s progress is the share of all strips\' length peeled, not of their count', () => {
    const m = mount({ author: true, body: 'Mario met Princess Peach', plays: [playOf(1, 'mario', 'Luigi'), playOf(2, 'princess peach', 'Toad')], states: { k1: savedOf({ peeled: [0] }) } });
    expect(last(m).progress).toBeCloseTo(5 / 19);
    const half = mount({ author: true, body: 'Mario met Princess Peach', plays: [playOf(1, 'mario', 'Luigi'), playOf(2, 'princess peach', 'Toad')], states: { k2: savedOf({ peeled: [], stuck: { 0: [[0.5, 1, 1]] } }) } });
    expect(last(half).progress).toBeCloseTo(7 / 19);
  });

  test('a buried strip\'s anchor is hidden from a quote until it is exposed', () => {
    mount({ body: 'Mario Kart', plays: [playOf(1, 'mario kart', 'Wii Sports'), playOf(2, 'mario', 'Luigi')] });
    const marks = Object.fromEntries(anchors().map((a) => [a.getAttribute('data-kb-ac-anchor'), a.getAttribute('data-kb-quotable')]));
    expect(marks).toEqual({ 'k1:0': 'hidden', 'k2:0': 'shown' });
    const article = document.createElement('article');
    article.className = 'kb-act';
    article.dataset.kbSeq = '3';
    article.append(...document.body.children);
    document.body.append(article);
    const body = article.querySelector('.kb-bb')!;
    const r = document.createRange();
    r.setStart(body, 0);
    r.setEnd(body, body.childNodes.length);
    expect(readRange(r)?.text).toBe('Luigi');
  });

  test('a residue host that leaves view releases its pixels, and draws fresh on return', () => {
    const watched: { cb: IntersectionObserverCallback; seen: Set<Element> }[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      readonly e = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>() };
      constructor(cb: IntersectionObserverCallback) { this.e.cb = cb; watched.push(this.e); }
      observe(el: Element) { this.e.seen.add(el); }
      unobserve(el: Element) { this.e.seen.delete(el); }
      disconnect() { this.e.seen.clear(); }
      takeRecords() { return []; }
    });
    const see = (el: Element, isIntersecting: boolean) => act(() => { for (const o of watched) if (o.seen.has(el)) o.cb([{ target: el, isIntersecting } as IntersectionObserverEntry], o as unknown as IntersectionObserver); });
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [0] }) } });
    const cv = document.querySelector<HTMLCanvasElement>('.dw-ac-residue')!;
    expect(cv.width).toBeGreaterThan(0);
    see(cv, true);
    see(cv, false);
    expect([cv.width, cv.height]).toEqual([0, 0]);
  });

  test('a new array of equal plays does not measure again', () => {
    const m = mount({ body: 'Mario and Mario' });
    const n = measures.mock.calls.length;
    m.rerender();
    expect(measures.mock.calls.length).toBe(n);
  });

  test('a peel that landed in the saved state is no longer on its way: a later state without it brings the strip back', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario and Mario' });
    await hold(buttons()[0]!, PICK + 250);
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(buttons()).toHaveLength(1);
    m.setStates({ k1: savedOf({ peeled: [0] }) });
    m.setStates({ k1: savedOf({ peeled: [] }) });
    expect(buttons()).toHaveLength(2);
  });

  test('a play\'s moment measures once more when fonts are ready, with no observer', async () => {
    vi.stubGlobal('document', document);
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]), ready: Promise.resolve() } });
    try {
      mount({ body: 'Mario', moment: MOMENT });
      const n = measures.mock.calls.length;
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(measures.mock.calls.length).toBeGreaterThan(n);
      expect(resizes.some((r) => r.watching.size > 0)).toBe(true);
    } finally {
      delete (document as unknown as { fonts?: unknown }).fonts;
    }
  });
});

describe('Autocorrect and highlight-to-quote', () => {
  /** What selecting the whole post body would quote, with the render's container moved into the article a body lives in. */
  function quoted() {
    const article = document.createElement('article');
    article.className = 'kb-act';
    article.dataset.kbSeq = '3';
    article.append(...document.body.children);
    document.body.append(article);
    const body = article.querySelector('.kb-bb')!;
    const r = document.createRange();
    r.setStart(body, 0);
    r.setEnd(body, body.childNodes.length);
    return readRange(r)?.text;
  }

  test('a quote holds the replacement a taped strip shows, never the words under it, and never the room', () => {
    mount({ body: 'I said MARIO today' });
    expect(rooms()).toHaveLength(1);
    expect(quoted()).toBe('I said Luigi today');
  });

  test('a long replacement quotes whole', () => {
    mount({ body: 'I said MARIO today', plays: [playOf(1, 'mario', 'a replacement of more than twenty-eight characters')] });
    expect(quoted()).toBe('I said a replacement of more than twenty-eight characters today');
  });

  test('a peeled strip quotes the author\'s words again', () => {
    mount({ body: 'I said MARIO today', states: { k1: savedOf({ peeled: [0] }) } });
    expect(quoted()).toBe('I said MARIO today');
  });
});

describe('Autocorrect under another effect standing trail', () => {
  /* A plain wrap run, as a note under a phrase lays one: its words are drawn by a lower layer than the tape, and its trail stands at its end. */
  const standing = (end: number): readonly TextRun[] => [{
    start: 0, end, key: 'standing', z: -1, mode: 'wrap', stands: true,
    render: ({ text, key }) => <span key={key}>{text}</span>,
    trail: (key) => <span key={key} data-test-standing="">gap</span>,
  }];
  /* 'say mario now': the phrase lies at 4 to 9. */
  const BODY = 'say mario now';
  const parts = () => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-seg="4-9"]')];

  test.each([[6, 'inside'], [9, 'at the end of']])('a standing run ending %s, %s the strip, leaves one strip, one anchor at its start, and both parts covered', (end) => {
    const around = standing(end);
    mount({ body: BODY, around });
    expect(buttons()).toHaveLength(1);
    expect(pieces().length).toBeGreaterThan(0);
    const segs = parts();
    expect(segs.map((p) => p.textContent).join('')).toBe('mario');
    expect(segs).toHaveLength(end === 6 ? 2 : 1);
    for (const w of segs) {
      expect(w).toHaveAttribute('aria-hidden', 'true');
      expect(w).toHaveAttribute('data-kb-quotable', 'hidden');
    }
    /* The anchor stands before the strip's first words, not between the parts. */
    const [anchor] = anchors();
    expect(anchor!.compareDocumentPosition(segs[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const w of segs) expect(anchor!.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelectorAll('[data-test-standing]')).toHaveLength(1);
  });

  test('the room of the strip is drawn once, before the standing trail at the same end', () => {
    mount({ body: BODY, around: standing(9) });
    expect(rooms()).toHaveLength(1);
    const room = rooms()[0]!;
    const gap = document.querySelector('[data-test-standing]')!;
    expect(room.compareDocumentPosition(gap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('a standing run inside the strip puts the room after both parts, once', () => {
    mount({ body: BODY, around: standing(6) });
    expect(rooms()).toHaveLength(1);
    const [first, second] = parts();
    const gap = document.querySelector('[data-test-standing]')!;
    expect(first!.compareDocumentPosition(gap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(gap.compareDocumentPosition(second!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(second!.compareDocumentPosition(rooms()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('the strip is measured as one: the tape is laid as it is with no standing run', () => {
    const laid = () => pieces().map((p) => [p.getAttribute('data-kb-ac-piece'), p.getAttribute('data-kb-ac-line'), p.style.cssText]);
    const withRun = mount({ body: BODY, around: standing(6) });
    const a = laid();
    withRun.unmount();
    mount({ body: BODY });
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(laid());
  });
});

describe('Autocorrect: the glue and the buzz', () => {
  const down = (el: Element, x: number, id = 1) => fireEvent.pointerDown(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse', button: 0, isPrimary: true });
  const move = (el: Element, x: number) => fireEvent.pointerMove(el, { clientX: x, clientY: 5, pointerId: 1, pointerType: 'mouse' });
  const vibrate = vi.fn();
  beforeEach(() => { vibrate.mockReset(); Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate }); });
  afterEach(() => { delete (navigator as { vibrate?: unknown }).vibrate; });
  const status = () => document.querySelector('[data-kb-report]')!.textContent ?? '';

  test('a residue paint lays the tint at RESIDUE_TINT and the gloss at its own strength', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [0] }) } });
    await pass(100);
    expect(laid.slice(0, 2)).toEqual([RESIDUE_TINT.light, GLOSS_ALPHA.light]);
  });

  test('on the dark board the tint and the gloss are laid at the dark board\'s strengths', async () => {
    vi.useFakeTimers();
    boardOf.now = 'dark';
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [0] }) } });
    await pass(100);
    expect(laid.slice(0, 2)).toEqual([0.3, 0.12]);
  });

  test('the gloss is a radial gradient at glossAt for the light, of the stated reach and stops, in the gloss color', async () => {
    vi.useFakeTimers();
    const seen: { light: { x: number; y: number }; size: { w: number; h: number } }[] = [];
    const real = await vi.importActual<typeof import('../../../../engine/ui/shine/loop.ts')>('../../../../engine/ui/shine/loop.ts');
    registrations.register.mockImplementation(((host, cv, size, density, draw, options) => real.register(host, cv, size, density, (frame) => { seen.push({ light: frame.light, size }); return draw(frame); }, options)) as typeof real.register);
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [0] }) } });
    await pass(100);
    expect(radials.length).toBeGreaterThan(0);
    const g = radials[0]!;
    const { light, size } = seen[0]!;
    const at = glossAt(light as never, size);
    const ink = residueInk({ lo: 0.55, hi: 1, board: 'light', bright: false }, light as never);
    const sx = g.args[5]! / GLOSS_RADIUS;
    const [r, gr, b] = [1, 3, 5].map((i) => parseInt(ink.gloss.slice(i, i + 2), 16));
    /* The test's one piece sits at the post's origin, so its film pixels are the post's at the film's scale. */
    expect(g.args[0]).toBeCloseTo(at.x * sx, 6);
    expect(g.args[1]).toBeCloseTo(at.y * sx, 6);
    expect(sx).toBe(2);
    expect(g.args[2]).toBe(0);
    expect(g.args[0]).toBe(g.args[3]);
    expect(g.args[1]).toBe(g.args[4]);
    expect(g.stops).toEqual([[0, `rgba(${r},${gr},${b},0.9)`], [0.38, `rgba(${r},${gr},${b},0.22)`], [0.72, `rgba(${r},${gr},${b},0)`]]);
  });

  test('a held pick buzzes the author\'s phone once', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(PICK / 2);
    expect(vibrate).not.toHaveBeenCalled();
    await pass(PICK / 2 + 200);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith([10, 40, 10]);
    await pass(500);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  test('a drag into a peek never buzzes', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 3);
    move(piece, 40);
    await pass(PICK + 500);
    expect(vibrate).not.toHaveBeenCalled();
  });

  test('a device that refuses to vibrate does not stop the pick', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    vibrate.mockImplementation(() => { throw new Error('not allowed'); });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(PICK + 100);
    expect(vibrate).toHaveBeenCalledTimes(1);
    const before = Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!);
    for (let i = 0; i < 20; i++) { move(piece, Math.min(wide(piece) - 3, Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12)); await pass(16); }
    expect(Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!)).toBeGreaterThan(before);
  });

  test('a key pick says so in the status region and does not buzz', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    expect(status()).not.toContain('Picked.');
    await hold(buttons()[0]!, PICK + 100);
    expect(status()).toBe('Picked. Keep holding to peel.');
    expect(vibrate).not.toHaveBeenCalled();
    letGo(buttons()[0]!);
  });

  test('a pointer pick does not say the key pick\'s words', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    down(pieces()[0]!, 3);
    await pass(PICK + 100);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(status()).not.toContain('Picked.');
  });

  test('a key press that begins nothing and is never released (no key-up, no blur) does not silence the next pointer pick or make it say its words', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    /* A key-down while a pointer hand is held begins nothing, and its key-up may never come (its strip is gone). */
    down(piece, 3);
    fireEvent.keyDown(buttons()[0]!, { key: 'Enter' });
    fireEvent.pointerUp(window, { pointerId: 1 });
    await pass(100);
    vibrate.mockClear();
    down(pieces()[0]!, 3, 2);
    await pass(PICK + 100);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith([10, 40, 10]);
    expect(status()).not.toContain('Picked.');
  });

  test('with no vibrate on the device a pointer pick still completes', async () => {
    vi.useFakeTimers();
    delete (navigator as { vibrate?: unknown }).vibrate;
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(PICK + 100);
    const before = Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!);
    for (let i = 0; i < 20; i++) { move(piece, Math.min(wide(piece) - 3, Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12)); await pass(16); }
    expect(Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!)).toBeGreaterThan(before);
  });
});

describe('Autocorrect: the plain form', () => {
  const ran = (o: Options) => { const runs = { now: [] as readonly TextRun[] }; mount({ body: 'mario and mario', ...o, runs }); return runs.now; };
  const formed = (rs: readonly TextRun[]) => rs.filter((r) => r.plain);

  test('each run of a strip still stuck prints the replacement in brackets, in reverse video', () => {
    const rs = formed(ran({}));
    expect(rs.map((r) => [r.start, r.end, r.plain])).toEqual([[0, 5, { text: '[Luigi]', ink: 'inverse' }], [10, 15, { text: '[Luigi]', ink: 'inverse' }]]);
  });
  test('a strip the author peeled whole carries none, and the strip still stuck keeps its own', () => {
    const rs = formed(ran({ states: { k1: savedOf({ peeled: [0] }) } }));
    expect(rs.map((r) => r.start)).toEqual([10]);
  });
  test('a strip peeled half still prints its replacement', () => {
    const rs = formed(ran({ states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.25, 0.75, 0]] } }) } }));
    expect(rs.map((r) => r.start)).toEqual([0, 10]);
  });
  test('every strip peeled: no run carries a form', () => {
    expect(formed(ran({ states: { k1: savedOf({ peeled: [0, 1] }) } }))).toEqual([]);
  });
  test('a strip cut by another prints its replacement once, in its first run', () => {
    const rs = ran({ body: 'big mario cat', plays: [playOf(1, 'big mario cat', 'Wario'), playOf(2, 'mario', 'Luigi')] });
    expect(formed(rs).map((r) => r.plain!.text)).toEqual(['[Wario]', '[Luigi]', '']);
  });
  test('a lower strip that starts under a higher one still prints its replacement once, where it first shows', () => {
    const rs = ran({ body: 'big mario cat', plays: [playOf(1, 'mario cat', 'Wario'), playOf(2, 'big mario', 'Luigi')] });
    expect(formed(rs).map((r) => r.plain!.text)).toEqual(['[Luigi]', '', '[Wario]']);
  });
  test('redrawn: no tape, no pieces, no residue, no room and no anchors are drawn, and the runs still carry their forms', () => {
    const runs = { now: [] as readonly TextRun[] };
    mount({ body: 'mario and mario', redrawn: true, runs, states: { k1: savedOf({ peeled: [0] }) } });
    expect(document.querySelector('.dw-ac-tape')).toBeNull();
    expect(pieces()).toEqual([]);
    expect(anchors()).toEqual([]);
    expect(rooms()).toEqual([]);
    expect(document.querySelector('canvas')).toBeNull();
    expect(formed(runs.now).map((r) => r.start)).toEqual([10]);
    expect(document.querySelector('[data-kb-ac-seg]')).not.toBeNull();
  });
  test('redrawn: nothing is measured', () => {
    mount({ body: 'mario and mario', redrawn: true });
    expect(measures).not.toHaveBeenCalled();
  });
  test('released from a redrawing card, the tape is measured and drawn again, with no resize', () => {
    const m = mount({ body: 'mario and mario', redrawn: true });
    expect(pieces()).toEqual([]);
    m.redraw(false);
    expect(pieces().length).toBeGreaterThan(0);
    expect(anchors().length).toBeGreaterThan(0);
  });
  test('not redrawn, the tape draws as before', () => {
    mount({ body: 'mario and mario' });
    expect(document.querySelector('.dw-ac-tape')).not.toBeNull();
    expect(anchors().length).toBeGreaterThan(0);
  });
});

describe('Autocorrect: the sounds', () => {
  const down = (el: Element, x: number, id = 1) => fireEvent.pointerDown(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse', button: 0, isPrimary: true });
  const move = (el: Element, x: number, id = 1) => fireEvent.pointerMove(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse' });
  const up = (el: Element, id = 1) => fireEvent.pointerUp(el, { pointerId: id, pointerType: 'mouse' });
  const played = (key: string) => sounds.now.play.mock.calls.filter((c) => c[0] === key);
  const loopsOf = (key: string) => sounds.handles.filter((h) => h.key === key);
  /* A reader's hand pulls the strip steadily out for `frames` frames. */
  const pull = async (piece: HTMLElement, frames: number, step: number) => {
    down(piece, 2);
    for (let i = 1; i <= frames; i++) { move(piece, 2 + i * step); await pass(16); }
  };

  test('a press with no move plays the pick-up at once, not on the let-go', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    await pass(16);
    expect(played('autocorrect.peek-start')).toHaveLength(1);
    up(piece);
    await pass(1000);
    expect(played('autocorrect.peek-start')).toHaveLength(1);
    expect(['autocorrect.peek-fast-1', 'autocorrect.peek-fast-2'].flatMap((k) => played(k))).toHaveLength(0);
  });

  test('a reader\'s slow drag plays the pick-up once, and starts the peek loop and holds it', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    await pull(piece, 24, 1.2);
    const starts = ['autocorrect.peek-fast-1', 'autocorrect.peek-fast-2'].flatMap((k) => played(k));
    expect(starts).toHaveLength(0);
    expect(played('autocorrect.peek-start')).toHaveLength(1);
    expect(played('autocorrect.peek-start')[0]![1]).toEqual({ group: 'autocorrect', voices: 2 });
    const peeks = loopsOf('autocorrect.peek');
    expect(peeks).toHaveLength(1);
    expect(peeks[0]!.id).toMatch(/^autocorrect:.+:peek$/u);
    expect(peeks[0]!.group).toBeUndefined();
    expect(peeks[0]!.setGain.mock.calls.at(-1)![0]).toBeGreaterThan(0);
    up(piece);
  });

  test('pointer moves 50 ms apart are read at their own pace: a slow drag plays no start sound', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    for (let i = 1; i <= 8; i++) { move(piece, 2 + i * 8); await pass(50); }
    expect(played('autocorrect.peek-fast-1')).toHaveLength(0);
    expect(played('autocorrect.peek-fast-2')).toHaveLength(0);
    up(piece);
  });

  test('pointer moves 150 ms apart are still read as a slow drag', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    await pass(16);
    for (let i = 1; i <= 6; i++) { move(piece, 2 + i * 8); await pass(150); }
    expect(played('autocorrect.peek-fast-1')).toHaveLength(0);
    expect(played('autocorrect.peek-fast-2')).toHaveLength(0);
    up(piece);
  });

  test('a pause of a second mid-drag, then a slow move, does not jump the peek loop to full gain', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    await pull(piece, 24, 1.2);
    const h = loopsOf('autocorrect.peek')[0]!;
    await pass(1000);
    expect(h.setGain.mock.calls.at(-1)![0]).toBe(0);
    move(piece, 2 + 24 * 1.2 + 2);
    await pass(20);
    const gain = h.setGain.mock.calls.at(-1)![0] as number;
    /* 2 px read over at most one moving frame (MOVE_MS, 33 ms) is about 60 px/s, a fifth of full: well under the full gain a quick pull reaches. */
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThan(0.3);
    expect(['autocorrect.peek-fast-1', 'autocorrect.peek-fast-2'].flatMap((k) => played(k))).toHaveLength(0);
    up(piece);
  });

  test('a press held still before a quick drag plays a fast take: the rest is not read as the drag\'s time', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 2);
    await pass(300);
    for (let i = 1; i <= 3; i++) { move(piece, 2 + i * 15); await pass(16); }
    expect(['autocorrect.peek-fast-1', 'autocorrect.peek-fast-2'].flatMap((k) => played(k))).toHaveLength(1);
    expect(played('autocorrect.peek-start')).toHaveLength(1);
    up(piece);
  });

  test('a slow drag that turns quick plays a fast take as it speeds up, after the pick-up', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    await pull(piece, 24, 1.2);
    expect(played('autocorrect.peek-start')).toHaveLength(1);
    for (let i = 1; i <= 6; i++) { move(piece, 2 + 24 * 1.2 + i * 12); await pass(16); }
    expect(['autocorrect.peek-fast-1', 'autocorrect.peek-fast-2'].flatMap((k) => played(k))).toHaveLength(1);
    up(piece);
  });

  test('a second fast peek, long after the first, plays a fast take again', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    const fast = () => ['autocorrect.peek-fast-1', 'autocorrect.peek-fast-2'].flatMap((k) => played(k));
    await pull(piece, 3, 30);
    up(piece);
    await pass(2000);
    expect(fast()).toHaveLength(1);
    await pull(piece, 3, 30);
    expect(fast()).toHaveLength(2);
    up(piece);
  });

  test('the author\'s pointer pick plays the pick sound once', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(PICK + 200);
    expect(played('autocorrect.pick')).toHaveLength(1);
    expect(played('autocorrect.pick')[0]![1]).toEqual({ group: 'autocorrect', voices: 2 });
    up(piece);
  });

  test('a pull past what the tape gives tears it and plays the tear', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario', plays: [playOf(1, 'mario', 'Mr. Mario Mario')] });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(PICK + 20);
    expect(played('autocorrect.tear')).toHaveLength(0);
    move(piece, wide(piece) - 4);
    await pass(3000);
    expect(played('autocorrect.tear')).toHaveLength(1);
    expect(played('autocorrect.tear')[0]![1]).toEqual({ group: 'autocorrect', voices: 2 });
    expect(played('autocorrect.pop'), 'a torn roll falls with the tear\'s sound, not the pop').toHaveLength(0);
    up(piece);
  });

  test('the author\'s hold at an end sounds the corner loop while the corner lifts, and lets it go once the pick is up', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    down(piece, 3);
    await pass(100);
    expect(loopsOf('autocorrect.corner'), 'nothing before the corner shows').toHaveLength(0);
    await pass(400);
    const corner = loopsOf('autocorrect.corner');
    expect(corner).toHaveLength(1);
    expect(corner[0]!.id).toMatch(/^autocorrect:.+:corner$/u);
    expect(corner[0]!.setGain.mock.calls.at(-1)![0]).toBeGreaterThan(0.5);
    await pass(PICK + 1500);
    expect(played('autocorrect.pick')).toHaveLength(1);
    expect(corner[0]!.setGain.mock.calls.at(-1)![0]).toBe(0);
    up(piece);
  });

  test('a strip peeled to its end plays the pop once, as its roll falls off', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    await hold(buttons()[0]!, through(wide(pieces()[0]!)));
    expect(played('autocorrect.pop')).toHaveLength(1);
    expect(played('autocorrect.pop')[0]![1]).toEqual({ group: 'autocorrect', voices: 2 });
    expect(played('autocorrect.tear')).toHaveLength(0);
    letGo(buttons()[0]!);
  });

  test('a key pick plays the pick sound and still says so', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario' });
    await hold(buttons()[0]!, PICK + 100);
    expect(played('autocorrect.pick')).toHaveLength(1);
    expect(document.querySelector('[data-kb-report]')!.textContent).toBe('Picked. Keep holding to peel.');
    letGo(buttons()[0]!);
  });

  test('a post nobody touches starts no loop and plays nothing', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    await pass(3000);
    expect(sounds.now.loop).not.toHaveBeenCalled();
    expect(sounds.now.play).not.toHaveBeenCalled();
  });

  test('a held hand goes silent at once, and the loop is stopped once IDLE_MS has passed with it', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    await pull(piece, 24, 1.2);
    const h = loopsOf('autocorrect.peek')[0]!;
    expect(h.stop).not.toHaveBeenCalled();
    /* A hand held still on the strip goes silent at once, and its loop is kept for a while. */
    await pass(200);
    expect(h.setGain.mock.calls.at(-1)![0]).toBe(0);
    expect(h.stop).not.toHaveBeenCalled();
    /* The hand lets go; the peek stays up, then lays itself down, and the loops fall silent. */
    up(piece);
    await pass(5000);
    expect(h.setGain.mock.calls.at(-1)![0]).toBe(0);
    expect(h.stop).toHaveBeenCalledWith(120);
    expect(h.stop).toHaveBeenCalledTimes(1);
  });

  test('a loop held at zero is stopped only after a full second, and a new move starts a fresh one', async () => {
    vi.useFakeTimers();
    mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    await pull(piece, 24, 1.2);
    up(piece);
    await pass(2400);
    const first = loopsOf('autocorrect.peek')[0]!;
    await pass(3000);
    expect(first.stop).toHaveBeenCalledTimes(1);
    await pull(piece, 24, 1.2);
    expect(loopsOf('autocorrect.peek').length).toBeGreaterThan(1);
    up(piece);
  });

  test('unmounting stops every loop the post started, at once', async () => {
    vi.useFakeTimers();
    const m = mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    await pull(piece, 24, 1.2);
    expect(sounds.handles.length).toBeGreaterThan(0);
    m.unmount();
    for (const h of sounds.handles) expect(h.stop).toHaveBeenCalledWith(0);
    const calls = sounds.handles.map((h) => h.stop.mock.calls.length);
    await pass(5000);
    expect(sounds.handles.map((h) => h.stop.mock.calls.length)).toEqual(calls);
  });
});

describe('Autocorrect: followed', () => {
  const down = (el: Element, x: number, id = 1) => fireEvent.pointerDown(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse', button: 0, isPrimary: true });
  const move = (el: Element, x: number, id = 1) => fireEvent.pointerMove(el, { clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse' });
  const up = (el: Element, id = 1) => fireEvent.pointerUp(el, { pointerId: id, pointerType: 'mouse' });

  test('mounting, and letting the strips be, follows nothing', async () => {
    vi.useFakeTimers();
    const followed = vi.fn();
    mount({ body: 'Mario', followed });
    await pass(3000);
    expect(followed).not.toHaveBeenCalled();
  });

  test('a reader\'s bare press or hover on a strip follows nothing; a pull that lifts it follows once, however many strips are lifted', async () => {
    vi.useFakeTimers();
    const followed = vi.fn();
    mount({ body: 'Mario and mario', followed });
    const piece = pieces()[0]!;
    move(piece, 2);
    down(piece, 2);
    await pass(100);
    expect(followed).not.toHaveBeenCalled();
    move(piece, 40);
    await pass(100);
    expect(followed).toHaveBeenCalledTimes(1);
    up(piece);
    await pass(5000);
    down(pieces()[1]!, 2);
    move(pieces()[1]!, 40);
    await pass(100);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a reader\'s held peek key follows once the strip is up, not at the key going down', async () => {
    vi.useFakeTimers();
    const followed = vi.fn();
    mount({ body: 'Mario', followed });
    fireEvent.keyDown(buttons()[0]!, { key: 'Enter' });
    expect(followed).not.toHaveBeenCalled();
    await pass(300);
    expect(followed).toHaveBeenCalledTimes(1);
    letGo(buttons()[0]!);
  });

  test('the author\'s unroll key follows nothing', async () => {
    vi.useFakeTimers();
    const followed = vi.fn();
    mount({ author: true, body: 'Mario', followed });
    fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
    await pass(500);
    fireEvent.keyUp(buttons()[0]!, { key: 'Backspace' });
    expect(followed).not.toHaveBeenCalled();
  });

  test('the author\'s peel key follows only once the pick is up', async () => {
    vi.useFakeTimers();
    const followed = vi.fn();
    mount({ author: true, body: 'Mario', followed });
    await hold(buttons()[0]!, PICK - 200);
    expect(followed).not.toHaveBeenCalled();
    await pass(400);
    expect(followed).toHaveBeenCalledTimes(1);
    letGo(buttons()[0]!);
  });

  test('the author\'s pointer pick held still past pickMs follows once; moving it before then lifts the strip and that follows', async () => {
    vi.useFakeTimers();
    const still = vi.fn();
    mount({ author: true, body: 'Mario', followed: still });
    down(pieces()[0]!, 2);
    await pass(PICK - 200);
    expect(still).not.toHaveBeenCalled();
    await pass(400);
    expect(still).toHaveBeenCalledTimes(1);
    up(pieces()[0]!);
    cleanup();
    const moved = vi.fn();
    mount({ author: true, body: 'Mario', followed: moved });
    down(pieces()[0]!, 2);
    await pass(100);
    expect(moved).not.toHaveBeenCalled();
    move(pieces()[0]!, 60);
    await pass(100);
    expect(moved).toHaveBeenCalledTimes(1);
    up(pieces()[0]!);
  });

  test('a moment follows nothing', async () => {
    vi.useFakeTimers();
    const followed = vi.fn();
    mount({ body: 'Mario', moment: { at: 1 }, followed });
    down(pieces()[0]!, 2);
    move(pieces()[0]!, 40);
    await pass(100);
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('the roll\'s start: the tail and the roll that grows under it', () => {
  /** A strip peeled from its own left end to `rolled` px (a saved peel line), its roll waiting there, and what the curl makes of it. */
  function waiting(rolled: (take: number) => number) {
    const probeView = mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.5, 1, 3]] } }) } });
    const piece = pieces()[0]!;
    const [w, h] = [wide(piece), Number.parseFloat(piece.style.height)];
    const seed = `${piece.getAttribute('data-kb-ac-piece')}:${piece.getAttribute('data-kb-ac-line')}`;
    const take = pickTake(foldEnd('a', 0, 0, w, h, seed), h, Infinity);
    probeView.unmount();
    cleanup();
    const px = rolled(take);
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[px / w, 1, 3]] } }) } });
    const roll = document.querySelector<HTMLElement>('[data-kb-ac-roll]')!;
    return { roll, take, px, curl: curlAt(px, take), tail: () => document.querySelector<HTMLCanvasElement>('[data-kb-ac-tail]') };
  }

  test('the cylinder is as wide as curlAt says, past the curl, and there is no tail', () => {
    const { roll, curl, tail } = waiting((take) => take + CURL + 6);
    expect(curl.diameter).toBeGreaterThan(0.6);
    expect(wide(roll)).toBeCloseTo(curl.diameter, 3);
    expect(roll).not.toHaveAttribute('data-kb-ac-bare');
    expect(tail()).toBeNull();
  });

  test('part way through the curl the roll has both its cylinder and a tail', () => {
    const { roll, curl, tail } = waiting((take) => take + CURL / 2);
    expect(curl.tail).toBeGreaterThan(0.4);
    expect(wide(roll)).toBeCloseTo(curl.diameter, 3);
    expect(tail()).not.toBeNull();
  });

  test('at the take there is no cylinder, a tail canvas, and the roll\'s element is still there', () => {
    const { roll, tail } = waiting((take) => take);
    expect(roll).toHaveAttribute('data-kb-ac-roll', 'waiting');
    expect(roll).toHaveAttribute('data-kb-ac-bare');
    expect(tail()).not.toBeNull();
    expect(tail()!.closest('[data-kb-ac-roll]')).toBe(roll);
    expect(css).toMatch(/\.dw-ac-tail\s*\{[^}]*pointer-events:\s*none/u);
  });

  test('a roll on a stretch shorter than the fold hands over as the pick left it: at the take its tail has all of the fold\'s shade and shadow', () => {
    const probeView = mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.5, 1, 3]] } }) } });
    const piece = pieces()[0]!;
    const [w, h] = [wide(piece), Number.parseFloat(piece.style.height)];
    const seed = `${piece.getAttribute('data-kb-ac-piece')}:${piece.getAttribute('data-kb-ac-line')}`;
    const take = pickTake(foldEnd('a', 0, 0, w, h, seed), h, Infinity);
    probeView.unmount();
    cleanup();
    /* A stretch of `room` px from the root, less than the fold plus what a pick keeps; its pick took all of it but KEEP, and the roll waits there. */
    const room = take + KEEP - 3;
    const took = pickTake(foldEnd('a', 0, 0, w, h, seed), h, room);
    expect(took).toBeLessThan(take);
    tails.mockClear();
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[took / w, room / w, 3]] } }) } });
    const painted = tails.mock.calls.at(-1)![2];
    expect(painted.rolled).toBeCloseTo(took, 1);
    expect(painted.curl.fold).toBeCloseTo(1, 6);
  });

  /* The same hand-over on the other side, and with a tear for the root: `cut` is how the root reads (0 a strip's own end, 2 a tear), and a tear's place is saved as a drop. */
  test.each([
    ['side b with a strip\'s own end', 'b', 0],
    ['side a with a tear root (cut 2)', 'a', 2],
    ['side b with a tear root (cut 2)', 'b', 2],
  ] as const)('a roll on a short stretch hands over at full fold on %s', (_name, side: 'a' | 'b', cut: 0 | 2) => {
    const probeView = mount({ body: 'Mario' });
    const piece = pieces()[0]!;
    const [w, h] = [wide(piece), Number.parseFloat(piece.style.height)];
    const seed = `${piece.getAttribute('data-kb-ac-piece')}:${piece.getAttribute('data-kb-ac-line')}`;
    probeView.unmount();
    cleanup();
    const root = cut === 2 ? (side === 'a' ? 0.2 : 0.8) * w : side === 'a' ? 0 : w;
    const edges = side === 'a' ? cut * 3 : cut;
    const take = pickTake(foldEnd(side, root, edges, w, h, seed), h, Infinity);
    const room = take + KEEP - 3;
    const took = pickTake(foldEnd(side, root, edges, w, h, seed), h, room);
    expect(took).toBeLessThan(take);
    /* The stretch lies `room` px from the root, the roll having taken `took` of it from the root's side and waiting at its edge. */
    const stuck = side === 'a' ? [[(root + took) / w, (root + room) / w, 3]] : [[(root - room) / w, (root - took) / w, 1]];
    tails.mockClear();
    mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: stuck }, ...(cut === 2 ? { drops: { 0: [root / w] } } : null) }) } });
    const painted = tails.mock.calls.at(-1)![2];
    expect(painted.side).toBe(side);
    expect(painted.edges).toBe(edges);
    expect(painted.rolled).toBeCloseTo(took, 1);
    expect(painted.curl.fold).toBeCloseTo(1, 6);
  });

  test('a render with nothing changed for the tail paints nothing: a waiting roll is painted on load and not again', () => {
    tails.mockClear();
    const m = mount({ body: 'Mario', states: { k1: savedOf({ peeled: [], stuck: { 0: [[0.3, 1, 3]] } }) } });
    expect(document.querySelector('[data-kb-ac-tail]')).not.toBeNull();
    expect(tails.mock.calls.length).toBeGreaterThan(0);
    tails.mockClear();
    m.rerender();
    m.rerender();
    expect(tails).not.toHaveBeenCalled();
  });

  test('a waiting tail is painted once and its faces are let go; the roll pressed on again paints with faces made anew', async () => {
    vi.useFakeTimers();
    const real = await vi.importActual<typeof import('./foldpaint.ts')>('./foldpaint.ts');
    const live: number[] = [];
    tails.mockImplementation((cv, faces, o) => { live.push(faces.top.width); return real.paintTail(cv, faces, o); });
    const m = mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    await pass(PICK + 200);
    fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
    await pass(100);
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
    expect(tails.mock.calls.length).toBeGreaterThan(0);
    /* Painted with faces that were alive, then let go: a waiting roll holds no piece-sized canvases. */
    const faces = tails.mock.calls.at(-1)![1];
    expect(live.at(-1)).toBeGreaterThan(0);
    expect(faces.top.width).toBe(0);
    expect(faces.scratch.width).toBe(0);
    expect(faces.unders.size).toBe(0);
    /* Pressing the roll down again is a hand on it: it paints, with faces made again. */
    tails.mockClear();
    live.length = 0;
    fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
    await pass(200);
    expect(tails.mock.calls.length).toBeGreaterThan(0);
    expect(live.every((n) => n > 0)).toBe(true);
    expect(tails.mock.calls.at(-1)![1]).not.toBe(faces);
    fireEvent.keyUp(buttons()[0]!, { key: 'Backspace' });
    m.unmount();
    tails.mockImplementation(real.paintTail);
  });

  test('a pick that ends with no tail lets its faces go: their canvases are emptied, not left to the collector', async () => {
    vi.useFakeTimers();
    folds.mockClear();
    const m = mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    await pass(PICK / 4);
    expect(folds.mock.calls.length).toBeGreaterThan(0);
    const faces = folds.mock.calls.at(-1)![1];
    expect(faces.top.width).toBeGreaterThan(0);
    fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
    await pass(PICK);
    expect(document.querySelector('[data-kb-ac-roll]')).toBeNull();
    expect(faces.top.width).toBe(0);
    expect(faces.scratch.width).toBe(0);
    m.unmount();
  });

  test('a waiting tail whose faces were let go is painted again, with live faces, when the box width changes', async () => {
    vi.useFakeTimers();
    const real = await vi.importActual<typeof import('./foldpaint.ts')>('./foldpaint.ts');
    const live: number[] = [];
    tails.mockImplementation((cv, faces, o) => { live.push(faces.top.width); return real.paintTail(cv, faces, o); });
    const m = mount({ author: true, body: 'Mario' });
    const piece = pieces()[0]!;
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    await pass(PICK + 200);
    fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
    await pass(100);
    const before = tails.mock.calls.at(-1)![1];
    expect(before.top.width).toBe(0);
    tails.mockClear();
    live.length = 0;
    const was = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: was === 2 ? 1 : 2 });
    try { m.rerender(); await pass(100); } finally { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: was }); }
    expect(tails.mock.calls.length).toBeGreaterThan(0);
    expect(live.every((n) => n > 0)).toBe(true);
    expect(tails.mock.calls.at(-1)![1]).not.toBe(before);
    m.unmount();
    tails.mockImplementation(real.paintTail);
  });

  test('the roll\'s element is there before the take, at it, and past the curl', () => {
    for (const at of [(t: number) => t * 0.5, (t: number) => t, (t: number) => t + CURL + 20]) {
      const { roll } = waiting(at);
      expect(roll).toHaveAttribute('data-kb-ac-roll', 'waiting');
      cleanup();
    }
  });
});

/* The true edge held to its lines: what a roll's element, its tail's canvas and the faces behind them are made of, and when each is made, painted and let go. */
describe('Autocorrect: the roll, its tail and its faces', () => {
  /** A replacement long enough that the piece is 298px by 20, so a stretch has room for a roll and its curl on either side. */
  const LONG = [playOf(1, 'mario', 'Mr. Mario Mario Mario Mario')];
  const W = 298;
  const saved = (stuck: readonly (readonly number[])[], more: Partial<Options> = {}) => mount({ author: true, body: 'Mario', plays: LONG, states: { k1: savedOf({ peeled: [], stuck: { 0: stuck } }) }, ...more });
  const geom = () => {
    const piece = pieces()[0]!;
    const [w, h] = [wide(piece), Number.parseFloat(piece.style.height)];
    return { piece, w, h, seed: `${piece.getAttribute('data-kb-ac-piece')}:${piece.getAttribute('data-kb-ac-line')}` };
  };
  const px = (n: number) => n / W;

  test('a roll past its curl is a cylinder set on its edge: its left is the edge less 0.72 of its width on side a and 0.28 on side b', () => {
    saved([[px(208), 1, 3]]);
    const roll = document.querySelector<HTMLElement>('[data-kb-ac-roll]')!;
    expect(roll).not.toHaveAttribute('data-kb-ac-bare');
    const d = wide(roll);
    expect(d).toBeGreaterThan(5);
    expect(Number.parseFloat(roll.style.left)).toBeCloseTo(208 - d * 0.72, 3);
    cleanup();
    saved([[0, px(90), 1]]);
    const b = document.querySelector<HTMLElement>('[data-kb-ac-roll]')!;
    expect(b).not.toHaveAttribute('data-kb-ac-bare');
    const e = wide(b);
    expect(e).toBeGreaterThan(5);
    expect(Number.parseFloat(b.style.left)).toBeCloseTo(90 - e * 0.28, 3);
  });

  test('a roll with no cylinder yet is bare, the attribute set to nothing', () => {
    saved([[px(10), 1, 3]]);
    expect(document.querySelector('[data-kb-ac-roll]')!.getAttribute('data-kb-ac-bare')).toBe('');
  });

  test('a tail\'s canvas lies over the whole piece, the roll\'s own left taken back and the fold\'s pad around it', () => {
    saved([[px(10), 1, 3]]);
    const roll = document.querySelector<HTMLElement>('[data-kb-ac-roll]')!;
    const tail = roll.querySelector<HTMLElement>('canvas.dw-ac-tail')!;
    expect(tail).not.toBeNull();
    const { w, h } = geom();
    expect(Number.parseFloat(tail.style.left)).toBeCloseTo(-Number.parseFloat(roll.style.left) - FOLD_PAD, 3);
    expect(Number.parseFloat(tail.style.top)).toBeCloseTo(1.5 - FOLD_PAD, 3);
    expect(Number.parseFloat(tail.style.width)).toBeCloseTo(w + 2 * FOLD_PAD, 3);
    expect(Number.parseFloat(tail.style.height)).toBeCloseTo(h + 2 * FOLD_PAD, 3);
  });

  /** The author's pick, taken and pulled on: the roll is live, the hand a few px ahead of its line, for `frames` frames. */
  const pulling = async (frames: number) => {
    const { piece } = geom();
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    await pass(PICK + 200);
    for (let i = 0; i < frames; i++) {
      fireEvent.pointerMove(piece, { clientX: Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12, clientY: 5, pointerId: 1, pointerType: 'mouse' });
      await pass(16);
    }
    return piece;
  };

  test('a roll in hand is live, and its faces are kept across the frames of the pull: one set, painted from again and again, never let go while the hand is on', async () => {
    vi.useFakeTimers();
    const m = mount({ author: true, body: 'Mario', plays: LONG });
    made.mockClear();
    tails.mockClear();
    const piece = await pulling(8);
    expect(document.querySelector('[data-kb-ac-roll="live"]')).not.toBeNull();
    expect(tails.mock.calls.length).toBeGreaterThan(3);
    const faces = tails.mock.calls.at(-1)![1];
    expect(tails.mock.calls.every((c) => c[1] === faces)).toBe(true);
    expect(made).toHaveBeenCalledTimes(1);
    expect(faces.top.width).toBeGreaterThan(0);
    expect(faces.scratch.width).toBeGreaterThan(0);
    fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
    await pass(100);
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
    expect(faces.top.width).toBe(0);
    m.unmount();
  });

  test('of two rolls only the one with a tail is painted a tail: the other, a plain cylinder, is not touched, and a hand on either keeps the faces', async () => {
    vi.useFakeTimers();
    /* What painting one tail alone does to the canvases' contexts: the same as painting it beside a roll that has none. */
    clears.length = 0;
    saved([[px(30), 1, 3]]).unmount();
    cleanup();
    const alone = [...clears];
    tails.mockClear();
    clears.length = 0;
    /* Side a's roll has taken 30px, short of its curl's end: a tail. Side b's has taken 120px: a cylinder and none. */
    const m = saved([[px(30), px(178), 4]]);
    const rolls = [...document.querySelectorAll<HTMLElement>('[data-kb-ac-roll]')];
    expect(rolls).toHaveLength(2);
    expect([...document.querySelectorAll('[data-kb-ac-tail]')].map((t) => t.getAttribute('data-kb-ac-tail'))).toEqual(['a']);
    expect(tails.mock.calls.map((c) => c[2].side)).toEqual(['a']);
    /* Nothing failed: a paint that fails clears the canvases it left, and this one cleared none. */
    expect(clears).not.toContain('threw');
    expect(clears).toEqual(alone);
    m.rerender();
    expect(tails).toHaveBeenCalledTimes(1);
    /* A hand on the roll with a tail, the other waiting: the faces stay with the hand. */
    tails.mockClear();
    fireEvent.keyDown(buttons()[0]!, { key: 'Backspace' });
    await pass(120);
    expect(document.querySelector('[data-kb-ac-roll="live"]')).not.toBeNull();
    expect(document.querySelector('[data-kb-ac-roll="waiting"]')).not.toBeNull();
    expect(tails.mock.calls.length).toBeGreaterThan(0);
    expect(tails.mock.calls.at(-1)![1].top.width).toBeGreaterThan(0);
    fireEvent.keyUp(buttons()[0]!, { key: 'Backspace' });
    m.unmount();
  });

  test('a post with no hand and no tail makes no faces at all, and a tail that goes makes none either', () => {
    made.mockClear();
    released.mockClear();
    mount({ body: 'Mario', plays: LONG });
    expect(made).not.toHaveBeenCalled();
    cleanup();
    const m = saved([[px(30), 1, 3]]);
    expect(made).toHaveBeenCalledTimes(1);
    const faces = tails.mock.calls.at(-1)![1];
    expect(faces.top.width).toBe(0);
    made.mockClear();
    /* The stretch is whole again: its roll and its tail are gone. The tail is painted once more on its way out, from the line as it stood; nothing is made for the gap it leaves. */
    m.setStates({});
    expect(document.querySelector('[data-kb-ac-roll]')).toBeNull();
    expect(made).toHaveBeenCalledTimes(1);
    m.unmount();
  });

  test('a pick\'s frames are all painted from one set of faces, kept from the first frame to the last, and a pick that leaves a tail makes no second set for it', async () => {
    vi.useFakeTimers();
    folds.mockClear();
    made.mockClear();
    const m = mount({ author: true, body: 'Mario', plays: LONG });
    const piece = pieces()[0]!;
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    for (let i = 0; i < 8; i++) await pass(80);
    expect(folds.mock.calls.length).toBeGreaterThan(3);
    const faces = folds.mock.calls[0]![1];
    expect(folds.mock.calls.every((c) => c[1] === faces)).toBe(true);
    expect(faces.top.width).toBeGreaterThan(0);
    expect(made).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) await pass(80);
    for (let i = 0; i < 6; i++) {
      fireEvent.pointerMove(piece, { clientX: Number.parseFloat(stuckOnPage()[0]!.split('-')[0]!) + 12, clientY: 5, pointerId: 1, pointerType: 'mouse' });
      await pass(16);
    }
    /* The pick became a roll with a tail: the pick's faces carry on, and none are made again. */
    expect(document.querySelector('[data-kb-ac-tail]')).not.toBeNull();
    expect(made).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
    await pass(100);
    expect(faces.top.width).toBe(0);
    m.unmount();
  });

  test('a pick at one end leaves the waiting tail at the other as it is painted, and keeps the faces for both while its hand is on', async () => {
    vi.useFakeTimers();
    const was = window.devicePixelRatio;
    try {
      const m = saved([[px(30), 1, 3]]);
      const { piece } = geom();
      tails.mockClear();
      fireEvent.pointerDown(piece, { clientX: W - 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
      for (let i = 0; i < 8; i++) await pass(80);
      expect(document.querySelector('[data-kb-ac-fold]')).not.toBeNull();
      /* The hand being on the piece is no reason to paint the tail again: nothing it is painted from has changed. */
      expect(tails).not.toHaveBeenCalled();
      /* Something it is painted from changes, and it is painted again from faces that are still there. */
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: was === 2 ? 1 : 2 });
      m.rerender();
      await pass(80);
      expect(tails.mock.calls.length).toBeGreaterThan(0);
      expect(tails.mock.calls.at(-1)![1].top.width).toBeGreaterThan(0);
      fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
      await pass(100);
      m.unmount();
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: was });
    }
  });

  describe('the marker\'s font', () => {
    const loaded = (check?: () => boolean) => {
      if (check) Object.defineProperty(document, 'fonts', { configurable: true, value: { check } });
      else delete (document as unknown as { fonts?: unknown }).fonts;
    };
    afterEach(() => loaded());

    test('a tail\'s faces are made for the font the page says it has, the name asked for as the card sets its words, and for a page that cannot say, as loaded', () => {
      loaded();
      saved([[px(30), 1, 3]]);
      expect(tails.mock.calls.at(-1)![1].spec.font).toBe(true);
      cleanup();
      const check = vi.fn(() => false);
      loaded(check);
      saved([[px(30), 1, 3]]);
      expect(check).toHaveBeenCalledWith('1em "Gochi Hand"');
      expect(tails.mock.calls.at(-1)![1].spec.font).toBe(false);
      cleanup();
      loaded(() => true);
      saved([[px(30), 1, 3]]);
      expect(tails.mock.calls.at(-1)![1].spec.font).toBe(true);
    });

    test('the tail is painted again, with faces made in the font, when the font arrives', () => {
      let there = false;
      loaded(() => there);
      const m = saved([[px(30), 1, 3]]);
      expect(tails.mock.calls.at(-1)![1].spec.font).toBe(false);
      tails.mockClear();
      m.rerender();
      expect(tails).not.toHaveBeenCalled();
      there = true;
      m.rerender();
      expect(tails).toHaveBeenCalledTimes(1);
      expect(tails.mock.calls[0]![1].spec.font).toBe(true);
    });
  });

  describe('what the tail is painted again for', () => {
    const settle = (m: ReturnType<typeof mount>, st: Record<string, EffectState>) => { tails.mockClear(); m.setStates(st); };
    const state = (stuck: readonly (readonly number[])[]) => ({ k1: savedOf({ peeled: [], stuck: { 0: stuck } }) });

    test('the stuck tape elsewhere moving, and nothing else, paints it again', () => {
      const m = mount({ body: 'Mario', plays: LONG, states: state([[px(30), px(100), 4], [px(250), 1, 3]]) });
      expect(tails).toHaveBeenCalled();
      settle(m, state([[px(30), px(100), 4], [px(260), 1, 3]]));
      expect(tails).toHaveBeenCalledTimes(1);
    });

    test('the tape under a tail moving paints it as the roll now lies, in the last paint', () => {
      const m = mount({ body: 'Mario', plays: LONG, states: state([[px(30), 1, 3]]) });
      expect(tails.mock.calls.at(-1)![2].rolled).toBeCloseTo(30, 1);
      settle(m, state([[px(25), 1, 3]]));
      expect(tails.mock.calls.at(-1)![2].rolled).toBeCloseTo(25, 1);
      expect(tails.mock.calls.at(-1)![2].at).toBeCloseTo(0, 3);
    });
  });

  describe('the tail\'s canvas size', () => {
    /** Every width and height a tail's canvas is given, from the first, across a window of the test. */
    const sized = () => {
      const sets: { width: number[]; height: number[] } = { width: [], height: [] };
      const undo: (() => void)[] = [];
      for (const k of ['width', 'height'] as const) {
        const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k)!;
        Object.defineProperty(HTMLCanvasElement.prototype, k, {
          configurable: true,
          get(this: HTMLCanvasElement) { return d.get!.call(this) as number; },
          set(this: HTMLCanvasElement, v: number) { if (this.classList.contains('dw-ac-tail')) sets[k].push(v); d.set!.call(this, v); },
        });
        undo.push(() => Object.defineProperty(HTMLCanvasElement.prototype, k, d));
      }
      return { sets, undo: () => undo.forEach((f) => f()) };
    };

    test('it is the piece and the fold\'s pad around it at the device\'s pixel ratio, set once and not again while the pull repaints it', async () => {
      vi.useFakeTimers();
      const was = window.devicePixelRatio;
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
      const watch = sized();
      try {
        const m = mount({ author: true, body: 'Mario', plays: LONG });
        const { w, h } = geom();
        const piece = await pulling(8);
        const tail = document.querySelector<HTMLCanvasElement>('canvas.dw-ac-tail')!;
        expect(tails.mock.calls.length).toBeGreaterThan(3);
        expect(tail.width).toBe(Math.ceil((w + 2 * FOLD_PAD) * 2));
        expect(tail.height).toBe(Math.ceil((h + 2 * FOLD_PAD) * 2));
        expect(watch.sets.width).toEqual([tail.width]);
        expect(watch.sets.height).toEqual([tail.height]);
        fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
        m.unmount();
      } finally {
        watch.undo();
        Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: was });
      }
    });
  });

  describe('a paint that fails', () => {
    /** A page whose canvases give a 2d context only when asked for one. */
    const strictly2d = () => {
      const gc = HTMLCanvasElement.prototype.getContext as unknown as { getMockImplementation: () => (this: HTMLCanvasElement, type: string) => unknown; mockImplementation: (f: (this: HTMLCanvasElement, type: string) => unknown) => void };
      const was = gc.getMockImplementation();
      gc.mockImplementation(function (this: HTMLCanvasElement, type: string) { return type === '2d' ? was.call(this, type) : null; });
    };

    test('a tail that fails leaves its canvas cleared, and is painted again when something it is painted from changes', async () => {
      const real = await vi.importActual<typeof import('./foldpaint.ts')>('./foldpaint.ts');
      strictly2d();
      tails.mockImplementation(() => { throw new Error('no paint'); });
      try {
        clears.length = 0;
        const m = saved([[px(30), 1, 3]]);
        expect(tails).toHaveBeenCalled();
        expect(clears).toEqual(['clear']);
        tails.mockImplementation(real.paintTail);
        tails.mockClear();
        m.rerender();
        expect(tails).not.toHaveBeenCalled();
        m.setStates({ k1: savedOf({ peeled: [], stuck: { 0: [[px(32), 1, 3]] } }) });
        expect(tails).toHaveBeenCalled();
      } finally {
        tails.mockImplementation(real.paintTail);
      }
    });

    test('a flap that fails leaves both its canvases cleared', async () => {
      vi.useFakeTimers();
      const real = await vi.importActual<typeof import('./foldpaint.ts')>('./foldpaint.ts');
      strictly2d();
      flaps.mockImplementation(() => { throw new Error('no paint'); });
      try {
        mount({ body: 'Mario' });
        const piece = pieces()[0]!;
        clears.length = 0;
        flaps.mockClear();
        fireEvent.pointerDown(piece, { clientX: 2, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
        fireEvent.pointerMove(piece, { clientX: 40, clientY: 5, pointerId: 1, pointerType: 'mouse' });
        await pass(40);
        expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
        expect(flaps).toHaveBeenCalledTimes(1);
        /* Its two canvases, the face and the shape of its shade, are cleared, one clear for each. */
        expect(clears).toEqual(['clear', 'clear']);
      } finally {
        flaps.mockImplementation(real.paintFlap);
      }
    });
  });

  test('a piece unmounted with a hand on it lets its faces go', async () => {
    vi.useFakeTimers();
    folds.mockClear();
    const m = mount({ author: true, body: 'Mario', plays: LONG });
    fireEvent.pointerDown(pieces()[0]!, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    for (let i = 0; i < 6; i++) await pass(80);
    const faces = folds.mock.calls.at(-1)![1];
    expect(faces.top.width).toBeGreaterThan(0);
    m.unmount();
    expect(faces.top.width).toBe(0);
    expect(faces.scratch.width).toBe(0);
  });

  describe('the flap of a peek at a stretch that does not reach the piece\'s ends', () => {
    const peek = async (x: number, to: number) => {
      const piece = pieces()[0]!;
      flaps.mockClear();
      fireEvent.pointerDown(piece, { clientX: x, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
      fireEvent.pointerMove(piece, { clientX: to, clientY: 5, pointerId: 1, pointerType: 'mouse' });
      await pass(40);
      return piece;
    };
    const held = { k1: savedOf({ peeled: [], stuck: { 0: [[px(60), px(240), 8]] } }) };

    test.each([
      ['a', 62, 100, 60, 'right center'],
      ['b', 238, 200, 240, 'left center'],
    ] as const)('lifted from side %s, it is painted at the stretch\'s own end on that side', async (side, x, to, at, origin) => {
      vi.useFakeTimers();
      mount({ body: 'Mario', plays: LONG, states: held });
      await peek(x, to);
      const flap = document.querySelector<HTMLElement>('.dw-ac-flap')!;
      expect(flap).toHaveAttribute('data-kb-ac-flap', side);
      expect(flap.style.transformOrigin).toBe(origin);
      expect(flaps).toHaveBeenCalledTimes(1);
      const o = flaps.mock.calls[0]![2];
      expect(o.side).toBe(side);
      expect(o.at).toBeCloseTo(at, 3);
      expect(o.stuck).toHaveLength(1);
      /* The two canvases are the piece's size, set in pixels as the flap's own. */
      const { w, h } = geom();
      for (const cv of flap.querySelectorAll<HTMLElement>('canvas')) {
        expect(cv.style.width).toBe(`${w}px`);
        expect(cv.style.height).toBe(`${h}px`);
      }
    });

    test('the flap is painted again when the stretches it is cut by change, and not when the peek goes on', async () => {
      vi.useFakeTimers();
      const m = mount({ body: 'Mario', plays: LONG, states: { k1: savedOf({ peeled: [], stuck: { 0: [[px(60), px(100), 8], [px(200), px(240), 8]] } }) } });
      const piece = await peek(62, 80);
      expect(flaps).toHaveBeenCalledTimes(1);
      fireEvent.pointerMove(piece, { clientX: 84, clientY: 5, pointerId: 1, pointerType: 'mouse' });
      await pass(40);
      expect(flaps).toHaveBeenCalledTimes(1);
      fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
      await pass(100);
      expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
      flaps.mockClear();
      m.setStates({ k1: savedOf({ peeled: [], stuck: { 0: [[px(60), px(100), 8], [px(200), px(250), 8]] } }) });
      await pass(40);
      expect(document.querySelector('.dw-ac-flap')).not.toBeNull();
      expect(flaps).toHaveBeenCalledTimes(1);
      expect(flaps.mock.calls[0]![2].stuck).toHaveLength(2);
    });
  });

  test('a roll pulled on too hard shakes, the attribute set to nothing, by the strain it is under', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario', plays: LONG });
    const piece = pieces()[0]!;
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    await pass(PICK + 20);
    fireEvent.pointerMove(piece, { clientX: 90, clientY: 5, pointerId: 1, pointerType: 'mouse' });
    for (let i = 0; i < 12 && !document.querySelector('[data-shaking]'); i++) await pass(16);
    const roll = document.querySelector<HTMLElement>('[data-kb-ac-roll="live"]')!;
    expect(roll).not.toBeNull();
    expect(roll.getAttribute('data-shaking')).toBe('');
    expect(Number.parseFloat(roll.style.getPropertyValue('--dw-ac-shake'))).toBeGreaterThan(0);
    fireEvent.pointerUp(piece, { pointerId: 1, pointerType: 'mouse' });
  });

  test('a roll on the second stretch hands over by the room of that stretch, and not by the room of the first', () => {
    const probe = mount({ body: 'Mario', plays: LONG });
    const { h, seed } = geom();
    probe.unmount();
    cleanup();
    /* The first stretch ends 100px in; the second starts after it, its roll rooted there, on a stretch shorter than the fold plus what a pick keeps. */
    const root = 100;
    const take = pickTake(foldEnd('a', root, 3, W, h, seed), h, Infinity);
    const room = take + KEEP - 3;
    const took = pickTake(foldEnd('a', root, 3, W, h, seed), h, room);
    expect(took).toBeLessThan(take);
    tails.mockClear();
    mount({ body: 'Mario', plays: LONG, states: { k1: savedOf({ peeled: [], stuck: { 0: [[px(10), px(root), 4], [px(root + took), px(root + room), 4]] } }) } });
    const call = tails.mock.calls.find((c) => c[2].side === 'a' && Math.abs(c[2].at - root) < 0.5);
    expect(call).toBeDefined();
    expect(call![2].rolled).toBeCloseTo(took, 1);
    expect(call![2].curl.fold).toBeCloseTo(1, 6);
  });

  test('a pick whose paint fails never hides the paper, not even for a frame, after a pick before it that did', async () => {
    vi.useFakeTimers();
    mount({ author: true, body: 'Mario', plays: LONG });
    const piece = pieces()[0]!;
    const body = piece.querySelector<HTMLElement>('.dw-ac-body')!;
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true });
    for (let i = 0; i < 6; i++) await pass(80);
    expect(body.style.visibility).toBe('hidden');
    fireEvent.pointerUp(window, { pointerId: 1 });
    await pass(50);
    expect(body.style.visibility).toBe('');
    paintFails = true;
    /* Every value the paper's visibility is set to from here on, as the card sets them. */
    const sets: string[] = [];
    let now = body.style.visibility;
    Object.defineProperty(body.style, 'visibility', { configurable: true, get: () => now, set: (v: string) => { sets.push(v); now = v; } });
    fireEvent.pointerDown(piece, { clientX: 3, clientY: 5, pointerId: 2, pointerType: 'mouse', button: 0, isPrimary: true });
    for (let i = 0; i < 6; i++) await pass(80);
    expect(clears).toContain('threw');
    expect(sets).not.toContain('hidden');
    expect(now).toBe('');
    fireEvent.pointerUp(window, { pointerId: 2 });
  });
});
