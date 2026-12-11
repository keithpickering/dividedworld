/**
 * Acceptance: the site's name is a link only where it goes somewhere (docs/plans/2026-12-11-front-door-masthead-plan.md, Task 2).
 * Written from the plan's Spec before the code; laid in unchanged by the build.
 *
 * `<App api={fake} />` with the address set by `window.history.pushState` before the render. Signed in is the fake after `seedDemo`;
 * signed out is a fake never signed in. The logo is the element with class `kb-logo` inside the `banner` landmark.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { createFake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const root = document.documentElement;
const signedOut = () => createFake({ instance, settings: fallbackSettings });
const signedIn = () => {
  const fake = createFake({ instance, settings: fallbackSettings });
  seedDemo(fake);
  return fake;
};
/** The page's masthead: of the `banner` landmarks (the frame's header, and each Act's own), the one that holds the logo. */
const bannerNow = (): HTMLElement => {
  const found = screen.getAllByRole('banner').filter((b) => b.querySelector('.kb-logo') !== null);
  if (found.length !== 1) throw new Error(`expected one banner landmark with a .kb-logo, found ${found.length}`);
  return found[0]!;
};
const banner = () => waitFor(bannerNow);
/** The banner is drawn and the page under it has settled signed out (Sign in) or signed in (a mask to swap). */
const drawn = async (as: 'out' | 'in') => {
  const hud = await screen.findByRole('region', { name: 'Game HUD' });
  if (as === 'out') await within(hud).findByRole('link', { name: 'Sign in' });
  else await waitFor(() => expect(within(hud).getByRole('combobox', { name: 'Swap mask' })).toBeInTheDocument());
};
const logoOf = (b: HTMLElement): HTMLElement => {
  const logo = b.querySelector<HTMLElement>('.kb-logo');
  if (!logo) throw new Error('the banner has no .kb-logo');
  return logo;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState(null, '', '/');
  document.querySelector('link#kb-theme')?.remove();
  for (const a of ['data-kb-theme', 'data-kb-mode', 'data-kb-motion']) root.removeAttribute(a);
});

/** The logo stands as plain words: no link named for the site, and the words are the two spans. */
async function expectNotALink() {
  const b = await banner();
  expect(within(b).queryByRole('link', { name: 'Divided World' })).toBeNull();
  const logo = logoOf(b);
  expect(logo.textContent).toBe('Divided World');
  expect(logo.closest('a')).toBeNull();
  expect(logo.tagName).not.toBe('A');
  expect([...logo.children].map((c) => c.textContent)).toEqual(['Divided', 'World']);
}

describe('at the front, the name is not a link', () => {
  test('signed out at /', async () => {
    render(<App api={signedOut()} />);
    await drawn('out');
    await expectNotALink();
  });

  test('signed out at /?theme=midnight', async () => {
    window.history.pushState(null, '', '/?theme=midnight');
    render(<App api={signedOut()} />);
    await drawn('out');
    await expectNotALink();
  });

  test('signed in at /', async () => {
    render(<App api={signedIn()} />);
    await drawn('in');
    await expectNotALink();
  });
});

describe('elsewhere, the name is a link home', () => {
  test('[holds] signed in at /b/general', async () => {
    window.history.pushState(null, '', '/b/general');
    render(<App api={signedIn()} />);
    await drawn('in');
    const link = within(await banner()).getByRole('link', { name: 'Divided World' });
    expect(link).toHaveAttribute('href', '/');
    expect(link).toHaveClass('kb-logo');
  });

  test('[holds] signed out at /t/anything', async () => {
    window.history.pushState(null, '', '/t/anything');
    render(<App api={signedOut()} />);
    const link = await within(await banner()).findByRole('link', { name: 'Divided World' });
    expect(link).toHaveAttribute('href', '/');
  });
});

describe('over time', () => {
  test('signed in at /b/general: pressing the logo moves to /, where it is no longer a link; Back shows the link again', async () => {
    window.history.pushState(null, '', '/b/general');
    render(<App api={signedIn()} />);
    await drawn('in');
    await userEvent.click(within(await banner()).getByRole('link', { name: 'Divided World' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    await waitFor(() => expect(within(bannerNow()).queryByRole('link', { name: 'Divided World' })).toBeNull());
    expect(logoOf(bannerNow()).closest('a')).toBeNull();
    act(() => { window.history.back(); });
    await waitFor(() => expect(window.location.pathname).toBe('/b/general'));
    const link = await within(bannerNow()).findByRole('link', { name: 'Divided World' });
    expect(link).toHaveAttribute('href', '/');
  });
});
