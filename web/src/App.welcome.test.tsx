/** The welcome's route waits for the guide's asides beside its own chunk, as the guide's route does, so the letter's picture is drawn with it. */
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createFake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';

const asides = vi.hoisted(() => {
  let release: () => void = () => undefined;
  const fetched = new Promise<void>((r) => { release = r; });
  return { fetched, release: () => release() };
});
vi.mock('../../instances/divided-world/ui/polaroid/asides.tsx', async (actual) => ({ ...(await actual<object>()), preloadGuide: () => asides.fetched }));

beforeEach(() => { localStorage.clear(); });

test('/welcome is not drawn until what the guide\'s asides need has been fetched', async () => {
  const fake = createFake({ instance, settings: fallbackSettings });
  fake.signInAs(fake.seed.account('newcomer'));
  window.history.pushState(null, '', '/welcome');
  render(<App api={fake} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 1_000)); });
  expect(screen.queryByRole('heading', { name: 'Before you start' })).toBeNull();
  asides.release();
  expect(await screen.findByRole('heading', { name: 'Before you start' })).toBeInTheDocument();
}, 20_000);
