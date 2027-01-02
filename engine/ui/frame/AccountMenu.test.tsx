/**
 * The HUD's account menu beyond its acceptance cases (account-menu.acceptance.test.tsx, and e2e/account-menu.spec.ts for what only a
 * browser can tell): what Esc leaves alone, what closes the menu, where focus and the wait go, and what a sign-out that is slow or fails says.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { draftKey, writeDraft } from '../composer/draft.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { useShowOpenThread } from '../thread/open.tsx';
import { Frame } from './Frame.tsx';

function width(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const m = /\((min|max)-width:\s*([\d.]+)px\)/.exec(q);
    const matches = m ? (m[1] === 'min' ? px >= Number(m[2]) : px <= Number(m[2])) : false;
    return { matches, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
  vi.stubGlobal('innerWidth', px);
}

const START = '/b/general';
const THREAD = { id: 'thread-1', title: 'The tea thread', board: 'board-1' };
/** A page with a thread open, as a thread's screen says it (thread/open.tsx). */
function Reading() {
  useShowOpenThread(THREAD);
  return <p>the page</p>;
}
const FAILED = 'Signing out could not be done right now; try again.';

function frame({ character = true, signedIn = true, draft = false, path = START, page = <p>the page</p> } = {}) {
  width(1440);
  const fake = buildWorld();
  const me = fake.seed.account('me', { seasoned: true });
  if (character) fake.seed.character(me, 'Pipewrench', 'face');
  fake.seed.cards(me, { whoops: 1 });
  if (signedIn) fake.signInAs(me);
  if (draft) writeDraft(draftKey(me, 'thread-1'), { text: 'a long reply, not sent', as: null });
  renderIn(fake, <Frame>{page}</Frame>, { path });
  return { fake, me };
}

const hud = () => screen.getByRole('region', { name: 'Game HUD' });
const button = () => within(hud()).findByRole('button', { name: /^Account menu/u });
const menu = () => screen.queryByRole('menu');
const item = (name: string) => within(screen.getByRole('menu')).getByRole('menuitem', { name });
async function openMenu() {
  await userEvent.click(await button());
  await screen.findByRole('menu');
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
/** A sign-out that waits until the test answers it, counting what was asked. */
function held(fake: ReturnType<typeof buildWorld>) {
  let answer!: (ok: boolean) => void;
  const sent = vi.fn(() => new Promise<void>((yes, no) => { answer = (ok) => (ok ? yes() : no(new Error('down'))); }));
  fake.signOut = sent;
  return { sent, answer: (ok: boolean) => act(async () => { answer(ok); }) };
}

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

describe('the account menu, closing', () => {
  test('Esc with a card armed closes the menu alone: the card stays armed, the glass stays shut, and the focus is the avatar\'s', async () => {
    frame();
    await userEvent.click(await within(hud()).findByRole('button', { name: /^Hand, 1 postcard/u }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Whoops!/u }));
    expect(document.querySelector('.kb-hand-peek')).not.toBeNull();
    await openMenu();
    await userEvent.keyboard('{Escape}');
    await settle();
    expect(menu()).toBeNull();
    expect(document.querySelector('.kb-hand-peek'), 'the card is still armed').not.toBeNull();
    expect(window.location.pathname).toBe(START);
    expect(await button()).toHaveFocus();
    /* The next Esc is the card's, as with no menu. */
    await userEvent.keyboard('{Escape}');
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
  });

  test('its Esc is kept from the page\'s other listeners', async () => {
    frame();
    await openMenu();
    const heard = vi.fn();
    document.addEventListener('keydown', heard);
    try {
      await userEvent.keyboard('{Escape}');
      expect(menu()).toBeNull();
      expect(heard).not.toHaveBeenCalled();
      /* With no menu the page hears it. */
      await userEvent.keyboard('{Escape}');
      expect(heard).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', heard);
    }
  });

  test('Esc closes it from wherever focus is', async () => {
    frame();
    await openMenu();
    act(() => { (document.activeElement as HTMLElement).blur(); });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(menu()).toBeNull();
    expect(window.location.pathname).toBe(START);
    expect(await button()).toHaveFocus();
  });

  test('opening the hand closes it', async () => {
    frame();
    await openMenu();
    fireEvent.click(within(hud()).getByRole('button', { name: /^Hand, 1 postcard/u }));
    await screen.findByRole('dialog', { name: 'Your hand' });
    expect(menu()).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(menu()).toBeNull();
    expect(await button()).toHaveAttribute('aria-expanded', 'false');
  });

  test('Tab moves on from the avatar, not from the end of the HUD', async () => {
    frame();
    await openMenu();
    await userEvent.tab();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(within(hud()).getByRole('button', { name: /^Face: Turn/u }));
  });

  test('a plain click on a link closes it; a modified click opens as the browser would and moves nothing here', async () => {
    frame();
    for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
      await openMenu();
      fireEvent.click(item('Settings'), mod);
      expect(window.location.pathname).toBe(START);
    }
  });

  test('the button controls the menu while it is open, and only then', async () => {
    frame();
    expect(await button()).not.toHaveAttribute('aria-controls');
    await openMenu();
    const id = (await button()).getAttribute('aria-controls');
    expect(id).toBeTruthy();
    expect(screen.getByRole('menu')).toHaveAttribute('id', id!);
    expect(screen.getByRole('menu')).toHaveAccessibleName('Account menu');
  });

  test('signed out there is no menu to open', async () => {
    frame({ signedIn: false });
    await within(hud()).findByRole('link', { name: 'Sign in' });
    expect(document.querySelector('.kb-hud-avatar')).toBeNull();
  });
});

describe('the account menu, its items', () => {
  test('My characters carries the open thread', async () => {
    width(1440);
    const fake = buildWorld();
    const me = fake.seed.account('me', { seasoned: true });
    fake.seed.character(me, 'Pipewrench', 'face');
    fake.signInAs(me);
    renderIn(fake, <Frame><Reading /></Frame>, { path: START });
    await openMenu();
    await userEvent.click(item('My characters'));
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
    expect((window.history.state as { state: unknown }).state).toEqual({ thread: THREAD });
  });

  test('a slow sign-out shows it is busy on the item and the avatar, stays focusable, and a second press sends nothing', async () => {
    const { fake } = frame();
    const signOut = held(fake);
    await openMenu();
    await userEvent.click(item('Sign out'));
    expect(item('Sign out')).toHaveAttribute('aria-busy', 'true');
    expect(item('Sign out')).toHaveFocus();
    await waitFor(() => expect(document.querySelector('.kb-hud-avatar .kb-spinner')).not.toBeNull());
    expect(await button()).toHaveAttribute('data-kb-pending', '');
    await userEvent.click(item('Sign out'));
    expect(signOut.sent).toHaveBeenCalledTimes(1);
    await signOut.answer(true);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  test('a failure after the menu was closed is told in the HUD, and Esc dismisses it', async () => {
    const { fake } = frame();
    const signOut = held(fake);
    await openMenu();
    await userEvent.click(item('Sign out'));
    await userEvent.keyboard('{Escape}');
    expect(menu()).toBeNull();
    await signOut.answer(false);
    expect(hud()).toHaveTextContent(FAILED);
    expect(menu()).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(hud()).not.toHaveTextContent(FAILED);
    expect(window.location.pathname).toBe(START);
  });

  test('a press outside dismisses a failure too', async () => {
    const { fake } = frame();
    fake.signOut = () => Promise.reject(new Error('down'));
    await openMenu();
    await userEvent.click(item('Sign out'));
    await waitFor(() => expect(hud()).toHaveTextContent(FAILED));
    await userEvent.click(screen.getByText('the page'));
    expect(hud()).not.toHaveTextContent(FAILED);
    expect(menu()).toBeNull();
  });

  test('the question closes the menu, and Stay signed in gives focus back to the avatar', async () => {
    frame({ draft: true });
    await openMenu();
    await userEvent.click(item('Sign out'));
    const dialog = await screen.findByRole('dialog', { name: 'Sign out?' });
    expect(menu()).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull());
    await waitFor(async () => expect(await button()).toHaveFocus());
  });

  test('Esc in the question is the question\'s: it stays signed in, and the glass does not open', async () => {
    const { fake } = frame({ draft: true });
    await openMenu();
    await userEvent.click(item('Sign out'));
    await screen.findByRole('dialog', { name: 'Sign out?' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull());
    expect((await fake.session()).signedIn).toBe(true);
    expect(window.location.pathname).toBe(START);
  });
});

/** A sign-out that failed after the menu was closed: the failure stands in the HUD with no menu. */
async function standingFailure(options: Parameters<typeof frame>[0] = {}) {
  const made = frame(options);
  const signOut = held(made.fake);
  await openMenu();
  await userEvent.click(item('Sign out'));
  await userEvent.keyboard('{Escape}');
  await signOut.answer(false);
  expect(hud()).toHaveTextContent(FAILED);
  expect(menu()).toBeNull();
  return made;
}
/** Whether the key was answered: false where a listener prevented it. */
const escape = (on: Element, extra: KeyboardEventInit = {}) => fireEvent.keyDown(on, { key: 'Escape', ...extra });

describe('the account menu, its keys', () => {
  test('a modified or plain activation of a link leaves focus on the avatar', async () => {
    frame();
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      await openMenu();
      fireEvent.click(item('Settings'), mod);
      expect(menu()).toBeNull();
      expect(await button()).toHaveFocus();
    }
    /* A plain click's page takes focus as it arrives, so what is read is that the avatar, which shows the wait, was given it first. */
    await openMenu();
    const focus = vi.spyOn(await button(), 'focus');
    fireEvent.click(item('Settings'));
    expect(focus).toHaveBeenCalled();
  });

  test('Space on a link item opens its page', async () => {
    frame();
    await openMenu();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard(' ');
    await waitFor(() => expect(window.location.pathname).toBe('/settings'));
  });

  test('the Tab order holds the item focus was last on', async () => {
    frame();
    await openMenu();
    await userEvent.keyboard('{ArrowDown}');
    expect(['My characters', 'Settings', 'Sign out'].map((n) => item(n).getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
  });

  test('Tab on the button while the menu is drawn closes it', async () => {
    frame();
    await openMenu();
    const b = await button();
    act(() => { b.focus(); });
    await userEvent.tab();
    expect(menu()).toBeNull();
  });

  test('a menu opened again starts on its first item, without the old failure', async () => {
    await standingFailure();
    await openMenu();
    expect(item('My characters')).toHaveFocus();
    expect(item('My characters')).toHaveAttribute('tabindex', '0');
    expect(hud()).not.toHaveTextContent(FAILED);
  });

  test('a held Esc\'s repeat is swallowed: it neither closes the menu nor opens the glass', async () => {
    frame();
    await openMenu();
    expect(escape(document.activeElement!, { repeat: true })).toBe(false);
    expect(menu()).not.toBeNull();
    expect(window.location.pathname).toBe(START);
  });

  test('the Esc that ends an IME composition is the composition\'s', async () => {
    frame();
    await openMenu();
    expect(escape(document.activeElement!, { isComposing: true })).toBe(true);
    expect(menu()).not.toBeNull();
  });

  test('a frame that is leaving takes no key', async () => {
    frame();
    await openMenu();
    const region = hud();
    region.setAttribute('inert', '');
    expect(escape(document.body)).toBe(true);
    expect(region.querySelector('[role="menu"]')).not.toBeNull();
  });

  test('a standing failure leaves a text field its Esc', async () => {
    await standingFailure({ page: <input aria-label="field" /> });
    const field = screen.getByRole('textbox', { name: 'field' });
    act(() => { field.focus(); });
    expect(escape(field)).toBe(true);
    expect(hud()).toHaveTextContent(FAILED);
    expect(field).toHaveFocus();
  });

  test('a dialog open over a standing failure keeps its own Esc', async () => {
    await standingFailure();
    /* With no pointer, so the press does not dismiss the failure first. */
    fireEvent.click(within(hud()).getByRole('button', { name: /^Face: Turn/u }));
    const dialog = await screen.findByRole('dialog');
    /* From a button: a field's Esc is left alone whatever is open. */
    act(() => { within(dialog).getAllByRole('button')[0]!.focus(); });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(hud()).toHaveTextContent(FAILED);
  });
});

describe('the account menu taller than its room', () => {
  /* jsdom lays nothing out, so the boxes are given, in the window's px, for a HUD drawn at twice its size: a view from 100 to 300, and items 160 tall that move 2px for each 1 it scrolls.
   * What a browser draws is e2e/account-menu.spec.ts's. */
  test('a key scrolls the popover by what the item is out of view, down and back up', async () => {
    frame();
    await openMenu();
    Object.defineProperty(hud(), 'currentCSSZoom', { value: 2 });
    const box = document.querySelector<HTMLElement>('.kb-account-pop')!;
    Object.defineProperty(box, 'clientHeight', { value: 100 });
    box.getBoundingClientRect = () => new DOMRect(0, 100, 400, 200);
    ['My characters', 'Settings', 'Sign out'].forEach((name, i) => {
      item(name).getBoundingClientRect = () => new DOMRect(0, 100 + i * 160 - 2 * box.scrollTop, 400, 160);
    });
    await userEvent.keyboard('{End}');
    expect(box.scrollTop).toBe(140);
    await userEvent.keyboard('{ArrowUp}');
    expect(box.scrollTop).toBe(80);
    await userEvent.keyboard('{Home}');
    expect(box.scrollTop).toBe(0);
  });
});

describe('the account menu when the avatar is not drawn', () => {
  /** As the stylesheet hides it under 372px wide, with the resize that brings it. */
  async function hideAvatar() {
    const b = await button();
    act(() => { b.style.display = 'none'; window.dispatchEvent(new Event('resize')); });
  }

  test('the menu closes and focus is not left on it', async () => {
    frame();
    await openMenu();
    await hideAvatar();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(within(hud()).getByRole('button', { name: 'Menu' }));
  });

  test('a failure is still told, and Esc dismisses it', async () => {
    const { fake } = frame();
    const signOut = held(fake);
    await openMenu();
    await userEvent.click(item('Sign out'));
    await hideAvatar();
    expect(menu()).toBeNull();
    await signOut.answer(false);
    expect(hud()).toHaveTextContent(FAILED);
    await userEvent.keyboard('{Escape}');
    expect(hud()).not.toHaveTextContent(FAILED);
    expect(window.location.pathname).toBe(START);
  });
});
