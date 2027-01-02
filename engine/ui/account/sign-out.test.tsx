/**
 * The one sign-out (sign-out.tsx): docs/plans/2026-12-28-account-menu-plan.md, Task 2. What it asks about and what a press while one
 * is out does, read at Settings, Account, which is one of its two callers.
 */
import { useId, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clearDrafts, draftKey, writeDraft } from '../composer/draft.ts';
import { leftKey } from '../cards/left-form.ts';
import { presses } from '../data/unanswered.ts';
import { Leaving } from '../glass/Held.tsx';
import { LoadedSettings } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { SettingsScreen } from './Settings.tsx';
import { useSignOut } from './sign-out.tsx';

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

/** Every probe that has rendered a failure. */
const tellers = new Set<string>();
/** A caller of the hook that stays drawn whatever the session says, as the HUD's menu does. */
function Probe() {
  const signOut = useSignOut();
  const id = useId();
  if (signOut.refusal !== null) tellers.add(id);
  return <><button type="button" aria-busy={signOut.busy} onClick={signOut.press}>Leave now</button><p>{signOut.refusal}</p>{signOut.question}</>;
}
const leaveNow = () => screen.getByRole('button', { name: 'Leave now' });
/** The probe, once it knows who is signed in. */
async function probe(w: World) {
  renderIn(w.fake, <Probe />, { path: '/' });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}
const tab = (name: string) => screen.getByRole('link', { name });
const move = async (name: string) => { await userEvent.click(tab(name)); await screen.findByRole('heading', { level: 2, name }); };

let account = '';
beforeEach(() => { tellers.clear(); localStorage.clear(); sessionStorage.clear(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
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

  test('a sign-in with no account signs out at once, though the page asks to leave, and the hook closes nothing it did not open', async () => {
    const w = world();
    w.fake.signOut = vi.fn(async () => {});
    w.fake.session = async () => ({ signedIn: true, account: null, bar: null, conductAccepted: false });
    keep('a-stranger');
    const listener = vi.fn((e: Event) => { e.preventDefault(); });
    window.addEventListener('beforeunload', listener);
    try {
      renderIn(w.fake, <Probe />, { path: '/' });
      await act(async () => {});
      await userEvent.click(screen.getByRole('button', { name: 'Leave now' }));
      expect(w.fake.signOut).toHaveBeenCalledTimes(1);
      noDialog();
    } finally {
      window.removeEventListener('beforeunload', listener);
      clearDrafts('a-stranger');
    }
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
    expect(within(asked).getByRole('button', { name: 'Stay signed in' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(asked).getByRole('button', { name: 'Stay signed in' })).not.toHaveAttribute('disabled');
    await userEvent.click(out);
    await userEvent.keyboard('{Escape}');
    expect(await dialog()).toBeInTheDocument();
    expect(signOut).toHaveBeenCalledTimes(1);
    await answer(answers[0]!.fail);
    /* Once, in the dialog, and not on the page behind it as well. */
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    expect(within(asked).getByRole('alert')).toHaveTextContent(FAILED);
    await userEvent.keyboard('{Escape}');
    await waitFor(noDialog);
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

describe('one sign-out, whichever control pressed it', () => {
  test('a second control shows it is out, sends no second one, and tells its failure though the first has gone', async () => {
    const w = world();
    account = w.me;
    const { signOut, answers } = deferSignOut(w);
    function Both() {
      const [first, setFirst] = useState(true);
      return <>{first && <section aria-label="first"><Probe /></section>}<section aria-label="second"><Probe /></section><button type="button" onClick={() => setFirst(false)}>Move on</button></>;
    }
    renderIn(w.fake, <Both />, { path: '/' });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const at = (name: string) => within(screen.getByRole('region', { name }));
    await userEvent.click(at('first').getByRole('button', { name: 'Leave now' }));
    expect(at('second').getByRole('button', { name: 'Leave now' })).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(at('second').getByRole('button', { name: 'Leave now' }));
    expect(signOut).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Move on' }));
    await answer(answers[0]!.fail);
    expect(at('second').getByText(FAILED)).toBeInTheDocument();
    /* A new press takes it down, and is sent. */
    await userEvent.click(at('second').getByRole('button', { name: 'Leave now' }));
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  test('one that worked is over: the same account signs in again on the page and can sign out again', async () => {
    const w = world();
    account = w.me;
    const { signOut, answers } = deferSignOut(w);
    renderIn(w.fake, <Probe />, { path: '/' });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const leave = () => screen.getByRole('button', { name: 'Leave now' });
    await userEvent.click(leave());
    await answer(answers[0]!.done);
    await answer(() => w.fake.signInAs(w.me));
    expect(leave()).toHaveAttribute('aria-busy', 'false');
    await userEvent.click(leave());
    expect(signOut).toHaveBeenCalledTimes(2);
  });
});

describe('a failure is told once', () => {
  /** A page that comes and goes as the app's do: its world held while it leaves (web/src/App.tsx), with the glass's own screen inside (glass/Page.tsx), so the one that is going is still drawn beside the next. */
  function Pages() {
    const [at, setAt] = useState<'board' | 'none' | 'glass'>('board');
    return (
      <>
        <AnimatePresence>{at !== 'none' && (
          <Leaving key={at} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <AnimatePresence><Leaving key="screen"><section data-testid={at}><Probe /></section></Leaving></AnimatePresence>
          </Leaving>
        )}</AnimatePresence>
        {(['board', 'none', 'glass'] as const).map((to) => <button key={to} type="button" onClick={() => setAt(to)}>to {to}</button>)}
      </>
    );
  }
  const go = (to: string) => userEvent.click(screen.getByRole('button', { name: `to ${to}` }));
  const gone = (name: string) => waitFor(() => expect(screen.queryByTestId(name)).toBeNull());
  async function pages() {
    const w = world();
    account = w.me;
    const { answers } = deferSignOut(w);
    renderIn(w.fake, <Pages />, { path: '/' });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await userEvent.click(leaveNow());
    return { w, answers };
  }

  test('one that comes where nothing can tell it waits for the next control, and is not told again after', async () => {
    const { answers } = await pages();
    await go('none');
    await gone('board');
    await answer(answers[0]!.fail);
    expect(screen.queryByText(FAILED)).toBeNull();
    await go('glass');
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    await go('none');
    await gone('glass');
    await go('board');
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  test('one that comes as a page is leaving is told by the page that came, and stands there', async () => {
    const { answers } = await pages();
    await go('glass');
    expect(screen.getByTestId('board'), 'still leaving').toBeInTheDocument();
    await answer(answers[0]!.fail);
    const glass = within(screen.getByTestId('glass'));
    expect(glass.getByText(FAILED)).toBeInTheDocument();
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    await gone('board');
    expect(glass.getByText(FAILED)).toBeInTheDocument();
  });

  test('one told by a page that then leaves is never drawn by the page that comes, not for a moment', async () => {
    const { answers } = await pages();
    await answer(answers[0]!.fail);
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    await go('glass');
    expect(screen.getByTestId('board'), 'still leaving').toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
    await gone('board');
    expect(screen.queryByText(FAILED)).toBeNull();
    /* Not in a render that was replaced before it was painted either: its note would have sounded. */
    expect(tellers.size).toBe(1);
  });

  test.each([['before', true], ['after', false]] as const)('one that comes %s its session ended another way is not told to the next', async (_, first) => {
    const { w, answers } = await pages();
    await go('none');
    await gone('board');
    if (first) await answer(answers[0]!.fail);
    await answer(() => w.fake.signInAs(null));
    if (!first) await answer(answers[0]!.fail);
    await answer(() => w.fake.signInAs(w.me));
    await go('glass');
    expect(await screen.findByRole('button', { name: 'Leave now' })).toHaveAttribute('aria-busy', 'false');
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

describe('two presses before the page draws again', () => {
  test('of the control send one', async () => {
    const w = world();
    const { signOut } = deferSignOut(w);
    const button = await open(w);
    act(() => { button.click(); button.click(); });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('of the question\'s Sign out send one, and Stay beside it closes nothing', async () => {
    const w = world();
    account = w.me;
    keep(w.me);
    const { signOut } = deferSignOut(w);
    await press(w);
    const asked = await dialog();
    const go = within(asked).getByRole('button', { name: 'Sign out' });
    const stay = within(asked).getByRole('button', { name: 'Stay signed in' });
    act(() => { go.click(); go.click(); stay.click(); });
    expect(signOut).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(await dialog()).toBeInTheDocument();
  });

  test('a press while one is out does not ask, though words have come since', async () => {
    const w = world();
    account = w.me;
    const { signOut } = deferSignOut(w);
    await probe(w);
    await userEvent.click(leaveNow());
    keep(w.me);
    await userEvent.click(leaveNow());
    expect(signOut).toHaveBeenCalledTimes(1);
    noDialog();
  });
});

describe('what stands after', () => {
  test('a sign-out that lands closes the question, whatever the caller draws', async () => {
    const w = world();
    account = w.me;
    keep(w.me);
    w.fake.signOut = async () => {};
    await probe(w);
    await userEvent.click(leaveNow());
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Sign out' }));
    await waitFor(noDialog);
  });

  test('the question and a failure are the account\'s that pressed: another does not see them', async () => {
    const w = world();
    account = w.me;
    keep(w.me);
    const other = w.fake.seed.account('other');
    await probe(w);
    await userEvent.click(leaveNow());
    await dialog();
    await answer(() => w.fake.signInAs(other));
    await waitFor(noDialog);
    w.fake.signOut = () => Promise.reject(new Error('down'));
    await userEvent.click(leaveNow());
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    await answer(() => w.fake.signInAs(w.fake.seed.account('third')));
    await waitFor(() => expect(screen.queryByText(FAILED)).toBeNull());
  });

  test('a new press takes the old failure down before it asks, and so does a new try from the question', async () => {
    const w = world();
    account = w.me;
    const { answers } = deferSignOut(w);
    await probe(w);
    await userEvent.click(leaveNow());
    await answer(answers[0]!.fail);
    keep(w.me);
    await userEvent.click(leaveNow());
    const asked = await dialog();
    expect(asked).not.toHaveTextContent(FAILED);
    await userEvent.click(within(asked).getByRole('button', { name: 'Sign out' }));
    await answer(answers[1]!.fail);
    expect(asked).toHaveTextContent(FAILED);
    await userEvent.click(within(asked).getByRole('button', { name: 'Sign out' }));
    expect(asked).not.toHaveTextContent(FAILED);
  });
});

describe('at Settings, moving between sections', () => {
  test('leaving the Account section ends the question: coming back does not ask again unpressed', async () => {
    const w = world();
    account = w.me;
    keep(w.me);
    await press(w);
    await dialog();
    /* The page behind is inert to a pointer, so this is the move Back makes: the section changes under the open question. */
    fireEvent.click(tab('Accessibility'));
    await screen.findByRole('heading', { level: 2, name: 'Accessibility' });
    await waitFor(noDialog);
    await move('Account');
    noDialog();
  });

  test('leaving it takes its failure down', async () => {
    const w = world();
    w.fake.signOut = () => Promise.reject(new Error('down'));
    await press(w);
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    await move('Accessibility');
    expect(screen.queryByText(FAILED)).toBeNull();
    await move('Account');
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  test('one still out keeps its guard, and a failure that comes while away is told on the section the player is on, once', async () => {
    const w = world();
    const { signOut, answers } = deferSignOut(w);
    await press(w);
    await move('Accessibility');
    await answer(answers[0]!.fail);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    await move('Account');
    expect(screen.queryByText(FAILED)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await move('Accessibility');
    await move('Account');
    const button = screen.getByRole('button', { name: 'Sign out' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  test('it is told while the preferences are still unread', async () => {
    const w = world();
    account = w.me;
    const { answers } = deferSignOut(w);
    w.fake.preferences = () => new Promise(() => {});
    function Then() {
      const [at, setAt] = useState(false);
      return <><button type="button" onClick={() => setAt(true)}>To Settings</button>{at ? <SettingsScreen /> : <Probe />}</>;
    }
    renderIn(w.fake, <Then />, { path: '/settings' });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await userEvent.click(leaveNow());
    await userEvent.click(screen.getByRole('button', { name: 'To Settings' }));
    expect(document.querySelector('.kb-settings-section .kb-reading')).toHaveAttribute('aria-busy', 'true');
    await answer(answers[0]!.fail);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
  });

  test.each(['Accessibility', 'Sound', 'The board', 'Notifications'])('%s tells it too, and still says a setting was saved', async (name) => {
    const w = world();
    const { answers } = deferSignOut(w);
    await press(w);
    await move(name);
    const setting = screen.getAllByRole(name === 'Notifications' ? 'switch' : 'radio').find((el) => !(el as HTMLInputElement).checked && el.getAttribute('aria-checked') !== 'true')!;
    /* The control's own input is under its label's drawing, and takes no pointer. */
    fireEvent.click(setting);
    await screen.findByText('Saved to your account.');
    await answer(answers[0]!.fail);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.getByText('Saved to your account.')).toBeInTheDocument();
  });

  test('a setting\'s refusal does not hide the sign-out\'s failure, and one that comes after it is told', async () => {
    const w = world();
    const refusals: (() => void)[] = [];
    w.fake.setPreferences = () => new Promise((done) => { refusals.push(() => done({ ok: false, error: `Refused setting ${refusals.length}.` })); });
    w.fake.signOut = () => Promise.reject(new Error('down'));
    await open(w);
    await move('Accessibility');
    const choose = (group: string, name: string) => userEvent.click(within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name }).closest('label')!);
    await choose('Contrast', 'High');
    await answer(refusals[0]!);
    await move('Account');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    /* A save still out when the player moved on, answered after the sign-out failed: the newer words are the ones told. */
    await move('Accessibility');
    await choose('Contrast', 'High');
    await move('Account');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await answer(refusals[1]!);
    expect(screen.getByRole('alert')).toHaveTextContent('Refused setting');
  });
});
