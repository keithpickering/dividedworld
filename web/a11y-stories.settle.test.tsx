/**
 * `show`'s settling (web/a11y-stories.tsx). The 100 ms half: a story whose markup changes every ~80 ms is more than 3
 * animation frames apart but never holds still for 100 ms, so it never settles. The load allowance (#1850): a card's code
 * may take longer than the settle's 5 s to load (under the mutation check's instrumented code it does), and the 5 s for
 * the rest of the settle count from the last moment anything was loading, so a story that never holds still still fails
 * 5 s after its cards have loaded.
 */
import { useEffect, useState, type ReactElement } from 'react';
import { describe, expect, test } from 'vitest';
import { show, type Found } from './a11y-stories.tsx';

const found = (name: string, Component: () => ReactElement): Found => {
  const Story = Object.assign(Component, { id: `settle-${name}` });
  return { file: 'settle', key: name, name: `Settle / ${name}`, Story: Story as unknown as Found['Story'] };
};

const WORDS = 'Words enough to be a screen, more than thirty characters of them.';

describe('a story is not settled while its markup changes more often than every 100 ms', () => {
  test('a story that changes every 80 ms (several frames apart) rejects', async () => {
    let timer: ReturnType<typeof setInterval> | undefined;
    function Ticker() {
      const [n, setN] = useState(0);
      useEffect(() => { timer = setInterval(() => setN((v) => v + 1), 80); return () => clearInterval(timer); }, []);
      return <main><h1>Ticker</h1><p>{WORDS}</p><span>{n}</span></main>;
    }
    const start = Date.now();
    try {
      await expect(show(found('Ticker', Ticker))).rejects.toThrow();
    } finally {
      clearInterval(timer);
    }
    /* Nothing was loading, so it fails on the settle's own 5 s, never on the load allowance. */
    expect(Date.now() - start).toBeLessThan(8000);
  }, 10_000);
});

describe('a card may take longer than 5 s to load', () => {
  test('a content area that says loading for 12 s, then drops the mark and holds still, resolves with its words', async () => {
    function SlowCard() {
      const [loaded, setLoaded] = useState(false);
      useEffect(() => { const t = setTimeout(() => setLoaded(true), 12_000); return () => clearTimeout(t); }, []);
      return <main><h1>Slow card</h1><div data-kb-content-area="" data-kb-loading={loaded ? undefined : ''}><p>{WORDS}</p>{loaded ? <p>The card has drawn.</p> : null}</div></main>;
    }
    const start = Date.now();
    const container = await show(found('SlowCard', SlowCard));
    expect(Date.now() - start).toBeGreaterThanOrEqual(12_000);
    expect(container.textContent).toContain('The card has drawn.');
    expect(container.querySelector('[data-kb-loading]')).toBeNull();
  }, 25_000);

  test('a card that loads for 7 s inside a region that says busy meanwhile still gets the load allowance', async () => {
    function BusyWhileLoading() {
      const [loaded, setLoaded] = useState(false);
      useEffect(() => { const t = setTimeout(() => setLoaded(true), 7000); return () => clearTimeout(t); }, []);
      return <main><h1>Busy while loading</h1><section aria-busy={loaded ? undefined : 'true'}><div data-kb-content-area="" data-kb-loading={loaded ? undefined : ''}><p>{WORDS}</p></div></section></main>;
    }
    const container = await show(found('BusyWhileLoading', BusyWhileLoading));
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  }, 20_000);

  test('a story that stops loading after 1 s and then never holds still rejects about 5 s later, not after the load allowance', async () => {
    let timer: ReturnType<typeof setInterval> | undefined;
    function LoadsThenTicks() {
      const [n, setN] = useState(0);
      useEffect(() => { timer = setInterval(() => setN((v) => v + 1), 40); return () => clearInterval(timer); }, []);
      const loading = n * 40 < 1000;
      return <main><h1>Loads then ticks</h1><div data-kb-content-area="" data-kb-loading={loading ? '' : undefined}><p>{WORDS}</p><span>{n}</span></div></main>;
    }
    const start = Date.now();
    try {
      await expect(show(found('LoadsThenTicks', LoadsThenTicks))).rejects.toThrow();
    } finally {
      clearInterval(timer);
    }
    const took = Date.now() - start;
    expect(took).toBeGreaterThanOrEqual(5500);
    expect(took).toBeLessThan(9000);
  }, 20_000);

  /* The toolbar's loading meter over a page: its fill and its value are written every 40 ms, oftener than the settle's window, as a loaded runner's late look makes of the real one's 120 ms (#1851). */
  const metered = (words: (n: number) => string) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    function Metered() {
      const [n, setN] = useState(0);
      useEffect(() => { timer = setInterval(() => setN((v) => v + 1), 40); return () => clearInterval(timer); }, []);
      return <main><h1>Metered</h1><span className="kb-meter" role="progressbar" aria-valuenow={n}><span className="kb-meter-fill" style={{ width: `${n / 10}%` }} /></span><p>{words(n)}</p></main>;
    }
    return { story: found('Metered', Metered), stop: () => clearInterval(timer) };
  };

  test('a loading meter that creeps on does not keep a page that holds still from settling', async () => {
    const { story, stop } = metered(() => WORDS);
    try {
      const container = await show(story);
      expect(container.querySelector('.kb-meter-fill'), 'the meter is still on the page').not.toBeNull();
    } finally { stop(); }
  }, 20_000);

  test('a page whose words go on changing beside a loading meter never settles', async () => {
    const { story, stop } = metered((n) => `${WORDS} ${n}`);
    try {
      await expect(show(story)).rejects.toThrow();
    } finally { stop(); }
  }, 20_000);

  /* As the toolbar's meter does when a load lands: full at once, with its status, and empty after a hold. The hold here is a second, so that the settle's 100 ms are over well inside it. */
  test('a page whose loading meter is held full after a load settles only once the meter has emptied (#2296)', async () => {
    function Landing() {
      const [loaded, setLoaded] = useState(true);
      useEffect(() => { const t = setTimeout(() => setLoaded(false), 1000); return () => clearTimeout(t); }, []);
      return <main><h1>Landing</h1><span className="kb-meter" role="progressbar" aria-valuenow={loaded ? 100 : 0} /><span role="status">{loaded ? 'Page loaded' : ''}</span><p>{WORDS}</p></main>;
    }
    const container = await show(found('Landing', Landing));
    expect(container.querySelector('.kb-meter')?.getAttribute('aria-valuenow')).toBe('0');
    expect(container.textContent).not.toContain('Page loaded');
  }, 20_000);
});
