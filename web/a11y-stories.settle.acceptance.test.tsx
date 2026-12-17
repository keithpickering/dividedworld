/**
 * When a story is settled (docs/plans/2026-12-17-sweep-settle-plan.md, Task 3): `show` waits for a card's code to load (no `data-kb-loading` anywhere in the container) and for the markup to hold
 * still over animation frames as well as over time. Hand-made stories stand for the rows of the plan's table; the real Heads Will Roll stories are found by name in `stories`.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { show, stories, type Found } from './a11y-stories.tsx';

/** A hand-made story: a function component with an id and no play function. */
function found(name: string, Component: () => ReactElement): Found {
  const Story = Object.assign(Component, { id: `acceptance-${name}` });
  return { file: 'acceptance', key: name, name: `Acceptance / ${name}`, Story: Story as unknown as Found['Story'] };
}

const WORDS = 'Words enough to be a screen, more than thirty characters of them.';

/* The animation frames requested through the global and not yet run or cancelled. */
const outstanding = new Set<number>();
let realRaf: typeof requestAnimationFrame;
let realCancel: typeof cancelAnimationFrame;
beforeEach(() => {
  outstanding.clear();
  realRaf = globalThis.requestAnimationFrame;
  realCancel = globalThis.cancelAnimationFrame;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id: number = realRaf((t) => { outstanding.delete(id); cb(t); });
    outstanding.add(id);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { outstanding.delete(id); realCancel(id); });
});
afterEach(() => { vi.unstubAllGlobals(); });

const frames = (n: number) => new Promise<void>((resolve) => { let left = n; const tick = () => { if (--left <= 0) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The container's markup now, then 10 animation frames and at least 200 ms later. */
async function holdsStill(container: HTMLElement): Promise<{ before: string; after: string }> {
  const before = container.innerHTML;
  await Promise.all([frames(10), wait(200)]);
  return { before, after: container.innerHTML };
}

describe('a story is settled when its cards have loaded and its markup holds still over frames', () => {
  test('[holds] a story that draws a screen and holds still resolves, and leaves no animation frame pending', async () => {
    const container = await show(found('Still', () => <main><h1>Still</h1><p>{WORDS}</p></main>));
    expect(container.textContent).toContain(WORDS);
    expect(outstanding.size, 'no animation frame it requested is left pending').toBe(0);
  });

  test('a story whose content area carries data-kb-loading for 600 ms, then drops it and draws more words, resolves only after the mark is gone, with the words there', async () => {
    function Loads() {
      const [loaded, setLoaded] = useState(false);
      useEffect(() => { const t = setTimeout(() => setLoaded(true), 600); return () => clearTimeout(t); }, []);
      return (
        <main>
          <h1>Loads</h1>
          <div data-kb-content-area="" {...(loaded ? {} : { 'data-kb-loading': '' })}>
            <p>{WORDS}</p>
            {loaded ? <p>The card has loaded and said its piece.</p> : null}
          </div>
        </main>
      );
    }
    const started = Date.now();
    const container = await show(found('Loads', Loads));
    expect(container.querySelector('[data-kb-loading]'), 'the mark is gone').toBeNull();
    expect(container.textContent).toContain('The card has loaded and said its piece.');
    expect(Date.now() - started).toBeGreaterThanOrEqual(600);
    expect(outstanding.size).toBe(0);
  });

  test('a story that carries data-kb-loading and never drops it rejects, and leaves no animation frame pending', async () => {
    await expect(show(found('Loads forever', () => <main><h1>Loads forever</h1><div data-kb-content-area="" data-kb-loading=""><p>{WORDS}</p></div></main>))).rejects.toThrow();
    expect(outstanding.size).toBe(0);
  });

  test('a story that changes its markup on every animation frame, on a thread stalled 150 ms every 300 ms, rejects', async () => {
    function Mover() {
      const ref = useRef<HTMLSpanElement>(null);
      useEffect(() => {
        let raf = 0; let n = 0;
        const tick = () => { ref.current!.style.transform = `translateX(${++n}px)`; raf = requestAnimationFrame(tick); };
        raf = requestAnimationFrame(tick);
        const stall = setInterval(() => { const t = Date.now(); while (Date.now() - t < 150) { /* a loaded machine */ } }, 300);
        return () => { cancelAnimationFrame(raf); clearInterval(stall); };
      }, []);
      return <main><h1>A mover</h1><p>Words enough to be a screen, more than thirty characters of them.</p><span ref={ref}>head</span></main>;
    }
    await expect(show(found('Mover', Mover))).rejects.toThrow();
  });

  test('[holds] a story that carries data-kb-settling and never drops it, and otherwise holds still, resolves', async () => {
    const container = await show(found('Settling forever', () => <main><h1>Settling forever</h1><div data-kb-content-area="" data-kb-settling=""><p>{WORDS}</p></div></main>));
    expect(container.querySelector('[data-kb-settling]')).not.toBeNull();
  });
});

describe('the Heads Will Roll stories', () => {
  const origin = stories.find((s) => s.name === 'Boards/26 Origin effects / HeadsWillRoll');
  const board = stories.filter((s) => s.name.startsWith('Boards/31 Heads Will Roll / '));

  test('[holds] the stories are found', () => {
    expect(origin, 'Boards/26 Origin effects / HeadsWillRoll').toBeDefined();
    expect(board.length, 'the Boards/31 Heads Will Roll stories').toBeGreaterThan(0);
  });

  test('Boards/26 Origin effects / HeadsWillRoll resolves with a head drawn and no loading mark, and its markup is the same 10 animation frames and 200 ms later', async () => {
    const container = await show(origin!);
    expect(container.querySelectorAll('.dw-hwr-head').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-kb-loading]')).toBeNull();
    const { before, after } = await holdsStill(container);
    expect(after).toBe(before);
  });

  test.each(board.map((s) => [s.name, s] as const))('[holds] %s resolves, and holds still 10 animation frames and 200 ms later', async (_name, story) => {
    const container = await show(story);
    const { before, after } = await holdsStill(container);
    expect(after).toBe(before);
  });
});
