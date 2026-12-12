/**
 * The sponge hook (docs/plans/2026-11-30-sponge-friction-design.md, Task 4): a Voice driven by the moves an Effect hands it,
 * its loops (the drag among them, with its rate and tone) started, set and stopped through useSound; it plays no take.
 * The sound stack is spies; frames run on fake timers, which also fake requestAnimationFrame and performance.now, so a
 * move is timed by the frames that pass.
 */
import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { captions } from '../../../../engine/ui/audio/captions.ts';
import { sounds as instanceSounds } from '../../ui/sounds.ts';
import { CAPTION_TAIL_MS, IDLE_MS, useSponge, type Sponge } from './useSponge.ts';
import { Voice } from './voice.ts';

const sounds = vi.hoisted(() => {
  const handles: { key: string; id: string; group: string | undefined; setGain: ReturnType<typeof import('vitest').vi.fn>; setRate: ReturnType<typeof import('vitest').vi.fn>; setTone: ReturnType<typeof import('vitest').vi.fn>; stop: ReturnType<typeof import('vitest').vi.fn> }[] = [];
  /** Whether the mock says and holds captions as the engine's useSound does, on the real caption store (set by the caption tests). */
  const route = {
    on: false,
    words: (_key: string): { text: string; ink?: string; kind: 'important' | 'incidental' } => ({ text: '', kind: 'important' }),
    captions: null as null | typeof import('../../../../engine/ui/audio/captions.ts').captions,
  };
  const now = {
    play: vi.fn(async (key: string, _opts?: { group?: string; voices?: number; fadeMs?: number; rate?: number }) => {
      if (route.on) route.captions!.say({ ...route.words(key), ms: 400 });
      return null;
    }),
    loop: vi.fn((key: string, o: { id: string; group?: string }) => {
      const h = {
        key, id: o.id, group: o.group,
        setGain: vi.fn((g: number) => { if (route.on) { if (g > 0) route.captions!.hold(o.id, route.words(key)); else route.captions!.release(o.id); } }),
        setRate: vi.fn(),
        setTone: vi.fn(),
        stop: vi.fn(() => { if (route.on) route.captions!.release(o.id); }),
      };
      handles.push(h);
      return h;
    }),
    caption: vi.fn(),
    holdCaption: vi.fn((key: string, id: string) => { route.captions!.hold(id, route.words(key)); }),
    releaseCaption: vi.fn((id: string) => { route.captions!.release(id); }),
  };
  return { handles, now, route };
});
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => ({ ...(await original<typeof import('../../../../engine/ui/audio/sound.ts')>()), useSound: () => sounds.now }));

beforeEach(() => {
  vi.useFakeTimers();
  sounds.handles.length = 0;
  sounds.now.play.mockClear();
  sounds.now.loop.mockClear();
  sounds.now.holdCaption.mockClear();
  sounds.now.releaseCaption.mockClear();
  sounds.route.on = false;
  sounds.route.captions = captions;
  sounds.route.words = (key) => {
    const slot = instanceSounds.slots.find((x) => x.key === key)!;
    return { text: slot.caption, kind: slot.captionKind, ...(slot.ink ? { ink: slot.ink } : {}) };
  };
  captions.reset();
  captions.setLevel('important');
});
afterEach(() => { vi.useRealTimers(); });

const FRAME = 16;
const frames = (n: number) => { for (let i = 0; i < n; i++) act(() => { vi.advanceTimersByTime(FRAME); }); };

/** A hand at `x`, `y`: moves it along (dx, dy) a frame, for `n` frames, calling `move` as an Effect would. */
function drive(s: Sponge, at: { x: number; y: number }, dx: number, dy: number, n: number, overInk = false) {
  for (let i = 0; i < n; i++) {
    const to = { x: at.x + dx, y: at.y + dy };
    act(() => { s.move(at, to, overInk); });
    at.x = to.x; at.y = to.y;
    frames(1);
  }
}
/** A scrub back and forth at 375 px a second: 60 px strokes of ten frames. */
function scrub(s: Sponge, strokes: number, overInk = false) {
  const at = { x: 100, y: 100 };
  for (let i = 0; i < strokes; i++) drive(s, at, i % 2 === 0 ? 6 : -6, 0, 10, overInk);
}
const loopKeys = () => sounds.handles.map((h) => h.key);

describe('useSponge', () => {
  test('a scrub starts the sponge.drag loop and plays nothing', () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    scrub(result.current, 6);
    expect(sounds.now.play).not.toHaveBeenCalled();
    expect(loopKeys()).toContain('sponge.drag');
    expect(loopKeys()).not.toContain('sponge.swipe');
  });

  test('a quick straight line holds one drag loop at a high gain, and asks for no swipe', () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
    expect(sounds.now.play).not.toHaveBeenCalled();
    expect(loopKeys().filter((k) => k === 'sponge.drag')).toHaveLength(1);
    expect(loopKeys()).not.toContain('sponge.swipe');
    const drag = sounds.handles.find((h) => h.key === 'sponge.drag')!;
    expect(drag.group).toBeUndefined();
    expect(drag.setGain.mock.calls.at(-1)![0]).toBeGreaterThan(0.5);
  });

  test("a scrub sets the drag's rate and tone from the voice, each frame, as it sets its gain", () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    // The same moves, one frame at a time, through a Voice of our own: the hook must hand the loop the voice's values.
    const v = new Voice();
    const at = { x: 100, y: 100 };
    for (let i = 0; i < 30; i++) {
      const to = { x: at.x + 16, y: at.y };
      act(() => { result.current.move(at, to, false); });
      v.wash(16, 0, 0, false);
      at.x = to.x;
      frames(1);
      v.frame(FRAME);
    }
    const drag = sounds.handles.find((h) => h.key === 'sponge.drag')!;
    expect(drag.setRate.mock.calls.length).toBeGreaterThan(0);
    expect(drag.setTone.mock.calls.length).toBeGreaterThan(0);
    expect(drag.setRate.mock.calls.at(-1)![0]).toBeCloseTo(v.rate, 6);
    expect(drag.setTone.mock.calls.at(-1)![0]).toBeCloseTo(v.tone, 3);
    expect(drag.setRate.mock.calls.at(-1)![0]).toBeGreaterThan(1);
    expect(drag.setTone.mock.calls.at(-1)![0]).toBeGreaterThan(3000);
    expect(drag.setRate).toHaveBeenCalledTimes(drag.setGain.mock.calls.length);
    expect(drag.setTone).toHaveBeenCalledTimes(drag.setGain.mock.calls.length);
  });

  test('hover(true) with no move starts the drips loop alone', () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    act(() => { result.current.hover(true); });
    frames(64);
    expect(loopKeys()).toEqual(['sponge.drips']);
    expect(sounds.handles[0]!.setGain.mock.calls.at(-1)![0]).toBeGreaterThan(0.9);
  });

  test('with goop false no goop loop is ever started, over ink or not; with goop true the ink starts one', () => {
    const off = renderHook(() => useSponge({ goop: false }));
    drive(off.result.current, { x: 0, y: 0 }, 10, 0, 30, true);
    act(() => { off.result.current.pen(300); });
    frames(10);
    expect(loopKeys().filter((k) => k === 'whoops.goop')).toHaveLength(0);
    expect(loopKeys()).toContain('sponge.drag');
    off.unmount();
    sounds.handles.length = 0;
    const on = renderHook(() => useSponge({ goop: true }));
    drive(on.result.current, { x: 0, y: 0 }, 10, 0, 30, true);
    expect(loopKeys()).toContain('whoops.goop');
  });

  test('every key it loops is a slot of the instance sounds, the goop included', () => {
    const slots = new Set(instanceSounds.slots.map((s) => s.key));
    const { result } = renderHook(() => useSponge({ goop: true }));
    scrub(result.current, 6, true);
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30, true);
    act(() => { result.current.pen(300); result.current.hover(true); });
    frames(64);
    const asked = sounds.now.loop.mock.calls.map(([k]) => k);
    expect(asked.length).toBeGreaterThan(0);
    for (const key of asked) expect(slots.has(key), `${key} is a slot`).toBe(true);
    expect(loopKeys()).toContain('whoops.goop');
  });

  test('once the hand stops and IDLE_MS passes every held loop is stopped, and a new move starts them again', () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30, true);
    const first = [...sounds.handles];
    expect(first.length).toBeGreaterThan(0);
    for (const h of first) expect(h.stop).not.toHaveBeenCalled();
    frames(Math.ceil((IDLE_MS + 2000) / FRAME));
    for (const h of first) {
      expect(h.setGain.mock.calls.at(-1)![0]).toBe(0);
      expect(h.stop).toHaveBeenCalledWith(120);
    }
    sounds.handles.length = 0;
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
    expect(loopKeys()).toContain('sponge.drag');
    expect(sounds.handles[0]!.stop).not.toHaveBeenCalled();
  });

  test('unmounting stops every loop it started, at once, and the frame loop with it', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }));
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30, true);
    act(() => { result.current.hover(true); });
    frames(5);
    const started = [...sounds.handles];
    expect(started.length).toBeGreaterThan(1);
    unmount();
    for (const h of started) expect(h.stop).toHaveBeenCalledWith(0);
    const count = sounds.now.loop.mock.calls.length;
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(sounds.now.loop.mock.calls.length).toBe(count);
  });

  test('after unmount a late move sets no rate or tone on a loop it held', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }));
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
    expect(sounds.handles.find((h) => h.key === 'sponge.drag')!.setRate).toHaveBeenCalled();
    const s = result.current;
    unmount();
    /* Every handle, a new one too: without the guard a late move would start a fresh drag and set its rate. */
    const calls = () => sounds.handles.map((h) => h.setRate.mock.calls.length + h.setTone.mock.calls.length);
    const before = calls();
    drive(s, { x: 0, y: 0 }, 16, 0, 30);
    frames(64);
    expect(calls()).toEqual(before);
  });

  test('after unmount a late move, pen or hover starts no loop and plays nothing, and no frame is left running', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }));
    const s = result.current;
    unmount();
    scrub(s, 6, true);
    act(() => { s.pen(300); s.hover(true); });
    frames(64);
    expect(sounds.now.loop).not.toHaveBeenCalled();
    expect(sounds.now.play).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a frame already queued when the hook unmounts starts no loop', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }));
    act(() => { result.current.hover(true); });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    vi.advanceTimersByTime(3000);
    expect(sounds.now.loop).not.toHaveBeenCalled();
  });

  test('under StrictMode the loops still work, and unmount stops every loop', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }), { wrapper: StrictMode });
    scrub(result.current, 6);
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
    act(() => { result.current.hover(true); });
    frames(5);
    const started = [...sounds.handles];
    expect(loopKeys()).toContain('sponge.drag');
    expect(loopKeys()).toContain('sponge.drips');
    unmount();
    for (const h of started) expect(h.stop).toHaveBeenCalledWith(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('the returned object is the same across renders, and two hooks key their loops apart', () => {
    const a = renderHook(() => useSponge({ goop: true }));
    const first = a.result.current;
    a.rerender();
    expect(a.result.current).toBe(first);
    const b = renderHook(() => useSponge({ goop: true }));
    act(() => { a.result.current.hover(true); b.result.current.hover(true); });
    frames(5);
    const ids = sounds.handles.filter((h) => h.key === 'sponge.drips').map((h) => h.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  describe("the sponge's one caption", () => {
    const held = () => captions.lines().filter((l) => l.held);
    /* The sponge's loops are incidental (captions at All only; Task 4), so its one line shows only with the level at All. */
    beforeEach(() => { captions.setLevel('all'); });

    test('a scrub back and forth, its loops, shows exactly one line, "Sponge scrubs", throughout', () => {
      sounds.route.on = true;
      const { result } = renderHook(() => useSponge({ goop: false }));
      const at = { x: 100, y: 100 };
      for (let i = 0; i < 12; i++) {
        drive(result.current, at, i % 2 === 0 ? 6 : -6, 0, 10);
        expect(captions.lines().map((l) => ({ text: l.text, held: l.held, count: l.count }))).toEqual([{ text: 'Sponge scrubs', held: true, count: 1 }]);
      }
      expect(loopKeys()).toContain('sponge.drag');
      expect(sounds.now.holdCaption.mock.calls[0]).toEqual(['sponge.drag', expect.stringMatching(/:caption$/)]);
      expect(sounds.now.holdCaption).toHaveBeenCalledTimes(1);
    });

    test('a hover alone holds the line while its drips sound', () => {
      sounds.route.on = true;
      const { result } = renderHook(() => useSponge({ goop: false }));
      act(() => { result.current.hover(true); });
      frames(64);
      expect(captions.lines().map((l) => l.text)).toEqual(['Sponge scrubs']);
    });

    test("the goop, which is Whoops!'s own caption, does not hold the sponge's line", () => {
      const { result } = renderHook(() => useSponge({ goop: true }));
      act(() => { result.current.pen(300); });
      frames(10);
      expect(sounds.now.holdCaption).not.toHaveBeenCalled();
    });

    test('once the sponge falls quiet the line is released after the tail, and not before', () => {
      sounds.route.on = true;
      const { result } = renderHook(() => useSponge({ goop: false }));
      drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
      expect(held()).toHaveLength(1);
      // The loops fall away with the hand; the line outlasts the quiet by the tail.
      let quietAt = -1;
      for (let i = 0; i < 200 && held().length > 0; i++) {
        frames(1);
        const levels = sounds.handles.map((h) => h.setGain.mock.calls.at(-1)?.[0] ?? 0);
        if (quietAt < 0 && levels.every((l) => l === 0)) quietAt = i;
      }
      expect(quietAt).toBeGreaterThan(0);
      expect(held()).toHaveLength(0);
      expect(sounds.now.releaseCaption).toHaveBeenCalledTimes(1);
    });

    test('the line outlasts the last sound by about a slow take (500 ms): still held just inside the tail, gone just past it', () => {
      expect(CAPTION_TAIL_MS).toBe(500);
      sounds.route.on = true;
      const { result } = renderHook(() => useSponge({ goop: false }));
      scrub(result.current, 1);
      act(() => { result.current.end(); });
      // Wait for every loop level to reach 0, then count the tail from there.
      for (let i = 0; i < 200 && sounds.handles.some((h) => (h.setGain.mock.calls.at(-1)?.[0] ?? 0) > 0); i++) frames(1);
      expect(held()).toHaveLength(1);
      frames(Math.floor((CAPTION_TAIL_MS - 2 * FRAME) / FRAME));
      expect(held()).toHaveLength(1);
      frames(4);
      expect(held()).toHaveLength(0);
    });

    test('the idle stop releases the line, and a new move holds it again', () => {
      sounds.route.on = true;
      const { result } = renderHook(() => useSponge({ goop: false }));
      drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
      frames(Math.ceil((IDLE_MS + 2000) / FRAME));
      expect(sounds.now.releaseCaption).toHaveBeenCalled();
      expect(held()).toHaveLength(0);
      drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
      expect(held()).toHaveLength(1);
    });

    test('unmounting releases the line, and a late move holds nothing', () => {
      sounds.route.on = true;
      const { result, unmount } = renderHook(() => useSponge({ goop: false }));
      const s = result.current;
      scrub(s, 3);
      expect(held()).toHaveLength(1);
      unmount();
      expect(sounds.now.releaseCaption).toHaveBeenCalledTimes(1);
      sounds.now.holdCaption.mockClear();
      scrub(s, 3);
      act(() => { s.pen(300); s.hover(true); });
      frames(64);
      expect(sounds.now.holdCaption).not.toHaveBeenCalled();
      expect(held()).toHaveLength(0);
    });
  });
});
