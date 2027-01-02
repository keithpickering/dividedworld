/**
 * What the laid test (web/src/App.application.acceptance.test.tsx) does not reach: the code's step and back, the analysis still running,
 * the server's refusals on their fields, and
 * what stands at /register for an emailed link or a sign-in with no account, with the moves on from there. Over the test world and its two-question
 * form, open registration unless a case says otherwise.
 */
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TEST_CODE, TEST_LINK, type Fake } from '../data/fake.ts';
import { DEFAULT_DOOR } from '../../rules/instance.ts';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { useLocation } from '../router.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { AccountDoor } from './Application.tsx';
import { askedFor, deviceStorage, noteAsked } from './asked.ts';
import { LinkHandProvider } from './LinkHand.tsx';

const WAIT = { timeout: 4_000 };
const LIMIT = 30_000;

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

type Mode = 'open' | 'invite' | 'closed';
function open(mode: Mode = 'open', options: { fake?: Fake; path?: string; instance?: typeof testInstance } = {}) {
  const fake = options.fake ?? buildWorld({ registrationMode: mode }, options.instance);
  const view = renderIn(fake, <LinkHandProvider><AccountDoor mode="register" /></LinkHandProvider>, { path: options.path ?? '/register', settings: { registrationMode: mode }, instance: options.instance });
  return { ...view, fake };
}

/** The door's least time has passed, so a submit goes at once. */
const waited = () => { const at = Date.now() + 10_000; vi.spyOn(Date, 'now').mockReturnValue(at); };
const settle = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

const email = () => screen.getByRole('textbox', { name: 'Email' });
const name = () => screen.getByRole('textbox', { name: 'Name' });
const pick = (question: string, option: 'Cheer' | 'Boo') => userEvent.click(within(screen.getByRole('radiogroup', { name: `The ${question} question` })).getByRole('radio', { name: new RegExp(option, 'u') }));
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
const dialog = () => screen.queryByRole('dialog', { name: 'Your placement' });
const keep = async () => {
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('button', { name: /^(Keep|Choose)/u }));
  await waitFor(() => expect(dialog()).toBeNull());
};

const pronoun = (label: string) => userEvent.click(screen.getByRole('checkbox', { name: label }));
async function fill() {
  await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
  await userEvent.type(name(), 'Gloomba');
  await pronoun('they/them');
  await pick('first', 'Boo');
  await pick('second', 'Boo');
  await keep();
  for (const box of [/I agree\./u, /18 or older/u, /code of conduct/u]) await userEvent.click(screen.getByRole('checkbox', { name: box }));
}
const codeField = () => screen.findByRole('textbox', { name: 'Code from the email' }, WAIT);
async function toCode() {
  await fill();
  waited();
  await submit();
  await codeField();
}

describe('the code\'s step', () => {
  test('a reload opens at it, and a new code with the answers gone goes to an empty form', async () => {
    const fake = buildWorld({ registrationMode: 'open' });
    noteAsked(deviceStorage(), 'a@example.test', fake.now(), 'register');
    const asked = vi.spyOn(fake, 'requestCode');
    open('open', { fake });
    await codeField();
    expect(document.body.textContent).toContain('Step 2 of 2: your code');
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByRole('textbox', { name: 'Email' })).toHaveValue('');
    expect(email()).toHaveFocus();
    expect(asked).not.toHaveBeenCalled();
  }, LIMIT);

  test('after a reload, another address never shows the one this browser kept', async () => {
    const fake = buildWorld({ registrationMode: 'open' });
    noteAsked(deviceStorage(), 'a@example.test', fake.now(), 'register');
    open('open', { fake });
    await codeField();
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(await screen.findByRole('textbox', { name: 'Email' })).toHaveValue('');
  }, LIMIT);

  test('it opens at its top after Submit, and a reload that opens at it leaves the scroll alone', async () => {
    const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { fake, unmount } = open();
    await fill();
    waited();
    scrolled.mockClear();
    await submit();
    await codeField();
    expect(scrolled.mock.calls).toEqual([[0, 0]]);
    unmount();
    scrolled.mockClear();
    open('open', { fake });
    await codeField();
    expect(scrolled).not.toHaveBeenCalled();
  }, LIMIT);

  test('a new code sends the same application again', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await toCode();
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
    expect(asked.mock.calls[1]![5]).toEqual(asked.mock.calls[0]![5]);
    expect(asked.mock.calls[1]![0]).toBe('a@example.test');
  }, LIMIT);

  /* The first code still works, and nothing on the code's step could change the name. */
  for (const [field, error, said, of] of [
    ['name', 'that name is taken', 'That name is taken.', () => name()],
    ['email', 'use an address you keep: this site does not take throwaway addresses', 'Use an address you keep: this site does not take throwaway addresses.', () => email()],
    ['invite', 'that invite opens nothing', 'That invite opens nothing.', () => screen.getByRole('textbox', { name: 'Invite' })],
    ['class', 'there is no class "heel"', 'There is no class "heel".', () => screen.getByRole('button', { name: 'Review placement' })],
  ] as const) {
    test(`a new code refused on ${field} goes back to the form, with the refusal on it and the answers standing`, async () => {
      const { fake } = open(field === 'invite' ? 'invite' : 'open');
      const asked = vi.spyOn(fake, 'requestCode').mockResolvedValueOnce({ ok: true, value: { message: 'Received.' } });
      await toCode();
      asked.mockResolvedValueOnce({ ok: false, field, error });
      await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(said);
      expect(screen.queryByRole('textbox', { name: 'Code from the email' })).toBeNull();
      await waitFor(() => expect(of()).toHaveFocus());
      expect(of()).toHaveAttribute('aria-invalid', 'true');
      expect(email()).toHaveValue('a@example.test');
      expect(name()).toHaveValue('Gloomba');
      expect(screen.getByRole('checkbox', { name: /I agree\./u })).toBeChecked();
      /* The first code still opens the account, so a reload comes back to it. */
      expect(askedFor(deviceStorage(), fake.now())).not.toBeNull();
    }, LIMIT);
  }

  test('a new code refused on nothing the form holds is said where it was asked', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode').mockResolvedValueOnce({ ok: true, value: { message: 'Received.' } });
    await toCode();
    asked.mockResolvedValueOnce({ ok: false, field: 'registration', error: 'registration is closed, so no applications are taken' });
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Registration is closed, so no applications are taken.');
    expect(await codeField()).toBeInTheDocument();
  }, LIMIT);

  test('another address goes back to the form with its answers standing', async () => {
    open();
    await toCode();
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(email()).toHaveValue('a@example.test');
    expect(email()).toHaveFocus();
    expect(name()).toHaveValue('Gloomba');
    expect(screen.getByRole('checkbox', { name: /I agree\./u })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Review placement' })).toBeInTheDocument();
  }, LIMIT);

  test('a barred login is shown the bar, and another address brings the form back', async () => {
    const { fake } = open();
    vi.spyOn(fake, 'verifyCode').mockResolvedValue({ ok: true, value: { account: false, barred: { until: null } } });
    await toCode();
    await userEvent.type(await codeField(), `${TEST_CODE}{Enter}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }));
    expect(name()).toHaveValue('Gloomba');
    /* The address is given up: a reload is not to come back to its code. */
    expect(askedFor(deviceStorage(), fake.now())).toBeNull();
  }, LIMIT);
});

describe('the invite field', () => {
  test('says how to get one, or that the link filled it in', async () => {
    const { unmount } = open('invite');
    expect(await screen.findByRole('textbox', { name: 'Invite' })).toHaveAccessibleDescription('Registration is by invite for now. A player gives you a link; its code is filled in for you.');
    unmount();
    open('invite', { path: '/register?invite=abc' });
    expect(await screen.findByRole('textbox', { name: 'Invite' })).toHaveAccessibleDescription('Registration is by invite for now. Your invite link filled this in.');
  });
});

describe('what is sent, and when', () => {
  test('a changed answer sends what the current answers place, though the analysis still runs', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await fill();
    await pick('first', 'Cheer');
    await pick('second', 'Cheer');
    waited();
    await submit();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    expect(asked.mock.calls[0]![5]?.class).toBe('face');
  }, LIMIT);

  test('submit during the first analysis is refused', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
    await userEvent.type(name(), 'Gloomba');
    await pronoun('she/her');
    await pick('first', 'Boo');
    await pick('second', 'Boo');
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('Your placement is not ready yet. Review it, then submit.');
    expect(asked).not.toHaveBeenCalled();
  }, LIMIT);

  test('leaving during the door\'s wait sends nothing', async () => {
    const openedAt = Date.now();
    const { fake, unmount } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await fill();
    /* The form has just been drawn, so the whole wait is still to come. */
    const clock = vi.spyOn(Date, 'now').mockReturnValue(openedAt);
    await submit();
    clock.mockRestore();
    unmount();
    await settle(3_200);
    expect(asked).not.toHaveBeenCalled();
  }, LIMIT);

  test('a second press sends nothing more', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await fill();
    fireEvent.submit(screen.getByRole('form', { name: 'Application form' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Application form' }));
    await codeField();
    expect(asked).toHaveBeenCalledTimes(1);
  }, LIMIT);
});

describe('a refusal from the server stands on its field', () => {
  const CASES: readonly (readonly [string, string, string, () => HTMLElement, Mode])[] = [
    ['email', 'is not an email address', 'The address is not an email address.', email, 'open'],
    ['name', 'that name is taken', 'That name is taken.', name, 'open'],
    ['name', 'is longer than 40 characters', 'The name is longer than 40 characters.', name, 'open'],
    ['name', 'can hold letters, marks, digits, symbols and single spaces, nothing hidden', 'The name can hold letters, marks, digits, symbols and single spaces, nothing hidden.', name, 'open'],
    ['invite', 'that invite opens nothing', 'That invite opens nothing.', () => screen.getByRole('textbox', { name: 'Invite' }), 'invite'],
    ['class', 'that class is closed', 'That class is closed.', () => screen.getByRole('button', { name: 'Review placement' }), 'open'],
  ];
  for (const [field, error, said, of, mode] of CASES) {
    test(`on ${field} (${error}): said, focused, marked, and gone when the field changes`, async () => {
      const { fake } = open(mode);
      vi.spyOn(fake, 'requestCode').mockResolvedValue({ ok: false, field, error });
      await fill();
      waited();
      await submit();
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(said);
      await waitFor(() => expect(of()).toHaveFocus());
      expect(of()).toHaveAttribute('aria-invalid', 'true');
      expect(of().getAttribute('aria-describedby')!.split(' ')).toContain(alert.id);
      if (field === 'class') await pick('first', 'Cheer');
      else await userEvent.type(of(), 'x');
      expect(screen.queryByRole('alert')).toBeNull();
    }, LIMIT);
  }

  test('one that names no field on the page is still shown', async () => {
    const { fake } = open();
    vi.spyOn(fake, 'requestCode').mockResolvedValue({ ok: false, error: 'try later' });
    await fill();
    waited();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Try later.');
  }, LIMIT);

  test('an empty address is asked for, on its field', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter the email address your code is sent to.');
    expect(email()).toHaveFocus();
  });

  test('with no pronouns checked, Submit says so, takes focus to the first box and asks for nothing', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
    await userEvent.type(name(), 'Gloomba');
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Check at least one set of pronouns.');
    expect(screen.getByRole('checkbox', { name: 'it/its' })).toHaveFocus();
    await pronoun('she/her');
    expect(screen.queryByText('Check at least one set of pronouns.')).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  }, LIMIT);

  test('a custom set not yet filled in is refused "Fix the pronouns.", with focus on the first empty word', async () => {
    open();
    await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
    await userEvent.type(name(), 'Gloomba');
    await pronoun('she/her');
    await pronoun('Custom…');
    await userEvent.type(screen.getByRole('textbox', { name: 'Subject' }), 'xe');
    await userEvent.type(screen.getByRole('textbox', { name: 'Object' }), '  ');
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Fix the pronouns.');
    expect(screen.getByRole('textbox', { name: 'Object' })).toHaveFocus();
  }, LIMIT);

  test('pronouns with a fault take focus to the field at fault', async () => {
    open();
    await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
    await userEvent.type(name(), 'Gloomba');
    await pronoun('Custom…');
    const possessive = screen.getAllByRole('textbox').filter((f) => f.closest('.kb-pronoun-field'))[2]!;
    await userEvent.clear(possessive);
    await userEvent.type(possessive, 'two words');
    expect(possessive).toHaveAttribute('aria-invalid', 'true');
    const first = screen.getAllByRole('textbox').find((f) => f.closest('.kb-pronoun-field') && f.getAttribute('aria-invalid') === 'true')!;
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Fix the pronouns.');
    expect(first).toHaveFocus();
  }, LIMIT);

  test('no answer at all is said', async () => {
    const { fake } = open();
    vi.spyOn(fake, 'requestCode').mockRejectedValue(new Error('gone'));
    await fill();
    waited();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('No answer came back; ask again in a moment.');
  }, LIMIT);
});

describe('the dialog', () => {
  test('an appealed class is what is sent, and stays through a changed answer', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Review placement' }));
    const box = await screen.findByRole('dialog', { name: 'Your placement' });
    /* The placement's card says so, and no other does. */
    expect(within(box).getAllByRole<HTMLInputElement>('radio').filter((r) => /Placed/u.test(r.closest('label')!.textContent!)).map((r) => r.checked)).toEqual([true]);
    const other = within(box).getAllByRole<HTMLInputElement>('radio').find((r) => !r.checked)!;
    await userEvent.click(other);
    await keep();
    /* Changed and changed back, so the answers place the first class still: only the appeal says otherwise. */
    await pick('first', 'Cheer');
    await pick('first', 'Boo');
    await settle(1_500);
    waited();
    await submit();
    await codeField();
    expect(asked.mock.calls[0]![5]!.class).toBe(other.value);
    /* No `next` where there is nowhere to go on to, and the door carries the time alone. */
    expect(asked.mock.calls[0]![2]).toBeNull();
    expect(asked.mock.calls[0]![4]).toStrictEqual({ shownFor: expect.any(Number) });
  }, LIMIT);

  test('the browser\'s Back closes it, and the answers stand', async () => {
    open();
    await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
    await pick('first', 'Boo');
    await pick('second', 'Boo');
    await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
    act(() => { window.history.back(); });
    await waitFor(() => expect(dialog()).toBeNull());
    expect(email()).toHaveValue('a@example.test');
    expect(window.location.pathname).toBe('/register');
  }, LIMIT);

  test('a class that begins with a vowel takes "an"', async () => {
    const instance = { ...testInstance, classes: testInstance.classes.map((c) => (c.key === 'heel' ? { ...c, name: 'Ace' } : c)) };
    open('open', { instance });
    await screen.findByRole('textbox', { name: 'Email' });
    await pick('first', 'Boo');
    await pick('second', 'Boo');
    expect(await screen.findByRole('dialog', { name: 'Your placement' }, WAIT)).toHaveTextContent('as an Ace.');
  }, LIMIT);
});

/** A session with no account: the address has its login, and no invite opened it. */
async function unopened(): Promise<Fake> {
  const fake = buildWorld({ registrationMode: 'invite' });
  fake.seed.login('new@example.test');
  await fake.verifyCode('new@example.test', TEST_CODE);
  return fake;
}

describe('who gets something other than the form', () => {
  const application = () => screen.queryByRole('button', { name: 'Submit application' });

  test('closed, a sentence and a way to sign in', async () => {
    open('closed');
    expect(await screen.findByText('Registration is closed right now.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    expect(application()).toBeNull();
  });

  test('an emailed link', async () => {
    open('open', { path: `/register#token_hash=${TEST_LINK}` });
    await screen.findByRole('heading', { level: 1, name: 'Register' });
    await waitFor(() => expect(window.location.hash).toBe(''));
    expect(application()).toBeNull();
  });

  test('a sign-in with no account', async () => {
    const fake = await unopened();
    open('invite', { fake });
    expect(await screen.findByRole('button', { name: 'Open the account' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Register' })).toBeInTheDocument();
    expect(application()).toBeNull();
  });

  test('signing out from there shows the form', async () => {
    const fake = await unopened();
    open('invite', { fake });
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('button', { name: 'Submit application' })).toBeInTheDocument();
  });

  test('a good code moves on with the step still drawn, never an empty page', async () => {
    open('open', { path: '/register?next=/guide' });
    await toCode();
    vi.restoreAllMocks();
    const field = await codeField();
    await userEvent.type(field, `${TEST_CODE}{Enter}`);
    await waitFor(() => expect(window.location.pathname).toBe('/guide'), WAIT);
    expect(field).toBeInTheDocument();
  }, LIMIT);

  test('a code that opened no account, then an invite that does: no empty form on the way out', async () => {
    const fake = buildWorld({ registrationMode: 'invite' });
    const host = fake.seed.account('host', { email: 'host@example.test' });
    fake.signInAs(host);
    const made = await fake.createInvite();
    if (!made.ok) throw new Error(made.error);
    await fake.signOut();
    open('invite', { fake, path: '/register?next=%2Fguide' });
    await waitFor(() => expect(application()).not.toBeNull());
    fake.seed.login('new@example.test');
    await act(async () => { await fake.verifyCode('new@example.test', TEST_CODE); });
    await screen.findByRole('button', { name: 'Open the account' });
    await act(async () => { const r = await fake.openAccount(made.value.code); expect(r).toMatchObject({ ok: true }); });
    await waitFor(() => expect(window.location.pathname).toBe('/guide'));
    expect(application()).toBeNull();
  });

  test('a signed-in account goes on to `next`, and no form is drawn', async () => {
    const fake = buildWorld({ registrationMode: 'open' });
    fake.seed.account('known', { email: 'known@example.test' });
    await fake.requestCode('known@example.test', null, null);
    await fake.verifyCode('known@example.test', TEST_CODE);
    open('open', { fake, path: '/register?next=%2Fguide' });
    await waitFor(() => expect(window.location.pathname).toBe('/guide'));
    expect(application()).toBeNull();
  });

  test.each(['/register', '/register/', '/register?invite=x', '//register'])('a `next` that is Register itself goes on to the board: %s', async (next) => {
    const fake = buildWorld({ registrationMode: 'open' });
    fake.signInAs(fake.seed.account('known', { email: 'known@example.test' }));
    open('open', { fake, path: `/register?next=${encodeURIComponent(next)}` });
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });
});

describe('an emailed link at /register, set aside or refused', () => {
  const PANEL = 'This link signs you in, and finishes signing you up if you are new. It works once.';
  const REFUSED = 'That link does not work, or it has expired: ask for a new code';
  /** The app's one screen for both paths, and nothing of it on any other. */
  function Door() {
    const { path } = useLocation();
    if (path !== '/register' && path !== '/sign-in') return null;
    return <AccountDoor mode={path === '/register' ? 'register' : 'sign-in'} />;
  }
  async function door(hash: string, options: { noted?: boolean; signedIn?: boolean; next?: string } = {}) {
    const fake = buildWorld({ registrationMode: 'open' });
    await fake.requestCode('new@example.test', null, null, 1, undefined, { name: 'Gloomba', class: testInstance.classes[0]!.key, pronouns: PRONOUN_PRESETS.they });
    if (options.signedIn) fake.signInAs(fake.seed.account('known', { email: 'known@example.test' }));
    if (options.noted) noteAsked(deviceStorage(), 'new@example.test', fake.now(), 'register');
    const search = options.next ? `?next=${encodeURIComponent(options.next)}` : '';
    const view = renderIn(fake, <LinkHandProvider><Door /></LinkHandProvider>, { path: `/register${search}#token_hash=${hash}`, settings: { registrationMode: 'open' } });
    return { fake, view };
  }
  /** Whether the application's form was ever drawn. */
  function watchForForm() {
    let seen = false;
    const observer = new MutationObserver(() => { if (document.querySelector('.kb-app-paper')) seen = true; });
    observer.observe(document.body, { subtree: true, childList: true });
    return () => { observer.disconnect(); return seen; };
  }

  test('Stay signed in goes on as that account', async () => {
    await door(TEST_LINK, { signedIn: true, noted: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  test('set aside, signed out, where the note says Register: the code step, never the empty form', async () => {
    const { fake } = await door(TEST_LINK, { noted: true });
    vi.spyOn(fake, 'verifyLink').mockImplementation(() => new Promise<never>(() => {}));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const form = watchForForm();
    await screen.findByText('Signing you in…');
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS); });
    fireEvent.click(screen.getByRole('button', { name: 'Use a code instead' }));
    expect(await codeField()).toBeInTheDocument();
    expect(window.location.pathname).toBe('/register');
    expect(form()).toBe(false);
  });

  test('set aside with no note: Sign in, keeping next, with no empty form on the way', async () => {
    await door(TEST_LINK, { next: '/guide' });
    const form = watchForForm();
    await userEvent.click(await screen.findByRole('button', { name: 'Use a code instead' }));
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    expect(window.location.search).toBe('?next=%2Fguide');
    expect(await screen.findByLabelText('Email address')).toHaveFocus();
    expect(screen.queryByText(PANEL)).toBeNull();
    expect(form()).toBe(false);
  });

  test('refused: Sign in, with the sentence, even where the note says Register', async () => {
    await door('aaaaaaaaaaaaaaaaaaaa', { noted: true, next: '/guide' });
    const form = watchForForm();
    /* With the note, the panel presses for itself. */
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    expect(window.location.search).toBe('?next=%2Fguide');
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED);
    expect(screen.getByLabelText('Email address')).toHaveFocus();
    expect(form()).toBe(false);
  });

  test('refused while signed in as another account: Sign in, with the sentence and Stay signed in', async () => {
    await door('aaaaaaaaaaaaaaaaaaaa', { signedIn: true, next: '/guide' });
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in with the link' }));
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED);
    await settle(50);
    expect(window.location.pathname).toBe('/sign-in');
    await userEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/guide'));
  });

  test('barred: the bar, and another address brings the form, never an empty page', async () => {
    const { fake } = await door(TEST_LINK, { noted: true });
    vi.spyOn(fake, 'verifyLink').mockResolvedValue({ ok: true, value: { account: false, barred: { until: null } } });
    await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }));
    expect(await screen.findByRole('textbox', { name: 'Email' })).toHaveValue('');
    expect(window.location.pathname).toBe('/register');
    /* The address is given up: a reload is not to come back to its code. */
    expect(askedFor(deviceStorage(), fake.now())).toBeNull();
  });

  test('a link whose next is Register itself still goes on', async () => {
    await door(TEST_LINK, { signedIn: true, next: '/register' });
    await userEvent.click(await screen.findByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });

  test('refused while signed in as another account, then a code: it goes on, signed in anew', async () => {
    const { fake } = await door('aaaaaaaaaaaaaaaaaaaa', { signedIn: true, next: '/guide' });
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in with the link' }));
    await waitFor(() => expect(window.location.pathname).toBe('/sign-in'));
    const form = await screen.findByRole('form', { name: 'Sign in' });
    expect(form).toHaveAttribute('aria-busy', 'false');
    let answer: (() => void) | undefined;
    const real = fake.requestCode.bind(fake);
    vi.spyOn(fake, 'requestCode').mockImplementationOnce(async (...args) => { await new Promise<void>((done) => { answer = done; }); return real(...args); });
    await userEvent.type(screen.getByLabelText('Email address'), 'new@example.test{Enter}');
    await waitFor(() => expect(form).toHaveAttribute('aria-busy', 'true'));
    await waitFor(() => expect(answer).toBeDefined());
    answer!();
    await userEvent.type(await codeField(), `${TEST_CODE}{Enter}`);
    await waitFor(() => expect(window.location.pathname).toBe('/guide'));
  }, LIMIT);

  test('refused, where React runs each effect twice', async () => {
    configure({ reactStrictMode: true });
    try {
      await door('aaaaaaaaaaaaaaaaaaaa');
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED);
      expect(window.location.pathname).toBe('/sign-in');
    } finally { configure({ reactStrictMode: false }); }
  });
});

describe('the time on the page, as the application sends it (the one-account door)', () => {
  const LEAST = DEFAULT_DOOR.minSeconds * 1000;

  test('the ask carries how long the form was open, in whole milliseconds, and nothing else', async () => {
    const { fake } = open();
    await fill();
    waited();
    await submit();
    await codeField();
    expect(Number.isInteger(fake.lastDoor!.shownFor)).toBe(true);
    expect(fake.lastDoor!.shownFor).toBeGreaterThanOrEqual(0);
    expect(fake.lastDoor).toStrictEqual({ shownFor: expect.any(Number) });
  }, LIMIT);

  test('a form open 5000 ms before it is sent says at least 5000', async () => {
    const { fake } = open();
    await fill();
    const later = Date.now() + 5_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    await submit();
    await codeField();
    expect(fake.lastDoor!.shownFor).toBeGreaterThanOrEqual(5_000);
  }, LIMIT);

  test('a form sent sooner than the door\'s least time waits for it before asking, and says at least that', async () => {
    /* A clock that stands still: the form has been open no time at all when it is sent. */
    vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await fill();
    await submit();
    await settle(LEAST / 2);
    expect(asked).not.toHaveBeenCalled();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1), { timeout: LEAST * 2 });
    expect(fake.lastDoor!.shownFor).toBeGreaterThanOrEqual(LEAST);
  }, LIMIT);
});

test('the session unknown is said with the registration page\'s own words, not drawn as a blank', async () => {
  const fake = buildWorld();
  vi.spyOn(fake, 'session').mockReturnValue(new Promise(() => {}));
  open('open', { fake });
  const status = await screen.findByText('Loading the registration page.');
  expect(status.closest('.kb-reading')).toHaveAttribute('aria-busy', 'true');
});
