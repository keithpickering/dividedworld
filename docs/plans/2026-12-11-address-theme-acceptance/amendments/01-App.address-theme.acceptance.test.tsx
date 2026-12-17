/**
 * Acceptance: the app applies the address's look while signed out (docs/plans/2026-12-11-address-theme-plan.md, Task 2).
 * Written from the plan's Spec before the code; laid in unchanged by the build.
 *
 * `<App api={fake} />` with the address set before the render. Signed in is the fake after `seedDemo`; signed out is a fake
 * never signed in, or the demo's fake after `signOut`. The look is read from the root: `data-kb-theme`, `data-kb-mode`, and
 * `link#kb-theme`'s href, which is the href of the instance's theme with that key.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { createFake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const root = document.documentElement;
const hrefOf = (key: string): string => {
  const theme = instanceUi.themes.find((t) => t.key === key);
  if (!theme) throw new Error(`the instance offers no theme ${key}`);
  return theme.href;
};
/** The look on the root now. */
const look = () => ({
  theme: root.getAttribute('data-kb-theme'),
  mode: root.getAttribute('data-kb-mode'),
  href: document.querySelector('link#kb-theme')?.getAttribute('href') ?? null,
});
/** Waits until the root shows the theme with `key` (its href too) and `mode` (null: no data-kb-mode). */
const shows = (key: string, mode: 'light' | 'dark' | null) => waitFor(() => expect(look()).toEqual({ theme: key, mode, href: hrefOf(key) }));

const signedOut = () => createFake({ instance, settings: fallbackSettings });
/** The demo's fake, signed in, with the account's theme and mode set. */
async function signedIn(prefs: { theme: string; mode?: 'system' | 'light' | 'dark' }) {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  const r = await fake.setPreferences(prefs);
  if (!r.ok) throw new Error('the fake refused the preferences');
  return { fake, demo };
}
const hud = () => screen.findByRole('region', { name: 'Game HUD' });
/** The page is drawn signed out: the HUD offers Sign in. */
const drawnSignedOut = async () => within(await hud()).findByRole('link', { name: 'Sign in' });
/** The page is drawn signed in: the HUD has its mask. */
const drawnSignedIn = async () => { const h = await hud(); await waitFor(() => expect(within(h).getByRole('combobox', { name: 'Swap mask' })).toBeInTheDocument()); };

/* The demo keeps preferences in session storage; the root and its theme link carry no look from the test before. */
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState(null, '', '/');
  document.querySelector('link#kb-theme')?.remove();
  for (const a of ['data-kb-theme', 'data-kb-mode', 'data-kb-motion']) root.removeAttribute(a);
});

describe('signed out, the address names the look', () => {
  test('/?theme=midnight shows Midnight, dark', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('midnight', 'dark');
  });

  test('/?theme=blue-steel shows Blue Steel, light', async () => {
    window.history.pushState(null, '', '/?theme=blue-steel');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('blue-steel', 'light');
  });

  test('/?theme=house&mode=dark shows House, dark', async () => {
    window.history.pushState(null, '', '/?theme=house&mode=dark');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('house', 'dark');
  });

  test('/?mode=light shows House, light', async () => {
    window.history.pushState(null, '', '/?mode=light');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('house', 'light');
  });

  test('/?theme=midnight&mode=light shows Midnight in its one mode, dark', async () => {
    window.history.pushState(null, '', '/?theme=midnight&mode=light');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('midnight', 'dark');
  });

  test('[holds] /?theme=nope shows House, following the device', async () => {
    window.history.pushState(null, '', '/?theme=nope');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('house', null);
  });

  test('[holds] / shows House, following the device', async () => {
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('house', null);
  });

  test('/t/anything?theme=fan-site shows Fan Site', async () => {
    window.history.pushState(null, '', '/t/anything?theme=fan-site');
    render(<App api={signedOut()} />);
    await waitFor(() => expect(look().theme).toBe('fan-site'));
    expect(look().href).toBe(hrefOf('fan-site'));
  });
});

describe('signed in, the account wins over the address', () => {
  test('[holds] account theme default, mode system, at /?theme=midnight&mode=dark shows House, following the device', async () => {
    window.history.pushState(null, '', '/?theme=midnight&mode=dark');
    const { fake } = await signedIn({ theme: 'default', mode: 'system' });
    render(<App api={fake} />);
    await drawnSignedIn();
    await shows('house', null);
  });

  test('[holds] account theme hot-rod at /?theme=midnight shows Hot Debate', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    const { fake } = await signedIn({ theme: 'hot-rod' });
    render(<App api={fake} />);
    await drawnSignedIn();
    await waitFor(() => expect(look().theme).toBe('hot-rod'));
    expect(look().href).toBe(hrefOf('hot-rod'));
  });
});

describe('the look over time', () => {
  test('signed out at /?theme=midnight: Sign in leaves the address without it and shows Midnight, the look of the board its Back to the board returns to, and Back shows Midnight again', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    const signIn = await drawnSignedOut();
    await shows('midnight', 'dark');
    await userEvent.click(signIn);
    await waitFor(() => expect(window.location.search).not.toMatch(/[?&](?:theme|mode)=/u));
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    await shows('midnight', 'dark');
    act(() => { window.history.back(); });
    await waitFor(() => expect(window.location.search).toBe('?theme=midnight'));
    await shows('midnight', 'dark');
  });

  test('[holds] signed out at /?theme=midnight: a move to a board address without it shows House', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    await drawnSignedOut();
    await shows('midnight', 'dark');
    act(() => { window.history.pushState(null, '', '/t/anything'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await shows('house', null);
  });

  test('signed out at /?theme=midnight: signing in shows the account\'s theme', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    const { fake, demo } = await signedIn({ theme: 'hot-rod' });
    await fake.signOut();
    render(<App api={fake} />);
    await drawnSignedOut();
    await shows('midnight', 'dark');
    act(() => { fake.signInAs(demo.me); });
    await waitFor(() => expect(look().theme).toBe('hot-rod'));
    expect(look().href).toBe(hrefOf('hot-rod'));
  });

  test('signed in at /?theme=midnight: signing out shows Midnight', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    const { fake } = await signedIn({ theme: 'default', mode: 'system' });
    render(<App api={fake} />);
    await drawnSignedIn();
    await shows('house', null);
    await act(async () => { await fake.signOut(); });
    await shows('midnight', 'dark');
  });
});
