/**
 * The 100 ms half of `show`'s settling (web/a11y-stories.tsx): a story whose markup changes every ~80 ms is more than 3 animation frames apart but never holds still for 100 ms, so it never settles.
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
    try {
      await expect(show(found('Ticker', Ticker))).rejects.toThrow();
    } finally {
      clearInterval(timer);
    }
  }, 10_000);
});
