/**
 * Acceptance tests for Invites while a new invite is being made (Task 6): Make an invite is busy with focus, and each Reissue
 * is held and not disabled.
 * Boundary: engine/ui/account/Invites.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/context.tsx,
 * engine/ui/router.tsx.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Invites } from './Invites.tsx';

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Two unused invites under a cap of five, and the next `createInvite` held. */
async function making() {
  const settings = { invitesPerPlayer: 5 };
  const fake = buildWorld(settings);
  fake.signInAs(fake.seed.account('me'));
  expect((await fake.createInvite()).ok).toBe(true);
  expect((await fake.createInvite()).ok).toBe(true);
  const boot = await fake.boot();
  const rows = await fake.invites();
  let answer!: (v: unknown) => void;
  const spy = vi.spyOn(fake, 'createInvite').mockImplementation(() => new Promise((resolve) => { answer = resolve as (v: unknown) => void; }));
  renderIn(fake, <Invites invites={rows} />, { path: '/settings?section=account', boot, settings });
  const make = screen.getByRole('button', { name: 'Make an invite' });
  const reissue = screen.getAllByRole('button', { name: /^Reissue invite / });
  expect(reissue).toHaveLength(2);
  await userEvent.click(make);
  await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  return { make, reissue, answer: async (v: unknown) => { await act(async () => { answer(v); }); } };
}

test('while the invite is being made, Make an invite is busy with focus and each Reissue is held, not disabled', async () => {
  const { make, reissue } = await making();
  expect(make).toHaveAttribute('aria-busy', 'true');
  expect(make).toHaveFocus();
  for (const b of reissue) {
    expect(b).toHaveAttribute('aria-disabled', 'true');
    expect(b).not.toHaveAttribute('disabled');
  }
});

test('a refusal leaves Make an invite with focus and nothing busy or held', async () => {
  const { make, reissue, answer } = await making();
  for (const b of reissue) expect(b).not.toHaveAttribute('disabled');
  await answer({ ok: false, error: 'No more invites today.' });
  await screen.findByRole('alert');
  expect(make).toHaveFocus();
  for (const b of [make, ...reissue]) {
    expect(b).not.toHaveAttribute('aria-busy');
    expect(b).not.toHaveAttribute('aria-disabled');
  }
});
