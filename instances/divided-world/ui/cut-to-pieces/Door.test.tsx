/** What stands over the row while the puzzle's code loads (Door.tsx). */
import { act, cleanup } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CoverProps } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { doorOf } from './Door.tsx';

const play: CardPlay = { id: 'door-1', card: 'cut-to-pieces', layer: 1, caster: 'c1', message: '', config: { pieces: 12 }, playedAt: '2026-12-28T10:00:00.000Z', post: 'p1' };

/** The door over a row whose puzzle has not loaded, inside the engine's own plain cover; `arrive` is the code landing. */
function mount(over: Partial<CoverProps> = {}) {
  let arrive!: () => void;
  const Door = doorOf(() => new Promise((is) => { arrive = () => is({ default: () => <b data-testid="puzzle" /> }); }));
  const settling = vi.fn<(busy: boolean) => void>();
  const view = renderInWorld(
    <Suspense fallback={<i data-testid="plain" />}>
      <Door plays={[play]} cover={{ shut: 1, total: 1, open: () => {}, encore: () => {} }} post="p1" released={new Set()} release={async () => ({ ok: false, error: '' })} settling={settling} {...over} />
    </Suspense>,
  );
  return { settling, plain: () => view.queryByTestId('plain') !== null, puzzle: () => view.queryByTestId('puzzle') !== null, arrive: () => act(async () => { arrive(); }) };
}

beforeEach(() => { vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} }); });
afterEach(() => { cleanup(); localStorage.clear(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); });

describe('while the puzzle loads', () => {
  test('where it is to be cut, the post stands to be seen, as it does until the blade, and is said to be busy', async () => {
    const m = mount();
    expect([m.plain(), m.puzzle()]).toEqual([false, false]);
    expect(m.settling.mock.calls).toEqual([[true]]);
    await m.arrive();
    expect(m.puzzle()).toBe(true);
    expect(m.settling).toHaveBeenLastCalledWith(false);
  });

  test('where there is no cut to come, the engine\'s plain cover hides it: with a puzzle begun', async () => {
    localStorage.setItem('kb-reader:door-1', '{"cols":4}');
    const m = mount();
    expect(m.plain()).toBe(true);
    await m.arrive();
    expect([m.plain(), m.puzzle()]).toEqual([false, true]);
  });

  test('with motion reduced', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    expect(mount().plain()).toBe(true);
  });

  test('in a browser that cannot say what is in view', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    expect(mount().plain()).toBe(true);
  });

  test('a moment is cut each time, whatever the reader has kept', () => {
    localStorage.setItem('kb-reader:door-1', '{"cols":4}');
    expect(mount({ moment: true }).plain()).toBe(false);
  });

  test('for a reader who has solved it the post stands, whatever is kept', () => {
    localStorage.setItem('kb-reader:door-1', '{"cols":4}');
    expect(mount({ released: new Set(['door-1']) }).plain()).toBe(false);
  });
});
