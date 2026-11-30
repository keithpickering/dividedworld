/**
 * The sponge hook (docs/plans/2026-11-30-whoops-graffiti-sounds-plan.md, Task 4): a Voice driven by the moves an Effect hands it,
 * its takes played and its loops started, set and stopped through useSound. The sound stack is spies; frames run on fake timers,
 * which also fake requestAnimationFrame and performance.now, so a move is timed by the frames that pass.
 */
import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { sounds as instanceSounds } from '../../ui/sounds.ts';
import { IDLE_MS, useSponge, type Sponge } from './useSponge.ts';

const sounds = vi.hoisted(() => {
  const handles: { key: string; id: string; group: string | undefined; setGain: ReturnType<typeof import('vitest').vi.fn>; stop: ReturnType<typeof import('vitest').vi.fn> }[] = [];
  const now = {
    play: vi.fn(async (_key: string, _opts?: { group?: string; voices?: number; fadeMs?: number; rate?: number }) => null),
    loop: vi.fn((key: string, o: { id: string; group?: string }) => {
      const h = { key, id: o.id, group: o.group, setGain: vi.fn(), stop: vi.fn() };
      handles.push(h);
      return h;
    }),
    caption: vi.fn(),
  };
  return { handles, now };
});
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => ({ ...(await original<typeof import('../../../../engine/ui/audio/sound.ts')>()), useSound: () => sounds.now }));

beforeEach(() => {
  vi.useFakeTimers();
  sounds.handles.length = 0;
  sounds.now.play.mockClear();
  sounds.now.loop.mockClear();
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
const takes = () => sounds.now.play.mock.calls.filter(([k]) => k.startsWith('sponge.scrub-'));
const loopKeys = () => sounds.handles.map((h) => h.key);

describe('useSponge', () => {
  test('a back and forth plays sponge.scrub takes in the sponge.scrub group, each with a rate', () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    scrub(result.current, 6);
    expect(takes().length).toBeGreaterThan(0);
    for (const [key, opts] of takes()) {
      expect(key).toMatch(/^sponge\.scrub-(slow-[1-6]|fast-[1-4])$/);
      expect(opts).toMatchObject({ group: 'sponge.scrub', voices: 2, fadeMs: 40 });
      expect(opts!.rate).toBeGreaterThan(0.9);
      expect(opts!.rate).toBeLessThan(1.1);
    }
  });

  test('a quick straight line starts the drag and swipe loops and plays no take', () => {
    const { result } = renderHook(() => useSponge({ goop: true }));
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
    expect(takes()).toHaveLength(0);
    expect(loopKeys()).toContain('sponge.drag');
    expect(loopKeys()).toContain('sponge.swipe');
    const swipe = sounds.handles.find((h) => h.key === 'sponge.swipe')!;
    expect(swipe.group).toBeUndefined();
    expect(swipe.setGain.mock.calls.at(-1)![0]).toBeGreaterThan(0.5);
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

  test('every key it loops or plays is a slot of the instance sounds, the goop included', () => {
    const slots = new Set(instanceSounds.slots.map((s) => s.key));
    const { result } = renderHook(() => useSponge({ goop: true }));
    scrub(result.current, 6, true);
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30, true);
    act(() => { result.current.pen(300); result.current.hover(true); });
    frames(64);
    const asked = [...sounds.now.loop.mock.calls.map(([k]) => k), ...sounds.now.play.mock.calls.map(([k]) => k)];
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
    expect(loopKeys()).toContain('sponge.swipe');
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

  test('after unmount a late move, pen or hover starts no loop and plays no take, and no frame is left running', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }));
    const s = result.current;
    unmount();
    scrub(s, 6, true);
    act(() => { s.pen(300); s.hover(true); });
    frames(64);
    expect(sounds.now.loop).not.toHaveBeenCalled();
    expect(takes()).toHaveLength(0);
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

  test('under StrictMode the loops and takes still work, and unmount stops every loop', () => {
    const { result, unmount } = renderHook(() => useSponge({ goop: true }), { wrapper: StrictMode });
    scrub(result.current, 6);
    expect(takes().length).toBeGreaterThan(0);
    drive(result.current, { x: 0, y: 0 }, 16, 0, 30);
    act(() => { result.current.hover(true); });
    frames(5);
    const started = [...sounds.handles];
    expect(loopKeys()).toContain('sponge.swipe');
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
});
