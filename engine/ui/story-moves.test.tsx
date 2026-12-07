/**
 * A board story's scripted moves mark the document busy until they have run (engine/ui/story-moves.ts), and the harness waits for the
 * mark to clear (e2e/settled.ts). These hold the mark's count: a move still to come keeps it, a move made lets it go two frames later,
 * a component's move holds it from its mount (the seeding before the press), and a loop never takes it.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { STORY_BUSY, STORY_LIFT, storyBusy, storyLater, storyLoop, storyPoll, storyWait, storyWork, useStoryLift, useStoryMove } from './story-moves.ts';

const busy = () => document.documentElement.getAttribute(STORY_BUSY);

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame'] }); });
afterEach(() => { vi.useRealTimers(); document.documentElement.removeAttribute(STORY_BUSY); document.documentElement.removeAttribute(STORY_LIFT); });

/** Two frames and a little: what a made move waits before it lets the mark go. */
const frames = () => act(() => { vi.advanceTimersByTime(40); });

describe('the story busy mark', () => {
  test('counts each hold and is gone when the last is let go, once each', () => {
    const a = storyBusy();
    const b = storyBusy();
    expect(busy()).toBe('2');
    a();
    a();
    expect(busy()).toBe('1');
    b();
    expect(busy()).toBeNull();
  });

  test('a poll holds it until its step is done, then two frames more', async () => {
    let found = false;
    let pressed = 0;
    storyPoll(() => { if (!found) return false; pressed++; return true; }, 150);
    vi.advanceTimersByTime(450);
    expect(busy()).toBe('1');
    found = true;
    vi.advanceTimersByTime(150);
    expect(pressed).toBe(1);
    expect(busy()).toBe('1');
    await frames();
    expect(busy()).toBeNull();
    vi.advanceTimersByTime(600);
    expect(pressed).toBe(1);
  });

  test('a poll whose step throws stops and lets it go', async () => {
    storyPoll(() => { throw new Error('no such post'); }, 100);
    expect(() => vi.advanceTimersByTime(100)).toThrow('no such post');
    await frames();
    expect(busy()).toBeNull();
  });

  test('a cancelled poll lets it go at once', () => {
    const cancel = storyPoll(() => false);
    cancel();
    expect(busy()).toBeNull();
  });

  test('a later move holds it until it has run', async () => {
    const ran = vi.fn();
    storyLater(ran, 800);
    vi.advanceTimersByTime(799);
    expect(busy()).toBe('1');
    vi.advanceTimersByTime(1);
    expect(ran).toHaveBeenCalledOnce();
    await frames();
    expect(busy()).toBeNull();
  });

  test('a wait and a piece of work hold it while they are pending', async () => {
    let finish = () => {};
    void storyWork(new Promise<void>((done) => { finish = done; }));
    const waited = storyWait(25);
    expect(busy()).toBe('2');
    vi.advanceTimersByTime(25);
    await waited;
    expect(busy()).toBe('1');
    finish();
    await act(async () => { await Promise.resolve(); vi.advanceTimersByTime(40); });
    expect(busy()).toBeNull();
  });

  test('a loop never takes it', () => {
    const tick = vi.fn();
    const stop = storyLoop(tick, 100);
    vi.advanceTimersByTime(300);
    expect(tick).toHaveBeenCalledTimes(3);
    expect(busy()).toBeNull();
    stop();
  });
});

describe('a component’s scripted move', () => {
  /** A move that cannot begin until `ready`, then presses once `found`. */
  function Move({ ready, found, pressed }: { readonly ready: boolean; readonly found: { current: boolean }; readonly pressed: () => void }) {
    useStoryMove(ready ? () => { if (!found.current) return false; pressed(); return true; } : null, [ready], 100);
    return null;
  }

  test('holds the mark from its mount, through the seeding before it can begin, until the press', async () => {
    const found = { current: false };
    const pressed = vi.fn();
    const { rerender, unmount } = render(<Move ready={false} found={found} pressed={pressed} />);
    expect(busy()).toBe('1');
    vi.advanceTimersByTime(1000);
    expect(busy()).toBe('1');
    rerender(<Move ready found={found} pressed={pressed} />);
    vi.advanceTimersByTime(300);
    expect(busy()).not.toBeNull();
    found.current = true;
    vi.advanceTimersByTime(100);
    expect(pressed).toHaveBeenCalledOnce();
    await frames();
    expect(busy()).toBeNull();
    unmount();
    expect(busy()).toBeNull();
  });

  test('a move made in stages starts each run at its first stage: when its deps change, the record its step keeps is new', () => {
    const seen: number[] = [];
    function Staged({ post }: { readonly post: number }) {
      useStoryMove((run) => {
        seen.push(run.stage);
        if (run.stage === 0) { run.stage = 1; return false; }
        return true;
      }, [post], 100);
      return null;
    }
    const { rerender } = render(<Staged post={1} />);
    vi.advanceTimersByTime(200);
    expect(seen).toEqual([0, 1]);
    rerender(<Staged post={2} />);
    vi.advanceTimersByTime(200);
    expect(seen).toEqual([0, 1, 0, 1]);
  });

  test('lets it go at once for a story with no move, and when it is left before the press', () => {
    function None() { useStoryMove(false, []); return null; }
    const none = render(<None />);
    expect(busy()).toBeNull();
    none.unmount();
    const left = render(<Move ready found={{ current: false }} pressed={() => {}} />);
    expect(busy()).not.toBeNull();
    left.unmount();
    expect(busy()).toBeNull();
  });
});

/*
 * A lift is the page's own doing once the reader is quiet (Stick Around's takeover), not the story's drawing: it has a mark of its own, so a test that holds the lift off by
 * scrolling on (e2e/hold.spec.ts's Whoops! ink) waits for the drawing and not for the lift, and every other reader of the story waits for both (e2e/settled.ts).
 */
describe('the story lift mark', () => {
  const lift = () => document.documentElement.getAttribute(STORY_LIFT);

  function Lift({ done }: { readonly done: { current: boolean } }) {
    useStoryLift(() => done.current, [], 100);
    return null;
  }

  test('a lift holds its own mark, from the mount until it has landed and two frames more, and never the move\'s', async () => {
    const done = { current: false };
    const { unmount } = render(<Lift done={done} />);
    expect(lift()).not.toBeNull();
    expect(busy()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(lift()).not.toBeNull();
    done.current = true;
    vi.advanceTimersByTime(100);
    expect(lift()).not.toBeNull();
    await frames();
    expect(lift()).toBeNull();
    unmount();
  });

  test('a lift left before it has landed lets its mark go', () => {
    const done = { current: false };
    const { unmount } = render(<Lift done={done} />);
    expect(lift()).not.toBeNull();
    unmount();
    expect(lift()).toBeNull();
  });
});
