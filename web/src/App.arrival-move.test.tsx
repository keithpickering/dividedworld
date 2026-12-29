/**
 * The player's own move still out when a sign-in commits: the landing is that move's, and takes its entry as the move would have. The
 * move's signed-out read is stalled here and the arrival's own answers, which a chunk that both wait on cannot do.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import type * as GlassDocs from '../../engine/ui/glass-docs.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const stall = vi.hoisted(() => ({ next: false }));
vi.mock('../../engine/ui/glass-docs.ts', async (original) => {
  const actual = await original<typeof GlassDocs>();
  const once = <T,>(read: () => Promise<T>): Promise<T> => {
    if (!stall.next) return read();
    stall.next = false;
    return new Promise<never>(() => {});
  };
  return {
    ...actual,
    loadSettings: (...args: Parameters<typeof actual.loadSettings>) => once(() => actual.loadSettings(...args)),
    loadContact: (...args: Parameters<typeof actual.loadContact>) => once(() => actual.loadContact(...args)),
  };
});

const WAIT = { timeout: 3_000 };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); stall.next = false; });
afterEach(() => vi.restoreAllMocks());

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 200)); });

async function signInHeld(fake: Fake) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const real = fake.boot.bind(fake);
  vi.spyOn(fake, 'boot').mockImplementation(async () => { await gate; return real(); });
  render(<App api={fake} />);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'demo-player@example.test');
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await settle();
  return () => act(async () => { release(); });
}

async function world() {
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  await fake.signOut();
  return fake;
}
const landed = async () => {
  expect(await screen.findByRole('radiogroup', { name: 'Smoke' }, WAIT)).toBeInTheDocument();
  expect(window.location.pathname).toBe('/settings');
};

test('a move still out at the commit is what lands, on an entry of its own', async () => {
  const fake = await world();
  window.history.pushState(null, '', '/sign-in');
  const release = await signInHeld(fake);
  const length = window.history.length;
  stall.next = true;
  await userEvent.click(screen.getByRole('link', { name: 'Reach a person' }));
  expect(window.location.pathname).toBe('/sign-in');
  await release();
  await waitFor(() => expect(window.location.pathname).toBe('/contact'), WAIT);
  /* The page left stays for its exit, then goes. */
  await waitFor(() => expect(screen.queryByLabelText('Code from the email')).toBeNull(), WAIT);
  expect(window.history.length).toBe(length + 1);
});

test('a Back still out lands at the address it reached, with nothing pushed', async () => {
  const fake = await world();
  window.history.pushState(null, '', '/settings');
  window.history.pushState(null, '', '/sign-in');
  const release = await signInHeld(fake);
  const length = window.history.length;
  stall.next = true;
  await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 100)); });
  expect(window.location.pathname).toBe('/settings');
  expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
  await release();
  await landed();
  expect(window.history.length).toBe(length);
});
