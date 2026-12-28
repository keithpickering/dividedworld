/**
 * Kick Me's sign at rest (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 6; the design's sections 1, 3 and 5): a sprite slot drawn by background-position from the rest strip's
 * frame for the stage, the old SVG (pristine, no prints) until the painter answers and if it answers null, splotches from the tally's growth since the play, a padding that makes room
 * for the lowest stage, and a moment that draws its plays' stage. `signFrames` is mocked: no canvas, no images. jsdom has no layout, so the content area's width is stubbed.
 */
import { act, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { landingsOf } from '../../../../engine/ui/cards/landings.ts';
import { createPlays } from '../../../../engine/ui/cards/plays.ts';
import type { CardPlay, EffectProps } from '../../../../engine/ui/cards/types.ts';
import type { Act, Tally } from '../../../../engine/ui/data/api.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { ThreadCtx, type ThreadContext } from '../../../../engine/ui/thread/context.ts';
import manifest from './art/manifest.json';
import { KickMeEffect, signHeight } from './Effect.tsx';
import { impactPoint, releaseFrames, signFrames } from './sheets.ts';
import { printsOf } from './paint.ts';

vi.mock('./sheets.ts', () => ({ signFrames: vi.fn(), releaseFrames: vi.fn(), impactPoint: vi.fn() }));
const asked = vi.mocked(signFrames);
const released = vi.mocked(releaseFrames);
const aimed = vi.mocked(impactPoint);

/* The page's sound, faked as Present For You's tests fake it: what is asked for is seen, and nothing sounds. */
const hub = vi.hoisted(() => ({ play: vi.fn(async (_key: string, _opts?: unknown) => null) }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: hub.play, loop: vi.fn(), caption: vi.fn() }) };
});

const post = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-10-29T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null } as unknown as Act;
const play = (extra: Partial<CardPlay> = {}): CardPlay => ({ id: 'km1', card: 'kick-me', layer: 1, caster: 'c1', message: '', config: {}, playedAt: '2026-10-29T12:00:00Z', post: 'p1', ends: '2099-01-01T00:00:00Z', ...extra });

let width = 300;
let set: (s: { plays?: CardPlay[]; tally?: Tally | null }) => void = () => {};
function Host({ plays: first, tally: firstTally, moment, localKinds }: { plays: CardPlay[]; tally: Tally | null; moment: boolean; localKinds?: EffectProps['localKinds'] }) {
  const [state, setState] = useState({ plays: first, tally: firstTally });
  set = (s) => setState((was) => ({ plays: s.plays ?? was.plays, tally: s.tally === undefined ? was.tally : s.tally }));
  const props: EffectProps = {
    covered: false, post, plays: state.plays, states: {}, released: new Set(), written: new Map(), tally: state.tally, ...(localKinds ? { localKinds } : {}), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false,
    moment: moment ? { at: Date.parse('2026-10-30T12:00:00Z') } : null,
    show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, ink: NO_INK, holdScreen: () => {}, holdLandings: () => {}, marks: null, save: vi.fn(), release: vi.fn(), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
    children: <p data-kb-words>The words of the post.</p>,
  };
  return <div className="kb-act-main" data-kb-content-area><KickMeEffect {...props} /></div>;
}
interface Options { plays?: CardPlay[]; tally?: Tally | null; moment?: boolean; localKinds?: EffectProps['localKinds'] }
const mount = (o: Options = {}) => renderInWorld(<Host plays={o.plays ?? [play()]} tally={o.tally ?? null} moment={o.moment ?? false} {...(o.localKinds ? { localKinds: o.localKinds } : {})} />);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const sign = () => document.querySelector<HTMLElement>('[role="img"]')!;
const area = () => document.querySelector<HTMLElement>('.kb-act-main')!;
/** The old drawing holds the cardboard and its six letters and tape, and no boot print (a print is an ellipse). */
const pristine = () => sign().querySelector('svg polygon') !== null && sign().querySelectorAll('svg g path').length === 6 && sign().querySelector('svg ellipse') === null;
/** The strip's frame the slot shows: its background-position as a share of the strip, over (frames - 1). */
const frameOf = () => Math.round((parseFloat(sign().style.backgroundPosition) / 100) * 3);

beforeEach(() => {
  width = 300;
  asked.mockReset(); released.mockReset(); aimed.mockReset(); hub.play.mockClear();
  document.documentElement.removeAttribute('data-kb-motion');
  asked.mockImplementation(async (_play, _kicks, _boos, sheet) => `blob:${sheet}`);
  aimed.mockImplementation(async () => ({ x: 0.25, y: 0.5 }));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('the sign at rest', () => {
  test('the sign is a piece in the surface band: its layer is in a slot of the area\'s surface layer, filling the slot', async () => {
    mount();
    await flush();
    const slot = area().querySelector(':scope > [data-kb-band="surface"] > [data-kb-band-slot][data-kb-play="km1"]')!;
    expect(slot).not.toBeNull();
    const layer = slot.querySelector(':scope > .dw-kick-layer') as HTMLElement;
    expect(layer).not.toBeNull();
    expect(layer.contains(sign())).toBe(true);
    expect(layer.style.left, 'the slot fills the area; the layer is not placed by hand').toBe('');
    expect(area().querySelector(':scope > .dw-kick')!.querySelector('.dw-kick-layer')).toBeNull();
  });

  test('a fresh sign asks the rest strip with no kicks and no boos, and draws frame 0', async () => {
    mount();
    await flush();
    expect(asked).toHaveBeenCalledWith('km1', 0, 0, 'rest');
    expect(sign().style.backgroundImage).toContain('blob:rest');
    expect(sign().style.backgroundSize).toBe('400% 100%');
    expect(frameOf()).toBe(0);
  });

  test('handedOut 2 draws frame 2 of the same strip, and 5 stops at the last stage', async () => {
    mount({ plays: [play({ handedOut: 2 })] });
    await flush();
    expect(frameOf()).toBe(2);
    expect(asked).toHaveBeenCalledWith('km1', 0, 0, 'rest');
    cleanup();
    mount({ plays: [play({ handedOut: 5 })] });
    await flush();
    expect(frameOf()).toBe(3);
    expect(sign().style.backgroundPosition).toBe('100% 0%');
  });

  test('the label is unchanged', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    expect(sign().getAttribute('aria-label')).toBe('Kick Me sign: 2 of 3 Salty Moves still go back to their players');
    await flush();
    expect(sign().getAttribute('aria-label')).toBe('Kick Me sign: 2 of 3 Salty Moves still go back to their players');
  });

  test('the fallback is the old SVG with no prints until the painter answers, and stays if it answers null', async () => {
    let answer: (u: string | null) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    mount({ plays: [play({ handedOut: 2 })] });
    expect(sign().querySelector('svg')).not.toBeNull();
    expect(pristine()).toBe(true);
    expect(sign().style.backgroundImage).toBe('');
    await act(async () => { answer(null); });
    expect(sign().querySelector('svg')).not.toBeNull();
    expect(pristine()).toBe(true);
    expect(sign().getAttribute('aria-label')).toContain('1 of 3');
  });

  test('boos are the growth of the tally since the play, over the kinds in the Gimmick\'s quadrants; a null tally gives 0', async () => {
    mount({ plays: [play({ tallyAt: { tomato: 1, fire: 1, zzz: 0 } })], tally: { tomato: 4, fire: 9, zzz: 2, nothing: 7 } });
    await flush();
    /* tomato +3 (excited negative), zzz +2 (bored negative); fire is a cheer and "nothing" is no kind. */
    expect(asked).toHaveBeenCalledWith('km1', 0, 5, 'rest');
    cleanup(); asked.mockClear();
    mount({ plays: [play({ tallyAt: { tomato: 1 } })], tally: null });
    await flush();
    expect(asked).toHaveBeenCalledWith('km1', 0, 0, 'rest');
    cleanup(); asked.mockClear();
    mount({ plays: [play()], tally: { tomato: 4 } });
    await flush();
    expect(asked).toHaveBeenCalledWith('km1', 0, 0, 'rest');
  });

  test('a post-local kind in a Gimmick quadrant counts as a boo, once the post\'s local kinds are given; without them it does not', async () => {
    const skull = { key: 'x-1f480', emoji: '\u{1F480}', quadrant: 'excitedNegative' as const, play: 'other-play', ended: false };
    mount({ plays: [play({ tallyAt: { 'x-1f480': 1 } })], tally: { 'x-1f480': 4 }, localKinds: [skull] });
    await flush();
    expect(asked).toHaveBeenCalledWith('km1', 0, 3, 'rest');
    cleanup(); asked.mockClear();
    mount({ plays: [play({ tallyAt: { 'x-1f480': 1 } })], tally: { 'x-1f480': 4 } });
    await flush();
    expect(asked).toHaveBeenCalledWith('km1', 0, 0, 'rest');
  });

  test('a growing tally repaints at most once per 500 ms, and the previous strip stays until the next answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    mount({ plays: [play({ tallyAt: { tomato: 0 } })], tally: { tomato: 1 } });
    await flush();
    expect(asked).toHaveBeenLastCalledWith('km1', 0, 1, 'rest');
    asked.mockClear();
    act(() => set({ tally: { tomato: 2 } }));
    act(() => set({ tally: { tomato: 3 } }));
    await flush();
    expect(asked).not.toHaveBeenCalled();
    expect(sign().style.backgroundImage).toContain('blob:rest');
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenLastCalledWith('km1', 0, 3, 'rest');
  });

  test('a strip is released when the next replaces it, on unmount, and at once when its answer comes late', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { unmount } = mount({ plays: [play({ tallyAt: { tomato: 0 } })], tally: { tomato: 1 } });
    await flush();
    expect(released).not.toHaveBeenCalled();
    act(() => set({ tally: { tomato: 2 } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(released).toHaveBeenCalledWith('km1', 0, 1, 'rest');
    unmount();
    expect(released).toHaveBeenLastCalledWith('km1', 0, 2, 'rest');
    released.mockClear();
    let answer: (u: string) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    mount().unmount();
    await act(async () => { answer('blob:late'); });
    expect(released).toHaveBeenCalledWith('km1', 0, 0, 'rest');
  });

  test('exactly one image role is drawn, as the stand-in and as the painted strip', async () => {
    let answer: (u: string | null) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    mount();
    expect(document.querySelectorAll('[role="img"]')).toHaveLength(1);
    await act(async () => { answer('blob:rest'); });
    expect(sign().style.backgroundImage).toContain('blob:rest');
    expect(document.querySelectorAll('[role="img"]')).toHaveLength(1);
  });

  test('the area\'s inline paddingTop comes back when the sign unmounts', async () => {
    const { unmount } = mount({ plays: [play({ ends: '2000-01-01T00:00:00Z' })] });
    const a = area();
    a.style.paddingTop = '5px';
    act(() => set({ plays: [play()] }));
    expect(a.style.paddingTop).not.toBe('5px');
    unmount();
    expect(a.style.paddingTop).toBe('5px');
  });

  test('the area\'s top padding grows by what the lowest stage reaches below the border, the same at every stage', async () => {
    /* 300 wide: the sign is 40% of that, 120 px, and the lowest stage reaches `below` of its width under the border (jsdom reports no padding of its own). */
    const want = `${Math.round(manifest.below * 120 * 100) / 100}px`;
    expect(signHeight(300)).toBe(manifest.below * 120);
    for (const handedOut of [0, 1, 2, 3]) {
      mount({ plays: [play({ handedOut })] });
      await flush();
      expect(area().style.paddingTop, `stage ${handedOut}`).toBe(want);
      cleanup();
    }
    width = 1000;
    mount();
    expect(area().style.paddingTop).toBe(`${Math.round(manifest.below * 160 * 100) / 100}px`);
  });

  test('a moment draws its plays\' stage with no tally and no boos', async () => {
    mount({ plays: [play({ handedOut: 2, tallyAt: { tomato: 0 } })], tally: { tomato: 5 }, moment: true });
    await flush();
    expect(frameOf()).toBe(2);
    expect(asked).toHaveBeenCalledWith('km1', 0, 0, 'rest');
  });
});

/** The kick (Task 7; design section 4): a sign that is on screen when a card is handed back plays that kick's frames, on rAF, and ends on its rest stage. */
describe('the kick', () => {
  const FPS = manifest.sheets.kick2.fps, STEP = 1000 / FPS;
  const kicked = (handedOut: number) => act(() => set({ plays: [play({ handedOut })] }));
  const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const strip = () => sign().style.backgroundImage;
  const position = () => sign().style.backgroundPosition;
  const grit = () => document.querySelectorAll<HTMLElement>('.dw-kick-grit');
  beforeEach(() => { vi.useFakeTimers(); });

  test('a sign mounted at 1 that then gets 2 holds its rest frame until kick2 answers, plays kick2\'s frames, and ends on rest stage 2', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    let answer: (u: string) => void = () => {};
    asked.mockImplementation((_p, _k, _b, sheet) => (sheet === 'kick2' ? new Promise((r) => { answer = r; }) : Promise.resolve(`blob:${sheet}`)));
    kicked(2);
    expect(asked).toHaveBeenCalledWith('km1', 2, 0, 'kick2');
    expect(strip()).toContain('blob:rest');
    expect(frameOf()).toBe(1);
    await act(async () => { answer('blob:kick2'); });
    expect(strip()).toContain('blob:kick2');
    expect(sign().style.backgroundSize).toBe(`${manifest.sheets.kick2.frames * 100}% 100%`);
    const seen = new Set<number>();
    for (let i = 0; i < manifest.sheets.kick2.frames + 3; i++) {
      if (strip().includes('blob:kick2')) seen.add(Math.round((parseFloat(position()) / 100) * (manifest.sheets.kick2.frames - 1)));
      await later(STEP);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: manifest.sheets.kick2.frames }, (_, i) => i));
    expect(strip()).toContain('blob:rest');
    expect(frameOf()).toBe(2);
    expect(released).toHaveBeenCalledWith('km1', 2, 0, 'kick2');
  });

  test('a kick holds the reach of the marks it started with, and gives it up as it ends', async () => {
    /* The style sheet is not loaded here, so the reach the sign inherits is answered for it (e2e/kick-me.spec.ts reads the real one). */
    let reach = '68px';
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      return el === sign() ? new Proxy(style, { get: (t, k) => (k === 'getPropertyValue' ? (name: string) => (name === '--dw-kick-reach' ? reach : t.getPropertyValue(name)) : Reflect.get(t, k)) }) : style;
    });
    const held = () => sign().style.getPropertyValue('--dw-kick-reach');
    mount({ plays: [play()] });
    await flush();
    expect(held()).toBe('');
    kicked(1);
    await flush();
    expect(strip()).toContain('blob:kick1');
    expect(held()).toBe('68px');
    reach = '110px';
    await later(STEP * 3);
    expect(strip()).toContain('blob:kick1');
    expect(held()).toBe('68px');
    await later(STEP * manifest.sheets.kick1.frames);
    expect(strip()).toContain('blob:rest');
    expect(held()).toBe('');
  });

  test('a sign mounted at 2 plays nothing, and neither does one that stays where it is', async () => {
    mount({ plays: [play({ handedOut: 2 })] });
    await flush();
    kicked(2);
    await later(1000);
    expect(asked.mock.calls.map((c) => c[3])).toEqual(['rest']);
    expect(frameOf()).toBe(2);
    expect(hub.play).not.toHaveBeenCalled();
  });

  test('a jump from 1 to 3 plays kick3 only', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(3);
    await flush();
    expect(asked.mock.calls.map((c) => c[3])).toEqual(['rest', 'kick3']);
    expect(asked).toHaveBeenLastCalledWith('km1', 3, 0, 'kick3');
    await later(2000);
    expect(frameOf()).toBe(3);
  });

  test('reduced motion goes straight to the new stage: no frames, no puff', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(2);
    await flush();
    expect(frameOf()).toBe(2);
    expect(asked.mock.calls.map((c) => c[3])).toEqual(['rest']);
    await later(1000);
    expect(grit()).toHaveLength(0);
  });

  test('a moment never plays', async () => {
    mount({ plays: [play({ handedOut: 1 })], moment: true });
    await flush();
    kicked(2);
    await flush();
    expect(frameOf()).toBe(2);
    expect(asked.mock.calls.map((c) => c[3])).toEqual(['rest']);
    expect(hub.play).not.toHaveBeenCalled();
  });

  test('a kick sheet that answers null goes straight to the new stage', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    asked.mockImplementation(async (_p, _k, _b, sheet) => (sheet === 'rest' ? 'blob:rest' : null));
    kicked(2);
    await flush();
    expect(frameOf()).toBe(2);
    expect(strip()).toContain('blob:rest');
  });

  test('the puff and the thud come at the impact frame, not before; the pieces are in the print\'s mud, take no pointer, are placed from the impact point and are gone by 550 ms', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(2);
    await flush();
    await later(STEP * 1.2);
    expect(hub.play).not.toHaveBeenCalled();
    expect(grit()).toHaveLength(0);
    await later(STEP * (manifest.sheets.kick2.impact! + 0.8)); // rAF ticks at 16 ms, the first sets the start
    expect(hub.play.mock.calls.map((c) => c[0])).toEqual(['kick-me.thud']);
    expect(aimed).toHaveBeenCalledWith('kick2', printsOf('km1', 2)[1]!.x, printsOf('km1', 2)[1]!.y);
    const pieces = [...grit()];
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    for (const g of pieces) {
      expect(g.style.backgroundColor).toBe(printsOf('km1', 2)[1]!.mud.replace(/^#(..)(..)(..)$/, (_m, r, gr, b) => `rgb(${parseInt(r, 16)}, ${parseInt(gr, 16)}, ${parseInt(b, 16)})`));
      expect(g.style.pointerEvents).toBe('none');
      expect(g.style.left).toBe('25%');
      expect(g.style.top).toBe('50%');
      expect(sign().contains(g)).toBe(true);
    }
    await later(600);
    expect(grit()).toHaveLength(0);
  });

  test('the puff outlives the kick\'s last frame: still there 400 ms after the impact, over the rest frame, and gone by 550 ms', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(2);
    await flush();
    await later(STEP * (manifest.sheets.kick2.impact! + 0.8));
    expect(grit().length).toBeGreaterThan(0);
    await later(400);
    expect(strip()).toContain('blob:rest');
    expect(grit().length).toBeGreaterThan(0);
    await later(200);
    expect(grit()).toHaveLength(0);
  });

  test('a late impact point of a superseded kick shows no puff, and the newer kick shows its own', async () => {
    mount({ plays: [play({ handedOut: 0 })] });
    await flush();
    let late: (p: { x: number; y: number } | null) => void = () => {};
    aimed.mockImplementationOnce(() => new Promise((r) => { late = r; }));
    kicked(1);
    await flush();
    await later(STEP * 4);
    expect(aimed).toHaveBeenCalledTimes(1);
    kicked(2);
    await flush();
    await act(async () => { late({ x: 0.9, y: 0.9 }); });
    expect(grit()).toHaveLength(0);
    await later(STEP * (manifest.sheets.kick2.impact! + 0.8));
    expect(grit().length).toBeGreaterThan(0);
    expect(grit()[0]!.style.left).toBe('25%');
  });

  test('the kick waits for the impact point as well as the sheet, and the puff appears at that point', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    let point: (p: { x: number; y: number }) => void = () => {};
    aimed.mockImplementationOnce(() => new Promise((r) => { point = r; }));
    kicked(2);
    await flush();
    expect(strip()).toContain('blob:rest'); // the sheet has answered, the point has not: the rest frame is held
    await later(STEP * 6);
    expect(strip()).toContain('blob:rest');
    await act(async () => { point({ x: 0.8, y: 0.7 }); });
    expect(strip()).toContain('blob:kick2');
    await later(STEP * (manifest.sheets.kick2.impact! + 0.8));
    expect(grit()[0]!.style.left).toBe('80%');
    expect(grit()[0]!.style.top).toBe('70%');
  });

  test('a kick sheet that fails to load goes straight to the new stage', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    asked.mockImplementationOnce(() => Promise.reject(new Error('no art')));
    kicked(2);
    await flush();
    expect(frameOf()).toBe(2);
  });

  test('a kick that arrives mid-kick ends on the newer stage and the old strip is released', async () => {
    mount({ plays: [play({ handedOut: 0 })] });
    await flush();
    kicked(1);
    await flush();
    await later(STEP);
    expect(sign().style.backgroundImage).toContain('blob:kick1');
    kicked(2);
    await flush();
    expect(released).toHaveBeenCalledWith('km1', 1, 0, 'kick1');
    await later(2000);
    expect(frameOf()).toBe(2);
    expect(strip()).toContain('blob:rest');
  });

  test('a sign that unmounts before the kick sheet answers releases it when it does', async () => {
    mount({ plays: [play({ handedOut: 1 })] }); // the first asks are the rest strip's
    await flush();
    let answer: (u: string) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    kicked(2);
    cleanup();
    await act(async () => { answer('blob:kick2'); });
    expect(released).toHaveBeenCalledWith('km1', 2, 0, 'kick2');
  });

  test('an impact point that is not found puts the puff at the sign\'s middle', async () => {
    aimed.mockImplementation(async () => null);
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(2);
    await flush();
    await later(STEP * (manifest.sheets.kick2.impact! + 0.8));
    expect(grit().length).toBeGreaterThan(0);
    expect(grit()[0]!.style.left).toBe(`${(manifest.center / manifest.frame.w) * 100}%`);
    expect(grit()[0]!.style.top).toBe(`${(manifest.border / manifest.frame.h) * 100}%`);
  });

  test('a second puff restarts its animation: its pieces are new elements', async () => {
    mount({ plays: [play({ handedOut: 0 })] });
    await flush();
    kicked(1);
    await flush();
    await later(STEP * 4);
    const first = grit()[0]!;
    kicked(2);
    await flush();
    await later(STEP * 4);
    expect(grit()[0]).not.toBe(first);
  });

  test('toggling reduced motion mid-kick does not ask for the sounds again', async () => {
    mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(2);
    await flush();
    await later(STEP * (manifest.sheets.kick2.impact! + 0.8));
    expect(hub.play).toHaveBeenCalledTimes(1);
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    await flush();
    await later(1000);
    expect(hub.play).toHaveBeenCalledTimes(1);
    expect(frameOf()).toBe(2);
  });

  test('every kick asks for the thud and only the third for the rip, each once', async () => {
    mount({ plays: [play({ handedOut: 0 })] });
    await flush();
    kicked(1);
    await flush();
    await later(1500);
    expect(hub.play.mock.calls.map((c) => c[0])).toEqual(['kick-me.thud']);
    hub.play.mockClear();
    kicked(3);
    await flush();
    await later(2000);
    expect(hub.play.mock.calls.map((c) => c[0]).sort()).toEqual(['kick-me.rip', 'kick-me.thud']);
  });

  test('reduced motion still asks for the sounds, as Present For You\'s do: the game\'s sound settings decide, not motion', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount({ plays: [play({ handedOut: 2 })] });
    await flush();
    kicked(3);
    await flush();
    expect(hub.play.mock.calls.map((c) => c[0]).sort()).toEqual(['kick-me.rip', 'kick-me.thud']);
  });

  test('a kick sheet is released when the sign unmounts mid-kick', async () => {
    const { unmount } = mount({ plays: [play({ handedOut: 1 })] });
    await flush();
    kicked(2);
    await flush();
    unmount();
    expect(released).toHaveBeenCalledWith('km1', 2, 0, 'kick2');
  });
});

describe('a kick and the landing of the card that kicked', () => {
  const FPS = manifest.sheets.kick2.fps, STEP = 1000 / FPS;
  const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const strip = () => sign().style.backgroundImage;
  const KICK_MS = STEP * (manifest.sheets.kick1.frames + 2);
  const held: boolean[] = [];
  const holding = () => held.at(-1) === true;
  let store: ReturnType<typeof createPlays>;
  let show: (s: { id?: string; ends?: string; handedOut?: number; around?: 'none' | 'one' | 'two' | 'gone' }) => void = () => {};

  /** The sign on a thread's post, wrapped by nothing, by one effect or by another, or not drawn: a change of what is around it draws the sign afresh, as a card landing outside it does. */
  function Thread({ moment, place }: { moment: boolean; place: 'thread' | 'origin' }) {
    const [state, setState] = useState<{ id: string; ends?: string; handedOut: number; around: 'none' | 'one' | 'two' | 'gone' }>({ id: 'km1', handedOut: 0, around: 'none' });
    show = (s) => setState((was) => ({ ...was, ...s }));
    const props = {
      covered: false, post, plays: [play({ id: state.id, ...(state.ends ? { ends: state.ends } : {}), ...(state.handedOut > 0 ? { handedOut: state.handedOut } : {}) })], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place, reach: 'post', still: false,
      moment: moment ? { at: Date.parse('2026-10-30T12:00:00Z') } : null, show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, ink: NO_INK, holdScreen: () => {}, holdLandings: hold, marks: null,
      save: vi.fn(), release: vi.fn(), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null, children: <p data-kb-words>The words of the post.</p>,
    } as unknown as EffectProps;
    const effect = <KickMeEffect {...props} />;
    const drawn = state.around === 'none' ? effect : state.around === 'one' ? <div>{effect}</div> : state.around === 'two' ? <section>{effect}</section> : null;
    const ctx = (place === 'origin' ? { plays: createPlays(), originPlays: store } : { plays: store }) as unknown as ThreadContext;
    return <ThreadCtx.Provider value={ctx}><div className="kb-act-main" data-kb-content-area>{drawn}</div></ThreadCtx.Provider>;
  }
  const hold = (on: boolean) => { held.push(on); };
  const thread = async ({ moment = false, place = 'thread' as 'thread' | 'origin' } = {}) => {
    const view = renderInWorld(<Thread moment={moment} place={place} />);
    await flush();
    landings().join('p1', { homes: [], rank: 0 });
    landings().framed('p1', true);
    return view;
  };
  const landings = () => landingsOf(store);
  /** The kicker is thrown, and its landing shuts: the count grows and the sign is drawn afresh inside the kicker's effect. */
  const kickerLands = (id: string, handedOut: number, around: 'one' | 'two') => {
    act(() => { landings().arrive({ play: id, home: 'p1', beyond: false }); });
    act(() => { landings().shut('p1'); show({ handedOut, around }); });
  };
  const landingEnds = () => { act(() => { landings().open('p1'); }); act(() => { landings().done('p1'); }); };

  beforeEach(() => { vi.useFakeTimers(); store = createPlays(); held.length = 0; });

  test.each(['thread', 'origin'] as const)('a sign drawn afresh as the kicker lands (%s) shows the stage it had until the landing is over, then plays the kick', async (place) => {
    await thread({ place });
    expect(frameOf()).toBe(0);
    kickerLands('k1', 1, 'one');
    expect(strip(), 'the painted strip is taken over with it, so the stand-in never flashes').toContain('blob:rest');
    await later(300);
    expect(frameOf(), 'under the landing the sign is as it was').toBe(0);
    /* The effect's code loads, and the sign is drawn afresh once more. */
    act(() => show({ around: 'two' }));
    await later(300);
    expect(frameOf()).toBe(0);
    expect(asked).not.toHaveBeenCalledWith('km1', 1, 0, 'kick1');
    landingEnds();
    await later(STEP);
    expect(strip()).toContain('blob:kick1');
    await later(KICK_MS);
    expect(strip()).toContain('blob:rest');
    expect(frameOf()).toBe(1);
    expect(hub.play.mock.calls.filter(([k]) => k === 'kick-me.thud')).toHaveLength(1);
  });

  test('the sign holds the next landing from the moment a kick is owed until it has played', async () => {
    await thread();
    expect(holding()).toBe(false);
    kickerLands('k1', 1, 'one');
    await later(50);
    expect(holding()).toBe(true);
    landingEnds();
    await later(STEP * 2);
    expect(strip()).toContain('blob:kick1');
    expect(holding()).toBe(true);
    await later(KICK_MS);
    expect(frameOf()).toBe(1);
    expect(holding()).toBe(false);
  });

  test('a landing skipped by a press does not let the next one start before its kick has played', async () => {
    await thread();
    act(() => { landings().arrive({ play: 'k1', home: 'p1', beyond: false }); });
    await flush();
    expect(holding(), 'held while the kicker flies, before its cast is counted').toBe(true);
    /* The press opens the landing and ends it in one go, and the count grows with it. */
    act(() => { landings().open('p1'); landings().done('p1'); show({ handedOut: 1 }); });
    await flush();
    expect(held.slice(held.indexOf(true)), 'never let go between').not.toContain(false);
    await later(KICK_MS);
    expect(frameOf()).toBe(1);
    expect(holding()).toBe(false);
  });

  test('a sign drawn afresh after the boot has landed does not play that kick again', async () => {
    await thread();
    act(() => show({ handedOut: 1 }));
    await flush();
    await later(STEP * (manifest.sheets.kick1.impact + 2));
    expect(hub.play).toHaveBeenCalledWith('kick-me.thud');
    expect(strip()).toContain('blob:kick1');
    act(() => show({ around: 'one' }));
    await flush();
    expect(strip()).toContain('blob:rest');
    expect(frameOf()).toBe(1);
    await later(KICK_MS);
    expect(hub.play.mock.calls.filter(([k]) => k === 'kick-me.thud')).toHaveLength(1);
  });

  test('a sign that was not on the page as it was kicked replays nothing', async () => {
    await thread();
    act(() => show({ around: 'gone' }));
    act(() => show({ handedOut: 2, around: 'one' }));
    await flush();
    expect(frameOf()).toBe(2);
    await later(KICK_MS);
    expect(asked.mock.calls.every(([, , , sheet]) => sheet === 'rest')).toBe(true);
    expect(holding()).toBe(false);
  });

  test('a sign shown as it stood takes nothing from a live one, and holds no landing', async () => {
    await thread();
    renderInWorld(<Host plays={[play({ handedOut: 2 })]} tally={null} moment />);
    await flush();
    const both = [...document.querySelectorAll<HTMLElement>('.dw-kick-frame')];
    expect(both.map((el) => Math.round((parseFloat(el.style.backgroundPosition) / 100) * 3))).toEqual([0, 2]);
    cleanup();
    held.length = 0;
    await thread({ moment: true });
    act(() => show({ handedOut: 1 }));
    await flush();
    expect(frameOf()).toBe(1);
    expect(held).not.toContain(true);
  });

  test('a live sign takes nothing from one shown as it stood', async () => {
    renderInWorld(<Host plays={[play()]} tally={null} moment />);
    await flush();
    mount({ plays: [play({ handedOut: 2 })] });
    await flush();
    await later(STEP);
    const both = [...document.querySelectorAll<HTMLElement>('.dw-kick-frame')];
    expect(both.map((el) => Math.round((parseFloat(el.style.backgroundPosition) / 100) * 3))).toEqual([0, 2]);
    expect(asked.mock.calls.every(([, , , sheet]) => sheet === 'rest')).toBe(true);
  });

  test('a sign takes nothing from another sign on the page', async () => {
    mount({ plays: [play()] });
    await flush();
    mount({ plays: [play({ id: 'km2', handedOut: 2 })] });
    await flush();
    await later(STEP);
    const both = [...document.querySelectorAll<HTMLElement>('.dw-kick-frame')];
    expect(both.map((el) => Math.round((parseFloat(el.style.backgroundPosition) / 100) * 3))).toEqual([0, 2]);
    expect(asked.mock.calls.every(([, , , sheet]) => sheet === 'rest')).toBe(true);
  });

  test('a sign that takes the place of an older one on the post starts at its own stage, and hands that on when it is drawn afresh', async () => {
    await thread();
    act(() => show({ id: 'km2', handedOut: 1 }));
    await flush();
    await later(STEP);
    expect(frameOf(), 'its own stage, with no kick from the older one\'s').toBe(1);
    expect(asked.mock.calls.every(([, , , sheet]) => sheet === 'rest')).toBe(true);
    kickerLands('k1', 2, 'one');
    await later(300);
    expect(frameOf(), 'under the landing it is as it was').toBe(1);
  });

  test('a kick shown at once, as its sheet did not load, is not played by the sign drawn afresh after it', async () => {
    await thread();
    asked.mockImplementation(async (_p, _k, _b, sheet) => (sheet === 'rest' ? 'blob:rest' : null));
    act(() => show({ handedOut: 1 }));
    await flush();
    expect(frameOf()).toBe(1);
    asked.mockImplementation(async (_p, _k, _b, sheet) => `blob:${sheet}`);
    asked.mockClear();
    act(() => show({ around: 'one' }));
    await flush();
    await later(STEP);
    expect(frameOf()).toBe(1);
    expect(asked.mock.calls.every(([, , , sheet]) => sheet === 'rest')).toBe(true);
  });

  test('the wait for a sheet that never came ends with its kick: a newer kick is not taken back by it', async () => {
    await thread();
    asked.mockImplementation((_p, _k, _b, sheet) => (sheet === 'kick1' ? new Promise(() => {}) : Promise.resolve(`blob:${sheet}`)));
    act(() => show({ handedOut: 1 }));
    await later(1000);
    act(() => show({ handedOut: 2 }));
    await later(KICK_MS);
    expect(frameOf()).toBe(2);
    asked.mockClear();
    await later(4000);
    expect(frameOf()).toBe(2);
    expect(asked, 'the second kick is not played again').not.toHaveBeenCalled();
  });

  test.each(['a landing is on the post', 'a kick is playing'] as const)('a sign whose time runs out while %s lets the next landing go', async (when) => {
    const { fake } = await thread();
    act(() => show({ ends: new Date(fake.clock.now() + 200).toISOString() }));
    if (when === 'a kick is playing') act(() => show({ handedOut: 1 }));
    else act(() => { landings().arrive({ play: 'k1', home: 'p1', beyond: false }); });
    await later(100);
    expect(holding()).toBe(true);
    fake.clock.advance(300);
    await later(200);
    expect(document.querySelector('.dw-kick'), 'the sign is gone').toBeNull();
    expect(holding(), 'and holds nothing').toBe(false);
  });

  test('a kick whose sheet never comes goes to its new stage after a while and lets the next landing go', async () => {
    await thread();
    asked.mockImplementation((_p, _k, _b, sheet) => (sheet === 'rest' ? Promise.resolve('blob:rest') : new Promise(() => {})));
    act(() => show({ handedOut: 1 }));
    await later(3900);
    expect(frameOf()).toBe(0);
    expect(holding()).toBe(true);
    await later(200);
    expect(frameOf()).toBe(1);
    expect(holding()).toBe(false);
  });

  test('a kick that has begun is not cut short by that wait', async () => {
    await thread();
    let answer: (u: string) => void = () => {};
    asked.mockImplementation((_p, _k, _b, sheet) => (sheet === 'rest' ? Promise.resolve('blob:rest') : new Promise((r) => { answer = r; })));
    act(() => show({ handedOut: 1 }));
    await later(3900);
    await act(async () => { answer('blob:kick1'); });
    await later(150);
    expect(strip()).toContain('blob:kick1');
  });
});
