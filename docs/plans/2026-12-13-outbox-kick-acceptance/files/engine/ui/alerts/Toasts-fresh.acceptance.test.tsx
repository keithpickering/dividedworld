// A late or already-seen arrival does not toast (docs/plans/2026-12-13-outbox-kick-plan.md, Task 4): <Toasts mark> draws only the
// arrivals that are neither late (queuedMs over ten minutes) nor at or before the mark (what the Alerts page showed the player).
import { useState } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Toasts } from './Toasts.tsx';

const MARK = '2026-12-13T10:00:00.000Z';
/** An arrival of a kind that toasts by default (a quote); the shape the alert feed hands over, with queuedMs where the claim told how long it waited. */
const arrival = (id: string, at: string, queuedMs?: number): never => ({ id, kind: 'quote', sub: null, act: null, character: null, at, ...(queuedMs === undefined ? {} : { queuedMs }) }) as never;

const late = arrival('late', '2026-12-13T10:05:00.000Z', 900_000);
const seen = arrival('seen', '2026-12-13T09:59:00.000Z', 1_000);
const fresh = arrival('fresh', '2026-12-13T10:01:00.000Z', 1_000);

/** Toasts with a button that moves the mark, since a rerender must keep the providers the test world puts around it. */
function Harness({ mark, arrivals }: { mark: string | null | undefined; arrivals: readonly never[] }) {
  const [at, setAt] = useState(mark);
  return (
    <>
      <button type="button" onClick={() => setAt(null)}>forget the mark</button>
      <Toasts arrivals={arrivals} mark={at} hold={false} />
    </>
  );
}

const drawn = () => Array.from(document.querySelectorAll('.kb-toast'));
const idsDrawn = () => drawn().map((t) => (t.getAttribute('aria-labelledby') ?? '').replace('kb-toast-', ''));
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); });

describe('which arrivals are drawn', () => {
  test('of a late one, one seen already and a fresh one, with a mark, only the fresh one is drawn', async () => {
    renderInWorld(<Harness mark={MARK} arrivals={[late, seen, fresh]} />);
    await waitFor(() => expect(drawn().length).toBeGreaterThan(0));
    await settle();
    expect(idsDrawn()).toEqual(['fresh']);
    expect(drawn()).toHaveLength(1);
    expect(drawn()[0]!.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-13T10:01:00.000Z');
  });

  test('[holds] with no mark and no queuedMs, all three are drawn', async () => {
    const plain = (id: string, at: string) => arrival(id, at);
    renderInWorld(<Harness mark={undefined} arrivals={[plain('a', '2026-12-13T09:00:00.000Z'), plain('b', '2026-12-13T09:30:00.000Z'), plain('c', '2026-12-13T10:30:00.000Z')]} />);
    await waitFor(() => expect(drawn()).toHaveLength(3));
    expect(idsDrawn().sort()).toEqual(['a', 'b', 'c']);
  });

  test('an arrival not drawn when it was taken is not drawn after the mark moves back to null', async () => {
    renderInWorld(<Harness mark={MARK} arrivals={[late, seen, fresh]} />);
    await waitFor(() => expect(drawn()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'forget the mark' }));
    await settle();
    expect(idsDrawn()).toEqual(['fresh']);
  });
});
