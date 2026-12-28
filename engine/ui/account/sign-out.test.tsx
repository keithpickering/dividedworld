/**
 * The one sign-out (sign-out.tsx): docs/plans/2026-12-28-account-menu-plan.md, Task 2. What it asks about and what a press while one
 * is out does, read at Settings, Account, which is one of its two callers.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clearDrafts, draftKey, writeDraft } from '../composer/draft.ts';
import { leftKey } from '../cards/left-form.ts';
import { presses } from '../data/unanswered.ts';
import { LoadedSettings } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

const FAILED = 'Signing out could not be done right now; try again.';

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.signInAs(me);
  return { fake, me };
}
type World = ReturnType<typeof world>;

/** A `signOut` that answers when the test says so. */
function deferSignOut(w: World) {
  const answers: { done: () => void; fail: () => void }[] = [];
  const real = w.fake.signOut.bind(w.fake);
  const signOut = vi.fn(() => new Promise<void>((done, fail) => {
    answers.push({ done: () => { void real(); done(); }, fail: () => fail(new Error('down')) });
  }));
  w.fake.signOut = signOut;
  return { signOut, answers };
}

async function open(w: World) {
  renderIn(w.fake, <LoadedSettings />, { path: '/settings?section=account' });
  await screen.findByRole('heading', { level: 2, name: 'Account' });
  return screen.findByRole('button', { name: 'Sign out' });
}
const press = async (w: World) => { const button = await open(w); await userEvent.click(button); return button; };
const dialog = () => screen.findByRole('dialog', { name: 'Sign out?' });
const noDialog = () => expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull();
const signedIn = async (w: World) => (await w.fake.session()).signedIn;
const answer = (fn: () => void) => act(async () => { fn(); });
const keep = (account: string) => writeDraft(draftKey(account, 't1'), { text: 'not sent', as: null });

let account = '';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); clearDrafts(account); document.documentElement.removeAttribute('data-kb-motion'); });

describe('what is asked about', () => {
  test('a card form that waits under no draft', async () => {
    const w = world();
    localStorage.setItem(`${leftKey(w.me, 'm1', 'whoops', 'p1')}:under`, JSON.stringify([{ message: 'waiting' }]));
    await press(w);
    expect(await dialog()).toHaveTextContent('You have unsent words on this device.');
  });

  test('a draft only this page holds', async () => {
    const w = world();
    account = w.me;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    keep(w.me);
    await press(w);
    expect(await dialog()).toHaveTextContent('You have unsent words on this device.');
  });

  test('a press still on its way', async () => {
    const w = world();
    void presses(w.fake).make(w.me, { kind: 'reply', about: 't1', said: 'hello', note: null }, () => {
      void w.fake.post('t1', 'm1', 'hello', null);
      return new Promise(() => {});
    });
    await press(w);
    expect(await dialog()).toHaveTextContent('Something you sent has had no answer yet.');
  });

  test('nothing of another account: its draft signs this one out at once', async () => {
    const w = world();
    keep(w.fake.seed.account('other'));
    await press(w);
    await waitFor(async () => expect(await signedIn(w)).toBe(false));
    noDialog();
  });

  test('the check sends nothing: the only call of the press is the sign-out', async () => {
    const w = world();
    const button = await open(w);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const spies = Object.keys(w.fake)
      .filter((k) => typeof w.fake[k as 'signOut'] === 'function' && k !== 'now')
      .map((k) => [k, vi.spyOn(w.fake, k as 'signOut')] as const);
    const { signOut } = deferSignOut(w);
    await userEvent.click(button);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(spies.filter(([, s]) => s.mock.calls.length > 0).map(([k]) => k)).toEqual([]);
  });

  test('a compose\'s own leave listener is asked once, and only answers', async () => {
    const w = world();
    const listener = vi.fn((e: Event) => { e.preventDefault(); });
    window.addEventListener('beforeunload', listener);
    try {
      await press(w);
      await dialog();
      expect(listener).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener('beforeunload', listener); }
  });

  test('a sign-in with no account signs out at once', async () => {
    const w = world();
    const { useSignOut } = await import('./sign-out.tsx');
    w.fake.signOut = vi.fn(async () => {});
    w.fake.session = async () => ({ signedIn: true, account: null, bar: null, conductAccepted: false });
    keep('a-stranger');
    function Probe() {
      const signOut = useSignOut();
      return <>{<button type="button" onClick={signOut.press}>Leave now</button>}{signOut.question}</>;
    }
    renderIn(w.fake, <Probe />, { path: '/' });
    await userEvent.click(screen.getByRole('button', { name: 'Leave now' }));
    expect(w.fake.signOut).toHaveBeenCalledTimes(1);
    noDialog();
    clearDrafts('a-stranger');
  });
});

describe('while a sign-out is out', () => {
  test('the button is busy and a second press does nothing; after a failure a new press works', async () => {
    const w = world();
    const { signOut, answers } = deferSignOut(w);
    const button = await press(w);
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(signOut).toHaveBeenCalledTimes(1);
    await answer(answers[0]!.fail);
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    expect(button).not.toHaveAttribute('aria-busy');
    await userEvent.click(button);
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(FAILED)).toBeNull();
    await answer(answers[1]!.done);
    await waitFor(async () => expect(await signedIn(w)).toBe(false));
  });

  test('the dialog stays: Esc and Stay do nothing, its Sign out is busy, and a second press sends nothing', async () => {
    const w = world();
    account = w.me;
    keep(w.me);
    const { signOut, answers } = deferSignOut(w);
    await press(w);
    const asked = await dialog();
    const out = within(asked).getByRole('button', { name: 'Sign out' });
    await userEvent.click(out);
    expect(out).toHaveAttribute('aria-busy', 'true');
    expect(within(asked).getByRole('button', { name: 'Stay signed in' })).toBeDisabled();
    await userEvent.click(out);
    await userEvent.keyboard('{Escape}');
    expect(await dialog()).toBeInTheDocument();
    expect(signOut).toHaveBeenCalledTimes(1);
    await answer(answers[0]!.fail);
    /* Once, in the dialog, and not on the page behind it as well. */
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    expect(asked).toHaveTextContent(FAILED);
    await userEvent.keyboard('{Escape}');
    await waitFor(noDialog);
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

describe('the question', () => {
  test('is described by its sentences, and gives focus back to the button that asked', async () => {
    const w = world();
    account = w.me;
    keep(w.me);
    const button = await press(w);
    const asked = await dialog();
    expect(asked).toHaveAccessibleDescription('You have unsent words on this device. Signing out deletes them.');
    await userEvent.keyboard('{Escape}');
    await waitFor(noDialog);
    await waitFor(() => expect(button).toHaveFocus());
  });
});
