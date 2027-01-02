/** What is happening, Task 1: `useHeartbeat`, and the profile, record and search pages saying where a character is. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as loaded from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import * as presence from './presence.ts';

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

const SECONDS = 30;
const useHeartbeat = (presence as unknown as { useHeartbeat?: (place: unknown) => void }).useHeartbeat ?? (() => undefined);

function Beat({ place }: { readonly place: { readonly kind: string } | null }) {
  useHeartbeat(place);
  return <p>beating</p>;
}

function Later() {
  const [place, setPlace] = useState<{ readonly kind: string } | null>(null);
  useHeartbeat(place);
  return <button type="button" onClick={() => setPlace({ kind: 'elsewhere' })}>Arrive</button>;
}

function world() {
  const fake = buildWorld({ presencePollSeconds: SECONDS });
  const me = fake.seed.account('me');
  const mine = fake.seed.character(me, 'Pipewrench', 'heel');
  const other = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
  const here = vi.spyOn(fake, 'here');
  return { fake, me, mine, other, here };
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

describe('the heartbeat', () => {
  test('tells where the HUD\'s mask is once at once, and again after the poll interval', async () => {
    const { fake, me, mine, here } = world();
    fake.signInAs(me);
    const boot = await fake.boot();
    vi.useFakeTimers();
    renderIn(fake, <Beat place={{ kind: 'elsewhere' }} />, { boot, settings: { presencePollSeconds: SECONDS } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(here.mock.calls).toEqual([[{ kind: 'elsewhere' }, mine]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(SECONDS * 1000 - 1); });
    expect(here).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(here.mock.calls).toEqual([[{ kind: 'elsewhere' }, mine], [{ kind: 'elsewhere' }, mine]]);
  });

  test('says nothing while there is no place, and speaks once there is one', async () => {
    const { fake, me, mine, here } = world();
    fake.signInAs(me);
    renderIn(fake, <Later />, { boot: await fake.boot() });
    await settle();
    expect(here).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Arrive' }));
    await waitFor(() => expect(here).toHaveBeenCalledWith({ kind: 'elsewhere' }, mine));
  });

  test('says nothing signed out, though it does signed in', async () => {
    const { fake, me, mine, here } = world();
    renderIn(fake, <Beat place={{ kind: 'elsewhere' }} />);
    await settle();
    expect(here).not.toHaveBeenCalled();
    cleanup();
    fake.signInAs(me);
    renderIn(fake, <Beat place={{ kind: 'elsewhere' }} />, { boot: await fake.boot() });
    await waitFor(() => expect(here).toHaveBeenCalledWith({ kind: 'elsewhere' }, mine));
  });
});

describe('the pages that say where a character is', () => {
  /** Every place sent is exactly this one: nothing about whose page it is goes with it. */
  const onlyPlaces = (calls: readonly (readonly unknown[])[], kind: string) => {
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call[0]).toStrictEqual({ kind });
  };

  test('a profile says only that a profile is being viewed', async () => {
    const { fake, me, other, here } = world();
    fake.signInAs(me);
    renderIn(fake, <loaded.LoadedProfile id={other} />, { path: `/c/${other}`, boot: await fake.boot() });
    await screen.findAllByText('Spritey');
    await waitFor(() => expect(here).toHaveBeenCalled());
    onlyPlaces(here.mock.calls, 'profile');
  });

  test('a record says only that a profile is being viewed', async () => {
    const { fake, me, other, here } = world();
    fake.signInAs(me);
    renderIn(fake, <loaded.LoadedRecord id={other} />, { path: `/c/${other}/record`, boot: await fake.boot() });
    await screen.findAllByText(/Spritey/u);
    await waitFor(() => expect(here).toHaveBeenCalled());
    onlyPlaces(here.mock.calls, 'profile');
  });

  test('search says only that the character is searching', async () => {
    const { fake, me, here } = world();
    fake.signInAs(me);
    renderIn(fake, <loaded.LoadedSearch />, { path: '/search', boot: await fake.boot() });
    await screen.findAllByRole('heading');
    await waitFor(() => expect(here).toHaveBeenCalled());
    onlyPlaces(here.mock.calls, 'search');
  });
});
