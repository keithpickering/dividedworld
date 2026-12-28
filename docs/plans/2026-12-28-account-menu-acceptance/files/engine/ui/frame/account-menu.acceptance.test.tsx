/**
 * Acceptance tests for docs/plans/2026-12-28-account-menu-plan.md, Task 3, cases 1 to 9 and 14 to 17: the HUD's avatar opens an account menu. The
 * Frame stands in the test world, and is read in the Game HUD region by roles and names. Cases 10 to 13 are e2e/account-menu.acceptance.spec.ts.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { draftKey, writeDraft } from '../composer/draft.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Frame } from './Frame.tsx';

/** A window this wide, as matchMedia and the window answer it (jsdom has none; the document's clientWidth is 0, so innerWidth decides). */
function width(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const m = /\((min|max)-width:\s*([\d.]+)px\)/.exec(q);
    const matches = m ? (m[1] === 'min' ? px >= Number(m[2]) : px <= Number(m[2])) : false;
    return { matches, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
  vi.stubGlobal('innerWidth', px);
}

const START = '/b/general';

const HOUR = 3_600_000;
const FAILED = 'Signing out could not be done right now; try again.';

/** The Frame over a board page: signed in with a character, signed in with none, or signed out. `before` changes the backend first. */
function frame(who: 'a character' | 'no character' | 'signed out', { px = 1440, draft = false, before = (_: ReturnType<typeof buildWorld>) => {} } = {}) {
  width(px);
  const fake = buildWorld();
  before(fake);
  const me = fake.seed.account('me', { seasoned: true });
  if (who === 'a character') fake.seed.character(me, 'Pipewrench', 'face');
  if (who !== 'signed out') fake.signInAs(me);
  if (draft) writeDraft(draftKey(me, 'thread-1'), { text: 'a long reply, not sent', as: null });
  renderIn(fake, <Frame><p>the page</p></Frame>, { path: START });
  return fake;
}

const hud = () => screen.getByRole('region', { name: 'Game HUD' });
const button = () => within(hud()).findByRole('button', { name: 'Account menu' });
const menu = () => screen.queryByRole('menu');
/** The menu holds exactly these, in this order, by their accessible names. */
function holds(...wanted: readonly string[]): void {
  const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
  expect(items).toHaveLength(wanted.length);
  wanted.forEach((name, i) => expect(items[i]).toHaveAccessibleName(name));
}
const item = (name: string) => within(screen.getByRole('menu')).getByRole('menuitem', { name });
/** Presses the avatar and waits for its menu. */
async function openMenu(): Promise<void> {
  await userEvent.click(await button());
  await screen.findByRole('menu');
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('the avatar\'s account menu', () => {
  for (const [board, px] of [['the Main board', 1440], ['the Phone board', 390]] as const) {
    test(`1. the avatar is a menu button, on ${board}: closed until pressed, then My characters, Settings and Sign out in that order`, async () => {
      frame('a character', { px });
      const b = await button();
      expect(b).toHaveAttribute('aria-haspopup', 'menu');
      expect(b).toHaveAttribute('aria-expanded', 'false');
      expect(menu()).toBeNull();
      await userEvent.click(b);
      await screen.findByRole('menu');
      expect(await button()).toHaveAttribute('aria-expanded', 'true');
      holds('My characters', 'Settings', 'Sign out');
    });
  }

  for (const [name, to] of [['My characters', '/characters'], ['Settings', '/settings']] as const) {
    test(`2. the links: ${name} goes to ${to}, by its href and by a press`, async () => {
      frame('a character');
      await openMenu();
      expect(item(name)).toHaveAttribute('href', to);
      await userEvent.click(item(name));
      await waitFor(() => expect(window.location.pathname).toBe(to));
    });
  }

  test('3. the keyboard: Enter opens it on My characters; Down and Up move and wrap; End is Sign out and Home is My characters', async () => {
    frame('a character');
    (await button()).focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    await waitFor(() => expect(item('My characters')).toHaveFocus());
    for (const [key, name] of [
      ['ArrowDown', 'Settings'], ['ArrowDown', 'Sign out'], ['ArrowDown', 'My characters'],
      ['ArrowUp', 'Sign out'], ['ArrowUp', 'Settings'], ['ArrowUp', 'My characters'],
      ['End', 'Sign out'], ['Home', 'My characters'],
    ] as const) {
      await userEvent.keyboard(`{${key}}`);
      await waitFor(() => expect(item(name), `after ${key}`).toHaveFocus());
    }
  });

  test('4. Esc closes the menu, with focus on the button and the address unchanged; a second Esc opens /characters', async () => {
    frame('a character');
    await openMenu();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(menu()).toBeNull());
    await settle();
    expect(await button()).toHaveFocus();
    expect(window.location.pathname).toBe(START);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
  });

  test('5. it closes on a second press of the button', async () => {
    frame('a character');
    await openMenu();
    await userEvent.click(await button());
    await waitFor(() => expect(menu()).toBeNull());
    await settle();
    expect(menu()).toBeNull();
    expect(await button()).toHaveAttribute('aria-expanded', 'false');
  });

  test('5. it closes on a press outside it', async () => {
    frame('a character');
    await openMenu();
    await userEvent.click(screen.getByText('the page'));
    await waitFor(() => expect(menu()).toBeNull());
    expect(await button()).toHaveAttribute('aria-expanded', 'false');
  });

  test('6. Sign out, nothing unsent: signed out, no dialog, the address is /', async () => {
    const fake = frame('a character');
    await openMenu();
    await userEvent.click(item('Sign out'));
    await waitFor(async () => expect((await fake.session()).signedIn).toBe(false));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull();
  });

  test('7. Sign out, a draft kept: the dialog "Sign out?" asks, and nobody is signed out', async () => {
    const fake = frame('a character', { draft: true });
    await openMenu();
    await userEvent.click(item('Sign out'));
    const dialog = await screen.findByRole('dialog', { name: 'Sign out?' });
    expect(dialog).toHaveTextContent('You have unsent words on this device. Signing out deletes them.');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Stay signed in' })).toHaveFocus());
    expect(within(dialog).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect((await fake.session()).signedIn).toBe(true);
  });

  test('8. no character: the button stands beside "Make a character", and its menu holds exactly Settings and Sign out', async () => {
    frame('no character');
    expect(await within(hud()).findByRole('link', { name: 'Make a character' })).toBeInTheDocument();
    await openMenu();
    holds('Settings', 'Sign out');
    expect(within(hud()).getByRole('link', { name: 'Make a character' })).toBeInTheDocument();
  });

  test('9. signed out there is no Account menu button [holds]', async () => {
    frame('signed out');
    expect(await within(hud()).findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(within(hud()).queryByRole('button', { name: /^Account menu/u })).toBeNull();
  });

  for (const [name, key] of [['Space', ' '], ['Down', '{ArrowDown}']] as const) {
    test(`14. more of the keyboard: ${name} opens the menu with focus on My characters, and Tab closes it`, async () => {
      frame('a character');
      (await button()).focus();
      await userEvent.keyboard(key);
      await screen.findByRole('menu');
      await waitFor(() => expect(item('My characters')).toHaveFocus());
      await userEvent.tab();
      await waitFor(() => expect(menu()).toBeNull());
      expect(await button()).toHaveAttribute('aria-expanded', 'false');
    });
  }

  test('15. a failure from the menu is told: the menu stays open, the refusal is in the HUD, and the player is signed in', async () => {
    const fake = frame('a character');
    fake.signOut = () => Promise.reject(new Error('down'));
    await openMenu();
    await userEvent.click(item('Sign out'));
    await waitFor(() => expect(hud()).toHaveTextContent(FAILED));
    await settle();
    expect(menu()).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull();
    expect((await fake.session()).signedIn).toBe(true);
  });

  test('16. the characters could not be read: the button stands beside Try again, and its menu holds exactly Settings and Sign out', async () => {
    frame('a character', { before: (fake) => { fake.myCharacters = () => Promise.reject(new Error('down')); } });
    expect(await within(hud()).findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await openMenu();
    holds('Settings', 'Sign out');
    expect(within(hud()).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  test('17. a banned mask: the button\'s name starts "Account menu" and says the mask\'s name and "is banned until"', async () => {
    width(1440);
    const fake = buildWorld();
    const me = fake.seed.account('me', { seasoned: true });
    const pipe = fake.seed.character(me, 'Pipewrench', 'face', { at: fake.clock.now() - 3 * HOUR });
    const post = fake.seed.thread('general', pipe, 'A thread', 'Hello').act;
    const visit = fake.seed.visit(fake.seed.staff('clerk', 'The Clerk', 'mod'), post, { at: fake.clock.now() - HOUR, endsInMs: 60_000 });
    fake.seed.ban(pipe, fake.clock.now() + 5 * HOUR, { days: 1, infraction: fake.seed.infraction(visit, { points: 10, band: 'severe' }) });
    fake.signInAs(me);
    renderIn(fake, <Frame><p>the page</p></Frame>, { path: START });
    expect(await within(hud()).findByRole('option', { name: 'Pipewrench (banned)' }), 'the mask is banned to start with').toBeInTheDocument();
    expect(await within(hud()).findByRole('button', { name: /^Account menu.*Pipewrench is banned until/u })).toBeInTheDocument();
  });
});
