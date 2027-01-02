/**
 * Acceptance tests for the hand's sealed packs while one is being opened (Task 7): the pressed pack is busy, keeps focus and
 * carries the meter, another press calls nothing, and a refusal leaves neither busy.
 * Boundary: engine/ui/cards/Hand.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/context.tsx,
 * engine/ui/router.tsx.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Hand } from './Hand.tsx';

const instance: typeof testInstance = { ...testInstance, settings: { ...testInstance.settings, startingPack: 'starter' }, packs: [{ key: 'starter', contents: ['whoops'] }] as never };
const packs = { starter: { name: 'Starter Pack', tagline: 'One card.', art: { color: '#ffd93d', ink: '#1a1403', canvas: '', mark: '', credit: 'Test' } } };
const sealed = [
  { pack: '00000000-0000-0000-0000-000000000001', kind: 'starter', at: '2026-11-18T00:00:00Z' },
  { pack: '00000000-0000-0000-0000-000000000002', kind: 'starter', at: '2026-11-19T00:00:00Z' },
];

beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/** The hand with two sealed packs, the first one pressed and `openPack` held. */
async function opening() {
  const fake = buildWorld(undefined, instance);
  fake.signInAs(fake.seed.account('ana'));
  let answer!: (v: unknown) => void;
  const spy = vi.spyOn(fake, 'openPack').mockImplementation(() => new Promise((resolve) => { answer = resolve as (v: unknown) => void; }));
  renderIn(fake, <div role="region" aria-label="Your hand"><Hand held={[]} sealed={sealed as never} faces={[]} vendingHref="/vending" onClose={() => {}} /></div>, { instance, packs: packs as never });
  const [first, second] = await screen.findAllByRole('button', { name: 'Starter Pack, sealed: open it' });
  await userEvent.click(first!);
  await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  return { spy, first: first!, second: second!, answer: async (v: unknown) => { await act(async () => { answer(v); }); } };
}

test('the pack being opened is busy with focus and the meter, and a press on it or on the other calls nothing more', async () => {
  const { spy, first, second } = await opening();
  expect(first).toHaveAttribute('aria-busy', 'true');
  expect(first).toHaveFocus();
  await waitFor(() => expect(first.querySelector('.kb-spinner')).not.toBeNull());
  await userEvent.click(first);
  await userEvent.click(second);
  expect(spy).toHaveBeenCalledTimes(1);
});

test('a refusal leaves neither pack busy, and is shown', async () => {
  const { first, second, answer } = await opening();
  expect(first).toHaveAttribute('aria-busy', 'true');
  await answer({ ok: false, error: 'That pack is gone.' });
  expect(await screen.findByRole('alert')).toHaveTextContent(/pack is gone/i);
  expect(first).not.toHaveAttribute('aria-busy', 'true');
  expect(second).not.toHaveAttribute('aria-busy', 'true');
});
