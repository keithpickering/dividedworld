/**
 * Acceptance tests for docs/plans/2026-12-28-account-menu-plan.md, Task 2: Sign out at Settings, Account asks first where something
 * unsent would be lost, and signs out at once where nothing would. Read by roles and names.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { leftKey, readLeft, writeLeft } from '../cards/left-form.ts';
import { draftKey, readDraft, writeDraft } from '../composer/draft.ts';
import { presses } from '../data/unanswered.ts';
import { LoadedSettings } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

const UNSENT = 'You have unsent words on this device. Signing out deletes them.';
const NO_ANSWER = "Something you sent has had no answer yet. If you sign out now, you won't be told what came of it.";
const FAILED = 'Signing out could not be done right now; try again.';

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.signInAs(me);
  return { fake, me };
}
type World = ReturnType<typeof world>;

/** Keeps a reply draft that holds words for `account`, and gives its key. */
function keepDraft(account: string): string {
  const key = draftKey(account, 'thread-1');
  writeDraft(key, { text: 'a long reply, not sent', as: null });
  expect(readDraft(key), 'the draft is kept to start with').not.toBeNull();
  return key;
}

/** Keeps a press of `account`'s that got no answer. */
async function keepPress(w: World): Promise<void> {
  const { kept } = await presses(w.fake).make(w.me, { kind: 'reply', about: 'thread-1', said: 'hello', note: null }, async () => ({
    ok: false, error: 'no answer', uncertain: true, unanswered: { request: '11111111-1111-4111-8111-111111111111', action: 'reply', at: Date.now() },
  }));
  expect(kept, 'the press is held to start with').not.toBeNull();
}

/** Opens Settings, Account and presses its Sign out. */
async function pressSignOut(w: World): Promise<void> {
  renderIn(w.fake, <LoadedSettings />, { path: '/settings?section=account' });
  await screen.findByRole('heading', { level: 2, name: 'Account' });
  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
}

const question = () => screen.findByRole('dialog', { name: 'Sign out?' });
const noQuestion = () => expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull();
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
const isSignedIn = async (w: World) => (await w.fake.session()).signedIn;

let undo: (() => void)[] = [];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => {
  for (const f of undo) f();
  undo = [];
  cleanup();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('Sign out at Settings, Account', () => {
  test('1. nothing unsent: it signs out with no dialog, and the address is / [holds]', async () => {
    const w = world();
    await pressSignOut(w);
    await waitFor(async () => expect(await isSignedIn(w)).toBe(false));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    noQuestion();
  });

  test('2. a kept draft asks: nobody is signed out, the dialog says the words would be deleted, and focus is on Stay signed in', async () => {
    const w = world();
    keepDraft(w.me);
    await pressSignOut(w);
    const dialog = await question();
    expect(dialog).toHaveTextContent(UNSENT);
    expect(dialog).not.toHaveTextContent(NO_ANSWER);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Stay signed in' })).toHaveFocus());
    expect(await isSignedIn(w)).toBe(true);
  });

  for (const [way, leave] of [
    ['Stay signed in', async (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: 'Stay signed in' }))],
    ['Esc', async () => userEvent.keyboard('{Escape}')],
  ] as const) {
    test(`3. stay: ${way} closes the dialog, the player is signed in and the draft is still kept`, async () => {
      const w = world();
      const key = keepDraft(w.me);
      await pressSignOut(w);
      await leave(await question());
      await waitFor(noQuestion);
      await settle();
      expect(await isSignedIn(w)).toBe(true);
      expect(readDraft(key)?.text).toBe('a long reply, not sent');
    });
  }

  test('4. go: Sign out in the dialog signs out, the address is /, and the draft is gone', async () => {
    const w = world();
    const key = keepDraft(w.me);
    await pressSignOut(w);
    await userEvent.click(within(await question()).getByRole('button', { name: 'Sign out' }));
    await waitFor(async () => expect(await isSignedIn(w)).toBe(false));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(readDraft(key)).toBeNull();
  });

  test('5. words left in a card\'s form ask, with the unsent-words sentence', async () => {
    const w = world();
    const key = leftKey(w.me, 'mask-1', 'whoops', 'post-1');
    writeLeft(key, { message: 'words for the card', reply: '', gift: null, when: { says: '', passage: '', mode: 'anyone', who: [] }, thread: null, faceDown: false, unheard: [] });
    expect(readLeft(key), 'the form is kept to start with').not.toBeNull();
    await pressSignOut(w);
    expect(await question()).toHaveTextContent(UNSENT);
    expect(await isSignedIn(w)).toBe(true);
  });

  test('6. a press with no answer asks, with its own sentence and without the unsent-words one', async () => {
    const w = world();
    await keepPress(w);
    await pressSignOut(w);
    const dialog = await question();
    expect(dialog).toHaveTextContent(NO_ANSWER);
    expect(dialog).not.toHaveTextContent(UNSENT);
    expect(await isSignedIn(w)).toBe(true);
  });

  test('7. work the page would ask about asks, with the unsent-words sentence', async () => {
    const w = world();
    const asks = (e: Event) => { e.preventDefault(); };
    window.addEventListener('beforeunload', asks);
    undo.push(() => { window.removeEventListener('beforeunload', asks); });
    await pressSignOut(w);
    expect(await question()).toHaveTextContent(UNSENT);
    expect(await isSignedIn(w)).toBe(true);
  });

  test('8. another account\'s draft does not ask [holds]', async () => {
    const w = world();
    keepDraft(w.fake.seed.account('other'));
    await pressSignOut(w);
    await waitFor(async () => expect(await isSignedIn(w)).toBe(false));
    noQuestion();
  });

  test('9. a failure from the question is told: the refusal is in the dialog, which stays open, and the player is signed in', async () => {
    const w = world();
    keepDraft(w.me);
    /* The sign-out that fails, on this test's own backend. */
    w.fake.signOut = () => Promise.reject(new Error('down'));
    await pressSignOut(w);
    await userEvent.click(within(await question()).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Sign out?' })).toHaveTextContent(FAILED));
    await settle();
    expect(screen.getByRole('dialog', { name: 'Sign out?' })).toHaveTextContent(FAILED);
    expect(await isSignedIn(w)).toBe(true);
  });

  test('10. both kinds waiting: with a kept draft and a press with no answer, the dialog holds both sentences', async () => {
    const w = world();
    keepDraft(w.me);
    await keepPress(w);
    await pressSignOut(w);
    const dialog = await question();
    expect(dialog).toHaveTextContent(UNSENT);
    expect(dialog).toHaveTextContent(NO_ANSWER);
    expect(await isSignedIn(w)).toBe(true);
  });

  test('11. a failure with nothing unsent is told: the refusal is on the page with no dialog, and the player is signed in [holds]', async () => {
    const w = world();
    w.fake.signOut = () => Promise.reject(new Error('down'));
    await pressSignOut(w);
    await waitFor(() => expect(document.body).toHaveTextContent(FAILED));
    noQuestion();
    expect(await isSignedIn(w)).toBe(true);
  });
});
