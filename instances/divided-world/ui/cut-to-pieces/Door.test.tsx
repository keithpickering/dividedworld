/** What stands over the row while the puzzle's code loads (Door.tsx). */
import { act, cleanup } from '@testing-library/react';
import { Suspense, type ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CoverProps } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { CutToPiecesCover } from './Cover.tsx';
import { doorOf } from './Door.tsx';
import { deal } from './puzzle.ts';

const play: CardPlay = { id: 'door-1', card: 'cut-to-pieces', layer: 1, caster: 'c1', message: '', config: { pieces: 12 }, playedAt: '2026-12-28T10:00:00.000Z', post: 'p1' };

const BEGUN = JSON.stringify(deal({ w: 600, h: 300 }, 12, () => 0.5));

/** The door over a row whose puzzle has not loaded, inside the engine's own plain cover; `arrive` is the code landing. */
function mount(over: Partial<CoverProps> = {}) {
  let arrive!: (Cover: ComponentType<CoverProps>) => void;
  const Door = doorOf(() => new Promise((is) => { arrive = (Cover) => is({ default: Cover }); }));
  const settling = vi.fn<(busy: boolean) => void>();
  const view = renderInWorld(
    <Suspense fallback={<i data-testid="plain" />}>
      <Door plays={[play]} cover={{ shut: 1, total: 1, open: () => {}, encore: () => {} }} post="p1" released={new Set()} release={async () => ({ ok: false, error: '' })} settling={settling} {...over} />
    </Suspense>,
  );
  return { settling, plain: () => view.queryByTestId('plain') !== null, puzzle: () => view.queryByTestId('puzzle') !== null, phase: () => view.container.querySelector('.dw-cut')?.getAttribute('data-phase'),
    arrive: (Cover: ComponentType<CoverProps> = () => <b data-testid="puzzle" />) => act(async () => { arrive(Cover); }) };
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

  /* The door and the puzzle must say the same: a post hidden and then cut would blink, and one shown and then in its heap would have been readable. */
  const CASES: readonly { readonly name: string; readonly kept?: string; readonly motion?: string; readonly blind?: true; readonly over?: Partial<CoverProps>; readonly cut: boolean }[] = [
    { name: 'a first sight of it', cut: true },
    { name: 'a puzzle begun', kept: BEGUN, cut: false },
    { name: 'something kept that is no puzzle', kept: '{"cols":4}', cut: true },
    { name: 'one kept for another number of pieces', kept: JSON.stringify(deal({ w: 600, h: 300 }, 24, () => 0.5)), cut: true },
    { name: 'motion reduced', motion: 'reduce', cut: false },
    { name: 'a browser that cannot say what is in view', blind: true, cut: false },
    { name: 'a moment, whatever is kept', kept: BEGUN, over: { moment: true }, cut: true },
  ];
  for (const { name, kept, motion, blind, over, cut } of CASES) {
    test(`${name}: ${cut ? 'the post stands, and is then cut' : 'the engine\'s plain cover hides it, and the heap is then there'}`, async () => {
      if (kept) localStorage.setItem('kb-reader:door-1', kept);
      if (motion) document.documentElement.setAttribute('data-kb-motion', motion);
      if (blind) vi.stubGlobal('IntersectionObserver', undefined);
      const m = mount(over);
      expect(m.plain()).toBe(!cut);
      await m.arrive(CutToPiecesCover);
      expect(m.plain()).toBe(false);
      expect(m.phase()).toBe(cut ? 'whole' : 'heap');
    });
  }

  test('for a reader who has solved it the post stands, whatever is kept', () => {
    localStorage.setItem('kb-reader:door-1', BEGUN);
    expect(mount({ released: new Set(['door-1']) }).plain()).toBe(false);
  });
});
